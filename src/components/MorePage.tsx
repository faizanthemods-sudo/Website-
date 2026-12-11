import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useState } from 'react';
import { clearAndRebuildAssetCache } from '../lib/assetCache';
import { sanitizeUrl } from '../lib/imgbb';
import { redeemPromoCodeInDb } from '../lib/store';
import type { AppDatabase, AppTab, ScreenPreferences, User } from '../types';
import { MalikaLogoImage, RoyalSvg, SectionThumbnailBanner } from './RoyalIcons';

export type MoreSectionKey =
  | 'transactions'
  | 'withdrawals'
  | 'deposits'
  | 'promo'
  | 'screen';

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
  onUpdateScreenPrefs,
  onUpdateDb,
  onNavigate,
  onOpenSupport,
  onLogout,
  openPromoSignal = 0,
}) => {
  const [activeSection, setActiveSection] = useState<MoreSectionKey>('transactions');
  const [promoInput, setPromoInput] = useState('');
  const [promoMsg, setPromoMsg] = useState('');
  const [promoErr, setPromoErr] = useState('');
  const [previewReceipt, setPreviewReceipt] = useState<string | null>(null);
  const [refreshingCache, setRefreshingCache] = useState(false);
  const [cacheStatus, setCacheStatus] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(document.fullscreenElement));

  useEffect(() => {
    if (openPromoSignal > 0) {
      setActiveSection('promo');
    }
  }, [openPromoSignal]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const userTransactions = db.transactions.filter((tx) => tx.userId === currentUser.id);
  const userWithdrawals = db.withdrawals.filter((w) => w.userId === currentUser.id);
  const userDeposits = db.deposits.filter((d) => d.userId === currentUser.id);
  const userPromoRedemptions = userTransactions.filter((t) => t.type === 'promo_reward');

  const handleRedeemPromo = (e: React.FormEvent) => {
    e.preventDefault();
    setPromoErr('');
    setPromoMsg('');
    const res = redeemPromoCodeInDb(db, currentUser.id, promoInput);
    if (!res.ok) {
      setPromoErr(res.error);
      return;
    }
    onUpdateDb(res.db);
    setPromoMsg(`Promo code redeemed! +Rs. ${res.rewardAmount.toLocaleString()} credited to your wallet.`);
    setPromoInput('');
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be restricted in embedded views
    }
  };

  const handleRefreshAssetCache = async () => {
    setRefreshingCache(true);
    setCacheStatus('');
    try {
      const count = await clearAndRebuildAssetCache();
      setCacheStatus(`Cached ${count} royal images & thumbnails in browser storage.`);
    } finally {
      setRefreshingCache(false);
    }
  };

  const menuCards: {
    id: MoreSectionKey | 'support' | 'admin';
    label: string;
    subtitle: string;
    icon: 'history' | 'withdraw' | 'deposit' | 'ticket' | 'monitor' | 'support' | 'admin';
    badge?: string | number;
    accent?: 'gold' | 'emerald' | 'purple';
    onClick: () => void;
  }[] = [
    {
      id: 'transactions',
      label: 'Transaction History',
      subtitle: 'Credits & payout ledger',
      icon: 'history',
      badge: userTransactions.length,
      onClick: () => setActiveSection('transactions'),
    },
    {
      id: 'withdrawals',
      label: 'Withdrawal History',
      subtitle: 'Payout requests & status',
      icon: 'withdraw',
      badge: userWithdrawals.length,
      onClick: () => setActiveSection('withdrawals'),
    },
    {
      id: 'deposits',
      label: 'Deposit History',
      subtitle: 'Plan payments & receipts',
      icon: 'deposit',
      badge: userDeposits.length,
      onClick: () => setActiveSection('deposits'),
    },
    {
      id: 'promo',
      label: 'Promo Code',
      subtitle: 'Claim instant PKR bonus',
      icon: 'ticket',
      accent: 'gold',
      onClick: () => setActiveSection('promo'),
    },
    {
      id: 'screen',
      label: 'Screen',
      subtitle: 'Neon glow, motion & cache',
      icon: 'monitor',
      onClick: () => setActiveSection('screen'),
    },
    {
      id: 'support',
      label: 'Support',
      subtitle: 'WhatsApp & Live Chat',
      icon: 'support',
      accent: 'emerald',
      onClick: onOpenSupport,
    },
    ...(currentUser.role === 'admin'
      ? [
          {
            id: 'admin' as const,
            label: 'Admin Access',
            subtitle: 'Platform Command Suite',
            icon: 'admin' as const,
            accent: 'gold' as const,
            onClick: () => onNavigate('admin'),
          },
        ]
      : []),
  ];

  const statusTone = (status: 'pending' | 'approved' | 'rejected') => {
    if (status === 'approved') {
      return 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200';
    }
    if (status === 'rejected') {
      return 'bg-red-500/20 border-red-400/50 text-red-200';
    }
    return 'bg-amber-500/20 border-amber-400/50 text-[#FDE68A]';
  };

  return (
    <div className="space-y-6">
      <SectionThumbnailBanner
        thumb="more"
        icon="home"
        title="Command Center"
        subtitle="Transaction logs, deposit & withdrawal history, promo codes, screen controls & support"
      />

      {/* Profile Header with Official Logo & Role-Scoped Admin Access */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
      >
        <div className="neon-border-inner p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <MalikaLogoImage className="w-14 h-14 shrink-0" />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-xl font-bold text-[#FDE68A]">
                  {currentUser.name}
                </h2>
                {currentUser.role === 'admin' && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-400/20 border border-amber-400/50 text-[10px] font-bold text-[#FDE68A]">
                    ADMIN
                  </span>
                )}
                {currentUser.isTeamLeader && (
                  <span className="px-2 py-0.5 rounded-md bg-purple-500/30 border border-purple-300/40 text-[10px] font-bold text-purple-100">
                    LEADER
                  </span>
                )}
              </div>
              <p className="text-xs text-purple-200 tabular-nums mt-0.5">
                {currentUser.phone} · Code{' '}
                <span className="font-mono text-[#FDE68A] font-semibold">
                  {currentUser.referralCode}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {currentUser.role === 'admin' && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="h-10 px-4 rounded-xl royal-btn-gold text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                <RoyalSvg kind="admin" className="w-4 h-4" />
                <span>Admin Access</span>
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              className="h-10 px-4 rounded-xl border border-red-400/50 bg-red-500/20 text-red-100 text-xs font-semibold flex items-center gap-2 hover:bg-red-500/30 cursor-pointer transition-colors"
            >
              <RoyalSvg kind="logout" className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </motion.section>

      {/* Financial Lifetime Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="royal-glass-card rounded-2xl p-4">
          <span className="block text-xs text-purple-200">Wallet Balance</span>
          <span className="font-mono font-bold text-lg text-[#FDE68A] tabular-nums">
            Rs. {currentUser.balance.toLocaleString()}
          </span>
        </div>
        <div className="royal-glass-card rounded-2xl p-4">
          <span className="block text-xs text-purple-200">Total Invested</span>
          <span className="font-mono font-bold text-lg text-white tabular-nums">
            Rs. {currentUser.totalInvested.toLocaleString()}
          </span>
        </div>
        <div className="royal-glass-card rounded-2xl p-4">
          <span className="block text-xs text-purple-200">Total Withdrawn</span>
          <span className="font-mono font-bold text-lg text-emerald-300 tabular-nums">
            Rs. {currentUser.totalWithdrawn.toLocaleString()}
          </span>
        </div>
        <div className="royal-glass-card rounded-2xl p-4">
          <span className="block text-xs text-purple-200">Task &amp; Promo Rewards</span>
          <span className="font-mono font-bold text-lg text-[#FDE68A] tabular-nums">
            Rs. {currentUser.taskRewardEarned.toLocaleString()}
          </span>
        </div>
      </div>

      {/* Animated Neon-Bordered Command Grid with Icons for Every Option */}
      <section className="space-y-3">
        <h3 className="font-display text-base font-bold text-[#FDE68A]">
          More Options
        </h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {menuCards.map((item) => {
            const isSelected = activeSection === item.id;
            return (
              <motion.div
                key={item.id}
                whileHover={{ y: -2, scale: 1.01 }}
                whileTap={{ scale: 0.985 }}
                className={`neon-border-wrap ${
                  screenPrefs.neonBorders && (isSelected || item.accent === 'gold')
                    ? ''
                    : 'neon-border-static'
                }`}
              >
                <button
                  type="button"
                  onClick={item.onClick}
                  className={`neon-border-inner w-full p-4 flex items-center gap-3.5 text-left cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-[#461384]/90 ring-1 ring-[#FDE68A]/70'
                      : 'hover:bg-[#3A1070]/85'
                  }`}
                >
                  <span
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
                      item.accent === 'gold'
                        ? 'royal-gold-gradient text-[#240845] border-[#FEF3C7]/70'
                        : item.accent === 'emerald'
                        ? 'bg-emerald-600/85 text-white border-emerald-300/50'
                        : 'bg-[#6B21A8]/80 text-[#FDE68A] border-[#FDE68A]/40'
                    }`}
                  >
                    <RoyalSvg kind={item.icon} className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-white truncate">
                      {item.label}
                    </span>
                    <span className="block text-xs text-purple-200/85 truncate mt-0.5">
                      {item.subtitle}
                    </span>
                  </div>
                  {item.badge !== undefined && (
                    <span className="px-2 py-0.5 rounded-lg bg-[#1B0738]/80 border border-[#FDE68A]/35 text-[11px] font-mono font-bold text-[#FDE68A] tabular-nums">
                      {item.badge}
                    </span>
                  )}
                  <RoyalSvg kind="chevron" className="w-4 h-4 text-[#FDE68A]/80 shrink-0" />
                </button>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* Active Detail Panel */}
      <AnimatePresence mode="wait">
        {activeSection === 'transactions' && (
          <motion.section
            key="transactions"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22 }}
            className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-[#6B21A8]/80 border border-[#FDE68A]/40 text-[#FDE68A] flex items-center justify-center">
                <RoyalSvg kind="history" className="w-4 h-4" />
              </span>
              <div>
                <h2 className="font-display font-bold text-lg text-[#FDE68A]">
                  Transaction History
                </h2>
                <p className="text-xs text-purple-200/85">
                  Complete credit &amp; debit ledger including payout tax breakdowns
                </p>
              </div>
            </div>

            {userTransactions.length === 0 ? (
              <p className="text-xs text-purple-200/80 py-8 text-center">
                No transactions recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-[#FDE68A]/15">
                {userTransactions.map((tx) => {
                  const isDebit = tx.type === 'withdrawal';
                  return (
                    <div key={tx.id} className="py-3.5 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{tx.title}</p>
                        <p className="text-xs text-purple-200/80 mt-0.5">
                          {tx.meta ? `${tx.meta} · ` : ''}
                          {new Date(tx.createdAt).toLocaleString()}
                        </p>
                        {tx.type === 'withdrawal' && tx.taxAmount !== undefined && (
                          <p className="text-xs font-mono text-[#FDE68A] mt-1 tabular-nums">
                            Tax Deducted: Rs. {tx.taxAmount.toLocaleString()} · Net Payout: Rs.{' '}
                            {(tx.netAmount ?? tx.amount - tx.taxAmount).toLocaleString()}
                          </p>
                        )}
                      </div>
                      <span
                        className={`font-mono text-sm font-bold tabular-nums whitespace-nowrap ${
                          isDebit ? 'text-red-300' : 'text-emerald-300'
                        }`}
                      >
                        {isDebit ? '-' : '+'}Rs. {tx.amount.toLocaleString()}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </motion.section>
        )}

        {activeSection === 'withdrawals' && (
          <motion.section
            key="withdrawals"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22 }}
            className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-xl bg-[#6B21A8]/80 border border-[#FDE68A]/40 text-[#FDE68A] flex items-center justify-center">
                  <RoyalSvg kind="withdraw" className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="font-display font-bold text-lg text-[#FDE68A]">
                    Withdrawal History
                  </h2>
                  <p className="text-xs text-purple-200/85">
                    Every payout request with live approval status
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('withdraw')}
                className="px-3.5 py-2 rounded-xl royal-btn-gold text-xs font-bold cursor-pointer"
              >
                New Withdraw
              </button>
            </div>

            {userWithdrawals.length === 0 ? (
              <p className="text-xs text-purple-200/80 py-8 text-center">
                No withdrawal requests submitted yet.
              </p>
            ) : (
              <div className="space-y-3">
                {userWithdrawals.map((wd) => (
                  <div
                    key={wd.id}
                    className="rounded-2xl bg-[#1B0738]/70 border border-[#FDE68A]/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 text-xs">
                      <p className="text-sm font-bold text-white">
                        {wd.methodName} · <span className="font-mono">{wd.accountNumber}</span>
                      </p>
                      <p className="text-purple-200/85">Holder: {wd.holderName}</p>
                      <p className="font-mono text-[#FDE68A] tabular-nums">
                        Requested Rs. {wd.grossAmount.toLocaleString()} · Net Payout Rs.{' '}
                        {wd.netAmount.toLocaleString()}
                      </p>
                      <p className="text-purple-300/75">
                        {new Date(wd.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-lg border text-xs font-bold uppercase self-start sm:self-center ${statusTone(
                        wd.status
                      )}`}
                    >
                      {wd.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </motion.section>
        )}

        {activeSection === 'deposits' && (
          <motion.section
            key="deposits"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22 }}
            className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-xl bg-[#6B21A8]/80 border border-[#FDE68A]/40 text-[#FDE68A] flex items-center justify-center">
                  <RoyalSvg kind="deposit" className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="font-display font-bold text-lg text-[#FDE68A]">
                    Deposit History
                  </h2>
                  <p className="text-xs text-purple-200/85">
                    Submitted plan payments and verification receipts
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('plans')}
                className="px-3.5 py-2 rounded-xl royal-btn-glow text-xs font-bold cursor-pointer"
              >
                Open Plans
              </button>
            </div>

            {userDeposits.length === 0 ? (
              <p className="text-xs text-purple-200/80 py-8 text-center">
                No deposits submitted yet.
              </p>
            ) : (
              <div className="space-y-3">
                {userDeposits.map((dep) => (
                  <div
                    key={dep.id}
                    className="rounded-2xl bg-[#1B0738]/70 border border-[#FDE68A]/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5">
                      <button
                        type="button"
                        onClick={() => setPreviewReceipt(dep.screenshotUrl)}
                        className="w-14 h-14 rounded-xl overflow-hidden border border-[#FDE68A]/40 shrink-0 cursor-pointer"
                      >
                        <img
                          src={sanitizeUrl(dep.screenshotUrl)}
                          alt="Deposit receipt"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </button>
                      <div className="space-y-0.5 text-xs">
                        <p className="text-sm font-bold text-white">{dep.planName}</p>
                        <p className="font-mono text-[#FDE68A] font-semibold tabular-nums">
                          Rs. {dep.amount.toLocaleString()} · {dep.methodName}
                        </p>
                        {dep.transactionNote && (
                          <p className="text-purple-200/85">Ref: {dep.transactionNote}</p>
                        )}
                        <p className="text-purple-300/75">
                          {new Date(dep.createdAt).toLocaleString()}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-lg border text-xs font-bold uppercase self-start sm:self-center ${statusTone(
                        dep.status
                      )}`}
                    >
                      {dep.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </motion.section>
        )}

        {activeSection === 'promo' && (
          <motion.section
            key="promo"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22 }}
            className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
          >
            <div className="neon-border-inner p-5 sm:p-6 space-y-5">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl royal-gold-gradient text-[#240845] flex items-center justify-center shrink-0">
                  <RoyalSvg kind="ticket" className="w-5 h-5" />
                </span>
                <div>
                  <h2 className="font-display font-bold text-lg text-[#FDE68A]">
                    Redeem Promo Code
                  </h2>
                  <p className="text-xs text-purple-200/85">
                    Enter an official Malika Project gift code to claim instant PKR wallet rewards
                  </p>
                </div>
              </div>

              <form onSubmit={handleRedeemPromo} className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  required
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                  placeholder="Enter Promo Code (e.g. ROYAL500)"
                  className="flex-1 h-12 px-4 rounded-xl royal-gaming-input font-mono text-sm font-bold uppercase tracking-wider"
                />
                <button
                  type="submit"
                  className="h-12 px-7 rounded-xl royal-btn-gold text-sm font-bold cursor-pointer shrink-0"
                >
                  Claim Reward
                </button>
              </form>

              {promoErr && (
                <div className="p-3.5 rounded-xl bg-red-500/20 border border-red-400/50 text-red-100 text-xs font-medium">
                  {promoErr}
                </div>
              )}
              {promoMsg && (
                <div className="p-3.5 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-100 text-xs font-medium">
                  {promoMsg}
                </div>
              )}

              <div className="pt-3 border-t border-[#FDE68A]/15 space-y-2.5">
                <h3 className="text-xs font-bold text-[#FDE68A] uppercase tracking-wider">
                  Your Redeemed Promo Rewards
                </h3>
                {userPromoRedemptions.length === 0 ? (
                  <p className="text-xs text-purple-200/80">
                    You haven&apos;t redeemed a promo code yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[#FDE68A]/10">
                    {userPromoRedemptions.map((tx) => (
                      <div key={tx.id} className="py-2.5 flex items-center justify-between text-xs">
                        <div>
                          <p className="font-semibold text-white">{tx.title}</p>
                          <p className="text-purple-200/75">
                            {new Date(tx.createdAt).toLocaleString()}
                          </p>
                        </div>
                        <span className="font-mono font-bold text-emerald-300 tabular-nums">
                          +Rs. {tx.amount.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </motion.section>
        )}

        {activeSection === 'screen' && (
          <motion.section
            key="screen"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22 }}
            className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-[#6B21A8]/80 border border-[#FDE68A]/40 text-[#FDE68A] flex items-center justify-center shrink-0">
                <RoyalSvg kind="monitor" className="w-5 h-5" />
              </span>
              <div>
                <h2 className="font-display font-bold text-lg text-[#FDE68A]">
                  Screen &amp; Visual Preferences
                </h2>
                <p className="text-xs text-purple-200/85">
                  Customize animated borders, background motion, glow intensity &amp; local image cache
                </p>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateScreenPrefs({
                    ...screenPrefs,
                    neonBorders: !screenPrefs.neonBorders,
                  })
                }
                className="rounded-2xl bg-[#1B0738]/75 border border-[#FDE68A]/30 p-4 flex items-center justify-between text-left cursor-pointer hover:border-[#FDE68A]/70 transition-colors"
              >
                <div>
                  <span className="block text-sm font-bold text-white">Animated Neon Borders</span>
                  <span className="block text-xs text-purple-200/80 mt-0.5">
                    Rotating gold &amp; amethyst edge lines
                  </span>
                </div>
                <span
                  className={`px-3 py-1 rounded-lg text-xs font-bold ${
                    screenPrefs.neonBorders
                      ? 'royal-btn-gold'
                      : 'bg-white/10 text-purple-200'
                  }`}
                >
                  {screenPrefs.neonBorders ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onUpdateScreenPrefs({
                    ...screenPrefs,
                    highMotion: !screenPrefs.highMotion,
                  })
                }
                className="rounded-2xl bg-[#1B0738]/75 border border-[#FDE68A]/30 p-4 flex items-center justify-between text-left cursor-pointer hover:border-[#FDE68A]/70 transition-colors"
              >
                <div>
                  <span className="block text-sm font-bold text-white">Backdrop Ambient Motion</span>
                  <span className="block text-xs text-purple-200/80 mt-0.5">
                    Floating royal crest &amp; aurora shimmer
                  </span>
                </div>
                <span
                  className={`px-3 py-1 rounded-lg text-xs font-bold ${
                    screenPrefs.highMotion
                      ? 'royal-btn-gold'
                      : 'bg-white/10 text-purple-200'
                  }`}
                >
                  {screenPrefs.highMotion ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onUpdateScreenPrefs({
                    ...screenPrefs,
                    glowIntensity: screenPrefs.glowIntensity === 'ultra' ? 'standard' : 'ultra',
                  })
                }
                className="rounded-2xl bg-[#1B0738]/75 border border-[#FDE68A]/30 p-4 flex items-center justify-between text-left cursor-pointer hover:border-[#FDE68A]/70 transition-colors"
              >
                <div>
                  <span className="block text-sm font-bold text-white">Gaming Aura Glow</span>
                  <span className="block text-xs text-purple-200/80 mt-0.5">
                    Adjust background nebula luminance
                  </span>
                </div>
                <span className="px-3 py-1 rounded-lg text-xs font-bold royal-btn-glow uppercase">
                  {screenPrefs.glowIntensity}
                </span>
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="rounded-2xl bg-[#1B0738]/75 border border-[#FDE68A]/30 p-4 flex items-center justify-between text-left cursor-pointer hover:border-[#FDE68A]/70 transition-colors"
              >
                <div>
                  <span className="block text-sm font-bold text-white">Fullscreen View</span>
                  <span className="block text-xs text-purple-200/80 mt-0.5">
                    Immersive edge-to-edge gaming display
                  </span>
                </div>
                <span className="px-3 py-1 rounded-lg text-xs font-bold bg-white/10 text-[#FDE68A] border border-[#FDE68A]/30">
                  {isFullscreen ? 'EXIT' : 'ENTER'}
                </span>
              </button>
            </div>

            <div className="pt-3 border-t border-[#FDE68A]/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-white">Local Browser Image Cache</p>
                <p className="text-xs text-purple-200/80">
                  Icons, logos, and thumbnails are saved directly on your device for fast loading.
                </p>
              </div>
              <button
                type="button"
                disabled={refreshingCache}
                onClick={handleRefreshAssetCache}
                className="h-10 px-4 rounded-xl royal-btn-glow text-xs font-semibold cursor-pointer disabled:opacity-60 shrink-0"
              >
                {refreshingCache ? 'Refreshing Cache...' : 'Refresh Local Cache'}
              </button>
            </div>

            {cacheStatus && (
              <p className="text-xs font-medium text-emerald-300">{cacheStatus}</p>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      {/* Deposit Receipt Modal */}
      {previewReceipt && (
        <div className="fixed inset-0 z-50 bg-[#120426]/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="royal-glass-card max-w-md w-full rounded-3xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-[#FDE68A]">
                Deposit Receipt Screenshot
              </h3>
              <button
                type="button"
                onClick={() => setPreviewReceipt(null)}
                className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center cursor-pointer"
                aria-label="Close receipt preview"
              >
                <RoyalSvg kind="close" className="w-4 h-4" />
              </button>
            </div>
            <img
              src={sanitizeUrl(previewReceipt)}
              alt="Deposit receipt"
              referrerPolicy="no-referrer"
              className="w-full max-h-[65vh] object-contain rounded-2xl bg-[#160530]/60"
            />
          </div>
        </div>
      )}
    </div>
  );
};
