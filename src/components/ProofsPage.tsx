import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { sanitizeUrl, uploadImageToImgBB } from '../lib/imgbb';
import { generateId } from '../lib/store';
import { deleteProofFromSupabase } from '../lib/supabase';
import type { AppDatabase, ScreenPreferences, User, WithdrawalProof } from '../types';
import {
  NavPngIcon,
  ProofsPngIcon,
  RoyalSvg,
  SectionThumbnailBanner,
} from './RoyalIcons';
import { showToast } from './ToastPortal';

interface ProofsPageProps {
  db: AppDatabase;
  currentUser: User;
  screenPrefs: ScreenPreferences;
  onUpdateDb: (next: AppDatabase) => void;
  onModalOpenChange?: (isOpen: boolean) => void;
}

export const ProofsPage: React.FC<ProofsPageProps> = ({
  db,
  currentUser,
  screenPrefs,
  onUpdateDb,
  onModalOpenChange,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [previewProof, setPreviewProof] = useState<WithdrawalProof | null>(null);
  const [confirmDeleteProof, setConfirmDeleteProof] = useState<WithdrawalProof | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [adminViewFilter, setAdminViewFilter] = useState<'approved' | 'all'>('approved');

  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [comment, setComment] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const isAdmin = currentUser.role === 'admin';

  useEffect(() => {
    const anyModalOpen = Boolean(modalOpen || previewProof || confirmDeleteProof);
    onModalOpenChange?.(anyModalOpen);
    return () => {
      onModalOpenChange?.(false);
    };
  }, [modalOpen, previewProof, confirmDeleteProof, onModalOpenChange]);

  const approvedProofs = db.proofs.filter((p) => p.status === 'approved');
  const displayedProofs =
    isAdmin && adminViewFilter === 'all' ? db.proofs : approvedProofs;
  const myPendingProofs = db.proofs.filter(
    (p) => p.userId === currentUser.id && p.status !== 'approved'
  );

  const totalRewardsDistributed = approvedProofs.reduce(
    (sum, p) => sum + Math.max(0, Number(p.rewardAmount || 0)),
    0
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const { url } = await uploadImageToImgBB(file, db.settings.imgbbApiKey);
      setScreenshotUrl(url);
      showToast({
        type: 'success',
        title: 'Screenshot Ready',
        message: 'Withdrawal screenshot attached.',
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

  const handleSubmitProof = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!screenshotUrl) {
      const msg = 'Please upload your withdrawal screenshot first.';
      setError(msg);
      showToast({ type: 'error', title: 'Screenshot Missing', message: msg });
      return;
    }
    if (comment.trim().length < 3) {
      const msg = 'Please write a short comment about your payout experience.';
      setError(msg);
      showToast({ type: 'error', title: 'Comment Required', message: msg });
      return;
    }

    const nextDb: AppDatabase = {
      ...db,
      proofs: [
        {
          id: generateId(),
          userId: currentUser.id,
          userName: currentUser.name,
          screenshotUrl,
          comment: comment.trim(),
          rewardAmount: 0,
          status: 'pending',
          createdAt: new Date().toISOString(),
        },
        ...db.proofs,
      ],
    };

    onUpdateDb(nextDb);
    setModalOpen(false);
    setScreenshotUrl('');
    setComment('');
    const okMsg =
      'Proof submitted! Once Admin approves your withdrawal screenshot, it will appear here and earn you a Rs. 1–10 reward.';
    setSuccess(okMsg);
    showToast({ type: 'success', title: 'Proof Submitted', message: okMsg });
  };

  const handleConfirmDeleteProof = async () => {
    if (!isAdmin || !confirmDeleteProof || deletingId) return;
    const target = confirmDeleteProof;
    setDeletingId(target.id);

    const deleteRes = await deleteProofFromSupabase(target.id);
    if (!deleteRes.ok) {
      setDeletingId(null);
      showToast({
        type: 'error',
        title: 'Database Delete Failed',
        message: deleteRes.error || 'Could not remove proof from database.',
      });
      return;
    }

    const nextDb: AppDatabase = {
      ...db,
      proofs: db.proofs.filter((p) => p.id !== target.id),
    };
    onUpdateDb(nextDb);

    if (previewProof?.id === target.id) {
      setPreviewProof(null);
    }
    setConfirmDeleteProof(null);
    setDeletingId(null);

    showToast({
      type: 'success',
      title: 'Proof Deleted',
      message: `Removed ${target.userName}'s proof from the database and all users' views.`,
    });
  };

  const ultraGlow = screenPrefs.glowIntensity === 'ultra';

  return (
    <div className="space-y-7 pb-6">
      <SectionThumbnailBanner
        thumb="proofs"
        icon="proofs"
        title="Verified Withdrawal Proofs"
        subtitle="Explore real community payout receipts & claim a Rs. 1–10 bonus on every approved share"
        rightSlot={
          <button
            type="button"
            onClick={() => {
              setModalOpen(true);
              setError('');
              setSuccess('');
            }}
            className="min-h-[48px] px-5 py-2.5 rounded-2xl royal-sheen-btn royal-btn-gold text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2.5 cursor-pointer whitespace-nowrap"
          >
            <ProofsPngIcon
              name="camera"
              alt="Upload Proof"
              glow={false}
              className="w-6 h-6 shrink-0"
            />
            <span>Upload Screenshot</span>
          </button>
        }
      />

      {/* Proofs Showcase Highlight Strip */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="grid grid-cols-1 sm:grid-cols-3 gap-4"
      >
        <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4 flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#2D0B5C]/90 border border-[#FDE68A]/45 flex items-center justify-center shrink-0">
            <ProofsPngIcon name="trophy" alt="Verified Payouts" className="w-9 h-9" />
          </div>
          <div className="min-w-0">
            <span className="block text-xs text-purple-200/80">Verified Payouts</span>
            <span className="font-mono font-bold text-xl text-[#FDE68A] tabular-nums block">
              {approvedProofs.length} Receipts
            </span>
          </div>
        </div>

        <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4 flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#2D0B5C]/90 border border-emerald-400/40 flex items-center justify-center shrink-0">
            <ProofsPngIcon name="coin" alt="Share Rewards" className="w-9 h-9" />
          </div>
          <div className="min-w-0">
            <span className="block text-xs text-purple-200/80">Proof Bonus Paid</span>
            <span className="font-mono font-bold text-xl text-emerald-300 tabular-nums block">
              Rs. {totalRewardsDistributed.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-[#2D0B5C]/90 border border-purple-400/45 flex items-center justify-center shrink-0">
              <ProofsPngIcon name="camera" alt="Share Reward" className="w-9 h-9" />
            </div>
            <div className="min-w-0">
              <span className="block text-xs text-purple-200/80">Instant Share Bonus</span>
              <span className="font-mono font-bold text-base text-white tabular-nums block">
                Rs. 1–10 Reward
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setModalOpen(true);
              setError('');
              setSuccess('');
            }}
            className="min-h-[40px] px-3.5 rounded-xl royal-btn-glow text-xs font-bold shrink-0 cursor-pointer"
          >
            Share
          </button>
        </div>
      </motion.section>

      {success && (
        <div className="p-4 rounded-2xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-100 text-sm font-medium flex items-center gap-3">
          <ProofsPngIcon name="trophy" alt="Submitted" className="w-8 h-8 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* User's Recent Pending / Rejected Submissions */}
      {myPendingProofs.length > 0 && (
        <section
          className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
        >
          <div className="neon-border-inner royal-glow-panel p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <NavPngIcon name="proofs" alt="Your Submissions" className="w-7 h-7" active />
                <h2 className="font-display text-sm font-bold text-[#FDE68A]">
                  Your Recent Submissions ({myPendingProofs.length})
                </h2>
              </div>
              <span className="text-[11px] text-purple-200/75">Awaiting verification</span>
            </div>
            <div className="space-y-2.5">
              {myPendingProofs.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-3 bg-[#180534]/80 rounded-2xl px-3.5 py-2.5 border border-[#FDE68A]/25 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={sanitizeUrl(p.screenshotUrl)}
                      alt="Submitted screenshot"
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-lg object-cover border border-[#FDE68A]/35 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-white font-semibold">{p.comment}</p>
                      <p className="text-[11px] text-purple-200/70 tabular-nums">
                        Submitted {new Date(p.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-bold ${
                        p.status === 'rejected' ? 'text-rose-300' : 'text-[#FDE68A]'
                      }`}
                    >
                      {p.status === 'rejected' ? 'Rejected' : 'Pending Review'}
                    </span>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteProof(p)}
                        className="min-h-[36px] px-2.5 rounded-lg bg-rose-600/85 hover:bg-rose-500 border border-rose-300/50 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <RoyalSvg kind="trash" className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Gallery Header & Admin Filter Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <ProofsPngIcon name="trophy" alt="Showcase" className="w-9 h-9 shrink-0" />
          <div>
            <h2 className="font-display font-bold text-lg text-[#FDE68A]">
              {isAdmin && adminViewFilter === 'all'
                ? `All Withdrawal Proofs (${db.proofs.length})`
                : `Community Payout Showcase (${approvedProofs.length})`}
            </h2>
            <p className="text-xs text-purple-200/80">
              Tap any receipt image to view full proof details
            </p>
          </div>
        </div>

        {isAdmin && (
          <div className="inline-flex rounded-xl bg-[#180534]/90 border border-[#FDE68A]/35 p-1 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setAdminViewFilter('approved')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                adminViewFilter === 'approved'
                  ? 'royal-btn-gold text-[#1E073B]'
                  : 'text-purple-200 hover:text-white'
              }`}
            >
              Approved ({approvedProofs.length})
            </button>
            <button
              type="button"
              onClick={() => setAdminViewFilter('all')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                adminViewFilter === 'all'
                  ? 'royal-btn-gold text-[#1E073B]'
                  : 'text-purple-200 hover:text-white'
              }`}
            >
              All ({db.proofs.length})
            </button>
          </div>
        )}
      </div>

      {/* Community Proofs Grid */}
      {displayedProofs.length === 0 ? (
        <div
          className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
        >
          <div className="neon-border-inner royal-glow-panel p-10 text-center flex flex-col items-center">
            <div className="w-16 h-16 rounded-2xl bg-[#2B0A59]/85 border border-[#FDE68A]/45 flex items-center justify-center mb-3 shadow-[0_0_24px_-4px_rgba(253,230,138,0.4)]">
              <ProofsPngIcon name="trophy" alt="No Proofs Yet" className="w-11 h-11" />
            </div>
            <p className="font-display font-bold text-base text-[#FDE68A]">
              No withdrawal proofs here yet
            </p>
            <p className="text-xs sm:text-sm text-purple-200/80 mt-1 max-w-md">
              Share your payout screenshot after withdrawing to showcase your receipt and claim a
              Rs. 1–10 reward.
            </p>
            <button
              type="button"
              onClick={() => {
                setModalOpen(true);
                setError('');
                setSuccess('');
              }}
              className="mt-4 min-h-[44px] px-5 py-2.5 rounded-xl royal-sheen-btn royal-btn-gold text-xs font-extrabold flex items-center gap-2 cursor-pointer"
            >
              <ProofsPngIcon name="camera" alt="Upload" glow={false} className="w-5 h-5" />
              <span>Upload Screenshot</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {displayedProofs.map((proof, idx) => (
            <motion.article
              key={proof.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: Math.min(idx * 0.04, 0.28) }}
              className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
            >
              <div
                className={`neon-border-inner royal-glow-panel overflow-hidden flex flex-col justify-between h-full ${
                  ultraGlow ? 'shadow-[0_0_32px_-10px_rgba(253,230,138,0.28)]' : ''
                }`}
              >
                {/* Screenshot Showcase Area */}
                <button
                  type="button"
                  onClick={() => setPreviewProof(proof)}
                  className="relative group bg-gradient-to-b from-[#170431] to-[#26094E] border-b border-[#FDE68A]/25 p-3.5 flex items-center justify-center h-60 w-full cursor-pointer overflow-hidden"
                  aria-label={`View withdrawal proof by ${proof.userName}`}
                >
                  <img
                    src={sanitizeUrl(proof.screenshotUrl)}
                    alt={`Withdrawal proof by ${proof.userName}`}
                    referrerPolicy="no-referrer"
                    className="max-h-full max-w-full object-contain rounded-xl shadow-lg transition-transform duration-300 group-hover:scale-[1.03]"
                  />

                  {/* Top-left Status / Reward Callout */}
                  <div className="absolute top-3 left-3 flex items-center gap-1.5 rounded-xl bg-[#16042E]/90 border border-[#FDE68A]/45 px-2.5 py-1 shadow-md">
                    <ProofsPngIcon
                      name={proof.status === 'approved' ? 'coin' : 'trophy'}
                      alt="Reward"
                      glow={false}
                      className="w-4 h-4"
                    />
                    <span className="font-mono text-[11px] font-bold text-[#FDE68A] tabular-nums">
                      {proof.status === 'approved'
                        ? `+Rs. ${proof.rewardAmount}`
                        : proof.status.toUpperCase()}
                    </span>
                  </div>

                  {/* Top-right Zoom Hint */}
                  <span className="absolute top-3 right-3 w-8 h-8 rounded-xl bg-[#16042E]/85 border border-[#FDE68A]/35 flex items-center justify-center text-[#FDE68A] opacity-85 group-hover:opacity-100 transition-opacity">
                    <RoyalSvg kind="eye" className="w-4 h-4" />
                  </span>
                </button>

                {/* Proof Details & Admin Delete Action */}
                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#2D0B5C]/90 border border-[#FDE68A]/40 flex items-center justify-center shrink-0">
                          <NavPngIcon name="proofs" alt="Verified Member" className="w-6 h-6" active />
                        </div>
                        <div className="min-w-0">
                          <p className="font-display font-bold text-sm text-white truncate">
                            {proof.userName}
                          </p>
                          <p className="text-[11px] text-purple-200/75 tabular-nums">
                            {proof.status === 'approved' ? 'Verified Payout' : proof.status} ·{' '}
                            {new Date(proof.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                    </div>

                    <p className="text-xs sm:text-sm text-purple-100/90 leading-relaxed bg-[#180534]/65 rounded-xl p-3 border border-[#FDE68A]/15">
                      {proof.comment}
                    </p>
                  </div>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteProof(proof)}
                      disabled={deletingId === proof.id}
                      className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-rose-600/85 hover:bg-rose-500 border border-rose-300/55 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-[0_8px_20px_-6px_rgba(225,29,72,0.55)] transition-all cursor-pointer disabled:opacity-55"
                    >
                      <RoyalSvg kind="trash" className="w-4 h-4 shrink-0" />
                      <span>
                        {deletingId === proof.id ? 'Deleting Proof...' : 'Delete Proof'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </motion.article>
          ))}
        </div>
      )}

      {/* Upload Proof Modal via Portal (sits cleanly above Header & BottomNav) */}
      {typeof document !== 'undefined' &&
        modalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[9000] bg-[#120328]/80 backdrop-blur-md flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              className="neon-border-wrap w-full max-w-md shadow-[0_24px_60px_-10px_rgba(10,2,26,0.95)]"
            >
              <div className="neon-border-inner overflow-hidden">
                <div className="px-6 py-4 royal-velvet-card text-white flex items-center justify-between border-b border-[#FDE68A]/25">
                  <div className="flex items-center gap-3">
                    <ProofsPngIcon name="camera" alt="Share Proof" className="w-9 h-9" />
                    <div>
                      <h3 className="font-display font-bold text-lg text-[#FDE68A]">
                        Share Withdrawal Proof
                      </h3>
                      <p className="text-[11px] text-purple-200/85">
                        Earn Rs. 1–10 reward upon Admin verification
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer transition-colors"
                    aria-label="Close modal"
                  >
                    <RoyalSvg kind="close" className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleSubmitProof} className="p-6 space-y-4 royal-glow-panel">
                  {error && (
                    <div className="p-3 rounded-xl bg-red-500/20 border border-red-400/50 text-red-100 text-xs">
                      {error}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-[#FDE68A] mb-1.5">
                      Withdrawal Screenshot
                    </label>
                    <label className="w-full min-h-[60px] rounded-2xl border-2 border-dashed border-[#FDE68A]/50 bg-[#1B0738]/75 hover:bg-[#2E1065]/80 flex items-center justify-center gap-2.5 text-xs font-semibold text-[#FDE68A] cursor-pointer px-4 py-3 transition-colors">
                      <RoyalSvg kind="upload" className="w-4 h-4 shrink-0" />
                      <span>
                        {uploading
                          ? 'Uploading screenshot...'
                          : screenshotUrl
                          ? 'Screenshot Ready · Change File'
                          : 'Choose Withdrawal Screenshot'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </label>
                    {screenshotUrl && (
                      <img
                        src={sanitizeUrl(screenshotUrl)}
                        alt="Uploaded withdrawal receipt"
                        referrerPolicy="no-referrer"
                        className="mt-3 w-full max-h-44 object-contain rounded-xl border border-[#FDE68A]/35 bg-[#1B0738]/85 p-1"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#FDE68A] mb-1.5">
                      Your Review / Comment
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Share how fast you received your withdrawal..."
                      className="w-full p-3.5 rounded-xl royal-gaming-input text-sm"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={uploading || !screenshotUrl}
                    className="w-full min-h-[48px] rounded-xl royal-sheen-btn royal-btn-gold font-extrabold text-sm disabled:opacity-45 cursor-pointer flex items-center justify-center gap-2"
                  >
                    <ProofsPngIcon
                      name="trophy"
                      alt="Submit Proof"
                      glow={false}
                      className="w-6 h-6"
                    />
                    <span>Submit Proof for Review</span>
                  </button>
                </form>
              </div>
            </motion.div>
          </div>,
          document.body
        )}

      {/* Full-Screen Receipt Preview Lightbox via Portal */}
      {typeof document !== 'undefined' &&
        previewProof &&
        createPortal(
          <AnimatePresence>
            <div
              className="fixed inset-0 z-[9000] bg-[#100222]/88 backdrop-blur-md flex items-center justify-center p-4"
              onClick={() => setPreviewProof(null)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94 }}
                onClick={(e) => e.stopPropagation()}
                className="neon-border-wrap w-full max-w-lg shadow-[0_24px_60px_-10px_rgba(10,2,26,0.95)]"
              >
                <div className="neon-border-inner royal-glow-panel overflow-hidden">
                  <div className="px-5 py-3.5 royal-velvet-card flex items-center justify-between border-b border-[#FDE68A]/25">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ProofsPngIcon name="trophy" alt="Proof" className="w-8 h-8 shrink-0" />
                      <div className="min-w-0">
                        <h3 className="font-display font-bold text-base text-[#FDE68A] truncate">
                          {previewProof.userName}
                        </h3>
                        <p className="text-[11px] text-purple-200 tabular-nums">
                          {new Date(previewProof.createdAt).toLocaleString()}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewProof(null)}
                      className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
                      aria-label="Close preview"
                    >
                      <RoyalSvg kind="close" className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-5 space-y-4">
                    <div className="rounded-2xl bg-[#16042E] border border-[#FDE68A]/30 p-3 flex items-center justify-center max-h-[56vh]">
                      <img
                        src={sanitizeUrl(previewProof.screenshotUrl)}
                        alt={`Withdrawal receipt by ${previewProof.userName}`}
                        referrerPolicy="no-referrer"
                        className="max-h-[50vh] max-w-full object-contain rounded-xl"
                      />
                    </div>
                    <p className="text-sm text-purple-100 leading-relaxed">
                      {previewProof.comment}
                    </p>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteProof(previewProof)}
                        className="w-full min-h-[46px] rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-300/60 text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <RoyalSvg kind="trash" className="w-4 h-4" />
                        <span>Delete Proof Permanently</span>
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            </div>
          </AnimatePresence>,
          document.body
        )}

      {/* Admin Delete Proof Confirmation Modal via Portal */}
      {typeof document !== 'undefined' &&
        isAdmin &&
        confirmDeleteProof &&
        createPortal(
          <div className="fixed inset-0 z-[9100] bg-[#100222]/85 backdrop-blur-md flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              className="neon-border-wrap w-full max-w-sm shadow-[0_24px_60px_-10px_rgba(10,2,26,0.95)]"
            >
              <div className="neon-border-inner royal-glow-panel p-6 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-rose-600/25 border border-rose-400/60 flex items-center justify-center text-rose-300 shrink-0">
                    <RoyalSvg kind="trash" className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-display font-bold text-base text-white">
                      Delete Withdrawal Proof?
                    </h3>
                    <p className="text-xs text-purple-200/80">
                      This permanently deletes it from the database and every user&apos;s view.
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#16042E]/85 border border-[#FDE68A]/25 p-3 flex items-center gap-3">
                  <img
                    src={sanitizeUrl(confirmDeleteProof.screenshotUrl)}
                    alt="Proof to delete"
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-xl object-cover border border-[#FDE68A]/35 shrink-0"
                  />
                  <div className="min-w-0 text-xs">
                    <p className="font-bold text-[#FDE68A] truncate">
                      {confirmDeleteProof.userName}
                    </p>
                    <p className="text-purple-100/85 line-clamp-2 mt-0.5">
                      {confirmDeleteProof.comment}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteProof(null)}
                    disabled={Boolean(deletingId)}
                    className="min-h-[44px] rounded-xl royal-btn-glow text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmDeleteProof()}
                    disabled={Boolean(deletingId)}
                    className="min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-300/60 text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {deletingId ? (
                      <>
                        <span
                          className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin"
                          aria-hidden="true"
                        />
                        <span>Deleting...</span>
                      </>
                    ) : (
                      <>
                        <RoyalSvg kind="trash" className="w-4 h-4" />
                        <span>Delete</span>
                      </>
                    )}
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
