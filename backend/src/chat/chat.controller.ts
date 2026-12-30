import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { IsObjectIdPipe } from '@nestjs/mongoose';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { ChatService } from './chat.service';
import {
  ChatResponseDto,
  ConversationDto,
  MessagesPageDto,
  PaginatedConversationsDto,
  QueryConversationsDto,
  QueryMessagesDto,
  SendMessageDto,
  UpdateConversationDto,
} from './dto/chat.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserContext } from '../documents/documents.service';
import { RateLimit } from '../rate-limit/rate-limit.decorator';

@ApiTags('Chat')
@ApiBearerAuth('JWT')
@Controller()
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post('chat')
  @RateLimit('ai')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Send a message and get the answer',
    description:
      'Creates a conversation, or continues one if `conversationId` is sent. Answers only with the contents of the documents. If it fails, nothing is stored and the message can be sent again.',
  })
  @ApiOkResponse({ type: ChatResponseDto })
  @ApiNotFoundResponse({ description: 'Conversation or documents not found' })
  @ApiConflictResponse({ description: 'There are no documents ready to answer from' })
  async send(
    @Body() dto: SendMessageDto,
    @CurrentUser() user: UserContext,
  ): Promise<ChatResponseDto> {
    return this.chatService.send(dto, user);
  }

  @Get('conversations')
  @ApiOperation({ summary: 'List your conversations, most recent first' })
  @ApiOkResponse({ type: PaginatedConversationsDto })
  async findAll(
    @Query() query: QueryConversationsDto,
    @CurrentUser() user: UserContext,
  ): Promise<PaginatedConversationsDto> {
    return this.chatService.findAll(query, user);
  }

  @Get('conversations/:id')
  @ApiOperation({ summary: 'Get one of your conversations' })
  @ApiOkResponse({ type: ConversationDto })
  @ApiNotFoundResponse({ description: 'Conversation not found' })
  async findOne(
    @Param('id', IsObjectIdPipe) id: string,
    @CurrentUser() user: UserContext,
  ): Promise<ConversationDto> {
    return this.chatService.findOne(id, user);
  }

  @Get('conversations/:id/messages')
  @ApiOperation({ summary: 'Get the latest messages, or the ones before a given one' })
  @ApiOkResponse({ type: MessagesPageDto })
  @ApiNotFoundResponse({ description: 'Conversation not found' })
  async getMessages(
    @Param('id', IsObjectIdPipe) id: string,
    @Query() query: QueryMessagesDto,
    @CurrentUser() user: UserContext,
  ): Promise<MessagesPageDto> {
    return this.chatService.getMessages(id, query, user);
  }

  @Patch('conversations/:id')
  @ApiOperation({ summary: 'Rename a conversation' })
  @ApiOkResponse({ type: ConversationDto })
  @ApiNotFoundResponse({ description: 'Conversation not found' })
  async rename(
    @Param('id', IsObjectIdPipe) id: string,
    @Body() dto: UpdateConversationDto,
    @CurrentUser() user: UserContext,
  ): Promise<ConversationDto> {
    return this.chatService.rename(id, dto.title, user);
  }

  @Delete('conversations/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a conversation and its messages' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'Conversation not found' })
  async remove(
    @Param('id', IsObjectIdPipe) id: string,
    @CurrentUser() user: UserContext,
  ): Promise<void> {
    return this.chatService.remove(id, user);
  }
}
