import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquare, Plus, Send, ShieldCheck, Store, Users, RefreshCw } from 'lucide-react';
import type {
  MessengerConversation,
  MessengerMessage,
  PublicStaffUser,
} from '../../../shared/types.ts';
import { apiRequest } from '../lib/api.ts';

interface MessengerViewProps {
  staffUser: PublicStaffUser;
}

type ConvWithUnread = MessengerConversation & { unreadCount: number };

const KIND_LABELS: Record<string, string> = {
  ADMIN_SUPERADMIN: 'Admin ↔ Superadmin',
  ADMIN_STAFF: 'Admin ↔ Employé',
  ADMIN_CLIENT: 'Admin ↔ Client',
};

const KIND_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  ADMIN_SUPERADMIN: ShieldCheck,
  ADMIN_STAFF: Users,
  ADMIN_CLIENT: Store,
};

export function MessengerView({ staffUser }: MessengerViewProps) {
  const [conversations, setConversations] = useState<ConvWithUnread[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessengerMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      const res = await apiRequest<{ conversations: ConvWithUnread[] }>('/messaging/messenger/conversations');
      setConversations(res.conversations);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMessages = useCallback(async (id: string) => {
    try {
      const res = await apiRequest<{ messages: MessengerMessage[] }>(
        `/messaging/messenger/conversations/${id}/messages`,
      );
      setMessages(res.messages);
      setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement des messages.');
    }
  }, []);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    void loadMessages(activeId);
    const timer = window.setInterval(() => {
      void loadMessages(activeId);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [activeId, loadMessages]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadConversations();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [loadConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const totalUnread = useMemo(
    () => conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0),
    [conversations],
  );

  async function send() {
    if (!activeId || (!draft.trim() && !sending)) return;
    setSending(true);
    try {
      const res = await apiRequest<{ message: MessengerMessage }>(
        `/messaging/messenger/conversations/${activeId}/messages`,
        { method: 'POST', body: JSON.stringify({ body: draft }) },
      );
      setMessages((prev) => [...prev, res.message]);
      setDraft('');
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeId
            ? { ...c, lastMessageAt: res.message.createdAt, lastMessagePreview: res.message.body.slice(0, 120) }
            : c,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Envoi impossible.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex h-[calc(100vh-220px)] min-h-[520px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-5 w-5 text-[#2563EB]" />
          <h2 className="font-display text-sm font-bold text-[#0A2540] dark:text-white">Messagerie</h2>
          {totalUnread > 0 && (
            <span className="rounded-full bg-[#DC2626] px-2 py-0.5 text-[10px] font-bold text-white">{totalUnread}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadConversations()}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Actualiser"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          {(staffUser.role === 'ADMIN' || staffUser.role === 'SUPERADMIN') && (
            <button
              type="button"
              onClick={() => setShowNew(true)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              <Plus className="h-3.5 w-3.5" />
              Nouvelle
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
          {error}
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* Liste des conversations */}
        <div className="w-full shrink-0 overflow-y-auto border-r border-slate-200 sm:w-72 dark:border-slate-800">
          {loading ? (
            <div className="p-4 text-xs text-slate-400">Chargement…</div>
          ) : conversations.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              Aucune conversation. Créez-en une avec un superadmin, un employé ou un client.
            </div>
          ) : (
            conversations.map((c) => {
              const Icon = KIND_ICON[c.kind] ?? MessageSquare;
              const other = c.participants.find((p) => !(p.type === 'staff' && p.id === staffUser.id));
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveId(c.id)}
                  className={`flex w-full items-start gap-2.5 border-b border-slate-100 px-3 py-3 text-left transition-colors dark:border-slate-800 ${
                    activeId === c.id ? 'bg-[#EFF6FF] dark:bg-blue-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0A2540] text-white">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-bold text-[#0A2540] dark:text-slate-100">
                        {other?.name ?? c.subject}
                      </p>
                      {c.unreadCount > 0 && (
                        <span className="shrink-0 rounded-full bg-[#2563EB] px-1.5 text-[10px] font-bold text-white">
                          {c.unreadCount}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[10px] text-slate-400">{KIND_LABELS[c.kind] ?? c.kind}</p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{c.lastMessagePreview || c.subject}</p>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Fil de discussion */}
        <div className="hidden min-w-0 flex-1 flex-col sm:flex">
          {!activeId ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 text-slate-400">
              <MessageSquare className="h-8 w-8" />
              <p className="text-xs">Sélectionnez une conversation</p>
            </div>
          ) : (
            <>
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
                {messages.length === 0 && (
                  <p className="text-center text-xs text-slate-400">Aucun message. Démarrez la discussion.</p>
                )}
                {messages.map((m) => {
                  const mine = m.senderId === staffUser.id && m.senderType === 'staff';
                  return (
                    <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[75%] rounded-2xl px-3.5 py-2 text-xs ${
                          mine
                            ? 'bg-[#2563EB] text-white'
                            : 'bg-slate-100 text-[#0A2540] dark:bg-slate-800 dark:text-slate-100'
                        }`}
                      >
                        {!mine && <p className="mb-0.5 text-[10px] font-bold opacity-70">{m.senderName}</p>}
                        <p className="whitespace-pre-wrap break-words">{m.body}</p>
                        {m.attachment && (
                          <a
                            href={m.attachment.url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-block text-[10px] underline opacity-80"
                          >
                            📎 {m.attachment.name}
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>
              <div className="flex items-center gap-2 border-t border-slate-200 p-3 dark:border-slate-800">
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  placeholder="Écrivez un message…"
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="button"
                  onClick={() => void send()}
                  disabled={sending || !draft.trim()}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {showNew && (
        <NewConversationModal
          staffUser={staffUser}
          onClose={() => setShowNew(false)}
          onCreated={(id) => {
            setShowNew(false);
            setActiveId(id);
            void loadConversations();
          }}
        />
      )}

      {/* Bouton flottant nouvelle discussion (style WhatsApp) */}
      <button
        type="button"
        onClick={() => setShowNew(true)}
        className="fixed bottom-6 right-6 z-50 rounded-full bg-[#2563EB] p-3 shadow-xl text-white hover:bg-[#1D4ED8] transition-colors"
        aria-label="Nouvelle discussion"
      >
        <Plus className="h-5 w-5" />
      </button>
    </div>
  );
}

function NewConversationModal({
  staffUser,
  onClose,
  onCreated,
}: {
  staffUser: PublicStaffUser;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const isSuper = staffUser.role === 'SUPERADMIN';
  const [kind, setKind] = useState<string>(isSuper ? 'ADMIN_SUPERADMIN' : 'ADMIN_STAFF');
  const [participantType, setParticipantType] = useState<'staff' | 'client'>('staff');
  const [participantId, setParticipantId] = useState('');
  const [subject, setSubject] = useState('');
  const [staffContacts, setStaffContacts] = useState<{ id: string; name: string; role: string }[]>([]);
  const [clients, setClients] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void apiRequest<{ contacts: { id: string; name: string; role: string }[] }>('/messaging/contacts')
      .then((r) => setStaffContacts(r.contacts))
      .catch(() => undefined);
    void apiRequest<{ customers: { id: string; name: string }[] }>('/customers')
      .then((r) => setClients(r.customers ?? []))
      .catch(() => undefined);
  }, []);

  const options = participantType === 'staff' ? staffContacts : clients;

  async function submit() {
    if (!participantId) {
      setError('Sélectionnez un participant.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest<{ conversation: MessengerConversation }>('/messaging/messenger/conversations', {
        method: 'POST',
        body: JSON.stringify({ kind, participantType, participantId, subject: subject || undefined }),
      });
      onCreated(res.conversation.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création impossible.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="font-display text-sm font-bold text-[#0A2540] dark:text-white">Nouvelle conversation</h3>
        {error && <p className="mt-2 text-xs font-medium text-red-600">{error}</p>}

        <label className="mt-4 block text-[11px] font-semibold text-slate-500">Type</label>
        <select
          value={kind}
          onChange={(e) => {
            const k = e.target.value;
            setKind(k);
            setParticipantType(k === 'ADMIN_CLIENT' ? 'client' : 'staff');
            setParticipantId('');
          }}
          className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
        >
          {isSuper ? (
            <option value="ADMIN_SUPERADMIN">Admin ↔ Superadmin</option>
          ) : (
            <option value="ADMIN_SUPERADMIN">Admin ↔ Superadmin</option>
          )}
          <option value="ADMIN_STAFF">Admin ↔ Employé</option>
          <option value="ADMIN_CLIENT">Admin ↔ Client (réclamation)</option>
        </select>

        <label className="mt-3 block text-[11px] font-semibold text-slate-500">Participant</label>
        <select
          value={participantId}
          onChange={(e) => setParticipantId(e.target.value)}
          className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="">Choisir…</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
              {'role' in o && o.role ? ` (${o.role})` : ''}
            </option>
          ))}
        </select>

        <label className="mt-3 block text-[11px] font-semibold text-slate-500">Sujet (optionnel)</label>
        <input
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Objet de la demande"
          className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
        />

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl px-3 py-2 text-xs font-semibold text-slate-500">
            Annuler
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={saving}
            className="rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            {saving ? 'Création…' : 'Créer'}
          </button>
        </div>
      </div>
    </div>
  );
}