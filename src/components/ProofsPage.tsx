import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { uploadImageToImgBB } from '../lib/imgbb';
import { createProofApi, deleteProofFromApi } from '../lib/api';
import type { AppDatabase, ScreenPreferences, User, WithdrawalProof } from '../types';
import {
  NavPngIcon,
  ProofsPngIcon,
  ResilientImage,
  RoyalSvg,
} from './RoyalIcons';
import { showToast } from './ToastPortal';

/* ============================================================================
 * Shared Proof Upload Modal (Accessible from Header "Upload Screenshot" & Proofs)
 * ============================================================================ */
interface ProofUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  db: AppDatabase;
  currentUser: User;
  onUpdateDb: (next: AppDatabase, options?: { skipRemote?: boolean }) => void;
}

export const ProofUploadModal: React.FC<ProofUploadModalProps> = ({
  isOpen,
  onClose,
  db,
  onUpdateDb,
}) => {
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [comment, setComment] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setError('');
    }
  }, [isOpen]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const { url } = await uploadImageToImgBB(file, 'proof');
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

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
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

    setSubmitting(true);
    try {
      const res = await createProofApi({
        screenshotUrl,
        comment: comment.trim(),
      });
      if (!res.ok || !res.proof) {
        const msg = res.error || 'Could not submit withdrawal proof.';
        setError(msg);
        showToast({ type: 'error', title: 'Submission Failed', message: msg });
        return;
      }

      const nextDb: AppDatabase = {
        ...db,
        proofs: [res.proof, ...db.proofs],
      };

      onUpdateDb(nextDb, { skipRemote: true });
      setScreenshotUrl('');
      setComment('');
      onClose();
      showToast({
        type: 'success',
        title: 'Screenshot Submitted',
        message: 'Your withdrawal proof was submitted! Once Admin approves it, it appears in Proofs with a Rs. 1–10 reward.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (typeof document === 'undefined' || !isOpen) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Upload Withdrawal Screenshot"
      className="fixed inset-0 z-[9500] bg-[#0D0221]/90 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="neon-border-wrap w-full max-w-md shadow-2xl my-auto page-enter"
      >
        <div className="neon-border-inner overflow-hidden">
          <div className="px-5 py-4 royal-velvet-card text-white flex items-center justify-between border-b border-[#FDE68A]/25">
            <div className="flex items-center gap-3 min-w-0">
              <ProofsPngIcon name="camera" alt="Upload Screenshot" className="w-9 h-9 shrink-0" />
              <div className="min-w-0">
                <h3 className="font-display font-bold text-base sm:text-lg text-[#FDE68A] truncate">
                  Upload Withdrawal Screenshot
                </h3>
                <p className="text-[11px] text-purple-200/85 truncate">
                  Earn Rs. 1–10 reward after Admin review
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer transition-colors shrink-0"
              aria-label="Close modal"
            >
              <RoyalSvg kind="close" className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmitProof} className="p-5 space-y-4 royal-glow-panel">
            {error && (
              <div className="p-3 rounded-xl bg-red-500/20 border border-red-400/50 text-red-100 text-xs">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1.5">
                Withdrawal Screenshot
              </label>
              <label className="w-full min-h-[64px] rounded-2xl border-2 border-dashed border-[#FDE68A]/55 bg-[#1B0738]/75 hover:bg-[#2E1065]/80 flex items-center justify-center gap-2.5 text-xs font-semibold text-[#FDE68A] cursor-pointer px-4 py-3 transition-colors text-center">
                <RoyalSvg kind="upload" className="w-4 h-4 shrink-0" />
                <span>
                  {uploading
                    ? 'Processing screenshot...'
                    : screenshotUrl
                    ? 'Screenshot Attached · Tap to Change'
                    : 'Tap to Select Withdrawal Screenshot'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
              {screenshotUrl && (
                <div className="mt-3 rounded-xl border border-[#FDE68A]/35 bg-[#16042E] p-1.5 flex items-center justify-center">
                  <ResilientImage
                    src={screenshotUrl}
                    alt="Uploaded withdrawal receipt"
                    fallbackLabel="Receipt Preview"
                    className="max-h-44 max-w-full object-contain rounded-lg"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1.5">
                Short Payout Comment
              </label>
              <textarea
                required
                rows={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Received my payout smoothly..."
                className="w-full p-3 rounded-xl royal-gaming-input text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={uploading || submitting || !screenshotUrl}
              className="w-full min-h-[46px] rounded-xl royal-sheen-btn royal-btn-gold font-extrabold text-sm disabled:opacity-45 cursor-pointer flex items-center justify-center gap-2"
            >
              <ProofsPngIcon name="trophy" alt="Submit Proof" glow={false} className="w-5 h-5" />
              <span>{submitting ? 'Submitting...' : 'Submit Screenshot'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>,
    document.body
  );
};

/* ============================================================================
 * Proofs Showcase Page — Clean Screenshot Feed Only (No Extra Top Cards/Tabs)
 * ============================================================================ */
interface ProofsPageProps {
  db: AppDatabase;
  currentUser: User;
  screenPrefs: ScreenPreferences;
  onUpdateDb: (next: AppDatabase, options?: { skipRemote?: boolean }) => void;
  onModalOpenChange?: (isOpen: boolean) => void;
  onOpenUploadProof?: () => void;
}

export const ProofsPage: React.FC<ProofsPageProps> = ({
  db,
  currentUser,
  screenPrefs,
  onUpdateDb,
  onModalOpenChange,
  onOpenUploadProof,
}) => {
  const [previewProof, setPreviewProof] = useState<WithdrawalProof | null>(null);
  const [confirmDeleteProof, setConfirmDeleteProof] = useState<WithdrawalProof | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const isAdmin = currentUser.role === 'admin';

  useEffect(() => {
    const anyModalOpen = Boolean(previewProof || confirmDeleteProof);
    onModalOpenChange?.(anyModalOpen);
    return () => {
      onModalOpenChange?.(false);
    };
  }, [previewProof, confirmDeleteProof, onModalOpenChange]);

  // Users only see the list of approved screenshots — no Approved / All tabs shown
  const approvedProofs = db.proofs.filter((p) => p.status === 'approved');
  const myPendingProofs = db.proofs.filter(
    (p) => p.userId === currentUser.id && p.status === 'pending'
  );

  const handleConfirmDeleteProof = async () => {
    if (!isAdmin || !confirmDeleteProof || deletingId) return;
    const target = confirmDeleteProof;
    setDeletingId(target.id);

    const deleteRes = await deleteProofFromApi(target.id);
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
    onUpdateDb(nextDb, { skipRemote: true });

    if (previewProof?.id === target.id) {
      setPreviewProof(null);
    }
    setConfirmDeleteProof(null);
    setDeletingId(null);

    showToast({
      type: 'success',
      title: 'Proof Deleted',
      message: `Removed ${target.userName}'s proof from the database.`,
    });
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Compact Page Title */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <ProofsPngIcon name="trophy" alt="Proofs" className="w-8 h-8 shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display font-bold text-lg sm:text-xl text-[#FDE68A] truncate">
              Withdrawal Screenshots ({approvedProofs.length})
            </h1>
            <p className="text-[11px] text-purple-200/80 truncate">
              Tap any screenshot to view full size
            </p>
          </div>
        </div>
      </div>

      {/* Slim Pending Submissions Indicator (only if current user has pending screenshot) */}
      {myPendingProofs.length > 0 && (
        <div className="rounded-2xl bg-[#1A0538]/90 border border-[#FDE68A]/35 px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
            <span className="text-purple-100 truncate">
              You have <strong className="text-[#FDE68A]">{myPendingProofs.length}</strong>{' '}
              screenshot awaiting Admin review
            </span>
          </div>
          <span className="font-mono text-[11px] font-bold text-[#FDE68A] shrink-0">Pending</span>
        </div>
      )}

      {/* Screenshots List */}
      {approvedProofs.length === 0 ? (
        <div
          className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
        >
          <div className="neon-border-inner royal-glow-panel p-8 text-center flex flex-col items-center">
            <div className="w-14 h-14 rounded-2xl bg-[#2B0A59]/85 border border-[#FDE68A]/45 flex items-center justify-center mb-3">
              <ProofsPngIcon name="camera" alt="No Screenshots Yet" className="w-9 h-9" />
            </div>
            <p className="font-display font-bold text-base text-[#FDE68A]">
              No payout screenshots posted yet
            </p>
            <p className="text-xs text-purple-200/80 mt-1 max-w-sm">
              Use the Upload Screenshot button in the top bar after receiving a withdrawal.
            </p>
            {onOpenUploadProof && (
              <button
                type="button"
                onClick={onOpenUploadProof}
                className="mt-4 min-h-[42px] px-5 py-2 rounded-xl royal-sheen-btn royal-btn-gold text-xs font-extrabold flex items-center gap-2 cursor-pointer"
              >
                <RoyalSvg kind="upload" className="w-4 h-4" />
                <span>Upload Screenshot</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {approvedProofs.map((proof, idx) => (
            <article
              key={proof.id}
              className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
            >
              <div className="neon-border-inner royal-glow-panel overflow-hidden flex flex-col justify-between h-full">
                <button
                  type="button"
                  onClick={() => setPreviewProof(proof)}
                  className="relative group bg-gradient-to-b from-[#170431] to-[#26094E] border-b border-[#FDE68A]/20 p-3 flex items-center justify-center h-56 w-full cursor-pointer overflow-hidden"
                  aria-label={`View screenshot by ${proof.userName}`}
                >
                  <ResilientImage
                    src={proof.screenshotUrl}
                    alt={`Payout screenshot #${idx + 1} by ${proof.userName}`}
                    fallbackLabel="Screenshot Loading / Unavailable"
                    className="max-h-full max-w-full object-contain rounded-xl transition-transform duration-300 group-hover:scale-[1.03]"
                  />

                  <span className="absolute top-2.5 right-2.5 w-8 h-8 rounded-xl bg-[#16042E]/85 border border-[#FDE68A]/35 flex items-center justify-center text-[#FDE68A]">
                    <RoyalSvg kind="eye" className="w-4 h-4" />
                  </span>
                </button>

                <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-[#2D0B5C]/90 border border-[#FDE68A]/40 flex items-center justify-center shrink-0">
                          <NavPngIcon name="proofs" alt="Member" className="w-5 h-5" active />
                        </div>
                        <div className="min-w-0">
                          <p className="font-display font-bold text-sm text-white truncate">
                            {proof.userName}
                          </p>
                          <p className="text-[11px] text-purple-200/75 tabular-nums">
                            {new Date(proof.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                      {proof.rewardAmount > 0 && (
                        <span className="font-mono text-xs font-bold text-[#FDE68A] tabular-nums shrink-0">
                          +Rs. {proof.rewardAmount}
                        </span>
                      )}
                    </div>

                    {proof.comment && (
                      <p className="text-xs text-purple-100/90 leading-relaxed bg-[#180534]/65 rounded-xl px-3 py-2 border border-[#FDE68A]/15 line-clamp-2">
                        {proof.comment}
                      </p>
                    )}
                  </div>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteProof(proof)}
                      disabled={deletingId === proof.id}
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-600/85 hover:bg-rose-500 border border-rose-300/55 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-55"
                    >
                      <RoyalSvg kind="trash" className="w-3.5 h-3.5 shrink-0" />
                      <span>{deletingId === proof.id ? 'Deleting...' : 'Delete'}</span>
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Full-Screen Receipt Preview Lightbox via Portal */}
      {typeof document !== 'undefined' &&
        previewProof &&
        createPortal(
          <div
            className="fixed inset-0 z-[9400] bg-[#100222]/92 flex items-center justify-center p-4"
            onClick={() => setPreviewProof(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="neon-border-wrap w-full max-w-lg shadow-2xl page-enter"
            >
                <div className="neon-border-inner royal-glow-panel overflow-hidden">
                  <div className="px-5 py-3.5 royal-velvet-card flex items-center justify-between border-b border-[#FDE68A]/25">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ProofsPngIcon name="trophy" alt="Proof" className="w-7 h-7 shrink-0" />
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
                      className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
                      aria-label="Close preview"
                    >
                      <RoyalSvg kind="close" className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-4 sm:p-5 space-y-3">
                    <div className="rounded-2xl bg-[#16042E] border border-[#FDE68A]/30 p-2.5 flex items-center justify-center max-h-[60vh]">
                      <ResilientImage
                        src={previewProof.screenshotUrl}
                        alt={`Withdrawal receipt by ${previewProof.userName}`}
                        fallbackLabel="Receipt Preview Unavailable"
                        className="max-h-[54vh] max-w-full object-contain rounded-xl"
                      />
                    </div>
                    {previewProof.comment && (
                      <p className="text-sm text-purple-100 leading-relaxed">
                        {previewProof.comment}
                      </p>
                    )}
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteProof(previewProof)}
                        className="w-full min-h-[42px] rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-300/60 text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <RoyalSvg kind="trash" className="w-4 h-4" />
                        <span>Delete Proof Permanently</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>,
          document.body
        )}

      {/* Admin Delete Proof Confirmation Modal via Portal */}
      {typeof document !== 'undefined' &&
        isAdmin &&
        confirmDeleteProof &&
        createPortal(
          <div className="fixed inset-0 z-[9500] bg-[#100222]/90 flex items-center justify-center p-4">
            <div className="neon-border-wrap w-full max-w-sm shadow-2xl page-enter">
              <div className="neon-border-inner royal-glow-panel p-5 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-rose-600/25 border border-rose-400/60 flex items-center justify-center text-rose-300 shrink-0">
                    <RoyalSvg kind="trash" className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-display font-bold text-base text-white">
                      Delete Screenshot?
                    </h3>
                    <p className="text-xs text-purple-200/80">
                      Removes it permanently from the database.
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#16042E]/85 border border-[#FDE68A]/25 p-3 flex items-center gap-3">
                  <ResilientImage
                    src={confirmDeleteProof.screenshotUrl}
                    alt="Proof to delete"
                    fallbackLabel="Receipt"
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
                    className="min-h-[42px] rounded-xl royal-btn-glow text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmDeleteProof()}
                    disabled={Boolean(deletingId)}
                    className="min-h-[42px] rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-300/60 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <RoyalSvg kind="trash" className="w-4 h-4" />
                    <span>{deletingId ? 'Deleting...' : 'Delete'}</span>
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
