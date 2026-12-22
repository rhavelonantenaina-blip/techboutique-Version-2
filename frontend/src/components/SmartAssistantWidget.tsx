/* From Uiverse.io by andrew-manzyk - https://uiverse.io/andrew-manzyk/young-walrus-64
MIT License, Copyright (c) andrew-manzyk (Andrew Manzyk) */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bot, Send, Sparkles, X } from 'lucide-react';
import { formatAriary, normalizeSearchText, searchCatalog } from '../../../shared/rules.ts';
import type { CatalogSnapshot } from '../../../shared/types.ts';

interface SmartAssistantWidgetProps {
  snapshot: CatalogSnapshot;
  onNavigate: (path: string) => void;
}

interface AssistantMessage {
  id: string;
  sender: 'assistant' | 'customer';
  body: string;
}

export const AIResponseLoader: React.FC = () => (
  <div className="tb-ai-response-loader-shell" role="status" aria-label="Assistant en train d’écrire">
    <style>{`
      .tb-ai-response-loader-shell {
        width: 38px;
        height: 38px;
        overflow: visible;
      }
      .tb-ai-response-loader {
        --tb-ai-color-one: #ffbf48;
        --tb-ai-color-two: #be4a1d;
        --tb-ai-color-three: #ffbf4780;
        --tb-ai-color-four: #bf4a1d80;
        --tb-ai-color-five: #ffbf4740;
        --tb-ai-time-animation: 2s;
        --tb-ai-size: .38;
        position: relative;
        width: 100px;
        height: 100px;
        border-radius: 50%;
        transform: scale(var(--tb-ai-size));
        transform-origin: top left;
        box-shadow:
          0 0 25px 0 var(--tb-ai-color-three),
          0 20px 50px 0 var(--tb-ai-color-four);
        animation: tb-ai-colorize calc(var(--tb-ai-time-animation) * 3) ease-in-out infinite;
      }
      .tb-ai-response-loader::before {
        content: "";
        position: absolute;
        inset: 0;
        width: 100px;
        height: 100px;
        border-radius: 50%;
        border-top: solid 1px var(--tb-ai-color-one);
        border-bottom: solid 1px var(--tb-ai-color-two);
        background: linear-gradient(180deg, var(--tb-ai-color-five), var(--tb-ai-color-four));
        box-shadow:
          inset 0 10px 10px 0 var(--tb-ai-color-three),
          inset 0 -10px 10px 0 var(--tb-ai-color-four);
      }
      .tb-ai-response-loader-box {
        width: 100px;
        height: 100px;
        background: linear-gradient(180deg, var(--tb-ai-color-one) 30%, var(--tb-ai-color-two) 70%);
        mask: url(#tb-ai-loader-clipping);
        -webkit-mask: url(#tb-ai-loader-clipping);
      }
      .tb-ai-response-loader-svg {
        position: absolute;
        inset: 0;
      }
      .tb-ai-response-loader-svg #tb-ai-loader-clipping {
        filter: contrast(15);
        animation: tb-ai-roundness calc(var(--tb-ai-time-animation) / 2) linear infinite;
      }
      .tb-ai-response-loader-svg #tb-ai-loader-clipping polygon {
        filter: blur(7px);
      }
      .tb-ai-response-loader-svg #tb-ai-loader-clipping polygon:nth-child(1) {
        transform-origin: 75% 25%;
        transform: rotate(90deg);
      }
      .tb-ai-response-loader-svg #tb-ai-loader-clipping polygon:nth-child(2) {
        transform-origin: 50% 50%;
        animation: tb-ai-rotation var(--tb-ai-time-animation) linear infinite reverse;
      }
      .tb-ai-response-loader-svg #tb-ai-loader-clipping polygon:nth-child(3) {
        transform-origin: 50% 60%;
        animation: tb-ai-rotation var(--tb-ai-time-animation) linear infinite;
        animation-delay: calc(var(--tb-ai-time-animation) / -3);
      }
      .tb-ai-response-loader-svg #tb-ai-loader-clipping polygon:nth-child(4),
      .tb-ai-response-loader-svg #tb-ai-loader-clipping polygon:nth-child(5) {
        transform-origin: 40% 40%;
        animation: tb-ai-rotation var(--tb-ai-time-animation) linear infinite reverse;
      }
      .tb-ai-response-loader-svg #tb-ai-loader-clipping polygon:nth-child(5) {
        animation-delay: calc(var(--tb-ai-time-animation) / -2);
      }
      .tb-ai-response-loader-svg #tb-ai-loader-clipping polygon:nth-child(6),
      .tb-ai-response-loader-svg #tb-ai-loader-clipping polygon:nth-child(7) {
        transform-origin: 60% 40%;
        animation: tb-ai-rotation var(--tb-ai-time-animation) linear infinite;
      }
      .tb-ai-response-loader-svg #tb-ai-loader-clipping polygon:nth-child(7) {
        animation-delay: calc(var(--tb-ai-time-animation) / -1.5);
      }
      @keyframes tb-ai-rotation {
        0% { transform: rotate(0deg); }
        100% { transform: rotate(360deg); }
      }
      @keyframes tb-ai-roundness {
        0% { filter: contrast(15); }
        20%, 40% { filter: contrast(3); }
        60%, 100% { filter: contrast(15); }
      }
      @keyframes tb-ai-colorize {
        0% { filter: hue-rotate(0deg); }
        20% { filter: hue-rotate(-30deg); }
        40% { filter: hue-rotate(-60deg); }
        60% { filter: hue-rotate(-90deg); }
        80% { filter: hue-rotate(-45deg); }
        100% { filter: hue-rotate(0deg); }
      }
      @media (prefers-reduced-motion: reduce) {
        .tb-ai-response-loader,
        .tb-ai-response-loader-svg #tb-ai-loader-clipping,
        .tb-ai-response-loader-svg #tb-ai-loader-clipping polygon {
          animation: none !important;
        }
      }
    `}</style>
    <div className="tb-ai-response-loader" aria-hidden="true">
      <svg className="tb-ai-response-loader-svg" width="100" height="100" viewBox="0 0 100 100">
        <defs>
          <mask id="tb-ai-loader-clipping">
            <polygon points="0,0 100,0 100,100 0,100" fill="black" />
            <polygon points="25,25 75,25 50,75" fill="white" />
            <polygon points="50,25 75,75 25,75" fill="white" />
            <polygon points="35,35 65,35 50,65" fill="white" />
            <polygon points="35,35 65,35 50,65" fill="white" />
            <polygon points="35,35 65,35 50,65" fill="white" />
            <polygon points="35,35 65,35 50,65" fill="white" />
          </mask>
        </defs>
      </svg>
      <div className="tb-ai-response-loader-box" />
    </div>
  </div>
);

