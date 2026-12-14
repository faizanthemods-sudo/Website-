import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { sanitizeUrl, uploadImageToImgBB } from '../lib/imgbb';
import {
  consumeRelayMessagesForUser,
  generateId,
  getUnreadCountForUser,
  getUnreadMessagesForUser,
  getUserNotifiedMessageIds,
  loadUserChatArchive,
  markUserChatRead,
  markUserMessagesNotified,
  saveUserChatArchive,
} from '../lib/store';
import {
  fetchThreadChatMessages,
  markThreadChatReadApi,
  sendChatMessageDirectly,
} from '../lib/api';
import { playUserReceiveSound } from '../lib/sound';
import type { AppDatabase, AppTab, ChatMessage, ScreenPreferences, User } from '../types';
import {
  MalikaLogoImage,
  MorePngIcon,
  ResilientImage,
  RoyalSvg,
  SectionThumbnailBanner,
} from './RoyalIcons';
import { showToast } from './ToastPortal';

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
  useEffect(() => {
    const unreadIncoming = getUnreadMessagesForUser(db, currentUser.id);
    if (unreadIncoming.length === 0) return;

    const unreadIds = unreadIncoming.map((m) => m.id);
    if (isChatActive) {
      const latestMs = unreadIncoming.reduce(
        (max, m) => Math.max(max, new Date(m.createdAt).getTime() || 0),
        Date.now()
      );
      markUserChatRead(currentUser.id, latestMs, unreadIds);
      return;
    }

    const alreadyNotified = getUserNotifiedMessageIds(currentUser.id);
    const unnotified = unreadIncoming.filter((m) => !alreadyNotified.has(m.id));
    if (unnotified.length > 0) {
      markUserMessagesNotified(
        currentUser.id,
        unnotified.map((m) => m.id)
      );
      playUserReceiveSound();
      const latest = unnotified[unnotified.length - 1];
      showToast({
        type: 'chat',
        title: 'Malika Team · New Message',
        message: latest.text || 'Sent an image attachment',
        actionLabel: 'Open Chat',
        onAction: onOpenLiveChat,
        durationMs: 5500,
      });
    }
  }, [db, currentUser.id, isChatActive, onOpenLiveChat]);

  return null;
};

/* ============================================================================
 * 1. Support Top Modal (Opens cleanly from the TOP with 2 clear options)
 * ============================================================================ */
interface SupportTopModalProps {
  isOpen: boolean;
  db: AppDatabase;
  currentUser: User;
  onClose: () => void;
  onOpenLiveChat: () => void;
}

