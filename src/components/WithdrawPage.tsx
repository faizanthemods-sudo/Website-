import { AnimatePresence, motion } from 'motion/react';
import React, { useState } from 'react';
import { sanitizeUrl, uploadImageToImgBB } from '../lib/imgbb';
import { generateId } from '../lib/store';
import type { AppDatabase, AppTab, ScreenPreferences, User } from '../types';
import { AiIconImage, PaymentMethodBrandIcon, RoyalSvg } from './RoyalIcons';
import { showToast } from './ToastPortal';

interface WithdrawPageProps {
  db: AppDatabase;
  currentUser: User;
  screenPrefs: ScreenPreferences;
  onUpdateDb: (next: AppDatabase) => void;
  onNavigate: (tab: AppTab) => void;
}

const POPULAR_METHODS = ['JazzCash', 'Easypaisa', 'SadaPay', 'NayaPay', 'Bank Account'] as const;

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

  // Mode B: Advance Tax Payment Modal state
  const [showTaxModal, setShowTaxModal] = useState(false);
  const [taxScreenshotFile, setTaxScreenshotFile] = useState<File | null>(null);
  const [taxScreenshotPreview, setTaxScreenshotPreview] = useState<string>('');
  const [taxScreenshotUrl, setTaxScreenshotUrl] = useState<string>('');
  const [taxTxNote, setTaxTxNote] = useState('');
  const [uploadingTaxProof, setUploadingTaxProof] = useState(false);
  const [copiedTaxAcc, setCopiedTaxAcc] = useState(false);

  const activePlans = db.userPlans.filter(
    (up) => up.userId === currentUser.id && up.status === 'active'
  );
  const hasActivePlan = activePlans.length > 0;
  const isMethodBound = Boolean(
    currentUser.boundMethodName && currentUser.boundAccountNumber && currentUser.boundHolderName
  );

  const isPayFirstTaxMode = db.settings.withdrawalTaxMode === 'pay_first';
  const taxPercent = db.settings.withdrawalTaxPercent || 5;

  const currentReqAmount = Math.floor(Number(amount)) || 0;
  const computedTaxAmount = Math.round((currentReqAmount * taxPercent) / 100);

  const handleBindAccount = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!methodName.trim() || accountNumber.trim().length < 6 || holderName.trim().length < 2) {
      const msg = 'Please enter valid payout method, account number, and account holder name.';
      setError(msg);
      showToast({ type: 'error', title: 'Invalid Payout Details', message: msg });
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
    const bindMsg = 'Withdrawal payout method bound successfully.';
    setSuccess(bindMsg);
    showToast({ type: 'success', title: 'Payout Account Bound', message: bindMsg });
  };

  const handleWithdrawInitiate = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!hasActivePlan) {
      const msg = 'An active investment plan is mandatory before requesting a withdrawal.';
      setError(msg);
      showToast({ type: 'error', title: 'Active Plan Required', message: msg });
      return;
    }
    if (!isMethodBound) {
      const msg = 'Please bind your withdrawal method first.';
      setError(msg);
      showToast({ type: 'error', title: 'Payout Account Required', message: msg });
      return;
    }

    const reqAmount = Math.floor(Number(amount));
    if (!Number.isFinite(reqAmount) || reqAmount <= 0) {
      const msg = 'Enter a valid withdrawal amount.';
      setError(msg);
      showToast({ type: 'error', title: 'Invalid Amount', message: msg });
      return;
    }
    if (reqAmount < db.settings.minWithdrawal) {
      const msg = `Minimum withdrawal amount is Rs. ${db.settings.minWithdrawal.toLocaleString()}.`;
      setError(msg);
      showToast({ type: 'error', title: 'Below Minimum', message: msg });
      return;
    }
    if (reqAmount > currentUser.balance) {
      const msg = 'Insufficient wallet balance.';
      setError(msg);
      showToast({ type: 'error', title: 'Insufficient Balance', message: msg });
      return;
    }

    // MODE B: User must pay tax first -> Open Tax Payment Modal
    if (isPayFirstTaxMode) {
      setTaxScreenshotFile(null);
      setTaxScreenshotPreview('');
      setTaxScreenshotUrl('');
      setTaxTxNote('');
      setShowTaxModal(true);
      return;
    }

    // MODE A: Tax is deducted silently from user amount (User does NOT see tax while requesting)
    executeWithdrawal({
      reqAmount,
      taxMode: 'deduct_from_amount',
    });
  };

  const executeWithdrawal = (params: {
    reqAmount: number;
    taxMode: 'deduct_from_amount' | 'pay_first';
    taxScreenshotUrl?: string;
    taxTxNote?: string;
  }) => {
    const { reqAmount, taxMode, taxScreenshotUrl: proofUrl, taxTxNote: note } = params;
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
          taxMode,
          taxPaymentScreenshotUrl: proofUrl,
          taxTransactionNote: note,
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
          meta: `Pending · ${currentUser.boundAccountNumber}${
            taxMode === 'pay_first' ? ' · Advance Tax Submitted' : ''
          }`,
          createdAt: new Date().toISOString(),
        },
        ...db.transactions,
      ],
    };

    onUpdateDb(nextDb);
    setAmount('');
    setShowTaxModal(false);

    const okMsg =
      taxMode === 'pay_first'
        ? `Withdrawal of Rs. ${reqAmount.toLocaleString()} & Advance Tax proof submitted! Track status in More -> Withdrawal History.`
        : `Withdrawal request of Rs. ${reqAmount.toLocaleString()} submitted! Track status in More -> Withdrawal History.`;

    setSuccess(okMsg);
    showToast({
      type: 'success',
      title: 'Withdrawal Requested',
      message: okMsg,
    });
  };

  const handleTaxFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setTaxScreenshotFile(file);
    const localUrl = URL.createObjectURL(file);
    setTaxScreenshotPreview(localUrl);

    setUploadingTaxProof(true);
    try {
      const res = await uploadImageToImgBB(file, db.settings.imgbbApiKey);
      setTaxScreenshotUrl(res.url);
      showToast({
        type: 'success',
        title: 'Tax Receipt Uploaded',
        message: 'Payment proof uploaded successfully.',
      });
    } catch {
      showToast({
        type: 'error',
        title: 'Upload Failed',
        message: 'Could not upload screenshot. Please try again.',
      });
    } finally {
      setUploadingTaxProof(false);
    }
  };

  const handleConfirmTaxAndSubmit = () => {
    if (!taxScreenshotUrl) {
      showToast({
        type: 'error',
        title: 'Proof Required',
        message: 'Please upload tax payment screenshot before submitting.',
      });
      return;
    }

    executeWithdrawal({
      reqAmount: currentReqAmount,
      taxMode: 'pay_first',
      taxScreenshotUrl,
      taxTxNote: taxTxNote.trim(),
    });
  };

  const copyTaxAccount = (text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedTaxAcc(true);
    setTimeout(() => setCopiedTaxAcc(false), 2000);
    showToast({
      type: 'success',
      title: 'Copied to Clipboard',
      message: `Account number ${text} copied.`,
    });
  };

  const presetAmounts = [500, 1000, 2000, 5000];

  return (
    <div className="space-y-6 pb-20">
      {/* 1. Header Banner & Balance Bar */}
      <div className="relative overflow-hidden rounded-3xl p-5 sm:p-6 bg-gradient-to-r from-[#20063F] via-[#2D0B58] to-[#17042F] border border-[#FDE68A]/35 shadow-[0_8px_32px_rgba(15,2,30,0.85)]">
        {/* Ambient background glows */}
        <div className="absolute top-0 right-0 w-64 h-64 bg-amber-400/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-10 w-48 h-48 bg-purple-600/15 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="relative">
              <AiIconImage name="withdraw" alt="Withdraw" className="w-13 h-13 shrink-0" />
              <div className="absolute -inset-1 rounded-2xl bg-amber-400/25 blur-sm -z-10" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-300/40 text-[10px] font-bold text-[#FDE68A] uppercase tracking-wider mb-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Fast Payout Desk
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-black text-[#FDE68A] drop-shadow-sm">
                Withdraw Funds
              </h1>
              <p className="text-xs text-purple-200/90 font-medium">
                Submit withdrawal request to your verified mobile wallet or bank
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="px-4 py-2 rounded-xl royal-btn-glow text-xs font-bold cursor-pointer shrink-0 transition-transform active:scale-95"
          >
            Back
          </button>
        </div>

        {/* Metric Cards Grid */}
        <div className="relative z-10 grid grid-cols-3 gap-2.5 sm:gap-3 mt-5 pt-4 border-t border-[#FDE68A]/20">
          <div className="rounded-2xl bg-[#120326]/85 border border-amber-400/35 p-3 text-center">
            <span className="block text-[10px] sm:text-xs font-semibold text-purple-200">
              Available Balance
            </span>
            <span className="font-mono font-black text-sm sm:text-base text-[#FDE68A] tabular-nums mt-0.5 block drop-shadow-[0_0_8px_rgba(253,230,138,0.4)]">
              Rs. {currentUser.balance.toLocaleString()}
            </span>
          </div>

          <div className="rounded-2xl bg-[#120326]/85 border border-[#FDE68A]/20 p-3 text-center">
            <span className="block text-[10px] sm:text-xs font-semibold text-purple-200">
              Total Withdrawn
            </span>
            <span className="font-mono font-bold text-sm sm:text-base text-white tabular-nums mt-0.5 block">
              Rs. {(currentUser.totalWithdrawn || 0).toLocaleString()}
            </span>
          </div>

          <div className="rounded-2xl bg-[#120326]/85 border border-[#FDE68A]/20 p-3 text-center">
            <span className="block text-[10px] sm:text-xs font-semibold text-purple-200">
              Min. Withdrawal
            </span>
            <span className="font-mono font-bold text-sm sm:text-base text-amber-300 tabular-nums mt-0.5 block">
              Rs. {db.settings.minWithdrawal.toLocaleString()}
            </span>
          </div>
        </div>
      </div>

      {!hasActivePlan && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl bg-gradient-to-r from-amber-500/20 via-purple-900/30 to-amber-500/10 border border-amber-400/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-400/50 flex items-center justify-center text-amber-300 shrink-0">
              <RoyalSvg kind="lock" className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-sm text-[#FDE68A]">
                Active Investment Plan Required
              </h2>
              <p className="text-xs text-purple-100/90 mt-0.5">
                You must possess at least one active plan before initiating withdrawals.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('plans')}
            className="px-4 py-2 rounded-xl royal-btn-gold text-xs font-bold whitespace-nowrap cursor-pointer shrink-0 self-start sm:self-auto"
          >
            Activate Plan
          </button>
        </motion.div>
      )}

      {error && (
        <div className="p-3.5 rounded-2xl bg-red-500/20 border border-red-400/60 text-red-100 text-xs font-semibold flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/20 border border-emerald-400/60 text-emerald-100 text-xs font-semibold flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* 2. COMPACT Bound Account Section */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
      >
        <div className="neon-border-inner p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#FDE68A] uppercase tracking-wider flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#FDE68A]" />
                Payout Account
              </span>
            </div>
            {isMethodBound && !editingBind && (
              <button
                type="button"
                onClick={() => setEditingBind(true)}
                className="px-3 py-1 rounded-xl border border-[#FDE68A]/40 text-xs font-bold text-[#FDE68A] hover:bg-[#FDE68A]/15 cursor-pointer transition-all active:scale-95"
              >
                Change
              </button>
            )}
          </div>

          {!isMethodBound || editingBind ? (
            /* Compact Bind Form */
            <form onSubmit={handleBindAccount} className="space-y-3 pt-1">
              <div>
                <label className="block text-xs font-semibold text-purple-200 mb-1.5">
                  Select Payout Method
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {POPULAR_METHODS.map((method) => {
                    const selected = methodName === method;
                    return (
                      <button
                        key={method}
                        type="button"
                        onClick={() => setMethodName(method)}
                        className={`p-2.5 rounded-xl border flex items-center gap-2 text-left cursor-pointer transition-all ${
                          selected
                            ? 'bg-amber-400/15 border-amber-300 text-white shadow-[0_0_12px_rgba(253,230,138,0.3)]'
                            : 'bg-[#18042D]/80 border-[#FDE68A]/25 text-purple-200 hover:bg-[#250842]'
                        }`}
                      >
                        <PaymentMethodBrandIcon methodName={method} className="w-7 h-7 shrink-0" />
                        <span className="text-xs font-bold truncate">{method}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                    Account / Mobile Number
                  </label>
                  <input
                    type="text"
                    required
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    placeholder="e.g. 03001234567"
                    className="w-full h-11 px-3.5 rounded-xl royal-gaming-input text-xs sm:text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                    Account Title / Holder Name
                  </label>
                  <input
                    type="text"
                    required
                    value={holderName}
                    onChange={(e) => setHolderName(e.target.value)}
                    placeholder="e.g. Muhammad Ali"
                    className="w-full h-11 px-3.5 rounded-xl royal-gaming-input text-xs sm:text-sm"
                  />
                </div>
              </div>

              <div className="flex gap-2 justify-end pt-1">
                {editingBind && (
                  <button
                    type="button"
                    onClick={() => setEditingBind(false)}
                    className="px-4 h-10 rounded-xl border border-[#FDE68A]/35 text-xs font-bold text-purple-100 hover:bg-white/10 cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  className="px-5 h-10 rounded-xl royal-btn-gold text-xs font-bold cursor-pointer transition-transform active:scale-95"
                >
                  Save Payout Account
                </button>
              </div>
            </form>
          ) : (
            /* Compact Payout Strip (Small & High Contrast) */
            <div className="rounded-2xl bg-gradient-to-r from-[#17052C] via-[#240842] to-[#17052C] border border-amber-300/40 p-3 sm:p-3.5 flex items-center justify-between gap-3 shadow-md">
              <div className="flex items-center gap-3 min-w-0">
                <PaymentMethodBrandIcon
                  methodName={currentUser.boundMethodName || 'JazzCash'}
                  className="w-11 h-11 shrink-0"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-white truncate">
                      {currentUser.boundMethodName}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-bold text-emerald-300 shrink-0">
                      Active
                    </span>
                  </div>
                  <p className="text-xs text-purple-200 mt-0.5 font-mono truncate">
                    <span className="font-bold text-[#FDE68A] tabular-nums">
                      {currentUser.boundAccountNumber}
                    </span>
                    <span className="mx-1.5 text-purple-400">·</span>
                    <span className="text-white font-medium">{currentUser.boundHolderName}</span>
                  </p>
                </div>
              </div>

              <div className="shrink-0 text-right">
                <span className="text-[10px] font-semibold text-purple-300 block">Payout Destination</span>
                <span className="text-xs font-bold text-emerald-300">Verified</span>
              </div>
            </div>
          )}
        </div>
      </motion.section>

      {/* 3. Withdrawal Request Form */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.05 }}
        className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display font-bold text-base text-[#FDE68A] flex items-center gap-2">
            <RoyalSvg kind="withdraw" className="w-4 h-4 text-[#FDE68A]" />
            <span>Request Withdrawal</span>
          </h2>
          <span className="text-xs text-purple-200 tabular-nums">
            Bal: Rs. {currentUser.balance.toLocaleString()}
          </span>
        </div>

        <form onSubmit={handleWithdrawInitiate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-purple-100 mb-1.5">
              Withdrawal Amount (PKR)
            </label>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-bold text-[#FDE68A] pointer-events-none">
                Rs.
              </span>
              <input
                type="number"
                min={db.settings.minWithdrawal}
                step="1"
                required
                disabled={!hasActivePlan || !isMethodBound}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={`Min Rs. ${db.settings.minWithdrawal.toLocaleString()}`}
                className="w-full h-13 pl-12 pr-20 rounded-2xl royal-gaming-input font-mono text-lg font-black text-white tabular-nums disabled:opacity-50"
              />
              <button
                type="button"
                disabled={!hasActivePlan || !isMethodBound || currentUser.balance <= 0}
                onClick={() => setAmount(String(Math.floor(currentUser.balance)))}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 px-3 py-1.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/40 text-[11px] font-bold text-[#FDE68A] cursor-pointer disabled:opacity-40 transition-all"
              >
                MAX
              </button>
            </div>

            {/* Quick Preset Buttons */}
            <div className="flex flex-wrap gap-2 mt-2.5">
              {presetAmounts.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={!hasActivePlan || !isMethodBound}
                  onClick={() => setAmount(String(preset))}
                  className="px-3 py-1.5 rounded-xl bg-[#1D063A] border border-[#FDE68A]/25 text-xs font-mono font-semibold text-purple-100 hover:border-amber-300 hover:text-white cursor-pointer transition-all disabled:opacity-40"
                >
                  Rs. {preset.toLocaleString()}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={!hasActivePlan || !isMethodBound || currentReqAmount <= 0}
            className="w-full h-13 rounded-2xl royal-btn-gold font-bold text-sm disabled:opacity-50 cursor-pointer shadow-[0_6px_20px_rgba(229,184,66,0.3)] transition-transform active:scale-[0.99] flex items-center justify-center gap-2"
          >
            <RoyalSvg kind="withdraw" className="w-5 h-5" />
            <span>Submit Withdrawal Request</span>
          </button>
        </form>

        {/* 4. WITHDRAWAL RULES (Admin Controlled via db.settings.withdrawalRules) */}
        <div className="mt-6 pt-5 border-t border-[#FDE68A]/20">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="font-display font-bold text-sm text-[#FDE68A] flex items-center gap-2">
              <RoyalSvg kind="lock" className="w-4 h-4 text-[#FDE68A]" />
              <span>Withdrawal Rules</span>
            </h3>
            <span className="text-[10px] text-purple-300 font-medium">Standard Policy</span>
          </div>

          <div className="space-y-2 rounded-2xl bg-[#140327]/80 border border-[#FDE68A]/20 p-3.5">
            {db.settings.withdrawalRules.length === 0 ? (
              <p className="text-xs text-purple-300">Standard payout verification rules apply.</p>
            ) : (
              db.settings.withdrawalRules.map((rule, idx) => (
                <div key={idx} className="flex items-start gap-2.5 text-xs text-purple-100/90 leading-relaxed">
                  <span className="w-5 h-5 rounded-lg bg-amber-400/20 border border-amber-400/40 text-[#FDE68A] font-mono font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <span>{rule}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </motion.section>

      {/* 5. MODE B: ADVANCE TAX PAYMENT POPUP MODAL */}
      <AnimatePresence>
        {showTaxModal && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md overflow-y-auto">
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 15 }}
              transition={{ duration: 0.2 }}
              className="relative w-full max-w-lg rounded-3xl bg-gradient-to-b from-[#240847] to-[#14022A] border-2 border-amber-300/60 p-5 sm:p-6 shadow-[0_20px_50px_rgba(0,0,0,0.9)] space-y-4 my-8"
            >
              {/* Modal Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-amber-400/20 border border-amber-400/50 flex items-center justify-center text-[#FDE68A] shrink-0">
                    <RoyalSvg kind="withdraw" className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="font-display font-black text-lg text-[#FDE68A]">
                      Advance Tax Payment Required
                    </h2>
                    <p className="text-xs text-purple-200">
                      Withholding Tax is payable upfront before withdrawal disbursement.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTaxModal(false)}
                  className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-purple-200 hover:text-white flex items-center justify-center text-sm font-bold cursor-pointer"
                  aria-label="Close modal"
                >
                  ✕
                </button>
              </div>

              {/* Tax Calculation Card */}
              <div className="rounded-2xl bg-[#110123] border border-[#FDE68A]/35 p-3.5 space-y-2 text-xs">
                <div className="flex justify-between items-center text-purple-200">
                  <span>Requested Withdrawal Amount:</span>
                  <span className="font-mono font-bold text-white tabular-nums">
                    Rs. {currentReqAmount.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between items-center text-amber-300 font-semibold">
                  <span>Withholding Tax Rate ({taxPercent}%):</span>
                  <span className="font-mono font-black text-amber-300 tabular-nums text-sm">
                    Rs. {computedTaxAmount.toLocaleString()}
                  </span>
                </div>
                <div className="pt-2 border-t border-[#FDE68A]/20 flex justify-between items-center">
                  <span className="text-purple-200">Payout You Receive upon Approval:</span>
                  <span className="font-mono font-black text-emerald-300 text-sm tabular-nums">
                    Rs. {currentReqAmount.toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Official Tax Deposit Account */}
              <div className="rounded-2xl bg-[#1A0535] border border-amber-400/40 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#FDE68A] uppercase tracking-wider">
                    Deposit Tax to Official Desk
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 font-bold">
                    Mode B · Advance Tax
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0D011C] border border-[#FDE68A]/25">
                  <div className="flex items-center gap-3">
                    <PaymentMethodBrandIcon
                      methodName={db.settings.taxPaymentMethodName || 'Easypaisa'}
                      className="w-10 h-10 shrink-0"
                    />
                    <div>
                      <p className="text-xs font-bold text-white">
                        {db.settings.taxPaymentMethodName || 'Easypaisa'}
                      </p>
                      <p className="font-mono font-black text-[#FDE68A] text-sm tabular-nums">
                        {db.settings.taxPaymentAccountNumber || '03451234567'}
                      </p>
                      <p className="text-[11px] text-purple-200">
                        Title: {db.settings.taxPaymentHolderName || 'Malika Finance Desk'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      copyTaxAccount(db.settings.taxPaymentAccountNumber || '03451234567')
                    }
                    className="px-3 py-1.5 rounded-xl royal-btn-glow text-xs font-bold cursor-pointer shrink-0"
                  >
                    {copiedTaxAcc ? 'Copied!' : 'Copy'}
                  </button>
                </div>

                <p className="text-[11px] text-purple-200/90 leading-tight">
                  Transfer exact tax amount of{' '}
                  <span className="font-bold text-[#FDE68A]">Rs. {computedTaxAmount.toLocaleString()}</span>{' '}
                  to the account above and upload proof screenshot below.
                </p>
              </div>

              {/* Tax Proof Screenshot Upload */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#FDE68A]">
                  Upload Tax Payment Screenshot (Mandatory)
                </label>

                {taxScreenshotPreview ? (
                  <div className="relative rounded-2xl border border-emerald-400/50 overflow-hidden bg-black/60 p-2 flex items-center justify-between gap-3">
                    <img
                      src={sanitizeUrl(taxScreenshotPreview)}
                      alt="Tax Payment Proof"
                      className="w-16 h-16 rounded-xl object-cover border border-emerald-400/40"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-emerald-300">
                        {uploadingTaxProof ? 'Uploading to cloud...' : 'Screenshot Attached'}
                      </p>
                      <p className="text-[11px] text-purple-200 truncate">
                        {taxScreenshotFile?.name || 'receipt.jpg'}
                      </p>
                    </div>
                    <label className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white cursor-pointer shrink-0">
                      Change
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingTaxProof}
                        onChange={handleTaxFileChange}
                        className="hidden"
                      />
                    </label>
                  </div>
                ) : (
                  <label className="rounded-2xl border-2 border-dashed border-[#FDE68A]/40 hover:border-amber-300 bg-[#16032B] p-5 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all hover:bg-[#1E053A]">
                    <div className="w-10 h-10 rounded-xl bg-amber-400/20 text-[#FDE68A] flex items-center justify-center">
                      <RoyalSvg kind="upload" className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-bold text-white">
                      Click to Select Payment Screenshot
                    </span>
                    <span className="text-[11px] text-purple-300">JPG, PNG, WebP receipts</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingTaxProof}
                      onChange={handleTaxFileChange}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-purple-200 mb-1">
                  Transaction ID / Sender Note (Optional)
                </label>
                <input
                  type="text"
                  value={taxTxNote}
                  onChange={(e) => setTaxTxNote(e.target.value)}
                  placeholder="e.g. TID 9876543210"
                  className="w-full h-10 px-3.5 rounded-xl royal-gaming-input text-xs font-mono"
                />
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTaxModal(false)}
                  className="flex-1 h-11 rounded-xl border border-[#FDE68A]/35 text-xs font-bold text-purple-200 hover:bg-white/10 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!taxScreenshotUrl || uploadingTaxProof}
                  onClick={handleConfirmTaxAndSubmit}
                  className="flex-2 h-11 rounded-xl royal-btn-gold text-xs font-bold cursor-pointer disabled:opacity-50 transition-transform active:scale-95 flex items-center justify-center gap-1.5 shadow-lg"
                >
                  {uploadingTaxProof ? (
                    'Uploading Proof...'
                  ) : (
                    <>
                      <RoyalSvg kind="check" className="w-4 h-4" />
                      <span>Submit Tax Proof &amp; Withdrawal</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

