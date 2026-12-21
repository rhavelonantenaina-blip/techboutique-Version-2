import React, { useState } from 'react';
import { Lock, Mail, Eye, EyeOff, ArrowRight, Shield, Users, Zap, LogIn } from 'lucide-react';
import type { PublicStaffUser } from '../../../shared/types.ts';
import { apiRequest, setAuthToken } from '../lib/api.ts';

interface StaffLoginGateProps {
  title: string;
  subtitle: string;
  onAuthenticated: (user: PublicStaffUser) => void;
}

export const StaffLoginGate: React.FC<StaffLoginGateProps> = ({ title, subtitle, onAuthenticated }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rememberMe, setRememberMe] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ user: PublicStaffUser; token: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, ...(mfaCode.trim() ? { mfaCode: mfaCode.trim() } : {}) }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Identifiants invalides.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-[#061A2C] via-[#0A2540] to-[#050A14]">
      {/* Décor : sphères bleues et grille */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div
          className="absolute top-[-10%] right-[-10%] w-[45%] h-[45%] rounded-full bg-[#2563EB]/25 blur-[100px]"
        />
        <div
          className="absolute bottom-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full bg-[#6D28D9]/20 blur-[120px]"
        />
        <div
          className="absolute top-[30%] left-[15%] w-[15%] h-[15%] rounded-full bg-[#3B6AF7]/20 blur-[60px]"
        />
        <div
          className="absolute bottom-[20%] right-[20%] w-[20%] h-[20%] rounded-full bg-[#2563EB]/10 blur-[70px]"
        />
        {/* Grille subtile */}
        <div
          className="absolute inset-0 opacity-[0.04] dark:opacity-[0.06]"
          style={{
            backgroundImage:
              'linear-gradient(90deg, transparent 0%, #3B6AF7 50%, transparent 100%), linear-gradient(0deg, transparent 0%, #3B6AF7 50%, transparent 100%)',
            backgroundSize: '80px 80px',
          }}
        />
      </div>

      {/* Conteneur principal split-screen */}
      <div className="relative z-10 flex min-h-screen items-center justify-center px-4 py-8 sm:px-6 lg:px-8">
        <div
          className="w-full max-w-6xl rounded-[36px] border border-white/10 bg-white/95 shadow-2xl overflow-hidden flex flex-col lg:flex-row dark:bg-[#0B1324]/90"
        >
          {/* Colonne gauche : branding / bienvenue */}
          <div className="hidden lg:flex flex-col justify-between p-12 lg:p-16 bg-[#0A2540] text-white relative overflow-hidden">
            {/* Cercles décoratifs */}
            <div className="absolute top-[-20%] left-[-30%] w-[80%] h-[80%] rounded-full bg-[#2563EB]/20 blur-[80px]" />
            <div className="absolute bottom-[-20%] right-[-20%] w-[60%] h-[60%] rounded-full bg-[#6D28D9]/25 blur-[80px]" />
            <div className="absolute top-[40%] left-[10%] w-[40%] h-[40%] rounded-full bg-[#3B6AF7]/10 blur-[50px]" />

            <div className="relative z-10">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#2563EB]/30 px-4 py-1.5 text-xs font-bold text-[#60A5FA] mb-8">
                <Shield className="h-4 w-4" />
                Espace Back-Office
              </div>
              <h1 className="font-display text-4xl xl:text-5xl font-extrabold tracking-tight leading-[1.1] mb-4">
                Bienvenue
                <span className="block text-[#60A5FA] mt-1">TechBoutique</span>
              </h1>
              <p className="text-lg text-slate-300 leading-relaxed max-w-md">
                Accédez au back-office sécurisé de votre boutique : gestion du catalogue, stocks,
                commandes, abonnements et statistiques.
              </p>
            </div>

            <div className="relative z-10 flex flex-col gap-3 text-sm text-slate-300">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-[#60A5FA]">
                  <Zap className="h-4 w-4" />
                </div>
                <span>Gestion rapide des ventes &amp; stocks</span>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-[#60A5FA]">
                  <Users className="h-4 w-4" />
                </div>
                <span>Équipe &amp; rôles personnalisés</span>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-[#60A5FA]">
                  <Shield className="h-4 w-4" />
                </div>
                <span>Connexion sécurisée (session + CSRF)</span>
              </div>
            </div>
          </div>

          {/* Colonne droite : formulaire de connexion */}
          <div className="flex-1 p-8 md:p-12 lg:p-16">
            <div className="max-w-sm mx-auto">
              {/* Header mobile */}
              <div className="flex items-center gap-2 mb-8">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#0A2540] text-white">
                  <LogIn className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-2xl font-bold tracking-tight">Connexion</h2>
                  <p className="mt-1 text-sm text-slate-500">Accédez à votre console back-office.</p>
                </div>
              </div>

              {error && (
                <div className="mb-6 rounded-xl border border-[#DC2626]/30 bg-red-50 px-4 py-3 text-sm font-medium text-[#DC2626] shadow-sm">
                  {error}
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-5">
                {/* Champ email */}
                <div>
                  <label className="flex items-center gap-2 block text-xs font-semibold tracking-tighter text-slate-600 uppercase mb-2">
                    <Mail className="h-3 w-3 text-[#2563EB]" />
                    Email professionnel
                  </label>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nom@techboutique.mg"
                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-3 text-sm focus:border-[#3B6AF7] focus:outline-none focus:ring-1 focus:ring-[#3B6AF7] transition-colors"
                  />
                </div>

                {/* Champ mot de passe */}
                <div className="relative">
                  <label className="flex items-center gap-2 block text-xs font-semibold tracking-tighter text-slate-600 uppercase mb-2">
                    <Lock className="h-3 w-3 text-[#2563EB]" />
                    Mot de passe
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-3 text-sm focus:border-[#3B6AF7] focus:outline-none focus:ring-1 focus:ring-[#3B6AF7] transition-colors pr-12"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    className="absolute right-3 top-3.5 h-5 w-5 text-slate-400 hover:text-[#2563EB] transition-colors"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                <div>
                  <label className="flex items-center gap-2 block text-xs font-semibold tracking-tighter text-slate-600 uppercase mb-2">
                    <Shield className="h-3 w-3 text-[#2563EB]" />
                    Code MFA <span className="normal-case font-normal">(si activée)</span>
                  </label>
                  <input
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-3 text-sm tracking-[0.3em] focus:border-[#3B6AF7] focus:outline-none focus:ring-1 focus:ring-[#3B6AF7] transition-colors"
                  />
                </div>

                {/* Se souvenir de moi + Mot de passe oublié */}
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer select-none text-sm text-slate-600">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded border-[#E2E8F0] bg-[#FAFBFD] text-[#2563EB] focus:ring-[#3B6AF7] focus:ring-1"
                    />
                    Se souvenir de moi
                  </label>
                  <button
                    type="button"
                    onClick={() => setError('Réinitialisation envoyée par email.')}
                    className="text-xs font-medium text-[#2563EB] hover:underline"
                  >
                    Mot de passe oublié ?
                  </button>
                </div>

                {/* Bouton principal */}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-xl bg-[#2563EB] px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-[#2563EB]/30 hover:bg-[#1D4ED8] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {loading ? (
                    <span className="flex items-center justify-center gap-2">
                      <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                      Authentification...
                    </span>
                  ) : (
                    <span className="flex items-center justify-center gap-2">
                      Se connecter <ArrowRight className="h-4 w-4" />
                    </span>
                  )}
                </button>

                {/* Séparateur "ou" */}
                <div className="relative text-xs font-bold text-slate-400 uppercase tracking-wider">
                  <span className="relative z-10 px-2 bg-white"> ou </span>
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-[#E2E8F0]" />
                  </div>
                </div>

                {/* Aide en bas */}
                <p className="text-center text-xs text-slate-500">
                  Besoin d'aide pour accéder à votre compte ?{' '}
                  <a href="/aide" className="font-bold text-[#2563EB] hover:underline">
                    Contacter le support
                  </a>
                </p>
              </form>
            </div>
          </div>
        </div>
      </div>

      {/* Footer TechBoutique */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10">
        <p className="text-[10px] font-medium tracking-tighter text-slate-500 uppercase">
          TechBoutique · Marketplace Multi-Boutiques Madagascar
        </p>
      </div>
    </div>
  );
};
