import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import {
  AdminDocumentsPageDto,
  AdminDocumentsQueryDto,
  AdminMetricsDto,
  AdminUsersPageDto,
  PageQueryDto,
} from './dto/admin.dto';
import { ConversationEntity } from '../chat/schemas/conversation.schema';
import { MessageEntity, MessageRole } from '../chat/schemas/message.schema';
import { DocumentsService, UserContext } from '../documents/documents.service';
import {
  DocumentEntity,
  DocumentEntityDocument,
} from '../documents/schemas/document.schema';
import { User, UserDocument } from '../users/schemas/user.schema';

const WEEK = 7 * 24 * 60 * 60 * 1000;

/** Read-only. It counts conversations, but never shows what they say. */
@Injectable()
export class AdminService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(DocumentEntity.name)
    private readonly documentModel: Model<DocumentEntityDocument>,
    @InjectModel(ConversationEntity.name)
    private readonly conversationModel: Model<ConversationEntity>,
    @InjectModel(MessageEntity.name)
    private readonly messageModel: Model<MessageEntity>,
    private readonly documentsService: DocumentsService,
  ) {}

  async getMetrics(admin: UserContext): Promise<AdminMetricsDto> {
    const [users, documents, stored, conversations, questionsLastWeek] = await Promise.all([
      this.userModel.countDocuments().exec(),
      this.documentsService.getStats(admin),
      this.documentModel
        .aggregate<{ bytes: number }>([{ $group: { _id: null, bytes: { $sum: '$size' } } }])
        .exec(),
      this.conversationModel.countDocuments().exec(),
      this.messageModel
        .countDocuments({
          role: MessageRole.USER,
          createdAt: { $gte: new Date(Date.now() - WEEK) },
        })
        .exec(),
    ]);
    return {
      users,
      documents,
      storedBytes: stored[0]?.bytes ?? 0,
      conversations,
      questionsLastWeek,
    };
  }

  async listUsers({ page, limit }: PageQueryDto): Promise<AdminUsersPageDto> {
    const [users, total] = await Promise.all([
      this.userModel
        .find()
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      this.userModel.countDocuments().exec(),
    ]);
    const usage = await this.documentModel
      .aggregate<{ _id: Types.ObjectId; documents: number; bytes: number }>([
        { $match: { ownerId: { $in: users.map((user) => user._id) } } },
        { $group: { _id: '$ownerId', documents: { $sum: 1 }, bytes: { $sum: '$size' } } },
      ])
      .exec();
    const byUser = new Map(usage.map((entry) => [entry._id.toString(), entry]));

    return {
      data: users.map((user) => {
        const id = user._id.toString();
        return {
          id,
          name: user.name,
          email: user.email,
          role: user.role,
          documents: byUser.get(id)?.documents ?? 0,
          storedBytes: byUser.get(id)?.bytes ?? 0,
          createdAt: user.createdAt,
        };
      }),
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async listDocuments({
    page,
    limit,
    ownerId,
  }: AdminDocumentsQueryDto): Promise<AdminDocumentsPageDto> {
    const filter = ownerId ? { ownerId } : {};
    const [documents, total] = await Promise.all([
      this.documentModel
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate<{ ownerId: { name: string } | null }>('ownerId', 'name')
        .exec(),
      this.documentModel.countDocuments(filter).exec(),
    ]);
    return {
      data: documents.map((document) => ({
        id: document._id.toString(),
        title: document.title,
        status: document.status,
        size: document.size,
        ownerName: document.ownerId?.name ?? null,
        createdAt: document.createdAt,
      })),
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }
}
