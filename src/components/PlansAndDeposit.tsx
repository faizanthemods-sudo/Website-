import { motion } from 'motion/react';
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { sanitizeUrl, uploadImageToImgBB } from '../lib/imgbb';
import { generateId } from '../lib/store';
import type { AppDatabase, InvestmentPlan, PaymentMethod, ScreenPreferences, User } from '../types';
import {
  AiIconImage,
  DashPngIcon,
  NavPngIcon,
  RoyalSvg,
  SectionThumbnailBanner,
} from './RoyalIcons';
import { showToast } from './ToastPortal';

interface PlansAndDepositProps {
  db: AppDatabase;
  currentUser: User;
  screenPrefs: ScreenPreferences;
  onUpdateDb: (next: AppDatabase) => void;
  onBackHome: () => void;
  onModalOpenChange?: (open: boolean) => void;
}

export const PlansAndDeposit: React.FC<PlansAndDepositProps> = ({
  db,
  currentUser,
  screenPrefs,
  onUpdateDb,
  onBackHome,
  onModalOpenChange,
}) => {
  const [selectedPlan, setSelectedPlan] = useState<InvestmentPlan | null>(null);
  const [step, setStep] = useState<'method' | 'pay'>('method');
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod | null>(null);
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Notify AppShell to temporarily hide Header & Bottom Navigation while the payment popup is open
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

  const openPlanDeposit = (plan: InvestmentPlan) => {
    setError('');
    setSuccessMsg('');
    if (plan.price < db.settings.minDeposit) {
      const msg = `Minimum deposit is Rs. ${db.settings.minDeposit.toLocaleString()}.`;
      setError(msg);
      showToast({ type: 'error', title: 'Minimum Deposit Required', message: msg });
      return;
    }
    setSelectedPlan(plan);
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
      const { url } = await uploadImageToImgBB(file, db.settings.imgbbApiKey);
      setScreenshotUrl(url);
      showToast({ type: 'success', title: 'Screenshot Uploaded', message: 'Payment receipt attached.' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Screenshot upload failed.';
      setError(msg);
      showToast({ type: 'error', title: 'Upload Failed', message: msg });
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmitDeposit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlan || !selectedMethod) return;
    if (!screenshotUrl) {
      const msg = 'Please upload your payment receipt screenshot first.';
      setError(msg);
      showToast({ type: 'error', title: 'Screenshot Required', message: msg });
      return;
    }

    const nextDb: AppDatabase = {
      ...db,
      deposits: [
        {
          id: generateId(),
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
          status: 'pending',
          createdAt: new Date().toISOString(),
        },
        ...db.deposits,
      ],
    };

    onUpdateDb(nextDb);
    const okMsg = `Deposit request for ${selectedPlan.name} (Rs. ${selectedPlan.price.toLocaleString()}) submitted! Plan activates automatically upon Admin approval.`;
    setSuccessMsg(okMsg);
    showToast({ type: 'success', title: 'Deposit Submitted', message: okMsg });
    setSelectedPlan(null);
  };

  const getPlanIcon = (index: number) => {
    const mod = index % 3;
    if (mod === 0) {
      return <DashPngIcon name="recharge" alt="" className="w-11 h-11" />;
    }
    if (mod === 1) {
      return <NavPngIcon name="plans" alt="" active className="w-11 h-11" />;
    }
    return <DashPngIcon name="reactor" alt="" className="w-11 h-11" />;
  };

  const modalPortal =
    selectedPlan && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="deposit-modal-title"
            className="fixed inset-0 z-[9000] bg-[#0D021F]/88 backdrop-blur-xl flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-lg rounded-3xl overflow-hidden max-h-[92vh] flex flex-col bg-gradient-to-b from-[#2A0959] via-[#1C063E] to-[#14042E] border border-[#FDE68A]/60 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.92),0_0_40px_-8px_rgba(168,85,247,0.5)] my-auto"
            >
              {/* Modal Top Bar */}
              <div className="px-5 sm:px-6 py-4 bg-gradient-to-r from-[#3D0D74] via-[#541499] to-[#320A61] border-b border-[#FDE68A]/35 text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#180534]/85 border border-[#FDE68A]/45 flex items-center justify-center shrink-0">
                    <DashPngIcon name="recharge" alt="Plan Checkout" className="w-8 h-8" />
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
                      {selectedPlan.name} · Exact Rs. {selectedPlan.price.toLocaleString()}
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

              {/* 2-Step Checkout Indicator */}
              <div className="px-5 sm:px-6 pt-4 pb-1 grid grid-cols-2 gap-2.5 text-xs">
                <div
                  className={`rounded-xl px-3 py-2 border font-semibold flex items-center gap-2 ${
                    step === 'method'
                      ? 'bg-[#4C1D95]/75 border-[#FDE68A]/70 text-[#FDE68A]'
                      : 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                  }`}
                >
                  <span className="font-mono font-bold">01</span>
                  <span className="truncate">Choose Gateway</span>
                </div>
                <div
                  className={`rounded-xl px-3 py-2 border font-semibold flex items-center gap-2 ${
                    step === 'pay'
                      ? 'bg-[#4C1D95]/75 border-[#FDE68A]/70 text-[#FDE68A]'
                      : 'bg-[#170533]/80 border-purple-400/25 text-purple-200/75'
                  }`}
                >
                  <span className="font-mono font-bold">02</span>
                  <span className="truncate">Upload Screenshot</span>
                </div>
              </div>

              {/* Scrollable Checkout Body */}
              <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
                {/* Exact Plan Amount Summary Banner */}
                <div className="rounded-2xl bg-[#160430]/90 border border-[#FDE68A]/40 px-4 py-3 flex items-center justify-between">
                  <div>
                    <span className="block text-[11px] text-purple-200">Payable Plan Amount</span>
                    <span className="text-xs font-semibold text-purple-100">
                      {selectedPlan.name} · Daily Rs. {selectedPlan.dailyProfit.toLocaleString()}
                    </span>
                  </div>
                  <span className="font-mono text-xl font-bold text-[#FDE68A] tabular-nums">
                    Rs. {selectedPlan.price.toLocaleString()}
                  </span>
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
                          Payment gateways are currently being configured. Please check back shortly.
                        </p>
                      </div>
                    ) : (
                      <>
                        <p className="text-xs text-purple-200/90">
                          Choose an active payment method below to send Rs.{' '}
                          {selectedPlan.price.toLocaleString()}:
                        </p>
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
                                ? 'bg-[#4C1D95]/85 border-[#FDE68A] ring-2 ring-[#FDE68A]/45 shadow-[0_0_20px_-4px_rgba(253,230,138,0.45)] cursor-pointer'
                                : 'bg-[#190537]/85 border-[#FDE68A]/30 hover:border-[#FDE68A]/70 cursor-pointer'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <img
                                src={sanitizeUrl(method.logoUrl) || undefined}
                                alt={method.name}
                                referrerPolicy="no-referrer"
                                className="w-11 h-11 rounded-xl object-cover border border-[#FDE68A]/40 shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-white truncate">
                                  {method.name}
                                </p>
                                <p className="text-xs text-purple-200/85 truncate">
                                  {method.isAvailable
                                    ? 'Screenshot Verification'
                                    : 'Gateway Unavailable'}
                                </p>
                              </div>
                            </div>

                            {!method.isAvailable ? (
                              <span className="text-xs font-bold text-[#FDE68A] whitespace-nowrap">
                                Coming Soon
                              </span>
                            ) : (
                              <span className="text-xs font-bold text-[#FDE68A] whitespace-nowrap">
                                {selectedMethod?.id === method.id ? 'Selected ✓' : 'Select'}
                              </span>
                            )}
                          </button>
                        ))}

                        <button
                          type="button"
                          disabled={!selectedMethod}
                          onClick={() => setStep('pay')}
                          className="royal-sheen-btn w-full h-12 rounded-xl royal-btn-gold font-bold text-sm disabled:opacity-45 cursor-pointer mt-2"
                        >
                          Continue to Upload Screenshot
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  selectedMethod && (
                    <form onSubmit={handleSubmitDeposit} className="space-y-4">
                      <div className="rounded-2xl bg-[#160430]/85 border border-[#FDE68A]/35 p-4 space-y-3">
                        <div className="flex items-center gap-3">
                          <img
                            src={sanitizeUrl(selectedMethod.logoUrl)}
                            alt={selectedMethod.name}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-xl object-cover border border-[#FDE68A]/40 shrink-0"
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

                      {/* Screenshot-Only Upload */}
                      <div>
                        <label className="block text-xs font-bold text-[#FDE68A] mb-2">
                          Upload Payment Screenshot
                        </label>
                        <label className="w-full min-h-[84px] rounded-2xl border-2 border-dashed border-[#FDE68A]/60 bg-[#180534]/85 hover:bg-[#2E1065]/80 flex flex-col items-center justify-center gap-1.5 text-xs font-semibold text-[#FDE68A] cursor-pointer px-4 py-4 transition-colors text-center">
                          <RoyalSvg kind="upload" className="w-5 h-5" />
                          <span>
                            {uploading
                              ? 'Uploading payment screenshot...'
                              : screenshotUrl
                              ? 'Payment Screenshot Ready · Tap to Change'
                              : 'Tap to Upload Payment Screenshot'}
                          </span>
                          <span className="text-[11px] font-normal text-purple-200/80">
                            Upload screenshot and submit your deposit request
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleScreenshotChange}
                            className="hidden"
                          />
                        </label>
                        {screenshotUrl && (
                          <img
                            src={sanitizeUrl(screenshotUrl)}
                            alt="Payment receipt preview"
                            referrerPolicy="no-referrer"
                            className="mt-3 w-full max-h-48 object-contain rounded-xl border border-[#FDE68A]/40 bg-[#120426]"
                          />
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
                          disabled={uploading || !screenshotUrl}
                          className="royal-sheen-btn flex-1 h-12 rounded-xl royal-btn-gold font-bold text-sm disabled:opacity-45 cursor-pointer"
                        >
                          Submit Deposit Request
                        </button>
                      </div>
                    </form>
                  )
                )}
              </div>
            </motion.div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="space-y-6 sm:space-y-7">
      <SectionThumbnailBanner
        thumb="plans"
        icon="recharge"
        title="Royal Investment Plans & Recharge"
        subtitle="Instant first income upon approval · Automated 24-hour royal yield cycles"
        rightSlot={
          <button
            type="button"
            onClick={onBackHome}
            className="px-4 py-2.5 rounded-xl royal-btn-glow text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            ← Back to Home
          </button>
        }
      />

      {/* Rich Treasury Overview Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4">
          <span className="block text-xs text-[#E9D5FF]">Minimum Recharge</span>
          <span className="font-mono text-lg font-bold text-[#FDE68A] tabular-nums mt-0.5 block">
            Rs. {db.settings.minDeposit.toLocaleString()}
          </span>
        </div>
        <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4">
          <span className="block text-xs text-[#E9D5FF]">Available Plans</span>
          <span className="font-mono text-lg font-bold text-white tabular-nums mt-0.5 block">
            {activePlans.length} Royal Tiers
          </span>
        </div>
        <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4">
          <span className="block text-xs text-[#E9D5FF]">Payout Cycle</span>
          <span className="font-mono text-lg font-bold text-emerald-300 tabular-nums mt-0.5 block">
            Every 24 Hours
          </span>
        </div>
        <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4">
          <span className="block text-xs text-[#E9D5FF]">Verified Gateways</span>
          <span className="font-mono text-lg font-bold text-[#FDE68A] tabular-nums mt-0.5 block">
            {availableMethods.length} Active
          </span>
        </div>
      </div>

      {successMsg && (
        <div className="p-4 rounded-2xl bg-emerald-500/20 border border-emerald-400/55 text-emerald-100 text-sm font-medium">
          {successMsg}
        </div>
      )}
      {error && !selectedPlan && (
        <div className="p-4 rounded-2xl bg-red-500/20 border border-red-400/55 text-red-100 text-sm font-medium">
          {error}
        </div>
      )}

      {/* Plans Grid */}
      {activePlans.length === 0 ? (
        <div className="royal-glow-panel rounded-3xl border border-[#FDE68A]/40 p-10 text-center">
          <AiIconImage name="recharge" alt="No Plans" className="w-14 h-14 mx-auto mb-3" />
          <h2 className="font-display text-lg font-bold text-[#FDE68A]">Plans Coming Soon</h2>
          <p className="text-xs text-purple-200/80 mt-1">
            No active investment plans have been published yet.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {activePlans.map((plan, index) => {
            const totalReturn = plan.neverExpire
              ? 'Unlimited Lifetime'
              : `Rs. ${(plan.dailyProfit * plan.durationDays).toLocaleString()}`;
            const roiPercent =
              !plan.neverExpire && plan.price > 0
                ? Math.round(((plan.dailyProfit * plan.durationDays) / plan.price) * 100)
                : null;

            return (
              <motion.div
                key={plan.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: Math.min(index * 0.05, 0.25) }}
                className={`neon-border-wrap shadow-2xl shadow-[#0D0221]/80 ${
                  screenPrefs.neonBorders ? '' : 'neon-border-static'
                }`}
              >
                <div className="neon-border-inner royal-glow-panel p-5 sm:p-6 flex flex-col justify-between gap-5 h-full">
                  <div className="space-y-4">
                    {/* Plan Header with Shiny PNG Crest & Price */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3.5 min-w-0">
                        <span className="relative w-14 h-14 rounded-2xl bg-[#180534]/90 border border-[#FDE68A]/45 flex items-center justify-center shrink-0 shadow-[0_0_20px_-4px_rgba(253,230,138,0.4)]">
                          {getPlanIcon(index)}
                        </span>
                        <div className="min-w-0">
                          <span className="block text-[11px] font-mono font-bold text-[#E9D5FF]/85">
                            Tier {String(index + 1).padStart(2, '0')} ·{' '}
                            {plan.neverExpire ? 'Lifetime Royalty' : `${plan.durationDays} Days`}
                          </span>
                          <h2 className="font-display text-xl font-bold text-[#FDE68A] truncate mt-0.5">
                            {plan.name}
                          </h2>
                          <p className="text-xs text-[#E9D5FF]/90 mt-1 line-clamp-2">
                            {plan.description}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="block text-[11px] text-[#E9D5FF]">Investment</span>
                        <span className="font-mono text-xl font-bold tabular-nums royal-brand-shine">
                          Rs. {plan.price.toLocaleString()}
                        </span>
                      </div>
                    </div>

                    {/* Quantitative Specs Grid */}
                    <div className="grid grid-cols-3 gap-2.5 pt-4 border-t border-[#FDE68A]/20 text-center">
                      <div className="bg-[#160430]/90 rounded-xl p-3 border border-[#FDE68A]/25">
                        <span className="block text-[11px] text-[#E9D5FF]">Daily Profit</span>
                        <span className="font-mono text-sm sm:text-base font-bold text-[#FDE68A] tabular-nums mt-0.5 block">
                          Rs. {plan.dailyProfit.toLocaleString()}
                        </span>
                      </div>
                      <div className="bg-[#160430]/90 rounded-xl p-3 border border-[#FDE68A]/25">
                        <span className="block text-[11px] text-[#E9D5FF]">Duration</span>
                        <span className="font-mono text-sm sm:text-base font-bold text-white tabular-nums mt-0.5 block">
                          {plan.neverExpire ? 'No Expiry' : `${plan.durationDays}d`}
                        </span>
                      </div>
                      <div className="bg-[#160430]/90 rounded-xl p-3 border border-emerald-400/30">
                        <span className="block text-[11px] text-[#E9D5FF]">First Income</span>
                        <span className="text-xs sm:text-sm font-bold text-emerald-300 mt-1 block">
                          {plan.firstIncomeMode === 'instant' ? 'Instant' : 'After 24h'}
                        </span>
                      </div>
                    </div>

                    {/* Return Summary Row */}
                    <div className="rounded-xl bg-[#160430]/80 border border-[#FDE68A]/25 px-4 py-2.5 flex items-center justify-between text-xs">
                      <span className="text-[#E9D5FF]">
                        Estimated Total Return
                        {roiPercent !== null ? ` (${roiPercent}% Total)` : ''}
                      </span>
                      <span className="font-mono font-bold text-sm text-[#FDE68A] tabular-nums">
                        {totalReturn}
                      </span>
                    </div>
                  </div>

                  {/* Primary Plan CTA */}
                  <button
                    type="button"
                    onClick={() => openPlanDeposit(plan)}
                    className="royal-sheen-btn w-full h-12 rounded-xl royal-btn-gold font-bold text-sm cursor-pointer flex items-center justify-center gap-2.5"
                  >
                    <DashPngIcon name="recharge" alt="" glow={false} className="w-6 h-6" />
                    <span>Recharge &amp; Activate · Rs. {plan.price.toLocaleString()}</span>
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {modalPortal}
    </div>
  );
};
