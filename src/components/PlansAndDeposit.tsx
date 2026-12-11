import { motion } from 'motion/react';
import React, { useState } from 'react';
import { sanitizeUrl, uploadImageToImgBB } from '../lib/imgbb';
import { generateId } from '../lib/store';
import type { AppDatabase, InvestmentPlan, PaymentMethod, ScreenPreferences, User } from '../types';
import { AiIconImage, RoyalSvg, SectionThumbnailBanner } from './RoyalIcons';

interface PlansAndDepositProps {
  db: AppDatabase;
  currentUser: User;
  screenPrefs: ScreenPreferences;
  onUpdateDb: (next: AppDatabase) => void;
  onBackHome: () => void;
}

export const PlansAndDeposit: React.FC<PlansAndDepositProps> = ({
  db,
  currentUser,
  screenPrefs,
  onUpdateDb,
  onBackHome,
}) => {
  const [selectedPlan, setSelectedPlan] = useState<InvestmentPlan | null>(null);
  const [step, setStep] = useState<'method' | 'pay'>('method');
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod | null>(null);
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [note, setNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const activePlans = db.plans.filter((p) => p.isActive);
  const availableMethods = db.paymentMethods.filter((m) => m.isAvailable);

  const openPlanDeposit = (plan: InvestmentPlan) => {
    setError('');
    setSuccessMsg('');
    if (plan.price < db.settings.minDeposit) {
      setError(`Minimum deposit is Rs. ${db.settings.minDeposit.toLocaleString()}.`);
      return;
    }
    setSelectedPlan(plan);
    setSelectedMethod(null);
    setStep('method');
    setScreenshotUrl('');
    setNote('');
  };

  const handleCopyNumber = (num: string) => {
    navigator.clipboard?.writeText(num);
    setCopied(true);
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Screenshot upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmitDeposit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlan || !selectedMethod) return;
    if (!screenshotUrl) {
      setError('Please upload your payment receipt screenshot first.');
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
          transactionNote: note.trim(),
          status: 'pending',
          createdAt: new Date().toISOString(),
        },
        ...db.deposits,
      ],
    };

    onUpdateDb(nextDb);
    setSuccessMsg(
      `Deposit request for ${selectedPlan.name} (Rs. ${selectedPlan.price.toLocaleString()}) submitted! Plan activates automatically with instant first income upon Admin approval.`
    );
    setSelectedPlan(null);
  };

  return (
    <div className="space-y-6">
      <SectionThumbnailBanner
        thumb="plans"
        icon="recharge"
        title="Investment Plans & Recharge"
        subtitle="First income credited instantly upon activation · Remaining income every 24 hours"
        rightSlot={
          <button
            type="button"
            onClick={onBackHome}
            className="px-4 py-2 rounded-xl royal-btn-glow text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Back to Home
          </button>
        }
      />

      {successMsg && (
        <div className="p-4 rounded-2xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-100 text-sm font-medium">
          {successMsg}
        </div>
      )}
      {error && !selectedPlan && (
        <div className="p-4 rounded-2xl bg-red-500/20 border border-red-400/50 text-red-100 text-sm font-medium">
          {error}
        </div>
      )}

      {/* Plans Grid */}
      {activePlans.length === 0 ? (
        <div className="royal-glass-card rounded-3xl p-10 text-center">
          <AiIconImage name="recharge" alt="No Plans" className="w-14 h-14 mx-auto mb-3" />
          <h2 className="font-display text-lg font-bold text-[#FDE68A]">
            Plans Coming Soon
          </h2>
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

            return (
              <motion.div
                key={plan.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: Math.min(index * 0.05, 0.25) }}
                className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
              >
                <div className="neon-border-inner p-6 flex flex-col justify-between gap-5 h-full">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="font-display text-xl font-bold text-[#FDE68A]">
                          {plan.name}
                        </h2>
                        <p className="text-xs text-purple-200/85 mt-1">{plan.description}</p>
                      </div>
                      <span className="font-mono text-lg font-bold text-white tabular-nums whitespace-nowrap">
                        Rs. {plan.price.toLocaleString()}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5 mt-5 pt-4 border-t border-[#FDE68A]/20 text-center">
                      <div className="bg-[#1B0738]/70 rounded-xl p-2.5 border border-[#FDE68A]/20">
                        <span className="block text-[11px] text-purple-200/80">Daily Profit</span>
                        <span className="font-mono text-sm font-bold text-[#FDE68A] tabular-nums">
                          Rs. {plan.dailyProfit.toLocaleString()}
                        </span>
                      </div>
                      <div className="bg-[#1B0738]/70 rounded-xl p-2.5 border border-[#FDE68A]/20">
                        <span className="block text-[11px] text-purple-200/80">Duration</span>
                        <span className="font-mono text-sm font-bold text-white tabular-nums">
                          {plan.neverExpire ? 'No Expiry' : `${plan.durationDays} Days`}
                        </span>
                      </div>
                      <div className="bg-[#1B0738]/70 rounded-xl p-2.5 border border-[#FDE68A]/20">
                        <span className="block text-[11px] text-purple-200/80">First Income</span>
                        <span className="text-xs font-bold text-emerald-300">
                          {plan.firstIncomeMode === 'instant' ? 'Instant' : 'After 24h'}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3.5 flex items-center justify-between text-xs text-purple-200/85">
                      <span>Estimated Total Return</span>
                      <span className="font-mono font-semibold text-[#FDE68A] tabular-nums">
                        {totalReturn}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openPlanDeposit(plan)}
                    className="w-full h-12 rounded-xl royal-btn-gold font-bold text-sm cursor-pointer"
                  >
                    Recharge &amp; Activate · Rs. {plan.price.toLocaleString()}
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Deposit Checkout Modal (Payment Methods + Exact Selected Plan Amount) */}
      {selectedPlan && (
        <div className="fixed inset-0 z-50 bg-[#140529]/75 backdrop-blur-md flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="royal-glass-card w-full max-w-lg rounded-3xl overflow-hidden max-h-[90vh] flex flex-col border border-[#FDE68A]/55"
          >
            <div className="px-6 py-4 royal-velvet-card text-white flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-lg text-[#FDE68A]">
                  {step === 'method' ? 'Select Payment Method' : `Pay via ${selectedMethod?.name}`}
                </h3>
                <p className="text-xs text-purple-100 tabular-nums font-semibold">
                  Selected Plan: {selectedPlan.name} · Exact Amount: Rs.{' '}
                  {selectedPlan.price.toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlan(null)}
                className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center hover:bg-white/25 cursor-pointer"
                aria-label="Close deposit modal"
              >
                <RoyalSvg kind="close" className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {/* Exact Plan Amount Summary Banner */}
              <div className="rounded-2xl bg-[#1B0738]/75 border border-[#FDE68A]/35 px-4 py-3 flex items-center justify-between">
                <span className="text-xs text-purple-200">Payable Plan Amount</span>
                <span className="font-mono text-lg font-bold text-[#FDE68A] tabular-nums">
                  Rs. {selectedPlan.price.toLocaleString()}
                </span>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-500/20 border border-red-400/50 text-red-100 text-xs font-medium">
                  {error}
                </div>
              )}

              {step === 'method' ? (
                <div className="space-y-3">
                  {db.paymentMethods.length === 0 || availableMethods.length === 0 ? (
                    <div className="rounded-2xl bg-[#1B0738]/65 border border-[#FDE68A]/30 p-8 text-center">
                      <p className="font-display text-lg font-bold text-[#FDE68A]">Coming Soon</p>
                      <p className="text-xs text-purple-200/80 mt-1">
                        Payment gateways are currently being configured. Please check back shortly.
                      </p>
                    </div>
                  ) : (
                    <>
                      <p className="text-xs text-purple-200/85">
                        Choose an available payment method below to send Rs.{' '}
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
                              ? 'bg-[#1B0738]/40 border-purple-400/20 opacity-55 cursor-not-allowed'
                              : selectedMethod?.id === method.id
                              ? 'bg-[#4C1D95]/70 border-[#FDE68A] ring-2 ring-[#FDE68A]/40 cursor-pointer'
                              : 'bg-[#1B0738]/65 border-[#FDE68A]/25 hover:border-[#FDE68A]/65 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <img
                              src={sanitizeUrl(method.logoUrl) || undefined}
                              alt={method.name}
                              referrerPolicy="no-referrer"
                              className="w-11 h-11 rounded-xl object-cover border border-[#FDE68A]/40"
                            />
                            <div>
                              <p className="text-sm font-bold text-white">{method.name}</p>
                              <p className="text-xs text-purple-200/80">
                                {method.isAvailable
                                  ? 'Instant Receipt Verification'
                                  : 'Gateway Unavailable'}
                              </p>
                            </div>
                          </div>

                          {!method.isAvailable ? (
                            <span className="text-xs font-bold text-[#FDE68A] whitespace-nowrap">
                              Coming Soon
                            </span>
                          ) : (
                            <span className="text-xs font-semibold text-[#FDE68A]">
                              {selectedMethod?.id === method.id ? 'Selected' : 'Select'}
                            </span>
                          )}
                        </button>
                      ))}

                      <button
                        type="button"
                        disabled={!selectedMethod}
                        onClick={() => setStep('pay')}
                        className="w-full h-12 rounded-xl royal-btn-gold font-bold text-sm disabled:opacity-45 cursor-pointer mt-2"
                      >
                        Continue to Payment
                      </button>
                    </>
                  )}
                </div>
              ) : (
                selectedMethod && (
                  <form onSubmit={handleSubmitDeposit} className="space-y-4">
                    <div className="rounded-2xl bg-[#1B0738]/75 border border-[#FDE68A]/35 p-4 space-y-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={sanitizeUrl(selectedMethod.logoUrl)}
                          alt={selectedMethod.name}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-xl object-cover border border-[#FDE68A]/40"
                        />
                        <div>
                          <p className="text-sm font-bold text-white">{selectedMethod.name}</p>
                          <p className="text-xs text-[#FDE68A] font-semibold">
                            Send exactly Rs. {selectedPlan.price.toLocaleString()}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between bg-[#2B0C57]/80 rounded-xl border border-[#FDE68A]/25 px-3.5 py-2.5">
                        <div>
                          <span className="block text-[11px] text-purple-200/80">Account Number</span>
                          <span className="font-mono font-bold text-sm text-white tabular-nums">
                            {selectedMethod.accountNumber}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyNumber(selectedMethod.accountNumber)}
                          className="px-3 py-1.5 rounded-lg royal-btn-glow text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                        >
                          <RoyalSvg kind={copied ? 'check' : 'copy'} className="w-3.5 h-3.5" />
                          <span>{copied ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>

                      {selectedMethod.holderName.trim() !== '' && (
                        <div className="bg-[#2B0C57]/80 rounded-xl border border-[#FDE68A]/25 px-3.5 py-2.5">
                          <span className="block text-[11px] text-purple-200/80">
                            Account Holder Name
                          </span>
                          <span className="font-semibold text-sm text-white">
                            {selectedMethod.holderName}
                          </span>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#FDE68A] mb-1.5">
                        Upload Payment Receipt Screenshot
                      </label>
                      <label className="w-full min-h-[56px] rounded-2xl border-2 border-dashed border-[#FDE68A]/50 bg-[#1B0738]/65 hover:bg-[#2E1065]/75 flex items-center justify-center gap-2 text-xs font-semibold text-[#FDE68A] cursor-pointer px-4 py-3 transition-colors">
                        <RoyalSvg kind="upload" className="w-4 h-4" />
                        <span>
                          {uploading
                            ? 'Uploading screenshot...'
                            : screenshotUrl
                            ? 'Screenshot Uploaded · Change File'
                            : 'Select Payment Receipt Screenshot'}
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
                          className="mt-2.5 w-full max-h-44 object-contain rounded-xl border border-[#FDE68A]/35 bg-[#1B0738]/80"
                        />
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#FDE68A] mb-1.5">
                        Transaction Reference / TID (Optional)
                      </label>
                      <input
                        type="text"
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="e.g. TID 98123401"
                        className="w-full h-11 px-3.5 rounded-xl royal-gaming-input text-sm"
                      />
                    </div>

                    <div className="flex gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => setStep('method')}
                        className="px-4 h-12 rounded-xl border border-[#FDE68A]/35 text-xs font-semibold text-purple-100 hover:bg-white/10 cursor-pointer"
                      >
                        Back
                      </button>
                      <button
                        type="submit"
                        disabled={uploading || !screenshotUrl}
                        className="flex-1 h-12 rounded-xl royal-btn-gold font-bold text-sm disabled:opacity-45 cursor-pointer"
                      >
                        Submit Deposit Request
                      </button>
                    </div>
                  </form>
                )
              )}
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
};
