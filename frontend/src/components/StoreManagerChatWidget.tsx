import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MessageCircle, RotateCcw, Send, Store as StoreIcon, X } from 'lucide-react';
import { formatAriary } from '../../../shared/rules.ts';
import type { Product, ProductVariant, PublicClientAccount, Store } from '../../../shared/types.ts';

export interface StoreChatMessage {
  id: string;
  sender: 'customer' | 'manager';
  authorName: string;
  body: string;
  timestamp: string;
}

export interface StoreManagerProfile {
  name: string;
  roleTitle: string;
}

interface StoreManagerChatWidgetProps {
  store: Store;
  product: Product;
  variant: ProductVariant;
  effectivePrice: number;
  availableStock: number;
  isDigital: boolean;
  clientAccount: PublicClientAccount | null;
  isOpen: boolean;
  onToggleOpen: (open: boolean) => void;
}

const STORE_MANAGER_DIRECTORY: Record<string, StoreManagerProfile> = {
  'store-technova': { name: 'Haja Andriamanantena', roleTitle: 'Responsable TechNova' },
  'store-infoconnect': { name: 'Feno Rakotomanga', roleTitle: 'Responsable InfoConnect' },
  'store-modastyle': { name: 'Miora Rasoanaivo', roleTitle: 'Responsable ModaStyle' },
  'store-urbanshoes': { name: 'Tovo Randrianasolo', roleTitle: 'Responsable UrbanShoes' },
  'store-digimedia': { name: 'Lanto Razafindrabe', roleTitle: 'Responsable DigiMedia' },
  'store-medialearn': { name: 'Sitraka Raharison', roleTitle: 'Responsable MediaLearn' },
};

export function getStoreManagerProfile(store: Store): StoreManagerProfile {
  return (
    STORE_MANAGER_DIRECTORY[store.id] ?? {
      name: `Équipe ${store.name}`,
      roleTitle: `Responsable ${store.name}`,
    }
  );
}

