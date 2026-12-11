import { motion } from 'motion/react';
import React, { useEffect, useState } from 'react';
import { AI_BACKGROUNDS } from '../lib/assets';
import { getCachedAssetSrc } from '../lib/assetCache';
import { sanitizeUrl, uploadImageToImgBB } from '../lib/imgbb';
import { generateId } from '../lib/store';
import type { AppDatabase, AppTab, ScreenPreferences, User } from '../types';
import { AiIconImage, MalikaLogoImage, RoyalSvg, SectionThumbnailBanner } from './RoyalIcons';

interface DashboardHomeProps {
  db: AppDatabase;
  currentUser: User;
  screenPrefs: ScreenPreferences;
  onUpdateDb: (next: AppDatabase) => void;
  onNavigate: (tab: AppTab) => void;
  onOpenPromoFromHome: () => void;
}

function formatCountdown(targetIso: string, nowMs: number): string {
  const diff = Math.max(0, new Date(targetIso).getTime() - nowMs);
  const hours = Math.floor(diff / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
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

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const activePlans = db.userPlans.filter(
    (up) => up.userId === currentUser.id && up.status === 'active'
  );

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
      setTaskErr('You have already claimed this one-time reward.');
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

      setTaskMsg('Screenshot uploaded and submitted for Admin review.');
    } catch (err) {
      setTaskErr(err instanceof Error ? err.message : 'Could not upload screenshot.');
    } finally {
      setUploadingTask(false);
      e.target.value = '';
    }
  };

  const quickOptions: {
    id: string;
    label: string;
    sublabel: string;
    icon: 'recharge' | 'withdraw' | 'proofs' | 'team' | 'support';
    svg?: 'ticket';
    action: () => void;
  }[] = [
    {
      id: 'recharge',
      label: 'Recharge',
      sublabel: 'Open Plans',
      icon: 'recharge',
      action: () => onNavigate('plans'),
    },
    {
      id: 'withdraw',
      label: 'Withdraw',
      sublabel: 'Cash Out',
      icon: 'withdraw',
      action: () => onNavigate('withdraw'),
    },
    {
      id: 'proofs',
      label: 'Proofs',
      sublabel: 'Earn Rs. 1–10',
      icon: 'proofs',
      action: () => onNavigate('proofs'),
    },
    {
      id: 'team',
      label: 'My Team',
      sublabel: '3-Tier Rewards',
      icon: 'team',
      action: () => onNavigate('team'),
    },
    {
      id: 'promo',
      label: 'Promo Code',
      sublabel: 'Claim Bonus',
      icon: 'recharge',
      svg: 'ticket',
      action: onOpenPromoFromHome,
    },
    {
      id: 'support',
      label: 'Support',
      sublabel: 'Help & Live Chat',
      icon: 'support',
      action: () => onNavigate('support'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Section Thumbnail Header */}
      <SectionThumbnailBanner
        thumb="dashboard"
        icon="home"
        title={`Welcome, ${currentUser.name}`}
        subtitle={`Member Code ${currentUser.referralCode} · Royal Wealth Command`}
      />

      {/* Gaming-Luxury Royal Velvet Portfolio Card */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
      >
        <div className="neon-border-inner royal-velvet-card p-6 sm:p-8 text-white relative overflow-hidden">
          <img
            src={getCachedAssetSrc(AI_BACKGROUNDS.royalVelvet)}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover opacity-18 mix-blend-luminosity pointer-events-none"
          />
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
            <div className="space-y-1.5">
              <div className="flex items-center gap-3.5">
                <MalikaLogoImage className="w-13 h-13 shrink-0" />
                <div>
                  <p className="text-xs text-purple-200 font-medium">Available Wallet Balance</p>
                  <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#FDE68A] tracking-tight tabular-nums">
                    Rs. {currentUser.balance.toLocaleString()}
                  </h2>
                </div>
              </div>
              <p className="text-xs text-purple-100/85 tabular-nums">
                Phone: {currentUser.phone} · Active Portfolios: {activePlans.length}
              </p>
            </div>

            {/* Primary Recharge & Withdraw Actions */}
            <div className="grid grid-cols-2 gap-3 sm:w-auto w-full">
              <button
                type="button"
                onClick={() => onNavigate('plans')}
                className="royal-btn-glow px-4 py-3 rounded-2xl flex items-center gap-3 cursor-pointer min-h-[54px]"
              >
                <AiIconImage name="recharge" alt="Recharge" className="w-10 h-10 shrink-0" />
                <div className="text-left">
                  <span className="block text-sm font-bold leading-tight text-[#FDE68A]">
                    Recharge
                  </span>
                  <span className="block text-[11px] text-purple-100">View Plans</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('withdraw')}
                className="royal-btn-gold px-4 py-3 rounded-2xl flex items-center gap-3 cursor-pointer min-h-[54px]"
              >
                <AiIconImage name="withdraw" alt="Withdraw" className="w-10 h-10 shrink-0" />
                <div className="text-left">
                  <span className="block text-sm font-bold leading-tight">Withdraw</span>
                  <span className="block text-[11px] font-semibold opacity-80">Cash Out</span>
                </div>
              </button>
            </div>
          </div>

          {/* 4-Column Quantitative Portfolio Strip */}
          <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-3 mt-6 pt-5 border-t border-[#FDE68A]/20">
            <div className="bg-[#1B0738]/55 backdrop-blur-sm rounded-2xl px-4 py-3 border border-[#FDE68A]/20">
              <p className="text-xs text-purple-200">Total Invested</p>
              <p className="font-mono font-bold text-base sm:text-lg text-white tabular-nums mt-0.5">
                Rs. {currentUser.totalInvested.toLocaleString()}
              </p>
            </div>
            <div className="bg-[#1B0738]/55 backdrop-blur-sm rounded-2xl px-4 py-3 border border-[#FDE68A]/20">
              <p className="text-xs text-purple-200">Total Earned</p>
              <p className="font-mono font-bold text-base sm:text-lg text-[#FDE68A] tabular-nums mt-0.5">
                Rs. {currentUser.totalEarned.toLocaleString()}
              </p>
            </div>
            <div className="bg-[#1B0738]/55 backdrop-blur-sm rounded-2xl px-4 py-3 border border-[#FDE68A]/20">
              <p className="text-xs text-purple-200">Team Commission</p>
              <p className="font-mono font-bold text-base sm:text-lg text-white tabular-nums mt-0.5">
                Rs. {currentUser.referralCommissionEarned.toLocaleString()}
              </p>
            </div>
            <div className="bg-[#1B0738]/55 backdrop-blur-sm rounded-2xl px-4 py-3 border border-[#FDE68A]/20">
              <p className="text-xs text-purple-200">Total Withdrawn</p>
              <p className="font-mono font-bold text-base sm:text-lg text-emerald-300 tabular-nums mt-0.5">
                Rs. {currentUser.totalWithdrawn.toLocaleString()}
              </p>
            </div>
          </div>
        </div>
      </motion.section>

      {/* Quick Options Command Grid */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
        className="space-y-3"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base sm:text-lg font-bold text-[#FDE68A]">
            Quick Options
          </h2>
          <span className="text-xs text-purple-200/80">Instant Navigation</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {quickOptions.map((opt) => (
            <motion.button
              key={opt.id}
              type="button"
              whileHover={{ y: -2, scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              onClick={opt.action}
              className="royal-glass-card rounded-2xl p-3.5 flex flex-col items-center text-center gap-2 hover:border-[#FDE68A]/70 transition-colors cursor-pointer min-h-[108px] justify-center"
            >
              {opt.svg ? (
                <div className="w-11 h-11 rounded-xl royal-gold-gradient text-[#240845] flex items-center justify-center shadow-md border border-[#FEF3C7]/60">
                  <RoyalSvg kind={opt.svg} className="w-6 h-6" />
                </div>
              ) : (
                <AiIconImage name={opt.icon} alt={opt.label} className="w-11 h-11" />
              )}
              <div>
                <span className="block text-xs sm:text-sm font-bold text-white whitespace-nowrap">
                  {opt.label}
                </span>
                <span className="block text-[11px] text-purple-200/80 whitespace-nowrap">
                  {opt.sublabel}
                </span>
              </div>
            </motion.button>
          ))}
        </div>
      </motion.section>

      {/* Active Plans & Live 24-Hour Income Countdown */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
        className="royal-glass-card rounded-3xl p-5 sm:p-6"
      >
        <div className="flex items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-3">
            <AiIconImage name="home" alt="Active Plans" className="w-10 h-10" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#FDE68A]">
                Active Plan Status &amp; Next Income Timer
              </h2>
              <p className="text-xs text-purple-200/85">
                Instant profit on activation · Remaining income every 24 hours
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('plans')}
            className="text-xs font-semibold text-[#FDE68A] hover:underline whitespace-nowrap cursor-pointer"
          >
            Browse Plans →
          </button>
        </div>

        {activePlans.length === 0 ? (
          <div className="rounded-2xl bg-[#1B0738]/65 border border-[#FDE68A]/25 p-6 text-center">
            <p className="text-sm font-bold text-white">No active investment plan</p>
            <p className="text-xs text-purple-200/80 mt-1 mb-4">
              Activate a plan from Recharge to earn instant first income and unlock withdrawals.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('plans')}
              className="px-6 py-2.5 rounded-xl royal-btn-glow text-xs font-bold cursor-pointer"
            >
              Open Plans
            </button>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {activePlans.map((up) => (
              <div
                key={up.id}
                className="rounded-2xl border border-[#FDE68A]/35 bg-[#1B0738]/65 p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display font-bold text-base text-[#FDE68A]">
                      {up.planName}
                    </h3>
                    <p className="text-xs text-purple-200/85 mt-0.5 tabular-nums">
                      Invested Rs. {up.investedAmount.toLocaleString()} · Daily Rs.{' '}
                      {up.dailyProfit.toLocaleString()}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-emerald-300 whitespace-nowrap">
                    {up.neverExpire ? 'No Expiry' : 'Active'}
                  </span>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#FDE68A]/15">
                  <div>
                    <span className="block text-[11px] text-purple-200/80">Next Income Countdown</span>
                    <span className="font-mono text-lg font-bold text-white tabular-nums">
                      {formatCountdown(up.nextPayoutAt, nowMs)}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[11px] text-purple-200/80">Cycles Paid</span>
                    <span className="font-mono text-sm font-semibold text-[#FDE68A] tabular-nums">
                      {up.totalCyclesPaid} paid
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </motion.section>

      {/* Free Reward Urdu Banner */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.34, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
        className="royal-glass-card rounded-3xl p-5 sm:p-6"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-2 flex-1">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-emerald-500/90 text-white flex items-center justify-center shrink-0">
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

          <div className="flex flex-col sm:flex-row md:flex-col gap-2.5 md:w-64 shrink-0">
            <button
              type="button"
              onClick={handleFollowChannel}
              className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors border border-emerald-300/30"
            >
              <RoyalSvg kind="whatsapp" className="w-4 h-4" />
              <span>Follow Channel</span>
            </button>

            {currentUser.whatsappRewardStatus === 'approved' ? (
              <div className="h-11 px-4 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-xs font-semibold flex items-center justify-center gap-2">
                <RoyalSvg kind="check" className="w-4 h-4" />
                <span>Approved · Rs. {db.settings.whatsappRewardAmount} Claimed</span>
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
                    ? 'Rejected · Re-upload Screenshot'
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

        {taskMsg && <p className="mt-3 text-xs font-medium text-emerald-300">{taskMsg}</p>}
        {taskErr && <p className="mt-3 text-xs font-medium text-red-300">{taskErr}</p>}
      </motion.section>
    </div>
  );
};
