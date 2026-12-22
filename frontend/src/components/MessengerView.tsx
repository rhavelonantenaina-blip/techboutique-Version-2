import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Maximize2,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Store as StoreIcon,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import type {
  MessengerConversation,
  MessengerMessage,
  PublicStaffUser,
  Store,
} from '../../../shared/types.ts';
import { apiRequest } from '../lib/api.ts';

interface MessengerViewProps {
  staffUser: PublicStaffUser;
  stores?: Store[];
  compact?: boolean;
  onClose?: () => void;
  onExpand?: () => void;
  onUnreadChange?: (count: number) => void;
}

type ConvWithUnread = MessengerConversation & { unreadCount: number };
type FilterTab = 'all' | 'ADMIN_SUPERADMIN' | 'ADMIN_CLIENT' | 'ADMIN_STAFF';

interface StaffContactItem {
  id: string;
  name: string;
  role: string;
  storeIds?: string[];
}

interface ClientContactItem {
  id: string;
  customerId?: string;
  name: string;
  email?: string;
  phone?: string;
}

const KIND_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  ADMIN_SUPERADMIN: ShieldCheck,
  ADMIN_STAFF: Users,
  ADMIN_CLIENT: UserRound,
};

function isSafeUrl(raw?: string): boolean {
  if (!raw) return false;
  return raw.startsWith('/') || raw.startsWith('https://') || raw.startsWith('http://');
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'TB';
}

