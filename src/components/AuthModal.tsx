import React, { useState, useEffect } from 'react';
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  User,
} from 'firebase/auth';
import { X, Upload, Check, AlertCircle, Loader2, MailCheck } from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase';
import { Language, ThemeMode, normalizeHandle } from '../utils/bashartube';
import { getCopy } from '../i18n/translations';
import {
  checkHandleAvailability,
  createUserAndChannel,
  uploadMediaFile,
} from '../services/dbService';
import { ChannelProfile, UserProfile } from '../types/bashartube';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  language: Language;
  theme: ThemeMode;
  firebaseUser: User | null;
  needsOnboarding: boolean;
  onCompleted: (user: UserProfile, channel: ChannelProfile) => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function AuthModal({
  open,
  onClose,
  language,
  theme,
  firebaseUser,
  needsOnboarding,
  onCompleted,
  onToast,
}: AuthModalProps) {
  const t = getCopy(language);
  const [tab, setTab] = useState<'login' | 'register' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Channel onboarding fields
  const [channelName, setChannelName] = useState('');
  const [channelHandle, setChannelHandle] = useState('@');
  const [channelDesc, setChannelDesc] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState('');
  const [handleState, setHandleState] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');

  useEffect(() => {
    if (firebaseUser?.displayName && !channelName) {
      setChannelName(firebaseUser.displayName);
      const suggested = firebaseUser.displayName
        .toLowerCase()
        .replace(/[^a-z0-9_.]/g, '')
        .slice(0, 20);
      if (suggested.length >= 2) {
        setChannelHandle(`@${suggested}`);
      }
    }
    if (firebaseUser?.photoURL && !logoPreview) {
      setLogoPreview(firebaseUser.photoURL);
    }
  }, [firebaseUser]);

  // Live handle availability validation
  useEffect(() => {
    const norm = normalizeHandle(channelHandle);
    if (!channelHandle || channelHandle === '@') {
      setHandleState('idle');
      return;
    }
    if (!norm.valid) {
      setHandleState('invalid');
      return;
    }
    setHandleState('checking');
    const timer = window.setTimeout(async () => {
      try {
        const res = await checkHandleAvailability(channelHandle);
        if (!res.valid) setHandleState('invalid');
        else setHandleState(res.available ? 'available' : 'taken');
      } catch {
        setHandleState('idle');
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [channelHandle]);

  const showEmailVerificationScreen = Boolean(firebaseUser && !firebaseUser.emailVerified);
  const showOnboardingScreen = Boolean(firebaseUser && firebaseUser.emailVerified && needsOnboarding);

  useEffect(() => {
    if (!open || showOnboardingScreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, showOnboardingScreen, onClose]);

  if (!open) return null;

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
      onToast('success', language === 'bn' ? 'Google সাইন ইন সফল হয়েছে' : 'Signed in with Google');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Google sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (tab === 'forgot') {
      if (!email.trim()) {
        setErrorMsg('Email is required');
        return;
      }
      setBusy(true);
      try {
        await sendPasswordResetEmail(auth, email.trim());
        setInfoMsg(t.auth.forgotSent);
      } catch (err: any) {
        setErrorMsg(err?.message || 'Failed to send reset link');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (tab === 'register') {
      if (password !== confirmPassword) {
        setErrorMsg(
          language === 'bn' ? 'পাসওয়ার্ড এবং কনফার্ম পাসওয়ার্ড মিলছে না।' : 'Passwords do not match.'
        );
        return;
      }
      if (password.length < 6) {
        setErrorMsg(
          language === 'bn' ? 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' : 'Password must be at least 6 characters.'
        );
        return;
      }
      if (!channelName.trim() || handleState !== 'available') {
        setErrorMsg(
          language === 'bn'
            ? 'সঠিক চ্যানেল নাম এবং খালি @হ্যান্ডেল প্রদান করুন।'
            : 'Please enter a channel name and an available @handle.'
        );
        return;
      }
    }

    setBusy(true);
    try {
      if (tab === 'login') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await sendEmailVerification(cred.user);
        setInfoMsg(t.auth.verifyBody);
      }
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setErrorMsg(
          language === 'bn'
            ? 'Firebase Console -> Authentication -> Sign-in method থেকে Email/Password চালু করুন, অথবা উপরের Google সাইন ইন ব্যবহার করুন।'
            : 'Enable Email/Password in Firebase Console (Authentication -> Sign-in method), or use Google Sign-In above.'
        );
      } else {
        setErrorMsg(err?.message || 'Authentication failed');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshVerification = async () => {
    if (!firebaseUser) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await firebaseUser.reload();
      if (!auth.currentUser?.emailVerified) {
        setErrorMsg(
          language === 'bn'
            ? 'ইমেইল এখনো ভেরিফাই হয়নি। আপনার ইনবক্স চেক করুন।'
            : 'Email is not verified yet. Please check your inbox.'
        );
      } else {
        onToast('success', language === 'bn' ? 'ইমেইল ভেরিফাই সম্পন্ন!' : 'Email verified!');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!channelName.trim()) {
      setErrorMsg(language === 'bn' ? 'চ্যানেলের নাম লিখুন' : 'Channel name is required');
      return;
    }
    if (handleState !== 'available') {
      setErrorMsg(t.auth.handleTaken);
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    try {
      let finalLogoUrl = logoPreview || '';
      if (logoFile) {
        const token = await firebaseUser.getIdToken();
        finalLogoUrl = await uploadMediaFile(logoFile, token, 'image');
      }
      const res = await createUserAndChannel({
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        name: channelName,
        rawHandle: channelHandle,
        description: channelDesc,
        logoUrl: finalLogoUrl,
        language,
        theme,
      });
      onToast(
        'success',
        language === 'bn' ? 'চ্যানেল সফলভাবে তৈরি হয়েছে!' : 'Channel created successfully!'
      );
      onCompleted(res.user, res.channel);
    } catch (err: any) {
      if (err?.message === 'HANDLE_TAKEN') {
        setHandleState('taken');
        setErrorMsg(t.auth.handleTaken);
      } else {
        setErrorMsg(err?.message || 'Failed to create channel');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.auth.welcomeTitle}
      onClick={(e) => {
        if (!showOnboardingScreen && e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 shadow-2xl my-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-neutral-950 dark:text-white">
            {showEmailVerificationScreen
              ? t.auth.verifyTitle
              : showOnboardingScreen
                ? t.auth.onboardingTitle
                : t.auth.welcomeTitle}
          </h2>
          {!showOnboardingScreen && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close authentication modal"
              className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
        {infoMsg && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-xs">
            {infoMsg}
          </div>
        )}

        {showEmailVerificationScreen ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-4 rounded-xl bg-neutral-100 dark:bg-neutral-800">
              <MailCheck className="w-6 h-6 text-rose-600 shrink-0" />
              <p className="text-sm text-neutral-700 dark:text-neutral-300">{t.auth.verifyBody}</p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleRefreshVerification}
              className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition-colors"
            >
              {busy ? '...' : t.auth.verifyCheckBtn}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => firebaseUser && sendEmailVerification(firebaseUser)}
              className="w-full py-2.5 px-4 rounded-xl border border-neutral-200 dark:border-neutral-700 text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              {t.auth.resendVerify}
            </button>
          </div>
        ) : showOnboardingScreen ? (
          <form onSubmit={handleCompleteOnboarding} className="space-y-4">
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {t.auth.onboardingSubtitle}
            </p>

            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                {t.auth.channelLogo}
              </label>
              <div className="flex items-center gap-3">
                {logoPreview ? (
                  <img
                    src={logoPreview}
                    alt="Channel logo preview"
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-full object-cover border border-neutral-200 dark:border-neutral-700"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-neutral-400">
                    <Upload className="w-5 h-5" />
                  </div>
                )}
                <label className="cursor-pointer px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800">
                  <span>{language === 'bn' ? 'ছবি আপলোড' : 'Upload Logo'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setLogoFile(f);
                        setLogoPreview(URL.createObjectURL(f));
                      }
                    }}
                  />
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                {t.auth.channelName}
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={channelName}
                onChange={(e) => setChannelName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                {t.auth.channelHandle}
              </label>
              <input
                type="text"
                required
                maxLength={32}
                value={channelHandle}
                onChange={(e) => {
                  const val = e.target.value;
                  setChannelHandle(val.startsWith('@') ? val : `@${val}`);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
              {handleState === 'checking' && (
                <p className="mt-1 text-xs text-neutral-500 flex items-center gap-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> {t.auth.handleChecking}
                </p>
              )}
              {handleState === 'available' && (
                <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" /> {t.auth.handleAvailable}
                </p>
              )}
              {handleState === 'taken' && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" /> {t.auth.handleTaken}
                </p>
              )}
              {handleState === 'invalid' && (
                <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                  {t.auth.handleInvalid}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                {t.auth.channelDesc}
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={channelDesc}
                onChange={(e) => setChannelDesc(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <button
              type="submit"
              disabled={busy || handleState !== 'available'}
              className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
            >
              {busy ? '...' : t.auth.createChannelBtn}
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {t.auth.welcomeSubtitle}
            </p>

            <button
              type="button"
              disabled={busy}
              onClick={handleGoogleSignIn}
              className="w-full py-2.5 px-4 rounded-xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 hover:opacity-90 text-sm font-semibold flex items-center justify-center gap-2.5 transition-opacity"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                />
              </svg>
              <span>{t.auth.continueGoogle}</span>
            </button>

            <div className="flex items-center gap-2 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs font-medium">
              <button
                type="button"
                onClick={() => setTab('login')}
                className={`flex-1 py-1.5 rounded-lg transition-colors ${
                  tab === 'login'
                    ? 'bg-white dark:bg-neutral-900 text-neutral-950 dark:text-white shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                {t.auth.tabLogin}
              </button>
              <button
                type="button"
                onClick={() => setTab('register')}
                className={`flex-1 py-1.5 rounded-lg transition-colors ${
                  tab === 'register'
                    ? 'bg-white dark:bg-neutral-900 text-neutral-950 dark:text-white shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                {t.auth.tabRegister}
              </button>
              <button
                type="button"
                onClick={() => setTab('forgot')}
                className={`flex-1 py-1.5 rounded-lg transition-colors ${
                  tab === 'forgot'
                    ? 'bg-white dark:bg-neutral-900 text-neutral-950 dark:text-white shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                {t.auth.tabForgot}
              </button>
            </div>

            <form onSubmit={handleEmailAuth} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                  {t.auth.email}
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              {tab !== 'forgot' && (
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                    {t.auth.password}
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
              )}

              {tab === 'register' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                      {t.auth.confirmPassword}
                    </label>
                    <input
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                      {t.auth.channelName}
                    </label>
                    <input
                      type="text"
                      required
                      value={channelName}
                      onChange={(e) => setChannelName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                      {t.auth.channelHandle}
                    </label>
                    <input
                      type="text"
                      required
                      value={channelHandle}
                      onChange={(e) => {
                        const val = e.target.value;
                        setChannelHandle(val.startsWith('@') ? val : `@${val}`);
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />
                    {handleState === 'available' && (
                      <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">
                        {t.auth.handleAvailable}
                      </p>
                    )}
                    {handleState === 'taken' && (
                      <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                        {t.auth.handleTaken}
                      </p>
                    )}
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition-colors"
              >
                {busy
                  ? '...'
                  : tab === 'login'
                    ? t.auth.loginBtn
                    : tab === 'register'
                      ? t.auth.registerBtn
                      : t.auth.forgotBtn}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
