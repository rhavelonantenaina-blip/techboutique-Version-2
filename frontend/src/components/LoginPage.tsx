import React, { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, Mail, KeyRound, LogIn, User, Phone } from 'lucide-react';
import type { PublicClientAccount, Store } from '../../../shared/types.ts';
import { apiRequest, setClientAuthToken } from '../lib/api.ts';

interface LoginPageProps {
  stores: Store[];
  onAuthenticated: (account: PublicClientAccount) => void;
}

function InputField({
  id,
  type,
  value,
  onChange,
  placeholder,
  required,
  autoComplete,
  IconLeft,
  prefix,
  showToggle,
  showPassword,
  onTogglePassword,
}: {
  id: string;
  type: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  placeholder: string;
  required?: boolean;
  autoComplete?: string;
  IconLeft?: React.ComponentType<{ className?: string }>;
  prefix?: string;
  showToggle?: boolean;
  showPassword?: boolean;
  onTogglePassword?: () => void;
}) {
  return (
    <div className="relative flex items-center w-full h-[46px] bg-[#F4F6F9] rounded-[10px] border border-transparent transition-all duration-200 focus-within:bg-white focus-within:border-[#2563EB]/30 focus-within:ring-2 focus-within:ring-[#2563EB]/15 focus-within:shadow-sm">
      {prefix && (
        <span className="pl-3.5 pr-2 text-[13px] font-medium text-slate-500 select-none border-r border-slate-200/80">
          {prefix}
        </span>
      )}
      {IconLeft && !prefix && (
        <span className="pl-3.5 pr-2 flex items-center justify-center text-slate-400">
          <IconLeft className="w-[18px] h-[18px]" />
        </span>
      )}
      <input
        id={id}
        type={showToggle ? (showPassword ? 'text' : 'password') : type}
        required={required}
        autoComplete={autoComplete}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className={`w-full h-full ${prefix || IconLeft ? 'pl-3.5' : 'pl-3.5'} ${showToggle ? 'pr-11' : 'pr-3.5'} text-[13.5px] text-[#1E293B] placeholder:text-slate-400 bg-transparent focus:outline-none`}
      />
      {showToggle && (
        <button
          type="button"
          onClick={onTogglePassword}
          aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
          className="absolute right-3 p-1 text-slate-400 hover:text-slate-600 transition-colors"
        >
          {showPassword ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
        </button>
      )}
    </div>
  );
}

function PrimaryButton({ children, disabled, loading }: { children: React.ReactNode; disabled?: boolean; loading?: boolean }) {
  return (
    <button
      type="submit"
      disabled={disabled || loading}
      className="w-full h-[46px] rounded-[10px] text-white text-[14px] font-semibold tracking-wide shadow-lg shadow-blue-600/30 hover:shadow-xl hover:shadow-blue-600/40 hover:brightness-110 active:scale-[0.98] transition-all duration-200 disabled:opacity-60 disabled:cursor-not-allowed disabled:shadow-none"
      style={{ background: 'linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)' }}
    >
      {loading ? (
        <span className="flex items-center justify-center gap-2">
          <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          {children}
        </span>
      ) : children}
    </button>
  );
}

function GhostButton({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-[#1D63FF] font-medium hover:underline ml-1 cursor-pointer"
    >
      {children}
    </button>
  );
}

const CHAT_BUBBLES = [
  { text: 'Bien sûr, Alex.', target: 0.48, delay: '0.15s, 0s', cls: 'bg-white/55 text-slate-500/70 border-white/50 text-[11.5px] px-4 py-1.5 rounded-full' },
  { text: 'Je peux vous aider avec ça.', target: 0.72, delay: '0.35s, 0.8s', cls: 'bg-white/70 text-slate-600/85 border-white/60 text-[12px] px-4 py-1.5 rounded-full' },
  { text: "Donnez-moi juste une seconde, d'accord ?", target: 0.9, delay: '0.55s, 1.6s', cls: 'bg-white/85 text-slate-700 border-white/80 text-[12.5px] px-4 py-2 rounded-full' },
  { text: "Je dois d'abord vérifier votre identité.", target: 1, delay: '0.75s, 2.4s', cls: 'bg-white/95 text-slate-800 border-white text-[13px] font-medium px-4 py-2.5 rounded-2xl shadow-md shadow-blue-900/5' },
];

export function LoginPage({ stores, onAuthenticated }: LoginPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [activeTab, setActiveTab] = useState<'phone' | 'email'>('phone');

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(true);
  const [rememberMe, setRememberMe] = useState(false);

  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regStoreId, setRegStoreId] = useState('');

  const [toasts, setToasts] = useState<{ id: number; type: 'info' | 'success' | 'error'; msg: string }[]>([]);
  const showToast = useCallback((msg: string, type: 'info' | 'success' | 'error' = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, type, msg }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const STORAGE_KEY = 'tb_login_identifier_v1';
  const LEGACY_CREDENTIALS_KEY = 'tb_login_credentials_v1';
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_CREDENTIALS_KEY);
      localStorage.removeItem(LEGACY_CREDENTIALS_KEY);
      if (saved) {
        const data = JSON.parse(saved) as { identifier?: string };
        if (data.identifier) { setIdentifier(data.identifier); setActiveTab('email'); }
        setRememberMe(Boolean(data.identifier));
      }
    } catch {
      /* stockage indisponible */
    }
  }, []);

  useEffect(() => {
    try {
      if (rememberMe && identifier) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ identifier }));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      /* stockage indisponible */
    }
  }, [identifier, rememberMe]);

  const handleLogin = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      const id = identifier.trim();
      if (!id) {
        setError(activeTab === 'phone' ? 'Veuillez entrer votre numéro de téléphone.' : 'Veuillez entrer votre adresse e-mail.');
        return;
      }
      if (!password || password.length < 4) {
        setError('Veuillez saisir un mot de passe valide.');
        return;
      }
      if (!termsAccepted) {
        setError("Veuillez accepter les Conditions d'utilisation et la Politique de confidentialité.");
        return;
      }
      setLoading(true);
      try {
        const res = await apiRequest<{ account: PublicClientAccount; token: string }>('/client/auth/login', {
          method: 'POST',
          body: JSON.stringify({ identifier: id, password }),
        });
        setClientAuthToken(res.token);
        const me = await apiRequest<{ account: PublicClientAccount }>('/client/auth/me');
        onAuthenticated(me.account);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Identifiants invalides. Veuillez réessayer.');
      } finally {
        setLoading(false);
      }
    },
    [identifier, password, activeTab, termsAccepted, onAuthenticated],
  );

  const handleRegister = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      if (!regName.trim() || !regPassword) {
        setError('Veuillez renseigner votre nom et votre mot de passe.');
        return;
      }
      if (!termsAccepted) {
        setError("Veuillez accepter les Conditions d'utilisation et la Politique de confidentialité.");
        return;
      }
      setLoading(true);
      try {
        const res = await apiRequest<{ account: PublicClientAccount; token: string }>('/client/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name: regName,
            email: regEmail || undefined,
            phone: regPhone || undefined,
            password: regPassword,
            storeId: regStoreId || undefined,
          }),
        });
        setClientAuthToken(res.token);
        const me = await apiRequest<{ account: PublicClientAccount }>('/client/auth/me');
        onAuthenticated(me.account);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erreur lors de l’inscription. Veuillez réessayer.');
      } finally {
        setLoading(false);
      }
    },
    [regName, regEmail, regPhone, regPassword, regStoreId, termsAccepted, onAuthenticated],
  );

  const handleForgotPassword = useCallback(async () => {
    const id = identifier.trim();
    if (!id) {
      showToast('Saisissez votre identifiant ou email pour recevoir les instructions.', 'info');
      return;
    }
    try {
      await apiRequest('/client/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email: id }) });
      showToast('Si un compte existe, un lien de réinitialisation a été envoyé.', 'success');
    } catch {
      showToast('Service indisponible. Réessayez plus tard.', 'error');
    }
  }, [identifier, showToast]);

  const toggleMode = useCallback(() => {
    setMode((prev) => (prev === 'login' ? 'register' : 'login'));
    setError(null);
  }, []);

  const switchTab = (tab: 'phone' | 'email') => {
    setActiveTab(tab);
    setIdentifier('');
    setError(null);
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden font-sans text-[#1E293B] flex flex-col justify-between">
      {/* Toasts */}
      <div className="fixed right-5 top-5 z-50 flex flex-col gap-2.5 pointer-events-none">
        {toasts.map((t) => {
          const accent = t.type === 'error' ? 'border-l-red-500 text-red-950' : t.type === 'success' ? 'border-l-emerald-500 text-emerald-950' : 'border-l-[#1D63FF] text-[#1E293B]';
          return (
            <div key={t.id} className={`pointer-events-auto rounded-lg border border-slate-100 border-l-4 bg-white/95 px-4 py-3 text-[12.5px] font-medium shadow-xl backdrop-blur-md ${accent}`}>
              {t.msg}
            </div>
          );
        })}
      </div>

      {/* En-tête logo */}
      <header className="relative z-20 mx-auto w-full max-w-[1280px] px-6 pt-7 sm:px-12 sm:pt-9">
        <a href="#" className="group inline-flex items-center gap-2.5 focus:outline-none">
          <div className="relative flex h-8 w-8 items-center justify-center">
            <svg className="h-8 w-8" viewBox="0 0 36 36" fill="none">
              <defs>
                <linearGradient id="tbLogoGrad" x1="4" y1="4" x2="30" y2="32" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#38BDF8" />
                  <stop offset="50%" stopColor="#1D63FF" />
                  <stop offset="100%" stopColor="#1E3A8A" />
                </linearGradient>
              </defs>
              <rect x="6" y="8" width="7" height="20" rx="3.5" fill="url(#tbLogoGrad)" />
              <path d="M9.5 11.5L23.5 24.5" stroke="url(#tbLogoGrad)" strokeWidth="6.5" strokeLinecap="round" />
              <rect x="21" y="13" width="7" height="15" rx="3.5" fill="#1D63FF" />
              <path className="tb-twinkle" d="M27.5 3L28.8 6.2L32 7.5L28.8 8.8L27.5 12L26.2 8.8L23 7.5L26.2 6.2L27.5 3Z" fill="#38BDF8" />
            </svg>
          </div>
          <span className="font-display text-[19px] font-semibold tracking-tight text-[#0A2540] transition-colors group-hover:text-[#1D63FF]">TechBoutique</span>
        </a>
      </header>

      {/* Contenu principal */}
      <main className="relative z-10 mx-auto my-auto grid w-full max-w-[1200px] grid-cols-1 items-center gap-12 px-6 py-8 sm:px-12 lg:grid-cols-12 lg:gap-8 lg:py-0">
        {/* Colonne gauche : bulles + identité */}
        <section className="relative flex flex-col items-center pt-4 text-center lg:col-span-7 lg:items-start lg:pt-0 lg:text-left">
          <div className="mb-5 flex w-full max-w-[440px] flex-col items-center gap-2.5 sm:mb-6 lg:items-end lg:pr-4">
            {CHAT_BUBBLES.map((b, i) => (
              <div
                key={i}
                className={`tb-chat-bubble border backdrop-blur-sm ${b.cls}`}
                style={{ ['--target-opacity' as string]: b.target, animationDelay: b.delay }}
              >
                {b.text}
              </div>
            ))}
          </div>

          <div className="relative select-none">
            <p className="mb-1 pl-1 font-display text-[11px] font-light uppercase tracking-[0.35em] text-slate-400 sm:text-[12px]">THE</p>
            <h1
              className="bg-clip-text py-1 font-display text-[40px] font-bold leading-none tracking-tight text-transparent sm:text-[56px] xl:text-[64px]"
              style={{ backgroundImage: 'linear-gradient(105deg, #0A2540 0%, #144299 48%, #1D63FF 100%)' }}
            >
              TechBoutique
            </h1>
            <p className="mt-2 pl-1 font-display text-[12px] font-light uppercase tracking-[0.42em] text-slate-400 sm:text-[13px]">FUTURE</p>
          </div>
        </section>

        {/* Colonne droite : carte connexion */}
        <section className="flex justify-center lg:col-span-5 lg:justify-end">
          <div className="tb-glass-card w-full max-w-[410px] rounded-[12px] border border-white/80 p-7 sm:p-9">
            <h2 className="mb-6 text-[20px] font-bold tracking-tight text-[#1E293B]">
              {mode === 'login' ? 'Connexion à TechBoutique' : 'Créer un compte TechBoutique'}
            </h2>

            {mode === 'login' ? (
              <>
                <div className="mb-6 flex items-center gap-7 border-b border-slate-100" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'phone'}
                    onClick={() => switchTab('phone')}
                    className={`relative pb-2.5 text-[13.5px] transition-colors ${activeTab === 'phone' ? 'font-semibold text-[#1E293B]' : 'font-medium text-slate-400 hover:text-slate-600'}`}
                  >
                    Par téléphone
                    <span className={`absolute bottom-0 left-0 h-[2.5px] rounded-full bg-[#1D63FF] transition-all duration-300 ${activeTab === 'phone' ? 'w-full' : 'w-0'}`} />
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'email'}
                    onClick={() => switchTab('email')}
                    className={`relative pb-2.5 text-[13.5px] transition-colors ${activeTab === 'email' ? 'font-semibold text-[#1E293B]' : 'font-medium text-slate-400 hover:text-slate-600'}`}
                  >
                    Par e-mail
                    <span className={`absolute bottom-0 left-0 h-[2.5px] rounded-full bg-[#1D63FF] transition-all duration-300 ${activeTab === 'email' ? 'w-full' : 'w-0'}`} />
                  </button>
                </div>

                <form onSubmit={handleLogin} className="space-y-4" noValidate>
                  {error && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
                      {error}
                    </div>
                  )}

                  <InputField
                    id="identifier-input"
                    type={activeTab === 'phone' ? 'tel' : 'email'}
                    value={identifier}
                    onChange={(e) => { setIdentifier(e.target.value); if (error) setError(null); }}
                    placeholder={activeTab === 'phone' ? 'Entrez votre numéro de téléphone' : 'Entrez votre adresse e-mail'}
                    required
                    autoComplete={activeTab === 'phone' ? 'tel' : 'email'}
                    prefix={activeTab === 'phone' ? '+261' : undefined}
                    IconLeft={activeTab === 'email' ? Mail : undefined}
                  />

                  <InputField
                    id="password-input"
                    type="password"
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); if (error) setError(null); }}
                    placeholder="Entrez votre mot de passe"
                    required
                    autoComplete="current-password"
                    showToggle
                    showPassword={showPassword}
                    onTogglePassword={() => setShowPassword(!showPassword)}
                  />

                  <div className="flex items-center justify-between pt-1">
                    <label className="flex cursor-pointer select-none items-center gap-2.5">
                      <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} className="peer sr-only" />
                      <span className={`flex h-[15px] w-[15px] items-center justify-center rounded-[2px] transition-colors ${rememberMe ? 'bg-[#1D63FF]' : 'border border-[#CBD5E0] bg-white'}`}>
                        {rememberMe && (
                          <svg className="h-2.5 w-2.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        )}
                      </span>
                      <span className="text-[12px] font-normal text-[#636E72]">Se souvenir de moi</span>
                    </label>
                    <button type="button" onClick={() => void handleForgotPassword()} className="text-[12px] font-normal text-[#636E72] underline underline-offset-4 decoration-[#9AA5B1] transition-colors hover:text-[#2D3436]">
                      Mot de passe oublié ?
                    </button>
                  </div>

                  <label className="flex cursor-pointer select-none items-start gap-2.5 pt-1">
                    <input type="checkbox" checked={termsAccepted} onChange={(e) => setTermsAccepted(e.target.checked)} className="peer sr-only" />
                    <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] transition-colors ${termsAccepted ? 'bg-[#1D63FF]' : 'border border-[#CBD5E0] bg-white'}`}>
                      {termsAccepted && (
                        <svg className="h-2.5 w-2.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      )}
                    </span>
                    <span className="text-[11px] leading-relaxed text-slate-500">
                      J'ai lu et j'accepte les{' '}
                      <button type="button" onClick={() => showToast('Conditions d’utilisation de TechBoutique.', 'info')} className="font-medium text-[#1D63FF] hover:underline">Conditions d'utilisation</button>{' '}
                      et la{' '}
                      <button type="button" onClick={() => showToast('Politique de confidentialité de TechBoutique.', 'info')} className="font-medium text-[#1D63FF] hover:underline">Politique de confidentialité</button>
                    </span>
                  </label>

                  <PrimaryButton loading={loading} disabled={loading}>
                    {loading ? 'Connexion…' : 'Se connecter'}
                  </PrimaryButton>

                  <p className="pt-2 text-center text-[12px] text-slate-500">
                    Pas encore de compte ?{' '}
                    <GhostButton onClick={toggleMode}>S'inscrire</GhostButton>
                  </p>
                </form>
              </>
            ) : (
              <form onSubmit={handleRegister} className="space-y-4" noValidate>
                {error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
                    {error}
                  </div>
                )}
                <InputField id="signup-name" type="text" IconLeft={User} value={regName} onChange={(e) => setRegName(e.target.value)} placeholder="Entrez votre nom complet" autoComplete="name" required />
                <InputField id="signup-email" type="email" IconLeft={Mail} value={regEmail} onChange={(e) => setRegEmail(e.target.value)} placeholder="Entrez votre adresse e-mail" autoComplete="email" />
                <InputField id="signup-phone" type="tel" IconLeft={Phone} value={regPhone} onChange={(e) => setRegPhone(e.target.value)} placeholder="+261 32 00 000 00" autoComplete="tel" />
                <InputField id="signup-password" type="password" IconLeft={KeyRound} value={regPassword} onChange={(e) => setRegPassword(e.target.value)} placeholder="Créez un mot de passe" autoComplete="new-password" showToggle showPassword={showPassword} onTogglePassword={() => setShowPassword(!showPassword)} required />
                {stores.length > 0 && (
                  <select value={regStoreId} onChange={(e) => setRegStoreId(e.target.value)} className="h-[44px] w-full rounded-[6px] bg-[#F4F6F9] px-3.5 text-[13.5px] text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#1D63FF]/25">
                    <option value="">Boutique associée (optionnel)</option>
                    {stores.map((s) => (
                      <option key={s.id} value={s.id}>{s.name} — {s.city}</option>
                    ))}
                  </select>
                )}
                <label className="flex cursor-pointer select-none items-start gap-2.5 pt-1">
                  <input type="checkbox" checked={termsAccepted} onChange={(e) => setTermsAccepted(e.target.checked)} className="peer sr-only" />
                  <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] transition-colors ${termsAccepted ? 'bg-[#1D63FF]' : 'border border-[#CBD5E0] bg-white'}`}>
                    {termsAccepted && (
                      <svg className="h-2.5 w-2.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </span>
                  <span className="text-[11px] leading-relaxed text-slate-500">
                    J'accepte les{' '}
                    <button type="button" onClick={() => showToast('Conditions d’utilisation de TechBoutique.', 'info')} className="font-medium text-[#1D63FF] hover:underline">Conditions d'utilisation</button>{' '}
                    et la{' '}
                    <button type="button" onClick={() => showToast('Politique de confidentialité de TechBoutique.', 'info')} className="font-medium text-[#1D63FF] hover:underline">Politique de confidentialité</button>
                  </span>
                </label>
                <PrimaryButton loading={loading} disabled={loading}>
                  {loading ? 'Inscription…' : "S'inscrire"}
                </PrimaryButton>
                <p className="pt-2 text-center text-[12px] text-slate-500">
                  Vous avez déjà un compte ?{' '}
                  <GhostButton onClick={toggleMode}>Se connecter</GhostButton>
                </p>
              </form>
            )}
          </div>
        </section>
      </main>

      <div className="h-4 sm:h-6" />
    </div>
  );
}