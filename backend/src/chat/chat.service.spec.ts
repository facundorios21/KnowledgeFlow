import { ConflictException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Model, Types } from 'mongoose';

import { ChatService } from './chat.service';
import { ChatMode } from './dto/chat.dto';
import { ConversationDocument } from './schemas/conversation.schema';
import { MessageDocument, MessageRole } from './schemas/message.schema';
import { AgentService } from '../agent/agent.service';
import { DocumentsService } from '../documents/documents.service';
import { RagService } from '../documents/rag/rag.service';

describe('ChatService', () => {
  const user = { id: 'user-1', role: 'USER' };
  const documents = [{ id: 'doc-1', title: 'Reglamento' }];
  const conversation = {
    _id: new Types.ObjectId(),
    title: 'Vacaciones',
    documentIds: [new Types.ObjectId()],
  };
  const conversationId = conversation._id.toString();
  const source = { documentId: 'doc-1', chunkId: 'c1', content: 'texto', relevance: 0.9 };

  const exec = (value: unknown) => ({ exec: () => Promise.resolve(value) });
  const conversationModel = {
    findOne: jest.fn(),
    findByIdAndUpdate: jest.fn(),
    create: jest.fn(),
  };
  const messageModel = { find: jest.fn(), insertMany: jest.fn() };
  const documentsService = { findReadable: jest.fn() };
  const rag = { ask: jest.fn() };
  const agent = { run: jest.fn() };

  const createService = (historyMessages = 6) =>
    new ChatService(
      new ConfigService({ chat: { historyMessages } }),
      conversationModel as unknown as Model<ConversationDocument>,
      messageModel as unknown as Model<MessageDocument>,
      documentsService as unknown as DocumentsService,
      rag as unknown as RagService,
      agent as unknown as AgentService,
    );

  /** As the database returns them: newest first. */
  const givenMessages = (messages: object[]) => {
    const limit = jest.fn().mockReturnValue(exec(messages));
    messageModel.find.mockReturnValue({ sort: () => ({ limit }) });
    return limit;
  };

  beforeEach(() => {
    jest.resetAllMocks();
    documentsService.findReadable.mockResolvedValue(documents);
    rag.ask.mockResolvedValue({ answered: true, answer: '14 días', sources: [source] });
    conversationModel.findOne.mockReturnValue(exec(conversation));
    conversationModel.findByIdAndUpdate.mockReturnValue(exec(conversation));
    conversationModel.create.mockImplementation((data: object) =>
      Promise.resolve({ _id: conversation._id, ...data }),
    );
    messageModel.insertMany.mockImplementation((items: object[]) =>
      Promise.resolve(items.map((item) => ({ _id: new Types.ObjectId(), ...item }))),
    );
  });

  describe('send', () => {
    it('creates a conversation with the question and its answer', async () => {
      const message = `¿Cuántos días de vacaciones hay?\n${'x'.repeat(100)}`;
      const result = await createService().send({ message }, user);

      expect(rag.ask).toHaveBeenCalledWith(message, documents, []);
      expect(result.answered).toBe(true);
      expect(result.conversation.id).toBe(conversationId);
      expect(result.conversation.title).toMatch(/^¿Cuántos días de vacaciones hay\? x+…$/);
      expect(result.conversation.title).toHaveLength(80);
      expect(result.userMessage).toMatchObject({ role: MessageRole.USER, content: message });
      expect(result.assistantMessage).toMatchObject({
        role: MessageRole.ASSISTANT,
        content: '14 días',
        sources: [source],
      });
    });

    it('continues a conversation with its documents and its history in order', async () => {
      const limit = givenMessages([
        { role: MessageRole.ASSISTANT, content: '14 días' },
        { role: MessageRole.USER, content: '¿Vacaciones?' },
      ]);

      await createService().send({ message: '¿Y parcial?', conversationId }, user);

      expect(conversationModel.findOne).toHaveBeenCalledWith({
        _id: conversationId,
        userId: 'user-1',
      });
      expect(documentsService.findReadable).toHaveBeenCalledWith(user, [
        conversation.documentIds[0].toString(),
      ]);
      expect(limit).toHaveBeenCalledWith(6);
      expect(rag.ask).toHaveBeenCalledWith('¿Y parcial?', documents, [
        { role: 'user', content: '¿Vacaciones?' },
        { role: 'assistant', content: '14 días' },
      ]);
      expect(conversationModel.create).not.toHaveBeenCalled();
    });

    it('lets the agent answer only when it is asked for', async () => {
      agent.run.mockResolvedValue({ answered: true, answer: 'del agente', sources: [] });
      const result = await createService().send(
        { message: 'Resumí todo', mode: ChatMode.AGENT },
        user,
      );
      expect(agent.run).toHaveBeenCalledWith('Resumí todo', documents, [], user);
      expect(rag.ask).not.toHaveBeenCalled();
      expect(result.assistantMessage.content).toBe('del agente');
    });

    it('can work without history', async () => {
      await createService(0).send({ message: '¿Y?', conversationId }, user);
      expect(messageModel.find).not.toHaveBeenCalled();
      expect(rag.ask).toHaveBeenCalledWith('¿Y?', documents, []);
    });

    it('stores nothing when the AI fails', async () => {
      rag.ask.mockRejectedValue(new Error('caído'));
      await expect(createService().send({ message: '¿?' }, user)).rejects.toThrow('caído');
      expect(conversationModel.create).not.toHaveBeenCalled();
      expect(messageModel.insertMany).not.toHaveBeenCalled();
    });

    it('does not leave messages of a conversation deleted meanwhile', async () => {
      givenMessages([]);
      conversationModel.findByIdAndUpdate.mockReturnValue(exec(null));
      await expect(
        createService().send({ message: '¿?', conversationId }, user),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(messageModel.insertMany).not.toHaveBeenCalled();
    });

    it.each([
      ['a conversation of another user', { conversationId }, NotFoundException],
      ['documents the user cannot read', { documentIds: ['a', 'b'] }, NotFoundException],
      ['no documents at all', {}, ConflictException],
    ])('does not call the AI with %s', async (_, dto, expected) => {
      conversationModel.findOne.mockReturnValue(exec(null));
      documentsService.findReadable.mockResolvedValue([]);
      await expect(
        createService().send({ message: '¿?', ...dto }, user),
      ).rejects.toBeInstanceOf(expected);
      expect(rag.ask).not.toHaveBeenCalled();
    });
  });

  it('pages the messages from the newest, each page in chronological order', async () => {
    const stored = ['3', '2', '1'].map((content) => ({
      _id: new Types.ObjectId(),
      content,
      sources: [],
    }));
    const limit = givenMessages(stored);
    const before = new Types.ObjectId().toString();

    const page = await createService().getMessages(conversationId, { limit: 2, before }, user);

    expect(messageModel.find).toHaveBeenCalledWith({
      conversationId: conversation._id,
      _id: { $lt: new Types.ObjectId(before) },
    });
    expect(limit).toHaveBeenCalledWith(3);
    expect(page.data.map(({ content }) => content)).toEqual(['2', '3']);
    expect(page.hasMore).toBe(true);
  });
});
