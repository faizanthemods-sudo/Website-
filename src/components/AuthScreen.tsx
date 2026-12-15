import { AnimatePresence, motion } from 'motion/react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccountBlockedError,
  bootstrapAdminApi,
  loginUserApi,
  registerUserApi,
} from '../lib/api';
import { getDefaultSettings, normalizePhone } from '../lib/store';
import type { AppDatabase, ScreenPreferences, User } from '../types';
import { AnimatedRoyalBackdrop } from './AnimatedRoyalBackdrop';
import {
  MalikaLogoImage,
  PakistanFlagIcon,
  PaymentMethodBrandIcon,
  RoyalSvg,
} from './RoyalIcons';

interface AuthScreenProps {
  db: AppDatabase;
  hasAdmin?: boolean;
  screenPrefs: ScreenPreferences;
  blockedPopupMessage?: string;
  onDismissBlockedPopup?: () => void;
  onAuthComplete: (user: User, freshDb: AppDatabase) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  db,
  hasAdmin = true,
  screenPrefs,
  blockedPopupMessage = '',
  onDismissBlockedPopup,
  onAuthComplete,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'bootstrap_admin'>(() => {
    if (typeof window === 'undefined') return 'login';
    const params = new URLSearchParams(window.location.search);
    const modeParam = (params.get('mode') || '').toLowerCase();
    const wantsSignup =
      Boolean(params.get('ref')) ||
      params.get('signup') === '1' ||
      modeParam === 'signup' ||
      modeParam === 'register' ||
      window.location.hash.toLowerCase().includes('signup');
    return wantsSignup ? 'register' : 'login';
  });

