import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';

import {
  ChatMode,
  ChatResponseDto,
  ConversationDto,
  MessageDto,
  MessagesPageDto,
  PaginatedConversationsDto,
  QueryConversationsDto,
  QueryMessagesDto,
  SendMessageDto,
} from './dto/chat.dto';
import { ConversationDocument, ConversationEntity } from './schemas/conversation.schema';
import { MessageDocument, MessageEntity, MessageRole } from './schemas/message.schema';
import { AgentService } from '../agent/agent.service';
import { HistoryMessage } from '../ai/ai.types';
import { DocumentsService, LibraryDocument, UserContext } from '../documents/documents.service';
import { RagService } from '../documents/rag/rag.service';

const MAX_TITLE_LENGTH = 80;

/** Conversations are private: not even an administrator can open the ones of another user. */
@Injectable()
export class ChatService {
  private readonly historyMessages: number;

  constructor(
    configService: ConfigService,
    @InjectModel(ConversationEntity.name)
    private readonly conversationModel: Model<ConversationDocument>,
    @InjectModel(MessageEntity.name)
    private readonly messageModel: Model<MessageDocument>,
    private readonly documentsService: DocumentsService,
    private readonly ragService: RagService,
    private readonly agentService: AgentService,
  ) {
    this.historyMessages = configService.getOrThrow<number>('chat.historyMessages');
  }

  /**
   * Nothing is stored until there is an answer: if Gemini fails, the user can send the same
   * message again without leaving a question without reply or an empty conversation.
   */
  async send(dto: SendMessageDto, user: UserContext): Promise<ChatResponseDto> {
    const existing = dto.conversationId
      ? await this.findOwn(dto.conversationId, user)
      : undefined;
    const documents = existing
      ? await this.documentsService.findReadable(user, existing.documentIds.map(String))
      : await this.findDocumentsForNew(dto.documentIds ?? [], user);
    if (documents.length === 0) {
      throw new ConflictException('There are no READY documents to answer from');
    }

    const history = existing ? await this.getHistory(existing._id) : [];
    const { answered, answer, sources } =
      dto.mode === ChatMode.AGENT
        ? await this.agentService.run(dto.message, documents, history, user)
        : await this.ragService.ask(dto.message, documents, history);

    const conversation = existing
      ? await this.touch(existing._id)
      : await this.conversationModel.create({
          userId: user.id,
          title: this.toTitle(dto.message),
          documentIds: dto.documentIds ?? [],
        });
    const conversationId = conversation._id;
    const [userMessage, assistantMessage] = await this.messageModel.insertMany([
      { conversationId, role: MessageRole.USER, content: dto.message, sources: [] },
      { conversationId, role: MessageRole.ASSISTANT, content: answer, sources },
    ]);

    return {
      conversation: this.toConversationDto(conversation),
      userMessage: this.toMessageDto(userMessage),
      assistantMessage: this.toMessageDto(assistantMessage),
      answered,
    };
  }

  async findAll(
    { page, limit }: QueryConversationsDto,
    user: UserContext,
  ): Promise<PaginatedConversationsDto> {
    const filter = { userId: user.id };
    const [conversations, total] = await Promise.all([
      this.conversationModel
        .find(filter)
        .sort({ updatedAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      this.conversationModel.countDocuments(filter).exec(),
    ]);
    return {
      data: conversations.map((conversation) => this.toConversationDto(conversation)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async findOne(id: string, user: UserContext): Promise<ConversationDto> {
    return this.toConversationDto(await this.findOwn(id, user));
  }

  async getMessages(
    id: string,
    { limit, before }: QueryMessagesDto,
    user: UserContext,
  ): Promise<MessagesPageDto> {
    const conversation = await this.findOwn(id, user);
    const filter: FilterQuery<MessageDocument> = { conversationId: conversation._id };
    if (before) {
      filter._id = { $lt: new Types.ObjectId(before) };
    }
    // One more than asked, to know whether there are older ones
    const messages = await this.findLatest(filter, limit + 1);
    return {
      data: messages.slice(-limit).map((message) => this.toMessageDto(message)),
      hasMore: messages.length > limit,
    };
  }

  async rename(id: string, title: string, user: UserContext): Promise<ConversationDto> {
    const conversation = await this.findOwn(id, user);
    conversation.title = title;
    return this.toConversationDto(await conversation.save());
  }

  async remove(id: string, user: UserContext): Promise<void> {
    const conversation = await this.findOwn(id, user);
    await conversation.deleteOne();
    await this.messageModel.deleteMany({ conversationId: conversation._id }).exec();
  }

  private async findOwn(id: string, user: UserContext): Promise<ConversationDocument> {
    const conversation = await this.conversationModel
      .findOne({ _id: id, userId: user.id })
      .exec();
    if (!conversation) {
      throw this.notFound();
    }
    return conversation;
  }

  private async findDocumentsForNew(
    ids: string[],
    user: UserContext,
  ): Promise<LibraryDocument[]> {
    const documents = await this.documentsService.findReadable(user, ids);
    if (ids.length > 0 && documents.length < ids.length) {
      // Does not say which, nor whether it belongs to another user
      throw new NotFoundException('Some of the documents do not exist or are not READY');
    }
    return documents;
  }

  /** Moves the conversation to the top of the list. Fails if it was deleted meanwhile. */
  private async touch(id: Types.ObjectId): Promise<ConversationDocument> {
    const conversation = await this.conversationModel
      .findByIdAndUpdate(id, { updatedAt: new Date() }, { new: true })
      .exec();
    if (!conversation) {
      throw this.notFound();
    }
    return conversation;
  }

  private async getHistory(conversationId: Types.ObjectId): Promise<HistoryMessage[]> {
    if (this.historyMessages === 0) {
      return []; // for MongoDB, a limit of 0 means no limit
    }
    const messages = await this.findLatest({ conversationId }, this.historyMessages);
    return messages.map(({ role, content }) => ({
      role: role === MessageRole.USER ? 'user' : 'assistant',
      content,
    }));
  }

  /** The most recent messages, from oldest to newest. */
  private async findLatest(
    filter: FilterQuery<MessageDocument>,
    limit: number,
  ): Promise<MessageDocument[]> {
    const messages = await this.messageModel
      .find(filter)
      .sort({ _id: -1 })
      .limit(limit)
      .exec();
    return messages.reverse();
  }

  private toTitle(message: string): string {
    const characters = Array.from(message.replace(/\s+/g, ' '));
    return characters.length <= MAX_TITLE_LENGTH
      ? characters.join('')
      : `${characters.slice(0, MAX_TITLE_LENGTH - 1).join('').trimEnd()}…`;
  }

  private notFound(): NotFoundException {
    return new NotFoundException('Conversation not found');
  }

  private toConversationDto(conversation: ConversationDocument): ConversationDto {
    return {
      id: conversation._id.toString(),
      title: conversation.title,
      documentIds: conversation.documentIds.map(String),
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
    };
  }

  private toMessageDto(message: MessageDocument): MessageDto {
    return {
      id: message._id.toString(),
      role: message.role,
      content: message.content,
      sources: message.sources.map((source) => ({
        documentId: source.documentId,
        documentTitle: source.documentTitle,
        chunkId: source.chunkId,
        pageNumber: source.pageNumber,
        content: source.content,
        relevance: source.relevance,
      })),
      createdAt: message.createdAt,
    };
  }
}