const QUICK_QUESTIONS = [
  'Quel est le prix du Routeur Wi-Fi 6E AX5400 ?',
  'Où trouver les boutiques ?',
  'Dois-je créer un compte client ?',
];

const QUESTION_STOP_WORDS = new Set([
  'a', 'avec', 'acheter', 'achat', 'au', 'aux', 'ce', 'cet', 'cette', 'combien', 'commande',
  'compte', 'cout', 'coute', 'de', 'des', 'du', 'est', 'faut', 'je', 'la', 'le', 'les', 'mai',
  'me', 'mon', 'prix', 'produit', 'pour', 'quel', 'quelle', 'quels', 'quelles', 'requis', 'tarif',
  'trouver', 'une', 'un', 'vous',
]);

function extractCatalogQuery(question: string): string {
  return normalizeSearchText(question)
    .split(' ')
    .filter((token) => token.length > 1 && !QUESTION_STOP_WORDS.has(token))
    .join(' ');
}

function findMentionedStore(question: string, snapshot: CatalogSnapshot) {
  const normalizedQuestion = normalizeSearchText(question);
  return snapshot.stores.find((store) => {
    const normalizedName = normalizeSearchText(store.name);
    const normalizedCity = normalizeSearchText(store.city);
    const nameToken = normalizedName.split(' ').find((token) => token.length >= 5);
    const cityToken = normalizedCity.split(' ').find((token) => token.length >= 5);
    return (
      normalizedQuestion.includes(normalizedName) ||
      (nameToken ? normalizedQuestion.includes(nameToken) : false) ||
      (cityToken ? normalizedQuestion.includes(cityToken) : false)
    );
  });
}