export function buildStoreManagerReply(params: {
  question: string;
  store: Store;
  product: Product;
  variant: ProductVariant;
  effectivePrice: number;
  availableStock: number;
  isDigital: boolean;
}): string {
  const { question, store, product, variant, effectivePrice, availableStock, isDigital } = params;
  const q = question.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

  if (/(stock|dispo|disponibilite|quantite|reste|variante|taille|pointure|couleur)/.test(q)) {
    if (isDigital) {
      return `Pour "${product.name}" (${variant.name}), l'accès numérique est disponible immédiatement après validation du paiement, sans limite de stock.`;
    }
    return availableStock > 0
      ? `Oui, la variante "${variant.name}" de "${product.name}" est bien en stock dans notre boutique ${store.name} (${store.city}) : ${availableStock} unité(s) disponible(s) à ${formatAriary(effectivePrice)}.`
      : `La variante "${variant.name}" est actuellement en réapprovisionnement chez ${store.name}. Vous pouvez sélectionner une autre variante ou activer l'alerte stock.`;
  }

  if (/(livraison|delai|expedition|retrait|adresse|recup|horaire|click)/.test(q)) {
    const hours = store.openingHours ? ` Horaires : ${store.openingHours}.` : '';
    const dispatch = store.avgDispatchHours ? ` Préparation sous ${store.avgDispatchHours}h.` : '';
    const est = product.deliveryEstimate || 'Livraison rapide ou retrait en boutique.';
    return `${est}${dispatch} Retrait possible chez ${store.name} (${store.address || store.city}).${hours}`;
  }

  if (/(garantie|retour|sav|echange|remboursement)/.test(q)) {
    const warranty = product.warranty || 'Garantie boutique TechBoutique incluse.';
    const ret = product.returnPolicy || 'Retours acceptés sous 14 jours.';
    return `${warranty} De plus, chez ${store.name}, ${ret}`;
  }

  if (/(prix|tarif|remise|promo|b2b|lot|devis|facture)/.test(q)) {
    return `Le tarif actuel pour "${variant.name}" est de ${formatAriary(effectivePrice)} TTC (TVA ${product.tvaRate}% incluse). Pour un achat en volume ou une facture pro, nous pouvons établir un devis dédié.`;
  }

  return `Merci pour votre message ! Je suis le responsable de ${store.name} (${store.city}). "${product.name}" (${variant.name}) est proposé à ${formatAriary(effectivePrice)}${!isDigital ? ` avec ${availableStock} unité(s) disponible(s)` : ''}. Dites-moi ce que vous souhaitez vérifier avant votre commande.`;
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

const QUICK_PROMPTS = [
  'Stock disponible pour cette variante ?',
  'Quel est le délai de livraison ou retrait ?',
  'Quelles sont les conditions de garantie ?',
];

export const StoreManagerChatWidget: React.FC<StoreManagerChatWidgetProps> = ({
  store,
  product,
  variant,
  effectivePrice,
  availableStock,
  isDigital,
  clientAccount,
  isOpen,
  onToggleOpen,
}) => {
  const manager = useMemo(() => getStoreManagerProfile(store), [store]);
  const threadKey = `${store.id}::${product.id}`;

  const [threads, setThreads] = useState<Record<string, StoreChatMessage[]>>({});
  const [unreadByThread, setUnreadByThread] = useState<Record<string, number>>({});
  const [draft, setDraft] = useState('');
  const [isTyping, setIsTyping] = useState(false);

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const replyTimerRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const messages = useMemo<StoreChatMessage[]>(() => {
    const existing = threads[threadKey];
    if (existing && existing.length > 0) return existing;
    return [
      {
        id: `welcome-${threadKey}`,
        sender: 'manager',
        authorName: manager.name,
        body: `Bonjour${clientAccount?.name ? ` ${clientAccount.name.split(' ')[0]}` : ''} ! Je suis ${manager.name}, responsable de ${store.name} (${store.city}). Une question sur "${product.name}" ?`,
        timestamp: nowTimeLabel(),
      },
    ];
  }, [threads, threadKey, manager.name, clientAccount?.name, store.name, store.city, product.name]);

  const unreadCount = isOpen ? 0 : unreadByThread[threadKey] ?? 1;

  useEffect(() => {
    if (isOpen) {
      setUnreadByThread((prev) => ({ ...prev, [threadKey]: 0 }));
      window.setTimeout(() => {
        listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        inputRef.current?.focus();
      }, 60);
    }
  }, [isOpen, threadKey]);

  useEffect(() => {
    if (isOpen) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, isTyping, isOpen]);

  useEffect(() => {
    return () => {
      if (replyTimerRef.current !== null) {
        window.clearTimeout(replyTimerRef.current);
      }
    };
  }, []);

  function sendCustomerMessage(rawText: string) {
    const text = rawText.trim();
    if (!text) return;

    const currentThreadKey = threadKey;
    const customerLabel = clientAccount?.name || 'Vous';
    const userMsg: StoreChatMessage = {
      id: `msg-u-${Date.now()}`,
      sender: 'customer',
      authorName: customerLabel,
      body: text,
      timestamp: nowTimeLabel(),
    };

    setThreads((prev) => {
      const base = prev[currentThreadKey] ?? messages;
      return { ...prev, [currentThreadKey]: [...base, userMsg] };
    });
    setDraft('');
    setIsTyping(true);

    if (replyTimerRef.current !== null) {
      window.clearTimeout(replyTimerRef.current);
    }

    const replyBody = buildStoreManagerReply({
      question: text,
      store,
      product,
      variant,
      effectivePrice,
      availableStock,
      isDigital,
    });

    replyTimerRef.current = window.setTimeout(() => {
      const replyMsg: StoreChatMessage = {
        id: `msg-m-${Date.now()}`,
        sender: 'manager',
        authorName: manager.name,
        body: replyBody,
        timestamp: nowTimeLabel(),
      };
      setThreads((prev) => {
        const current = prev[currentThreadKey] ?? [userMsg];
        return { ...prev, [currentThreadKey]: [...current, replyMsg] };
      });
      setIsTyping(false);
    }, 550);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    sendCustomerMessage(draft);
  }

  function handleResetThread() {
    if (replyTimerRef.current !== null) {
      window.clearTimeout(replyTimerRef.current);
    }
    setIsTyping(false);
    setThreads((prev) => {
      const next = { ...prev };
      delete next[threadKey];
      return next;
    });
  }

  return (
    <div data-testid="store-manager-chat-container" className="fixed right-4 bottom-4 z-40 flex flex-col items-end gap-3">
      {isOpen && (
        <section
          role="dialog"
          aria-label={`Messagerie directe avec ${manager.roleTitle}`}
          data-testid="store-manager-chat-window"
          className="flex max-h-[min(540px,calc(100vh-6rem))] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_20px_50px_rgba(10,37,64,0.22)] transition-all duration-[180ms] dark:border-slate-700 dark:bg-slate-900 dark:shadow-[0_24px_60px_rgba(2,6,23,0.8)] sm:w-[380px]"
        >
          {/* Store-themed top bar accent */}
          <div className="store-themed-bar h-1.5 w-full shrink-0" />

          {/* Chat Header */}
          <header className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#FAFBFD] px-4 py-3 dark:border-slate-800 dark:bg-slate-900/95">
            <div className="flex min-w-0 items-center gap-2.5">
              {store.image ? (
                <img
                  src={store.image}
                  alt={store.name}
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 shrink-0 rounded-full border border-[#E2E8F0] object-cover dark:border-slate-700"
                />
              ) : (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E2E8F0] bg-[#EEF2F7] text-[#0A2540] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <StoreIcon className="h-4 w-4" />
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate font-display text-xs font-bold text-[#0A2540] dark:text-slate-100">
                  {manager.name}
                </p>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {manager.roleTitle} · {store.city}
                  {store.responseRate ? ` · Rép. ${store.responseRate}%` : ''}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={handleResetThread}
                aria-label="Réinitialiser la conversation"
                title="Nouvelle conversation"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-[#0A2540] dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onToggleOpen(false)}
                aria-label="Fermer la fenêtre de chat"
                data-testid="close-store-chat"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-[#0A2540] dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Product Context Strip */}
          <div className="store-themed-soft flex items-center justify-between gap-2 border-b px-4 py-2 text-[11px]">
            <div className="flex min-w-0 items-center gap-1.5 font-medium text-[#0A2540] dark:text-slate-200">
              <StoreIcon className="store-themed-text h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{product.name}</span>
            </div>
            <span className="shrink-0 font-bold tabular-nums text-[#0A2540] dark:text-slate-100">
              {formatAriary(effectivePrice)}
            </span>
          </div>

          {/* Message Feed */}
          <div
            data-testid="store-chat-messages"
            className="flex-1 space-y-3 overflow-y-auto bg-[#F8FAFC] p-4 dark:bg-slate-950/60"
          >
            {messages.map((msg) => {
              const isCustomer = msg.sender === 'customer';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isCustomer ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      isCustomer
                        ? 'store-themed-btn rounded-br-sm text-white shadow-sm'
                        : 'rounded-bl-sm border border-[#E2E8F0] bg-white text-[#0A2540] shadow-xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {msg.body}
                  </div>
                  <span className="mt-1 px-1 text-[10px] tabular-nums text-slate-400 dark:text-slate-500">
                    {msg.authorName} · {msg.timestamp}
                  </span>
                </div>
              );
            })}

            {isTyping && (
              <div className="flex items-start">
                <div className="rounded-2xl rounded-bl-sm border border-[#E2E8F0] bg-white px-3.5 py-2 text-[11px] font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                  {manager.name} rédige une réponse...
                </div>
              </div>
            )}
            <div ref={listEndRef} />
          </div>

          {/* Quick Question Prompts */}
          <div className="flex gap-1.5 overflow-x-auto border-t border-[#E2E8F0] bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={isTyping}
                onClick={() => sendCustomerMessage(prompt)}
                className="whitespace-nowrap shrink-0 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#0A2540] transition-colors hover:border-[#2563EB]/40 hover:bg-[#EFF6FF] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Input Composer */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-[#E2E8F0] bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
          >
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={`Écrire à ${store.name}...`}
              aria-label={`Message pour ${manager.roleTitle}`}
              data-testid="store-chat-input"
              className="min-w-0 flex-1 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#0A2540] placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-950"
            />
            <button
              type="submit"
              disabled={!draft.trim() || isTyping}
              aria-label="Envoyer le message"
              data-testid="store-chat-send"
              className="store-themed-btn inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Envoyer</span>
            </button>
          </form>
        </section>
      )}

      {/* Floating Chat Trigger Button */}
      <button
        type="button"
        onClick={() => onToggleOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Réduire le chat boutique' : `Discuter avec ${manager.roleTitle}`}
        data-testid="store-chat-launcher"
        className="store-themed-btn inline-flex h-12 items-center gap-2.5 rounded-full px-4 text-xs font-bold shadow-[0_12px_30px_rgba(10,37,64,0.24)] transition-transform duration-[180ms] hover:-translate-y-0.5"
      >
        <MessageCircle className="h-4 w-4 shrink-0" />
        <span className="whitespace-nowrap shrink-0">
          {isOpen ? 'Réduire le chat' : `Chat · ${store.name}`}
        </span>
        {!isOpen && unreadCount > 0 && (
          <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-white px-1.5 text-[11px] font-bold tabular-nums text-[#0A2540]">
            {unreadCount}
          </span>
        )}
      </button>
    </div>
  );
};
