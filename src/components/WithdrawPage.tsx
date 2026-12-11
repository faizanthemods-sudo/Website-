import { motion } from 'motion/react';
import React, { useState } from 'react';
import { generateId } from '../lib/store';
import type { AppDatabase, AppTab, ScreenPreferences, User } from '../types';
import { AiIconImage, RoyalSvg } from './RoyalIcons';

interface WithdrawPageProps {
  db: AppDatabase;
  currentUser: User;
  screenPrefs: ScreenPreferences;
  onUpdateDb: (next: AppDatabase) => void;
  onNavigate: (tab: AppTab) => void;
}

export const WithdrawPage: React.FC<WithdrawPageProps> = ({
  db,
  currentUser,
  screenPrefs,
  onUpdateDb,
  onNavigate,
}) => {
  const [editingBind, setEditingBind] = useState(false);
  const [methodName, setMethodName] = useState(currentUser.boundMethodName || 'JazzCash');
  const [accountNumber, setAccountNumber] = useState(currentUser.boundAccountNumber || '');
  const [holderName, setHolderName] = useState(currentUser.boundHolderName || '');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const activePlans = db.userPlans.filter(
    (up) => up.userId === currentUser.id && up.status === 'active'
  );
  const hasActivePlan = activePlans.length > 0;
  const isMethodBound = Boolean(
    currentUser.boundMethodName && currentUser.boundAccountNumber && currentUser.boundHolderName
  );

  const handleBindAccount = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!methodName.trim() || accountNumber.trim().length < 6 || holderName.trim().length < 2) {
      setError('Please enter valid payout method, account number, and account holder name.');
      return;
    }
    const nextUsers = db.users.map((u) =>
      u.id === currentUser.id
        ? {
            ...u,
            boundMethodName: methodName.trim(),
            boundAccountNumber: accountNumber.trim(),
            boundHolderName: holderName.trim(),
          }
        : u
    );
    onUpdateDb({ ...db, users: nextUsers });
    setEditingBind(false);
    setSuccess('Withdrawal payout method bound successfully.');
  };

  const handleWithdrawSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!hasActivePlan) {
      setError('An active investment plan is mandatory before requesting a withdrawal.');
      return;
    }
    if (!isMethodBound) {
      setError('Please bind your withdrawal method first.');
      return;
    }

    const reqAmount = Math.floor(Number(amount));
    if (!Number.isFinite(reqAmount) || reqAmount <= 0) {
      setError('Enter a valid withdrawal amount.');
      return;
    }
    if (reqAmount < db.settings.minWithdrawal) {
      setError(`Minimum withdrawal amount is Rs. ${db.settings.minWithdrawal.toLocaleString()}.`);
      return;
    }
    if (reqAmount > currentUser.balance) {
      setError('Insufficient wallet balance.');
      return;
    }

    // Tax is computed silently and stored for Transaction History only (never displayed on the Withdrawal page)
    const taxPercent = db.settings.withdrawalTaxPercent;
    const taxAmount = Math.round((reqAmount * taxPercent) / 100);
    const netAmount = Math.max(0, reqAmount - taxAmount);

    const nextUsers = db.users.map((u) =>
      u.id === currentUser.id
        ? {
            ...u,
            balance: u.balance - reqAmount,
          }
        : u
    );

    const reqId = generateId();
    const nextDb: AppDatabase = {
      ...db,
      users: nextUsers,
      withdrawals: [
        {
          id: reqId,
          userId: currentUser.id,
          userName: currentUser.name,
          userPhone: currentUser.phone,
          methodName: currentUser.boundMethodName!,
          accountNumber: currentUser.boundAccountNumber!,
          holderName: currentUser.boundHolderName!,
          grossAmount: reqAmount,
          taxPercent,
          taxAmount,
          netAmount,
          status: 'pending',
          createdAt: new Date().toISOString(),
        },
        ...db.withdrawals,
      ],
      transactions: [
        {
          id: generateId(),
          userId: currentUser.id,
          type: 'withdrawal',
          title: `Withdrawal via ${currentUser.boundMethodName}`,
          amount: reqAmount,
          taxAmount,
          netAmount,
          meta: `Pending · ${currentUser.boundAccountNumber}`,
          createdAt: new Date().toISOString(),
        },
        ...db.transactions,
      ],
    };

    onUpdateDb(nextDb);
    setAmount('');
    setSuccess(
      `Withdrawal request of Rs. ${reqAmount.toLocaleString()} submitted! Track status in More -> Withdrawal History.`
    );
  };

  return (
    <div className="space-y-6">
      <div className="royal-velvet-card rounded-3xl p-5 sm:p-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <AiIconImage name="withdraw" alt="Withdraw" className="w-12 h-12 shrink-0" />
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#FDE68A]">
              Withdraw Funds
            </h1>
            <p className="text-xs sm:text-sm text-purple-100/90 tabular-nums mt-0.5">
              Available Balance: Rs. {currentUser.balance.toLocaleString()} · Minimum Rs.{' '}
              {db.settings.minWithdrawal.toLocaleString()}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="px-4 py-2 rounded-xl royal-btn-glow text-xs font-semibold cursor-pointer shrink-0"
        >
          Back
        </button>
      </div>

      {!hasActivePlan && (
        <div className="rounded-3xl bg-amber-500/15 border border-amber-400/50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display font-bold text-base text-[#FDE68A]">
              Active Investment Plan Required
            </h2>
            <p className="text-xs text-purple-100/90 mt-1">
              You need at least one active investment plan in your portfolio before making a withdrawal.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('plans')}
            className="px-5 py-2.5 rounded-xl royal-btn-gold text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            View Plans
          </button>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-2xl bg-red-500/20 border border-red-400/60 text-red-100 text-sm font-medium">
          {error}
        </div>
      )}
      {success && (
        <div className="p-4 rounded-2xl bg-emerald-500/20 border border-emerald-400/60 text-emerald-100 text-sm font-medium">
          {success}
        </div>
      )}

      {/* Bound Account Card */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
      >
        <div className="neon-border-inner p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="font-display font-bold text-base text-[#FDE68A] flex items-center gap-2">
              <RoyalSvg kind="withdraw" className="w-4 h-4 text-[#FDE68A]" />
              <span>Bound Payout Account</span>
            </h2>
            {isMethodBound && !editingBind && (
              <button
                type="button"
                onClick={() => setEditingBind(true)}
                className="text-xs font-semibold text-[#FDE68A] hover:underline cursor-pointer"
              >
                Change Account
              </button>
            )}
          </div>

          {!isMethodBound || editingBind ? (
            <form onSubmit={handleBindAccount} className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                  Payout Method
                </label>
                <select
                  value={methodName}
                  onChange={(e) => setMethodName(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl royal-gaming-input text-sm"
                >
                  <option value="JazzCash">JazzCash</option>
                  <option value="Easypaisa">Easypaisa</option>
                  <option value="SadaPay">SadaPay</option>
                  <option value="NayaPay">NayaPay</option>
                  <option value="Bank Account">Bank Account</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                  Account Number
                </label>
                <input
                  type="text"
                  required
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="03001234567"
                  className="w-full h-11 px-3 rounded-xl royal-gaming-input text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                  Account Holder Name
                </label>
                <input
                  type="text"
                  required
                  value={holderName}
                  onChange={(e) => setHolderName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full h-11 px-3 rounded-xl royal-gaming-input text-sm"
                />
              </div>
              <div className="sm:col-span-3 flex gap-2 justify-end pt-1">
                {editingBind && (
                  <button
                    type="button"
                    onClick={() => setEditingBind(false)}
                    className="px-4 h-10 rounded-xl border border-[#FDE68A]/35 text-xs font-semibold text-purple-100 hover:bg-white/10 cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  className="px-5 h-10 rounded-xl royal-btn-gold text-xs font-bold cursor-pointer"
                >
                  Bind Payout Method
                </button>
              </div>
            </form>
          ) : (
            <div className="rounded-2xl bg-[#1B0738]/70 border border-[#FDE68A]/30 p-4 grid sm:grid-cols-3 gap-3 text-sm">
              <div>
                <span className="block text-xs text-purple-200">Method</span>
                <span className="font-bold text-white">{currentUser.boundMethodName}</span>
              </div>
              <div>
                <span className="block text-xs text-purple-200">Account Number</span>
                <span className="font-mono font-bold text-[#FDE68A] tabular-nums">
                  {currentUser.boundAccountNumber}
                </span>
              </div>
              <div>
                <span className="block text-xs text-purple-200">Account Holder</span>
                <span className="font-bold text-white">{currentUser.boundHolderName}</span>
              </div>
            </div>
          )}
        </div>
      </motion.section>

      {/* Withdrawal Form (Intentionally shows zero tax text on this page) */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.05 }}
        className="royal-glass-card rounded-3xl p-5 sm:p-6"
      >
        <h2 className="font-display font-bold text-base text-[#FDE68A] mb-4">
          Request Withdrawal
        </h2>

        <form onSubmit={handleWithdrawSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-purple-100 mb-1.5">
              Amount to Withdraw (PKR)
            </label>
            <input
              type="number"
              min={db.settings.minWithdrawal}
              step="1"
              required
              disabled={!hasActivePlan || !isMethodBound}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={`Minimum Rs. ${db.settings.minWithdrawal}`}
              className="w-full h-12 px-4 rounded-xl royal-gaming-input font-mono text-base font-bold tabular-nums disabled:opacity-50"
            />
          </div>

          <button
            type="submit"
            disabled={!hasActivePlan || !isMethodBound}
            className="w-full h-12 rounded-xl royal-btn-gold font-bold text-sm disabled:opacity-50 cursor-pointer"
          >
            Submit Withdrawal Request
          </button>
        </form>

        {/* Withdrawal Rules Below Form */}
        <div className="mt-6 pt-5 border-t border-[#FDE68A]/20">
          <h3 className="font-display font-bold text-sm text-[#FDE68A] mb-2.5 flex items-center gap-2">
            <RoyalSvg kind="lock" className="w-4 h-4 text-[#FDE68A]" />
            <span>Withdrawal Rules</span>
          </h3>
          <ul className="space-y-2 text-xs text-purple-100/90">
            {db.settings.withdrawalRules.map((rule, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="font-mono font-bold text-[#FDE68A]">{idx + 1}.</span>
                <span>{rule}</span>
              </li>
            ))}
          </ul>
        </div>
      </motion.section>
    </div>
  );
};