export function buildSmartAssistantReply(question: string, snapshot: CatalogSnapshot): string {
  const normalized = normalizeSearchText(question);
  const isPriceQuestion = /(prix|tarif|cout|coute|combien)/.test(normalized);
  const isStoreQuestion = /(boutique|boutiques|enseigne|enseignes|ville|adresse|trouver)/.test(normalized);
  const isAccountQuestion = /(compte|connexion|inscription|inscrire|client|commande|acheter|achat|obligatoire|requis|besoin)/.test(normalized);

  if (isAccountQuestion && !isPriceQuestion) {
    return 'Un compte client n’est pas obligatoire pour consulter le catalogue ou comparer les produits. Il est requis pour valider une commande, suivre la livraison, accéder aux factures et utiliser la bibliothèque numérique. La création du compte est gratuite.';
  }

  if (isStoreQuestion && !isPriceQuestion) {
    const store = findMentionedStore(normalized, snapshot);
    if (store) {
      return `${store.name} est située à ${store.city}. Spécialité : ${store.specialty}. Vous pouvez consulter ses coordonnées et son catalogue depuis l’annuaire des boutiques.`;
    }
    const storeNames = snapshot.stores.slice(0, 7).map((item) => `${item.name} (${item.city})`).join(' · ');
    return `${snapshot.stores.length} boutiques sont disponibles : ${storeNames}. Utilisez l’annuaire pour afficher leurs coordonnées, horaires et catalogues.`;
  }

  if (isPriceQuestion) {
    const query = extractCatalogQuery(normalized);
    if (!query) {
      return 'Indiquez le nom du produit dont vous voulez connaître le prix, par exemple « Quel est le prix du Routeur Wi-Fi 6E AX5400 ? ».';
    }
    const result = searchCatalog(snapshot, { query, page: 1, pageSize: 5 });
    if (result.items.length === 0) {
      return `Je n’ai pas trouvé de produit correspondant à « ${query} ». Vérifiez le nom ou utilisez la recherche du catalogue.`;
    }
    if (result.items.length === 1) {
      const item = result.items[0];
      const price = item.minPrice === item.maxPrice
        ? formatAriary(item.minPrice)
        : `${formatAriary(item.minPrice)} à ${formatAriary(item.maxPrice)}`;
      return `« ${item.product.name} » est proposé par ${item.store.name} à ${price}. Le prix affiché est le tarif actuel TTC.`;
    }
    const options = result.items.slice(0, 3).map((item) =>
      `${item.product.name} (${item.store.name}) : ${formatAriary(item.minPrice)}`,
    );
    return `J’ai trouvé plusieurs produits correspondants : ${options.join(' · ')}. Précisez le nom ou la boutique pour obtenir le tarif exact.`;
  }

  return 'Je peux répondre aux questions sur les prix, les boutiques et l’obligation de compte client. Posez votre question avec le nom du produit ou de la boutique.';
}

