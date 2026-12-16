import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { createDepositApi } from '../lib/api';
import { uploadImageToImgBB } from '../lib/imgbb';
import { generateId } from '../lib/store';
import type { AppDatabase, InvestmentPlan, PaymentMethod, ScreenPreferences, User } from '../types';
import {
  AiIconImage,
  DashPngIcon,
  NavPngIcon,
  PaymentMethodBrandIcon,
  ResilientImage,
  RoyalSvg,
} from './RoyalIcons';
import { showToast } from './ToastPortal';

interface PlansAndDepositProps {
  db: AppDatabase;
  currentUser: User;
  screenPrefs: ScreenPreferences;
  onUpdateDb: (next: AppDatabase, options?: { skipRemote?: boolean }) => void;
  onBackHome: () => void;
  onModalOpenChange?: (open: boolean) => void;
  onOpenPlanList: () => void;
}

export const PlansAndDeposit: React.FC<PlansAndDepositProps> = ({
  db,
  currentUser,
  screenPrefs,
  onUpdateDb,
  onBackHome,
  onModalOpenChange,
  onOpenPlanList,
}) => {
  const [selectedPlan, setSelectedPlan] = useState<InvestmentPlan | null>(null);
  const [step, setStep] = useState<'method' | 'pay'>('method');
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod | null>(null);
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    onModalOpenChange?.(Boolean(selectedPlan));
  }, [selectedPlan, onModalOpenChange]);

  useEffect(() => {
    return () => {
      onModalOpenChange?.(false);
    };
  }, [onModalOpenChange]);

  const activePlans = db.plans.filter((p) => p.isActive);
  const availableMethods = db.paymentMethods.filter((m) => m.isAvailable);
  const discountPct = db.settings.discountEnabled
    ? Math.min(90, Math.max(0, Number(db.settings.discountPercent || 0)))
    : 0;
  const isOfferTheme = discountPct > 0;

  const getEffectivePrice = (price: number) =>
    discountPct > 0 ? Math.max(1, Math.round(price * (1 - discountPct / 100))) : price;

  const minDiscountedPrice = activePlans.length
    ? Math.min(...activePlans.map((p) => getEffectivePrice(p.price)))
    : db.settings.minDeposit;
  const maxSavingsAmount = activePlans.length
    ? Math.max(...activePlans.map((p) => Math.max(0, p.price - getEffectivePrice(p.price))))
    : 0;
  const selectedOriginalPrice = selectedPlan
    ? db.plans.find((p) => p.id === selectedPlan.id)?.price ?? selectedPlan.price
    : 0;

  const openPlanDeposit = (plan: InvestmentPlan) => {
    setError('');
    setSuccessMsg('');
    const effectivePrice = getEffectivePrice(plan.price);
    if (!discountPct && effectivePrice < db.settings.minDeposit) {
      const msg = `Minimum deposit is Rs. ${db.settings.minDeposit.toLocaleString()}.`;
      setError(msg);
      showToast({ type: 'error', title: 'Minimum Deposit Required', message: msg });
      return;
    }
    setSelectedPlan({ ...plan, price: effectivePrice });
    setSelectedMethod(null);
    setStep('method');
    setScreenshotUrl('');
  };

  const closeDepositModal = () => {
    setSelectedPlan(null);
    setError('');
  };

  const handleCopyNumber = (num: string) => {
    navigator.clipboard?.writeText(num);
    setCopied(true);
    showToast({ type: 'info', title: 'Account Number Copied', message: num });
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleScreenshotChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const { url } = await uploadImageToImgBB(file, 'deposit');
      setScreenshotUrl(url);
      showToast({
        type: 'success',
        title: 'Screenshot Uploaded',
        message: 'Payment receipt attached.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Screenshot upload failed.';
      setError(msg);
      showToast({ type: 'error', title: 'Upload Failed', message: msg });
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmitDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlan || !selectedMethod || submitting) return;
    if (!screenshotUrl) {
      const msg = 'Please upload your payment receipt screenshot first.';
      setError(msg);
      showToast({ type: 'error', title: 'Screenshot Required', message: msg });
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const res = await createDepositApi({
        planId: selectedPlan.id,
        methodId: selectedMethod.id,
        amount: selectedPlan.price,
        screenshotUrl,
      });
      if (!res.ok) {
        const msg = res.error || 'Could not submit deposit request.';
        setError(msg);
        showToast({ type: 'error', title: 'Deposit Failed', message: msg });
        return;
      }

      const createdDeposit = res.deposit ?? {
        id: res.id || generateId(),
        userId: currentUser.id,
        userName: currentUser.name,
        userPhone: currentUser.phone,
        planId: selectedPlan.id,
        planName: selectedPlan.name,
        amount: selectedPlan.price,
        methodId: selectedMethod.id,
        methodName: selectedMethod.name,
        screenshotUrl,
        transactionNote: '',
        status: 'pending' as const,
        createdAt: new Date().toISOString(),
      };

      const nextDb: AppDatabase = {
        ...db,
        deposits: [createdDeposit, ...db.deposits],
      };

      onUpdateDb(nextDb, { skipRemote: true });
      const okMsg = `Deposit request for ${selectedPlan.name} (Rs. ${createdDeposit.amount.toLocaleString()}) submitted! Plan activates automatically upon Admin approval.`;
      setSuccessMsg(okMsg);
      showToast({ type: 'success', title: 'Deposit Submitted', message: okMsg });
      setSelectedPlan(null);
    } finally {
      setSubmitting(false);
    }
  };

  const getPlanIcon = (index: number) => {
    const mod = index % 3;
    if (mod === 0) {
      return <DashPngIcon name="recharge" alt="" className="w-8 h-8" />;
    }
    if (mod === 1) {
      return <NavPngIcon name="plans" alt="" active className="w-8 h-8" />;
    }
    return <DashPngIcon name="reactor" alt="" className="w-8 h-8" />;
  };

  const modalPortal =
    selectedPlan && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="deposit-modal-title"
            className="fixed inset-0 z-[9400] bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          >
            <div
              className={`w-full max-w-lg rounded-3xl overflow-hidden max-h-[92vh] flex flex-col border shadow-2xl my-auto page-enter ${
                isOfferTheme
                  ? 'bg-gradient-to-b from-[#08392D] via-[#06261E] to-[#1D0716] border-[#FDE047]/70'
                  : 'bg-gradient-to-b from-[#2A0959] via-[#1C063E] to-[#14042E] border-[#FDE68A]/60'
              }`}
            >
              {/* Modal Top Bar */}
              <div
                className={`px-5 py-4 border-b text-white flex items-center justify-between gap-3 ${
                  isOfferTheme
                    ? 'bg-gradient-to-r from-[#0B4A3A] via-[#9F1239]/80 to-[#093A2E] border-[#FDE047]/40'
                    : 'bg-gradient-to-r from-[#3D0D74] via-[#541499] to-[#320A61] border-[#FDE68A]/35'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                      isOfferTheme
                        ? 'bg-[#041D17]/90 border-[#FDE047]/55'
                        : 'bg-[#180534]/85 border-[#FDE68A]/45'
                    }`}
                  >
                    <DashPngIcon name="recharge" alt="Plan Checkout" className="w-7 h-7" />
                  </div>
                  <div className="min-w-0">
                    <h3
                      id="deposit-modal-title"
                      className="font-display font-bold text-base sm:text-lg text-[#FDE68A] truncate"
                    >
                      {step === 'method'
                        ? 'Select Payment Method'
                        : `Pay via ${selectedMethod?.name}`}
                    </h3>
                    <p className="text-xs text-purple-100 tabular-nums font-semibold truncate">
                      {selectedPlan.name} · Rs. {selectedPlan.price.toLocaleString()}
                      {isOfferTheme ? ` (${discountPct}% OFF)` : ''}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closeDepositModal}
                  className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 border border-[#FDE68A]/35 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                  aria-label="Close deposit modal"
                >
                  <RoyalSvg kind="close" className="w-4 h-4 text-white" />
                </button>
              </div>

              {/* 2-Step Indicator */}
              <div className="px-5 pt-3.5 pb-1 grid grid-cols-2 gap-2.5 text-xs">
                <div
                  className={`rounded-xl px-3 py-2 border font-semibold flex items-center gap-2 ${
                    step === 'method'
                      ? isOfferTheme
                        ? 'bg-emerald-900/75 border-[#FDE047]/70 text-[#FDE047]'
                        : 'bg-[#4C1D95]/75 border-[#FDE68A]/70 text-[#FDE68A]'
                      : 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                  }`}
                >
                  <span className="font-mono font-bold">01</span>
                  <span className="truncate">Choose Gateway</span>
                </div>
                <div
                  className={`rounded-xl px-3 py-2 border font-semibold flex items-center gap-2 ${
                    step === 'pay'
                      ? isOfferTheme
                        ? 'bg-emerald-900/75 border-[#FDE047]/70 text-[#FDE047]'
                        : 'bg-[#4C1D95]/75 border-[#FDE68A]/70 text-[#FDE68A]'
                      : isOfferTheme
                      ? 'bg-[#041E17]/80 border-emerald-400/25 text-emerald-100/70'
                      : 'bg-[#170533]/80 border-purple-400/25 text-purple-200/75'
                  }`}
                >
                  <span className="font-mono font-bold">02</span>
                  <span className="truncate">Upload Receipt</span>
                </div>
              </div>

              {/* Body */}
              <div className="p-5 overflow-y-auto space-y-4">
                <div
                  className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 ${
                    isOfferTheme
                      ? 'bg-[#041C16]/90 border-[#FDE047]/45'
                      : 'bg-[#160430]/90 border-[#FDE68A]/40'
                  }`}
                >
                  <div className="min-w-0">
                    <span className="block text-[11px] text-purple-200">
                      {isOfferTheme ? `Offer Price (${discountPct}% OFF Applied)` : 'Payable Amount'}
                    </span>
                    <span className="text-xs font-semibold text-purple-100 truncate block">
                      {selectedPlan.name} · Daily Rs. {selectedPlan.dailyProfit.toLocaleString()}
                    </span>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    {isOfferTheme && selectedOriginalPrice > selectedPlan.price && (
                      <span className="block font-mono text-xs line-through text-rose-300/80">
                        Rs. {selectedOriginalPrice.toLocaleString()}
                      </span>
                    )}
                    <span className="font-mono text-xl font-bold text-[#FDE68A]">
                      Rs. {selectedPlan.price.toLocaleString()}
                    </span>
                  </div>
                </div>

                {error && (
                  <div className="p-3 rounded-xl bg-red-500/20 border border-red-400/55 text-red-100 text-xs font-medium">
                    {error}
                  </div>
                )}

                {step === 'method' ? (
                  <div className="space-y-3">
                    {db.paymentMethods.length === 0 || availableMethods.length === 0 ? (
                      <div className="rounded-2xl bg-[#160430]/80 border border-[#FDE68A]/30 p-8 text-center">
                        <p className="font-display text-lg font-bold text-[#FDE68A]">
                          Coming Soon
                        </p>
                        <p className="text-xs text-purple-200/80 mt-1">
                          Payment gateways are currently unavailable. Please check back shortly.
                        </p>
                      </div>
                    ) : (
                      <>
                        {db.paymentMethods.map((method) => (
                          <button
                            key={method.id}
                            type="button"
                            disabled={!method.isAvailable}
                            onClick={() => setSelectedMethod(method)}
                            className={`w-full p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-left transition-all ${
                              !method.isAvailable
                                ? 'bg-[#160430]/50 border-purple-400/20 opacity-55 cursor-not-allowed'
                                : selectedMethod?.id === method.id
                                ? 'bg-[#4C1D95]/85 border-[#FDE68A] ring-2 ring-[#FDE68A]/45 cursor-pointer'
                                : 'bg-[#190537]/85 border-[#FDE68A]/30 hover:border-[#FDE68A]/70 cursor-pointer'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <PaymentMethodBrandIcon
                                methodName={method.name}
                                logoUrl={method.logoUrl}
                                className="w-10 h-10 shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-white truncate">
                                  {method.name}
                                </p>
                                <p className="text-xs text-purple-200/85 truncate">
                                  {method.isAvailable ? 'Fast Verification' : 'Unavailable'}
                                </p>
                              </div>
                            </div>

                            <span className="text-xs font-bold text-[#FDE68A] whitespace-nowrap">
                              {!method.isAvailable
                                ? 'Unavailable'
                                : selectedMethod?.id === method.id
                                ? 'Selected ✓'
                                : 'Select'}
                            </span>
                          </button>
                        ))}

                        <button
                          type="button"
                          disabled={!selectedMethod}
                          onClick={() => setStep('pay')}
                          className="royal-sheen-btn w-full h-12 rounded-xl royal-btn-gold font-bold text-sm disabled:opacity-45 cursor-pointer mt-2"
                        >
                          Continue
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  selectedMethod && (
                    <form onSubmit={handleSubmitDeposit} className="space-y-4">
                      <div className="rounded-2xl bg-[#160430]/85 border border-[#FDE68A]/35 p-4 space-y-3">
                        <div className="flex items-center gap-3">
                          <PaymentMethodBrandIcon
                            methodName={selectedMethod.name}
                            logoUrl={selectedMethod.logoUrl}
                            className="w-10 h-10 shrink-0"
                          />
                          <div>
                            <p className="text-sm font-bold text-white">{selectedMethod.name}</p>
                            <p className="text-xs text-[#FDE68A] font-semibold">
                              Send exactly Rs. {selectedPlan.price.toLocaleString()}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-3 bg-[#2B0C57]/85 rounded-xl border border-[#FDE68A]/30 px-3.5 py-2.5">
                          <div className="min-w-0">
                            <span className="block text-[11px] text-purple-200/85">
                              Account Number
                            </span>
                            <span className="font-mono font-bold text-sm text-white tabular-nums break-all">
                              {selectedMethod.accountNumber}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyNumber(selectedMethod.accountNumber)}
                            className="px-3.5 py-1.5 rounded-lg royal-btn-glow text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                          >
                            <RoyalSvg kind={copied ? 'check' : 'copy'} className="w-3.5 h-3.5" />
                            <span>{copied ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>

                        {selectedMethod.holderName.trim() !== '' && (
                          <div className="bg-[#2B0C57]/85 rounded-xl border border-[#FDE68A]/30 px-3.5 py-2.5">
                            <span className="block text-[11px] text-purple-200/85">
                              Account Holder Name
                            </span>
                            <span className="font-semibold text-sm text-white">
                              {selectedMethod.holderName}
                            </span>
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-[#FDE68A] mb-2">
                          Upload Payment Screenshot
                        </label>
                        <label className="w-full min-h-[76px] rounded-2xl border-2 border-dashed border-[#FDE68A]/60 bg-[#180534]/85 hover:bg-[#2E1065]/80 flex flex-col items-center justify-center gap-1 text-xs font-semibold text-[#FDE68A] cursor-pointer px-4 py-3 transition-colors text-center">
                          <RoyalSvg kind="upload" className="w-5 h-5" />
                          <span>
                            {uploading
                              ? 'Processing receipt...'
                              : screenshotUrl
                              ? 'Payment Receipt Attached · Tap to Change'
                              : 'Tap to Upload Payment Receipt'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleScreenshotChange}
                            className="hidden"
                          />
                        </label>
                        {screenshotUrl && (
                          <div className="mt-3 rounded-xl border border-[#FDE68A]/40 bg-[#120426] p-1.5 flex items-center justify-center">
                            <ResilientImage
                              src={screenshotUrl}
                              alt="Payment receipt preview"
                              fallbackLabel="Receipt Attached"
                              className="max-h-44 max-w-full object-contain rounded-lg"
                            />
                          </div>
                        )}
                      </div>

                      <div className="flex gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => setStep('method')}
                          className="px-4 h-12 rounded-xl border border-[#FDE68A]/40 text-xs font-semibold text-purple-100 hover:bg-white/10 cursor-pointer"
                        >
                          Back
                        </button>
                        <button
                          type="submit"
                          disabled={uploading || submitting || !screenshotUrl}
                          className="royal-sheen-btn flex-1 h-12 rounded-xl royal-btn-gold font-bold text-sm disabled:opacity-45 cursor-pointer"
                        >
                          {submitting ? 'Submitting...' : 'Submit Deposit Request'}
                        </button>
                      </div>
                    </form>
                  )
                )}
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="space-y-4 pb-8">
      {/* Compact Header Strip with "Plan List" Button */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <NavPngIcon name="plans" alt="Plans" active className="w-6 h-6 sm:w-7 sm:h-7 shrink-0" />
          <h1 className="font-display text-base sm:text-xl font-bold text-[#FDE68A] truncate">
            Investment Plans
          </h1>
          {discountPct > 0 && (
            <span className="px-2 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-[10px] font-extrabold whitespace-nowrap shrink-0">
              {discountPct}% OFF
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenPlanList}
            className="px-2.5 sm:px-3.5 py-2 rounded-xl royal-btn-gold text-[11px] sm:text-xs font-extrabold cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1"
          >
            <span>📜</span>
            <span className="sm:hidden">Plan List</span>
            <span className="hidden sm:inline">View Plan List</span>
          </button>
          <button
            type="button"
            onClick={onBackHome}
            className="px-2.5 sm:px-3 py-2 rounded-xl royal-btn-glow text-[11px] sm:text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
          >
            Back
          </button>
        </div>
      </div>

      {discountPct > 0 && (
        <div className="relative overflow-hidden rounded-3xl border-2 border-[#FDE047]/80 bg-gradient-to-br from-[#0A4033] via-[#062921] to-[#2C0921] p-4 sm:p-5 shadow-[0_12px_36px_-10px_rgba(253,224,71,0.35)]">
          <div className="absolute -right-8 -top-8 w-32 h-32 bg-amber-400/20 rounded-full blur-2xl pointer-events-none" />
          <div className="absolute -left-8 -bottom-8 w-32 h-32 bg-emerald-400/20 rounded-full blur-2xl pointer-events-none" />

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
            <div className="space-y-1.5 min-w-0">
              <p className="text-[11px] font-black uppercase tracking-wider text-[#FDE047]">
                🎊 Celebration Offer · Limited Time
              </p>
              <h2 className="font-display font-extrabold text-lg sm:text-2xl text-white leading-tight text-balance">
                Mega <span className="text-[#FDE047] whitespace-nowrap">{discountPct}% OFF</span> on All Investment Plans
              </h2>
              <p className="text-xs text-emerald-100/90 tabular-nums">
                {activePlans.length} Plans Discounted · Starter Rs. {minDiscountedPrice.toLocaleString()} · Save up to Rs. {maxSavingsAmount.toLocaleString()}
              </p>
            </div>

            <div className="shrink-0 rounded-2xl bg-black/35 border border-[#FDE047]/45 px-4 py-2.5 text-center sm:text-right tabular-nums">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-emerald-200/85">
                Instant Discount
              </span>
              <span className="font-mono font-black text-2xl sm:text-3xl text-[#FDE047] leading-none">
                -{discountPct}%
              </span>
            </div>
          </div>
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/20 border border-emerald-400/55 text-emerald-100 text-xs sm:text-sm font-medium">
          {successMsg}
        </div>
      )}
      {error && !selectedPlan && (
        <div className="p-3.5 rounded-2xl bg-red-500/20 border border-red-400/55 text-red-100 text-xs sm:text-sm font-medium">
          {error}
        </div>
      )}

      {/* Plan Cards Grid: Celebration Emerald-Gold-Ruby Edition when Discount is ON, Royal Purple & Gold when OFF */}
      {activePlans.length === 0 ? (
        <div className="royal-glow-panel rounded-3xl border border-[#FDE68A]/40 p-10 text-center">
          <AiIconImage name="recharge" alt="No Plans" className="w-14 h-14 mx-auto mb-3" />
          <h2 className="font-display text-lg font-bold text-[#FDE68A]">Plans Coming Soon</h2>
          <p className="text-xs text-purple-200/80 mt-1">
            No active investment plans have been published yet.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {activePlans.map((plan, index) => {
            const effectivePrice = getEffectivePrice(plan.price);
            const savedAmount = Math.max(0, plan.price - effectivePrice);
            const totalReturn = plan.neverExpire
              ? 'Lifetime'
              : `Rs. ${(plan.dailyProfit * plan.durationDays).toLocaleString()}`;

            return (
              <div
                key={plan.id}
                className={`neon-border-wrap shadow-xl ${
                  isOfferTheme ? 'shadow-[#041813]/90' : 'shadow-[#0D0221]/80'
                } ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
              >
                <div
                  className={`neon-border-inner rounded-[20px] p-4 flex flex-col gap-3.5 h-full relative overflow-hidden ${
                    isOfferTheme
                      ? 'bg-gradient-to-br from-[#0A4032] via-[#062921] to-[#26081E]'
                      : 'bg-gradient-to-br from-[#2B0A59] via-[#1C063E] to-[#14042E]'
                  }`}
                >
                  {isOfferTheme && (
                    <div
                      aria-hidden="true"
                      className="absolute -right-8 -top-8 w-28 h-28 rounded-full bg-amber-400/10 blur-2xl pointer-events-none"
                    />
                  )}

                  {/* Top Row: Crest + Tier/Rating/Name (Left) | Share Value / Investment Price (Right) */}
                  <div className="relative z-10 flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-12 h-12 rounded-2xl border-2 flex items-center justify-center shrink-0 ${
                          isOfferTheme
                            ? 'bg-[#041D17] border-[#FDE047]/80 shadow-[0_0_18px_-4px_rgba(253,224,71,0.5)]'
                            : 'bg-[#15042E] border-[#FDE68A]/65 shadow-[0_0_16px_-4px_rgba(253,230,138,0.4)]'
                        }`}
                      >
                        {getPlanIcon(index)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold whitespace-nowrap">
                          <span className={isOfferTheme ? 'text-[#FDE047]' : 'text-[#FDE68A]'}>
                            VIP {index + 1}
                          </span>
                          <span className="text-white/35">·</span>
                          <span className="text-amber-300">★ 4.9</span>
                          {isOfferTheme && (
                            <>
                              <span className="text-white/35">·</span>
                              <span className="text-rose-300 font-extrabold">-{discountPct}% OFF</span>
                            </>
                          )}
                        </div>
                        <h2 className="font-display text-base sm:text-lg font-bold text-white truncate mt-0.5">
                          {plan.name}
                        </h2>
                      </div>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <span className="block text-[9.5px] font-bold tracking-wider uppercase text-purple-200/75">
                        {isOfferTheme ? 'Offer Price' : 'Investment'}
                      </span>
                      {isOfferTheme && (
                        <span className="block font-mono text-[11px] text-rose-300/85 line-through">
                          Rs. {plan.price.toLocaleString()}
                        </span>
                      )}
                      <span
                        className={`font-mono text-lg sm:text-xl font-extrabold block leading-tight ${
                          isOfferTheme ? 'text-[#FDE047]' : 'text-[#FDE68A]'
                        }`}
                      >
                        Rs. {effectivePrice.toLocaleString()}
                      </span>
                      {isOfferTheme && savedAmount > 0 && (
                        <span className="block text-[10px] font-bold text-emerald-300">
                          Save Rs. {savedAmount.toLocaleString()}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Middle 3-Column Spec Box */}
                  <div
                    className={`relative z-10 rounded-xl border grid grid-cols-3 py-2.5 px-1 text-center ${
                      isOfferTheme
                        ? 'bg-[#031B15]/90 border-[#FDE047]/35 divide-x divide-[#FDE047]/20'
                        : 'bg-[#14032C]/90 border-[#FDE68A]/25 divide-x divide-[#FDE68A]/20'
                    }`}
                  >
                    <div className="px-1 min-w-0">
                      <span className="block text-[9px] min-[375px]:text-[9.5px] font-semibold tracking-wider uppercase text-purple-200/75 truncate">
                        Daily Return
                      </span>
                      <span className="font-mono text-[11px] min-[375px]:text-xs sm:text-sm font-extrabold text-emerald-300 tabular-nums mt-0.5 block truncate">
                        +Rs. {plan.dailyProfit.toLocaleString()}
                      </span>
                    </div>

                    <div className="px-1 min-w-0">
                      <span className="block text-[9px] min-[375px]:text-[9.5px] font-semibold tracking-wider uppercase text-purple-200/75 truncate">
                        Tenure
                      </span>
                      <span className="font-mono text-[11px] min-[375px]:text-xs sm:text-sm font-extrabold text-white tabular-nums mt-0.5 block truncate">
                        {plan.neverExpire ? 'Lifetime' : `${plan.durationDays} Days`}
                      </span>
                    </div>

                    <div className="px-1 min-w-0">
                      <span className="block text-[9px] min-[375px]:text-[9.5px] font-semibold tracking-wider uppercase text-purple-200/75 truncate">
                        Total ROI
                      </span>
                      <span className="font-mono text-[11px] min-[375px]:text-xs sm:text-sm font-extrabold text-[#FDE68A] tabular-nums mt-0.5 block truncate">
                        {totalReturn}
                      </span>
                    </div>
                  </div>

                  {/* Bottom Row: Fixed ROI Guaranteed + Action CTA */}
                  <div className="relative z-10 flex items-center justify-between gap-3 pt-0.5 mt-auto">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300 min-w-0 truncate">
                      <RoyalSvg kind="admin" className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {plan.firstIncomeMode === 'instant'
                          ? 'Instant First Profit'
                          : 'Fixed ROI Guaranteed'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => openPlanDeposit(plan)}
                      className="royal-sheen-btn px-4 sm:px-5 py-2 rounded-full royal-btn-gold text-xs font-extrabold cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 shadow-md"
                    >
                      <span>{isOfferTheme ? `Claim ${discountPct}% OFF` : 'Activate'}</span>
                      <RoyalSvg kind="chevron" className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalPortal}
    </div>
  );
};
