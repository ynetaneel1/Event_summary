import React, { useState } from 'react';
import { Shield, Mail, ArrowLeft, Sun, Moon, AlertTriangle, Loader2 } from 'lucide-react';
import type { ThemeMode } from '../types';

interface LoginScreenProps {
  initialEmail: string;
  loading: boolean;
  error: string | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onLogin: (email: string) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  initialEmail,
  loading,
  error,
  theme,
  onToggleTheme,
  onLogin,
}) => {
  const [email, setEmail] = useState(initialEmail);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    onLogin(email.trim());
  };

  return (
    <div className="min-h-[100dvh] hud-bg-primary tactical-grid flex flex-col items-center justify-center p-4 relative">
      <button
        type="button"
        onClick={onToggleTheme}
        aria-label={theme === 'dark' ? 'מעבר למצב יום בהיר' : 'מעבר למצב חמ"ל כהה'}
        className="touch-target absolute top-4 left-4 p-2.5 rounded-xl hud-card hover:border-sky-400/60 transition cursor-pointer flex items-center justify-center"
        title={theme === 'dark' ? 'מעבר למצב יום בהיר' : 'מעבר למצב חמ"ל כהה'}
      >
        {theme === 'dark' ? (
          <Sun className="w-5 h-5 text-amber-400" aria-hidden="true" />
        ) : (
          <Moon className="w-5 h-5 text-sky-600" aria-hidden="true" />
        )}
      </button>

      <div className="w-full max-w-md hud-card hud-reticle rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-16 h-16 rounded-2xl bg-sky-500/15 border border-sky-400/40 flex items-center justify-center shadow-lg relative">
            <Shield className="w-9 h-9 text-sky-400" aria-hidden="true" />
            <span
              className="hud-live-dot absolute -top-1 -right-1 w-3 h-3 rounded-full bg-emerald-400 shadow-[0_0_8px_#10b981] ring-2 ring-[var(--bg-secondary)]"
              aria-hidden="true"
            />
          </div>
          <div>
            <p className="text-xs font-semibold tracking-widest uppercase text-sky-400">
              מערכת שו״ב ודיווח מבצעי
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold mt-1">ביטחון מגדל עוז</h1>
          </div>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            הזן כתובת אימייל מורשית לכניסה למערכת הדיווח והתחקור
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-400 text-sm">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="login-email">
              כתובת אימייל
            </label>
            <div className="relative">
              <Mail
                className="w-5 h-5 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-sky-400/75"
                aria-hidden="true"
              />
              <input
                id="login-email"
                type="email"
                required
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full hud-input rounded-xl py-3 pr-11 pl-4 text-left font-mono-num text-sm"
                disabled={loading}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !email.trim()}
            className="touch-target w-full py-3.5 px-4 rounded-xl bg-sky-400 hover:bg-sky-300 disabled:opacity-50 text-[#001E2C] font-extrabold text-base flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-sky-400/20"
          >
            {loading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                <span>מתחבר למערכת...</span>
              </>
            ) : (
              <>
                <span>כניסה למערכת</span>
                <ArrowLeft className="w-5 h-5" aria-hidden="true" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
