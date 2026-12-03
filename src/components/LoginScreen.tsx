import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  Moon,
  RotateCcw,
  Sun,
} from 'lucide-react';
import { requestLoginOtp, verifyLoginOtp } from '../api';
import type { ThemeMode } from '../types';

interface LoginScreenProps {
  initialEmail: string;
  loading: boolean;
  error: string | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onAuthenticated: (token: string, email: string) => void;
}

const RESEND_COOLDOWN_SECONDS = 60;

export const LoginScreen: React.FC<LoginScreenProps> = ({
  initialEmail,
  loading,
  error,
  theme,
  onToggleTheme,
  onAuthenticated,
}) => {
  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState(initialEmail);
  const [otpCode, setOtpCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const isBusy = loading || submitting;
  const activeError = localError || error;

  const sendOtp = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) return;

    setSubmitting(true);
    setLocalError(null);
    setInfoMessage(null);

    try {
      await requestLoginOtp(trimmedEmail);
      setEmail(trimmedEmail);
      setStep('otp');
      setOtpCode('');
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      setInfoMessage(`קוד אימות חד-פעמי נשלח לכתובת ${trimmedEmail}`);
    } catch (err) {
      setLocalError((err as Error).message || 'שגיאה בשליחת קוד האימות');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendOtp();
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = otpCode.trim();
    if (cleanCode.length < 4) {
      setLocalError('יש להזין את קוד האימות שנשלח למייל');
      return;
    }

    setSubmitting(true);
    setLocalError(null);

    try {
      const res = await verifyLoginOtp(email, cleanCode);
      if (!res.token) {
        throw new Error('לא התקבל מפתח התחברות מהשרת');
      }
      onAuthenticated(res.token, email.trim().toLowerCase());
    } catch (err) {
      setLocalError((err as Error).message || 'קוד האימות שגוי או שפג תוקפו');
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangeEmail = () => {
    setStep('email');
    setOtpCode('');
    setLocalError(null);
    setInfoMessage(null);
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
          <div className="w-20 h-20 rounded-2xl border border-sky-400/40 shadow-lg relative p-0.5 bg-[var(--bg-elevated)]">
            <img
              src="/logo.png"
              alt="לוגו ביטחון מגדל עוז"
              className="w-full h-full object-cover rounded-[14px]"
            />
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
            {step === 'email'
              ? 'הזן כתובת אימייל שאושרה במערכת לקבלת קוד כניסה חד-פעמי'
              : 'הזן את קוד האימות בן 6 הספרות שנשלח לתיבת המייל שלך'}
          </p>
        </div>

        {activeError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-400 text-sm"
          >
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{activeError}</span>
          </div>
        )}

        {infoMessage && !activeError && (
          <div
            role="status"
            className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 text-sm"
          >
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{infoMessage}</span>
          </div>
        )}

        {step === 'email' ? (
          <form onSubmit={handleRequestOtp} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1.5" htmlFor="login-email">
                כתובת אימייל מורשית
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
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full hud-input rounded-xl py-3 pr-11 pl-4 text-left font-mono-num text-sm"
                  disabled={isBusy}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isBusy || !email.trim()}
              className="touch-target w-full py-3.5 px-4 rounded-xl bg-sky-400 hover:bg-sky-300 disabled:opacity-50 text-[#001E2C] font-extrabold text-base flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-sky-400/20"
            >
              {isBusy ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                  <span>שולח קוד אימות...</span>
                </>
              ) : (
                <>
                  <span>שלח קוד אימות למייל</span>
                  <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                </>
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl hud-elevated text-xs">
              <span className="font-mono-num truncate" dir="ltr">
                {email}
              </span>
              <button
                type="button"
                onClick={handleChangeEmail}
                disabled={isBusy}
                className="text-sky-400 hover:text-sky-300 font-semibold flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
              >
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                <span>החלף אימייל</span>
              </button>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1.5" htmlFor="login-otp">
                קוד אימות (6 ספרות)
              </label>
              <div className="relative">
                <KeyRound
                  className="w-5 h-5 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-sky-400/75"
                  aria-hidden="true"
                />
                <input
                  id="login-otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  dir="ltr"
                  maxLength={6}
                  autoFocus
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full hud-input rounded-xl py-3 pr-11 pl-4 text-center font-mono-num text-xl tracking-[0.45em] font-bold"
                  disabled={isBusy}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isBusy || otpCode.trim().length < 4}
              className="touch-target w-full py-3.5 px-4 rounded-xl bg-sky-400 hover:bg-sky-300 disabled:opacity-50 text-[#001E2C] font-extrabold text-base flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-sky-400/20"
            >
              {isBusy ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                  <span>מאמת ומתחבר...</span>
                </>
              ) : (
                <>
                  <span>אמת קוד והיכנס</span>
                  <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                </>
              )}
            </button>

            <div className="flex items-center justify-center pt-1">
              <button
                type="button"
                onClick={sendOtp}
                disabled={isBusy || resendCooldown > 0}
                className="text-xs font-semibold text-sky-400 hover:text-sky-300 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {resendCooldown > 0
                    ? `שליחה חוזרת בעוד ${resendCooldown} שניות`
                    : 'לא קיבלתי קוד — שלח שוב'}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