function messageId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export const SmartAssistantWidget: React.FC<SmartAssistantWidgetProps> = ({ snapshot, onNavigate }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [messages, setMessages] = useState<AssistantMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      body: 'Bonjour ! Je peux vous aider sur les prix, les boutiques et les comptes clients.',
    },
  ]);
  const replyTimerRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const quickQuestions = useMemo(() => QUICK_QUESTIONS, []);

  useEffect(() => {
    return () => {
      if (replyTimerRef.current !== null) window.clearTimeout(replyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, isTyping]);

  const sendQuestion = (question: string) => {
    const cleanQuestion = question.trim();
    if (!cleanQuestion || isTyping) return;
    setMessages((current) => [
      ...current,
      { id: messageId(), sender: 'customer', body: cleanQuestion },
    ]);
    setDraft('');
    setIsTyping(true);
    if (replyTimerRef.current !== null) window.clearTimeout(replyTimerRef.current);
    replyTimerRef.current = window.setTimeout(() => {
      setMessages((current) => [
        ...current,
        { id: messageId(), sender: 'assistant', body: buildSmartAssistantReply(cleanQuestion, snapshot) },
      ]);
      setIsTyping(false);
    }, 350);
  };

  return (
    <div data-testid="smart-assistant-container" className="fixed bottom-4 left-4 z-40 flex flex-col items-start gap-3">
      {isOpen && (
        <section
          role="dialog"
          aria-label="Assistant intelligent TechBoutique"
          className="flex max-h-[min(540px,calc(100vh-6rem))] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_20px_50px_rgba(10,37,64,0.22)] dark:border-slate-700 dark:bg-slate-900 sm:w-[380px]"
        >
          <header className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#061A2C] px-4 py-3 text-white dark:border-slate-700">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#2563EB]">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <p className="font-display text-xs font-bold">Assistant intelligent</p>
                <p className="text-[10px] text-blue-200">Réponses automatiques · Catalogue live</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Fermer l’assistant"
              className="rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          <div aria-live="polite" className="flex-1 space-y-3 overflow-y-auto bg-[#F8FAFC] p-4 dark:bg-slate-950">
            {messages.map((message) => (
              <div key={message.id} className={`flex ${message.sender === 'customer' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    message.sender === 'customer'
                      ? 'rounded-br-sm bg-[#2563EB] text-white'
                      : 'rounded-bl-sm border border-[#E2E8F0] bg-white text-[#0A2540] shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
                  }`}
                >
                  {message.body}
                </div>
              </div>
            ))}
            {isTyping && (
              <div className="flex items-center gap-3 rounded-2xl rounded-bl-sm border border-[#E2E8F0] bg-white px-3.5 py-2 text-[11px] text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                <AIResponseLoader />
                <span>Assistant en train d’écrire...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="flex gap-1.5 overflow-x-auto border-t border-[#E2E8F0] bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
            {quickQuestions.map((question) => (
              <button
                key={question}
                type="button"
                disabled={isTyping}
                onClick={() => sendQuestion(question)}
                className="shrink-0 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-[10px] font-medium text-[#0A2540] hover:border-[#2563EB]/50 hover:bg-[#EFF6FF] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {question}
              </button>
            ))}
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              sendQuestion(draft);
            }}
            className="flex items-center gap-2 border-t border-[#E2E8F0] bg-white p-3 dark:border-slate-700 dark:bg-slate-900"
          >
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Posez votre question..."
              aria-label="Question à l’assistant"
              className="min-w-0 flex-1 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#0A2540] outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={!draft.trim() || isTyping}
              aria-label="Envoyer la question"
              className="inline-flex h-9 items-center justify-center rounded-xl bg-[#2563EB] px-3 text-white disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>

          <div className="flex items-center justify-between border-t border-[#E2E8F0] bg-white px-3 py-2 text-[10px] text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
            <span>Catalogue live · Réponses locales</span>
            <button type="button" onClick={() => onNavigate('/boutiques')} className="font-semibold text-[#2563EB] hover:underline">
              Voir les boutiques
            </button>
          </div>
        </section>
      )}

      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Réduire l’assistant' : 'Ouvrir l’assistant intelligent'}
        data-testid="smart-assistant-launcher"
        className="inline-flex h-12 items-center gap-2 rounded-full bg-[#061A2C] px-4 text-xs font-bold text-white shadow-[0_12px_30px_rgba(10,37,64,0.28)] transition-transform hover:-translate-y-0.5 dark:bg-[#2563EB]"
      >
        <Bot className="h-4 w-4" />
        <span>{isOpen ? 'Réduire' : 'Assistant intelligent'}</span>
      </button>
    </div>
  );
};
