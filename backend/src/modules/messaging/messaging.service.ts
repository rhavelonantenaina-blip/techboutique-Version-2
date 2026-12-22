import { Inject, Injectable } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../legacy/security/security.ts';
import type { StaffAttachment } from '../../../../shared/types.ts';
import { StoreRepository } from '../../infrastructure/persistence/store.repository.ts';
import { attachmentStore } from './attachment.store.ts';
import { sendPushToUser, getVapidPublicKey } from './push.service.ts';

@Injectable()
export class MessagingService {
  constructor(@Inject(StoreRepository) private readonly storeRepository: StoreRepository) {}

  contacts(request: AuthenticatedRequest) {
    return { contacts: this.storeRepository.listMessagingContacts(request.staffUser!) };
  }

  conversation(request: AuthenticatedRequest, otherUserId: string) {
    const actor = request.staffUser!;
    const messages = this.storeRepository.getStaffConversation(actor, otherUserId);
    // Mark incoming messages as read when the conversation is opened.
    this.storeRepository.markStaffConversationRead(actor, otherUserId);
    return { messages };
  }

  upload(input: { name?: unknown; type?: unknown; dataBase64?: unknown; size?: unknown }) {
    const result = attachmentStore.save(input);
    if (!result.ok) return { ok: false as const, error: result.error, status: 400 };
    return { ok: true as const, attachment: result.file.attachment, status: 201 };
  }

  resolveFile(request: AuthenticatedRequest, id: string) {
    if (!this.storeRepository.canStaffAccessAttachment(request.staffUser!.id, id)) return null;
    return attachmentStore.resolve(id);
  }

  vapidPublicKey() {
    return { publicKey: getVapidPublicKey() };
  }

  async send(
    request: AuthenticatedRequest,
    input: {
      recipientId?: string;
      body?: string;
      clientMessageId?: string;
      attachment?: StaffAttachment;
    },
  ) {
    const result = this.storeRepository.sendStaffMessage(request.staffUser!, {
      recipientId: String(input.recipientId ?? ''),
      body: String(input.body ?? ''),
      clientMessageId: input.clientMessageId ? String(input.clientMessageId) : undefined,
      attachment: input.attachment,
    });
    if (!result.ok) return { ok: false as const, error: result.error, status: 403 };

    const message = result.message;
    const recipientId = String(input.recipientId ?? '');

    // Push notification au destinataire (non bloquant, ne fait pas échouer l'envoi si le push échoue).
    void (async () => {
      try {
        await sendPushToUser(this.storeRepository, recipientId, {
          title: `Nouveau message de ${message.senderName}`,
          body: message.body || (message.attachment ? `📎 ${message.attachment.name}` : 'Pièce jointe'),
          url: '/admin?module=messaging',
          icon: '/icon.svg',
        });
      } catch {
        // Push failures are non-fatal.
      }
    })();

    return { ok: true as const, message, status: 201 };
  }

  snapshot(request: AuthenticatedRequest) {
    return this.storeRepository.getStaffMessagesSnapshot(request.staffUser!);
  }

  // =========================================================================
  // MESSENGER (conversations typées)
  // =========================================================================

  conversations(request: AuthenticatedRequest) {
    const actor = request.staffUser!;
    return {
      conversations: this.storeRepository.listMessengerConversationsForStaff(actor),
      unread: this.storeRepository.unreadMessengerCount({ type: 'staff', id: actor.id }),
    };
  }

  createConversation(
    request: AuthenticatedRequest,
    input: { kind?: string; participantType?: string; participantId?: string; subject?: string; storeId?: string },
  ) {
    const actor = request.staffUser!;
    const result = this.storeRepository.createMessengerConversation(
      { type: 'staff', id: actor.id },
      {
        kind: (input.kind as 'ADMIN_SUPERADMIN' | 'ADMIN_STAFF' | 'ADMIN_CLIENT') ?? 'ADMIN_STAFF',
        participantType: input.participantType === 'client' ? 'client' : 'staff',
        participantId: String(input.participantId ?? ''),
        subject: input.subject ? String(input.subject) : undefined,
        storeId: input.storeId ? String(input.storeId) : undefined,
      },
    );
    if (!result.ok) return { ok: false as const, error: result.error, status: 403 };
    return { ok: true as const, conversation: result.conversation, status: 201 };
  }

  conversationMessages(request: AuthenticatedRequest, conversationId: string) {
    const actor = request.staffUser!;
    const result = this.storeRepository.getMessengerMessages({ type: 'staff', id: actor.id }, conversationId);
    if (!result.ok) return { ok: false as const, error: result.error, status: 403 };
    this.storeRepository.markMessengerConversationRead({ type: 'staff', id: actor.id }, conversationId);
    return { ok: true as const, conversation: result.conversation, messages: result.messages, status: 200 };
  }

  async postMessage(
    request: AuthenticatedRequest,
    conversationId: string,
    input: { body?: string; clientMessageId?: string; attachment?: StaffAttachment },
  ) {
    const actor = request.staffUser!;
    const result = this.storeRepository.postMessengerMessage({ type: 'staff', id: actor.id }, conversationId, {
      body: String(input.body ?? ''),
      clientMessageId: input.clientMessageId ? String(input.clientMessageId) : undefined,
      attachment: input.attachment,
    });
    if (!result.ok) return { ok: false as const, error: result.error, status: 403 };

    const message = result.message;
    void (async () => {
      try {
        const conv = this.storeRepository.getMessengerMessages({ type: 'staff', id: actor.id }, conversationId);
        if (!conv.ok) return;
        for (const p of conv.conversation.participants) {
          if (p.type === 'staff' && p.id !== actor.id) {
            await sendPushToUser(this.storeRepository, p.id, {
              title: `Nouveau message de ${message.senderName}`,
              body: message.body || (message.attachment ? `📎 ${message.attachment.name}` : 'Pièce jointe'),
              url: '/admin/messenger',
              icon: '/icon.svg',
            });
          }
        }
      } catch {
        // Push failures are non-fatal.
      }
    })();

    return { ok: true as const, message, status: 201 };
  }

  notifications(request: AuthenticatedRequest) {
    const actor = request.staffUser!;
    return {
      notifications: this.storeRepository.listMessengerNotifications({ type: 'staff', id: actor.id }),
      unread: this.storeRepository.unreadMessengerCount({ type: 'staff', id: actor.id }),
    };
  }

  clientContacts(request: AuthenticatedRequest) {
    return { clients: this.storeRepository.listMessengerClientContacts(request.staffUser!) };
  }
}