export const SupportTopModal: React.FC<SupportTopModalProps> = ({
  isOpen,
  db,
  currentUser,
  onClose,
  onOpenLiveChat,
}) => {
  const unreadCount = getUnreadCountForUser(db, currentUser.id);

  const handleOpenWhatsapp = () => {
    const url = sanitizeUrl(db.settings.whatsappChannelUrl);
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    onClose();
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[8500] flex flex-col justify-start items-center p-3 sm:p-5 pointer-events-auto">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#0c021c]/80 backdrop-blur-md"
          />

          {/* Top-Sliding Dialog (Slides smoothly from the TOP) */}
          <motion.div
            initial={{ y: -80, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -80, opacity: 0, scale: 0.96 }}
            transition={{ type: 'spring', damping: 25, stiffness: 320 }}
            className="relative z-10 w-full max-w-xl neon-border-wrap shadow-[0_24px_65px_-10px_rgba(8,2,20,0.95)]"
          >
            <div className="neon-border-inner royal-glow-panel overflow-hidden">
              {/* Header */}
              <div className="px-5 sm:px-6 py-4 royal-velvet-card border-b border-[#FDE68A]/35 flex items-center justify-between gap-3 text-white">
                <div className="flex items-center gap-3">
                  <MorePngIcon name="support" alt="VIP Support" className="w-10 h-10 shrink-0" />
                  <div>
                    <h2 className="font-display font-extrabold text-base sm:text-lg text-[#FDE68A]">
                      VIP Concierge &amp; Support
                    </h2>
                    <p className="text-xs text-purple-200">
                      Choose your preferred official assistance channel
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer transition-colors shrink-0"
                  aria-label="Close support dialog"
                >
                  <RoyalSvg kind="close" className="w-4 h-4" />
                </button>
              </div>

              {/* The Two Clear Options */}
              <div className="p-5 sm:p-6 space-y-4">
                {/* Option 1: Open Full Screen Live Chat */}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLiveChat();
                  }}
                  className="w-full rounded-2xl bg-gradient-to-r from-[#3D107A] to-[#25084E] hover:from-[#4E1699] hover:to-[#310A66] border-2 border-[#FDE68A]/60 p-4 sm:p-5 flex items-center gap-4 text-left transition-all cursor-pointer shadow-[0_0_24px_-6px_rgba(253,230,138,0.35)] group"
                >
                  <div className="w-14 h-14 rounded-2xl bg-[#190535] border border-[#FDE68A]/50 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <MorePngIcon name="support" alt="Live Chat" className="w-10 h-10" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display font-bold text-base sm:text-lg text-white group-hover:text-[#FDE68A] transition-colors">
                        Open Full Screen Live Chat
                      </span>
                      {unreadCount > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-white font-mono text-[11px] font-extrabold">
                          {unreadCount} NEW
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[10px] font-bold">
                          ONLINE 24/7
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-purple-200/90 leading-relaxed">
                      Speak directly with Malika Project Admin. Ask questions, get help with deposits, or verify withdrawals.
                    </p>
                  </div>
                  <span className="w-9 h-9 rounded-xl royal-btn-gold flex items-center justify-center text-[#1E073B] shrink-0 font-bold">
                    <RoyalSvg kind="chevron" className="w-4 h-4" />
                  </span>
                </button>

                {/* Option 2: Open WhatsApp Channel */}
                <button
                  type="button"
                  onClick={handleOpenWhatsapp}
                  className="w-full rounded-2xl bg-gradient-to-r from-[#064E3B]/90 to-[#190535] hover:from-[#065F46] hover:to-[#220745] border-2 border-emerald-400/50 p-4 sm:p-5 flex items-center gap-4 text-left transition-all cursor-pointer shadow-[0_0_24px_-6px_rgba(16,185,129,0.35)] group"
                >
                  <div className="w-14 h-14 rounded-2xl bg-[#064E3B] border border-emerald-300/50 flex items-center justify-center shrink-0 text-white group-hover:scale-105 transition-transform shadow-md">
                    <RoyalSvg kind="whatsapp" className="w-8 h-8" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display font-bold text-base sm:text-lg text-white group-hover:text-emerald-300 transition-colors">
                        Open WhatsApp Channel
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/25 border border-emerald-400/50 text-emerald-300 text-[10px] font-bold">
                        OFFICIAL COMMUNITY
                      </span>
                    </div>
                    <p className="text-xs text-purple-200/90 leading-relaxed">
                      Follow official broadcasts, promo code voucher drops &amp; claim your Rs.{' '}
                      {db.settings.whatsappRewardAmount} channel reward.
                    </p>
                  </div>
                  <span className="w-9 h-9 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-300/40 text-white flex items-center justify-center shrink-0 font-bold transition-colors">
                    <RoyalSvg kind="chevron" className="w-4 h-4" />
                  </span>
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};

