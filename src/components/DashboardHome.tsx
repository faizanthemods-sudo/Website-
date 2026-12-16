import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AI_BACKGROUNDS, SPIN_ASSETS } from '../lib/assets';
import { getCachedAssetSrc } from '../lib/assetCache';
import { fetchSpinStatusApi, submitWhatsappTaskApi } from '../lib/api';
import { sanitizeUrl, uploadImageToImgBB } from '../lib/imgbb';
import { generateId, getTeamDownline, getUnreadCountForUser } from '../lib/store';
import type { AppDatabase, AppTab, ScreenPreferences, User, UserPlan } from '../types';
import {
  DashPngIcon,
  MalikaLogoImage,
  NavPngIcon,
  PakistanBadge,
  RoyalSvg,
} from './RoyalIcons';
import { ShareEarnPosterModal } from './ShareEarnPosterModal';
import { showToast } from './ToastPortal';

interface DashboardHomeProps {
  db: AppDatabase;
  currentUser: User;
  isBalanceSyncing?: boolean;
  screenPrefs: ScreenPreferences;
  onUpdateDb: (next: AppDatabase, options?: { skipRemote?: boolean }) => void;
  onNavigate: (tab: AppTab) => void;
  onOpenPromoFromHome: () => void;
  onOpenPlanList: () => void;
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

/* Isolated 1s timer component so only the clock ticks without re-rendering the whole dashboard */
const ActivePlanCompactCard: React.FC<{ up: UserPlan; isOfferTheme?: boolean }> = ({
  up,
  isOfferTheme = false,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const progressPct = computeCycleProgressPercent(up.nextPayoutAt, nowMs);
  const earnedSoFar = up.dailyProfit * up.totalCyclesPaid;

  return (
    <div
      className={`rounded-2xl border p-3.5 space-y-2.5 shadow-lg ${
        isOfferTheme
          ? 'border-[#FDE047]/45 bg-gradient-to-br from-[#0A4032] via-[#062921] to-[#23081C]'
          : 'border-[#FDE68A]/45 bg-gradient-to-br from-[#2A0A58] via-[#1C063D] to-[#14042D]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              isOfferTheme
                ? 'bg-[#041D17] border-[#FDE047]/45'
                : 'bg-[#14042D] border-[#FDE68A]/40'
            }`}
          >
            <DashPngIcon name="reactor" alt={up.planName} className="w-7 h-7" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display font-bold text-sm text-[#FDE68A] truncate">
              {up.planName}
            </h3>
            <p className="text-[11px] text-[#E9D5FF] tabular-nums truncate">
              Rs. {up.investedAmount.toLocaleString()} · Daily Rs. {up.dailyProfit.toLocaleString()}
            </p>
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-bold text-emerald-200 shrink-0">
          {up.neverExpire ? 'Lifetime' : 'Active'}
        </span>
      </div>

      <div
        className={`h-1.5 w-full rounded-full overflow-hidden border ${
          isOfferTheme
            ? 'bg-[#031A14] border-[#FDE047]/25'
            : 'bg-[#13032B] border-[#FDE68A]/20'
        }`}
      >
        <div
          style={{ width: `${Math.max(5, progressPct)}%` }}
          className={`h-full rounded-full ${
            isOfferTheme
              ? 'bg-gradient-to-r from-emerald-500 via-[#FDE047] to-rose-400'
              : 'bg-gradient-to-r from-[#9333EA] via-[#F59E0B] to-[#FEF3C7]'
          }`}
        />
      </div>

      <div className="flex items-center justify-between gap-2 pt-1 text-xs">
        <div
          className={`flex items-center gap-2 border rounded-lg px-2.5 py-1 ${
            isOfferTheme
              ? 'bg-[#041D17]/95 border-[#FDE047]/30'
              : 'bg-[#14042D]/90 border-[#FDE68A]/25'
          }`}
        >
          <span className="text-[10px] text-purple-200/80">Next Income:</span>
          <span className="font-mono font-bold text-sm text-white tabular-nums">
            {formatCountdown(up.nextPayoutAt, nowMs)}
          </span>
        </div>
        <div className="text-right tabular-nums">
          <span className="text-[10px] text-purple-200/75 mr-1.5">{up.totalCyclesPaid}x paid</span>
          <span className="font-mono font-bold text-xs text-emerald-300">
            +Rs. {earnedSoFar.toLocaleString()}
          </span>
        </div>
      </div>
    </div>
  );
};

interface DashboardNoticeModalProps {
  isOpen: boolean;
  db: AppDatabase;
  onClose: () => void;
  onGoToPlans: () => void;
}

const DashboardNoticeModal: React.FC<DashboardNoticeModalProps> = ({
  isOpen,
  db,
  onClose,
  onGoToPlans,
}) => {
  if (!isOpen || typeof document === 'undefined') return null;

  const isOffer = Boolean(db.settings.discountEnabled);
  const discountPct = db.settings.discountPercent || 10;
  const activePlans = db.plans.filter((p) => p.isActive);
  const minPlanPrice = activePlans.length
    ? Math.min(...activePlans.map((p) => p.price))
    : db.settings.minDeposit;
  const discountedStartPrice = Math.max(
    1,
    Math.round(minPlanPrice * (1 - discountPct / 100))
  );
  const activeMethodNames = db.paymentMethods
    .filter((m) => m.isAvailable)
    .map((m) => m.name.trim())
    .filter(Boolean);
  const gatewayText =
    activeMethodNames.length > 0
      ? activeMethodNames.slice(0, 3).join(' · ')
      : 'JazzCash · EasyPaisa';
  const channelUrl = sanitizeUrl(db.settings.whatsappChannelUrl);

  const handleOpenChannel = () => {
    if (channelUrl) {
      window.open(channelUrl, '_blank', 'noopener,noreferrer');
    } else {
      showToast({
        type: 'info',
        title: 'WhatsApp Channel',
        message: 'Official WhatsApp channel link will be updated soon.',
      });
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[8200] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isOffer ? 'Special Plan Discount Offer' : 'Platform Official Notice'}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[420px] max-h-[90vh] overflow-y-auto rounded-3xl shadow-2xl border-2 page-enter ${
          isOffer
            ? 'border-[#FDE047] bg-gradient-to-b from-[#0A3B2E] via-[#0B2620] to-[#23071B]'
            : 'border-[#FDE68A]/75 bg-gradient-to-b from-[#2A0852] via-[#1B0539] to-[#110225]'
        }`}
      >
        {/* Crisp Header */}
        <div
          className={`px-4 py-3.5 flex items-center justify-between gap-3 border-b ${
            isOffer
              ? 'bg-gradient-to-r from-rose-700/95 via-amber-500/95 to-emerald-700/95 border-[#FEF08A]/50 text-[#12041C]'
              : 'bg-gradient-to-r from-[#4C1D95]/95 via-[#6D28D9]/85 to-[#B45309]/85 border-[#FDE68A]/35 text-white'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-black/25 border border-white/30 flex items-center justify-center shrink-0 text-xl">
              {isOffer ? '🎉' : '📢'}
            </span>
            <div className="min-w-0">
              <p
                className={`text-[10px] font-black uppercase tracking-wider leading-tight truncate ${
                  isOffer ? 'text-[#12041C]/85' : 'text-[#FDE68A]'
                }`}
              >
                {isOffer ? `Festival Offer · ${discountPct}% OFF` : 'Official Platform Notice'}
              </p>
              <h3 className="font-display text-base sm:text-lg font-extrabold leading-snug truncate">
                {isOffer ? `Save ${discountPct}% on All Plans` : db.settings.platformName}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close notification"
            className="w-9 h-9 rounded-full bg-black/25 hover:bg-black/40 border border-white/25 text-white flex items-center justify-center font-bold text-sm cursor-pointer shrink-0 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Body Content */}
        <div className="p-4 space-y-3 text-white">
          {isOffer ? (
            <div className="rounded-2xl bg-black/35 border border-[#FDE047]/65 p-3.5 text-center space-y-1.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#FDE047]">
                Celebration Offer Active Now
              </p>
              <p className="text-sm sm:text-base font-extrabold text-white leading-snug">
                Flat <span className="text-[#FDE047] whitespace-nowrap">{discountPct}% OFF</span> on all{' '}
                <span className="whitespace-nowrap">{activePlans.length} Plans</span>
              </p>
              <div className="flex items-center justify-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-emerald-200 tabular-nums">
                <span>Starter Plan:</span>
                <span className="line-through text-rose-300/85 whitespace-nowrap">
                  Rs. {minPlanPrice.toLocaleString()}
                </span>
                <span className="font-mono font-extrabold text-[#FDE047] text-sm whitespace-nowrap">
                  Rs. {discountedStartPrice.toLocaleString()}
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-black/25 border border-[#FDE68A]/20 px-3.5 py-3">
              <p className="text-xs sm:text-[13px] text-purple-100/95 leading-relaxed">
                Activate any verified plan to receive your{' '}
                <strong className="text-emerald-300">instant first profit</strong> right away and
                automated daily payouts every 24 hours.
              </p>
            </div>
          )}

          {/* Clean 2x2 Summary Grid */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-black/30 border border-[#FDE68A]/25 px-3 py-2 min-w-0">
              <p className="text-[10.5px] text-purple-200/80 whitespace-nowrap truncate">
                Welcome Bonus
              </p>
              <p className="font-mono font-bold text-sm text-[#FDE68A] tabular-nums whitespace-nowrap">
                Rs. {db.settings.registrationBonus.toLocaleString()}
              </p>
            </div>

            <div className="rounded-xl bg-black/30 border border-emerald-400/30 px-3 py-2 min-w-0">
              <p className="text-[10.5px] text-purple-200/80 whitespace-nowrap truncate">
                WhatsApp Bonus
              </p>
              <p className="font-mono font-bold text-sm text-emerald-300 tabular-nums whitespace-nowrap">
                Rs. {db.settings.whatsappRewardAmount.toLocaleString()}
              </p>
            </div>

            <div className="rounded-xl bg-black/30 border border-[#FDE68A]/25 px-3 py-2 min-w-0">
              <p className="text-[10.5px] text-purple-200/80 whitespace-nowrap truncate">
                Min Deposit
              </p>
              <p className="font-mono font-bold text-sm text-white tabular-nums whitespace-nowrap">
                Rs. {db.settings.minDeposit.toLocaleString()}
              </p>
            </div>

            <div className="rounded-xl bg-black/30 border border-[#FDE68A]/25 px-3 py-2 min-w-0">
              <p className="text-[10.5px] text-purple-200/80 whitespace-nowrap truncate">
                Min Withdraw
              </p>
              <p className="font-mono font-bold text-sm text-white tabular-nums whitespace-nowrap">
                Rs. {db.settings.minWithdrawal.toLocaleString()}
              </p>
            </div>
          </div>

          {/* Hairline Key-Value Summary Rows (Zero Awkward Wrapping) */}
          <div className="rounded-xl bg-black/25 border border-[#FDE68A]/20 divide-y divide-white/10 text-xs">
            <div className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="text-purple-200/85 whitespace-nowrap shrink-0">Team Bonus</span>
              <span className="font-mono font-bold text-[#FDE68A] tabular-nums whitespace-nowrap">
                L1 {db.settings.level1Percent}% · L2 {db.settings.level2Percent}% · L3{' '}
                {db.settings.level3Percent}%
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="text-purple-200/85 whitespace-nowrap shrink-0">Gateways</span>
              <span className="font-semibold text-emerald-300 truncate text-right">
                {gatewayText}
              </span>
            </div>
          </div>

          {/* Official WhatsApp Channel Button */}
          <button
            type="button"
            onClick={handleOpenChannel}
            className="w-full min-h-[44px] py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-green-600 hover:from-emerald-500 hover:to-green-500 border border-emerald-300/60 text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-all active:scale-[0.99] whitespace-nowrap"
          >
            <RoyalSvg kind="whatsapp" className="w-4 h-4 shrink-0" />
            <span>Join Official WhatsApp Channel</span>
          </button>

          {/* Primary Actions */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-xs font-bold text-white cursor-pointer transition-colors whitespace-nowrap"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onGoToPlans();
              }}
              className="min-h-[44px] py-2.5 px-3 rounded-xl royal-btn-gold text-xs font-extrabold cursor-pointer shadow-lg whitespace-nowrap"
            >
              {isOffer ? `Claim ${discountPct}% OFF` : 'Explore Plans'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export const DashboardHome: React.FC<DashboardHomeProps> = ({
  db,
  currentUser,
  isBalanceSyncing = false,
  screenPrefs,
  onUpdateDb,
  onNavigate,
  onOpenPromoFromHome,
  onOpenPlanList,
}) => {
  const [uploadingTask, setUploadingTask] = useState(false);
  const [taskMsg, setTaskMsg] = useState('');
  const [taskErr, setTaskErr] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [showNoticeModal, setShowNoticeModal] = useState(false);
  const [showSharePosterModal, setShowSharePosterModal] = useState(false);
  const [remainingSpins, setRemainingSpins] = useState<number | null>(null);

  const prevDiscountEnabledRef = useRef<boolean>(Boolean(db.settings.discountEnabled));

  useEffect(() => {
    let active = true;
    void fetchSpinStatusApi().then((res) => {
      if (active && res.ok && res.data) {
        setRemainingSpins(res.data.remainingSpins);
      }
    });
    return () => {
      active = false;
    };
  }, [currentUser.id, db.userPlans.length, currentUser.totalInvested]);

  // Trigger Dashboard notification popup once per session 0.50 seconds (500ms) after user lands on Dashboard
  const noticeSessionKey = `malika_notice_dismissed_${currentUser.id}`;
  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage.getItem(noticeSessionKey) === '1') {
        return;
      }
    } catch {
      // Ignore storage errors
    }
    const timer = window.setTimeout(() => {
      setShowNoticeModal(true);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [noticeSessionKey]);

  const handleCloseNoticeModal = () => {
    setShowNoticeModal(false);
    try {
      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem(noticeSessionKey, '1');
      }
    } catch {
      // Ignore storage errors
    }
  };

  // Also show offer popup right away if Admin activates Plan Discount while user is on Dashboard
  useEffect(() => {
    const isNowOn = Boolean(db.settings.discountEnabled);
    if (isNowOn && !prevDiscountEnabledRef.current) {
      try {
        if (typeof window !== 'undefined') {
          window.sessionStorage.removeItem(noticeSessionKey);
        }
      } catch {
        // Ignore storage errors
      }
      const timer = window.setTimeout(() => {
        setShowNoticeModal(true);
      }, 350);
      prevDiscountEnabledRef.current = isNowOn;
      return () => window.clearTimeout(timer);
    }
    prevDiscountEnabledRef.current = isNowOn;
  }, [db.settings.discountEnabled, noticeSessionKey]);

  const isOfferTheme = Boolean(db.settings.discountEnabled);
  const discountPct = db.settings.discountPercent || 10;
  const activePlans = db.userPlans.filter(
    (up) => up.userId === currentUser.id && up.status === 'active'
  );
  const totalDailyOutput = activePlans.reduce((sum, up) => sum + up.dailyProfit, 0);
  const catalogActivePlans = db.plans.filter((p) => p.isActive);
  const maxCatalogSavings = catalogActivePlans.length
    ? Math.max(
        ...catalogActivePlans.map((p) =>
          Math.max(0, p.price - Math.max(1, Math.round(p.price * (1 - discountPct / 100))))
        )
      )
    : 0;
  const downline = getTeamDownline(db, currentUser);
  const totalTeamMembers =
    downline.level1.length + downline.level2.length + downline.level3.length;
  const unreadChatCount = getUnreadCountForUser(db, currentUser.id);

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

    const hasAlreadyClaimed =
      currentUser.whatsappRewardStatus === 'approved' ||
      db.whatsappTasks.some((t) => t.userId === currentUser.id && t.status === 'approved') ||
      db.transactions.some((tx) => tx.userId === currentUser.id && tx.type === 'whatsapp_reward');

    if (hasAlreadyClaimed) {
      const msg = 'You have already received this one-time WhatsApp channel reward.';
      setTaskErr(msg);
      showToast({ type: 'error', title: 'Reward Already Claimed', message: msg });
      return;
    }

    const hasPendingSubmission =
      currentUser.whatsappRewardStatus === 'pending' ||
      db.whatsappTasks.some((t) => t.userId === currentUser.id && t.status === 'pending');

    if (hasPendingSubmission) {
      const msg = 'Your WhatsApp screenshot is already pending Admin review. Please wait.';
      setTaskErr(msg);
      showToast({ type: 'info', title: 'Already Submitted', message: msg });
      return;
    }

    setUploadingTask(true);
    try {
      const { url } = await uploadImageToImgBB(file, 'whatsapp_task');
      const apiRes = await submitWhatsappTaskApi({ screenshotUrl: url });
      if (!apiRes.ok) {
        throw new Error(apiRes.error || 'Failed to submit screenshot to server.');
      }

      const submission = apiRes.task || {
        id: generateId(),
        userId: currentUser.id,
        userName: currentUser.name,
        userPhone: currentUser.phone,
        screenshotUrl: url,
        rewardAmount: db.settings.whatsappRewardAmount,
        status: 'pending' as const,
        createdAt: new Date().toISOString(),
      };

      const nextUsers = db.users.map((u) =>
        u.id === currentUser.id
          ? {
              ...u,
              whatsappRewardStatus: 'pending' as const,
              whatsappScreenshotUrl: url,
            }
          : u
      );

      onUpdateDb(
        {
          ...db,
          users: nextUsers,
          whatsappTasks: [submission, ...db.whatsappTasks.filter((t) => t.id !== submission.id)],
        },
        { skipRemote: true }
      );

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

  const scrollToFreeReward = () => {
    const el = document.getElementById('free-reward-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const quickOptions: {
    id: string;
    label: string;
    sublabel: string;
    iconKind: 'dash' | 'nav' | 'svg';
    iconName: string;
    action: () => void;
  }[] = [
    {
      id: 'recharge',
      label: 'Recharge',
      sublabel: 'Buy Plan',
      iconKind: 'dash',
      iconName: 'recharge',
      action: () => onNavigate('plans'),
    },
    {
      id: 'withdraw',
      label: 'Withdraw',
      sublabel: 'Cash Out',
      iconKind: 'dash',
      iconName: 'withdraw',
      action: () => onNavigate('withdraw'),
    },
    {
      id: 'plan-list',
      label: 'View Plan List',
      sublabel: 'Rate Poster',
      iconKind: 'nav',
      iconName: 'plans',
      action: onOpenPlanList,
    },
    {
      id: 'proofs',
      label: 'Proofs',
      sublabel: 'Receipts',
      iconKind: 'nav',
      iconName: 'proofs',
      action: () => onNavigate('proofs'),
    },
    {
      id: 'team',
      label: 'My Team',
      sublabel: `${totalTeamMembers} Members`,
      iconKind: 'nav',
      iconName: 'team',
      action: () => onNavigate('team'),
    },
    {
      id: 'promo',
      label: 'Promo Code',
      sublabel: 'Gift Bonus',
      iconKind: 'dash',
      iconName: 'promo',
      action: onOpenPromoFromHome,
    },
    {
      id: 'support',
      label: 'Support',
      sublabel: unreadChatCount > 0 ? `${unreadChatCount} New Msg` : 'Live Chat',
      iconKind: 'dash',
      iconName: 'support',
      action: () => onNavigate('support'),
    },
    {
      id: 'more',
      label: 'History & More',
      sublabel: 'All Records',
      iconKind: 'nav',
      iconName: 'more',
      action: () => onNavigate('more'),
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-5 pb-10">
      <DashboardNoticeModal
        isOpen={showNoticeModal}
        db={db}
        onClose={handleCloseNoticeModal}
        onGoToPlans={() => onNavigate('plans')}
      />
      <ShareEarnPosterModal
        isOpen={showSharePosterModal}
        db={db}
        currentUser={currentUser}
        onClose={() => setShowSharePosterModal(false)}
      />

      {/* Festive Discount Hero Highlight Banner when Plan Discount Offer is ON */}
      {isOfferTheme && (
        <button
          type="button"
          onClick={() => onNavigate('plans')}
          className="w-full rounded-2xl p-3.5 sm:p-4 bg-gradient-to-r from-[#9F1239] via-[#E11D48] to-[#D97706] border border-[#FDE047]/85 shadow-[0_10px_26px_-8px_rgba(225,29,72,0.65)] flex items-center justify-between gap-3 text-left cursor-pointer hover:brightness-105 transition"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-black/25 border border-[#FDE047]/45 flex items-center justify-center text-xl shrink-0">
              🎊
            </span>
            <div className="min-w-0">
              <p className="text-[10.5px] font-black uppercase tracking-wider text-[#FEF08A] truncate">
                Festival Offer Active · Limited Time
              </p>
              <p className="font-display text-sm sm:text-base font-extrabold text-white truncate">
                Save {discountPct}% OFF · Up to Rs. {maxCatalogSavings.toLocaleString()} Off Plans
              </p>
            </div>
          </div>
          <span className="px-3 py-2 rounded-xl bg-[#FDE047] text-[#1A0415] text-xs font-extrabold whitespace-nowrap shrink-0 shadow-md">
            Claim →
          </span>
        </button>
      )}

      {/* 1. Compact Royal Wealth Hero Card (No Welcome Card Above) */}
      <section
        className={`neon-border-wrap shadow-xl ${
          isOfferTheme ? 'shadow-[#041914]/90' : 'shadow-[#0D0221]/80'
        } ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
      >
        <div
          className={`neon-border-inner p-4 sm:p-6 text-white relative overflow-hidden ${
            isOfferTheme
              ? 'bg-gradient-to-br from-[#0A4234] via-[#072E25] to-[#2B081D]'
              : 'bg-gradient-to-br from-[#3D0D74] via-[#4A1285] to-[#1F0640]'
          }`}
        >
          <img
            src={getCachedAssetSrc(AI_BACKGROUNDS.royalVelvet)}
            alt=""
            decoding="async"
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover opacity-15 pointer-events-none"
          />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            {/* Wallet & User Identity with Subtle Pakistani Touch */}
            <div className="space-y-2 min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <PakistanBadge />
                <span className="text-xs font-bold text-[#FDE68A] truncate">
                  {currentUser.name}
                </span>
                <span className="text-[11px] font-mono text-purple-200/80">
                  · ID {currentUser.referralCode}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <span className="relative flex items-center justify-center p-[2px] rounded-full bg-gradient-to-br from-[#FDE68A] via-[#A855F7] to-[#D97706] shrink-0">
                  <MalikaLogoImage className="w-11 h-11 sm:w-12 sm:h-12 border-0 shadow-none" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-[#E9D5FF]">
                    Available Wallet Balance
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight tabular-nums royal-brand-shine truncate">
                    {isBalanceSyncing ? 'Syncing...' : `Rs. ${currentUser.balance.toLocaleString()}`}
                  </h2>
                </div>
              </div>

              <p className="text-[11px] text-[#E9D5FF]/90 tabular-nums truncate">
                {currentUser.phone ? `${currentUser.phone} · ` : ''}Active Plans: {activePlans.length} · Daily Yield: Rs.{' '}
                {totalDailyOutput.toLocaleString()}
              </p>
            </div>

            {/* Mobile-Safe Recharge & Withdraw Buttons (Never Overlap or Break) */}
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3 w-full lg:w-auto lg:min-w-[330px]">
              <button
                type="button"
                onClick={() => onNavigate('plans')}
                className={`royal-sheen-btn px-2.5 sm:px-4 py-2.5 rounded-2xl border shadow-lg flex items-center gap-2 cursor-pointer min-w-0 min-h-[54px] ${
                  isOfferTheme
                    ? 'bg-gradient-to-br from-[#9F1239] via-[#E11D48] to-[#B45309] border-[#FEF08A]/85'
                    : 'bg-gradient-to-br from-[#5B21B6] via-[#7E22CE] to-[#4C1D95] border-[#FDE68A]/75'
                }`}
              >
                <DashPngIcon
                  name="recharge"
                  alt="Recharge"
                  className="w-8 h-8 sm:w-10 sm:h-10 shrink-0"
                />
                <div className="text-left min-w-0 flex-1">
                  <span className="block text-xs sm:text-sm font-bold leading-tight text-white truncate">
                    {isOfferTheme ? `Plans -${discountPct}%` : 'Recharge'}
                  </span>
                  <span className="block text-[10px] font-semibold text-[#FDE68A] truncate">
                    {isOfferTheme ? 'Offer Active' : 'Buy Plans'}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('withdraw')}
                className="royal-sheen-btn px-2.5 sm:px-4 py-2.5 rounded-2xl bg-gradient-to-br from-[#D97706] via-[#FACC15] to-[#EAB308] border border-[#FEF3C7] shadow-lg flex items-center gap-2 cursor-pointer min-w-0 min-h-[54px]"
              >
                <DashPngIcon
                  name="withdraw"
                  alt="Withdraw"
                  glow={false}
                  className="w-8 h-8 sm:w-10 sm:h-10 shrink-0"
                />
                <div className="text-left min-w-0 flex-1">
                  <span className="block text-xs sm:text-sm font-bold leading-tight text-[#1E073B] truncate">
                    Withdraw
                  </span>
                  <span className="block text-[10px] font-bold text-[#3B0E6E] truncate">
                    Cash Out
                  </span>
                </div>
              </button>
            </div>
          </div>

          {/* Compact 4-Stat Grid */}
          <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5 mt-4 pt-3.5 border-t border-[#FDE68A]/20">
            <div
              className={`rounded-xl border px-2.5 sm:px-3 py-2 min-w-0 ${
                isOfferTheme
                  ? 'bg-[#042019]/90 border-[#FDE047]/30'
                  : 'bg-[#170533]/90 border-[#FDE68A]/25'
              }`}
            >
              <p className="text-[10.5px] sm:text-[11px] text-[#E9D5FF] truncate">Total Invested</p>
              <p className="font-mono font-bold text-[13px] sm:text-base text-white tabular-nums truncate">
                {isBalanceSyncing ? '---' : `Rs. ${currentUser.totalInvested.toLocaleString()}`}
              </p>
            </div>
            <div
              className={`rounded-xl border px-2.5 sm:px-3 py-2 min-w-0 ${
                isOfferTheme
                  ? 'bg-[#042019]/90 border-[#FDE047]/45'
                  : 'bg-[#170533]/90 border-[#FDE68A]/35'
              }`}
            >
              <p className="text-[10.5px] sm:text-[11px] text-[#E9D5FF] truncate">Total Earned</p>
              <p className="font-mono font-bold text-[13px] sm:text-base text-[#FDE68A] tabular-nums truncate">
                {isBalanceSyncing ? '---' : `Rs. ${currentUser.totalEarned.toLocaleString()}`}
              </p>
            </div>
            <div
              className={`rounded-xl border px-2.5 sm:px-3 py-2 min-w-0 ${
                isOfferTheme
                  ? 'bg-[#042019]/90 border-[#FDE047]/30'
                  : 'bg-[#170533]/90 border-[#FDE68A]/25'
              }`}
            >
              <p className="text-[10.5px] sm:text-[11px] text-[#E9D5FF] truncate">Team Commission</p>
              <p className="font-mono font-bold text-[13px] sm:text-base text-white tabular-nums truncate">
                {isBalanceSyncing ? '---' : `Rs. ${currentUser.referralCommissionEarned.toLocaleString()}`}
              </p>
            </div>
            <div
              className={`rounded-xl border px-2.5 sm:px-3 py-2 min-w-0 ${
                isOfferTheme
                  ? 'bg-[#042019]/90 border-emerald-400/40'
                  : 'bg-[#170533]/90 border-emerald-400/30'
              }`}
            >
              <p className="text-[10.5px] sm:text-[11px] text-[#E9D5FF] truncate">Total Withdrawn</p>
              <p className="font-mono font-bold text-[13px] sm:text-base text-emerald-300 tabular-nums truncate">
                {isBalanceSyncing ? '---' : `Rs. ${currentUser.totalWithdrawn.toLocaleString()}`}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Free Reward Section — Moved Higher for Immediate Visibility */}
      <section
        id="free-reward-section"
        className="royal-glow-panel rounded-2xl border border-emerald-400/50 bg-gradient-to-r from-[#022c22]/75 via-[#1C073B]/90 to-[#210744] p-4 space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <RoyalSvg kind="whatsapp" className="w-4 h-4" />
              </span>
              <span className="text-xs font-extrabold text-[#FDE68A]">
                🎁 Free Reward · Rs. {db.settings.whatsappRewardAmount}
              </span>
              <PakistanBadge />
            </div>

            <p className="font-urdu text-sm sm:text-base text-white text-right leading-relaxed" dir="rtl">
              اگر آپ کو فری میں{' '}
              <span className="font-bold text-[#FDE68A]">
                {db.settings.whatsappRewardAmount} روپے
              </span>{' '}
              چاہیے تو واٹس ایپ چینل کو فالو کریں اور اسکرین شاٹ اپلوڈ کریں
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-col gap-2 sm:w-48 shrink-0">
            <button
              type="button"
              onClick={handleFollowChannel}
              className="min-h-[40px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer border border-emerald-300/45"
            >
              <RoyalSvg kind="whatsapp" className="w-4 h-4 shrink-0" />
              <span className="truncate">Follow Channel</span>
            </button>

            {currentUser.whatsappRewardStatus === 'approved' ||
            db.whatsappTasks.some((t) => t.userId === currentUser.id && t.status === 'approved') ||
            db.transactions.some((tx) => tx.userId === currentUser.id && tx.type === 'whatsapp_reward') ? (
              <div className="min-h-[40px] px-3 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5">
                <RoyalSvg kind="check" className="w-4 h-4 shrink-0" />
                <span className="truncate">Reward Claimed</span>
              </div>
            ) : currentUser.whatsappRewardStatus === 'pending' ||
              db.whatsappTasks.some((t) => t.userId === currentUser.id && t.status === 'pending') ? (
              <div className="min-h-[40px] px-3 rounded-xl bg-amber-500/20 border border-amber-400/50 text-[#FDE68A] text-xs font-bold flex items-center justify-center text-center">
                Pending Review
              </div>
            ) : (
              <label className="min-h-[40px] px-3 rounded-xl royal-btn-gold text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer">
                <RoyalSvg kind="upload" className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {uploadingTask
                    ? 'Uploading...'
                    : currentUser.whatsappRewardStatus === 'rejected'
                    ? 'Re-upload'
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
      </section>

      {/* 3. Quick Options Command Grid (Includes "View Plan List") */}
      <section className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <NavPngIcon name="home" alt="Quick Options" active className="w-6 h-6 shrink-0" />
            <h2 className="font-display text-sm sm:text-base font-bold text-[#FDE68A]">
              Quick Options
            </h2>
          </div>
          <span className="text-[11px] text-purple-200/80">Malika PK Hub</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5">
          {quickOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={opt.action}
              className={`group rounded-xl p-2 sm:p-2.5 border flex items-center gap-2 sm:gap-2.5 text-left transition-colors cursor-pointer min-w-0 min-h-[56px] sm:min-h-[60px] active:scale-[0.98] ${
                isOfferTheme
                  ? 'bg-gradient-to-br from-[#0A4032] to-[#042019] border-[#FDE047]/40 hover:border-[#FDE047]'
                  : 'bg-gradient-to-br from-[#340E6D] to-[#190538] border-[#FDE68A]/35 hover:border-[#FDE68A]'
              }`}
            >
              <span
                className={`w-8 h-8 sm:w-10 sm:h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                  isOfferTheme
                    ? 'bg-[#031913] border-[#FDE047]/30'
                    : 'bg-[#15042F] border-[#FDE68A]/25'
                }`}
              >
                {opt.iconKind === 'dash' ? (
                  <DashPngIcon
                    name={opt.iconName as 'recharge' | 'withdraw' | 'promo' | 'support'}
                    alt={opt.label}
                    className="w-6 h-6 sm:w-8 sm:h-8"
                  />
                ) : (
                  <NavPngIcon
                    name={opt.iconName as 'plans' | 'proofs' | 'team' | 'more'}
                    alt={opt.label}
                    active
                    className="w-5 h-5 sm:w-7 sm:h-7"
                  />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <span className="block text-[11px] sm:text-xs font-bold text-[#FDE68A] truncate">
                  {opt.label}
                </span>
                <span className="block text-[10px] sm:text-[10.5px] text-purple-200/80 truncate">
                  {opt.sublabel}
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 3b. Royal 4D Lucky Spin Banner Card */}
      <button
        type="button"
        onClick={() => onNavigate('spin')}
        className={`w-full rounded-2xl border p-3.5 sm:p-4 flex items-center justify-between gap-3 text-left transition-all cursor-pointer shadow-lg hover:border-[#FDE047] active:scale-[0.99] ${
          isOfferTheme
            ? 'bg-gradient-to-r from-[#0A4234] via-[#062921] to-[#29091E] border-[#FDE047]/55'
            : 'bg-gradient-to-r from-[#3A0C70] via-[#27074F] to-[#190436] border-[#FDE68A]/50'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-12 h-12 rounded-2xl p-0.5 bg-gradient-to-br from-[#FEF08A] via-[#F59E0B] to-[#92400E] shrink-0 shadow-[0_0_16px_rgba(250,204,21,0.4)]">
            <img
              src={getCachedAssetSrc(SPIN_ASSETS.emblem)}
              alt="4D Lucky Spin"
              decoding="async"
              className="w-full h-full rounded-[14px] object-cover"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-display font-extrabold text-sm sm:text-base text-[#FDE68A] truncate">
                Royal 4D Lucky Spin
              </span>
              {remainingSpins !== null && remainingSpins > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-emerald-500 text-white text-[10px] font-black tabular-nums whitespace-nowrap">
                  {remainingSpins} Ready
                </span>
              )}
            </div>
            <p className="text-[11px] sm:text-xs text-purple-100/90 truncate mt-0.5">
              Win instant PKR prizes up to Rs. 5,000 · Plan &amp; Team Rewards
            </p>
          </div>
        </div>

        <span className="px-3.5 py-2 rounded-xl royal-btn-gold text-xs font-extrabold whitespace-nowrap shrink-0 shadow-md">
          Spin →
        </span>
      </button>

      {/* 3c. Share & Earn 1-Click WhatsApp Status / Group Poster Card */}
      <section
        className={`rounded-2xl border p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg ${
          isOfferTheme
            ? 'bg-gradient-to-r from-[#07362A] via-[#0B2D24] to-[#26081D] border-[#FDE047]/50'
            : 'bg-gradient-to-r from-[#2D0959] via-[#1E063E] to-[#14032B] border-[#FDE68A]/50'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 via-emerald-600 to-teal-700 border border-[#FDE68A]/65 flex items-center justify-center shrink-0 shadow-md">
            <RoyalSvg kind="whatsapp" className="w-6 h-6 text-white" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display font-extrabold text-sm sm:text-base text-[#FDE68A] truncate">
                Share &amp; Earn · 1-Click WhatsApp Poster
              </h2>
            </div>
            <p className="text-[11px] sm:text-xs text-purple-100/90 truncate tabular-nums">
              {currentUser.totalWithdrawn > 0
                ? `Your Name · Rs. ${currentUser.totalWithdrawn.toLocaleString()} Proof · Link & Urdu/English Msg`
                : `Your Name · Code ${currentUser.referralCode} · L1 ${db.settings.level1Percent}% Commission Card`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowSharePosterModal(true)}
            className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 rounded-xl royal-btn-gold text-xs font-extrabold whitespace-nowrap cursor-pointer shadow-md"
          >
            Create Share Card →
          </button>
        </div>
      </section>

      {/* 4. Compact Active Plans & Next Income Timer */}
      <section className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#FDE68A]/15">
          <div className="flex items-center gap-2.5 min-w-0">
            <DashPngIcon name="reactor" alt="Active Plans" className="w-8 h-8 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-[#FDE68A] truncate">
                Active Plans &amp; Next Income Timer
              </h2>
              <p className="text-[11px] text-[#E9D5FF] tabular-nums truncate">
                {activePlans.length > 0
                  ? `${activePlans.length} Active · Rs. ${totalDailyOutput.toLocaleString()} / 24h`
                  : 'Automated 24h royal profit payouts'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('plans')}
            className="px-3 py-1.5 rounded-xl royal-btn-glow text-xs font-bold whitespace-nowrap cursor-pointer shrink-0"
          >
            Plans →
          </button>
        </div>

        {activePlans.length === 0 ? (
          <div
            className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              isOfferTheme
                ? 'bg-[#042019]/90 border-[#FDE047]/35'
                : 'bg-[#180533]/85 border-[#FDE68A]/25'
            }`}
          >
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-white">No Active Investment Plan</p>
              <p className="text-[11px] text-purple-200/80 mt-0.5">
                {isOfferTheme
                  ? `Activate any plan now with ${discountPct}% OFF and earn instant first profit.`
                  : 'Activate any plan to receive instant first profit and daily withdrawals.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('plans')}
              className="px-4 py-2 rounded-xl royal-btn-gold text-xs font-extrabold cursor-pointer whitespace-nowrap shrink-0"
            >
              {isOfferTheme ? `Claim ${discountPct}% OFF` : 'Activate Plan'}
            </button>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-3">
            {activePlans.map((up) => (
              <ActivePlanCompactCard key={up.id} up={up} isOfferTheme={isOfferTheme} />
            ))}
          </div>
        )}
      </section>

      {/* 5. Compact Team Invite Strip */}
      <section className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
              isOfferTheme
                ? 'bg-[#042019] border-[#FDE047]/40'
                : 'bg-[#190535] border-[#FDE68A]/35'
            }`}
          >
            <NavPngIcon name="team" alt="Team" active className="w-7 h-7" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-[#FDE68A] truncate">
              3-Level Team Commissions ({totalTeamMembers} Members)
            </h2>
            <p className="text-[11px] text-purple-200/85 tabular-nums truncate">
              Code: <span className="font-mono font-bold text-white">{currentUser.referralCode}</span>{' '}
              · L1 {db.settings.level1Percent}% · L2 {db.settings.level2Percent}% · L3{' '}
              {db.settings.level3Percent}%
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowSharePosterModal(true)}
            className="flex-1 sm:flex-none min-h-[44px] px-3.5 py-2 rounded-xl royal-btn-gold text-xs font-extrabold cursor-pointer whitespace-nowrap"
          >
            Share Poster
          </button>
          <button
            type="button"
            onClick={handleCopyInvite}
            className="flex-1 sm:flex-none min-h-[44px] px-3.5 py-2 rounded-xl royal-btn-glow text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            {copiedInvite ? 'Copied!' : 'Copy Link'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('team')}
            className="flex-1 sm:flex-none min-h-[44px] px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-[#FDE68A]/30 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Open Team
          </button>
        </div>
      </section>

      {/* Floating Quick Action Buttons on Dashboard (Free Reward + Live Chat with Red Badge) */}
      <div className="fixed bottom-20 lg:bottom-6 right-2.5 sm:right-5 z-30 flex flex-col items-end gap-2">
        <button
          type="button"
          onClick={scrollToFreeReward}
          className="px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-full bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 border border-[#FDE68A]/70 text-white shadow-lg text-[11px] sm:text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
          title="Jump to Free Reward"
        >
          <span>🎁</span>
          <span>Free Reward</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('live_chat')}
          className="relative px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-full royal-btn-gold border-2 border-[#FEF3C7] shadow-lg text-[11px] sm:text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
          title="Open VIP Live Chat"
        >
          <RoyalSvg kind="chat" className="w-4 h-4 shrink-0" />
          <span>Live Chat</span>
          {unreadChatCount > 0 && (
            <span
              className="absolute -top-2 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-rose-600 border-2 border-[#1B0738] text-white font-mono text-[10px] font-black flex items-center justify-center shadow-md animate-pulse"
              aria-label={`${unreadChatCount} unread messages`}
            >
              {unreadChatCount > 9 ? '9+' : unreadChatCount}
            </span>
          )}
        </button>
      </div>
    </div>
  );
};
