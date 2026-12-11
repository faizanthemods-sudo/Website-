import { motion } from 'motion/react';
import React, { useEffect, useRef, useState } from 'react';
import { sanitizeUrl, uploadImageToImgBB } from '../lib/imgbb';
import {
  consumeRelayMessagesForUser,
  generateId,
  getUnreadCountForUser,
  loadUserChatArchive,
  saveUserChatArchive,
} from '../lib/store';
import type { AppDatabase, AppTab, ChatMessage, ScreenPreferences, User } from '../types';
import { AiIconImage, RoyalSvg, SectionThumbnailBanner } from './RoyalIcons';

/* ============================================================================
 * Top Notification Banner when Admin replies while user isn't on Live Chat
 * ============================================================================ */
interface ChatNotificationToastProps {
  db: AppDatabase;
  currentUser: User;
  isChatActive: boolean;
  onOpenLiveChat: () => void;
}

export const ChatNotificationToast: React.FC<ChatNotificationToastProps> = ({
  db,
  currentUser,
  isChatActive,
  onOpenLiveChat,
}) => {
  const [toastNotification, setToastNotification] = useState<ChatMessage | null>(null);
  const lastSeenRelayIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const incoming = db.chatRelayQueue.filter(
      (m) => m.threadUserId === currentUser.id && m.senderRole === 'admin'
    );
    if (!isChatActive && incoming.length > 0) {
      const latest = incoming[incoming.length - 1];
      if (!lastSeenRelayIdsRef.current.has(latest.id)) {
        lastSeenRelayIdsRef.current.add(latest.id);
        setToastNotification(latest);
        const timer = window.setTimeout(() => setToastNotification(null), 5000);
        return () => window.clearTimeout(timer);
      }
    }
  }, [db.chatRelayQueue, currentUser.id, isChatActive]);

  if (!toastNotification || isChatActive) return null;

  return (
    <button
      type="button"
      onClick={() => {
        setToastNotification(null);
        onOpenLiveChat();
      }}
      className="fixed top-4 left-1/2 -translate-x-1/2 z-[70] w-[92%] max-w-md bg-[#2F0A5E]/95 backdrop-blur-lg text-white rounded-2xl shadow-2xl border border-[#FDE68A]/70 px-4 py-3 flex items-center gap-3 text-left cursor-pointer"
    >
      <span className="w-9 h-9 rounded-full bg-emerald-600 flex items-center justify-center shrink-0">
        <RoyalSvg kind="bell" className="w-4 h-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-[#FDE68A]">Malika Support · New Reply</p>
        <p className="text-xs text-purple-100 truncate">
          {toastNotification.text || 'Sent an image'}
        </p>
      </div>
      <span className="text-[11px] font-bold text-emerald-300 whitespace-nowrap">Open Chat</span>
    </button>
  );
};

/* ============================================================================
 * Dedicated Support Page (Accessible from Home Quick Options & More -> Support)
 * ============================================================================ */
interface SupportPageProps {
  db: AppDatabase;
  currentUser: User;
  screenPrefs: ScreenPreferences;
  onNavigate: (tab: AppTab) => void;
}