/* ============================================================================
 * 2. Dedicated Support Page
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
      a: 'Submit your payment receipt screenshot under Plans. Once reviewed by Admin, your plan activates immediately with instant daily income.',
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
    <div className="space-y-6 pb-6">
      <SectionThumbnailBanner
        thumb="support"
        icon="support"
        title="VIP Concierge &amp; Support"
        subtitle="Direct Admin Live Chat, official WhatsApp channel announcements &amp; help desk"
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

      {/* The Two Clear Options at the Top */}
      <div className="grid md:grid-cols-2 gap-4">
        {/* Option 1: Live Chat */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
        >
          <div className="neon-border-inner royal-glow-panel p-6 flex flex-col justify-between gap-5 h-full">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-2xl bg-[#1D063A] border border-[#FDE68A]/50 flex items-center justify-center shrink-0 shadow-md">
                <MorePngIcon name="support" alt="Live Chat" className="w-10 h-10" />
              </div>
              <div className="flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-xl font-bold text-white">
                    Open Full Screen Live Chat
                  </h2>
                  {unreadCount > 0 ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500 text-white text-xs font-mono font-bold tabular-nums">
                      {unreadCount} NEW
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[10px] font-bold">
                      ACTIVE
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-purple-100/90 leading-relaxed">
                  Open full-screen direct support chat with Malika Project Admin. Send text questions or payment receipts anytime.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('live_chat')}
              className="w-full min-h-[48px] rounded-xl royal-sheen-btn royal-btn-gold text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer shadow-md"
            >
              <RoyalSvg kind="chat" className="w-4 h-4" />
              <span>Open Full Screen Live Chat</span>
            </button>
          </div>
        </motion.div>

        {/* Option 2: WhatsApp Channel */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.05 }}
          className="royal-glow-panel rounded-3xl border border-emerald-400/40 p-6 flex flex-col justify-between gap-5"
        >
          <div className="flex items-start gap-4">
            <span className="w-14 h-14 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 border border-emerald-300/50 shadow-lg">
              <RoyalSvg kind="whatsapp" className="w-8 h-8" />
            </span>
            <div className="space-y-1">
              <h2 className="font-display text-xl font-bold text-white">
                Open WhatsApp Channel
              </h2>
              <p className="text-xs sm:text-sm text-purple-100/90 leading-relaxed">
                Follow official platform broadcasts, promo code drops, and claim your one-time Rs.{' '}
                {db.settings.whatsappRewardAmount} channel follow reward on the Home dashboard.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openWhatsapp}
            className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-colors border border-emerald-300/40 shadow-md"
          >
            <RoyalSvg kind="whatsapp" className="w-4 h-4" />
            <span>Open WhatsApp Channel</span>
          </button>
        </motion.div>
      </div>

      {/* Helpful Guidelines */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: 0.08 }}
        className="royal-glow-panel rounded-3xl border border-[#FDE68A]/30 p-5 sm:p-6 space-y-4"
      >
        <h3 className="font-display text-lg font-bold text-[#FDE68A]">
          Quick Help &amp; Guidelines
        </h3>
        <div className="grid md:grid-cols-3 gap-3.5">
          {faqItems.map((item) => (
            <div
              key={item.q}
              className="rounded-2xl bg-[#1B0738]/80 border border-[#FDE68A]/25 p-4 space-y-1.5"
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
 * 3. Redesigned VIP Live Chat Page (User <-> Admin Support, Zero Ticks, Sound)
 * ============================================================================ */
interface LiveChatPageProps {
  db: AppDatabase;
  currentUser: User;
  onUpdateDb: (next: AppDatabase) => void;
  onMarkThreadReadLocal?: (userId: string) => void;
  onBack: () => void;
}

function cleanHumanMessages(list: ChatMessage[]): ChatMessage[] {
  return list.filter((m) => (m.senderRole as string) !== 'ai');
}

export const LiveChatPage: React.FC<LiveChatPageProps> = ({
  db,
  currentUser,
  onUpdateDb,
  onMarkThreadReadLocal,
  onBack,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    cleanHumanMessages(loadUserChatArchive(currentUser.id))
  );
  const [text, setText] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [selectedPhotoPreview, setSelectedPhotoPreview] = useState<string | null>(null);
  const [serverChatBlocked, setServerChatBlocked] = useState(false);

  const isChatBlocked = Boolean(currentUser.isChatBlocked || serverChatBlocked);
  const isOfferTheme = Boolean(db.settings.discountEnabled);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const isUserNearBottomRef = useRef<boolean>(true);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastReadSyncKeyRef = useRef<string>('');
  const knownIncomingIdsRef = useRef<Set<string>>(
    new Set(
      cleanHumanMessages(loadUserChatArchive(currentUser.id))
        .filter((m) => m.senderRole === 'admin')
        .map((m) => m.id)
    )
  );
  const dbRef = useRef(db);
  dbRef.current = db;

  const [vpHeight, setVpHeight] = useState<number>(() =>
    typeof window !== 'undefined' ? window.visualViewport?.height || window.innerHeight : 700
  );
  const [vpTop, setVpTop] = useState<number>(0);

  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    const originalHeight = document.body.style.height;
    document.body.style.overflow = 'hidden';
    document.body.style.height = '100%';
    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.height = originalHeight;
    };
  }, []);

  useEffect(() => {
    const syncViewport = () => {
      const vv = window.visualViewport;
      if (vv) {
        setVpHeight(vv.height);
        setVpTop(Math.max(0, vv.offsetTop));
      } else {
        setVpHeight(window.innerHeight);
        setVpTop(0);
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
    const { archive, newlyReceived } = consumeRelayMessagesForUser(db, currentUser.id);
    const cleaned = cleanHumanMessages(archive);
    setMessages(cleaned);

    const freshIncoming = newlyReceived.filter(
      (m) => m.senderRole === 'admin' && !knownIncomingIdsRef.current.has(m.id)
    );
    if (freshIncoming.length > 0) {
      freshIncoming.forEach((m) => knownIncomingIdsRef.current.add(m.id));
      playUserReceiveSound();
    }

    const incomingIds = cleaned.filter((m) => m.senderRole === 'admin').map((m) => m.id);
    const latestMs = cleaned.reduce(
      (max, m) => Math.max(max, new Date(m.createdAt).getTime() || 0),
      Date.now()
    );
    markUserChatRead(currentUser.id, latestMs, incomingIds);

    const hasServerUnread = cleaned.some(
      (m) => m.senderRole === 'admin' && !m.seenByRecipient
    );
    const syncKey = `${currentUser.id}:${incomingIds.length}:${incomingIds[incomingIds.length - 1] || ''}`;
    if (hasServerUnread && lastReadSyncKeyRef.current !== syncKey) {
      lastReadSyncKeyRef.current = syncKey;
      onMarkThreadReadLocal?.(currentUser.id);
      void markThreadChatReadApi();
    } else if (incomingIds.length > 0 && lastReadSyncKeyRef.current === '') {
      lastReadSyncKeyRef.current = syncKey;
      onMarkThreadReadLocal?.(currentUser.id);
      void markThreadChatReadApi();
    }
  }, [db, currentUser.id, onMarkThreadReadLocal]);

  useEffect(() => {
    let active = true;

    const pullRemoteChat = async () => {
      const remoteMsgs = cleanHumanMessages(await fetchThreadChatMessages(currentUser.id));
      if (!active || remoteMsgs.length === 0) return;

      const currentArchive = cleanHumanMessages(loadUserChatArchive(currentUser.id));
      const existingIds = new Set(currentArchive.map((m) => m.id));
      const missingMsgs = remoteMsgs.filter((m) => !existingIds.has(m.id));
      const incomingIds = remoteMsgs
        .filter((m) => m.senderRole === 'admin')
        .map((m) => m.id);

      if (missingMsgs.length > 0) {
        const merged = [...currentArchive, ...missingMsgs].sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
        saveUserChatArchive(currentUser.id, merged);
        setMessages(merged);

        const freshIncoming = missingMsgs.filter(
          (m) => m.senderRole === 'admin' && !knownIncomingIdsRef.current.has(m.id)
        );
        if (freshIncoming.length > 0) {
          freshIncoming.forEach((m) => knownIncomingIdsRef.current.add(m.id));
          playUserReceiveSound();
        }

        const latestMs = merged.reduce(
          (max, m) => Math.max(max, new Date(m.createdAt).getTime() || 0),
          Date.now()
        );
        markUserChatRead(currentUser.id, latestMs, incomingIds);
        onMarkThreadReadLocal?.(currentUser.id);
        void markThreadChatReadApi();
        if (isUserNearBottomRef.current) {
          scrollToBottom();
        }
      } else if (remoteMsgs.some((m) => m.senderRole === 'admin' && !m.seenByRecipient)) {
        const latestMs = remoteMsgs.reduce(
          (max, m) => Math.max(max, new Date(m.createdAt).getTime() || 0),
          Date.now()
        );
        markUserChatRead(currentUser.id, latestMs, incomingIds);
        onMarkThreadReadLocal?.(currentUser.id);
        void markThreadChatReadApi();
      }
    };

    void pullRemoteChat();
    const timer = window.setInterval(pullRemoteChat, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [currentUser.id, onMarkThreadReadLocal]);

  const scrollToBottom = () => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    isUserNearBottomRef.current = true;
  };

  useEffect(() => {
    if (isUserNearBottomRef.current) {
      scrollToBottom();
    }
  }, [messages.length, vpHeight]);

  const handleInputFocus = () => {
    window.setTimeout(() => {
      inputRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      scrollToBottom();
    }, 150);
    window.setTimeout(() => {
      scrollToBottom();
    }, 350);
  };

  const sendMessage = async (payload: { text?: string; imageUrl?: string }) => {
    if (isChatBlocked) {
      showToast({
        type: 'error',
        title: 'Chat Blocked',
        message: 'Your live chat access has been blocked by Admin.',
      });
      return;
    }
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

    const currentArchive = cleanHumanMessages(loadUserChatArchive(currentUser.id));
    const nextArchive = [...currentArchive, msg];
    saveUserChatArchive(currentUser.id, nextArchive);
    setMessages(nextArchive);
    setText('');
    setSelectedPhotoPreview(null);

    onUpdateDb({
      ...dbRef.current,
      chatRelayQueue: [...dbRef.current.chatRelayQueue, msg],
    });

    const res = await sendChatMessageDirectly(msg);
    if (!res.ok && res.code === 'CHAT_BLOCKED') {
      setServerChatBlocked(true);
      const rolledBack = cleanHumanMessages(loadUserChatArchive(currentUser.id)).filter(
        (m) => m.id !== msg.id
      );
      saveUserChatArchive(currentUser.id, rolledBack);
      setMessages(rolledBack);
      showToast({
        type: 'error',
        title: 'Chat Blocked',
        message: res.error || 'Your live chat access has been blocked by Admin.',
      });
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isChatBlocked) return;
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError('');
    setUploadingImg(true);
    try {
      const { url } = await uploadImageToImgBB(file, 'chat');
      setSelectedPhotoPreview(url);
      await sendMessage({ imageUrl: url, text: text.trim() || 'Shared a screenshot' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to upload image.';
      setUploadError(msg);
      showToast({ type: 'error', title: 'Upload Failed', message: msg });
    } finally {
      setUploadingImg(false);
      e.target.value = '';
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: `${vpTop}px`,
        left: 0,
        right: 0,
        height: `${vpHeight}px`,
        maxHeight: `${vpHeight}px`,
      }}
      className={`z-[9000] flex flex-col text-[#f8f5ff] overflow-hidden select-none ${
        isOfferTheme
          ? 'bg-gradient-to-b from-[#06231C] via-[#051B16] to-[#03120F]'
          : 'bg-gradient-to-b from-[#1A0536] via-[#130328] to-[#0B0218]'
      }`}
    >
      {/* Sleek Redesigned Top Bar */}
      <header
        className={`px-3 sm:px-6 py-3 border-b flex items-center justify-between gap-2.5 shrink-0 shadow-xl ${
          isOfferTheme
            ? 'bg-gradient-to-r from-[#093D30] via-[#0D4D3D] to-[#280B22] border-[#FDE047]/40'
            : 'bg-gradient-to-r from-[#2D0A5E] via-[#3B0F78] to-[#24074B] border-[#FDE68A]/35'
        }`}
      >
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 rounded-2xl bg-black/25 hover:bg-black/40 border border-[#FDE68A]/45 text-[#FDE68A] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            aria-label="Back to Website"
            title="Back to Website"
          >
            <RoyalSvg kind="chevron" className="w-5 h-5 rotate-180" />
          </button>

          <div className="relative shrink-0">
            <MalikaLogoImage className="w-10 h-10" />
            <span
              className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-[#1B0738]"
              title="Online"
            />
          </div>

          <div className="min-w-0">
            <h1 className="font-display font-extrabold text-sm sm:text-base text-[#FDE68A] truncate">
              Malika Support Team
            </h1>
            <p className="text-[11px] sm:text-xs text-purple-100/85 truncate">
              Direct Live Help Desk · 24/7
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="h-9 px-3.5 rounded-xl royal-btn-gold text-xs font-extrabold cursor-pointer whitespace-nowrap shrink-0"
        >
          Close
        </button>
      </header>

      {/* Scrollable Conversation Feed */}
      <div
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          isUserNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
        }}
        className="flex-1 overflow-y-auto px-3.5 sm:px-6 py-4 space-y-3.5 max-w-3xl w-full mx-auto"
      >
        {messages.length === 0 ? (
          <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center px-4 my-auto">
            <div
              className={`w-16 h-16 rounded-3xl border-2 border-[#FDE68A]/60 flex items-center justify-center mb-4 shadow-xl ${
                isOfferTheme
                  ? 'bg-gradient-to-br from-[#0E5140] to-[#06271F]'
                  : 'bg-gradient-to-br from-[#4C1D95] to-[#1D053C]'
              }`}
            >
              <MorePngIcon name="support" alt="Live Support" className="w-10 h-10" />
            </div>
            <h2 className="font-display font-bold text-lg sm:text-xl text-[#FDE68A]">
              Assalam-o-Alaikum, {currentUser.name}!
            </h2>
            <p className="text-xs sm:text-sm text-purple-100/85 mt-1.5 max-w-sm leading-relaxed">
              Send your question or upload a payment screenshot below. Malika Support Team will reply to you directly right here.
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const isMine = m.senderRole === 'user';

            return (
              <div
                key={m.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} space-y-1`}
              >
                {!isMine && (
                  <span className="text-[10.5px] font-bold px-1 text-[#FDE68A]">
                    Malika Support Team
                  </span>
                )}

                <div
                  className={`max-w-[85%] sm:max-w-[74%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm space-y-2 shadow-lg ${
                    isMine
                      ? isOfferTheme
                        ? 'bg-gradient-to-br from-emerald-600 via-teal-700 to-emerald-800 text-white rounded-br-none border border-[#FDE047]/55'
                        : 'royal-btn-glow text-white rounded-br-none border border-[#FDE68A]/45'
                      : isOfferTheme
                      ? 'bg-[#093228] border border-[#FDE047]/45 text-white rounded-bl-none'
                      : 'bg-gradient-to-br from-[#2E0B5C] to-[#1D053D] border border-[#FDE68A]/50 text-white rounded-bl-none'
                  }`}
                >
                  {m.imageUrl && (
                    <a
                      href={sanitizeUrl(m.imageUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block overflow-hidden rounded-xl border border-white/20 bg-black/30"
                    >
                      <ResilientImage
                        src={sanitizeUrl(m.imageUrl)}
                        alt="Chat attachment"
                        fallbackLabel="Attachment"
                        className="max-h-60 w-full object-contain rounded-xl"
                      />
                    </a>
                  )}
                  {m.text && (
                    <p className="leading-relaxed break-words whitespace-pre-line font-medium">
                      {m.text}
                    </p>
                  )}
                </div>

                <div className="text-[10px] text-purple-200/75 px-1 tabular-nums">
                  {new Date(m.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {uploadError && (
        <div className="px-4 py-2 bg-rose-500/25 border-t border-rose-400/40 text-rose-100 text-xs text-center shrink-0">
          {uploadError}
        </div>
      )}

      {selectedPhotoPreview && (
        <div className="px-4 py-2 bg-black/40 border-t border-[#FDE68A]/25 flex items-center gap-3 shrink-0">
          <img
            src={sanitizeUrl(selectedPhotoPreview)}
            alt="Preview"
            className="w-10 h-10 object-cover rounded-lg border border-[#FDE68A]/40"
          />
          <span className="text-xs text-purple-100">Attachment attached</span>
          <button
            type="button"
            onClick={() => setSelectedPhotoPreview(null)}
            className="text-xs text-rose-300 underline cursor-pointer ml-auto"
          >
            Remove
          </button>
        </div>
      )}

      {/* Composer Bar */}
      {isChatBlocked ? (
        <div className="px-4 sm:px-6 py-3.5 bg-[#2A061A] border-t border-rose-400/50 shrink-0 shadow-2xl">
          <div className="max-w-3xl mx-auto flex items-center justify-center gap-3 text-center">
            <RoyalSvg kind="lock" className="w-5 h-5 text-rose-300 shrink-0" />
            <div className="text-xs sm:text-sm text-rose-100 font-semibold">
              <span>Your live chat has been blocked by Admin. You cannot send messages.</span>
              <span className="block font-urdu text-xs text-amber-200/90 mt-0.5" dir="rtl">
                ایڈمن نے آپ کی لائیو چیٹ بلاک کر دی ہے۔ اب آپ میسج نہیں بھیج سکتے۔
              </span>
            </div>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage({ text });
          }}
          className={`px-3 sm:px-6 py-3 border-t shrink-0 shadow-2xl ${
            isOfferTheme
              ? 'bg-[#05211A] border-[#FDE047]/35'
              : 'bg-[#190535] border-[#FDE68A]/35'
          }`}
        >
          <div className="max-w-3xl mx-auto flex items-center gap-2 sm:gap-2.5">
            <label
              title="Attach Screenshot"
              className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-black/30 hover:bg-black/45 border border-[#FDE68A]/40 text-[#FDE68A] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            >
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
              ref={inputRef}
              type="text"
              value={text}
              onFocus={handleInputFocus}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                uploadingImg ? 'Uploading screenshot...' : 'Type your message...'
              }
              className="flex-1 h-11 sm:h-12 px-4 rounded-2xl royal-gaming-input text-sm text-white placeholder-purple-200/55"
            />

            <button
              type="submit"
              disabled={!text.trim()}
              className="h-11 sm:h-12 px-4 sm:px-5 rounded-2xl royal-sheen-btn royal-btn-gold flex items-center justify-center gap-1.5 disabled:opacity-45 cursor-pointer shrink-0 shadow-md text-[#1E073B] font-extrabold text-xs whitespace-nowrap"
              aria-label="Send message"
            >
              <span className="hidden min-[380px]:inline">Send</span>
              <RoyalSvg kind="send" className="w-4 h-4" />
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
