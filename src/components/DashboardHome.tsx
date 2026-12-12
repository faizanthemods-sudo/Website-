import { motion } from 'motion/react';
import React, { useEffect, useState } from 'react';
import { AI_BACKGROUNDS } from '../lib/assets';
import { getCachedAssetSrc } from '../lib/assetCache';
import { sanitizeUrl, uploadImageToImgBB } from '../lib/imgbb';
import { generateId, getTeamDownline } from '../lib/store';
import type { AppDatabase, AppTab, ScreenPreferences, User } from '../types';
import {
  DashPngIcon,
  MalikaLogoImage,
  NavPngIcon,
  RoyalSvg,
  SectionThumbnailBanner,
} from './RoyalIcons';
import { showToast } from './ToastPortal';

interface DashboardHomeProps {
  db: AppDatabase;
  currentUser: User;
  screenPrefs: ScreenPreferences;
  onUpdateDb: (next: AppDatabase) => void;
  onNavigate: (tab: AppTab) => void;
  onOpenPromoFromHome: () => void;
}

function formatCountdown(targetIso: string, nowMs: number): string {
  const targetMs = new Date(targetIso).getTime();
  if (!Number.isFinite(targetMs)) {
    return '24:00:00';
  }
  const diff = Math.max(0, targetMs - nowMs);
  const hours = Math.floor(diff / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function computeCycleProgressPercent(targetIso: string, nowMs: number): number {
  const targetMs = new Date(targetIso).getTime();
  if (!Number.isFinite(targetMs)) return 0;
  const dayMs = 24 * 60 * 60 * 1000;
  const remaining = Math.max(0, Math.min(dayMs, targetMs - nowMs));
  return Math.round(((dayMs - remaining) / dayMs) * 100);
}

export const DashboardHome: React.FC<DashboardHomeProps> = ({
  db,
  currentUser,
  screenPrefs,
  onUpdateDb,
  onNavigate,
  onOpenPromoFromHome,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [uploadingTask, setUploadingTask] = useState(false);
  const [taskMsg, setTaskMsg] = useState('');
  const [taskErr, setTaskErr] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const activePlans = db.userPlans.filter(
    (up) => up.userId === currentUser.id && up.status === 'active'
  );
  const totalDailyOutput = activePlans.reduce((sum, up) => sum + up.dailyProfit, 0);
  const downline = getTeamDownline(db, currentUser);
  const totalTeamMembers =
    downline.level1.length + downline.level2.length + downline.level3.length;

  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://malikaproject.com';
  const referralLink = `${origin}/?ref=${currentUser.referralCode}`;

  const handleCopyInvite = () => {
    navigator.clipboard?.writeText(referralLink);
    setCopiedInvite(true);
    showToast({
      type: 'success',
      title: 'Referral Link Copied',
      message: referralLink,
    });
    window.setTimeout(() => setCopiedInvite(false), 1800);
  };

  const handleFollowChannel = () => {
    const safeUrl = sanitizeUrl(db.settings.whatsappChannelUrl);
    if (safeUrl) {
      window.open(safeUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleUploadWhatsappScreenshot = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setTaskErr('');
    setTaskMsg('');

    if (currentUser.whatsappRewardStatus === 'approved') {
      const msg = 'You have already claimed this one-time reward.';
      setTaskErr(msg);
      showToast({ type: 'error', title: 'Reward Already Claimed', message: msg });
      return;
    }

    setUploadingTask(true);
    try {
      const { url } = await uploadImageToImgBB(file, db.settings.imgbbApiKey);
      const submissionId = generateId();
      const nextUsers = db.users.map((u) =>
        u.id === currentUser.id
          ? {
              ...u,
              whatsappRewardStatus: 'pending' as const,
              whatsappScreenshotUrl: url,
            }
          : u
      );

      onUpdateDb({
        ...db,
        users: nextUsers,
        whatsappTasks: [
          {
            id: submissionId,
            userId: currentUser.id,
            userName: currentUser.name,
            userPhone: currentUser.phone,
            screenshotUrl: url,
            rewardAmount: db.settings.whatsappRewardAmount,
            status: 'pending',
            createdAt: new Date().toISOString(),
          },
          ...db.whatsappTasks,
        ],
      });

      const okMsg = 'Screenshot uploaded and submitted for Admin review.';
      setTaskMsg(okMsg);
      showToast({ type: 'success', title: 'Screenshot Submitted', message: okMsg });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Could not upload screenshot.';
      setTaskErr(errMsg);
      showToast({ type: 'error', title: 'Upload Failed', message: errMsg });
    } finally {
      setUploadingTask(false);
      e.target.value = '';
    }
  };

  const quickOptions: {
    id: string;
    label: string;
    sublabel: string;
    iconKind: 'dash' | 'nav';
    iconName: 'recharge' | 'withdraw' | 'proofs' | 'team' | 'promo' | 'support';
    aura: string;
    action: () => void;
  }[] = [
    {
      id: 'recharge',
      label: 'Recharge',
      sublabel: 'Activate Plans',
      iconKind: 'dash',
      iconName: 'recharge',
      aura: 'from-amber-400/35 via-purple-500/25 to-transparent',
      action: () => onNavigate('plans'),
    },
    {
      id: 'withdraw',
      label: 'Withdraw',
      sublabel: 'Cash Out PKR',
      iconKind: 'dash',
      iconName: 'withdraw',
      aura: 'from-yellow-400/35 via-amber-500/25 to-transparent',
      action: () => onNavigate('withdraw'),
    },
    {
      id: 'proofs',
      label: 'Proofs',
      sublabel: 'Earn Rs. 1–10',
      iconKind: 'nav',
      iconName: 'proofs',
      aura: 'from-violet-400/35 via-amber-400/25 to-transparent',
      action: () => onNavigate('proofs'),
    },
    {
      id: 'team',
      label: 'My Team',
      sublabel: '3-Tier Bonus',
      iconKind: 'nav',
      iconName: 'team',
      aura: 'from-purple-400/40 via-amber-400/20 to-transparent',
      action: () => onNavigate('team'),
    },
    {
      id: 'promo',
      label: 'Promo Code',
      sublabel: 'Claim Bonus',
      iconKind: 'dash',
      iconName: 'promo',
      aura: 'from-amber-300/35 via-fuchsia-500/25 to-transparent',
      action: onOpenPromoFromHome,
    },
    {
      id: 'support',
      label: 'Support',
      sublabel: 'VIP Live Chat',
      iconKind: 'dash',
      iconName: 'support',
      aura: 'from-fuchsia-400/35 via-amber-400/25 to-transparent',
      action: () => onNavigate('support'),
    },
  ];

  return (
    <div className="space-y-6 sm:space-y-7">
      {/* Top Welcome Banner */}
      <SectionThumbnailBanner
        thumb="dashboard"
        icon="home"
        title={`Welcome, ${currentUser.name}`}
        subtitle={`Member Code ${currentUser.referralCode} · Royal Wealth Command`}
      />

      {/* 1. Gaming-Luxury Royal Treasury Hero Card */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className={`neon-border-wrap shadow-2xl shadow-[#0D0221]/85 ${
          screenPrefs.neonBorders ? '' : 'neon-border-static'
        }`}
      >
        <div className="neon-border-inner p-5 sm:p-7 text-white relative overflow-hidden bg-gradient-to-br from-[#3E0D75] via-[#4C1388] to-[#210744]">
          <img
            src={getCachedAssetSrc(AI_BACKGROUNDS.royalVelvet)}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-luminosity pointer-events-none"
          />

          {/* Ambient Royal Spotlight Orbs */}
          <div
            aria-hidden="true"
            className="absolute -top-20 -left-16 w-64 h-64 rounded-full bg-purple-500/25 blur-3xl pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute -bottom-24 right-8 w-72 h-72 rounded-full bg-amber-400/18 blur-3xl pointer-events-none"
          />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            {/* Wallet Balance Display */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-4">
                <span className="relative flex items-center justify-center p-[2.5px] rounded-full bg-gradient-to-br from-[#FDE68A] via-[#A855F7] to-[#D97706] shadow-[0_0_24px_rgba(253,230,138,0.45)] shrink-0">
                  <MalikaLogoImage className="w-13 h-13 sm:w-15 sm:h-15 border-0 shadow-none" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#E9D5FF]">
                    Available Wallet Balance
                  </p>
                  <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight tabular-nums royal-brand-shine">
                    Rs. {currentUser.balance.toLocaleString()}
                  </h2>
                </div>
              </div>
              <p className="text-xs text-[#E9D5FF]/90 tabular-nums">
                Phone: {currentUser.phone} · Active Portfolios: {activePlans.length} · Daily
                Yield: Rs. {totalDailyOutput.toLocaleString()}
              </p>
            </div>

            {/* Redesigned Recharge & Withdraw Gaming CTA Buttons with New Custom PNGs */}
            <div className="grid grid-cols-2 gap-3.5 w-full lg:w-auto lg:min-w-[370px]">
              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => onNavigate('plans')}
                className="royal-sheen-btn group relative px-3.5 sm:px-5 py-3.5 rounded-2xl bg-gradient-to-br from-[#5B21B6] via-[#7E22CE] to-[#4C1D95] border border-[#FDE68A]/75 shadow-[0_12px_28px_-8px_rgba(147,51,234,0.72),0_0_18px_-4px_rgba(253,230,138,0.45)] flex items-center gap-3 cursor-pointer min-h-[66px]"
              >
                <span className="relative shrink-0 flex items-center justify-center">
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-amber-300/35 blur-md scale-110 pointer-events-none"
                  />
                  <DashPngIcon
                    name="recharge"
                    alt="Recharge"
                    className="relative z-10 w-11 h-11 sm:w-12 sm:h-12 group-hover:scale-105"
                  />
                </span>
                <div className="text-left min-w-0">
                  <span className="block text-sm sm:text-base font-bold leading-tight text-white truncate">
                    Recharge
                  </span>
                  <span className="block text-[11px] font-semibold text-[#FDE68A] truncate mt-0.5">
                    Activate Plans
                  </span>
                </div>
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => onNavigate('withdraw')}
                className="royal-sheen-btn group relative px-3.5 sm:px-5 py-3.5 rounded-2xl bg-gradient-to-br from-[#D97706] via-[#FACC15] to-[#EAB308] border border-[#FEF3C7] shadow-[0_12px_28px_-8px_rgba(245,158,11,0.72),0_0_20px_-4px_rgba(254,243,199,0.5)] flex items-center gap-3 cursor-pointer min-h-[66px]"
              >
                <span className="relative shrink-0 flex items-center justify-center">
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-[#2B0854]/30 blur-md scale-105 pointer-events-none"
                  />
                  <DashPngIcon
                    name="withdraw"
                    alt="Withdraw"
                    glow={false}
                    className="relative z-10 w-11 h-11 sm:w-12 sm:h-12 drop-shadow-[0_4px_10px_rgba(30,7,59,0.55)] group-hover:scale-105"
                  />
                </span>
                <div className="text-left min-w-0">
                  <span className="block text-sm sm:text-base font-bold leading-tight text-[#1E073B] truncate">
                    Withdraw
                  </span>
                  <span className="block text-[11px] font-bold text-[#3B0E6E] truncate mt-0.5">
                    Cash Out PKR
                  </span>
                </div>
              </motion.button>
            </div>
          </div>

          {/* 4-Column Quantitative Portfolio Strip */}
          <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-3.5 mt-6 pt-5 border-t border-[#FDE68A]/25">
            <div className="rounded-2xl bg-[#190535]/80 border border-[#FDE68A]/25 px-4 py-3.5 shadow-inner shadow-purple-950/60">
              <p className="text-xs text-[#E9D5FF]">Total Invested</p>
              <p className="font-mono font-bold text-base sm:text-lg text-white tabular-nums mt-0.5">
                Rs. {currentUser.totalInvested.toLocaleString()}
              </p>
            </div>
            <div className="rounded-2xl bg-[#190535]/80 border border-[#FDE68A]/35 px-4 py-3.5 shadow-inner shadow-purple-950/60">
              <p className="text-xs text-[#E9D5FF]">Total Earned</p>
              <p className="font-mono font-bold text-base sm:text-lg text-[#FDE68A] tabular-nums mt-0.5">
                Rs. {currentUser.totalEarned.toLocaleString()}
              </p>
            </div>
            <div className="rounded-2xl bg-[#190535]/80 border border-[#FDE68A]/25 px-4 py-3.5 shadow-inner shadow-purple-950/60">
              <p className="text-xs text-[#E9D5FF]">Team Commission</p>
              <p className="font-mono font-bold text-base sm:text-lg text-white tabular-nums mt-0.5">
                Rs. {currentUser.referralCommissionEarned.toLocaleString()}
              </p>
            </div>
            <div className="rounded-2xl bg-[#190535]/80 border border-emerald-400/30 px-4 py-3.5 shadow-inner shadow-purple-950/60">
              <p className="text-xs text-[#E9D5FF]">Total Withdrawn</p>
              <p className="font-mono font-bold text-base sm:text-lg text-emerald-300 tabular-nums mt-0.5">
                Rs. {currentUser.totalWithdrawn.toLocaleString()}
              </p>
            </div>
          </div>
        </div>
      </motion.section>

      {/* 2. Quick Options Gaming Command Hub — Glowing & Fully Visible */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
        className={`neon-border-wrap shadow-2xl shadow-[#0D0221]/80 ${
          screenPrefs.neonBorders ? '' : 'neon-border-static'
        }`}
      >
        <div className="neon-border-inner royal-glow-panel p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <NavPngIcon name="home" alt="Quick Options" active className="w-9 h-9 shrink-0" />
              <div>
                <h2 className="font-display text-base sm:text-lg font-bold text-[#FDE68A]">
                  Quick Options
                </h2>
                <p className="text-xs text-[#E9D5FF]">
                  Instant access to plans, payouts, proofs, team &amp; rewards
                </p>
              </div>
            </div>
            <span className="hidden sm:inline text-xs font-semibold text-[#FDE68A]/90 whitespace-nowrap">
              6 Quick Actions
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
            {quickOptions.map((opt, idx) => (
              <motion.button
                key={opt.id}
                type="button"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: idx * 0.03 }}
                whileHover={{ y: -3, scale: 1.02 }}
                whileTap={{ scale: 0.96 }}
                onClick={opt.action}
                className="royal-sheen-btn group relative rounded-2xl p-4 bg-gradient-to-br from-[#3B117B] via-[#280A56] to-[#1A053A] border border-[#FDE68A]/45 hover:border-[#FDE68A] shadow-[0_10px_26px_-10px_rgba(16,3,36,0.9)] hover:shadow-[0_0_26px_-4px_rgba(253,230,138,0.5)] flex flex-col items-center justify-center text-center gap-2.5 transition-all cursor-pointer min-h-[126px]"
              >
                {/* Radial Glow Pedestal Behind Icon */}
                <span className="relative flex items-center justify-center w-14 h-14 rounded-2xl bg-[#170433]/85 border border-[#FDE68A]/30 group-hover:border-[#FDE68A]/70 transition-colors">
                  <span
                    aria-hidden="true"
                    className={`absolute inset-0 rounded-2xl bg-gradient-to-b ${opt.aura} opacity-80 group-hover:opacity-100 transition-opacity pointer-events-none`}
                  />
                  {opt.iconKind === 'dash' ? (
                    <DashPngIcon
                      name={opt.iconName as 'recharge' | 'withdraw' | 'promo' | 'support'}
                      alt={opt.label}
                      className="relative z-10 w-11 h-11 group-hover:scale-110"
                    />
                  ) : (
                    <NavPngIcon
                      name={opt.iconName as 'proofs' | 'team'}
                      alt={opt.label}
                      active
                      className="relative z-10 w-10 h-10 group-hover:scale-110"
                    />
                  )}
                </span>

                <div className="w-full min-w-0">
                  <span className="block text-sm font-bold text-[#FDE68A] truncate">
                    {opt.label}
                  </span>
                  <span className="block text-[11px] font-medium text-[#E9D5FF] truncate mt-0.5">
                    {opt.sublabel}
                  </span>
                </div>
              </motion.button>
            ))}
          </div>
        </div>
      </motion.section>

      {/* 3. Active Plans & Live Yield Reactor Section */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
        className={`neon-border-wrap shadow-2xl shadow-[#0D0221]/80 ${
          screenPrefs.neonBorders ? '' : 'neon-border-static'
        }`}
      >
        <div className="neon-border-inner royal-glow-panel p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#FDE68A]/20">
            <div className="flex items-center gap-3.5">
              <span className="relative flex items-center justify-center shrink-0">
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-amber-400/25 blur-lg pointer-events-none"
                />
                <DashPngIcon
                  name="reactor"
                  alt="Active Plans"
                  className="relative z-10 w-12 h-12"
                />
              </span>
              <div>
                <h2 className="font-display text-base sm:text-lg font-bold text-[#FDE68A]">
                  Active Plans &amp; Next Income Timer
                </h2>
                <p className="text-xs text-[#E9D5FF] tabular-nums">
                  {activePlans.length > 0
                    ? `${activePlans.length} Active · Generating Rs. ${totalDailyOutput.toLocaleString()} every 24h`
                    : 'Instant first profit on activation · Recurring payouts every 24 hours'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('plans')}
              className="self-start sm:self-auto px-4 py-2.5 rounded-xl royal-btn-glow text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              Browse Plans →
            </button>
          </div>

          {activePlans.length === 0 ? (
            <div className="grid lg:grid-cols-12 gap-5 items-center rounded-2xl bg-[#180533]/90 border border-[#FDE68A]/35 p-5 sm:p-6">
              <div className="lg:col-span-7 flex flex-col sm:flex-row items-center sm:items-start gap-4 text-center sm:text-left">
                <div className="w-20 h-20 rounded-2xl bg-[#270A54]/90 border border-[#FDE68A]/45 flex items-center justify-center shrink-0 shadow-[0_0_24px_-4px_rgba(253,230,138,0.4)]">
                  <DashPngIcon name="reactor" alt="Plan Yield" className="w-15 h-15" />
                </div>
                <div className="space-y-2">
                  <h3 className="font-display text-lg font-bold text-white">
                    No Active Investment Plan Yet
                  </h3>
                  <p className="text-xs sm:text-sm text-[#E9D5FF] leading-relaxed">
                    Activate an investment plan to receive your first instant income immediately and
                    unlock daily cash withdrawals.
                  </p>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => onNavigate('plans')}
                      className="royal-sheen-btn px-6 py-2.5 rounded-xl royal-btn-gold text-xs font-bold cursor-pointer"
                    >
                      Explore Investment Plans
                    </button>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2.5">
                <div className="rounded-xl bg-[#24084D]/80 border border-[#FDE68A]/25 px-3.5 py-2.5 flex items-center gap-3">
                  <span className="font-mono text-xs font-bold text-[#FDE68A]">01</span>
                  <span className="text-xs text-purple-100">Pick a plan &amp; submit receipt</span>
                </div>
                <div className="rounded-xl bg-[#24084D]/80 border border-[#FDE68A]/25 px-3.5 py-2.5 flex items-center gap-3">
                  <span className="font-mono text-xs font-bold text-[#FDE68A]">02</span>
                  <span className="text-xs text-purple-100">
                    Instant first income on approval
                  </span>
                </div>
                <div className="rounded-xl bg-[#24084D]/80 border border-[#FDE68A]/25 px-3.5 py-2.5 flex items-center gap-3">
                  <span className="font-mono text-xs font-bold text-[#FDE68A]">03</span>
                  <span className="text-xs text-purple-100">
                    Automatic 24h profits &amp; payouts
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {activePlans.map((up) => {
                const progressPct = computeCycleProgressPercent(up.nextPayoutAt, nowMs);
                const earnedSoFar = up.dailyProfit * up.totalCyclesPaid;
                return (
                  <div
                    key={up.id}
                    className="rounded-2xl border border-[#FDE68A]/45 bg-gradient-to-br from-[#2B0B5C]/95 via-[#1C063E]/98 to-[#15042F] p-5 flex flex-col justify-between gap-4 shadow-[0_14px_32px_-12px_rgba(10,2,26,0.9),0_0_20px_-6px_rgba(253,230,138,0.28)]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 rounded-xl bg-[#160430] border border-[#FDE68A]/40 flex items-center justify-center shrink-0">
                          <DashPngIcon name="reactor" alt={up.planName} className="w-9 h-9" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-display font-bold text-base sm:text-lg text-[#FDE68A] truncate">
                            {up.planName}
                          </h3>
                          <p className="text-xs text-[#E9D5FF] mt-0.5 tabular-nums">
                            Invested Rs. {up.investedAmount.toLocaleString()} · Daily Rs.{' '}
                            {up.dailyProfit.toLocaleString()}
                          </p>
                        </div>
                      </div>

                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/55 text-[11px] font-bold text-emerald-200 whitespace-nowrap shrink-0">
                        <RoyalSvg kind="check" className="w-3 h-3" />
                        <span>{up.neverExpire ? 'Lifetime' : 'Active'}</span>
                      </span>
                    </div>

                    {/* Glowing 24h Cycle Progress Bar */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-[#E9D5FF]">
                        <span>24h Payout Cycle</span>
                        <span className="font-mono font-bold text-[#FDE68A] tabular-nums">
                          {progressPct}%
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-[#15042F] overflow-hidden border border-[#FDE68A]/25 p-[1px]">
                        <div
                          style={{ width: `${Math.max(5, progressPct)}%` }}
                          className="h-full rounded-full bg-gradient-to-r from-[#9333EA] via-[#F59E0B] to-[#FEF3C7] shadow-[0_0_12px_rgba(253,230,138,0.65)] transition-all duration-500"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#FDE68A]/20">
                      <div className="rounded-xl bg-[#15042F]/90 border border-[#FDE68A]/25 px-3 py-2">
                        <span className="block text-[11px] text-[#E9D5FF]">
                          Next Income Timer
                        </span>
                        <span className="font-mono text-lg font-bold text-white tabular-nums">
                          {formatCountdown(up.nextPayoutAt, nowMs)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="block text-xs text-[#E9D5FF] tabular-nums">
                          Cycles Paid: {up.totalCyclesPaid}x
                        </span>
                        <span className="font-mono text-base font-bold text-emerald-300 tabular-nums">
                          +Rs. {earnedSoFar.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </motion.section>

      {/* 4. Balanced Lower Row: Team Guild Booster & Free WhatsApp Reward */}
      <div className="grid lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Team Guild Invite Booster */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-5 royal-glow-panel rounded-3xl border border-[#FDE68A]/40 p-5 sm:p-6 flex flex-col justify-between gap-4"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#190535]/90 border border-[#FDE68A]/40 flex items-center justify-center shrink-0">
              <NavPngIcon name="team" alt="Team Guild" active className="w-10 h-10" />
            </div>
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-[#FDE68A]">
                3-Level Team Rewards
              </h2>
              <p className="text-xs text-[#E9D5FF] tabular-nums">
                {totalTeamMembers} Members · L1 {db.settings.level1Percent}% · L2{' '}
                {db.settings.level2Percent}% · L3 {db.settings.level3Percent}%
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-[#160430]/85 border border-[#FDE68A]/25 px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="block text-[11px] text-[#E9D5FF]">Your Invite Code</span>
              <span className="font-mono text-sm font-bold text-[#FDE68A] tracking-wider">
                {currentUser.referralCode}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyInvite}
                className="px-3.5 py-2 rounded-xl royal-btn-gold text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                {copiedInvite ? 'Copied' : 'Copy Link'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('team')}
                className="px-3.5 py-2 rounded-xl royal-btn-glow text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Open Team
              </button>
            </div>
          </div>
        </motion.section>

        {/* Right: Free Reward Urdu Banner */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-7 royal-glow-panel rounded-3xl border border-emerald-400/45 p-5 sm:p-6 flex flex-col justify-between gap-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 h-full">
            <div className="space-y-2 flex-1">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-[0_0_16px_rgba(16,185,129,0.55)]">
                  <RoyalSvg kind="whatsapp" className="w-4 h-4" />
                </span>
                <span className="text-xs font-bold text-[#FDE68A]">
                  Free Reward · Rs. {db.settings.whatsappRewardAmount} (One Claim Per User)
                </span>
              </div>

              <p className="font-urdu text-base sm:text-lg text-white text-right" dir="rtl">
                اگر آپ کو فری میں{' '}
                <span className="font-bold text-[#FDE68A]">
                  {db.settings.whatsappRewardAmount} روپے
                </span>{' '}
                چاہیے تو واٹس ایپ چینل کو فالو کریں اور اسکرین شاٹ اپلوڈ کریں
              </p>
            </div>

            <div className="flex flex-col gap-2.5 sm:w-56 shrink-0">
              <button
                type="button"
                onClick={handleFollowChannel}
                className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors border border-emerald-300/40 shadow-[0_6px_20px_-6px_rgba(16,185,129,0.65)]"
              >
                <RoyalSvg kind="whatsapp" className="w-4 h-4" />
                <span>Follow Channel</span>
              </button>

              {currentUser.whatsappRewardStatus === 'approved' ? (
                <div className="h-11 px-4 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-xs font-semibold flex items-center justify-center gap-2">
                  <RoyalSvg kind="check" className="w-4 h-4" />
                  <span>Approved · Rs. {db.settings.whatsappRewardAmount}</span>
                </div>
              ) : currentUser.whatsappRewardStatus === 'pending' ? (
                <div className="h-11 px-4 rounded-xl bg-amber-500/20 border border-amber-400/50 text-[#FDE68A] text-xs font-semibold flex items-center justify-center">
                  Pending Admin Review
                </div>
              ) : (
                <label className="h-11 px-4 rounded-xl royal-btn-glow text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer">
                  <RoyalSvg kind="upload" className="w-4 h-4" />
                  <span>
                    {uploadingTask
                      ? 'Uploading...'
                      : currentUser.whatsappRewardStatus === 'rejected'
                      ? 'Re-upload Screenshot'
                      : 'Upload Screenshot'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingTask}
                    onChange={handleUploadWhatsappScreenshot}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>

          {taskMsg && <p className="text-xs font-medium text-emerald-300">{taskMsg}</p>}
          {taskErr && <p className="text-xs font-medium text-red-300">{taskErr}</p>}
        </motion.section>
      </div>
    </div>
  );
};
