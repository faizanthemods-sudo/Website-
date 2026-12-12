import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { sanitizeUrl } from '../lib/imgbb';
import { redeemPromoCodeInDb } from '../lib/store';
import type { AppDatabase, AppTab, ScreenPreferences, User } from '../types';
import {
  MalikaLogoImage,
  MorePngIcon,
  PaymentMethodBrandIcon,
  RoyalSvg,
  SectionThumbnailBanner,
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
  screenPrefs: ScreenPreferences;
  onUpdateScreenPrefs: (next: ScreenPreferences) => void;
  onUpdateDb: (next: AppDatabase) => void;
  onNavigate: (tab: AppTab) => void;
  onOpenSupport: () => void;
  onLogout: () => void;
  openPromoSignal?: number;
}

export const MorePage: React.FC<MorePageProps> = ({
  db,
  currentUser,
  screenPrefs,
  onUpdateDb,
  onNavigate,
  onOpenSupport,
  onLogout,
  openPromoSignal = 0,
}) => {
  const [currentSubpage, setCurrentSubpage] = useState<MoreSubpage>('hub');

  // Transactions Subpage State
  const [txFilter, setTxFilter] = useState<'all' | 'income' | 'bonus' | 'deposit' | 'withdrawal'>('all');
  const [txSearch, setTxSearch] = useState('');

  // Deposits Subpage State
  const [depositFilter, setDepositFilter] = useState<'all' | 'approved' | 'pending' | 'rejected'>('all');
  const [previewReceipt, setPreviewReceipt] = useState<string | null>(null);

  // Withdrawals Subpage State
  const [withdrawFilter, setWithdrawFilter] = useState<'all' | 'approved' | 'pending' | 'rejected'>('all');

  // Promo Code Subpage State
  const [promoInput, setPromoInput] = useState('');
  const [promoMsg, setPromoMsg] = useState('');
  const [promoErr, setPromoErr] = useState('');
  const [redeeming, setRedeeming] = useState(false);

  // Sign out confirmation modal
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  // Copied invite code state
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (openPromoSignal > 0) {
      setCurrentSubpage('promo');
    }
  }, [openPromoSignal]);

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
      message: `Code ${currentUser.referralCode} copied to clipboard.`,
    });
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleRedeemPromo = (e: React.FormEvent) => {
    e.preventDefault();
    setPromoErr('');
    setPromoMsg('');
    setRedeeming(true);

    const res = redeemPromoCodeInDb(db, currentUser.id, promoInput);
    setRedeeming(false);

    if (!res.ok) {
      setPromoErr(res.error);
      showToast({ type: 'error', title: 'Promo Code Error', message: res.error });
      return;
    }

    onUpdateDb(res.db);
    const msg = `Promo code redeemed! +Rs. ${res.rewardAmount.toLocaleString()} credited to your balance.`;
    setPromoMsg(msg);
    showToast({ type: 'success', title: 'Promo Redeemed', message: msg });
    setPromoInput('');
  };

  const statusTone = (status: 'pending' | 'approved' | 'rejected') => {
    if (status === 'approved') {
      return 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300';
    }
    if (status === 'rejected') {
      return 'bg-rose-500/20 border-rose-400/60 text-rose-300';
    }
    return 'bg-amber-500/20 border-amber-400/60 text-[#FDE68A]';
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
        tx.type !== 'promo_reward'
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
    return userDeposits.filter((d) => {
      if (depositFilter === 'all') return true;
      return d.status === depositFilter;
    });
  }, [userDeposits, depositFilter]);

  const filteredWithdrawals = useMemo(() => {
    return userWithdrawals.filter((w) => {
      if (withdrawFilter === 'all') return true;
      return w.status === withdrawFilter;
    });
  }, [userWithdrawals, withdrawFilter]);

  const totalCredits = userTransactions
    .filter((tx) => tx.type !== 'withdrawal')
    .reduce((sum, tx) => sum + tx.amount, 0);

  const totalDebits = userTransactions
    .filter((tx) => tx.type === 'withdrawal')
    .reduce((sum, tx) => sum + tx.amount, 0);

  const ultraGlow = screenPrefs.glowIntensity === 'ultra';

  // =========================================================================
  // VIEW: 1. TRANSACTION HISTORY SEPARATE PAGE
  // =========================================================================
  if (currentSubpage === 'transactions') {
    return (
      <div className="space-y-6 pb-6">
        {/* Subpage Breadcrumb / Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setCurrentSubpage('hub')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#220745] hover:bg-[#2F0B5C] border border-[#FDE68A]/40 text-xs font-bold text-[#FDE68A] cursor-pointer transition-colors self-start"
          >
            <RoyalSvg kind="chevron" className="w-4 h-4 rotate-180" />
            <span>Back to Command Center</span>
          </button>
          <span className="text-xs text-purple-200/80 font-mono tabular-nums">
            {userTransactions.length} Total Transactions
          </span>
        </div>

        <SectionThumbnailBanner
          thumb="more"
          title="Transaction History Ledger"
          subtitle="Audit ledger of all credits, daily plan yields, team bonuses & net payout disbursements"
          rightSlot={
            <div className="hidden sm:flex items-center gap-3 bg-[#180534]/90 rounded-2xl border border-[#FDE68A]/40 px-4 py-2.5 shadow-lg">
              <MorePngIcon name="transactions" alt="Ledger" className="w-10 h-10" />
              <div className="text-right">
                <span className="block text-[10px] text-purple-200/80 uppercase tracking-wider">
                  Net Balance
                </span>
                <span className="font-mono font-bold text-sm text-[#FDE68A] tabular-nums">
                  Rs. {currentUser.balance.toLocaleString()}
                </span>
              </div>
            </div>
          }
        />

        {/* Ledger Summary Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="royal-glow-panel rounded-2xl border border-emerald-400/40 p-4 flex items-center justify-between">
            <div>
              <span className="block text-xs text-purple-200/80">Total Inflow / Credits</span>
              <span className="font-mono font-bold text-lg sm:text-xl text-emerald-300 tabular-nums block mt-0.5">
                +Rs. {totalCredits.toLocaleString()}
              </span>
            </div>
            <span className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-300 font-bold font-mono">
              +
            </span>
          </div>

          <div className="royal-glow-panel rounded-2xl border border-rose-400/40 p-4 flex items-center justify-between">
            <div>
              <span className="block text-xs text-purple-200/80">Total Outflow / Debits</span>
              <span className="font-mono font-bold text-lg sm:text-xl text-rose-300 tabular-nums block mt-0.5">
                -Rs. {totalDebits.toLocaleString()}
              </span>
            </div>
            <span className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-400/50 flex items-center justify-center text-rose-300 font-bold font-mono">
              -
            </span>
          </div>

          <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/40 p-4 flex items-center justify-between">
            <div>
              <span className="block text-xs text-purple-200/80">Current Wallet Balance</span>
              <span className="font-mono font-bold text-lg sm:text-xl text-[#FDE68A] tabular-nums block mt-0.5">
                Rs. {currentUser.balance.toLocaleString()}
              </span>
            </div>
            <MorePngIcon name="transactions" alt="Wallet" className="w-10 h-10" />
          </div>
        </div>

        {/* Filters & Search Bar */}
        <div
          className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
        >
          <div className="neon-border-inner royal-glow-panel p-4 sm:p-5 space-y-4">
            <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
              {/* Type Filter Buttons */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all', label: 'All Records' },
                  { id: 'income', label: 'Plan Income' },
                  { id: 'bonus', label: 'Bonuses & Rewards' },
                  { id: 'deposit', label: 'Deposits' },
                  { id: 'withdrawal', label: 'Withdrawals' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTxFilter(f.id as typeof txFilter)}
                    className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      txFilter === f.id
                        ? 'royal-btn-gold text-[#1E073B]'
                        : 'bg-[#180534]/80 text-purple-200 hover:text-white border border-[#FDE68A]/25'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {/* Search Box */}
              <div className="w-full md:w-64">
                <input
                  type="text"
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                  placeholder="Search ledger..."
                  className="w-full h-10 px-3.5 rounded-xl royal-gaming-input text-xs"
                />
              </div>
            </div>

            {/* Transaction Ledger Table/Cards */}
            {filteredTransactions.length === 0 ? (
              <div className="py-12 text-center text-xs text-purple-200/80">
                No matching transactions found.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredTransactions.map((tx) => {
                  const isDebit = tx.type === 'withdrawal';
                  return (
                    <div
                      key={tx.id}
                      className="rounded-2xl bg-[#180534]/75 border border-[#FDE68A]/25 hover:border-[#FDE68A]/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div
                          className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${
                            isDebit
                              ? 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                              : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                          }`}
                        >
                          <span className="font-mono font-bold text-base">
                            {isDebit ? '-' : '+'}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <p className="font-display font-bold text-sm text-white truncate">
                            {tx.title}
                          </p>
                          <p className="text-xs text-purple-200/80 mt-0.5">
                            {tx.meta ? `${tx.meta} · ` : ''}
                            <span className="font-mono tabular-nums">
                              {new Date(tx.createdAt).toLocaleString()}
                            </span>
                          </p>
                          {tx.type === 'withdrawal' && tx.taxAmount !== undefined && (
                            <p className="text-[11px] font-mono text-[#FDE68A] mt-1 tabular-nums">
                              Tax (5%): Rs. {tx.taxAmount.toLocaleString()} · Net Payout: Rs.{' '}
                              {(tx.netAmount ?? tx.amount - tx.taxAmount).toLocaleString()}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="text-right sm:shrink-0 self-end sm:self-auto">
                        <span
                          className={`font-mono font-extrabold text-base tabular-nums ${
                            isDebit ? 'text-rose-300' : 'text-emerald-300'
                          }`}
                        >
                          {isDebit ? '-' : '+'}Rs. {tx.amount.toLocaleString()}
                        </span>
                        <span className="block text-[10px] uppercase tracking-wider text-purple-200/70 font-semibold mt-0.5">
                          {tx.type.replace('_', ' ')}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW: 2. DEPOSIT HISTORY SEPARATE PAGE
  // =========================================================================
  if (currentSubpage === 'deposits') {
    return (
      <div className="space-y-6 pb-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setCurrentSubpage('hub')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#220745] hover:bg-[#2F0B5C] border border-[#FDE68A]/40 text-xs font-bold text-[#FDE68A] cursor-pointer transition-colors self-start"
          >
            <RoyalSvg kind="chevron" className="w-4 h-4 rotate-180" />
            <span>Back to Command Center</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('plans')}
            className="min-h-[40px] px-4 rounded-xl royal-btn-gold text-xs font-extrabold flex items-center gap-2 cursor-pointer self-start sm:self-auto"
          >
            <MorePngIcon name="deposits" alt="New Deposit" glow={false} className="w-5 h-5" />
            <span>New Deposit / Buy Plan</span>
          </button>
        </div>

        <SectionThumbnailBanner
          thumb="plans"
          title="Deposit History Ledger"
          subtitle="All submitted plan investment requests, bank gateways & verification receipts"
          rightSlot={
            <div className="hidden sm:flex items-center gap-3 bg-[#180534]/90 rounded-2xl border border-[#FDE68A]/40 px-4 py-2.5 shadow-lg">
              <MorePngIcon name="deposits" alt="Vault" className="w-10 h-10" />
              <div className="text-right">
                <span className="block text-[10px] text-purple-200/80 uppercase tracking-wider">
                  Total Invested
                </span>
                <span className="font-mono font-bold text-sm text-[#FDE68A] tabular-nums">
                  Rs. {currentUser.totalInvested.toLocaleString()}
                </span>
              </div>
            </div>
          }
        />

        {/* Status Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2">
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
                className={`min-h-[38px] px-4 rounded-xl text-xs font-bold transition-all cursor-pointer capitalize ${
                  depositFilter === st
                    ? 'royal-btn-gold text-[#1E073B]'
                    : 'bg-[#180534]/80 text-purple-200 hover:text-white border border-[#FDE68A]/25'
                }`}
              >
                {st} ({count})
              </button>
            );
          })}
        </div>

        {filteredDeposits.length === 0 ? (
          <div
            className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
          >
            <div className="neon-border-inner royal-glow-panel p-10 text-center flex flex-col items-center">
              <MorePngIcon name="deposits" alt="No Deposits" className="w-14 h-14 mb-3" />
              <p className="font-display font-bold text-base text-[#FDE68A]">
                No {depositFilter !== 'all' ? depositFilter : ''} deposits found
              </p>
              <p className="text-xs text-purple-200/80 mt-1 max-w-sm">
                Explore our royal VIP investment plans and submit your deposit receipt to start
                generating daily income.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('plans')}
                className="mt-4 px-5 py-2.5 rounded-xl royal-btn-gold text-xs font-bold cursor-pointer"
              >
                View Investment Plans
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            {filteredDeposits.map((dep) => (
              <div
                key={dep.id}
                className="rounded-2xl bg-[#180534]/85 border border-[#FDE68A]/30 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-4 min-w-0">
                  <button
                    type="button"
                    onClick={() => setPreviewReceipt(dep.screenshotUrl)}
                    className="relative group w-16 h-16 rounded-2xl overflow-hidden border border-[#FDE68A]/45 bg-[#250849] shrink-0 cursor-pointer shadow-md"
                    title="View Receipt Screenshot"
                  >
                    <img
                      src={sanitizeUrl(dep.screenshotUrl)}
                      alt="Deposit receipt"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-black/30 group-hover:bg-transparent flex items-center justify-center text-[#FDE68A]">
                      <RoyalSvg kind="eye" className="w-4 h-4" />
                    </div>
                  </button>

                  <div className="min-w-0 space-y-1">
                    <p className="font-display font-bold text-base text-white truncate">
                      {dep.planName}
                    </p>
                    <p className="font-mono text-sm font-bold text-[#FDE68A] tabular-nums">
                      Rs. {dep.amount.toLocaleString()} ·{' '}
                      <span className="font-sans font-semibold text-purple-200">
                        {dep.methodName}
                      </span>
                    </p>
                    {dep.transactionNote && (
                      <p className="text-xs text-purple-200/85">
                        Ref / TID: <span className="font-mono text-white">{dep.transactionNote}</span>
                      </p>
                    )}
                    <p className="text-[11px] text-purple-300/70 tabular-nums">
                      Submitted on {new Date(dep.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                  <span
                    className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold uppercase ${statusTone(
                      dep.status
                    )}`}
                  >
                    {dep.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Receipt Lightbox Modal */}
        {previewReceipt && (
          <div
            className="fixed inset-0 z-[9000] bg-[#100222]/85 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setPreviewReceipt(null)}
          >
            <div
              className="royal-glow-panel max-w-md w-full rounded-3xl p-5 space-y-3.5 border border-[#FDE68A]/50 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-base text-[#FDE68A]">
                  Deposit Payment Screenshot
                </h3>
                <button
                  type="button"
                  onClick={() => setPreviewReceipt(null)}
                  className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <RoyalSvg kind="close" className="w-4 h-4" />
                </button>
              </div>
              <div className="rounded-2xl bg-[#140328] p-2 border border-[#FDE68A]/25 max-h-[65vh] flex items-center justify-center overflow-hidden">
                <img
                  src={sanitizeUrl(previewReceipt)}
                  alt="Deposit receipt"
                  referrerPolicy="no-referrer"
                  className="max-h-[60vh] max-w-full object-contain rounded-xl"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW: 3. WITHDRAWAL HISTORY SEPARATE PAGE
  // =========================================================================
  if (currentSubpage === 'withdrawals') {
    return (
      <div className="space-y-6 pb-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setCurrentSubpage('hub')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#220745] hover:bg-[#2F0B5C] border border-[#FDE68A]/40 text-xs font-bold text-[#FDE68A] cursor-pointer transition-colors self-start"
          >
            <RoyalSvg kind="chevron" className="w-4 h-4 rotate-180" />
            <span>Back to Command Center</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('withdraw')}
            className="min-h-[40px] px-4 rounded-xl royal-btn-gold text-xs font-extrabold flex items-center gap-2 cursor-pointer self-start sm:self-auto"
          >
            <MorePngIcon name="withdrawals" alt="Request Payout" glow={false} className="w-5 h-5" />
            <span>Request New Payout</span>
          </button>
        </div>

        <SectionThumbnailBanner
          thumb="support"
          title="Withdrawal History &amp; Orders"
          subtitle="Track payout requests, bank accounts, 5% tax withholdings & live approval timestamps"
          rightSlot={
            <div className="hidden sm:flex items-center gap-3 bg-[#180534]/90 rounded-2xl border border-[#FDE68A]/40 px-4 py-2.5 shadow-lg">
              <MorePngIcon name="withdrawals" alt="Purse" className="w-10 h-10" />
              <div className="text-right">
                <span className="block text-[10px] text-purple-200/80 uppercase tracking-wider">
                  Total Paid Out
                </span>
                <span className="font-mono font-bold text-sm text-emerald-300 tabular-nums">
                  Rs. {currentUser.totalWithdrawn.toLocaleString()}
                </span>
              </div>
            </div>
          }
        />

        {/* Status Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2">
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
                className={`min-h-[38px] px-4 rounded-xl text-xs font-bold transition-all cursor-pointer capitalize ${
                  withdrawFilter === st
                    ? 'royal-btn-gold text-[#1E073B]'
                    : 'bg-[#180534]/80 text-purple-200 hover:text-white border border-[#FDE68A]/25'
                }`}
              >
                {st} ({count})
              </button>
            );
          })}
        </div>

        {filteredWithdrawals.length === 0 ? (
          <div
            className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
          >
            <div className="neon-border-inner royal-glow-panel p-10 text-center flex flex-col items-center">
              <MorePngIcon name="withdrawals" alt="No Withdrawals" className="w-14 h-14 mb-3" />
              <p className="font-display font-bold text-base text-[#FDE68A]">
                No {withdrawFilter !== 'all' ? withdrawFilter : ''} withdrawals found
              </p>
              <p className="text-xs text-purple-200/80 mt-1 max-w-sm">
                Ready to withdraw your earnings? Request payout directly to your bound EasyPaisa,
                JazzCash, or Bank account.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('withdraw')}
                className="mt-4 px-5 py-2.5 rounded-xl royal-btn-gold text-xs font-bold cursor-pointer"
              >
                Request Withdrawal
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            {filteredWithdrawals.map((wd) => {
              const isModeB = wd.taxMode === 'pay_first';
              return (
                <div
                  key={wd.id}
                  className="rounded-2xl bg-[#180534]/85 border border-[#FDE68A]/30 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <PaymentMethodBrandIcon
                      methodName={wd.methodName}
                      className="w-11 h-11 shrink-0 mt-0.5"
                    />

                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-display font-bold text-base text-white truncate">
                          {wd.methodName}
                        </p>
                        <span className="font-mono text-xs px-2.5 py-0.5 rounded-md bg-[#250849] border border-[#FDE68A]/30 text-[#FDE68A]">
                          {wd.accountNumber}
                        </span>
                        {isModeB && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-[10px] font-bold text-[#FDE68A]">
                            Advance Tax Paid
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-purple-200/90">
                        Account Holder: <strong className="text-white">{wd.holderName}</strong>
                      </p>

                      <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
                        <span className="text-purple-200/80">
                          Gross: <strong className="text-white font-mono">Rs. {wd.grossAmount.toLocaleString()}</strong>
                        </span>
                        <span className="text-purple-200/80">
                          Tax ({wd.taxPercent || 5}%):{' '}
                          <strong className="text-rose-300 font-mono">
                            Rs. {wd.taxAmount.toLocaleString()}
                          </strong>
                        </span>
                        <span className="text-[#FDE68A] font-bold">
                          Net: <strong className="font-mono">Rs. {wd.netAmount.toLocaleString()}</strong>
                        </span>
                      </div>

                      <p className="text-[11px] text-purple-300/70 tabular-nums">
                        Requested on {new Date(wd.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                    <span
                      className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold uppercase ${statusTone(
                        wd.status
                      )}`}
                    >
                      {wd.status}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW: 4. PROMO CODE SEPARATE PAGE
  // =========================================================================
  if (currentSubpage === 'promo') {
    return (
      <div className="space-y-6 pb-6">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setCurrentSubpage('hub')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#220745] hover:bg-[#2F0B5C] border border-[#FDE68A]/40 text-xs font-bold text-[#FDE68A] cursor-pointer transition-colors"
          >
            <RoyalSvg kind="chevron" className="w-4 h-4 rotate-180" />
            <span>Back to Command Center</span>
          </button>
          <span className="text-xs text-[#FDE68A] font-mono font-bold">
            Rs. {currentUser.taskRewardEarned.toLocaleString()} Gift Bonuses Claimed
          </span>
        </div>

        <SectionThumbnailBanner
          thumb="more"
          title="Promo Code &amp; Gift Center"
          subtitle="Redeem official Malika Project gift vouchers to claim instant PKR wallet cash"
        />

        {/* Big Gaming Hero Promo Card */}
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
        >
          <div className="neon-border-inner royal-glow-panel p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left">
              <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-[#5B1F96] to-[#24084A] border-2 border-[#FDE68A]/60 flex items-center justify-center shrink-0 shadow-[0_0_30px_rgba(253,230,138,0.4)]">
                <MorePngIcon name="promo" alt="Gift Voucher" className="w-16 h-16" />
              </div>
              <div className="space-y-1">
                <span className="text-[11px] uppercase tracking-widest text-[#FDE68A] font-extrabold">
                  Instant PKR Cash Gift
                </span>
                <h2 className="font-display font-bold text-2xl text-white">
                  Enter Your Gift Voucher Code
                </h2>
                <p className="text-xs sm:text-sm text-purple-200/85 max-w-lg leading-relaxed">
                  Promo codes are published inside the official Malika Project WhatsApp channel, VIP
                  guild broadcasts, and special celebratory drops.
                </p>
              </div>
            </div>

            <form onSubmit={handleRedeemPromo} className="space-y-4 max-w-xl mx-auto sm:mx-0">
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  required
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                  placeholder="ENTER PROMO CODE (E.G. ROYAL500)"
                  className="flex-1 h-14 px-5 rounded-2xl royal-gaming-input font-mono font-extrabold text-base tracking-widest uppercase text-white shadow-inner"
                />
                <button
                  type="submit"
                  disabled={redeeming || !promoInput.trim()}
                  className="min-h-[56px] px-8 rounded-2xl royal-sheen-btn royal-btn-gold text-sm font-extrabold cursor-pointer disabled:opacity-50 shrink-0 flex items-center justify-center gap-2"
                >
                  <MorePngIcon name="promo" alt="Claim" glow={false} className="w-6 h-6" />
                  <span>{redeeming ? 'Claiming...' : 'Claim Reward'}</span>
                </button>
              </div>

              {promoErr && (
                <div className="p-3.5 rounded-xl bg-rose-500/20 border border-rose-400/50 text-rose-100 text-xs font-semibold">
                  {promoErr}
                </div>
              )}
              {promoMsg && (
                <div className="p-3.5 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-100 text-xs font-semibold flex items-center gap-2">
                  <RoyalSvg kind="check" className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>{promoMsg}</span>
                </div>
              )}
            </form>

            {/* How It Works Guide */}
            <div className="grid sm:grid-cols-3 gap-3.5 pt-4 border-t border-[#FDE68A]/20">
              <div className="rounded-2xl bg-[#180534]/75 border border-[#FDE68A]/20 p-4 space-y-1">
                <span className="font-mono text-xs font-bold text-[#FDE68A]">STEP 1</span>
                <p className="text-sm font-bold text-white">Get Official Code</p>
                <p className="text-xs text-purple-200/80">
                  Follow WhatsApp updates and guild bonuses for active codes.
                </p>
              </div>
              <div className="rounded-2xl bg-[#180534]/75 border border-[#FDE68A]/20 p-4 space-y-1">
                <span className="font-mono text-xs font-bold text-[#FDE68A]">STEP 2</span>
                <p className="text-sm font-bold text-white">Enter &amp; Claim</p>
                <p className="text-xs text-purple-200/80">
                  Paste code above and tap Claim Reward instantly.
                </p>
              </div>
              <div className="rounded-2xl bg-[#180534]/75 border border-[#FDE68A]/20 p-4 space-y-1">
                <span className="font-mono text-xs font-bold text-[#FDE68A]">STEP 3</span>
                <p className="text-sm font-bold text-white">Instant Balance</p>
                <p className="text-xs text-purple-200/80">
                  Bonus is credited straight to your balance with zero waiting.
                </p>
              </div>
            </div>
          </div>
        </motion.section>

        {/* Redeemed History */}
        <section className="space-y-3">
          <h3 className="font-display font-bold text-base text-[#FDE68A]">
            Your Redeemed Gift Vouchers ({userPromoRedemptions.length})
          </h3>
          {userPromoRedemptions.length === 0 ? (
            <div className="rounded-2xl bg-[#180534]/80 border border-[#FDE68A]/20 p-8 text-center text-xs text-purple-200/80">
              You haven&apos;t redeemed any promo codes yet. Enter a code above to claim your first
              reward!
            </div>
          ) : (
            <div className="space-y-2.5">
              {userPromoRedemptions.map((tx) => (
                <div
                  key={tx.id}
                  className="rounded-2xl bg-[#180534]/85 border border-[#FDE68A]/25 p-4 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <p className="font-display font-bold text-sm text-white">{tx.title}</p>
                    <p className="text-purple-200/75 tabular-nums">
                      Redeemed on {new Date(tx.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <span className="font-mono font-bold text-base text-emerald-300 tabular-nums">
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
  // VIEW: 0. MAIN MORE HUB (Rich, Glowing & Full of Content)
  // =========================================================================
  const commandCards: {
    id: MoreSubpage | 'support' | 'admin';
    title: string;
    subtitle: string;
    badge?: string;
    icon: 'transactions' | 'deposits' | 'withdrawals' | 'promo' | 'support' | 'admin';
    accentGold?: boolean;
    onClick: () => void;
  }[] = [
    {
      id: 'transactions',
      title: 'Transaction History',
      subtitle: 'Audit ledger of credits, bonuses, plan yields & net payouts',
      badge: `${userTransactions.length} Records`,
      icon: 'transactions',
      onClick: () => setCurrentSubpage('transactions'),
    },
    {
      id: 'deposits',
      title: 'Deposit History',
      subtitle: 'Review submitted plan payment receipts, bank gateways & verification status',
      badge: `${userDeposits.length} Deposits`,
      icon: 'deposits',
      onClick: () => setCurrentSubpage('deposits'),
    },
    {
      id: 'withdrawals',
      title: 'Withdrawal History',
      subtitle: 'Track payout orders, bank accounts, 5% tax deductions & live approvals',
      badge: `${userWithdrawals.length} Orders`,
      icon: 'withdrawals',
      onClick: () => setCurrentSubpage('withdrawals'),
    },
    {
      id: 'promo',
      title: 'Promo Code & Gifts',
      subtitle: 'Redeem official Malika Project gift vouchers for instant wallet cash',
      badge: 'Gift Vouchers',
      icon: 'promo',
      accentGold: true,
      onClick: () => setCurrentSubpage('promo'),
    },
    {
      id: 'support',
      title: 'VIP Support & Live Chat',
      subtitle: 'Connect directly with our 24/7 finance desk or official WhatsApp community',
      badge: '24/7 Concierge',
      icon: 'support',
      onClick: onOpenSupport,
    },
    ...(currentUser.role === 'admin'
      ? [
          {
            id: 'admin' as const,
            title: 'Admin Command Suite',
            subtitle: 'Review deposits, approve payouts, manage plans, users, and live chats',
            badge: 'Privileged Access',
            icon: 'admin' as const,
            accentGold: true,
            onClick: () => onNavigate('admin'),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-7 pb-6">
      <SectionThumbnailBanner
        thumb="more"
        title="Command Center"
        subtitle="Manage financial logs, deposit receipts, withdrawal status, gift codes & support"
        rightSlot={
          <div className="hidden sm:flex items-center gap-3 bg-[#180534]/90 rounded-2xl border border-[#FDE68A]/45 px-4 py-2.5 shadow-lg">
            <MalikaLogoImage className="w-10 h-10" />
            <div className="text-right">
              <span className="block text-[10px] uppercase tracking-wider text-purple-200/80">
                Official Account
              </span>
              <span className="font-mono font-bold text-sm text-[#FDE68A] tabular-nums">
                {currentUser.referralCode}
              </span>
            </div>
          </div>
        }
      />

      {/* User Identity Profile Card */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
      >
        <div
          className={`neon-border-inner royal-glow-panel p-5 sm:p-7 space-y-6 ${
            ultraGlow ? 'shadow-[0_0_40px_-10px_rgba(253,230,138,0.32)]' : ''
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-center gap-4 min-w-0">
              <div className="relative shrink-0">
                <MalikaLogoImage className="w-16 h-16 sm:w-18 sm:h-18" />
                <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#2B0A59] border-2 border-[#FDE68A] flex items-center justify-center text-[10px] text-[#FDE68A]">
                  ★
                </span>
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-display font-extrabold text-xl sm:text-2xl text-white truncate">
                    {currentUser.name}
                  </h2>
                  {currentUser.role === 'admin' ? (
                    <span className="px-2.5 py-0.5 rounded-lg royal-btn-gold text-[10px] font-extrabold tracking-wider">
                      EXECUTIVE ADMIN
                    </span>
                  ) : currentUser.isTeamLeader ? (
                    <span className="px-2.5 py-0.5 rounded-lg bg-purple-600/80 border border-purple-300/50 text-[10px] font-extrabold text-white">
                      GUILD LEADER
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-lg bg-[#27074D] border border-[#FDE68A]/35 text-[10px] font-bold text-[#FDE68A]">
                      VIP MEMBER
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 text-xs text-purple-200/90 flex-wrap">
                  <span className="font-mono">{currentUser.phone}</span>
                  <span>·</span>
                  <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#190534] border border-[#FDE68A]/30">
                    <span className="text-[10px] text-purple-200/70">Invite Code:</span>
                    <span className="font-mono font-bold text-[#FDE68A]">
                      {currentUser.referralCode}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="text-[10px] font-bold text-white underline cursor-pointer ml-1"
                    >
                      {copiedCode ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>

                <p className="text-[11px] text-purple-300/70 tabular-nums">
                  Member since {new Date(currentUser.createdAt).toLocaleDateString()}
                </p>
              </div>
            </div>

            {/* Quick Profile Actions */}
            <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
              {currentUser.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="min-h-[44px] px-4 rounded-xl royal-sheen-btn royal-btn-gold text-xs font-extrabold flex items-center gap-2 cursor-pointer shadow-md"
                >
                  <MorePngIcon name="admin" alt="Admin" glow={false} className="w-5 h-5" />
                  <span>Admin Panel</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(true)}
                className="min-h-[44px] px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/50 text-rose-200 text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors"
              >
                <RoyalSvg kind="logout" className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      </motion.section>

      {/* Royal Treasury Overview Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4 flex items-center gap-3.5">
          <MorePngIcon name="withdrawals" alt="Wallet Balance" className="w-10 h-10 shrink-0" />
          <div className="min-w-0">
            <span className="block text-xs text-purple-200/80 truncate">Wallet Balance</span>
            <span className="font-mono font-bold text-lg sm:text-xl text-[#FDE68A] tabular-nums mt-0.5 block truncate">
              Rs. {currentUser.balance.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4 flex items-center gap-3.5">
          <MorePngIcon name="deposits" alt="Total Invested" className="w-10 h-10 shrink-0" />
          <div className="min-w-0">
            <span className="block text-xs text-purple-200/80 truncate">Total Invested</span>
            <span className="font-mono font-bold text-lg sm:text-xl text-white tabular-nums mt-0.5 block truncate">
              Rs. {currentUser.totalInvested.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="royal-glow-panel rounded-2xl border border-emerald-400/35 p-4 flex items-center gap-3.5">
          <MorePngIcon name="transactions" alt="Total Withdrawn" className="w-10 h-10 shrink-0" />
          <div className="min-w-0">
            <span className="block text-xs text-purple-200/80 truncate">Total Withdrawn</span>
            <span className="font-mono font-bold text-lg sm:text-xl text-emerald-300 tabular-nums mt-0.5 block truncate">
              Rs. {currentUser.totalWithdrawn.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4 flex items-center gap-3.5">
          <MorePngIcon name="promo" alt="Gift Rewards" className="w-10 h-10 shrink-0" />
          <div className="min-w-0">
            <span className="block text-xs text-purple-200/80 truncate">Gift &amp; Tasks</span>
            <span className="font-mono font-bold text-lg sm:text-xl text-[#FDE68A] tabular-nums mt-0.5 block truncate">
              Rs. {currentUser.taskRewardEarned.toLocaleString()}
            </span>
          </div>
        </div>
      </section>

      {/* Main Command Center Grid — Every option has its own custom 3D PNG icon */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-lg text-[#FDE68A]">
            Command Center Options
          </h3>
          <span className="text-xs text-purple-200/75">Tap any card to open full page</span>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          {commandCards.map((item) => (
            <motion.div
              key={item.id}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.985 }}
              className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
            >
              <button
                type="button"
                onClick={item.onClick}
                className="w-full h-full neon-border-inner royal-glow-panel p-5 text-left transition-all cursor-pointer flex items-center gap-4 group"
              >
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#401275]/90 to-[#190535] border border-[#FDE68A]/45 flex items-center justify-center shrink-0 shadow-lg group-hover:scale-105 transition-transform">
                  <MorePngIcon name={item.icon} alt={item.title} className="w-12 h-12" />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-bold text-base text-white group-hover:text-[#FDE68A] transition-colors truncate">
                      {item.title}
                    </span>
                    {item.badge && (
                      <span
                        className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold shrink-0 ${
                          item.accentGold
                            ? 'royal-btn-gold text-[#1E073B]'
                            : 'bg-[#190534] border border-[#FDE68A]/35 text-[#FDE68A]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-purple-200/85 leading-relaxed line-clamp-2">
                    {item.subtitle}
                  </p>
                </div>

                <span className="w-8 h-8 rounded-full bg-white/10 group-hover:bg-[#FDE68A]/20 flex items-center justify-center text-[#FDE68A] shrink-0 transition-colors">
                  <RoyalSvg kind="chevron" className="w-4 h-4" />
                </span>
              </button>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Security & Official Guarantee Notice */}
      <div className="rounded-2xl bg-[#180534]/70 border border-[#FDE68A]/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-purple-200/80">
        <div className="flex items-center gap-2.5">
          <RoyalSvg kind="lock" className="w-4 h-4 text-[#FDE68A] shrink-0" />
          <span>
            256-bit encrypted sessions connected to official Supabase relational database.
          </span>
        </div>
        <span className="font-mono text-[#FDE68A] font-semibold">Malika Project v4</span>
      </div>

      {/* Sign Out Confirmation Modal via Portal */}
      {typeof document !== 'undefined' &&
        showLogoutConfirm &&
        createPortal(
          <div className="fixed inset-0 z-[9000] bg-[#100222]/85 backdrop-blur-md flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              className="neon-border-wrap w-full max-w-sm shadow-[0_24px_60px_-10px_rgba(10,2,26,0.95)]"
            >
              <div className="neon-border-inner royal-glow-panel p-6 space-y-4 text-center">
                <div className="w-14 h-14 rounded-2xl bg-rose-600/20 border border-rose-400/50 flex items-center justify-center text-rose-300 mx-auto">
                  <RoyalSvg kind="logout" className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display font-bold text-lg text-white">Sign Out?</h3>
                  <p className="text-xs text-purple-200/80">
                    Are you sure you want to log out of {currentUser.name}&apos;s account?
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowLogoutConfirm(false)}
                    className="min-h-[44px] rounded-xl royal-btn-glow text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLogoutConfirm(false);
                      onLogout();
                    }}
                    className="min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-300/60 text-white text-xs font-extrabold cursor-pointer transition-colors"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            </motion.div>
          </div>,
          document.body
        )}
    </div>
  );
};