  const [firstName, setFirstName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [referralCode, setReferralCode] = useState('');
  const [error, setError] = useState('');
  const [blockedModalMsg, setBlockedModalMsg] = useState(blockedPopupMessage);
  const [busy, setBusy] = useState(false);
  const [authStageText, setAuthStageText] = useState('');

  const authSectionRef = useRef<HTMLElement | null>(null);
  const loginPhoneRef = useRef<HTMLInputElement | null>(null);
  const registerNameRef = useRef<HTMLInputElement | null>(null);

  const scrollToAuthSection = useCallback(
    (targetMode?: 'login' | 'register' | 'bootstrap_admin') => {
      const nextMode = targetMode ?? mode;
      if (targetMode) {
        setMode(targetMode);
        setError('');
      }
      window.setTimeout(() => {
        authSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        window.setTimeout(() => {
          if (nextMode === 'register') {
            registerNameRef.current?.focus({ preventScroll: true });
          } else {
            loginPhoneRef.current?.focus({ preventScroll: true });
          }
        }, 300);
      }, 20);
    },
    [mode]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const refParam = params.get('ref');
    const modeParam = (params.get('mode') || '').toLowerCase();
    const wantsSignup =
      Boolean(refParam) ||
      params.get('signup') === '1' ||
      modeParam === 'signup' ||
      modeParam === 'register' ||
      window.location.hash.toLowerCase().includes('signup');

    if (refParam) {
      setReferralCode(refParam.trim().replace(/\s+/g, '').toUpperCase());
    }
    if (wantsSignup) {
      setMode('register');
      const timer = window.setTimeout(() => {
        authSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
      return () => window.clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    if (blockedPopupMessage) {
      setBlockedModalMsg(blockedPopupMessage);
    }
  }, [blockedPopupMessage]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanPhone = normalizePhone(phone);

    if (cleanPhone.length < 8) {
      setError('Please enter a valid Pakistani mobile number.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setBusy(true);
    setAuthStageText('Verifying account...');
    try {
      const { user, db: freshDb } = await loginUserApi({
        phone: cleanPhone,
        password,
        defaultSettings: db.settings || getDefaultSettings(),
      });
      setAuthStageText('Opening Dashboard...');
      await new Promise((r) => window.setTimeout(r, 250));
      onAuthComplete(user, freshDb);
    } catch (err) {
      if (
        err instanceof AccountBlockedError ||
        (err as { code?: string })?.code === 'ACCOUNT_BLOCKED'
      ) {
        setBlockedModalMsg(
          err instanceof Error
            ? err.message
            : 'Your account has been blocked by Admin.'
        );
        setError('');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to sign in. Please try again.');
      }
    } finally {
      setBusy(false);
      setAuthStageText('');
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanName = firstName.trim();
    const cleanPhone = normalizePhone(phone);

    if (cleanName.length < 2) {
      setError('Please enter your name.');
      return;
    }
    if (cleanPhone.length < 8) {
      setError('Please enter a valid Pakistani phone number.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    setAuthStageText('Creating account...');
    try {
      const urlHasRef = Boolean(new URLSearchParams(window.location.search).get('ref'));
      const { user, db: freshDb } = await registerUserApi({
        name: cleanName,
        phone: cleanPhone,
        password,
        enteredReferralCode: referralCode.trim().replace(/\s+/g, '').toUpperCase(),
        urlHasRef,
        defaultSettings: db.settings || getDefaultSettings(),
      });
      setAuthStageText('Opening Dashboard...');
      await new Promise((r) => window.setTimeout(r, 250));
      onAuthComplete(user, freshDb);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed. Please try again.');
    } finally {
      setBusy(false);
      setAuthStageText('');
    }
  };

  const handleBootstrapAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanName = firstName.trim();
    const cleanPhone = normalizePhone(phone);

    if (cleanName.length < 2) {
      setError('Please enter your admin name.');
      return;
    }
    if (cleanPhone.length < 8) {
      setError('Please enter a valid mobile number.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    setAuthStageText('Creating primary admin account...');
    try {
      const { user, db: freshDb } = await bootstrapAdminApi({
        name: cleanName,
        phone: cleanPhone,
        password,
        defaultSettings: db.settings || getDefaultSettings(),
      });
      setAuthStageText('Opening Dashboard...');
      await new Promise((r) => window.setTimeout(r, 250));
      onAuthComplete(user, freshDb);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin setup failed.');
    } finally {
      setBusy(false);
      setAuthStageText('');
    }
  };

  return (
    <div
      className={`min-h-screen relative flex flex-col items-center px-3.5 sm:px-6 py-4 sm:py-6 gap-4 sm:gap-5 overflow-x-hidden ${
        db.settings.discountEnabled ? 'offer-festive-theme' : ''
      }`}
    >
      <AnimatedRoyalBackdrop
        preferences={screenPrefs}
        discountEnabled={Boolean(db.settings.discountEnabled)}
      />

      {/* =====================================================================
       * 1. Compact First Intro Section (Short, Clean & Pakistani-Themed)
       * ===================================================================== */}
      <section
        aria-label="Malika Project Overview"
        className={`w-full max-w-3xl neon-border-wrap shadow-xl shadow-[#0E0224]/80 relative z-10 ${
          screenPrefs.neonBorders ? '' : 'neon-border-static'
        }`}
      >
        <div className="neon-border-inner relative overflow-hidden bg-gradient-to-br from-[#1C053C] via-[#102922] to-[#1A0638] p-4 sm:p-5 space-y-3.5">
          {/* Header Row */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative shrink-0">
                <MalikaLogoImage className="w-11 h-11 sm:w-12 sm:h-12" />
                <span className="absolute -bottom-1 -right-1 rounded p-0.5 bg-[#01411C] border border-[#FDE68A]/70">
                  <PakistanFlagIcon className="w-4 h-2.5 rounded-[1px] border-0 shadow-none" />
                </span>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-[#FDE68A]">
                    Malika Project
                  </h1>
                  <PakistanFlagIcon className="w-5 h-3.5" />
                  {db.settings.discountEnabled && (
                    <span className="px-2 py-0.5 rounded-md bg-rose-600/90 border border-[#FDE047]/65 text-[10px] font-black text-[#FEF08A] whitespace-nowrap">
                      🎉 {db.settings.discountPercent || 10}% OFF
                    </span>
                  )}
                </div>
                <p className="font-urdu text-xs sm:text-sm text-emerald-100/95 truncate" dir="rtl">
                  ملیکا پروجیکٹ — پاکستان کا شاہی سرمایہ کاری پلیٹ فارم
                </p>
              </div>
            </div>

            {db.settings.registrationBonus > 0 && (
              <span className="font-mono text-[11px] font-bold text-[#FDE68A] tabular-nums shrink-0">
                +Rs. {db.settings.registrationBonus.toLocaleString()} Bonus
              </span>
            )}
          </div>

          {/* Concise Intro Details */}
          <p className="font-urdu text-xs sm:text-sm text-purple-100/95 leading-relaxed text-right" dir="rtl">
            فوری پہلا منافع، ہر 24 گھنٹے بعد خودکار آمدنی اور 3 لیول ٹیم کمیشن (
            {db.settings.level1Percent}% / {db.settings.level2Percent}% / {db.settings.level3Percent}%)۔
            ایزی پیسہ، جاز کیش اور بینک کے ذریعے تیز پے آؤٹس۔
          </p>

          {/* Compact 3-Metric Row + Pakistani Wallets */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-[#0D211B]/80 border border-emerald-400/30 px-2 py-1.5">
              <span className="block text-[10px] text-emerald-200/80">Min Deposit</span>
              <span className="font-mono font-bold text-xs text-[#FDE68A] tabular-nums">
                Rs. {db.settings.minDeposit.toLocaleString()}
              </span>
            </div>
            <div className="rounded-xl bg-[#0D211B]/80 border border-emerald-400/30 px-2 py-1.5">
              <span className="block text-[10px] text-emerald-200/80">Min Withdraw</span>
              <span className="font-mono font-bold text-xs text-white tabular-nums">
                Rs. {db.settings.minWithdrawal.toLocaleString()}
              </span>
            </div>
            <div className="rounded-xl bg-[#0D211B]/80 border border-[#FDE68A]/35 px-2 py-1.5">
              <span className="block text-[10px] text-purple-200/80">Free Reward</span>
              <span className="font-mono font-bold text-xs text-emerald-300 tabular-nums">
                Rs. {db.settings.whatsappRewardAmount}
              </span>
            </div>
          </div>

          {/* Pakistani Payment Wallets (Dynamic from Admin Payment Methods) + Compact Action Buttons */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              {(db.paymentMethods.length > 0
                ? db.paymentMethods
                : [
                    { id: 'def-ep', name: 'Easypaisa', logoUrl: '' },
                    { id: 'def-jc', name: 'JazzCash', logoUrl: '' },
                    { id: 'def-sp', name: 'SadaPay', logoUrl: '' },
                    { id: 'def-np', name: 'NayaPay', logoUrl: '' },
                    { id: 'def-bk', name: 'Bank Transfer', logoUrl: '' },
                  ]
              ).map((gateway) => (
                <div
                  key={gateway.id}
                  className="inline-flex items-center gap-1.5 min-w-0"
                  title={gateway.name}
                >
                  <PaymentMethodBrandIcon
                    methodName={gateway.name}
                    logoUrl={gateway.logoUrl}
                    className="w-7 h-7 rounded-lg shrink-0"
                    showBadgeBorder
                  />
                  <span className="text-[11px] font-medium text-emerald-100/90 truncate max-w-[78px]">
                    {gateway.name}
                  </span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 shrink-0">
              <button
                type="button"
                onClick={() => scrollToAuthSection('login')}
                className="min-h-[40px] px-3 rounded-xl royal-sheen-btn royal-btn-gold font-extrabold text-xs flex items-center justify-center cursor-pointer whitespace-nowrap"
              >
                Go to Sign In
              </button>

              <button
                type="button"
                onClick={() => scrollToAuthSection('register')}
                className="min-h-[40px] px-3 rounded-xl bg-gradient-to-r from-[#01411C] to-[#059669] hover:from-[#046A38] hover:to-[#10B981] border border-[#FDE68A]/70 text-white font-extrabold text-xs flex items-center justify-center cursor-pointer whitespace-nowrap transition-colors"
              >
                Go to Sign Up
              </button>

              <button
                type="button"
                onClick={() => scrollToAuthSection(mode)}
                aria-label="Go Down to Login and Register"
                className="min-h-[40px] px-2.5 rounded-xl bg-[#270A54]/90 hover:bg-[#3A117A] border border-[#FDE68A]/45 text-[#FDE68A] font-bold text-xs flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
              >
                <span>Go Down</span>
                <RoyalSvg kind="chevron" className="w-3.5 h-3.5 rotate-90 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
       * 2. Compact Login & Register Card (Below Intro)
       * ===================================================================== */}
      <section
        id="auth-form-section"
        ref={authSectionRef}
        aria-label="Login and Register"
        className={`w-full max-w-xl neon-border-wrap shadow-2xl shadow-[#160530]/85 relative z-10 scroll-mt-4 ${
          screenPrefs.neonBorders ? '' : 'neon-border-static'
        }`}
      >
        <div className="neon-border-inner p-4 sm:p-6 relative bg-gradient-to-b from-[#23084A] to-[#16042E]">
          {/* Pakistani Header Strip + Tabs */}
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <div className="flex items-center gap-2 min-w-0">
              <PakistanFlagIcon className="w-5 h-3.5 shrink-0" />
              <span className="font-display font-bold text-sm text-[#FDE68A] truncate">
                Malika Pakistan Portal
              </span>
            </div>
            <span className="text-[11px] text-emerald-200/90 tabular-nums shrink-0">
              PKR Verified
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#120328]/90 rounded-xl mb-4 border border-[#FDE68A]/30">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`min-h-[40px] py-1.5 px-4 text-xs sm:text-sm font-bold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                mode === 'login'
                  ? 'royal-btn-gold shadow-sm'
                  : 'text-purple-200 hover:text-white hover:bg-white/5'
              }`}
            >
              Login
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`min-h-[40px] py-1.5 px-4 text-xs sm:text-sm font-bold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                mode === 'register'
                  ? 'bg-gradient-to-r from-[#01411C] to-[#059669] text-white border border-[#FDE68A]/65 shadow-sm'
                  : 'text-purple-200 hover:text-white hover:bg-white/5'
              }`}
            >
              Register
            </button>
          </div>

          {!hasAdmin && (
            <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-amber-500/15 border border-amber-400/50 flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#FDE68A] font-semibold">
                First-run setup: No Admin account exists yet.
              </span>
              <button
                type="button"
                onClick={() => {
                  setMode((prev) => (prev === 'bootstrap_admin' ? 'login' : 'bootstrap_admin'));
                  setError('');
                }}
                className="px-2.5 py-1 rounded-lg royal-btn-gold text-[11px] font-bold shrink-0 cursor-pointer"
              >
                {mode === 'bootstrap_admin' ? 'Back' : 'Claim Admin'}
              </button>
            </div>
          )}

          {error && (
            <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-red-500/20 border border-red-400/60 text-red-100 text-xs font-medium">
              {error}
            </div>
          )}

          <AnimatePresence mode="wait">
            {mode === 'login' ? (
              <motion.form
                key="login"
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 8 }}
                transition={{ duration: 0.16 }}
                onSubmit={handleLogin}
                className="space-y-3"
              >
                <div>
                  <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                    Mobile Number
                  </label>
                  <input
                    ref={loginPhoneRef}
                    type="tel"
                    required
                    disabled={busy}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="03001234567"
                    className="w-full h-11 px-3.5 rounded-xl royal-gaming-input text-sm tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      disabled={busy}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full h-11 pl-3.5 pr-11 rounded-xl royal-gaming-input text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg text-purple-200 hover:text-[#FDE68A] flex items-center justify-center cursor-pointer"
                    >
                      <RoyalSvg kind={showPassword ? 'eyeOff' : 'eye'} className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full h-11 rounded-xl royal-sheen-btn royal-btn-gold font-extrabold text-sm cursor-pointer disabled:opacity-70 flex items-center justify-center gap-2 mt-1"
                >
                  {busy ? (
                    <>
                      <span className="w-4 h-4 rounded-full border-2 border-[#240845]/30 border-t-[#240845] animate-spin" />
                      <span>{authStageText || 'Logging in...'}</span>
                    </>
                  ) : (
                    <span>Login</span>
                  )}
                </button>
              </motion.form>
            ) : mode === 'bootstrap_admin' ? (
              <motion.form
                key="bootstrap_admin"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.16 }}
                onSubmit={handleBootstrapAdmin}
                className="space-y-3"
              >
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                      Admin Name
                    </label>
                    <input
                      type="text"
                      required
                      disabled={busy}
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Primary Admin"
                      className="w-full h-11 px-3.5 rounded-xl royal-gaming-input text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                      Admin Mobile Number
                    </label>
                    <input
                      type="tel"
                      required
                      disabled={busy}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="03001234567"
                      className="w-full h-11 px-3.5 rounded-xl royal-gaming-input text-sm tabular-nums"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                    Admin Password
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    disabled={busy}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className="w-full h-11 px-3.5 rounded-xl royal-gaming-input text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full h-11 rounded-xl royal-sheen-btn royal-btn-gold font-extrabold text-sm cursor-pointer disabled:opacity-70 flex items-center justify-center gap-2 mt-1"
                >
                  <span>Initialize Admin Account</span>
                </button>
              </motion.form>
            ) : (
              <motion.form
                key="register"
                initial={{ opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -8 }}
                transition={{ duration: 0.16 }}
                onSubmit={handleRegister}
                className="space-y-3"
              >
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                      First / Full Name
                    </label>
                    <input
                      ref={registerNameRef}
                      type="text"
                      required
                      disabled={busy}
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Enter your name"
                      className="w-full h-11 px-3.5 rounded-xl royal-gaming-input text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                      Mobile Number
                    </label>
                    <input
                      type="tel"
                      required
                      disabled={busy}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="03001234567"
                      className="w-full h-11 px-3.5 rounded-xl royal-gaming-input text-sm tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        disabled={busy}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Min 6 characters"
                        className="w-full h-11 pl-3.5 pr-11 rounded-xl royal-gaming-input text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg text-purple-200 hover:text-[#FDE68A] flex items-center justify-center cursor-pointer"
                      >
                        <RoyalSvg kind={showPassword ? 'eyeOff' : 'eye'} className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-semibold text-emerald-200 truncate">
                        Invite Code (Optional)
                      </label>
                      {referralCode.trim() !== '' && (
                        <span className="text-[10px] font-mono font-bold text-emerald-300 shrink-0">
                          Linked
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      disabled={busy}
                      value={referralCode}
                      onChange={(e) =>
                        setReferralCode(e.target.value.replace(/\s+/g, '').toUpperCase())
                      }
                      placeholder="Referral code"
                      className="w-full h-11 px-3.5 rounded-xl royal-gaming-input text-xs font-mono uppercase"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full h-11 rounded-xl bg-gradient-to-r from-[#01411C] via-[#046A38] to-[#059669] hover:from-[#046A38] hover:to-[#10B981] border border-[#FDE68A]/75 text-white font-extrabold text-sm cursor-pointer disabled:opacity-70 flex items-center justify-center gap-2 mt-1 shadow-md transition-colors"
                >
                  {busy ? (
                    <>
                      <span className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                      <span>{authStageText || 'Registering...'}</span>
                    </>
                  ) : (
                    <>
                      <PakistanFlagIcon className="w-4 h-3" />
                      <span>Register</span>
                    </>
                  )}
                </button>
              </motion.form>
            )}
          </AnimatePresence>

          {/* Compact Loading Overlay */}
          <AnimatePresence>
            {busy && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 bg-[#1B0738]/85 flex flex-col items-center justify-center p-5 text-center z-20"
              >
                <div className="relative w-14 h-14 mb-3">
                  <div className="absolute inset-0 rounded-full border-4 border-[#FDE68A]/20" />
                  <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-[#FDE68A] border-r-emerald-400 animate-spin" />
                  <div className="absolute inset-2 rounded-full overflow-hidden">
                    <MalikaLogoImage className="w-full h-full" />
                  </div>
                </div>
                <p className="font-display text-sm font-bold text-[#FDE68A]">
                  {authStageText || 'Connecting...'}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </section>

      {/* Account Blocked Popup Modal */}
      <AnimatePresence>
        {blockedModalMsg && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9500] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => {
              setBlockedModalMsg('');
              onDismissBlockedPopup?.();
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 12 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl bg-gradient-to-br from-[#2B0726] via-[#1C0538] to-[#140328] border-2 border-rose-400/75 shadow-[0_0_50px_rgba(244,63,94,0.35)] p-6 text-center space-y-4"
            >
              <div className="w-16 h-16 rounded-2xl bg-rose-500/20 border-2 border-rose-400/60 flex items-center justify-center mx-auto text-rose-300">
                <RoyalSvg kind="lock" className="w-8 h-8" />
              </div>

              <div className="space-y-1.5">
                <span className="inline-block px-3 py-0.5 rounded-full bg-rose-500/25 border border-rose-400/50 text-[11px] font-bold text-rose-200 uppercase tracking-wider">
                  Access Restricted
                </span>
                <h2 className="font-display text-xl font-extrabold text-white">
                  Account Blocked
                </h2>
                <p className="text-sm text-rose-100/95 leading-relaxed">
                  {blockedModalMsg}
                </p>
                <p className="font-urdu text-sm text-amber-200/95 leading-relaxed pt-1" dir="rtl">
                  آپ کا اکاؤنٹ ایڈمن کی طرف سے بلاک کر دیا گیا ہے۔ مزید رہنمائی کے لیے سپورٹ ٹیم سے رابطہ کریں۔
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setBlockedModalMsg('');
                  onDismissBlockedPopup?.();
                }}
                className="w-full h-11 rounded-xl bg-gradient-to-r from-rose-600 to-rose-500 hover:from-rose-500 hover:to-rose-400 border border-rose-300/60 text-white font-extrabold text-sm cursor-pointer shadow-lg transition-colors"
              >
                OK, Understood
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
