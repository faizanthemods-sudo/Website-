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
  ImageLightboxModal,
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
  const isOfferTheme = Boolean(db.settings.discountEnabled);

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
            className="fixed inset-0 bg-black/75 backdrop-blur-md"
          />

          {/* Top-Sliding Dialog */}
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
                <div className="flex items-center gap-3 min-w-0">
                  <MorePngIcon name="support" alt="VIP Support" className="w-10 h-10 shrink-0" />
                  <div className="min-w-0">
                    <h2 className="font-display font-extrabold text-base sm:text-lg text-[#FDE68A] truncate">
                      Malika Support Hub
                    </h2>
                    <p className="text-xs text-purple-200/90 truncate">
                      Direct Admin help desk &amp; official WhatsApp channel
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer transition-colors shrink-0"
                  aria-label="Close support dialog"
                >
                  <RoyalSvg kind="close" className="w-4 h-4" />
                </button>
              </div>

              {/* Two Clear Support Options */}
              <div className="p-4 sm:p-5 space-y-3">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLiveChat();
                  }}
                  className={`w-full rounded-2xl border p-4 flex items-center gap-3.5 text-left transition-all cursor-pointer shadow-lg group ${
                    isOfferTheme
                      ? 'bg-gradient-to-r from-[#0B4637] to-[#05231C] hover:from-[#0E5643] hover:to-[#072E25] border-[#FDE047]/65'
                      : 'bg-gradient-to-r from-[#3D107A] to-[#25084E] hover:from-[#4E1699] hover:to-[#310A66] border-[#FDE68A]/60'
                  }`}
                >
                  <div
                    className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform ${
                      isOfferTheme
                        ? 'bg-[#041C16] border-[#FDE047]/55'
                        : 'bg-[#190535] border-[#FDE68A]/50'
                    }`}
                  >
                    <MorePngIcon name="support" alt="Live Chat" className="w-8 h-8" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-sm sm:text-base text-white group-hover:text-[#FDE68A] transition-colors truncate">
                        Live Chat with Admin
                      </span>
                      {unreadCount > 0 ? (
                        <span className="text-[11px] font-mono font-extrabold text-emerald-300 whitespace-nowrap shrink-0 tabular-nums">
                          {unreadCount} New
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-emerald-300 whitespace-nowrap shrink-0">
                          24/7 Direct
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-purple-200/85 leading-relaxed">
                      Ask questions or send deposit &amp; withdrawal receipts directly to our team.
                    </p>
                  </div>
                  <span className="w-9 h-9 rounded-xl royal-btn-gold flex items-center justify-center text-[#1E073B] shrink-0 font-bold">
                    <RoyalSvg kind="chevron" className="w-4 h-4" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenWhatsapp}
                  className="w-full rounded-2xl bg-gradient-to-r from-[#064E3B]/90 to-[#04241B] hover:from-[#065F46] hover:to-[#073327] border border-emerald-400/55 p-4 flex items-center gap-3.5 text-left transition-all cursor-pointer shadow-lg group"
                >
                  <div className="w-12 h-12 rounded-2xl bg-[#065F46] border border-emerald-300/50 flex items-center justify-center shrink-0 text-white group-hover:scale-105 transition-transform shadow-md">
                    <RoyalSvg kind="whatsapp" className="w-7 h-7" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-sm sm:text-base text-white group-hover:text-emerald-300 transition-colors truncate">
                        Official WhatsApp Channel
                      </span>
                      <span className="text-[11px] font-semibold text-emerald-300 whitespace-nowrap shrink-0">
                        +Rs. {db.settings.whatsappRewardAmount}
                      </span>
                    </div>
                    <p className="text-xs text-purple-200/85 leading-relaxed">
                      Follow official broadcasts, promo code drops &amp; claim your follow reward.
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

  const isOfferTheme = Boolean(db.settings.discountEnabled);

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
        title="Malika Support Center"
        subtitle="Direct Admin Live Chat, official WhatsApp channel announcements &amp; help desk"
        rightSlot={
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="px-4 py-2 rounded-xl royal-btn-glow text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Back Home
          </button>
        }
      />

      {/* Two Clear Support Channels */}
      <div className="grid md:grid-cols-2 gap-4">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
        >
          <div className="neon-border-inner royal-glow-panel p-5 sm:p-6 flex flex-col justify-between gap-5 h-full">
            <div className="flex items-start gap-4">
              <div
                className={`w-14 h-14 rounded-2xl border flex items-center justify-center shrink-0 shadow-md ${
                  isOfferTheme
                    ? 'bg-[#041C16] border-[#FDE047]/55'
                    : 'bg-[#1D063A] border-[#FDE68A]/50'
                }`}
              >
                <MorePngIcon name="support" alt="Live Chat" className="w-10 h-10" />
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                    Live Support Chat
                  </h2>
                  <span className="text-xs font-bold text-emerald-300 whitespace-nowrap shrink-0 tabular-nums">
                    {unreadCount > 0 ? `${unreadCount} New` : '24/7 Active'}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-purple-100/90 leading-relaxed">
                  Chat directly with Malika Project Admin. Send text questions or payment receipts anytime.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('live_chat')}
              className="w-full min-h-[48px] rounded-xl royal-sheen-btn royal-btn-gold text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer shadow-md"
            >
              <RoyalSvg kind="chat" className="w-4 h-4" />
              <span>Open Live Chat</span>
            </button>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.05 }}
          className="royal-glow-panel rounded-3xl border border-emerald-400/40 p-5 sm:p-6 flex flex-col justify-between gap-5"
        >
          <div className="flex items-start gap-4">
            <span className="w-14 h-14 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 border border-emerald-300/50 shadow-lg">
              <RoyalSvg kind="whatsapp" className="w-8 h-8" />
            </span>
            <div className="space-y-1 min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                Official WhatsApp Channel
              </h2>
              <p className="text-xs sm:text-sm text-purple-100/90 leading-relaxed">
                Follow official platform broadcasts, promo code drops, and claim your one-time Rs.{' '}
                {db.settings.whatsappRewardAmount} channel reward on Home.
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
              className={`rounded-2xl border p-4 space-y-1.5 ${
                isOfferTheme
                  ? 'bg-[#041D17]/85 border-[#FDE047]/30'
                  : 'bg-[#1B0738]/80 border-[#FDE68A]/25'
              }`}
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
  onUpdateDb: (next: AppDatabase, options?: { skipRemote?: boolean }) => void;
  onMarkThreadReadLocal?: (userId: string) => void;
  onBack: () => void;
}

function cleanHumanMessages(list: ChatMessage[]): ChatMessage[] {
  return list.filter((m) => (m.senderRole as string) !== 'ai');
}

function formatChatDayLabel(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return 'Recent';
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetStart = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((todayStart - targetStart) / 86400000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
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
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [showJumpBottom, setShowJumpBottom] = useState(false);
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

    onUpdateDb(
      {
        ...dbRef.current,
        chatRelayQueue: [...dbRef.current.chatRelayQueue, msg],
      },
      { skipRemote: true }
    );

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

  const quickStarterPrompts = [
    'How do I deposit & start a plan?',
    'Please check my withdrawal status',
    'Help with WhatsApp reward or promo code',
  ];

  const channelUrl = sanitizeUrl(db.settings.whatsappChannelUrl);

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
      className={`z-[9000] flex flex-col text-[#f8f5ff] overflow-hidden ${
        isOfferTheme
          ? 'bg-gradient-to-b from-[#06231C] via-[#041914] to-[#02100D]'
          : 'bg-gradient-to-b from-[#1A0536] via-[#120326] to-[#0A0216]'
      }`}
    >
      {/* In-App Lightbox for Chat Screenshots */}
      <ImageLightboxModal
        imageUrl={lightboxImageUrl}
        title="Chat Screenshot Preview"
        onClose={() => setLightboxImageUrl(null)}
      />

      {/* Sleek Messenger Header */}
      <header
        className={`px-3 sm:px-6 py-3 border-b flex items-center justify-between gap-2.5 shrink-0 shadow-xl backdrop-blur-md ${
          isOfferTheme
            ? 'bg-gradient-to-r from-[#093D30]/95 via-[#0B4A3A]/95 to-[#260920]/95 border-[#FDE047]/40'
            : 'bg-gradient-to-r from-[#2D0A5E]/95 via-[#3B0F78]/95 to-[#220646]/95 border-[#FDE68A]/35'
        }`}
      >
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="w-11 h-11 rounded-2xl bg-black/25 hover:bg-black/40 border border-[#FDE68A]/40 text-[#FDE68A] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            aria-label="Back to Website"
            title="Back to Website"
          >
            <RoyalSvg kind="chevron" className="w-5 h-5 rotate-180" />
          </button>

          <div className="relative shrink-0">
            <MalikaLogoImage className="w-10 h-10" />
            <span
              className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#16042E]"
              title="Available"
            />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-display font-extrabold text-sm sm:text-base text-[#FDE68A] truncate leading-tight">
                Malika Support
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-bold text-emerald-200 whitespace-nowrap shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Live
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-purple-100/80 truncate">
              Direct VIP Help Desk · Tap any photo to zoom
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {channelUrl && (
            <button
              type="button"
              onClick={() => window.open(channelUrl, '_blank', 'noopener,noreferrer')}
              className="w-10 h-10 sm:w-auto sm:px-3 sm:h-9 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 border border-emerald-300/50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              aria-label="Open WhatsApp Channel"
              title="Official WhatsApp Channel"
            >
              <RoyalSvg kind="whatsapp" className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline whitespace-nowrap">Channel</span>
            </button>
          )}
          <button
            type="button"
            onClick={onBack}
            className="h-9 px-3.5 rounded-xl royal-btn-gold text-xs font-extrabold cursor-pointer whitespace-nowrap shrink-0"
          >
            Close
          </button>
        </div>
      </header>

      {/* Scrollable Conversation Feed */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        <div
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
            isUserNearBottomRef.current = nearBottom;
            setShowJumpBottom(!nearBottom && messages.length > 0);
          }}
          className="flex-1 overflow-y-auto px-3.5 sm:px-6 py-4 max-w-3xl w-full mx-auto select-text"
        >
          {messages.length === 0 ? (
            <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center px-3 py-6">
              <div
                className={`w-16 h-16 rounded-3xl border-2 border-[#FDE68A]/60 flex items-center justify-center mb-3.5 shadow-xl ${
                  isOfferTheme
                    ? 'bg-gradient-to-br from-[#0E5140] to-[#06271F]'
                    : 'bg-gradient-to-br from-[#4C1D95] to-[#1D053C]'
                }`}
              >
                <MorePngIcon name="support" alt="Live Support" className="w-10 h-10" />
              </div>
              <h2 className="font-display font-bold text-lg sm:text-xl text-[#FDE68A]">
                Assalam-o-Alaikum, {currentUser.name}
              </h2>
              <p className="text-xs sm:text-sm text-purple-100/80 mt-1 max-w-sm leading-relaxed">
                Send your question or upload a receipt screenshot below. Our team replies directly here.
              </p>

              {/* Optional Tap-to-Fill Starter Questions (Human Support Only) */}
              {!isChatBlocked && (
                <div className="mt-5 w-full max-w-sm space-y-2">
                  <p className="text-[11px] font-semibold text-purple-200/70">
                    Tap a topic to ask Admin:
                  </p>
                  <div className="flex flex-col gap-2">
                    {quickStarterPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => {
                          setText(prompt);
                          inputRef.current?.focus();
                        }}
                        className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-semibold text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                          isOfferTheme
                            ? 'bg-[#08352A]/85 hover:bg-[#0C4638] border-[#FDE047]/35 text-emerald-50'
                            : 'bg-[#26094E]/80 hover:bg-[#340D6B] border-[#FDE68A]/30 text-purple-50'
                        }`}
                      >
                        <span className="truncate">{prompt}</span>
                        <RoyalSvg kind="chevron" className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            messages.map((m, idx) => {
              const isMine = m.senderRole === 'user';
              const prev = idx > 0 ? messages[idx - 1] : null;
              const next = idx < messages.length - 1 ? messages[idx + 1] : null;
              const dayLabel = formatChatDayLabel(m.createdAt);
              const prevDayLabel = prev ? formatChatDayLabel(prev.createdAt) : '';
              const showDayDivider = !prev || dayLabel !== prevDayLabel;
              const isSameSenderAsPrev = Boolean(
                prev && !showDayDivider && prev.senderRole === m.senderRole
              );
              const isSameSenderAsNext = Boolean(
                next &&
                  formatChatDayLabel(next.createdAt) === dayLabel &&
                  next.senderRole === m.senderRole
              );

              return (
                <React.Fragment key={m.id}>
                  {showDayDivider && (
                    <div className="flex items-center gap-3 my-4">
                      <div className="h-px flex-1 bg-white/10" />
                      <span className="text-[10.5px] font-semibold text-purple-200/75 whitespace-nowrap">
                        {dayLabel}
                      </span>
                      <div className="h-px flex-1 bg-white/10" />
                    </div>
                  )}

                  <div
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} ${
                      isSameSenderAsPrev ? 'mt-1' : 'mt-3.5'
                    }`}
                  >
                    {!isMine && !isSameSenderAsPrev && (
                      <span className="text-[10.5px] font-bold px-1 mb-1 text-[#FDE68A]">
                        Malika Support Team
                      </span>
                    )}

                    <div
                      className={`max-w-[85%] sm:max-w-[74%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm space-y-2 shadow-lg ${
                        isMine
                          ? isOfferTheme
                            ? 'bg-gradient-to-br from-emerald-600 via-teal-700 to-emerald-800 text-white rounded-br-sm border border-[#FDE047]/50'
                            : 'royal-btn-glow text-white rounded-br-sm border border-[#FDE68A]/40'
                          : isOfferTheme
                          ? 'bg-[#093429] border border-[#FDE047]/40 text-white rounded-bl-sm'
                          : 'bg-gradient-to-br from-[#2E0B5C] to-[#1D053D] border border-[#FDE68A]/45 text-white rounded-bl-sm'
                      }`}
                    >
                      {m.imageUrl && (() => {
                        const imgSrc = sanitizeUrl(m.imageUrl) || m.imageUrl.trim();
                        if (!imgSrc) return null;
                        return (
                          <div
                            role="button"
                            tabIndex={0}
                            aria-label="Open image in popup"
                            onClick={() => setLightboxImageUrl(imgSrc)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setLightboxImageUrl(imgSrc);
                              }
                            }}
                            className="group relative block overflow-hidden rounded-xl border border-[#FDE68A]/35 hover:border-[#FDE68A]/85 bg-black/40 p-1 cursor-pointer transition-all"
                          >
                            <ResilientImage
                              src={imgSrc}
                              alt="Chat attachment"
                              fallbackLabel="Tap to View Image"
                              className="max-h-64 w-full object-contain rounded-lg"
                            />
                            <span className="pointer-events-none absolute bottom-2 right-2 px-2 py-0.5 rounded-lg bg-black/75 border border-[#FDE68A]/45 text-[10px] font-bold text-[#FDE68A] shadow-md group-hover:bg-[#1E073B]/95 transition-colors">
                              🔍 View
                            </span>
                          </div>
                        );
                      })()}
                      {m.text && (
                        <p className="leading-relaxed break-words whitespace-pre-line font-medium">
                          {m.text}
                        </p>
                      )}
                    </div>

                    {!isSameSenderAsNext && (
                      <div className="text-[10px] text-purple-200/70 px-1 mt-1 tabular-nums">
                        {new Date(m.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    )}
                  </div>
                </React.Fragment>
              );
            })
          )}
        </div>

        {showJumpBottom && (
          <button
            type="button"
            onClick={() => {
              if (!scrollRef.current) return;
              scrollRef.current.scrollTo({
                top: scrollRef.current.scrollHeight,
                behavior: 'smooth',
              });
              isUserNearBottomRef.current = true;
              setShowJumpBottom(false);
            }}
            className="absolute bottom-3 right-4 px-3.5 py-1.5 rounded-full royal-btn-gold text-xs font-extrabold shadow-xl cursor-pointer flex items-center gap-1 whitespace-nowrap"
          >
            <span>↓</span>
            <span>Latest</span>
          </button>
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
              ? 'bg-[#05211A]/95 border-[#FDE047]/35'
              : 'bg-[#190535]/95 border-[#FDE68A]/35'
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
                uploadingImg ? 'Uploading screenshot...' : 'Write a message...'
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