export const SupportPage: React.FC<SupportPageProps> = ({
  db,
  currentUser,
  screenPrefs,
  onNavigate,
}) => {
  const unreadCount = getUnreadCountForUser(db, currentUser.id);

  const openWhatsapp = () => {
    const url = sanitizeUrl(db.settings.whatsappChannelUrl);
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const faqItems = [
    {
      q: 'How fast are plan activations after deposit?',
      a: 'Submit your payment receipt screenshot under Plans. Once reviewed by Admin, your plan activates immediately with instant first income when configured.',
    },
    {
      q: 'Why is an active plan required to withdraw?',
      a: 'Withdrawals are unlocked for active portfolio holders to safeguard reward pools and referral commissions across all three tiers.',
    },
    {
      q: 'How do Promo Codes & Withdrawal Proofs work?',
      a: 'Share your payout screenshot in Proofs to earn Rs. 1–10 bonuses, or enter gift codes under More -> Promo Code for instant wallet credit.',
    },
  ];

  return (
    <div className="space-y-6">
      <SectionThumbnailBanner
        thumb="support"
        icon="support"
        title="VIP Concierge & Support"
        subtitle="Direct Admin Live Chat, official WhatsApp channel announcements & help desk"
        rightSlot={
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="px-4 py-2 rounded-xl royal-btn-glow text-xs font-semibold cursor-pointer"
          >
            Back Home
          </button>
        }
      />

      {/* Primary Two Support Channels */}
      <div className="grid md:grid-cols-2 gap-4">
        {/* Live Chat Launcher -> Separate Full-Page View */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
        >
          <div className="neon-border-inner p-6 flex flex-col justify-between gap-5 h-full">
            <div className="flex items-start gap-4">
              <AiIconImage name="support" alt="Live Chat" className="w-14 h-14 shrink-0" />
              <div className="flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-xl font-bold text-[#FDE68A]">
                    Admin Live Chat
                  </h2>
                  {unreadCount > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500 text-white text-xs font-mono font-bold tabular-nums">
                      {unreadCount} new
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-purple-100/90 mt-1.5 leading-relaxed">
                  Open full-screen direct support chat with Malika Project Admin. Send text questions or payment receipts anytime.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('live_chat')}
              className="w-full h-12 rounded-xl royal-btn-gold text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <RoyalSvg kind="chat" className="w-4 h-4" />
              <span>Open Full-Screen Live Chat</span>
            </button>
          </div>
        </motion.div>

        {/* Official WhatsApp Channel */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.05 }}
          className="royal-glass-card rounded-3xl p-6 flex flex-col justify-between gap-5"
        >
          <div className="flex items-start gap-4">
            <span className="w-14 h-14 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 border border-emerald-300/50 shadow-lg">
              <RoyalSvg kind="whatsapp" className="w-7 h-7" />
            </span>
            <div>
              <h2 className="font-display text-xl font-bold text-white">
                Official WhatsApp Channel
              </h2>
              <p className="text-xs sm:text-sm text-purple-100/90 mt-1.5 leading-relaxed">
                Follow official platform broadcasts, promo code drops, and claim your one-time Rs.{' '}
                {db.settings.whatsappRewardAmount} channel follow reward on the Home dashboard.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openWhatsapp}
            className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors border border-emerald-300/35"
          >
            <RoyalSvg kind="whatsapp" className="w-4 h-4" />
            <span>Open WhatsApp Channel</span>
          </button>
        </motion.div>
      </div>

      {/* Helpful Support Guide Cards */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: 0.08 }}
        className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-4"
      >
        <h3 className="font-display text-lg font-bold text-[#FDE68A]">
          Quick Help &amp; Guidelines
        </h3>
        <div className="grid md:grid-cols-3 gap-3.5">
          {faqItems.map((item) => (
            <div
              key={item.q}
              className="rounded-2xl bg-[#1B0738]/70 border border-[#FDE68A]/25 p-4 space-y-1.5"
            >
              <p className="text-sm font-bold text-white">{item.q}</p>
              <p className="text-xs text-purple-200/85 leading-relaxed">{item.a}</p>
            </div>
          ))}
        </div>
      </motion.section>
    </div>
  );
};

/* ============================================================================
 * Separate Full-Page Live Chat Interface with Mobile visualViewport Keyboard Sync
 * ============================================================================ */
interface LiveChatPageProps {
  db: AppDatabase;
  currentUser: User;
  onUpdateDb: (next: AppDatabase) => void;
  onBackToSupport: () => void;
}

