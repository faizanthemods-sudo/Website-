import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useState } from 'react';
import { AI_BACKGROUNDS } from '../lib/assets';
import { getCachedAssetSrc } from '../lib/assetCache';
import {
  generateId,
  generateReferralCode,
  getDefaultSettings,
  hashPassword,
  normalizePhone,
} from '../lib/store';
import { loginUserInSupabase, registerUserInSupabase } from '../lib/supabase';
import type { AppDatabase, ScreenPreferences, User } from '../types';
import { AnimatedRoyalBackdrop } from './AnimatedRoyalBackdrop';
import { AiIconImage, MalikaLogoImage, RoyalSvg } from './RoyalIcons';

interface AuthScreenProps {
  db: AppDatabase;
  screenPrefs: ScreenPreferences;
  onAuthComplete: (user: User, freshDb: AppDatabase) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  db,
  screenPrefs,
  onAuthComplete,
}) => {
  // Sign In is FIRST, Sign Up is BESIDE IT (NO public Setup Admin option)
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [firstName, setFirstName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [referralCode, setReferralCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [authStageText, setAuthStageText] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const refParam = params.get('ref');
    if (refParam) {
      setReferralCode(refParam.trim().toUpperCase());
      setMode('register');
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanPhone = normalizePhone(phone);

    if (cleanPhone.length < 8) {
      setError('Please enter a valid mobile number.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setBusy(true);
    setAuthStageText('Verifying account with Supabase...');
    try {
      const passwordHash = await hashPassword(password);
      const { user, db: freshDb } = await loginUserInSupabase({
        phone: cleanPhone,
        passwordHash,
        defaultSettings: db.settings || getDefaultSettings(),
      });
      setAuthStageText('Account verified! Opening Dashboard...');
      await new Promise((r) => window.setTimeout(r, 320));
      onAuthComplete(user, freshDb);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in. Please try again.');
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
      setError('Please enter your first name.');
      return;
    }
    if (cleanPhone.length < 8) {
      setError('Please enter a valid phone number.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    setAuthStageText('Saving your account in Supabase...');
    try {
      const passwordHash = await hashPassword(password);
      const urlHasRef = Boolean(new URLSearchParams(window.location.search).get('ref'));
      const { user, db: freshDb } = await registerUserInSupabase({
        id: generateId(),
        name: cleanName,
        phone: cleanPhone,
        passwordHash,
        referralCode: generateReferralCode(cleanName),
        enteredReferralCode: referralCode,
        urlHasRef,
        defaultSettings: db.settings || getDefaultSettings(),
        transactionId: generateId(),
      });
      setAuthStageText('Account created! Opening Dashboard...');
      await new Promise((r) => window.setTimeout(r, 350));
      onAuthComplete(user, freshDb);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed. Please try again.');
    } finally {
      setBusy(false);
      setAuthStageText('');
    }
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center px-4 py-8 overflow-hidden">
      <AnimatedRoyalBackdrop preferences={screenPrefs} />

      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className={`w-full max-w-5xl neon-border-wrap shadow-2xl shadow-[#160530]/80 relative z-10 ${
          screenPrefs.neonBorders ? '' : 'neon-border-static'
        }`}
      >
        <div className="neon-border-inner grid lg:grid-cols-12 overflow-hidden">
          {/* Left Panel: Complete Urdu Platform Introduction */}
          <div className="lg:col-span-5 royal-velvet-card text-white p-7 sm:p-9 flex flex-col justify-between relative overflow-hidden">
            <img
              src={getCachedAssetSrc(AI_BACKGROUNDS.royalVelvet)}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-luminosity pointer-events-none"
            />
            <div className="relative z-10 space-y-5">
              <div className="flex items-center gap-4">
                <MalikaLogoImage className="w-16 h-16 shrink-0" />
                <div>
                  <h1 className="font-display text-2xl font-bold tracking-tight text-[#FDE68A]">
                    Malika Project
                  </h1>
                  <p className="text-sm text-purple-100/95 font-urdu" dir="rtl">
                    ملیکا پروجیکٹ — شاہی سرمایہ کاری پلیٹ فارم
                  </p>
                </div>
              </div>

              {/* Urdu Introduction Headline & Paragraph */}
              <div dir="rtl" className="text-right space-y-2.5 pt-1">
                <h2 className="font-urdu text-xl sm:text-2xl font-bold text-[#FDE68A] leading-loose">
                  ملیکا پروجیکٹ میں خوش آمدید
                </h2>
                <p className="font-urdu text-sm sm:text-base text-purple-100/95 leading-loose">
                  ایک جدید اور باوقار سرمایہ کاری پلیٹ فارم جہاں آپ اپنے پلانز کی مدد سے فوری منافع اور ہر چوبیس گھنٹے بعد خودکار آمدنی حاصل کر سکتے ہیں۔
                </p>
              </div>

              <div dir="rtl" className="space-y-3 border-t border-[#FDE68A]/25 pt-4 text-right">
                <div className="flex items-center gap-3">
                  <AiIconImage name="recharge" alt="Plans" className="w-10 h-10 shrink-0" />
                  <div className="flex-1">
                    <p className="font-urdu text-sm font-bold text-white">فوری پہلا منافع</p>
                    <p className="font-urdu text-xs text-purple-200">
                      پلان ایکٹیو ہوتے ہی پہلی کمائی اور ہر 24 گھنٹے بعد مسلسل منافع
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <AiIconImage name="team" alt="Team" className="w-10 h-10 shrink-0" />
                  <div className="flex-1">
                    <p className="font-urdu text-sm font-bold text-white">3 لیول ٹیم کمیشن</p>
                    <p className="font-urdu text-xs text-purple-200 tabular-nums">
                      لیول 1 ({db.settings.level1Percent}%) · لیول 2 ({db.settings.level2Percent}%) · لیول 3 ({db.settings.level3Percent}%)
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <AiIconImage name="proofs" alt="Proofs" className="w-10 h-10 shrink-0" />
                  <div className="flex-1">
                    <p className="font-urdu text-sm font-bold text-white">تصدیق شدہ پے آؤٹ پروفز</p>
                    <p className="font-urdu text-xs text-purple-200">
                      ودڈرال اسکرین شاٹ اپلوڈ کریں اور فوری انعام حاصل کریں
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div
              dir="rtl"
              className="relative z-10 mt-6 pt-4 border-t border-[#FDE68A]/20 flex items-center justify-between text-xs text-purple-200"
            >
              <span className="font-urdu">ملیکا پروجیکٹ آفیشل پورٹل</span>
              {db.settings.registrationBonus > 0 && (
                <span className="font-mono text-[#FDE68A] font-semibold tabular-nums" dir="ltr">
                  +Rs. {db.settings.registrationBonus.toLocaleString()} Bonus
                </span>
              )}
            </div>
          </div>

          {/* Right Panel: Sign In FIRST, Sign Up BESIDE IT */}
          <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center relative">
            {/* 2-Tab Switch: Sign In first, Sign Up beside it */}
            <div className="grid grid-cols-2 gap-1.5 p-1.5 bg-[#1B0738]/80 rounded-2xl mb-6 border border-[#FDE68A]/30">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`py-2.5 px-4 text-xs sm:text-sm font-bold rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                  mode === 'login'
                    ? 'royal-btn-gold shadow-md'
                    : 'text-purple-200 hover:text-white hover:bg-white/5'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`py-2.5 px-4 text-xs sm:text-sm font-bold rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                  mode === 'register'
                    ? 'royal-btn-glow shadow-md'
                    : 'text-purple-200 hover:text-white hover:bg-white/5'
                }`}
              >
                Sign Up
              </button>
            </div>

            {error && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-4 px-4 py-3 rounded-xl bg-red-500/20 border border-red-400/60 text-red-100 text-xs sm:text-sm font-medium"
              >
                {error}
              </motion.div>
            )}

            <AnimatePresence mode="wait">
              {mode === 'login' ? (
                <motion.form
                  key="login"
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  transition={{ duration: 0.2 }}
                  onSubmit={handleLogin}
                  className="space-y-4"
                >
                  <div>
                    <h3 className="font-display text-xl sm:text-2xl font-bold text-[#FDE68A]">
                      Sign In to Your Account
                    </h3>
                    <p className="text-xs sm:text-sm text-purple-200/80 mt-1">
                      Enter your registered phone number and password.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#FDE68A] mb-1.5">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      required
                      disabled={busy}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="03001234567"
                      className="w-full h-12 px-4 rounded-xl royal-gaming-input text-sm tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#FDE68A] mb-1.5">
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
                        className="w-full h-12 pl-4 pr-12 rounded-xl royal-gaming-input text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-lg text-purple-200 hover:text-[#FDE68A] flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <RoyalSvg kind={showPassword ? 'eyeOff' : 'eye'} className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-12 rounded-xl royal-btn-gold font-bold text-sm cursor-pointer disabled:opacity-70 flex items-center justify-center gap-2.5 mt-2"
                  >
                    {busy ? (
                      <>
                        <span className="w-4 h-4 rounded-full border-2 border-[#240845]/30 border-t-[#240845] animate-spin" />
                        <span>{authStageText || 'Signing In...'}</span>
                      </>
                    ) : (
                      <span>Sign In &amp; Go to Dashboard</span>
                    )}
                  </button>
                </motion.form>
              ) : (
                <motion.form
                  key="register"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.2 }}
                  onSubmit={handleRegister}
                  className="space-y-4"
                >
                  <div>
                    <h3 className="font-display text-xl sm:text-2xl font-bold text-[#FDE68A]">
                      Create New Account
                    </h3>
                    <p className="text-xs sm:text-sm text-purple-200/80 mt-1">
                      Register securely and launch your Malika Project dashboard.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#FDE68A] mb-1.5">
                      First Name
                    </label>
                    <input
                      type="text"
                      required
                      disabled={busy}
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Enter your first name"
                      className="w-full h-12 px-4 rounded-xl royal-gaming-input text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#FDE68A] mb-1.5">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      required
                      disabled={busy}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="03001234567"
                      className="w-full h-12 px-4 rounded-xl royal-gaming-input text-sm tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#FDE68A] mb-1.5">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        disabled={busy}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full h-12 pl-4 pr-12 rounded-xl royal-gaming-input text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-lg text-purple-200 hover:text-[#FDE68A] flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <RoyalSvg kind={showPassword ? 'eyeOff' : 'eye'} className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-purple-200/80 mb-1.5">
                      Referral Code (Optional)
                    </label>
                    <input
                      type="text"
                      disabled={busy}
                      value={referralCode}
                      onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                      placeholder="Invite code if you have one"
                      className="w-full h-11 px-4 rounded-xl royal-gaming-input text-xs font-mono uppercase"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-12 rounded-xl royal-btn-glow font-bold text-sm cursor-pointer disabled:opacity-70 flex items-center justify-center gap-2.5 mt-1"
                  >
                    {busy ? (
                      <>
                        <span className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                        <span>{authStageText || 'Creating Account...'}</span>
                      </>
                    ) : (
                      <span>Create Account &amp; Go to Dashboard</span>
                    )}
                  </button>
                </motion.form>
              )}
            </AnimatePresence>

            {/* Full-Card Loading Overlay during Supabase Auth */}
            <AnimatePresence>
              {busy && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 bg-[#1B0738]/75 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center z-20"
                >
                  <div className="relative w-16 h-16 mb-4">
                    <div className="absolute inset-0 rounded-full border-4 border-[#FDE68A]/20" />
                    <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-[#FDE68A] border-r-[#A855F7] animate-spin" />
                    <div className="absolute inset-2 rounded-full overflow-hidden">
                      <MalikaLogoImage className="w-full h-full" />
                    </div>
                  </div>
                  <p className="font-display text-base font-bold text-[#FDE68A]">
                    {authStageText || 'Connecting to Malika Cloud...'}
                  </p>
                  <p className="text-xs text-purple-200 mt-1">
                    Please wait while your credentials sync securely.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
