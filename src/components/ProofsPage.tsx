import { motion } from 'motion/react';
import React, { useState } from 'react';
import { sanitizeUrl, uploadImageToImgBB } from '../lib/imgbb';
import { generateId } from '../lib/store';
import type { AppDatabase, ScreenPreferences, User } from '../types';
import { RoyalSvg, SectionThumbnailBanner } from './RoyalIcons';

interface ProofsPageProps {
  db: AppDatabase;
  currentUser: User;
  screenPrefs: ScreenPreferences;
  onUpdateDb: (next: AppDatabase) => void;
}

export const ProofsPage: React.FC<ProofsPageProps> = ({
  db,
  currentUser,
  screenPrefs,
  onUpdateDb,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [comment, setComment] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const approvedProofs = db.proofs.filter((p) => p.status === 'approved');
  const myPendingProofs = db.proofs.filter(
    (p) => p.userId === currentUser.id && p.status !== 'approved'
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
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

  const handleSubmitProof = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!screenshotUrl) {
      setError('Please upload your withdrawal screenshot first.');
      return;
    }
    if (comment.trim().length < 3) {
      setError('Please write a short comment about your payout experience.');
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
    setSuccess(
      'Proof submitted! Once Admin approves your withdrawal screenshot, it will appear here and earn you a Rs. 1–10 reward.'
    );
  };

  return (
    <div className="space-y-6">
      <SectionThumbnailBanner
        thumb="proofs"
        icon="proofs"
        title="Verified Withdrawal Proofs"
        subtitle="Share your payout screenshot & earn an automatic Rs. 1–10 reward upon approval"
        rightSlot={
          <button
            type="button"
            onClick={() => {
              setModalOpen(true);
              setError('');
              setSuccess('');
            }}
            className="h-11 px-5 rounded-xl royal-btn-gold text-xs font-bold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <RoyalSvg kind="upload" className="w-4 h-4" />
            <span>Upload Screenshot</span>
          </button>
        }
      />

      {success && (
        <div className="p-4 rounded-2xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-100 text-sm font-medium">
          {success}
        </div>
      )}

      {myPendingProofs.length > 0 && (
        <section className="royal-glass-card rounded-2xl p-4 space-y-2">
          <h2 className="text-xs font-bold text-[#FDE68A]">Your Recent Submissions</h2>
          <div className="space-y-2">
            {myPendingProofs.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between bg-[#1B0738]/70 rounded-xl px-3.5 py-2.5 border border-[#FDE68A]/20 text-xs"
              >
                <span className="truncate max-w-[70%] text-white font-medium">{p.comment}</span>
                <span
                  className={`font-semibold ${
                    p.status === 'rejected' ? 'text-red-300' : 'text-[#FDE68A]'
                  }`}
                >
                  {p.status === 'rejected' ? 'Rejected' : 'Pending Review'}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Community Approved Proofs Grid */}
      {approvedProofs.length === 0 ? (
        <div className="royal-glass-card rounded-3xl p-10 text-center">
          <p className="font-display font-bold text-base text-[#FDE68A]">No approved proofs yet</p>
          <p className="text-xs text-purple-200/80 mt-1">
            Be the first member to share a withdrawal receipt and claim a Rs. 1–10 reward.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {approvedProofs.map((proof, idx) => (
            <motion.article
              key={proof.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: Math.min(idx * 0.04, 0.3) }}
              className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
            >
              <div className="neon-border-inner overflow-hidden flex flex-col justify-between h-full">
                <div className="bg-[#1B0738]/85 border-b border-[#FDE68A]/20 p-3 flex items-center justify-center h-56">
                  <img
                    src={sanitizeUrl(proof.screenshotUrl)}
                    alt={`Withdrawal proof by ${proof.userName}`}
                    referrerPolicy="no-referrer"
                    className="max-h-full max-w-full object-contain rounded-xl"
                  />
                </div>
                <div className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-white truncate">{proof.userName}</span>
                    <span className="font-mono font-bold text-[#FDE68A] tabular-nums whitespace-nowrap">
                      +Rs. {proof.rewardAmount} Reward
                    </span>
                  </div>
                  <p className="text-xs text-purple-100/90 leading-relaxed">{proof.comment}</p>
                  <p className="text-[11px] text-purple-200/70 tabular-nums">
                    Verified · {new Date(proof.createdAt).toLocaleDateString()}
                  </p>
                </div>
              </div>
            </motion.article>
          ))}
        </div>
      )}

      {/* Upload Proof Modal (Zero ImgBB branding) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#140529]/75 backdrop-blur-md flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="royal-glass-card w-full max-w-md rounded-3xl overflow-hidden border border-[#FDE68A]/55"
          >
            <div className="px-6 py-4 royal-velvet-card text-white flex items-center justify-between">
              <h3 className="font-display font-bold text-lg text-[#FDE68A]">
                Share Withdrawal Proof
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center cursor-pointer"
                aria-label="Close modal"
              >
                <RoyalSvg kind="close" className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitProof} className="p-6 space-y-4">
              {error && (
                <div className="p-3 rounded-xl bg-red-500/20 border border-red-400/50 text-red-100 text-xs">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#FDE68A] mb-1.5">
                  Withdrawal Screenshot
                </label>
                <label className="w-full min-h-[56px] rounded-2xl border-2 border-dashed border-[#FDE68A]/50 bg-[#1B0738]/65 hover:bg-[#2E1065]/75 flex items-center justify-center gap-2 text-xs font-semibold text-[#FDE68A] cursor-pointer px-4 py-3 transition-colors">
                  <RoyalSvg kind="upload" className="w-4 h-4" />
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
                    className="mt-2.5 w-full max-h-40 object-contain rounded-xl border border-[#FDE68A]/30 bg-[#1B0738]/80"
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
                className="w-full h-12 rounded-xl royal-btn-gold font-bold text-sm disabled:opacity-45 cursor-pointer"
              >
                Submit Proof for Review
              </button>
            </form>
          </motion.div>
        </div>
      )}
    </div>
  );
};