export const LiveChatPage: React.FC<LiveChatPageProps> = ({
  db,
  currentUser,
  onUpdateDb,
  onBackToSupport,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    loadUserChatArchive(currentUser.id)
  );
  const [text, setText] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Track exact visualViewport metrics so when mobile soft keyboard opens,
  // the input bar stays strictly anchored right above the keyboard without drifting off-screen.
  const [vpBox, setVpBox] = useState<{ top: number; height: number }>(() => ({
    top: 0,
    height: typeof window !== 'undefined' ? window.visualViewport?.height || window.innerHeight : 700,
  }));

  useEffect(() => {
    const syncViewport = () => {
      const vv = window.visualViewport;
      if (vv) {
        setVpBox({
          top: Math.max(0, vv.offsetTop),
          height: vv.height,
        });
      } else {
        setVpBox({
          top: 0,
          height: window.innerHeight,
        });
      }
    };

    syncViewport();
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', syncViewport);
      vv.addEventListener('scroll', syncViewport);
    }
    window.addEventListener('resize', syncViewport);

    return () => {
      if (vv) {
        vv.removeEventListener('resize', syncViewport);
        vv.removeEventListener('scroll', syncViewport);
      }
      window.removeEventListener('resize', syncViewport);
    };
  }, []);

  useEffect(() => {
    setMessages(loadUserChatArchive(currentUser.id));
  }, [currentUser.id]);

  // Archive incoming Admin messages locally & clear relay queue when Live Chat is open
  useEffect(() => {
    const { db: nextDb, archive, newlyReceived } = consumeRelayMessagesForUser(
      db,
      currentUser.id
    );
    setMessages(archive);
    if (newlyReceived.length > 0 || nextDb !== db) {
      onUpdateDb(nextDb);
    }
  }, [db, currentUser.id, onUpdateDb]);

  const scrollToLatest = () => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  };

  useEffect(() => {
    scrollToLatest();
  }, [messages.length, vpBox.height]);

  const sendMessage = (payload: { text?: string; imageUrl?: string }) => {
    const cleanText = (payload.text || '').trim();
    if (!cleanText && !payload.imageUrl) return;

    const msg: ChatMessage = {
      id: generateId(),
      threadUserId: currentUser.id,
      threadUserName: currentUser.name,
      senderRole: 'user',
      senderName: currentUser.name,
      text: cleanText,
      imageUrl: payload.imageUrl,
      createdAt: new Date().toISOString(),
    };

    const nextArchive = [...loadUserChatArchive(currentUser.id), msg];
    saveUserChatArchive(currentUser.id, nextArchive);
    setMessages(nextArchive);

    onUpdateDb({
      ...db,
      chatRelayQueue: [...db.chatRelayQueue, msg],
    });
    setText('');
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError('');
    setUploadingImg(true);
    try {
      const { url } = await uploadImageToImgBB(file, db.settings.imgbbApiKey);
      sendMessage({ imageUrl: url, text: text.trim() || 'Shared an image' });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to upload image.');
    } finally {
      setUploadingImg(false);
      e.target.value = '';
    }
  };

  return (
    <div
      style={{ top: `${vpBox.top}px`, height: `${vpBox.height}px` }}
      className="fixed left-0 right-0 z-50 flex flex-col bg-[#160530]/95 backdrop-blur-xl overflow-hidden"
    >
      {/* Full-Page Live Chat Top Header */}
      <header className="px-4 sm:px-6 py-3.5 royal-velvet-card border-b border-[#FDE68A]/40 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToSupport}
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 border border-[#FDE68A]/35 text-[#FDE68A] flex items-center justify-center cursor-pointer shrink-0 rotate-180"
            aria-label="Back to Support"
          >
            <RoyalSvg kind="chevron" className="w-5 h-5" />
          </button>
          <AiIconImage name="support" alt="Live Chat" className="w-10 h-10 rounded-full shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display font-bold text-base sm:text-lg text-[#FDE68A] truncate">
              Malika Live Chat
            </h1>
            <p className="text-xs text-purple-200 truncate">
              Direct Concierge Support · {currentUser.name}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onBackToSupport}
          className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white border border-[#FDE68A]/30 cursor-pointer shrink-0"
        >
          Back
        </button>
      </header>

      {/* Scrollable Message Thread */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-3 chat-scroll-anchor max-w-4xl w-full mx-auto"
      >
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6">
            <AiIconImage name="support" alt="Chat" className="w-16 h-16 mb-3" />
            <p className="text-base font-bold text-[#FDE68A]">Start a Conversation</p>
            <p className="text-xs sm:text-sm text-purple-200/85 mt-1 max-w-sm">
              Write a message below or attach a screenshot to speak directly with our Admin desk.
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const isMine = m.senderRole === 'user';
            return (
              <div
                key={m.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 text-xs sm:text-sm space-y-2 shadow-md ${
                    isMine
                      ? 'royal-btn-glow rounded-br-sm text-white'
                      : 'bg-[#2C0E56]/90 border border-[#FDE68A]/45 text-white rounded-bl-sm'
                  }`}
                >
                  {m.imageUrl && (
                    <img
                      src={sanitizeUrl(m.imageUrl)}
                      alt="Chat attachment"
                      referrerPolicy="no-referrer"
                      className="max-h-56 rounded-xl object-contain bg-black/20"
                    />
                  )}
                  {m.text && <p className="leading-relaxed break-words">{m.text}</p>}
                </div>
                <span className="text-[10px] text-purple-300/80 mt-1 tabular-nums px-1">
                  {new Date(m.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            );
          })
        )}
      </div>

      {uploadError && (
        <div className="px-4 py-2 bg-red-500/20 border-t border-red-400/40 text-red-100 text-xs text-center shrink-0">
          {uploadError}
        </div>
      )}

      {/* Keyboard-Aware Anchored Composer Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage({ text });
        }}
        className="px-3 sm:px-6 py-3 bg-[#240847]/95 border-t border-[#FDE68A]/35 shrink-0 pb-safe"
      >
        <div className="max-w-4xl mx-auto flex items-center gap-2.5">
          <label className="w-11 h-11 rounded-xl bg-[#1B0738] border border-[#FDE68A]/45 text-[#FDE68A] flex items-center justify-center cursor-pointer shrink-0 hover:bg-[#310E62]">
            <RoyalSvg kind="upload" className="w-5 h-5" />
            <input
              type="file"
              accept="image/*"
              disabled={uploadingImg}
              onChange={handleImageUpload}
              className="hidden"
            />
          </label>

          <input
            type="text"
            value={text}
            onFocus={() => {
              window.setTimeout(scrollToLatest, 120);
              window.setTimeout(scrollToLatest, 320);
            }}
            onChange={(e) => setText(e.target.value)}
            placeholder={uploadingImg ? 'Uploading photo...' : 'Write a message...'}
            className="flex-1 h-11 px-4 rounded-xl royal-gaming-input text-sm"
          />

          <button
            type="submit"
            disabled={!text.trim()}
            className="w-11 h-11 rounded-xl royal-btn-gold flex items-center justify-center disabled:opacity-50 cursor-pointer shrink-0"
            aria-label="Send message"
          >
            <RoyalSvg kind="send" className="w-5 h-5" />
          </button>
        </div>
      </form>
    </div>
  );
};
