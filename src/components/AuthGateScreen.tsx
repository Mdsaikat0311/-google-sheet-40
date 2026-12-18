import React, { useState } from 'react';
import {
  Mail,
  Lock,
  User as UserIcon,
  Eye,
  EyeOff,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  KeyRound,
  Sun,
  Moon,
} from 'lucide-react';
import {
  loginWithEmail,
  registerWithEmail,
  resetPasswordWithEmail,
  loginWithGoogleApp,
  formatFirebaseAuthError,
} from '../services/auth';

interface AuthGateScreenProps {
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  businessName?: string;
}

export const AuthGateScreen: React.FC<AuthGateScreenProps> = ({
  theme = 'dark',
  onToggleTheme,
  businessName,
}) => {
  const isLight = theme === 'light';
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!email.trim()) {
      setErrorMsg('আপনার Gmail বা ইমেইল ঠিকানা লিখুন।');
      return;
    }

    if (mode === 'reset') {
      setIsLoading(true);
      try {
        await resetPasswordWithEmail(email);
        setInfoMsg('পাসওয়ার্ড রিসেট করার লিংক আপনার ইমেইলে পাঠানো হয়েছে। ইনবক্স/স্প্যাম চেক করুন।');
      } catch (err) {
        setErrorMsg(formatFirebaseAuthError(err));
      } finally {
        setIsLoading(false);
      }
      return;
    }

    if (password.length < 6) {
      setErrorMsg('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
      return;
    }

    if (mode === 'register' && password !== confirmPassword) {
      setErrorMsg('দুইটি পাসওয়ার্ড মেলেনি। আবার সঠিকভাবে লিখুন।');
      return;
    }

    setIsLoading(true);
    try {
      if (mode === 'login') {
        await loginWithEmail(email, password);
      } else {
        await registerWithEmail(name, email, password);
      }
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setIsGoogleLoading(true);
    try {
      await loginWithGoogleApp();
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setIsGoogleLoading(false);
    }
  };

  return (
    <div
      className={`min-h-screen w-full flex flex-col justify-center items-center p-4 sm:p-6 relative overflow-hidden ${
        isLight ? 'bg-[#f4f7fb] text-slate-900' : 'bg-[#0a0c13] text-gray-100'
      }`}
    >
      {/* Subtle Ambient Glow */}
      <div
        className={`pointer-events-none absolute -top-32 -left-32 w-96 h-96 rounded-full blur-3xl opacity-20 ${
          isLight ? 'bg-sky-400' : 'bg-pink-600'
        }`}
      />
      <div
        className={`pointer-events-none absolute -bottom-32 -right-32 w-96 h-96 rounded-full blur-3xl opacity-20 ${
          isLight ? 'bg-teal-400' : 'bg-purple-600'
        }`}
      />

      {onToggleTheme && (
        <button
          type="button"
          onClick={onToggleTheme}
          className={`absolute top-4 right-4 p-2.5 rounded-xl border transition-colors cursor-pointer ${
            isLight
              ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 shadow-xs'
              : 'bg-[#121622] border-[#22293d] text-amber-300 hover:bg-[#1a2033]'
          }`}
          title={isLight ? 'ডার্ক মোড চালু করুন' : 'হোয়াইট মোড চালু করুন'}
        >
          {isLight ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>
      )}

      <div className="w-full max-w-md z-10">
        {/* Form Card: Login / Register */}
        <div
          className={`rounded-2xl border p-6 sm:p-8 flex flex-col justify-center ${
            isLight
              ? 'bg-white border-slate-200 shadow-xl shadow-slate-200/70'
              : 'bg-[#121622] border-[#22293d] shadow-2xl'
          }`}
        >
          {/* Mode Tabs */}
          {mode !== 'reset' ? (
            <div
              className={`grid grid-cols-2 p-1 rounded-xl border mb-6 ${
                isLight ? 'bg-slate-100 border-slate-200' : 'bg-[#0b0e16] border-[#1f2639]'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className={`py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  mode === 'login'
                    ? isLight
                      ? 'bg-white text-sky-700 shadow-xs'
                      : 'bg-gradient-to-r from-pink-600 to-rose-600 text-white shadow-md'
                    : isLight
                    ? 'text-slate-600 hover:text-slate-900'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                লগইন করুন
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className={`py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  mode === 'register'
                    ? isLight
                      ? 'bg-white text-sky-700 shadow-xs'
                      : 'bg-gradient-to-r from-pink-600 to-rose-600 text-white shadow-md'
                    : isLight
                    ? 'text-slate-600 hover:text-slate-900'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                নতুন রেজিস্টার
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between mb-5 pb-3 border-b border-[#22293d]/50">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-pink-500" />
                <h2 className="text-base font-bold">পাসওয়ার্ড রিসেট করুন</h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className="text-xs font-semibold text-pink-400 hover:underline cursor-pointer"
              >
                লগইনে ফিরে যান
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{infoMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${isLight ? 'text-slate-700' : 'text-gray-300'}`}>
                  আপনার নাম / ব্যবসার নাম
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="যেমন: মিস্টার শপ"
                    className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-900 focus:border-sky-500'
                        : 'bg-[#0b0e16] border-[#252d44] text-white focus:border-pink-500'
                    }`}
                  />
                </div>
              </div>
            )}

            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isLight ? 'text-slate-700' : 'text-gray-300'}`}>
                Gmail / ইমেইল ঠিকানা
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="example@gmail.com"
                  required
                  autoComplete="email"
                  className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${
                    isLight
                      ? 'bg-slate-50 border-slate-200 text-slate-900 focus:border-sky-500'
                      : 'bg-[#0b0e16] border-[#252d44] text-white focus:border-pink-500'
                  }`}
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className={`text-xs font-semibold ${isLight ? 'text-slate-700' : 'text-gray-300'}`}>
                    পাসওয়ার্ড
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className={`text-[11px] font-semibold hover:underline cursor-pointer ${
                        isLight ? 'text-sky-600' : 'text-pink-400'
                      }`}
                    >
                      পাসওয়ার্ড ভুলে গেছেন?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="কমপক্ষে ৬ অক্ষর"
                    required
                    minLength={6}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    className={`w-full pl-10 pr-10 py-2.5 rounded-xl border text-sm focus:outline-none ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-900 focus:border-sky-500'
                        : 'bg-[#0b0e16] border-[#252d44] text-white focus:border-pink-500'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-200 cursor-pointer"
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${isLight ? 'text-slate-700' : 'text-gray-300'}`}>
                  পাসওয়ার্ড নিশ্চিত করুন
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="পুনরায় পাসওয়ার্ড দিন"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-900 focus:border-sky-500'
                        : 'bg-[#0b0e16] border-[#252d44] text-white focus:border-pink-500'
                    }`}
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading || isGoogleLoading}
              className={`w-full py-3 rounded-xl font-bold text-sm text-white flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60 ${
                isLight
                  ? 'bg-gradient-to-r from-sky-600 to-teal-600 hover:from-sky-500 hover:to-teal-500 shadow-md'
                  : 'bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-500 hover:to-rose-500 shadow-lg shadow-pink-600/25'
              }`}
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>অপেক্ষা করুন...</span>
                </>
              ) : (
                <>
                  <span>
                    {mode === 'login'
                      ? 'লগইন করে প্রবেশ করুন'
                      : mode === 'register'
                      ? 'রেজিস্টার করে প্রবেশ করুন'
                      : 'রিসেট লিংক পাঠান'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Divider + Quick Google Login */}
          <div className="my-5 flex items-center gap-3">
            <div className={`h-px flex-1 ${isLight ? 'bg-slate-200' : 'bg-[#22293d]'}`} />
            <span className={`text-[11px] font-medium ${isLight ? 'text-slate-400' : 'text-gray-500'}`}>
              অথবা
            </span>
            <div className={`h-px flex-1 ${isLight ? 'bg-slate-200' : 'bg-[#22293d]'}`} />
          </div>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={isLoading || isGoogleLoading}
            className={`w-full py-2.5 px-4 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-60 ${
              isLight
                ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50 shadow-xs'
                : 'bg-[#171c2b] border-[#2a334d] text-gray-200 hover:bg-[#1e2438]'
            }`}
          >
            {isGoogleLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <svg className="w-4 h-4" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
            )}
            <span>Google (Gmail) দিয়ে সরাসরি লগইন করুন</span>
          </button>
        </div>
      </div>
    </div>
  );
};