export function MessengerView({
  staffUser,
  stores = [],
  compact = false,
  onClose,
  onExpand,
  onUnreadChange,
}: MessengerViewProps) {
  const isSuper = staffUser.role === 'SUPERADMIN';
  const [conversations, setConversations] = useState<ConvWithUnread[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessengerMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const storeById = useMemo(() => {
    const map = new Map<string, Store>();
    for (const s of stores) map.set(s.id, s);
    return map;
  }, [stores]);

  const kindLabel = useCallback(
    (kind: string) => {
      if (kind === 'ADMIN_SUPERADMIN') return isSuper ? 'Boutique' : 'Direction';
      if (kind === 'ADMIN_STAFF') return 'Équipe';
      if (kind === 'ADMIN_CLIENT') return 'Client';
      return kind;
    },
    [isSuper],
  );

  const loadConversations = useCallback(async () => {
    try {
      const res = await apiRequest<{ conversations: ConvWithUnread[]; unread?: number }>(
        '/messaging/messenger/conversations',
      );
      setConversations(res.conversations);
      const unreadTotal =
        typeof res.unread === 'number'
          ? res.unread
          : res.conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
      onUnreadChange?.(unreadTotal);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement des conversations.');
    } finally {
      setLoading(false);
    }
  }, [onUnreadChange]);

  const loadMessages = useCallback(async (id: string) => {
    try {
      const res = await apiRequest<{ messages: MessengerMessage[] }>(
        `/messaging/messenger/conversations/${encodeURIComponent(id)}/messages`,
      );
      setMessages(res.messages);
      setConversations((prev) => {
        const next = prev.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c));
        const nextUnread = next.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
        onUnreadChange?.(nextUnread);
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement des messages.');
    }
  }, [onUnreadChange]);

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
    }, 3500);
    return () => window.clearInterval(timer);
  }, [activeId, loadMessages]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadConversations();
    }, 6000);
    return () => window.clearInterval(timer);
  }, [loadConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const totalUnread = useMemo(
    () => conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0),
    [conversations],
  );

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId],
  );

  const activeOtherParticipant = useMemo(() => {
    if (!activeConversation) return null;
    return (
      activeConversation.participants.find((p) => !(p.type === 'staff' && p.id === staffUser.id)) ??
      null
    );
  }, [activeConversation, staffUser.id]);

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return conversations.filter((c) => {
      if (filterTab !== 'all' && c.kind !== filterTab) return false;
      if (!q) return true;
      const other = c.participants.find((p) => !(p.type === 'staff' && p.id === staffUser.id));
      const storeName = c.storeId ? storeById.get(c.storeId)?.name ?? '' : '';
      return `${other?.name ?? ''} ${c.subject} ${c.lastMessagePreview} ${storeName}`
        .toLowerCase()
        .includes(q);
    });
  }, [conversations, filterTab, searchQuery, staffUser.id, storeById]);

  async function send() {
    const text = draft.trim();
    if (!activeId || !text || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await apiRequest<{ message: MessengerMessage }>(
        `/messaging/messenger/conversations/${encodeURIComponent(activeId)}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            body: text,
            clientMessageId: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          }),
        },
      );
      setMessages((prev) => [...prev, res.message]);
      setDraft('');
      setConversations((prev) => {
        const next = prev.map((c) =>
          c.id === activeId
            ? {
                ...c,
                lastMessageAt: res.message.createdAt,
                lastMessagePreview: res.message.body.slice(0, 120),
              }
            : c,
        );
        return next.sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
      });
      inputRef.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Envoi impossible.');
    } finally {
      setSending(false);
    }
  }

  const canCreate =
    staffUser.role === 'ADMIN' ||
    staffUser.role === 'SUPERADMIN' ||
    staffUser.role === 'MANAGER';

  const containerClass = compact
    ? 'flex h-full flex-col overflow-hidden bg-white dark:bg-slate-900'
    : 'flex h-[calc(100vh-170px)] min-h-[560px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900';

  const showListOnMobile = !activeId;
  const showThreadOnMobile = Boolean(activeId);

  return (
    <div className={containerClass}>
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF3FC] text-[#2B4EA2] dark:bg-blue-950/60 dark:text-blue-300">
            <MessageSquare className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate font-display text-sm font-bold text-[#0A2540] dark:text-white">
                Messagerie instantanée
              </h2>
              {totalUnread > 0 && (
                <span className="rounded-full bg-[#DC2626] px-2 py-0.5 text-[10px] font-bold text-white tabular-nums">
                  {totalUnread}
                </span>
              )}
            </div>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {isSuper
                ? 'Échanges directs avec les boutiques, équipes et clients'
                : 'Échanges directs avec la direction, votre équipe et vos clients'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => void loadConversations()}
            className="rounded-xl p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#0A2540] dark:hover:bg-slate-800"
            aria-label="Actualiser les conversations"
            title="Actualiser"
          >
            <RefreshCw className="h-4 w-4" />
          </button>

          {canCreate && (
            <button
              type="button"
              onClick={() => setShowNew(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2B4EA2] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A8A] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className={compact ? 'hidden sm:inline' : ''}>Nouvelle</span>
            </button>
          )}

          {onExpand && (
            <button
              type="button"
              onClick={onExpand}
              className="rounded-xl p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#0A2540] dark:hover:bg-slate-800"
              aria-label="Ouvrir en plein écran"
              title="Plein écran"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#0A2540] dark:hover:bg-slate-800"
              aria-label="Fermer la messagerie"
              title="Fermer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
          {error}
        </div>
      )}

      {/* Body: 2-pane on desktop (or full-width view), smooth toggle on mobile/compact */}
      <div className="flex min-h-0 flex-1">
        {/* Conversation list */}
        <div
          className={`${
            compact
              ? showListOnMobile
                ? 'flex w-full'
                : 'hidden'
              : `${showListOnMobile ? 'flex' : 'hidden'} md:flex md:w-80`
          } w-full shrink-0 flex-col border-r border-slate-200 dark:border-slate-800`}
        >
          {/* Search + filters */}
          <div className="space-y-2.5 border-b border-slate-100 p-3 dark:border-slate-800">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher une discussion…"
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] py-2 pl-9 pr-3 text-xs text-[#0A2540] placeholder:text-slate-400 focus:border-[#2B4EA2] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: 'all', label: 'Toutes' },
                  { id: 'ADMIN_SUPERADMIN', label: isSuper ? 'Boutiques' : 'Direction' },
                  { id: 'ADMIN_CLIENT', label: 'Clients' },
                  { id: 'ADMIN_STAFF', label: 'Équipe' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    filterTab === tab.id
                      ? 'bg-[#2B4EA2] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="p-6 text-center text-xs text-slate-400">Chargement des discussions…</div>
            ) : filteredConversations.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 px-6 py-10 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800">
                  <MessageSquare className="h-5 w-5" />
                </span>
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#0A2540] dark:text-slate-200">
                    {searchQuery || filterTab !== 'all'
                      ? 'Aucune discussion trouvée'
                      : 'Aucune conversation pour le moment'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isSuper
                      ? 'Démarrez un échange avec une boutique ou un client.'
                      : 'Contactez la direction, votre équipe ou un client.'}
                  </p>
                </div>
                {canCreate && (
                  <button
                    type="button"
                    onClick={() => setShowNew(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#EEF3FC] px-3.5 py-2 text-xs font-semibold text-[#2B4EA2] hover:bg-[#E0E9FA]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Démarrer une discussion
                  </button>
                )}
              </div>
            ) : (
              filteredConversations.map((c) => {
                const Icon = KIND_ICON[c.kind] ?? MessageSquare;
                const other = c.participants.find(
                  (p) => !(p.type === 'staff' && p.id === staffUser.id),
                );
                const storeName = c.storeId ? storeById.get(c.storeId)?.name : undefined;
                const isSelected = activeId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setActiveId(c.id)}
                    className={`flex w-full items-start gap-3 border-b border-slate-100 px-3.5 py-3 text-left transition-colors dark:border-slate-800 ${
                      isSelected
                        ? 'bg-[#EEF3FC] dark:bg-blue-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        c.kind === 'ADMIN_CLIENT'
                          ? 'bg-emerald-100 text-emerald-700'
                          : c.kind === 'ADMIN_SUPERADMIN'
                          ? 'bg-[#0A2540] text-white'
                          : 'bg-blue-100 text-blue-700'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-bold text-[#0A2540] dark:text-slate-100">
                          {other?.name ?? c.subject}
                        </p>
                        <span className="shrink-0 text-[10px] text-slate-400 tabular-nums">
                          {formatMessageTime(c.lastMessageAt)}
                        </span>
                      </div>
                      <p className="truncate text-[10px] font-medium text-[#2B4EA2] dark:text-blue-300">
                        {kindLabel(c.kind)}
                        {storeName ? ` · ${storeName}` : ''}
                      </p>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {c.lastMessagePreview || c.subject}
                        </p>
                        {c.unreadCount > 0 && (
                          <span className="shrink-0 rounded-full bg-[#2B4EA2] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white tabular-nums">
                            {c.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Active conversation thread */}
        <div
          className={`${
            compact
              ? showThreadOnMobile
                ? 'flex w-full'
                : 'hidden'
              : `${showThreadOnMobile ? 'flex' : 'hidden'} md:flex`
          } min-w-0 flex-1 flex-col`}
        >
          {!activeConversation ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-slate-400">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800">
                <MessageSquare className="h-6 w-6" />
              </span>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#0A2540] dark:text-slate-200">
                  Sélectionnez une conversation
                </p>
                <p className="text-xs text-slate-500">
                  Ou démarrez un nouvel échange avec une boutique, un membre d&apos;équipe ou un client.
                </p>
              </div>
              {canCreate && (
                <button
                  type="button"
                  onClick={() => setShowNew(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2B4EA2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Nouvelle discussion
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Thread header */}
              <div className="flex items-center gap-3 border-b border-slate-100 bg-[#F8FAFC] px-4 py-3 dark:border-slate-800 dark:bg-slate-800/40">
                <button
                  type="button"
                  onClick={() => setActiveId(null)}
                  className={`${
                    compact ? 'flex' : 'flex md:hidden'
                  } h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200`}
                  aria-label="Retour aux conversations"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0A2540] text-xs font-bold text-white">
                  {getInitials(activeOtherParticipant?.name ?? activeConversation.subject)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-[#0A2540] dark:text-white">
                    {activeOtherParticipant?.name ?? activeConversation.subject}
                  </p>
                  <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {kindLabel(activeConversation.kind)}
                    {activeConversation.storeId && storeById.get(activeConversation.storeId)
                      ? ` · ${storeById.get(activeConversation.storeId)!.name}`
                      : ''}
                    {activeConversation.subject && activeConversation.subject !== 'Nouvelle conversation'
                      ? ` · ${activeConversation.subject}`
                      : ''}
                  </p>
                </div>
              </div>

              {/* Messages */}
              <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-4">
                {messages.length === 0 && (
                  <p className="py-8 text-center text-xs text-slate-400">
                    Aucun message pour le moment. Écrivez votre premier message ci-dessous.
                  </p>
                )}
                {messages.map((m) => {
                  const mine = m.senderId === staffUser.id && m.senderType === 'staff';
                  return (
                    <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs shadow-xs ${
                          mine
                            ? 'rounded-br-md bg-[#2B4EA2] text-white'
                            : 'rounded-bl-md bg-slate-100 text-[#0A2540] dark:bg-slate-800 dark:text-slate-100'
                        }`}
                      >
                        {!mine && (
                          <p className="mb-0.5 text-[10px] font-bold opacity-75">{m.senderName}</p>
                        )}
                        <p className="whitespace-pre-wrap break-words leading-relaxed">{m.body}</p>
                        {m.attachment && isSafeUrl(m.attachment.url) && (
                          <a
                            href={m.attachment.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1.5 inline-block text-[11px] font-medium underline opacity-90"
                          >
                            Pièce jointe : {m.attachment.name}
                          </a>
                        )}
                        <p
                          className={`mt-1 text-right text-[10px] tabular-nums ${
                            mine ? 'text-blue-100' : 'text-slate-400'
                          }`}
                        >
                          {formatMessageTime(m.createdAt)}
                        </p>
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              {/* Composer */}
              <div className="flex items-center gap-2 border-t border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                <input
                  ref={inputRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  placeholder="Écrivez votre message…"
                  className="flex-1 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#0A2540] placeholder:text-slate-400 focus:border-[#2B4EA2] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => void send()}
                  disabled={sending || !draft.trim()}
                  aria-label="Envoyer le message"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2B4EA2] text-white transition-colors hover:bg-[#1E3A8A] disabled:opacity-40"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {showNew && (
        <NewConversationModal
          staffUser={staffUser}
          stores={stores}
          onClose={() => setShowNew(false)}
          onCreated={(id) => {
            setShowNew(false);
            setActiveId(id);
            void loadConversations();
          }}
        />
      )}
    </div>
  );
}

function NewConversationModal({
  staffUser,
  stores,
  onClose,
  onCreated,
}: {
  staffUser: PublicStaffUser;
  stores: Store[];
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const isSuper = staffUser.role === 'SUPERADMIN';
  const [kind, setKind] = useState<'ADMIN_SUPERADMIN' | 'ADMIN_STAFF' | 'ADMIN_CLIENT'>(
    'ADMIN_SUPERADMIN',
  );
  const [participantId, setParticipantId] = useState('');
  const [subject, setSubject] = useState('');
  const [search, setSearch] = useState('');
  const [staffContacts, setStaffContacts] = useState<StaffContactItem[]>([]);
  const [clients, setClients] = useState<ClientContactItem[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const storeById = useMemo(() => {
    const map = new Map<string, Store>();
    for (const s of stores) map.set(s.id, s);
    return map;
  }, [stores]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    setLoadingContacts(true);
    Promise.all([
      apiRequest<{ contacts: StaffContactItem[] }>('/messaging/contacts').catch(() => ({
        contacts: [],
      })),
      apiRequest<{ clients: ClientContactItem[] }>('/messaging/messenger/clients').catch(() => ({
        clients: [],
      })),
    ])
      .then(([staffRes, clientRes]) => {
        if (!active) return;
        setStaffContacts(staffRes.contacts ?? []);
        setClients(clientRes.clients ?? []);
      })
      .finally(() => {
        if (active) setLoadingContacts(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const options = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (kind === 'ADMIN_CLIENT') {
      return clients
        .map((c) => ({
          id: c.id,
          title: c.name,
          subtitle: c.email || c.phone || 'Client',
        }))
        .filter((o) => !q || `${o.title} ${o.subtitle}`.toLowerCase().includes(q));
    }
    const filteredStaff = staffContacts.filter((s) => {
      if (kind === 'ADMIN_SUPERADMIN') {
        return isSuper ? s.role === 'ADMIN' : s.role === 'SUPERADMIN';
      }
      return s.role !== 'ADMIN' && s.role !== 'SUPERADMIN';
    });
    return filteredStaff
      .map((s) => {
        const sNames = (s.storeIds ?? [])
          .map((sid) => storeById.get(sid)?.name)
          .filter(Boolean)
          .join(', ');
        return {
          id: s.id,
          title: s.name,
          subtitle: sNames ? `${s.role} · ${sNames}` : s.role,
          storeId: s.storeIds?.[0],
        };
      })
      .filter((o) => !q || `${o.title} ${o.subtitle}`.toLowerCase().includes(q));
  }, [kind, clients, staffContacts, search, isSuper, storeById]);

  const selectedOption = useMemo(
    () => options.find((o) => o.id === participantId),
    [options, participantId],
  );

  async function submit() {
    if (!participantId) {
      setError('Sélectionnez un destinataire.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const storeId =
        selectedOption && 'storeId' in selectedOption
          ? (selectedOption.storeId as string | undefined)
          : staffUser.storeIds[0];
      const res = await apiRequest<{ conversation: MessengerConversation }>(
        '/messaging/messenger/conversations',
        {
          method: 'POST',
          body: JSON.stringify({
            kind,
            participantType: kind === 'ADMIN_CLIENT' ? 'client' : 'staff',
            participantId,
            subject: subject.trim() || undefined,
            storeId: storeId || undefined,
          }),
        },
      );
      onCreated(res.conversation.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de créer la conversation.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-[#0A2540] dark:text-white">
            Nouvelle discussion
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Category segmented switcher */}
        <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {(
            [
              {
                id: 'ADMIN_SUPERADMIN',
                label: isSuper ? 'Boutiques' : 'Direction',
                icon: isSuper ? StoreIcon : ShieldCheck,
              },
              { id: 'ADMIN_CLIENT', label: 'Clients', icon: UserRound },
              { id: 'ADMIN_STAFF', label: 'Équipe', icon: Users },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = kind === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setKind(t.id);
                  setParticipantId('');
                  setError(null);
                }}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-all ${
                  active
                    ? 'bg-white text-[#2B4EA2] shadow-xs dark:bg-slate-900 dark:text-blue-300'
                    : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {error && (
          <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {error}
          </p>
        )}

        <div className="mt-3 space-y-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrer les destinataires…"
              className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] py-2 pl-9 pr-3 text-xs focus:border-[#2B4EA2] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 dark:border-slate-700 dark:divide-slate-800">
            {loadingContacts ? (
              <p className="p-4 text-center text-xs text-slate-400">Chargement des contacts…</p>
            ) : options.length === 0 ? (
              <p className="p-4 text-center text-xs text-slate-400">
                Aucun contact disponible dans cette catégorie.
              </p>
            ) : (
              options.map((o) => {
                const selected = participantId === o.id;
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setParticipantId(o.id)}
                    className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors ${
                      selected
                        ? 'bg-[#EEF3FC] dark:bg-blue-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                        selected
                          ? 'bg-[#2B4EA2] text-white'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {getInitials(o.title)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold text-[#0A2540] dark:text-slate-100">
                        {o.title}
                      </span>
                      <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {o.subtitle}
                      </span>
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Objet (optionnel)
            </label>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              maxLength={160}
              placeholder="Ex : Suivi de commande, réactivation, stock…"
              className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs focus:border-[#2B4EA2] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={saving || !participantId}
            className="rounded-xl bg-[#2B4EA2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-40"
          >
            {saving ? 'Ouverture…' : 'Démarrer'}
          </button>
        </div>
      </div>
    </div>
  );
}