import { Body, Controller, Get, Inject, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import fs from 'node:fs';
import type { Response } from 'express';
import type { AuthenticatedRequest } from '../../legacy/security/security.ts';
import type { StaffAttachment } from '../../../../shared/types.ts';
import { StoreRepository } from '../../infrastructure/persistence/store.repository.ts';
import { StaffAuthGuard } from '../auth/guards/staff.guard.ts';
import { MessagingService } from './messaging.service.ts';

@Controller('api/v1/messaging')
@UseGuards(StaffAuthGuard)
export class MessagingController {
  constructor(
    @Inject(MessagingService) private readonly messaging: MessagingService,
    @Inject(StoreRepository) private readonly storeRepository: StoreRepository,
  ) {}

  @Get('contacts')
  contacts(@Req() request: AuthenticatedRequest) {
    return this.messaging.contacts(request);
  }

  @Get('snapshot')
  snapshot(@Req() request: AuthenticatedRequest) {
    return this.messaging.snapshot(request);
  }

  @Get('conversation/:userId')
  conversation(@Req() request: AuthenticatedRequest, @Param('userId') userId: string) {
    return this.messaging.conversation(request, userId);
  }

  @Get('push/vapid-public-key')
  vapidPublicKey() {
    return this.messaging.vapidPublicKey();
  }

  @Post('push/subscribe')
  subscribePush(
    @Req() request: AuthenticatedRequest,
    @Body() body: { endpoint?: string; p256dh?: string; auth?: string },
  ) {
    const endpoint = String(body?.endpoint ?? '').trim();
    const p256dh = String(body?.p256dh ?? '').trim();
    const auth = String(body?.auth ?? '').trim();
    if (!endpoint || !p256dh || !auth) {
      return { status: 400, json: { error: 'Abonnement push incomplet.' } };
    }
    const result = this.storeRepository.subscribePush(request.staffUser!, { endpoint, p256dh, auth });
    if (!result.ok) return { status: 400, json: { error: result.error } };
    return { status: 201, json: { subscription: result.subscription } };
  }

  @Post('push/unsubscribe')
  unsubscribePush(
    @Req() request: AuthenticatedRequest,
    @Body() body: { endpoint?: string },
  ) {
    const result = this.storeRepository.unsubscribePush(request.staffUser!, String(body?.endpoint ?? ''));
    if (!result.ok) return { status: 400, json: { error: result.error } };
    return { status: 200, json: { ok: true } };
  }

  @Post('upload')
  upload(
    @Body() body: { name?: string; type?: string; dataBase64?: string; size?: number },
    @Res() response: Response,
  ): void {
    const result = this.messaging.upload(body ?? {});
    if (!result.ok) {
      response.status(result.status).json({ error: result.error });
      return;
    }
    response.status(result.status).json({ attachment: result.attachment });
  }

  @Get('files/:id')
  file(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Res() response: Response): void {
    const resolved = this.messaging.resolveFile(request, id);
    if (!resolved) {
      response.status(404).json({ error: 'Fichier introuvable.' });
      return;
    }
    const stat = fs.statSync(resolved.absolutePath);
    response.setHeader('Content-Length', stat.size);
    response.setHeader('Cache-Control', 'private, max-age=86400');
    response.sendFile(resolved.absolutePath, (err) => {
      if (err && !response.headersSent) {
        response.status(500).json({ error: 'Erreur de lecture du fichier.' });
      }
    });
  }

  @Post('send')
  async send(
    @Req() request: AuthenticatedRequest,
    @Body() body: { recipientId?: string; body?: string; clientMessageId?: string; attachment?: StaffAttachment },
    @Res() response: Response,
  ): Promise<void> {
    const result = await this.messaging.send(request, body ?? {});
    response.status(result.status).json(
      result.ok ? { message: result.message } : { error: result.error },
    );
  }

  // =========================================================================
  // MESSENGER (conversations typées : ADMIN↔SUPERADMIN, ADMIN↔employés, ADMIN↔clients)
  // =========================================================================

  @Get('messenger/conversations')
  messengerConversations(@Req() request: AuthenticatedRequest) {
    return this.messaging.conversations(request);
  }

  @Post('messenger/conversations')
  createMessengerConversation(
    @Req() request: AuthenticatedRequest,
    @Body() body: { kind?: string; participantType?: string; participantId?: string; subject?: string; storeId?: string },
    @Res() response: Response,
  ): void {
    const result = this.messaging.createConversation(request, body ?? {});
    response.status(result.status).json(
      result.ok ? { conversation: result.conversation } : { error: result.error },
    );
  }

  @Get('messenger/conversations/:id/messages')
  messengerMessages(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Res() response: Response): void {
    const result = this.messaging.conversationMessages(request, id);
    response.status(result.status).json(
      result.ok
        ? { conversation: result.conversation, messages: result.messages }
        : { error: result.error },
    );
  }

  @Post('messenger/conversations/:id/messages')
  async postMessengerMessage(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: { body?: string; clientMessageId?: string; attachment?: StaffAttachment },
    @Res() response: Response,
  ): Promise<void> {
    const result = await this.messaging.postMessage(request, id, body ?? {});
    response.status(result.status).json(
      result.ok ? { message: result.message } : { error: result.error },
    );
  }

  @Post('messenger/conversations/:id/read')
  readMessengerConversation(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    const count = this.storeRepository.markMessengerConversationRead({ type: 'staff', id: request.staffUser!.id }, id);
    return { ok: true, marked: count };
  }

  @Get('messenger/notifications')
  messengerNotifications(@Req() request: AuthenticatedRequest) {
    return this.messaging.notifications(request);
  }

  @Get('messenger/clients')
  messengerClients(@Req() request: AuthenticatedRequest) {
    return this.messaging.clientContacts(request);
  }
}
