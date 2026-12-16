import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { redeemPromoCodeApi } from '../lib/api';
import { sanitizeUrl } from '../lib/imgbb';
import { generateId, hydrateDatabaseFromServer } from '../lib/store';
import type { AppDatabase, AppTab, ScreenPreferences, User } from '../types';
import {
  DashPngIcon,
  MalikaLogoImage,
  MorePngIcon,
  NavPngIcon,
  PakistanBadge,
  PaymentMethodBrandIcon,
  ResilientImage,
  RoyalSvg,
} from './RoyalIcons';
import { showToast } from './ToastPortal';

export type MoreSubpage =
  | 'hub'
  | 'transactions'
  | 'deposits'
  | 'withdrawals'
  | 'promo';

interface MorePageProps {
  db: AppDatabase;
  currentUser: User;
  isBalanceSyncing?: boolean;
  screenPrefs: ScreenPreferences;
  onUpdateScreenPrefs: (next: ScreenPreferences) => void;
  onUpdateDb: (next: AppDatabase, options?: { skipRemote?: boolean }) => void;
  onNavigate: (tab: AppTab) => void;
  onOpenSupport: () => void;
  onLogout: () => void;
  openPromoSignal?: number;
  activeSubpage?: MoreSubpage;
  onSelectSubpage?: (sub: MoreSubpage) => void;
}

