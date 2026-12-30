import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { ConversationEntity, ConversationSchema } from './schemas/conversation.schema';
import { MessageEntity, MessageSchema } from './schemas/message.schema';
import { DocumentsModule } from '../documents/documents.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ConversationEntity.name, schema: ConversationSchema },
      { name: MessageEntity.name, schema: MessageSchema },
    ]),
    DocumentsModule,
  ],
  controllers: [ChatController],
  providers: [ChatService],
})
export class ChatModule {}
