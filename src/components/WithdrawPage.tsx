import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createWithdrawalApi, saveBoundPayoutApi } from '../lib/api';
import { compressImageToDataUrl, sanitizeUrl, uploadImageToImgBB } from '../lib/imgbb';
import { generateId } from '../lib/store';
import type { AppDatabase, AppTab, ScreenPreferences, User } from '../types';
import { AiIconImage, PaymentMethodBrandIcon, ResilientImage, RoyalSvg } from './RoyalIcons';
import { showToast } from './ToastPortal';

interface WithdrawPageProps {
  db: AppDatabase;
  currentUser: User;
  isBalanceSyncing?: boolean;
  screenPrefs: ScreenPreferences;
  onUpdateDb: (next: AppDatabase, options?: { skipRemote?: boolean }) => void;
  onNavigate: (tab: AppTab) => void;
  onModalOpenChange?: (isOpen: boolean) => void;
}

const POPULAR_METHODS = ['JazzCash', 'Easypaisa', 'SadaPay', 'NayaPay', 'Bank Account'] as const;

export const WithdrawPage: React.FC<WithdrawPageProps> = ({
  db,
  currentUser,
  isBalanceSyncing = false,
  screenPrefs,
  onUpdateDb,
  onNavigate,
  onModalOpenChange,
}) => {
  const [editingBind, setEditingBind] = useState(false);
  const [bindingAccount, setBindingAccount] = useState(false);
  const [submittingWithdrawal, setSubmittingWithdrawal] = useState(false);
  const [methodName, setMethodName] = useState(currentUser.boundMethodName || 'JazzCash');
  const [accountNumber, setAccountNumber] = useState(currentUser.boundAccountNumber || '');
  const [holderName, setHolderName] = useState(currentUser.boundHolderName || '');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Mode B: Advance Tax Payment Modal state
  const [showTaxModal, setShowTaxModal] = useState(false);
  const [pendingWithdrawAmount, setPendingWithdrawAmount] = useState(0);
  const [taxScreenshotFile, setTaxScreenshotFile] = useState<File | null>(null);
  const [taxScreenshotPreview, setTaxScreenshotPreview] = useState<string>('');
  const [taxScreenshotUrl, setTaxScreenshotUrl] = useState<string>('');
  const [taxTxNote, setTaxTxNote] = useState('');
  const [uploadingTaxProof, setUploadingTaxProof] = useState(false);
  const [copiedTaxAcc, setCopiedTaxAcc] = useState<string | null>(null);
  const lastAutoPopupAmountRef = useRef<number>(0);

  const activePlans = db.userPlans.filter(
    (up) => up.userId === currentUser.id && up.status === 'active'
  );
  const hasActivePlan = activePlans.length > 0;
  const isMethodBound = Boolean(
    currentUser.boundMethodName && currentUser.boundAccountNumber && currentUser.boundHolderName
  );

  const isPayFirstTaxMode = db.settings.withdrawalTaxMode === 'pay_first';
  const taxPercent = db.settings.withdrawalTaxPercent || 5;

  const fallbackGateway = db.paymentMethods.find((m) => m.isAvailable) || db.paymentMethods[0];
  const deskMethodName =
    db.settings.taxPaymentMethodName?.trim() || fallbackGateway?.name || 'Easypaisa';
  const deskAccountNumber =
    db.settings.taxPaymentAccountNumber?.trim() || fallbackGateway?.accountNumber || '03451234567';
  const deskHolderName =
    db.settings.taxPaymentHolderName?.trim() ||
    fallbackGateway?.holderName ||
    'Malika Finance Desk';

  const currentReqAmount = Math.floor(Number(amount)) || 0;
  const activeModalAmount = pendingWithdrawAmount || currentReqAmount;
  const computedTaxAmount = Math.max(1, Math.round((activeModalAmount * taxPercent) / 100));

  useEffect(() => {
    onModalOpenChange?.(showTaxModal);
    return () => {
      onModalOpenChange?.(false);
    };
  }, [showTaxModal, onModalOpenChange]);

  const openTaxPopupForAmount = useCallback((reqAmount: number) => {
    setPendingWithdrawAmount(reqAmount);
    setTaxScreenshotFile(null);
    setTaxScreenshotPreview('');
    setTaxScreenshotUrl('');
    setTaxTxNote('');
    lastAutoPopupAmountRef.current = reqAmount;
    setShowTaxModal(true);
  }, []);

  // Auto-open Mode B popup smoothly once user finishes typing a valid withdrawal amount
  useEffect(() => {
    if (!isPayFirstTaxMode || showTaxModal || isBalanceSyncing) return;
    if (!hasActivePlan || !isMethodBound) return;
    if (
      currentReqAmount < db.settings.minWithdrawal ||
      currentReqAmount > currentUser.balance
    ) {
      if (currentReqAmount === 0) {
        lastAutoPopupAmountRef.current = 0;
      }
      return;
    }
    if (lastAutoPopupAmountRef.current === currentReqAmount) return;

    const timer = window.setTimeout(() => {
      openTaxPopupForAmount(currentReqAmount);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [
    isPayFirstTaxMode,
    showTaxModal,
    isBalanceSyncing,
    hasActivePlan,
    isMethodBound,
    currentReqAmount,
    db.settings.minWithdrawal,
    currentUser.balance,
    openTaxPopupForAmount,
  ]);

  const handleBindAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bindingAccount) return;
    setError('');
    if (!methodName.trim() || accountNumber.trim().length < 6 || holderName.trim().length < 2) {
      const msg = 'Please enter valid payout method, account number, and account holder name.';
      setError(msg);
      showToast({ type: 'error', title: 'Invalid Payout Details', message: msg });
      return;
    }

    setBindingAccount(true);
    try {
      const res = await saveBoundPayoutApi({
        methodName: methodName.trim(),
        accountNumber: accountNumber.trim(),
        holderName: holderName.trim(),
      });
      if (!res.ok) {
        const msg = res.error || 'Could not save payout account.';
        setError(msg);
        showToast({ type: 'error', title: 'Bind Failed', message: msg });
        return;
      }

      const nextUsers = db.users.map((u) =>
        u.id === currentUser.id
          ? {
              ...u,
              boundMethodName: res.boundMethodName ?? methodName.trim(),
              boundAccountNumber: res.boundAccountNumber ?? accountNumber.trim(),
              boundHolderName: res.boundHolderName ?? holderName.trim(),
            }
          : u
      );
      onUpdateDb({ ...db, users: nextUsers }, { skipRemote: true });
      setEditingBind(false);
      const bindMsg = 'Withdrawal payout method bound successfully.';
      setSuccess(bindMsg);
      showToast({ type: 'success', title: 'Payout Account Bound', message: bindMsg });
    } finally {
      setBindingAccount(false);
    }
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

    // MODE B: User must pay tax/fees first -> Open Tax Payment Modal immediately
    if (isPayFirstTaxMode) {
      openTaxPopupForAmount(reqAmount);
      return;
    }

    // MODE A: Tax is deducted silently from user amount
    void executeWithdrawal({
      reqAmount,
      taxMode: 'deduct_from_amount',
    });
  };

  const executeWithdrawal = async (params: {
    reqAmount: number;
    taxMode: 'deduct_from_amount' | 'pay_first';
    taxScreenshotUrl?: string;
    taxTxNote?: string;
  }) => {
    if (submittingWithdrawal) return;
    const { reqAmount, taxMode, taxScreenshotUrl: proofUrl, taxTxNote: note } = params;
    setSubmittingWithdrawal(true);
    try {
      const res = await createWithdrawalApi({
        amount: reqAmount,
        taxPaymentScreenshotUrl: proofUrl,
        taxTransactionNote: note,
      });

      if (!res.ok) {
        const msg = res.error || 'Could not submit withdrawal request.';
        setError(msg);
        showToast({ type: 'error', title: 'Withdrawal Failed', message: msg });
        return;
      }

      const taxAmount = Math.max(0, Math.round((reqAmount * taxPercent) / 100));
      const netAmount = taxMode === 'pay_first' ? reqAmount : Math.max(0, reqAmount - taxAmount);
      const nextBalance =
        typeof res.newBalance === 'number'
          ? res.newBalance
          : Math.max(0, currentUser.balance - reqAmount);

      const nextUsers = db.users.map((u) =>
        u.id === currentUser.id
          ? {
              ...u,
              balance: nextBalance,
            }
          : u
      );

      const reqId = res.withdrawal?.id || generateId();
      const createdWd = res.withdrawal ?? {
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
        status: 'pending' as const,
        createdAt: new Date().toISOString(),
      };
      const createdTx = res.transaction ?? {
        id: `tx-wd-${reqId}`,
        userId: currentUser.id,
        type: 'withdrawal' as const,
        title: `Withdrawal via ${currentUser.boundMethodName}`,
        amount: reqAmount,
        taxAmount,
        netAmount,
        meta: `Pending · ${currentUser.boundAccountNumber}${
          taxMode === 'pay_first' ? ' · Advance Tax Submitted' : ''
        }`,
        createdAt: new Date().toISOString(),
      };

      const nextDb: AppDatabase = {
        ...db,
        users: nextUsers,
        withdrawals: [createdWd, ...db.withdrawals],
        transactions: [createdTx, ...db.transactions],
      };

      onUpdateDb(nextDb, { skipRemote: true });
      setAmount('');
      setPendingWithdrawAmount(0);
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
    } finally {
      setSubmittingWithdrawal(false);
    }
  };

  const handleTaxFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setTaxScreenshotFile(file);
    setUploadingTaxProof(true);

    try {
      let localPreview = '';
      try {
        localPreview = await compressImageToDataUrl(file, 800, 0.78);
      } catch {
        localPreview = '';
      }
      if (localPreview) {
        setTaxScreenshotPreview(localPreview);
      }

      const res = await uploadImageToImgBB(file, 'tax_receipt');
      const finalUrl = res.url || localPreview;
      setTaxScreenshotPreview(finalUrl);
      setTaxScreenshotUrl(finalUrl);
      showToast({
        type: 'success',
        title: 'Tax Receipt Uploaded',
        message: 'Payment proof attached successfully.',
      });
    } catch {
      showToast({
        type: 'error',
        title: 'Upload Failed',
        message: 'Could not read image file. Please select another screenshot.',
      });
    } finally {
      setUploadingTaxProof(false);
      e.target.value = '';
    }
  };

  const handleConfirmTaxAndSubmit = () => {
    if (submittingWithdrawal) return;
    if (!taxScreenshotUrl) {
      showToast({
        type: 'error',
        title: 'Proof Required',
        message: 'Please upload tax payment screenshot before submitting.',
      });
      return;
    }

    void executeWithdrawal({
      reqAmount: activeModalAmount,
      taxMode: 'pay_first',
      taxScreenshotUrl,
      taxTxNote: taxTxNote.trim(),
    });
  };

  const copyTaxAccount = (text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedTaxAcc(text);
    setTimeout(() => setCopiedTaxAcc(null), 2000);
    showToast({
      type: 'success',
      title: 'Copied to Clipboard',
      message: `Account number ${text} copied.`,
    });
  };

  const presetAmounts = [500, 1000, 2000, 5000];

  return (
    <div className="space-y-5 pb-16">
      {/* 1. Compact Header & Balance Bar */}
      <div className="relative overflow-hidden rounded-3xl p-4 sm:p-5 bg-gradient-to-r from-[#20063F] via-[#2D0B58] to-[#17042F] border border-[#FDE68A]/35 shadow-lg">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <AiIconImage name="withdraw" alt="Withdraw" className="w-11 h-11 shrink-0" />
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold text-[#FDE68A] truncate">
                Withdraw Funds
              </h1>
              <p className="text-xs text-purple-200/90 truncate">
                {isPayFirstTaxMode
                  ? `Fee/Tax Before Payout (${taxPercent}%)`
                  : 'Fast Payout to Bound Wallet'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="px-3.5 py-2 rounded-xl royal-btn-glow text-xs font-bold cursor-pointer shrink-0"
          >
            Back
          </button>
        </div>

        {/* Compact 3-Column Metrics */}
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2 mt-4 pt-3.5 border-t border-[#FDE68A]/20">
          <div className="rounded-xl bg-[#120326]/90 border border-amber-400/30 p-2 sm:p-2.5 text-center min-w-0">
            <span className="block text-[9.5px] sm:text-[10px] text-purple-200 truncate">Balance</span>
            <span className="font-mono font-bold text-[11px] min-[375px]:text-xs sm:text-sm text-[#FDE68A] tabular-nums block mt-0.5 truncate">
              {isBalanceSyncing ? 'Syncing...' : `Rs. ${currentUser.balance.toLocaleString()}`}
            </span>
          </div>
          <div className="rounded-xl bg-[#120326]/90 border border-[#FDE68A]/20 p-2 sm:p-2.5 text-center min-w-0">
            <span className="block text-[9.5px] sm:text-[10px] text-purple-200 truncate">Withdrawn</span>
            <span className="font-mono font-bold text-[11px] min-[375px]:text-xs sm:text-sm text-white tabular-nums block mt-0.5 truncate">
              {isBalanceSyncing ? '---' : `Rs. ${(currentUser.totalWithdrawn || 0).toLocaleString()}`}
            </span>
          </div>
          <div className="rounded-xl bg-[#120326]/90 border border-[#FDE68A]/20 p-2 sm:p-2.5 text-center min-w-0">
            <span className="block text-[9.5px] sm:text-[10px] text-purple-200 truncate">Minimum</span>
            <span className="font-mono font-bold text-[11px] min-[375px]:text-xs sm:text-sm text-amber-300 tabular-nums block mt-0.5 truncate">
              Rs. {db.settings.minWithdrawal.toLocaleString()}
            </span>
          </div>
        </div>
      </div>

      {!hasActivePlan && (
        <div className="rounded-2xl bg-amber-500/15 border border-amber-400/55 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-400/50 flex items-center justify-center text-amber-300 shrink-0">
              <RoyalSvg kind="lock" className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display font-bold text-sm text-[#FDE68A]">
                Active Investment Plan Required
              </h2>
              <p className="text-xs text-purple-100/90">
                Activate a plan before placing a withdrawal request.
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
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-2xl bg-red-500/20 border border-red-400/60 text-red-100 text-xs font-semibold">
          {error}
        </div>
      )}

      {success && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/20 border border-emerald-400/60 text-emerald-100 text-xs font-semibold">
          {success}
        </div>
      )}

      {/* 2. COMPACT Bound Account Section */}
      <section className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}>
        <div className="neon-border-inner p-4">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="text-xs font-bold text-[#FDE68A] uppercase tracking-wider">
              Bound Payout Account
            </span>
            {isMethodBound && !editingBind && (
              <button
                type="button"
                onClick={() => setEditingBind(true)}
                className="px-3 py-1 rounded-lg border border-[#FDE68A]/40 text-xs font-bold text-[#FDE68A] hover:bg-[#FDE68A]/15 cursor-pointer"
              >
                Change
              </button>
            )}
          </div>

          {!isMethodBound || editingBind ? (
            <form onSubmit={handleBindAccount} className="space-y-3 pt-1">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(db.paymentMethods.filter((m) => m.isAvailable).length > 0
                  ? db.paymentMethods.filter((m) => m.isAvailable).map((m) => m.name)
                  : POPULAR_METHODS
                ).map((method) => {
                  const selected = methodName === method;
                  return (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setMethodName(method)}
                      className={`p-2 rounded-xl border flex items-center gap-2 text-left cursor-pointer transition-colors ${
                        selected
                          ? 'bg-amber-400/20 border-amber-300 text-white'
                          : 'bg-[#18042D]/85 border-[#FDE68A]/25 text-purple-200 hover:bg-[#250842]'
                      }`}
                    >
                      <PaymentMethodBrandIcon
                        methodName={method}
                        logoUrl={
                          db.paymentMethods.find(
                            (m) => m.name.toLowerCase().trim() === method.toLowerCase().trim()
                          )?.logoUrl
                        }
                        className="w-6 h-6 shrink-0"
                      />
                      <span className="text-xs font-bold truncate">{method}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="Account / Mobile Number (e.g. 03001234567)"
                  className="w-full h-10 px-3.5 rounded-xl royal-gaming-input text-xs sm:text-sm font-mono tabular-nums"
                />
                <input
                  type="text"
                  required
                  value={holderName}
                  onChange={(e) => setHolderName(e.target.value)}
                  placeholder="Account Title / Holder Name"
                  className="w-full h-10 px-3.5 rounded-xl royal-gaming-input text-xs sm:text-sm"
                />
              </div>

              <div className="flex gap-2 justify-end">
                {editingBind && (
                  <button
                    type="button"
                    onClick={() => setEditingBind(false)}
                    className="px-4 h-9 rounded-xl border border-[#FDE68A]/35 text-xs font-bold text-purple-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={bindingAccount}
                  className="px-4 h-9 rounded-xl royal-btn-gold text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {bindingAccount ? 'Saving...' : 'Save Account'}
                </button>
              </div>
            </form>
          ) : (
            <div className="rounded-xl bg-[#16052B] border border-amber-300/35 px-3 py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <PaymentMethodBrandIcon
                  methodName={currentUser.boundMethodName || 'JazzCash'}
                  logoUrl={
                    db.paymentMethods.find(
                      (m) =>
                        m.name.toLowerCase().trim() ===
                        (currentUser.boundMethodName || '').toLowerCase().trim()
                    )?.logoUrl
                  }
                  className="w-9 h-9 shrink-0"
                />
                <div className="min-w-0">
                  <p className="font-bold text-xs sm:text-sm text-white truncate">
                    {currentUser.boundMethodName} ·{' '}
                    <span className="font-mono text-[#FDE68A] tabular-nums">
                      {currentUser.boundAccountNumber}
                    </span>
                  </p>
                  <p className="text-[11px] text-purple-200 truncate">
                    Holder: {currentUser.boundHolderName}
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-bold text-emerald-300 shrink-0">Verified ✓</span>
            </div>
          )}
        </div>
      </section>

      {/* 3. Withdrawal Request Form */}
      <section className="royal-glass-card rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display font-bold text-base text-[#FDE68A] flex items-center gap-2">
            <RoyalSvg kind="withdraw" className="w-4 h-4 text-[#FDE68A]" />
            <span>Request Withdrawal</span>
          </h2>
          {isPayFirstTaxMode && (
            <span className="text-[11px] font-bold text-amber-300">
              Advance Fee: {taxPercent}%
            </span>
          )}
        </div>

        <form noValidate onSubmit={handleWithdrawInitiate} className="space-y-3.5">
          <div>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-[#FDE68A] pointer-events-none">
                Rs.
              </span>
              <input
                type="number"
                inputMode="numeric"
                disabled={!hasActivePlan || !isMethodBound}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={`Enter amount (Min Rs. ${db.settings.minWithdrawal.toLocaleString()})`}
                className="w-full h-12 pl-11 pr-20 rounded-xl royal-gaming-input font-mono text-base font-bold text-white tabular-nums disabled:opacity-50"
              />
              <button
                type="button"
                disabled={!hasActivePlan || !isMethodBound || currentUser.balance <= 0}
                onClick={() => setAmount(String(Math.floor(currentUser.balance)))}
                className="absolute right-2 top-1/2 -translate-y-1/2 px-3 py-1 rounded-lg bg-amber-400/20 border border-amber-300/40 text-[11px] font-bold text-[#FDE68A] cursor-pointer disabled:opacity-40"
              >
                MAX
              </button>
            </div>

            <div className="flex flex-wrap gap-2 mt-2">
              {presetAmounts.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={!hasActivePlan || !isMethodBound}
                  onClick={() => {
                    setAmount(String(preset));
                    if (
                      isPayFirstTaxMode &&
                      hasActivePlan &&
                      isMethodBound &&
                      preset >= db.settings.minWithdrawal &&
                      preset <= currentUser.balance
                    ) {
                      openTaxPopupForAmount(preset);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#1D063A] border border-[#FDE68A]/25 text-xs font-mono font-semibold text-purple-100 hover:border-amber-300 cursor-pointer disabled:opacity-40"
                >
                  Rs. {preset.toLocaleString()}
                </button>
              ))}
            </div>
          </div>

          {isPayFirstTaxMode && currentReqAmount >= db.settings.minWithdrawal && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-400/50 px-3 sm:px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="text-amber-100 block">
                  Required Fee / Tax ({taxPercent}%):{' '}
                  <strong className="font-mono text-[#FDE68A] tabular-nums">
                    Rs. {computedTaxAmount.toLocaleString()}
                  </strong>
                </span>
                <span className="text-[11px] text-purple-200/85">
                  Pay advance fee screenshot to submit withdrawal
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!hasActivePlan) {
                    showToast({
                      type: 'error',
                      title: 'Active Plan Required',
                      message: 'Activate a plan before placing a withdrawal request.',
                    });
                    return;
                  }
                  if (!isMethodBound) {
                    showToast({
                      type: 'error',
                      title: 'Payout Account Required',
                      message: 'Please bind your payout account first.',
                    });
                    return;
                  }
                  if (currentReqAmount > currentUser.balance) {
                    showToast({
                      type: 'error',
                      title: 'Insufficient Balance',
                      message: 'Entered amount exceeds your wallet balance.',
                    });
                    return;
                  }
                  openTaxPopupForAmount(currentReqAmount);
                }}
                className="px-3 py-1.5 rounded-lg royal-btn-gold text-[11px] font-extrabold shrink-0 cursor-pointer"
              >
                Open Tax Popup
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={submittingWithdrawal}
            className="w-full h-12 rounded-xl royal-btn-gold font-bold text-sm cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <RoyalSvg kind="withdraw" className="w-4 h-4" />
            <span>
              {submittingWithdrawal
                ? 'Submitting...'
                : isPayFirstTaxMode
                ? 'Pay Fee & Withdraw (Popup)'
                : 'Submit Withdrawal Request'}
            </span>
          </button>
        </form>

        {/* 4. WITHDRAWAL RULES */}
        <div className="pt-4 border-t border-[#FDE68A]/20 space-y-2">
          <h3 className="font-display font-bold text-xs uppercase tracking-wider text-[#FDE68A]">
            Withdrawal Rules
          </h3>
          <div className="space-y-1.5 rounded-xl bg-[#140327]/85 border border-[#FDE68A]/20 p-3">
            {db.settings.withdrawalRules.length === 0 ? (
              <p className="text-xs text-purple-300">Standard payout verification rules apply.</p>
            ) : (
              db.settings.withdrawalRules.map((rule, idx) => (
                <div key={idx} className="flex items-start gap-2 text-xs text-purple-100/90 leading-snug">
                  <span className="font-mono font-bold text-[#FDE68A] shrink-0">{idx + 1}.</span>
                  <span>{rule}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* 5. MODE B: ADVANCE TAX / FEES PAYMENT POPUP MODAL VIA PORTAL */}
      {typeof document !== 'undefined' &&
        showTaxModal &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[9600] flex items-center justify-center p-3 sm:p-4 bg-black/90 overflow-y-auto"
          >
            <div className="relative w-full max-w-md rounded-3xl bg-gradient-to-b from-[#26084B] to-[#130228] border-2 border-amber-300/75 p-4 sm:p-5 shadow-2xl space-y-4 my-auto page-enter">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-400/50 flex items-center justify-center text-[#FDE68A] shrink-0">
                    <RoyalSvg kind="withdraw" className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-display font-bold text-base sm:text-lg text-[#FDE68A]">
                      Pay Tax / Fees First
                    </h2>
                    <p className="text-xs text-purple-200">
                      Pay {taxPercent}% fee &amp; upload receipt to submit withdrawal
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTaxModal(false)}
                  className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center text-sm font-bold cursor-pointer shrink-0"
                  aria-label="Close modal"
                >
                  ✕
                </button>
              </div>

              <div className="rounded-2xl bg-[#100121] border border-[#FDE68A]/35 p-3.5 space-y-2 text-xs">
                <div className="flex justify-between items-center text-purple-200">
                  <span>Withdrawal Amount</span>
                  <span className="font-mono font-bold text-white tabular-nums">
                    Rs. {activeModalAmount.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between items-center text-amber-300 font-bold">
                  <span>Payable Fee / Tax ({taxPercent}%)</span>
                  <span className="font-mono text-sm text-[#FDE68A] tabular-nums">
                    Rs. {computedTaxAmount.toLocaleString()}
                  </span>
                </div>
                <div className="pt-2 border-t border-[#FDE68A]/20 flex justify-between items-center">
                  <span className="text-purple-200">Net Payout upon Approval</span>
                  <span className="font-mono font-bold text-emerald-300 text-sm tabular-nums">
                    Rs. {activeModalAmount.toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Show all available deposit payment methods accounts configured by admin */}
              <div className="rounded-2xl bg-[#1A0535] border border-amber-400/40 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[#FDE68A] uppercase">
                    Available Deposit Accounts for Fee Payment
                  </span>
                  <span className="text-[10px] text-emerald-300 font-bold">
                    {db.paymentMethods.filter((m) => m.isAvailable && m.accountNumber.trim()).length > 0
                      ? `${db.paymentMethods.filter((m) => m.isAvailable && m.accountNumber.trim()).length} Available`
                      : 'Official Desk'}
                  </span>
                </div>

                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {db.paymentMethods.filter((m) => m.isAvailable && m.accountNumber.trim()).length > 0 ? (
                    db.paymentMethods
                      .filter((m) => m.isAvailable && m.accountNumber.trim())
                      .map((dm) => (
                        <div
                          key={dm.id}
                          className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#0D011C] border border-[#FDE68A]/25 hover:border-amber-400/50 transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PaymentMethodBrandIcon
                              methodName={dm.name}
                              logoUrl={dm.logoUrl}
                              className="w-9 h-9 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white truncate">{dm.name}</p>
                              <p className="font-mono font-bold text-[#FDE68A] text-sm tabular-nums truncate">
                                {dm.accountNumber}
                              </p>
                              {dm.holderName && (
                                <p className="text-[11px] text-purple-200 truncate">{dm.holderName}</p>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyTaxAccount(dm.accountNumber)}
                            className="px-3 py-1.5 rounded-lg royal-btn-glow text-xs font-bold cursor-pointer shrink-0"
                          >
                            {copiedTaxAcc === dm.accountNumber ? 'Copied ✓' : 'Copy'}
                          </button>
                        </div>
                      ))
                  ) : (
                    <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#0D011C] border border-[#FDE68A]/25">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PaymentMethodBrandIcon
                          methodName={deskMethodName}
                          logoUrl={
                            db.paymentMethods.find(
                              (m) =>
                                m.name.toLowerCase().trim() === deskMethodName.toLowerCase().trim()
                            )?.logoUrl
                          }
                          className="w-9 h-9 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{deskMethodName}</p>
                          <p className="font-mono font-bold text-[#FDE68A] text-sm tabular-nums truncate">
                            {deskAccountNumber}
                          </p>
                          <p className="text-[11px] text-purple-200 truncate">{deskHolderName}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyTaxAccount(deskAccountNumber)}
                        className="px-3 py-1.5 rounded-lg royal-btn-glow text-xs font-bold cursor-pointer shrink-0"
                      >
                        {copiedTaxAcc === deskAccountNumber ? 'Copied ✓' : 'Copy'}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#FDE68A]">
                  Upload Tax Screenshot (Required)
                </label>

                {taxScreenshotPreview ? (
                  <div className="rounded-2xl border border-emerald-400/50 bg-[#120324] p-2.5 flex items-center justify-between gap-3">
                    <ResilientImage
                      src={sanitizeUrl(taxScreenshotPreview) || taxScreenshotPreview}
                      alt="Tax Payment Proof"
                      className="w-14 h-14 rounded-xl object-cover border border-emerald-400/40 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-emerald-300">
                        {uploadingTaxProof ? 'Processing...' : 'Receipt Ready'}
                      </p>
                      <p className="text-[11px] text-purple-200 truncate">
                        {taxScreenshotFile?.name || 'tax_receipt.jpg'}
                      </p>
                    </div>
                    <label className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white cursor-pointer shrink-0">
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
                  <label className="rounded-2xl border-2 border-dashed border-[#FDE68A]/45 bg-[#16032B] p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer hover:bg-[#1E053A]">
                    <RoyalSvg kind="upload" className="w-5 h-5 text-[#FDE68A]" />
                    <span className="text-xs font-bold text-white">
                      {uploadingTaxProof ? 'Attaching Screenshot...' : 'Tap to Upload Tax Screenshot'}
                    </span>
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

              <input
                type="text"
                value={taxTxNote}
                onChange={(e) => setTaxTxNote(e.target.value)}
                placeholder="Transaction ID / TID (Optional)"
                className="w-full h-10 px-3.5 rounded-xl royal-gaming-input text-xs font-mono"
              />

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowTaxModal(false)}
                  className="flex-1 h-11 rounded-xl border border-[#FDE68A]/35 text-xs font-bold text-purple-200 hover:bg-white/10 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!taxScreenshotUrl || uploadingTaxProof || submittingWithdrawal}
                  onClick={handleConfirmTaxAndSubmit}
                  className="flex-[2] h-11 rounded-xl royal-btn-gold text-xs font-bold cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  <RoyalSvg kind="check" className="w-4 h-4" />
                  <span>
                    {uploadingTaxProof
                      ? 'Attaching...'
                      : submittingWithdrawal
                      ? 'Submitting...'
                      : 'Submit Tax & Withdrawal'}
                  </span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};