export const MorePage: React.FC<MorePageProps> = ({
  db,
  currentUser,
  isBalanceSyncing = false,
  screenPrefs,
  onUpdateDb,
  onNavigate,
  onOpenSupport,
  onLogout,
  openPromoSignal = 0,
  activeSubpage,
  onSelectSubpage,
}) => {
  const [localSubpage, setLocalSubpage] = useState<MoreSubpage>('hub');
  const currentSubpage = activeSubpage ?? localSubpage;

  // Transactions Subpage State
  const [txFilter, setTxFilter] = useState<'all' | 'income' | 'bonus' | 'deposit' | 'withdrawal'>('all');
  const [txSearch, setTxSearch] = useState('');

  // Deposits Subpage State
  const [depositFilter, setDepositFilter] = useState<'all' | 'approved' | 'pending' | 'rejected'>('all');
  const [previewReceipt, setPreviewReceipt] = useState<{ url: string; title: string } | null>(null);

  // Withdrawals Subpage State
  const [withdrawFilter, setWithdrawFilter] = useState<'all' | 'approved' | 'pending' | 'rejected'>('all');

  // Promo Code Subpage State
  const [promoInput, setPromoInput] = useState('');
  const [promoMsg, setPromoMsg] = useState('');
  const [promoErr, setPromoErr] = useState('');
  const [redeeming, setRedeeming] = useState(false);

  // Sign out confirmation modal
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const setCurrentSubpage = useCallback(
    (next: MoreSubpage) => {
      setPreviewReceipt(null);
      setShowLogoutConfirm(false);
      if (onSelectSubpage) {
        onSelectSubpage(next);
      } else {
        setLocalSubpage(next);
        window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      }
    },
    [onSelectSubpage]
  );

  useEffect(() => {
    setPreviewReceipt(null);
    setShowLogoutConfirm(false);
  }, [currentSubpage]);

  useEffect(() => {
    if (openPromoSignal > 0) {
      setCurrentSubpage('promo');
    }
  }, [openPromoSignal, setCurrentSubpage]);

  const userTransactions = useMemo(
    () => db.transactions.filter((tx) => tx.userId === currentUser.id),
    [db.transactions, currentUser.id]
  );

  const userWithdrawals = useMemo(
    () => db.withdrawals.filter((w) => w.userId === currentUser.id),
    [db.withdrawals, currentUser.id]
  );

  const userDeposits = useMemo(
    () => db.deposits.filter((d) => d.userId === currentUser.id),
    [db.deposits, currentUser.id]
  );

  const userPromoRedemptions = useMemo(
    () => userTransactions.filter((t) => t.type === 'promo_reward'),
    [userTransactions]
  );

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(currentUser.referralCode);
    setCopiedCode(true);
    showToast({
      type: 'success',
      title: 'Invite Code Copied',
      message: `Code ${currentUser.referralCode} copied.`,
    });
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleRedeemPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = promoInput.trim().toUpperCase().replace(/\s+/g, '');
    if (!cleanCode) {
      setPromoErr('Please enter a promo code.');
      return;
    }

    setPromoErr('');
    setPromoMsg('');
    setRedeeming(true);

    try {
      const res = await redeemPromoCodeApi(cleanCode);
      if (!res.ok) {
        const errMsg = res.error || 'Promo code could not be redeemed.';
        setPromoErr(errMsg);
        showToast({ type: 'error', title: 'Promo Code Error', message: errMsg });
        return;
      }

      const reward = Number(res.rewardAmount ?? 0);
      const nextTx = res.transaction ?? {
        id: generateId(),
        userId: currentUser.id,
        type: 'promo_reward' as const,
        title: `Promo Code Redeemed (${res.code || cleanCode})`,
        amount: reward,
        meta: 'Instant Bonus Credit',
        createdAt: new Date().toISOString(),
      };

      const optimisticDb = {
        ...db,
        users: db.users.map((u) =>
          u.id === currentUser.id
            ? {
                ...u,
                balance: res.newBalance ?? u.balance + reward,
                totalEarned: res.totalEarned ?? u.totalEarned + reward,
                taskRewardEarned: res.taskRewardEarned ?? u.taskRewardEarned + reward,
              }
            : u
        ),
        promoCodes: (db.promoCodes || []).map((pc) =>
          pc.id === res.promoId || pc.code.toUpperCase() === (res.code || cleanCode)
            ? {
                ...pc,
                usedByUserIds: pc.usedByUserIds.includes(currentUser.id)
                  ? pc.usedByUserIds
                  : [...pc.usedByUserIds, currentUser.id],
              }
            : pc
        ),
        transactions: db.transactions.some((tx) => tx.id === nextTx.id)
          ? db.transactions
          : [nextTx, ...db.transactions],
      };

      onUpdateDb(optimisticDb, { skipRemote: true });

      const freshDb = await hydrateDatabaseFromServer();
      if (freshDb) {
        const hasCreditedTx = freshDb.transactions.some((tx) => tx.id === nextTx.id);
        const freshSelf = freshDb.users.find((u) => u.id === currentUser.id);
        if (hasCreditedTx || (freshSelf && res.newBalance !== undefined && freshSelf.balance >= res.newBalance)) {
          onUpdateDb(freshDb, { skipRemote: true });
        }
      }

      const msg = `Promo code redeemed! +Rs. ${reward.toLocaleString()} credited to your wallet.`;
      setPromoMsg(msg);
      showToast({ type: 'success', title: 'Promo Redeemed', message: msg });
      setPromoInput('');
    } finally {
      setRedeeming(false);
    }
  };

  const statusTone = (status: 'pending' | 'approved' | 'rejected') => {
    if (status === 'approved') {
      return {
        pill: 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300',
        dot: 'bg-emerald-400',
      };
    }
    if (status === 'rejected') {
      return {
        pill: 'bg-rose-500/20 border-rose-400/60 text-rose-300',
        dot: 'bg-rose-400',
      };
    }
    return {
      pill: 'bg-amber-500/20 border-amber-400/60 text-[#FDE68A]',
      dot: 'bg-amber-400',
    };
  };

  const filteredTransactions = useMemo(() => {
    return userTransactions.filter((tx) => {
      if (txFilter === 'income' && tx.type !== 'plan_income') return false;
      if (
        txFilter === 'bonus' &&
        tx.type !== 'referral_commission' &&
        tx.type !== 'signup_bonus' &&
        tx.type !== 'whatsapp_reward' &&
        tx.type !== 'proof_reward' &&
        tx.type !== 'promo_reward' &&
        tx.type !== 'spin_reward'
      ) {
        return false;
      }
      if (txFilter === 'deposit' && tx.type !== 'deposit') return false;
      if (txFilter === 'withdrawal' && tx.type !== 'withdrawal') return false;

      if (txSearch.trim()) {
        const q = txSearch.toLowerCase();
        const matchTitle = tx.title.toLowerCase().includes(q);
        const matchMeta = (tx.meta || '').toLowerCase().includes(q);
        const matchAmount = String(tx.amount).includes(q);
        if (!matchTitle && !matchMeta && !matchAmount) return false;
      }

      return true;
    });
  }, [userTransactions, txFilter, txSearch]);

  const filteredDeposits = useMemo(() => {
    return userDeposits.filter((d) => (depositFilter === 'all' ? true : d.status === depositFilter));
  }, [userDeposits, depositFilter]);

  const filteredWithdrawals = useMemo(() => {
    return userWithdrawals.filter((w) => (withdrawFilter === 'all' ? true : w.status === withdrawFilter));
  }, [userWithdrawals, withdrawFilter]);

  const totalCredits = userTransactions
    .filter(
      (tx) =>
        tx.type !== 'withdrawal' &&
        !(tx.type === 'admin_adjustment' && tx.title.includes('Cut'))
    )
    .reduce((sum, tx) => sum + tx.amount, 0);

  const totalDebits = userTransactions
    .filter(
      (tx) =>
        tx.type === 'withdrawal' ||
        (tx.type === 'admin_adjustment' && tx.title.includes('Cut'))
    )
    .reduce((sum, tx) => sum + tx.amount, 0);

  const receiptLightboxPortal =
    previewReceipt &&
    typeof document !== 'undefined' &&
    createPortal(
      <div
        className="fixed inset-0 z-[9400] bg-[#100222]/90 flex items-center justify-center p-4"
        onClick={() => setPreviewReceipt(null)}
      >
        <div
          className="royal-glow-panel max-w-md w-full rounded-3xl p-4 space-y-3 border border-[#FDE68A]/55 shadow-2xl page-enter"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-sm text-[#FDE68A]">
              {previewReceipt.title}
            </h3>
            <button
              type="button"
              onClick={() => setPreviewReceipt(null)}
              className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            >
              <RoyalSvg kind="close" className="w-4 h-4" />
            </button>
          </div>
          <div className="rounded-2xl bg-[#140328] p-2 border border-[#FDE68A]/25 max-h-[65vh] flex items-center justify-center overflow-hidden">
            <ResilientImage
              src={previewReceipt.url}
              alt={previewReceipt.title}
              fallbackLabel="Receipt Preview Unavailable"
              className="max-h-[60vh] max-w-full object-contain rounded-xl"
            />
          </div>
        </div>
      </div>,
      document.body
    );

  // =========================================================================
  // 1. TRANSACTION HISTORY (Rich, Icon-Driven & Compact)
  // =========================================================================
  if (currentSubpage === 'transactions') {
    const getTxBadgeLabel = (type: string) => {
      switch (type) {
        case 'plan_income':
          return 'Daily Profit';
        case 'referral_commission':
          return 'Team Commission';
        case 'deposit':
          return 'Deposit';
        case 'withdrawal':
          return 'Withdrawal';
        case 'promo_reward':
          return 'Promo Gift';
        case 'signup_bonus':
          return 'Welcome Bonus';
        case 'whatsapp_reward':
          return 'Channel Bonus';
        case 'proof_reward':
          return 'Proof Bonus';
        case 'spin_reward':
          return '4D Lucky Spin';
        default:
          return 'Adjustment';
      }
    };

    return (
      <div key="subpage-transactions" className="space-y-3.5 pb-8 page-enter">
        {/* Top Header */}
        <div className="rounded-2xl bg-gradient-to-r from-[#2D0A5C] via-[#220748] to-[#170433] border border-[#FDE68A]/40 p-3.5 flex items-center justify-between gap-2.5 shadow-lg">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#14032B] border border-[#FDE68A]/45 flex items-center justify-center shrink-0">
              <MorePngIcon name="transactions" alt="Transactions" className="w-7 h-7" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display font-bold text-base sm:text-lg text-[#FDE68A] truncate">
                Transaction History
              </h1>
              <p className="text-[11px] text-purple-200/80 truncate">
                {userTransactions.length} verified ledger entries
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCurrentSubpage('hub')}
            className="px-3.5 py-2 rounded-xl bg-[#160430] hover:bg-[#2F0B5C] border border-[#FDE68A]/45 text-xs font-bold text-[#FDE68A] cursor-pointer shrink-0"
          >
            Back
          </button>
        </div>

        {/* Rich 3-Stat Summary Strip */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <div className="royal-glow-panel rounded-2xl border border-emerald-400/40 p-2.5 sm:p-3 min-w-0">
            <div className="flex items-center gap-1.5">
              <DashPngIcon name="recharge" alt="Credits" className="w-4 h-4 shrink-0" />
              <span className="text-[10px] sm:text-[11px] font-semibold text-emerald-200/90 truncate">
                Total In
              </span>
            </div>
            <span className="font-mono font-extrabold text-xs sm:text-sm text-emerald-300 tabular-nums truncate block mt-1">
              +Rs. {totalCredits.toLocaleString()}
            </span>
          </div>

          <div className="royal-glow-panel rounded-2xl border border-rose-400/40 p-2.5 sm:p-3 min-w-0">
            <div className="flex items-center gap-1.5">
              <DashPngIcon name="withdraw" alt="Debits" className="w-4 h-4 shrink-0" />
              <span className="text-[10px] sm:text-[11px] font-semibold text-rose-200/90 truncate">
                Total Out
              </span>
            </div>
            <span className="font-mono font-extrabold text-xs sm:text-sm text-rose-300 tabular-nums truncate block mt-1">
              -Rs. {totalDebits.toLocaleString()}
            </span>
          </div>

          <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/45 p-2.5 sm:p-3 min-w-0">
            <div className="flex items-center gap-1.5">
              <MorePngIcon name="transactions" alt="Balance" className="w-4 h-4 shrink-0" />
              <span className="text-[10px] sm:text-[11px] font-semibold text-[#FDE68A]/90 truncate">
                Wallet
              </span>
            </div>
            <span className="font-mono font-extrabold text-xs sm:text-sm text-[#FDE68A] tabular-nums truncate block mt-1">
              {isBalanceSyncing ? 'Syncing...' : `Rs. ${currentUser.balance.toLocaleString()}`}
            </span>
          </div>
        </div>

        <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-3.5 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center justify-between">
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              {[
                { id: 'all', label: 'All' },
                { id: 'income', label: 'Income' },
                { id: 'bonus', label: 'Bonuses' },
                { id: 'deposit', label: 'Deposits' },
                { id: 'withdrawal', label: 'Withdrawals' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTxFilter(f.id as typeof txFilter)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                    txFilter === f.id
                      ? 'royal-btn-gold text-[#1E073B]'
                      : 'bg-[#180534] text-purple-200 hover:text-white border border-[#FDE68A]/25'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={txSearch}
              onChange={(e) => setTxSearch(e.target.value)}
              placeholder="Search title or amount..."
              className="w-full sm:w-52 h-9 px-3 rounded-xl royal-gaming-input text-xs"
            />
          </div>

          {filteredTransactions.length === 0 ? (
            <div className="py-8 text-center flex flex-col items-center gap-2">
              <div className="w-14 h-14 rounded-2xl bg-[#270952] border border-[#FDE68A]/35 flex items-center justify-center">
                <MorePngIcon name="transactions" alt="Empty" className="w-9 h-9" />
              </div>
              <p className="font-display font-bold text-sm text-[#FDE68A]">
                No matching transactions
              </p>
              <p className="text-xs text-purple-200/75 max-w-xs">
                Plan profits, bonuses, deposits, and payouts appear here automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredTransactions.map((tx) => {
                const isDebit =
                  tx.type === 'withdrawal' ||
                  (tx.type === 'admin_adjustment' && tx.title.includes('Cut'));
                const txIcon =
                  tx.type === 'deposit' ? (
                    <MorePngIcon name="deposits" alt="Deposit" className="w-6 h-6" />
                  ) : tx.type === 'withdrawal' ? (
                    <MorePngIcon name="withdrawals" alt="Withdrawal" className="w-6 h-6" />
                  ) : tx.type === 'plan_income' ? (
                    <DashPngIcon name="reactor" alt="Income" className="w-6 h-6" />
                  ) : tx.type === 'referral_commission' ? (
                    <NavPngIcon name="team" alt="Commission" active className="w-6 h-6" />
                  ) : tx.type === 'promo_reward' || tx.type === 'signup_bonus' ? (
                    <MorePngIcon name="promo" alt="Bonus" className="w-6 h-6" />
                  ) : (
                    <MorePngIcon name="transactions" alt="Reward" className="w-6 h-6" />
                  );
                return (
                  <div
                    key={tx.id}
                    className="rounded-xl bg-[#16042F] border border-[#FDE68A]/20 hover:border-[#FDE68A]/45 px-3 py-2.5 flex items-center justify-between gap-2.5 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                          isDebit
                            ? 'bg-rose-500/15 border-rose-400/45'
                            : 'bg-emerald-500/15 border-emerald-400/45'
                        }`}
                      >
                        {txIcon}
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-display font-bold text-xs sm:text-sm text-white truncate">
                            {tx.title}
                          </p>
                          <span className="px-1.5 py-0.5 rounded-md bg-white/10 text-[9.5px] font-semibold text-purple-200 shrink-0">
                            {getTxBadgeLabel(tx.type)}
                          </span>
                        </div>
                        <p className="text-[10.5px] text-purple-200/70 truncate tabular-nums">
                          {new Date(tx.createdAt).toLocaleString()}
                        </p>
                        {tx.type === 'withdrawal' && tx.taxAmount !== undefined && (
                          <p className="text-[10.5px] font-mono text-[#FDE68A] tabular-nums">
                            Tax: Rs. {tx.taxAmount.toLocaleString()} · Net: Rs.{' '}
                            {(tx.netAmount ?? tx.amount - tx.taxAmount).toLocaleString()}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span
                        className={`font-mono font-extrabold text-xs sm:text-sm tabular-nums block ${
                          isDebit ? 'text-rose-300' : 'text-emerald-300'
                        }`}
                      >
                        {isDebit ? '-' : '+'}Rs. {tx.amount.toLocaleString()}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. DEPOSIT HISTORY (Rich Cards + Summary Ribbon + Receipt Zoom)
  // =========================================================================
  if (currentSubpage === 'deposits') {
    const approvedDepSum = userDeposits
      .filter((d) => d.status === 'approved')
      .reduce((s, d) => s + d.amount, 0);
    const pendingDepCount = userDeposits.filter((d) => d.status === 'pending').length;

    return (
      <div key="subpage-deposits" className="space-y-3.5 pb-8 page-enter">
        <div className="rounded-2xl bg-gradient-to-r from-[#2D0A5C] via-[#220748] to-[#170433] border border-[#FDE68A]/40 p-3.5 flex items-center justify-between gap-2.5 shadow-lg">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#14032B] border border-[#FDE68A]/45 flex items-center justify-center shrink-0">
              <MorePngIcon name="deposits" alt="Deposits" className="w-7 h-7" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display font-bold text-base sm:text-lg text-[#FDE68A] truncate">
                Deposit History
              </h1>
              <p className="text-[11px] text-purple-200/80 truncate">
                Tap any receipt thumbnail to enlarge
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('plans')}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl royal-btn-gold text-xs font-extrabold cursor-pointer"
            >
              + Deposit
            </button>
            <button
              type="button"
              onClick={() => setCurrentSubpage('hub')}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#160430] border border-[#FDE68A]/45 text-xs font-bold text-[#FDE68A] cursor-pointer"
            >
              Back
            </button>
          </div>
        </div>

        {/* 3-Tile Deposit Summary */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <div className="royal-glow-panel rounded-2xl border border-emerald-400/40 p-2.5 sm:p-3 min-w-0">
            <div className="flex items-center gap-1.5">
              <MorePngIcon name="deposits" alt="Approved" className="w-4 h-4 shrink-0" />
              <span className="text-[10px] sm:text-[11px] font-semibold text-purple-200/85 truncate">
                Approved
              </span>
            </div>
            <span className="font-mono font-extrabold text-xs sm:text-sm text-emerald-300 tabular-nums truncate block mt-1">
              Rs. {approvedDepSum.toLocaleString()}
            </span>
          </div>

          <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/40 p-2.5 sm:p-3 min-w-0">
            <div className="flex items-center gap-1.5">
              <DashPngIcon name="recharge" alt="Orders" className="w-4 h-4 shrink-0" />
              <span className="text-[10px] sm:text-[11px] font-semibold text-purple-200/85 truncate">
                Requests
              </span>
            </div>
            <span className="font-mono font-extrabold text-xs sm:text-sm text-[#FDE68A] tabular-nums truncate block mt-1">
              {userDeposits.length} Total
            </span>
          </div>

          <div className="royal-glow-panel rounded-2xl border border-amber-400/40 p-2.5 sm:p-3 min-w-0">
            <div className="flex items-center gap-1.5">
              <RoyalSvg kind="history" className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="text-[10px] sm:text-[11px] font-semibold text-purple-200/85 truncate">
                Pending
              </span>
            </div>
            <span className="font-mono font-extrabold text-xs sm:text-sm text-white tabular-nums truncate block mt-1">
              {pendingDepCount}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(['all', 'approved', 'pending', 'rejected'] as const).map((st) => {
            const count =
              st === 'all'
                ? userDeposits.length
                : userDeposits.filter((d) => d.status === st).length;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setDepositFilter(st)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer capitalize whitespace-nowrap shrink-0 ${
                  depositFilter === st
                    ? 'royal-btn-gold text-[#1E073B]'
                    : 'bg-[#180534] text-purple-200 hover:text-white border border-[#FDE68A]/25'
                }`}
              >
                {st} ({count})
              </button>
            );
          })}
        </div>

        {filteredDeposits.length === 0 ? (
          <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-7 text-center flex flex-col items-center gap-2">
            <div className="w-14 h-14 rounded-2xl bg-[#270952] border border-[#FDE68A]/40 flex items-center justify-center">
              <MorePngIcon name="deposits" alt="No Deposits" className="w-9 h-9" />
            </div>
            <p className="font-display font-bold text-sm text-[#FDE68A]">
              No {depositFilter !== 'all' ? depositFilter : ''} deposits found
            </p>
            <p className="text-xs text-purple-200/75 max-w-xs">
              Activate any VIP plan to start earning instant daily profit payouts.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('plans')}
              className="mt-1 px-5 py-2 rounded-xl royal-btn-gold text-xs font-extrabold cursor-pointer"
            >
              Browse Plans
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredDeposits.map((dep) => {
              const tone = statusTone(dep.status);
              return (
                <div
                  key={dep.id}
                  className="rounded-2xl bg-[#180534] border border-[#FDE68A]/30 p-3 sm:p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewReceipt({
                          url: dep.screenshotUrl,
                          title: `${dep.planName} Receipt`,
                        })
                      }
                      className="relative w-13 h-13 rounded-xl overflow-hidden border border-[#FDE68A]/50 bg-[#250849] shrink-0 cursor-pointer group"
                      title="View Receipt"
                    >
                      <ResilientImage
                        src={dep.screenshotUrl}
                        alt="Deposit receipt"
                        fallbackLabel="Receipt"
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-0.5 right-0.5 w-5 h-5 rounded-md bg-black/70 text-[#FDE68A] flex items-center justify-center">
                        <RoyalSvg kind="eye" className="w-3 h-3" />
                      </span>
                    </button>

                    <div className="min-w-0 space-y-1">
                      <p className="font-display font-bold text-sm text-white truncate">
                        {dep.planName}
                      </p>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <PaymentMethodBrandIcon
                          methodName={dep.methodName}
                          logoUrl={
                            db.paymentMethods.find(
                              (m) =>
                                m.id === dep.methodId ||
                                m.name.toLowerCase().trim() === dep.methodName.toLowerCase().trim()
                            )?.logoUrl
                          }
                          className="w-4 h-4 rounded-md shrink-0"
                          showBadgeBorder={false}
                        />
                        <span className="font-mono text-xs font-bold text-[#FDE68A] tabular-nums">
                          Rs. {dep.amount.toLocaleString()}
                        </span>
                        <span className="text-[11px] text-purple-200/80 truncate">
                          · {dep.methodName}
                        </span>
                      </div>
                      <p className="text-[10.5px] text-purple-300/70 tabular-nums">
                        {new Date(dep.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold uppercase shrink-0 inline-flex items-center gap-1.5 ${tone.pill}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} />
                    {dep.status}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {receiptLightboxPortal}
      </div>
    );
  }

  // =========================================================================
  // 3. WITHDRAWAL HISTORY (Rich Breakdown + Mode B Tax Proof + Compact)
  // =========================================================================
  if (currentSubpage === 'withdrawals') {
    const approvedWithdrawSum = userWithdrawals
      .filter((w) => w.status === 'approved')
      .reduce((s, w) => s + w.netAmount, 0);
    const pendingWithdrawCount = userWithdrawals.filter((w) => w.status === 'pending').length;
    const totalTaxPaid = userWithdrawals
      .filter((w) => w.status === 'approved')
      .reduce((s, w) => s + w.taxAmount, 0);

    return (
      <div key="subpage-withdrawals" className="space-y-3.5 pb-8 page-enter">
        <div className="rounded-2xl bg-gradient-to-r from-[#2D0A5C] via-[#220748] to-[#170433] border border-[#FDE68A]/40 p-3.5 flex items-center justify-between gap-2.5 shadow-lg">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#14032B] border border-[#FDE68A]/45 flex items-center justify-center shrink-0">
              <MorePngIcon name="withdrawals" alt="Withdrawals" className="w-7 h-7" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display font-bold text-base sm:text-lg text-[#FDE68A] truncate">
                Withdrawal History
              </h1>
              <p className="text-[11px] text-purple-200/80 truncate">
                Payout amounts, tax deductions &amp; receipts
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('withdraw')}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl royal-btn-gold text-xs font-extrabold cursor-pointer"
            >
              + Withdraw
            </button>
            <button
              type="button"
              onClick={() => setCurrentSubpage('hub')}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#160430] border border-[#FDE68A]/45 text-xs font-bold text-[#FDE68A] cursor-pointer"
            >
              Back
            </button>
          </div>
        </div>

        {/* 3-Tile Payout Summary */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <div className="royal-glow-panel rounded-2xl border border-emerald-400/40 p-2.5 sm:p-3 min-w-0">
            <div className="flex items-center gap-1.5">
              <MorePngIcon name="withdrawals" alt="Paid Out" className="w-4 h-4 shrink-0" />
              <span className="text-[10px] sm:text-[11px] font-semibold text-purple-200/85 truncate">
                Paid Out
              </span>
            </div>
            <span className="font-mono font-extrabold text-xs sm:text-sm text-emerald-300 tabular-nums truncate block mt-1">
              Rs. {approvedWithdrawSum.toLocaleString()}
            </span>
          </div>

          <div className="royal-glow-panel rounded-2xl border border-amber-400/40 p-2.5 sm:p-3 min-w-0">
            <div className="flex items-center gap-1.5">
              <RoyalSvg kind="history" className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="text-[10px] sm:text-[11px] font-semibold text-purple-200/85 truncate">
                Pending
              </span>
            </div>
            <span className="font-mono font-extrabold text-xs sm:text-sm text-[#FDE68A] tabular-nums truncate block mt-1">
              {pendingWithdrawCount} Orders
            </span>
          </div>

          <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-2.5 sm:p-3 min-w-0">
            <div className="flex items-center gap-1.5">
              <DashPngIcon name="withdraw" alt="Fees" className="w-4 h-4 shrink-0" />
              <span className="text-[10px] sm:text-[11px] font-semibold text-purple-200/85 truncate">
                Total Fees
              </span>
            </div>
            <span className="font-mono font-extrabold text-xs sm:text-sm text-white tabular-nums truncate block mt-1">
              Rs. {totalTaxPaid.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(['all', 'approved', 'pending', 'rejected'] as const).map((st) => {
            const count =
              st === 'all'
                ? userWithdrawals.length
                : userWithdrawals.filter((w) => w.status === st).length;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setWithdrawFilter(st)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer capitalize whitespace-nowrap shrink-0 ${
                  withdrawFilter === st
                    ? 'royal-btn-gold text-[#1E073B]'
                    : 'bg-[#180534] text-purple-200 hover:text-white border border-[#FDE68A]/25'
                }`}
              >
                {st} ({count})
              </button>
            );
          })}
        </div>

        {filteredWithdrawals.length === 0 ? (
          <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-7 text-center flex flex-col items-center gap-2">
            <div className="w-14 h-14 rounded-2xl bg-[#270952] border border-[#FDE68A]/40 flex items-center justify-center">
              <MorePngIcon name="withdrawals" alt="No Withdrawals" className="w-9 h-9" />
            </div>
            <p className="font-display font-bold text-sm text-[#FDE68A]">
              No {withdrawFilter !== 'all' ? withdrawFilter : ''} withdrawals found
            </p>
            <p className="text-xs text-purple-200/75 max-w-xs">
              Bind your Easypaisa, JazzCash, or Bank account to cash out anytime.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('withdraw')}
              className="mt-1 px-5 py-2 rounded-xl royal-btn-gold text-xs font-extrabold cursor-pointer"
            >
              Request Withdrawal
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredWithdrawals.map((wd) => {
              const tone = statusTone(wd.status);
              return (
                <div
                  key={wd.id}
                  className="rounded-2xl bg-[#180534] border border-[#FDE68A]/30 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PaymentMethodBrandIcon
                        methodName={wd.methodName}
                        logoUrl={
                          db.paymentMethods.find(
                            (m) =>
                              m.name.toLowerCase().trim() === wd.methodName.toLowerCase().trim()
                          )?.logoUrl
                        }
                        className="w-10 h-10 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-display font-bold text-sm text-white truncate">
                            {wd.methodName}
                          </p>
                          <span className="font-mono text-xs text-[#FDE68A] truncate">
                            {wd.accountNumber}
                          </span>
                        </div>
                        <p className="text-[10.5px] text-purple-300/75 tabular-nums truncate">
                          {wd.holderName} · {new Date(wd.createdAt).toLocaleString()}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {wd.taxMode === 'pay_first' && wd.taxPaymentScreenshotUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewReceipt({
                              url: wd.taxPaymentScreenshotUrl || '',
                              title: 'Advance Fee / Tax Receipt',
                            })
                          }
                          title="View Tax Receipt"
                          className="w-9 h-9 rounded-xl overflow-hidden border border-[#FDE68A]/50 bg-[#120326] cursor-pointer hover:border-[#FDE68A]"
                        >
                          <ResilientImage
                            src={wd.taxPaymentScreenshotUrl}
                            alt="Tax receipt"
                            fallbackLabel="Tax"
                            className="w-full h-full object-cover"
                          />
                        </button>
                      )}
                      <span
                        className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold uppercase inline-flex items-center gap-1.5 ${tone.pill}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} />
                        {wd.status}
                      </span>
                    </div>
                  </div>

                  {/* Clean 3-Cell Financial Breakdown Strip */}
                  <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#110324] border border-[#FDE68A]/20 p-2 text-center tabular-nums">
                    <div className="min-w-0">
                      <span className="block text-[9.5px] text-purple-200/70 uppercase">Gross</span>
                      <span className="font-mono font-bold text-xs text-white truncate block">
                        Rs. {wd.grossAmount.toLocaleString()}
                      </span>
                    </div>
                    <div className="min-w-0 border-x border-[#FDE68A]/15 px-1">
                      <span className="block text-[9.5px] text-purple-200/70 uppercase">
                        {wd.taxMode === 'pay_first' ? 'Fee Paid' : 'Tax'} ({wd.taxPercent}%)
                      </span>
                      <span className="font-mono font-bold text-xs text-amber-300 truncate block">
                        Rs. {wd.taxAmount.toLocaleString()}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[9.5px] text-purple-200/70 uppercase">Net Payout</span>
                      <span className="font-mono font-bold text-xs text-emerald-300 truncate block">
                        Rs. {wd.netAmount.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {receiptLightboxPortal}
      </div>
    );
  }

  // =========================================================================
  // 4. PROMO CODE PAGE (Rich VIP Gift Voucher Lounge, Compact)
  // =========================================================================
  if (currentSubpage === 'promo') {
    return (
      <div key="subpage-promo" className="space-y-3.5 pb-8 page-enter">
        <div className="rounded-2xl bg-gradient-to-r from-[#2D0A5C] via-[#220748] to-[#170433] border border-[#FDE68A]/40 p-3.5 flex items-center justify-between gap-2.5 shadow-lg">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#14032B] border border-[#FDE68A]/45 flex items-center justify-center shrink-0">
              <MorePngIcon name="promo" alt="Promo Code" className="w-7 h-7" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display font-bold text-base sm:text-lg text-[#FDE68A] truncate">
                Promo Code Lounge
              </h1>
              <p className="text-[11px] text-purple-200/80 truncate">
                Instant wallet cash gifts from Malika Project
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCurrentSubpage('hub')}
            className="px-3.5 py-2 rounded-xl bg-[#160430] border border-[#FDE68A]/45 text-xs font-bold text-[#FDE68A] cursor-pointer shrink-0"
          >
            Back
          </button>
        </div>

        <section
          className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
        >
          <div className="neon-border-inner royal-glow-panel p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#5B1F96] to-[#24084A] border border-[#FDE68A]/65 flex items-center justify-center shrink-0">
                  <MorePngIcon name="promo" alt="Gift Voucher" className="w-10 h-10" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-display font-bold text-base sm:text-lg text-white">
                      Redeem Gift Voucher
                    </h2>
                    <PakistanBadge />
                  </div>
                  <p className="text-xs text-purple-200/85 tabular-nums">
                    Vouchers claimed:{' '}
                    <strong className="text-[#FDE68A]">{userPromoRedemptions.length}</strong> · Task
                    Rewards:{' '}
                    <strong className="text-emerald-300">
                      Rs. {currentUser.taskRewardEarned.toLocaleString()}
                    </strong>
                  </p>
                </div>
              </div>

              {sanitizeUrl(db.settings.whatsappChannelUrl) ? (
                <a
                  href={sanitizeUrl(db.settings.whatsappChannelUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/50 text-emerald-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
                >
                  <RoyalSvg kind="whatsapp" className="w-4 h-4 shrink-0" />
                  <span>Get Codes on WhatsApp</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    showToast({
                      type: 'info',
                      title: 'Channel Link Pending',
                      message: 'Official WhatsApp channel link has not been configured yet.',
                    })
                  }
                  className="px-3.5 py-2 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/50 text-emerald-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <RoyalSvg kind="whatsapp" className="w-4 h-4 shrink-0" />
                  <span>Get Codes on WhatsApp</span>
                </button>
              )}
            </div>

            <form onSubmit={handleRedeemPromo} className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <input
                    type="text"
                    required
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                    placeholder="ENTER VOUCHER CODE (E.G. MALIKA500)"
                    className="w-full h-12 px-4 rounded-xl royal-gaming-input font-mono font-bold text-xs sm:text-sm tracking-wider uppercase text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={redeeming || !promoInput.trim()}
                  className="min-h-[48px] px-6 rounded-xl royal-sheen-btn royal-btn-gold text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-50 shrink-0 flex items-center justify-center gap-1.5"
                >
                  <RoyalSvg kind="ticket" className="w-4 h-4" />
                  <span>{redeeming ? 'Claiming...' : 'Claim Bonus'}</span>
                </button>
              </div>

              {promoErr && (
                <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-400/50 text-rose-100 text-xs">
                  {promoErr}
                </div>
              )}
              {promoMsg && (
                <div className="p-3 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-100 text-xs flex items-center gap-2">
                  <RoyalSvg kind="check" className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>{promoMsg}</span>
                </div>
              )}
            </form>
          </div>
        </section>

        <section className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display font-bold text-sm text-[#FDE68A]">
              Redeemed Vouchers ({userPromoRedemptions.length})
            </h3>
            <span className="text-[11px] text-purple-200/75">Instant Wallet Credit</span>
          </div>

          {userPromoRedemptions.length === 0 ? (
            <div className="rounded-xl bg-[#16042E] border border-[#FDE68A]/20 p-5 text-center flex flex-col items-center gap-2">
              <MorePngIcon name="promo" alt="No Vouchers" className="w-10 h-10" />
              <p className="text-xs font-semibold text-white">No promo vouchers claimed yet</p>
              <p className="text-[11px] text-purple-200/75">
                Follow the official WhatsApp Channel for daily cash drops.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {userPromoRedemptions.map((tx) => (
                <div
                  key={tx.id}
                  className="rounded-xl bg-[#180534] border border-[#FDE68A]/25 px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#2B0A59] border border-[#FDE68A]/45 flex items-center justify-center shrink-0">
                      <MorePngIcon name="promo" alt="Gift" className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate">{tx.title}</p>
                      <p className="text-[10.5px] text-purple-200/75 tabular-nums">
                        {new Date(tx.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono font-extrabold text-emerald-300 tabular-nums shrink-0">
                    +Rs. {tx.amount.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  // =========================================================================
  // 0. MORE HUB (Rich, Luxury VIP Command Suite, Balanced Height)
  // =========================================================================
  const commandCards: {
    id: MoreSubpage | 'support' | 'admin';
    title: string;
    subtitle: string;
    badge?: string;
    icon: 'transactions' | 'deposits' | 'withdrawals' | 'promo' | 'support' | 'admin';
    accentTone: string;
    accentGold?: boolean;
    onClick: () => void;
  }[] = [
    {
      id: 'transactions',
      title: 'Transaction History',
      subtitle: 'Credits, yields & payouts',
      badge: `${userTransactions.length} Logs`,
      icon: 'transactions',
      accentTone: 'from-[#391073]/90 to-[#1B063B] border-[#FDE68A]/40',
      onClick: () => setCurrentSubpage('transactions'),
    },
    {
      id: 'deposits',
      title: 'Deposit History',
      subtitle: 'Submitted plan receipts',
      badge: `${userDeposits.length} Plans`,
      icon: 'deposits',
      accentTone: 'from-[#18384D]/85 to-[#180534] border-emerald-400/35',
      onClick: () => setCurrentSubpage('deposits'),
    },
    {
      id: 'withdrawals',
      title: 'Withdrawal History',
      subtitle: 'Payout orders & tax status',
      badge: `${userWithdrawals.length} Orders`,
      icon: 'withdrawals',
      accentTone: 'from-[#3E135B]/85 to-[#180534] border-amber-400/40',
      onClick: () => setCurrentSubpage('withdrawals'),
    },
    {
      id: 'promo',
      title: 'Promo Code',
      subtitle: 'Redeem official cash gifts',
      badge: 'Gift Bonus',
      icon: 'promo',
      accentTone: 'from-[#4A1C12]/80 via-[#2E0B56] to-[#180534] border-[#FDE68A]/55',
      accentGold: true,
      onClick: () => setCurrentSubpage('promo'),
    },
    {
      id: 'spin' as unknown as MoreSubpage,
      title: '4D Lucky Spin',
      subtitle: 'Win instant PKR up to Rs. 5,000',
      badge: '4D Wheel',
      icon: 'promo',
      accentTone: 'from-[#581C87]/85 via-[#2E0B56] to-[#180534] border-[#FDE047]/65',
      accentGold: true,
      onClick: () => onNavigate('spin'),
    },
    {
      id: 'support',
      title: 'VIP Support & Live Chat',
      subtitle: '24/7 Admin desk & WhatsApp',
      badge: 'Online',
      icon: 'support',
      accentTone: 'from-[#064E3B]/75 to-[#180534] border-emerald-400/45',
      onClick: onOpenSupport,
    },
    ...(currentUser.role === 'admin'
      ? [
          {
            id: 'admin' as const,
            title: 'Admin Command Suite',
            subtitle: 'Users, deposits, plans & chat',
            badge: 'Admin',
            icon: 'admin' as const,
            accentTone: 'from-[#5B21B6]/85 to-[#2B0954] border-[#FDE68A]/70',
            accentGold: true,
            onClick: () => onNavigate('admin'),
          },
        ]
      : []),
  ];

  return (
    <div key="subpage-hub" className="space-y-4 pb-8 page-enter">
      {/* Rich VIP Profile & Portfolio Snapshot Card */}
      <section
        className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
      >
        <div className="neon-border-inner royal-glow-panel p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <span className="p-[2px] rounded-full bg-gradient-to-br from-[#FDE68A] via-[#A855F7] to-[#D97706] shrink-0">
                <MalikaLogoImage className="w-13 h-13 border-0 shadow-none" />
              </span>
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-display font-extrabold text-base sm:text-lg text-white truncate">
                    {currentUser.name}
                  </h2>
                  <PakistanBadge />
                  {currentUser.role === 'admin' && (
                    <span className="px-2 py-0.5 rounded-md royal-btn-gold text-[10px] font-extrabold">
                      ADMIN
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-xs text-purple-200/90 flex-wrap">
                  <span className="font-mono tabular-nums">{currentUser.phone}</span>
                  <span>·</span>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="px-2 py-0.5 rounded-md bg-[#160430] border border-[#FDE68A]/40 font-mono font-bold text-[11px] text-[#FDE68A] cursor-pointer hover:border-[#FDE68A]"
                  >
                    {currentUser.referralCode} · {copiedCode ? 'Copied ✓' : 'Copy'}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {currentUser.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="min-h-[40px] px-3.5 rounded-xl royal-btn-gold text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <MorePngIcon name="admin" alt="Admin" glow={false} className="w-4 h-4" />
                  <span>Admin Panel</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(true)}
                className="min-h-[40px] px-3.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/55 text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RoyalSvg kind="logout" className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>

          {/* Embedded Compact 3-Metric Financial Ribbon */}
          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#FDE68A]/20">
            <div className="rounded-xl bg-[#15042E] border border-[#FDE68A]/30 p-2.5 min-w-0">
              <span className="block text-[10px] text-purple-200/75 truncate">Wallet Balance</span>
              <span className="font-mono font-extrabold text-xs sm:text-sm text-[#FDE68A] tabular-nums truncate block mt-0.5">
                {isBalanceSyncing ? 'Syncing...' : `Rs. ${currentUser.balance.toLocaleString()}`}
              </span>
            </div>
            <div className="rounded-xl bg-[#15042E] border border-emerald-400/30 p-2.5 min-w-0">
              <span className="block text-[10px] text-purple-200/75 truncate">Total Invested</span>
              <span className="font-mono font-extrabold text-xs sm:text-sm text-emerald-300 tabular-nums truncate block mt-0.5">
                {isBalanceSyncing ? '---' : `Rs. ${currentUser.totalInvested.toLocaleString()}`}
              </span>
            </div>
            <div className="rounded-xl bg-[#15042E] border border-[#FDE68A]/30 p-2.5 min-w-0">
              <span className="block text-[10px] text-purple-200/75 truncate">Commission</span>
              <span className="font-mono font-extrabold text-xs sm:text-sm text-white tabular-nums truncate block mt-0.5">
                {isBalanceSyncing ? '---' : `Rs. ${currentUser.referralCommissionEarned.toLocaleString()}`}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Rich Command Hub Grid */}
      <section className="grid sm:grid-cols-2 gap-3">
        {commandCards.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={item.onClick}
            className={`w-full rounded-2xl bg-gradient-to-br border hover:border-[#FDE68A] p-3.5 sm:p-4 text-left transition-all cursor-pointer flex items-center gap-3.5 group active:scale-[0.99] ${item.accentTone}`}
          >
            <div className="w-12 h-12 rounded-xl bg-[#15042D] border border-[#FDE68A]/50 flex items-center justify-center shrink-0">
              <MorePngIcon name={item.icon} alt={item.title} className="w-8 h-8" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display font-bold text-sm sm:text-base text-white group-hover:text-[#FDE68A] truncate">
                  {item.title}
                </span>
                {item.badge && (
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                      item.accentGold
                        ? 'royal-btn-gold text-[#1E073B]'
                        : 'bg-[#15042D] border border-[#FDE68A]/35 text-[#FDE68A]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </div>
              <p className="text-xs text-purple-200/80 truncate mt-0.5">{item.subtitle}</p>
            </div>

            <RoyalSvg kind="chevron" className="w-4 h-4 text-[#FDE68A] shrink-0" />
          </button>
        ))}
      </section>

      {/* Compact Verified Account & WhatsApp Bar */}
      <section className="rounded-2xl bg-[#160430] border border-[#FDE68A]/25 px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-300 shrink-0">
            <RoyalSvg kind="admin" className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">
              Official Malika Project PK Account
            </p>
            <p className="text-[10.5px] text-purple-200/75 truncate">
              24/7 Protected Payouts &amp; Direct Support
            </p>
          </div>
        </div>
        {sanitizeUrl(db.settings.whatsappChannelUrl) ? (
          <a
            href={sanitizeUrl(db.settings.whatsappChannelUrl)}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0"
          >
            <RoyalSvg kind="whatsapp" className="w-3.5 h-3.5" />
            <span>WhatsApp Channel</span>
          </a>
        ) : (
          <button
            type="button"
            onClick={() =>
              showToast({
                type: 'info',
                title: 'Channel Link Pending',
                message: 'Official WhatsApp channel link has not been configured yet.',
              })
            }
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <RoyalSvg kind="whatsapp" className="w-3.5 h-3.5" />
            <span>WhatsApp Channel</span>
          </button>
        )}
      </section>

      {/* Sign Out Modal via Portal */}
      {typeof document !== 'undefined' &&
        showLogoutConfirm &&
        createPortal(
          <div className="fixed inset-0 z-[9400] bg-[#100222]/90 flex items-center justify-center p-4">
            <div className="neon-border-wrap w-full max-w-sm shadow-2xl page-enter">
              <div className="neon-border-inner royal-glow-panel p-5 space-y-4 text-center">
                <div className="w-12 h-12 rounded-2xl bg-rose-600/20 border border-rose-400/50 flex items-center justify-center text-rose-300 mx-auto">
                  <RoyalSvg kind="logout" className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display font-bold text-base text-white">Sign Out?</h3>
                  <p className="text-xs text-purple-200/80">
                    Log out of {currentUser.name}&apos;s account?
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setShowLogoutConfirm(false)}
                    className="min-h-[42px] rounded-xl royal-btn-glow text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLogoutConfirm(false);
                      onLogout();
                    }}
                    className="min-h-[42px] rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-300/60 text-white text-xs font-extrabold cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
