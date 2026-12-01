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
    <div className="min-h-screen hud-bg-primary tactical-grid flex flex-col items-center justify-center p-4 relative">
      <button
        type="button"
        onClick={onToggleTheme}
        className="absolute top-4 left-4 p-2.5 rounded-xl hud-card hover:opacity-90 transition cursor-pointer"
        title={theme === 'dark' ? 'מעבר למצב יום בהיר' : 'מעבר למצב חמ"ל כהה'}
      >
        {theme === 'dark' ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5 text-sky-600" />}
      </button>

      <div className="w-full max-w-md hud-card rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-16 h-16 rounded-2xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center shadow-lg">
            <Shield className="w-9 h-9 text-sky-400" />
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
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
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
                className="w-5 h-5 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-muted)' }}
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
            className="w-full py-3.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-bold text-base flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-sky-500/20"
          >
            {loading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>מתחבר למערכת...</span>
              </>
            ) : (
              <>
                <span>כניסה למערכת</span>
                <ArrowLeft className="w-5 h-5" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
