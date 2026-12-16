import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { AI_ICONS } from '../lib/assets';
import { getCachedAssetSrc } from '../lib/assetCache';
import { sanitizeUrl, uploadImageToImgBB } from '../lib/imgbb';
import {
  consumeRelayMessagesForAdmin,
  generateId,
  getAdminNotifiedMessageIds,
  getAdminReadMessageIds,
  getAdminThreadReadMap,
  getTeamDownline,
  getUnreadCountForAdmin,
  getUnreadMessagesForAdmin,
  loadAdminChatArchive,
  markAdminMessagesNotified,
  markAdminThreadRead,
  normalizePhone,
  saveAdminChatArchive,
} from '../lib/store';
import {
  activateAdminUserPlanApi,
  adjustAdminUserBalanceApi,
  createPlanApi,
  createPromoApi,
  deleteAdminUserPlanApi,
  deletePaymentMethodApi,
  deletePlanApi,
  deletePromoApi,
  deleteProofFromApi,
  fetchAdminSpinSummaryApi,
  fetchAllAdminChatMessages,
  fetchThreadChatMessages,
  getBackendDiagnostics,
  markThreadChatReadApi,
  moderateAdminUserApi,
  pullRemoteState,
  reconcileCommissionsApi,
  restoreDoublePlanUsersApi,
  reviewDepositApi,
  reviewProofApi,
  reviewWhatsappTaskApi,
  reviewWithdrawalApi,
  sendChatMessageDirectly,
  togglePromoApi,
  updateAdminSettingsApi,
  updateAdminUserApi,
  updatePlanApi,
  upsertPaymentMethodApi,
} from '../lib/api';
import { playAdminReceiveSound } from '../lib/sound';
import type {
  AdminSpinSummaryResponse,
  AppDatabase,
  ChatMessage,
  FirstIncomeMode,
  InvestmentPlan,
  PaymentMethod,
  PlatformSettings,
  PromoCode,
  User,
  UserPlan,
} from '../types';
import {
  DEFAULT_PLAN_POSTER_URL,
  ImageLightboxModal,
  MalikaLogoImage,
  PaymentMethodBrandIcon,
  ResilientImage,
  RoyalSvg,
} from './RoyalIcons';
import { showToast } from './ToastPortal';

interface AdminPanelProps {
  db: AppDatabase;
  adminUser: User;
  onUpdateDb: (next: AppDatabase, options?: { skipRemote?: boolean }) => void;
  onImpersonateUser: (userId: string) => void;
  onExitAdmin: () => void;
}

type AdminSection =
  | 'overview'
  | 'deposits'
  | 'withdrawals'
  | 'whatsapp_tasks'
  | 'withdrawal_proofs'
  | 'plans'
  | 'active_plans'
  | 'promos'
  | 'spin'
  | 'methods'
  | 'users'
  | 'chat'
  | 'settings';

export const AdminPanel: React.FC<AdminPanelProps> = ({
  db,
  adminUser,
  onUpdateDb,
  onImpersonateUser,
  onExitAdmin,
}) => {
  const [section, setSection] = useState<AdminSection>('overview');
  const [notice, setNotice] = useState('');

  const [settingsForm, setSettingsForm] = useState<PlatformSettings>(db.settings);
  const [rulesText, setRulesText] = useState(db.settings.withdrawalRules.join('\n'));

  // Plan Create / Edit state
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [planName, setPlanName] = useState('');
  const [planPrice, setPlanPrice] = useState('2000');
  const [planDaily, setPlanDaily] = useState('260');
  const [planDays, setPlanDays] = useState('30');
  const [planNeverExpire, setPlanNeverExpire] = useState(false);
  const [planFirstIncome, setPlanFirstIncome] = useState<FirstIncomeMode>('instant');
  const [planDesc, setPlanDesc] = useState('');

  // Promo Code Create state
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [promoRewardInput, setPromoRewardInput] = useState('100');
  const [promoMaxUsesInput, setPromoMaxUsesInput] = useState('50');

  // Direct Admin Plan Activation state
  const [directUserId, setDirectUserId] = useState(
    db.users.find((u) => u.role === 'user')?.id || ''
  );
  const [directPlanId, setDirectPlanId] = useState(db.plans[0]?.id || '');
  const [directNeverExpire, setDirectNeverExpire] = useState(true);

  // Payment method builder state
  const [pmName, setPmName] = useState('');
  const [pmNumber, setPmNumber] = useState('');
  const [pmHolder, setPmHolder] = useState('');
  const [pmLogo, setPmLogo] = useState<string>('');
  const [pmAvailable, setPmAvailable] = useState(true);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingMethodId, setUploadingMethodId] = useState<string | null>(null);

  const [proofRewards, setProofRewards] = useState<Record<string, number>>({});
  const [deletingProofId, setDeletingProofId] = useState<string | null>(null);
  const [usersSubView, setUsersSubView] = useState<'list' | 'lookup'>('list');
  const [userSearch, setUserSearch] = useState('');
  const deferredUserSearch = useDeferredValue(userSearch);
  const [usersPage, setUsersPage] = useState(1);
  const [teamLookupPhone, setTeamLookupPhone] = useState('');
  const [inspectedUser, setInspectedUser] = useState<User | null>(null);
  const [balanceModal, setBalanceModal] = useState<{
    user: User;
    mode: 'plus' | 'cut';
  } | null>(null);
  const [balanceAmountInput, setBalanceAmountInput] = useState('');
  const [editUserModal, setEditUserModal] = useState<User | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRefCode, setEditRefCode] = useState('');
  const [editReferredBy, setEditReferredBy] = useState('');
  const [editIsLeader, setEditIsLeader] = useState(false);
  const [editPassword, setEditPassword] = useState('');
  const [posterUrlInput, setPosterUrlInput] = useState(
    db.settings.planListPosterUrl || DEFAULT_PLAN_POSTER_URL
  );
  const [uploadingPoster, setUploadingPoster] = useState(false);
  const [previewLightboxUrl, setPreviewLightboxUrl] = useState<string | null>(null);
  const [depositTab, setDepositTab] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [withdrawalTab, setWithdrawalTab] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [whatsappTaskTab, setWhatsappTaskTab] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [proofTab, setProofTab] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [isSideDrawerOpen, setIsSideDrawerOpen] = useState(false);

  // Active Plans Section state
  const [apPhoneInput, setApPhoneInput] = useState('');
  const [apSelectedPlanId, setApSelectedPlanId] = useState(db.plans[0]?.id || '');
  const [apPlanType, setApPlanType] = useState<'user' | 'leader'>('user');
  const [apLevel1Target, setApLevel1Target] = useState('5000');
  const [apDistributeCommission, setApDistributeCommission] = useState(true);

  const lookupUserForActivePlan = db.users.find(
    (u) =>
      u.role !== 'admin' &&
      (normalizePhone(u.phone) === normalizePhone(apPhoneInput) || u.phone.includes(apPhoneInput.trim()))
  );

  const [activatingPlan, setActivatingPlan] = useState(false);
  const [reconcilingCommissions, setReconcilingCommissions] = useState(false);

  const handleReconcileCommissions = async () => {
    if (reconcilingCommissions) return;
    setReconcilingCommissions(true);
    try {
      const res = await reconcileCommissionsApi();
      if (!res.ok) {
        showToast({
          type: 'error',
          title: 'Reconciliation Failed',
          message: res.error || 'Failed to reconcile commissions.',
        });
        return;
      }
      const fixed = res.fixedCount || 0;
      const credited = res.totalCredited || 0;
      const whatsapp = res.whatsappTasksRecovered || 0;
      flashNotice(
        `Reconciliation complete: Fixed ${fixed} referral commissions (+Rs. ${credited.toLocaleString()}) & credited ${whatsapp} WhatsApp task rewards.`
      );
      showToast({
        type: 'success',
        title: 'Commissions & Rewards Reconciled',
        message: `Fixed ${fixed} referral commissions (Rs. ${credited.toLocaleString()}) and ${whatsapp} WhatsApp task rewards.`,
      });
      const fresh = await pullRemoteState(db.settings);
      if (fresh) {
        onUpdateDb(fresh, { skipRemote: true });
      }
    } finally {
      setReconcilingCommissions(false);
    }
  };

  const handleActivateAdminPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activatingPlan) return;
    if (!lookupUserForActivePlan) {
      showToast({ type: 'error', title: 'User Not Found', message: 'Please enter a valid registered user phone number.' });
      return;
    }
    const plan = db.plans.find((p) => p.id === apSelectedPlanId);
    if (!plan) {
      showToast({ type: 'error', title: 'Plan Required', message: 'Please select an investment plan.' });
      return;
    }

    setActivatingPlan(true);
    try {
      const targetLevel1 = apPlanType === 'leader' ? Number(apLevel1Target) || 5000 : undefined;
      const isUserPlan = apPlanType === 'user';
      const shouldDistribute = isUserPlan ? apDistributeCommission : false;

      const res = await activateAdminUserPlanApi({
        userId: lookupUserForActivePlan.id,
        planId: plan.id,
        mode: shouldDistribute ? 'standard' : 'direct',
        planType: apPlanType,
        level1Target: targetLevel1,
        distributeCommission: shouldDistribute,
      });
      if (!res.ok) {
        showToast({ type: 'error', title: 'Activation Failed', message: res.error || 'Failed to activate plan in MySQL.' });
        return;
      }

      flashNotice(
        isUserPlan
          ? shouldDistribute
            ? `Activated ${plan.name} for ${lookupUserForActivePlan.name} with Upline Referral Commissions distributed.`
            : `Activated ${plan.name} for ${lookupUserForActivePlan.name} (Direct - No upline commission).`
          : `Activated ${plan.name} (Leader Plan) for ${lookupUserForActivePlan.name}. 24h Target: Rs. ${Number(targetLevel1 || 5000).toLocaleString()}.`
      );
      setApPhoneInput('');

      const fresh = await pullRemoteState(db.settings);
      if (fresh) {
        onUpdateDb(fresh, { skipRemote: true });
      }
    } finally {
      setActivatingPlan(false);
    }
  };

  // Admin Live Chat state (starts on All Chats inbox list)
  const [selectedChatUserId, setSelectedChatUserId] = useState<string>('');
  const [chatSearch, setChatSearch] = useState('');
  const [chatFilter, setChatFilter] = useState<'all' | 'unread'>('all');
  const [adminArchiveMap, setAdminArchiveMap] = useState<Record<string, ChatMessage[]>>(() =>
    loadAdminChatArchive()
  );
  const [chatInput, setChatInput] = useState('');
  const [uploadingChatImg, setUploadingChatImg] = useState(false);
  const [moderatingUserId, setModeratingUserId] = useState<string | null>(null);
  const [savingBalanceAdjust, setSavingBalanceAdjust] = useState(false);
  const [savingEditUser, setSavingEditUser] = useState(false);
  const [reviewingTaskId, setReviewingTaskId] = useState<string | null>(null);
  const [reviewingTaskAction, setReviewingTaskAction] = useState<'approve' | 'reject' | null>(null);
  const [justCompletedTaskId, setJustCompletedTaskId] = useState<string | null>(null);
  const [justCompletedTaskAction, setJustCompletedTaskAction] = useState<'approved' | 'rejected' | null>(null);
  const [reviewingProofId, setReviewingProofId] = useState<string | null>(null);
  const [reviewingProofAction, setReviewingProofAction] = useState<'approve' | 'reject' | null>(null);
  const [justCompletedProofId, setJustCompletedProofId] = useState<string | null>(null);
  const [justCompletedProofAction, setJustCompletedProofAction] = useState<'approved' | 'rejected' | null>(null);
  const [reviewingDepositId, setReviewingDepositId] = useState<string | null>(null);
  const [reviewingDepositAction, setReviewingDepositAction] = useState<'approve' | 'reject' | null>(null);
  const [justCompletedDepositId, setJustCompletedDepositId] = useState<string | null>(null);
  const [justCompletedDepositAction, setJustCompletedDepositAction] = useState<'approved' | 'rejected' | null>(null);
  const [reviewingWithdrawalId, setReviewingWithdrawalId] = useState<string | null>(null);
  const [reviewingWithdrawalAction, setReviewingWithdrawalAction] = useState<'approve' | 'reject' | null>(null);
  const [justCompletedWdId, setJustCompletedWdId] = useState<string | null>(null);
  const [justCompletedWdAction, setJustCompletedWdAction] = useState<'approved' | 'rejected' | null>(null);
  const [savingDiscount, setSavingDiscount] = useState(false);
  const [spinSummary, setSpinSummary] = useState<AdminSpinSummaryResponse | null>(null);
  const [loadingSpinSummary, setLoadingSpinSummary] = useState(false);
  const [spinRewardInput, setSpinRewardInput] = useState<string>(
    String(db.settings.spinRewardAmount ?? 5)
  );
  const [savingSpinReward, setSavingSpinReward] = useState(false);
  const [restoringUsers, setRestoringUsers] = useState(false);
  const lastAdminReadSyncKeyRef = useRef<string>('');
  const adminChatScrollRef = useRef<HTMLDivElement | null>(null);
  const isAdminNearBottomRef = useRef<boolean>(true);
  const prevAdminThreadIdRef = useRef<string>('');
  const prevAdminLastMsgIdRef = useRef<string>('');
  const [showAdminJumpBottom, setShowAdminJumpBottom] = useState(false);

  useEffect(() => {
    setSettingsForm(db.settings);
    setRulesText(db.settings.withdrawalRules.join('\n'));
    setPosterUrlInput(db.settings.planListPosterUrl || DEFAULT_PLAN_POSTER_URL);
    if (db.settings.spinRewardAmount !== undefined) {
      setSpinRewardInput(String(db.settings.spinRewardAmount));
    }
  }, [db.settings]);

  const loadAdminSpinSummary = async () => {
    setLoadingSpinSummary(true);
    const res = await fetchAdminSpinSummaryApi();
    setLoadingSpinSummary(false);
    if (res.ok && res.data) {
      setSpinSummary(res.data);
      setSpinRewardInput(String(res.data.spinRewardAmount));
    }
  };

  useEffect(() => {
    if (section === 'spin') {
      void loadAdminSpinSummary();
    }
  }, [section]);

  const diagnostics = getBackendDiagnostics();
  const pendingDeposits = db.deposits.filter((d) => d.status === 'pending');
  const pendingWithdrawals = db.withdrawals.filter((w) => w.status === 'pending');
  const pendingWhatsapp = db.whatsappTasks.filter((t) => t.status === 'pending');
  const pendingProofs = db.proofs.filter((p) => p.status === 'pending');
  const unreadChatCount = getUnreadCountForAdmin(db);
  const promoCodes = db.promoCodes || [];

  useEffect(() => {
    const incoming = getUnreadMessagesForAdmin(db);
    if (incoming.length === 0) return;

    // If Admin currently has this thread open, mark it read immediately instead of showing a toast
    if (section === 'chat' && selectedChatUserId) {
      const openThreadMsgs = incoming.filter((m) => m.threadUserId === selectedChatUserId);
      if (openThreadMsgs.length > 0) {
        const latestMs = openThreadMsgs.reduce(
          (max, m) => Math.max(max, new Date(m.createdAt).getTime() || 0),
          Date.now()
        );
        markAdminThreadRead(
          selectedChatUserId,
          latestMs,
          openThreadMsgs.map((m) => m.id)
        );
      }
    }

    const alreadySounded = getAdminNotifiedMessageIds();
    const toAlert = incoming.filter(
      (m) =>
        !(section === 'chat' && selectedChatUserId === m.threadUserId) &&
        !alreadySounded.has(m.id)
    );
    if (toAlert.length > 0) {
      markAdminMessagesNotified(toAlert.map((m) => m.id));
      // Play distinct admin sound alert WITHOUT showing any popup toast notification
      playAdminReceiveSound();
    }
  }, [db, section, selectedChatUserId]);

  useEffect(() => {
    if (section !== 'chat' || !selectedChatUserId) return;
    const { archiveMap } = consumeRelayMessagesForAdmin(db, selectedChatUserId);
    setAdminArchiveMap(archiveMap);
    const threadMsgs = archiveMap[selectedChatUserId] || [];
    const userMsgIds = threadMsgs.filter((m) => m.senderRole === 'user').map((m) => m.id);
    const hasServerUnread = threadMsgs.some((m) => m.senderRole === 'user' && !m.seenByRecipient);
    const syncKey = `${selectedChatUserId}:${userMsgIds.length}:${userMsgIds[userMsgIds.length - 1] || ''}`;
    if ((hasServerUnread || lastAdminReadSyncKeyRef.current === '') && lastAdminReadSyncKeyRef.current !== syncKey) {
      lastAdminReadSyncKeyRef.current = syncKey;
      void markThreadChatReadApi(selectedChatUserId);
    }
  }, [section, selectedChatUserId, db]);

  // Live poll all chat threads when Admin is on Live Chat section so new senders jump straight to top
  useEffect(() => {
    if (section !== 'chat') return;
    let active = true;

    const refreshAdminInbox = async () => {
      const allMsgs = (await fetchAllAdminChatMessages()).filter(
        (m) => (m.senderRole as string) !== 'ai'
      );
      if (!active || allMsgs.length === 0) return;

      const currentMap = { ...loadAdminChatArchive() };
      const byThread = new Map<string, ChatMessage[]>();
      allMsgs.forEach((m) => {
        const list = byThread.get(m.threadUserId) || [];
        list.push(m);
        byThread.set(m.threadUserId, list);
      });

      let changed = false;
      const newlyArrivedUserMsgs: ChatMessage[] = [];
      byThread.forEach((remoteThreadMsgs, uid) => {
        const existing = (currentMap[uid] || []).filter((m) => (m.senderRole as string) !== 'ai');
        const existingIds = new Set(existing.map((m) => m.id));
        const missing = remoteThreadMsgs.filter((m) => !existingIds.has(m.id));
        if (missing.length > 0) {
          changed = true;
          currentMap[uid] = [...existing, ...missing].sort(
            (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
          );
          missing.forEach((m) => {
            if (m.senderRole === 'user' && uid !== selectedChatUserId) {
              newlyArrivedUserMsgs.push(m);
            }
          });
        }
      });

      if (changed) {
        saveAdminChatArchive(currentMap);
        setAdminArchiveMap(currentMap);
      }

      if (newlyArrivedUserMsgs.length > 0) {
        const alreadySounded = getAdminNotifiedMessageIds();
        const freshToSound = newlyArrivedUserMsgs.filter((m) => !alreadySounded.has(m.id));
        if (freshToSound.length > 0) {
          markAdminMessagesNotified(freshToSound.map((m) => m.id));
          playAdminReceiveSound();
        }
      }
    };

    void refreshAdminInbox();
    const timer = window.setInterval(refreshAdminInbox, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [section, selectedChatUserId]);

  useEffect(() => {
    if (section !== 'chat' || !selectedChatUserId) return;
    let active = true;
    const loadRemoteThread = async () => {
      const remoteMsgs = (await fetchThreadChatMessages(selectedChatUserId)).filter(
        (m) => (m.senderRole as string) !== 'ai'
      );
      if (!active || remoteMsgs.length === 0) return;
      const currentMap = { ...loadAdminChatArchive() };
      const existing = (currentMap[selectedChatUserId] || []).filter(
        (m) => (m.senderRole as string) !== 'ai'
      );
      const existingIds = new Set(existing.map((m) => m.id));
      const missing = remoteMsgs.filter((m) => !existingIds.has(m.id));
      const userMsgIds = remoteMsgs.filter((m) => m.senderRole === 'user').map((m) => m.id);
      if (missing.length > 0) {
        const merged = [...existing, ...missing].sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
        currentMap[selectedChatUserId] = merged;
        saveAdminChatArchive(currentMap);
        setAdminArchiveMap(currentMap);
        const latestMs = merged.reduce(
          (max, m) => Math.max(max, new Date(m.createdAt).getTime() || 0),
          Date.now()
        );
        markAdminThreadRead(selectedChatUserId, latestMs, userMsgIds);
        void markThreadChatReadApi(selectedChatUserId);
      } else if (remoteMsgs.some((m) => m.senderRole === 'user' && !m.seenByRecipient)) {
        const latestMs = remoteMsgs.reduce(
          (max, m) => Math.max(max, new Date(m.createdAt).getTime() || 0),
          Date.now()
        );
        markAdminThreadRead(selectedChatUserId, latestMs, userMsgIds);
        void markThreadChatReadApi(selectedChatUserId);
      }
    };
    void loadRemoteThread();
    const timer = window.setInterval(loadRemoteThread, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [section, selectedChatUserId]);

  useEffect(() => {
    if (section !== 'chat' || !selectedChatUserId) {
      prevAdminThreadIdRef.current = '';
      prevAdminLastMsgIdRef.current = '';
      isAdminNearBottomRef.current = true;
      setShowAdminJumpBottom(false);
      return;
    }

    const threadChanged = prevAdminThreadIdRef.current !== selectedChatUserId;
    if (threadChanged) {
      prevAdminThreadIdRef.current = selectedChatUserId;
      isAdminNearBottomRef.current = true;
      setShowAdminJumpBottom(false);
    }

    const archived = (adminArchiveMap[selectedChatUserId] || []).filter(
      (m) => (m.senderRole as string) !== 'ai'
    );
    const queued = db.chatRelayQueue.filter(
      (m) => m.threadUserId === selectedChatUserId && (m.senderRole as string) !== 'ai'
    );
    const mergedMap = new Map<string, ChatMessage>();
    archived.forEach((m) => mergedMap.set(m.id, m));
    queued.forEach((m) => mergedMap.set(m.id, m));
    const sorted = Array.from(mergedMap.values()).sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    const lastMsg = sorted[sorted.length - 1];
    const lastMsgId = lastMsg?.id || '';
    const hasNewLastMsg = lastMsgId !== '' && lastMsgId !== prevAdminLastMsgIdRef.current;
    prevAdminLastMsgIdRef.current = lastMsgId;

    if (!adminChatScrollRef.current) return;

    const shouldAutoScroll =
      threadChanged ||
      (hasNewLastMsg && (lastMsg?.senderRole === 'admin' || isAdminNearBottomRef.current));

    if (shouldAutoScroll) {
      window.requestAnimationFrame(() => {
        if (!adminChatScrollRef.current) return;
        adminChatScrollRef.current.scrollTop = adminChatScrollRef.current.scrollHeight;
        isAdminNearBottomRef.current = true;
        setShowAdminJumpBottom(false);
      });
    }
  }, [section, selectedChatUserId, adminArchiveMap, db.chatRelayQueue]);

  useEffect(() => {
    setUsersPage(1);
  }, [deferredUserSearch]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [section, usersSubView, usersPage, selectedChatUserId]);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    showToast({ type: 'success', title: 'Admin Action', message: msg });
    window.setTimeout(() => setNotice(''), 4000);
  };

  const handleReviewDeposit = async (depositId: string, approve: boolean) => {
    if (reviewingDepositId) return;
    const dep = db.deposits.find((d) => d.id === depositId);
    if (!dep || dep.status !== 'pending') return;

    setReviewingDepositId(depositId);
    setReviewingDepositAction(approve ? 'approve' : 'reject');

    try {
      const res = await reviewDepositApi(depositId, approve);
      if (!res.ok) {
        showToast({
          type: 'error',
          title: 'Review Failed',
          message: res.error || 'Failed to review deposit in database.',
        });
        setReviewingDepositId(null);
        setReviewingDepositAction(null);
        return;
      }

      const finalStatus = approve ? ('approved' as const) : ('rejected' as const);

      // Show completion state on the card first
      setJustCompletedDepositId(depositId);
      setJustCompletedDepositAction(finalStatus);

      if (approve) {
        flashNotice(`Approved deposit for ${dep.userName} & activated ${dep.planName}. Moved to Approved tab.`);
      } else {
        flashNotice(`Rejected deposit for ${dep.userName}. Moved to Rejected tab.`);
      }

      // 450ms visual completion delay so admin observes the action finish before card moves
      await new Promise((resolve) => setTimeout(resolve, 450));

      const nextDeposits = db.deposits.map((d) =>
        d.id === depositId ? { ...d, status: finalStatus, reviewedAt: new Date().toISOString() } : d
      );

      let nextUserPlans = [...db.userPlans];
      let nextUsers = [...db.users];
      let nextTx = [...db.transactions];

      if (approve) {
        const targetPlan = db.plans.find((p) => p.id === dep.planId);
        const dailyProfit = targetPlan ? Number(targetPlan.dailyProfit) : Math.max(1, Math.round(dep.amount * 0.2));
        const durationDays = targetPlan ? Number(targetPlan.durationDays ?? 50) : 50;
        const neverExpire = targetPlan ? Boolean(targetPlan.neverExpire) : false;
        const firstIncomeMode: FirstIncomeMode =
          targetPlan?.firstIncomeMode === 'after_24h' ? 'after_24h' : 'instant';
        const isInstant = firstIncomeMode === 'instant';
        const instantCredit = isInstant ? dailyProfit : 0;
        const now = new Date();

        const newUserPlan: UserPlan = {
          id: generateId(),
          userId: dep.userId,
          planId: dep.planId,
          planName: dep.planName,
          investedAmount: dep.amount,
          dailyProfit,
          neverExpire,
          firstIncomeMode,
          activatedAt: now.toISOString(),
          nextPayoutAt: new Date(now.getTime() + 24 * 3600 * 1000).toISOString(),
          lastPayoutAt: isInstant ? now.toISOString() : undefined,
          expiresAt: neverExpire ? null : new Date(now.getTime() + durationDays * 24 * 3600 * 1000).toISOString(),
          totalCyclesPaid: isInstant ? 1 : 0,
          status: 'active',
          activatedByAdmin: false,
        };

        nextUserPlans = [
          newUserPlan,
          ...nextUserPlans.filter(
            (up) => !(up.userId === dep.userId && up.planId === dep.planId && up.status === 'active')
          ),
        ];

        nextUsers = nextUsers.map((u) => {
          if (u.id !== dep.userId) return u;
          return {
            ...u,
            totalInvested: Number(u.totalInvested || 0) + dep.amount,
            balance: Number(u.balance || 0) + instantCredit,
            totalEarned: Number(u.totalEarned || 0) + instantCredit,
          };
        });

        nextTx = [
          {
            id: generateId(),
            userId: dep.userId,
            type: 'deposit',
            title: `Deposit Approved (${dep.planName})`,
            amount: dep.amount,
            meta: `${dep.methodName} · Plan Activated`,
            createdAt: now.toISOString(),
          },
          ...(isInstant && instantCredit > 0
            ? [
                {
                  id: generateId(),
                  userId: dep.userId,
                  type: 'plan_income' as const,
                  title: `${dep.planName} Instant First Income`,
                  amount: instantCredit,
                  meta: 'Instant first profit credited on plan activation',
                  createdAt: now.toISOString(),
                },
              ]
            : []),
          ...nextTx,
        ];

        // Optimistically credit referral commissions to Level 1, Level 2, Level 3 uplines
        const rates = [
          { level: 1, pct: Number(db.settings.level1Percent) || 0 },
          { level: 2, pct: Number(db.settings.level2Percent) || 0 },
          { level: 3, pct: Number(db.settings.level3Percent) || 0 },
        ];
        const depositor = db.users.find((u) => u.id === dep.userId);
        const visitedIds = new Set<string>([dep.userId]);
        let currentRef = depositor?.referredByCode ? depositor.referredByCode.trim().toUpperCase() : null;

        for (const { level, pct } of rates) {
          if (!currentRef || pct <= 0) break;
          const uplineIdx = nextUsers.findIndex(
            (u) => u.referralCode.trim().toUpperCase() === currentRef
          );
          if (uplineIdx === -1) break;
          const upline = nextUsers[uplineIdx];
          if (visitedIds.has(upline.id)) break;
          visitedIds.add(upline.id);

          const commission = Math.round((dep.amount * pct) / 100);
          if (commission > 0) {
            nextUsers[uplineIdx] = {
              ...upline,
              balance: upline.balance + commission,
              totalEarned: upline.totalEarned + commission,
              referralCommissionEarned: upline.referralCommissionEarned + commission,
            };
            nextTx.unshift({
              id: generateId(),
              userId: upline.id,
              type: 'referral_commission',
              title: `Level ${level} Commission (${dep.userName})`,
              amount: commission,
              meta: `${pct}% of Rs. ${dep.amount.toLocaleString()} plan activation`,
              createdAt: now.toISOString(),
            });
          }
          currentRef = upline.referredByCode ? upline.referredByCode.trim().toUpperCase() : null;
        }
      }

      const optimisticDb: AppDatabase = {
        ...db,
        deposits: nextDeposits,
        userPlans: nextUserPlans,
        users: nextUsers,
        transactions: nextTx,
      };

      onUpdateDb(optimisticDb, { skipRemote: true });

      setReviewingDepositId(null);
      setReviewingDepositAction(null);
      setJustCompletedDepositId(null);
      setJustCompletedDepositAction(null);

      const fresh = await pullRemoteState(db.settings);
      if (fresh) {
        onUpdateDb(fresh, { skipRemote: true });
      }
    } catch (err) {
      setReviewingDepositId(null);
      setReviewingDepositAction(null);
      setJustCompletedDepositId(null);
      setJustCompletedDepositAction(null);
      showToast({
        type: 'error',
        title: 'Review Error',
        message: err instanceof Error ? err.message : 'Network error reviewing deposit.',
      });
    }
  };

  const handleReviewWithdrawal = async (wdId: string, approve: boolean) => {
    if (reviewingWithdrawalId) return;
    const wd = db.withdrawals.find((w) => w.id === wdId);
    if (!wd || wd.status !== 'pending') return;

    setReviewingWithdrawalId(wdId);
    setReviewingWithdrawalAction(approve ? 'approve' : 'reject');

    try {
      const res = await reviewWithdrawalApi(wdId, approve);
      if (!res.ok) {
        showToast({
          type: 'error',
          title: 'Review Failed',
          message: res.error || 'Failed to review withdrawal in database.',
        });
        setReviewingWithdrawalId(null);
        setReviewingWithdrawalAction(null);
        return;
      }

      const finalStatus = approve ? ('approved' as const) : ('rejected' as const);
      const isModeB = wd.taxMode === 'pay_first';

      setJustCompletedWdId(wdId);
      setJustCompletedWdAction(finalStatus);

      flashNotice(
        approve
          ? isModeB
            ? `Withdrawal of Rs. ${wd.grossAmount.toLocaleString()} & Advance Tax proof both APPROVED for ${wd.userName}. Moved to Approved tab.`
            : `Withdrawal of Rs. ${wd.netAmount.toLocaleString()} net approved for ${wd.userName}. Moved to Approved tab.`
          : isModeB
          ? `Withdrawal & Advance Tax payment both REJECTED. Rs. ${wd.grossAmount.toLocaleString()} refunded to ${wd.userName}. Moved to Rejected tab.`
          : `Withdrawal rejected and Rs. ${wd.grossAmount.toLocaleString()} refunded to ${wd.userName}. Moved to Rejected tab.`
      );

      // 450ms visual completion delay so admin observes the action finish before card moves
      await new Promise((resolve) => setTimeout(resolve, 450));

      const nextWds = db.withdrawals.map((w) =>
        w.id === wdId ? { ...w, status: finalStatus, reviewedAt: new Date().toISOString() } : w
      );

      let nextUsers = [...db.users];
      if (approve) {
        nextUsers = nextUsers.map((u) => {
          if (u.id !== wd.userId) return u;
          return {
            ...u,
            totalWithdrawn: Number(u.totalWithdrawn || 0) + Number(wd.grossAmount),
          };
        });
      } else {
        // rejected: refund balance
        nextUsers = nextUsers.map((u) => {
          if (u.id !== wd.userId) return u;
          return {
            ...u,
            balance: Number(u.balance || 0) + Number(wd.grossAmount),
          };
        });
      }

      const optimisticDb: AppDatabase = {
        ...db,
        withdrawals: nextWds,
        users: nextUsers,
      };

      onUpdateDb(optimisticDb, { skipRemote: true });

      setReviewingWithdrawalId(null);
      setReviewingWithdrawalAction(null);
      setJustCompletedWdId(null);
      setJustCompletedWdAction(null);

      const fresh = await pullRemoteState(db.settings);
      if (fresh) {
        onUpdateDb(fresh, { skipRemote: true });
      }
    } catch (err) {
      setReviewingWithdrawalId(null);
      setReviewingWithdrawalAction(null);
      setJustCompletedWdId(null);
      setJustCompletedWdAction(null);
      showToast({
        type: 'error',
        title: 'Review Error',
        message: err instanceof Error ? err.message : 'Network error reviewing withdrawal.',
      });
    }
  };

  const handleReviewWhatsappTask = async (taskId: string, approve: boolean) => {
    if (reviewingTaskId) return;
    const task = db.whatsappTasks.find((t) => t.id === taskId);
    if (!task || task.status !== 'pending') return;

    setReviewingTaskId(taskId);
    setReviewingTaskAction(approve ? 'approve' : 'reject');
    try {
      const res = await reviewWhatsappTaskApi(taskId, approve);
      if (!res.ok) {
        showToast({
          type: 'error',
          title: 'Review Failed',
          message: res.error || 'Could not update WhatsApp task in database.',
        });
        setReviewingTaskId(null);
        setReviewingTaskAction(null);
        return;
      }

      const finalStatus = approve ? ('approved' as const) : ('rejected' as const);
      const reward = res.credited === false ? 0 : Number(res.rewardAmount ?? task.rewardAmount);

      setJustCompletedTaskId(taskId);
      setJustCompletedTaskAction(finalStatus);

      flashNotice(
        approve
          ? reward > 0
            ? `Approved WhatsApp task & credited Rs. ${reward} to ${task.userName}. Moved to Approved tab.`
            : `Approved WhatsApp task for ${task.userName} (one-time reward already claimed). Moved to Approved tab.`
          : `Rejected WhatsApp screenshot for ${task.userName}. Moved to Rejected tab.`
      );

      await new Promise((resolve) => setTimeout(resolve, 450));

      const nowIso = new Date().toISOString();
      const nextTasks = db.whatsappTasks.map((t) => {
        if (t.id === taskId) {
          return { ...t, status: finalStatus, reviewedAt: nowIso };
        }
        if (approve && t.userId === task.userId && t.status === 'pending') {
          return { ...t, status: 'rejected' as const, reviewedAt: nowIso };
        }
        return t;
      });

      const nextUsers = db.users.map((u) => {
        if (u.id !== task.userId) return u;
        if (approve) {
          return {
            ...u,
            whatsappRewardStatus: 'approved' as const,
            balance: u.balance + reward,
            totalEarned: u.totalEarned + reward,
            taskRewardEarned: u.taskRewardEarned + reward,
          };
        }
        return {
          ...u,
          whatsappRewardStatus: 'rejected' as const,
        };
      });

      const nextTransactions =
        approve && reward > 0
          ? [
              {
                id: generateId(),
                userId: task.userId,
                type: 'whatsapp_reward' as const,
                title: 'WhatsApp Channel Follow Reward',
                amount: reward,
                meta: 'One-time verified task bonus',
                createdAt: nowIso,
              },
              ...db.transactions,
            ]
          : db.transactions;

      onUpdateDb(
        {
          ...db,
          whatsappTasks: nextTasks,
          users: nextUsers,
          transactions: nextTransactions,
        },
        { skipRemote: true }
      );

      setReviewingTaskId(null);
      setReviewingTaskAction(null);
      setJustCompletedTaskId(null);
      setJustCompletedTaskAction(null);

      const fresh = await pullRemoteState(db.settings);
      if (fresh) {
        onUpdateDb(fresh, { skipRemote: true });
      }
    } catch (err) {
      setReviewingTaskId(null);
      setReviewingTaskAction(null);
      setJustCompletedTaskId(null);
      setJustCompletedTaskAction(null);
      showToast({
        type: 'error',
        title: 'Review Error',
        message: err instanceof Error ? err.message : 'Network error reviewing WhatsApp task.',
      });
    }
  };

  const handleReviewProof = async (proofId: string, approve: boolean) => {
    if (reviewingProofId) return;
    const prf = db.proofs.find((p) => p.id === proofId);
    if (!prf || prf.status !== 'pending') return;

    const chosenReward =
      proofRewards[proofId] ?? Math.floor(Math.random() * 10) + 1;
    const clampedReward = Math.min(10, Math.max(1, chosenReward));

    setReviewingProofId(proofId);
    setReviewingProofAction(approve ? 'approve' : 'reject');
    try {
      const res = await reviewProofApi(proofId, approve, clampedReward);
      if (!res.ok) {
        showToast({
          type: 'error',
          title: 'Review Failed',
          message: res.error || 'Could not update withdrawal proof in database.',
        });
        setReviewingProofId(null);
        setReviewingProofAction(null);
        return;
      }

      const finalStatus = approve ? ('approved' as const) : ('rejected' as const);
      const finalReward = approve ? Number(res.rewardAmount ?? clampedReward) : 0;

      setJustCompletedProofId(proofId);
      setJustCompletedProofAction(finalStatus);

      flashNotice(
        approve
          ? `Proof accepted & Rs. ${finalReward} reward credited to ${prf.userName}. Moved to Approved tab.`
          : `Proof rejected for ${prf.userName}. Moved to Rejected tab.`
      );

      await new Promise((resolve) => setTimeout(resolve, 450));

      const nowIso = new Date().toISOString();
      const nextProofs = db.proofs.map((p) =>
        p.id === proofId
          ? {
              ...p,
              status: finalStatus,
              rewardAmount: finalReward,
              reviewedAt: nowIso,
            }
          : p
      );

      const nextUsers = approve
        ? db.users.map((u) =>
            u.id === prf.userId
              ? {
                  ...u,
                  balance: u.balance + finalReward,
                  totalEarned: u.totalEarned + finalReward,
                  taskRewardEarned: u.taskRewardEarned + finalReward,
                }
              : u
          )
        : db.users;

      const nextTransactions = approve
        ? [
            {
              id: generateId(),
              userId: prf.userId,
              type: 'proof_reward' as const,
              title: 'Withdrawal Proof Share Reward',
              amount: finalReward,
              meta: 'Published on Proofs Showcase',
              createdAt: nowIso,
            },
            ...db.transactions,
          ]
        : db.transactions;

      onUpdateDb(
        {
          ...db,
          proofs: nextProofs,
          users: nextUsers,
          transactions: nextTransactions,
        },
        { skipRemote: true }
      );

      setReviewingProofId(null);
      setReviewingProofAction(null);
      setJustCompletedProofId(null);
      setJustCompletedProofAction(null);

      const fresh = await pullRemoteState(db.settings);
      if (fresh) {
        onUpdateDb(fresh, { skipRemote: true });
      }
    } catch (err) {
      setReviewingProofId(null);
      setReviewingProofAction(null);
      setJustCompletedProofId(null);
      setJustCompletedProofAction(null);
      showToast({
        type: 'error',
        title: 'Review Error',
        message: err instanceof Error ? err.message : 'Network error reviewing proof.',
      });
    }
  };

  const handleRestoreDoublePlanUsers = async () => {
    setRestoringUsers(true);
    try {
      const res = await restoreDoublePlanUsersApi();
      if (!res.ok) {
        showToast({
          type: 'error',
          title: 'Fix Failed',
          message: res.error || 'Failed to rebalance double profit accounts.',
        });
        return;
      }

      showToast({
        type: 'success',
        title: 'Profit Rebalanced (1 Plan Each)',
        message: '10 users ka extra double profit remove krke legitimate single-plan balance set kr diya gaya hai.',
      });

      const fresh = await pullRemoteState(db.settings);
      if (fresh) {
        onUpdateDb(fresh, { skipRemote: true });
      }
    } finally {
      setRestoringUsers(false);
    }
  };

  const handleDeleteProof = async (proofId: string) => {
    const prf = db.proofs.find((p) => p.id === proofId);
    if (!prf || deletingProofId) return;
    setDeletingProofId(proofId);

    const res = await deleteProofFromApi(proofId);
    if (!res.ok) {
      setDeletingProofId(null);
      showToast({
        type: 'error',
        title: 'Delete Failed',
        message: res.error || 'Could not remove proof from database.',
      });
      return;
    }

    onUpdateDb(
      {
        ...db,
        proofs: db.proofs.filter((p) => p.id !== proofId),
      },
      { skipRemote: true }
    );
    setDeletingProofId(null);
    flashNotice(`Deleted withdrawal proof by ${prf.userName} from database & showcase.`);
  };

  const resetPlanForm = () => {
    setEditingPlanId(null);
    setPlanName('');
    setPlanPrice('2000');
    setPlanDaily('260');
    setPlanDays('30');
    setPlanNeverExpire(false);
    setPlanFirstIncome('instant');
    setPlanDesc('');
  };

  const startEditPlan = (plan: InvestmentPlan) => {
    setEditingPlanId(plan.id);
    setPlanName(plan.name);
    setPlanPrice(String(plan.price));
    setPlanDaily(String(plan.dailyProfit));
    setPlanDays(String(plan.durationDays));
    setPlanNeverExpire(plan.neverExpire);
    setPlanFirstIncome(plan.firstIncomeMode);
    setPlanDesc(plan.description);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const price = Number(planPrice);
    const dailyProfit = Number(planDaily);
    const durationDays = Number(planDays);
    if (!planName.trim() || price <= 0 || dailyProfit <= 0) return;

    if (editingPlanId) {
      const updates: Partial<InvestmentPlan> = {
        name: planName.trim(),
        price,
        dailyProfit,
        durationDays: planNeverExpire ? 3650 : Math.max(1, durationDays),
        neverExpire: planNeverExpire,
        firstIncomeMode: planFirstIncome,
        description: planDesc.trim() || db.plans.find((p) => p.id === editingPlanId)?.description || '',
      };
      const res = await updatePlanApi(editingPlanId, updates);
      if (!res.ok) {
        showToast({ type: 'error', title: 'Update Failed', message: res.error || 'Could not update plan in MySQL.' });
        return;
      }
      const nextPlans = db.plans.map((p) =>
        p.id === editingPlanId ? { ...p, ...updates } : p
      );
      onUpdateDb({ ...db, plans: nextPlans }, { skipRemote: true });
      flashNotice(`Updated plan "${planName.trim()}".`);
      resetPlanForm();
      return;
    }

    const newPlan: InvestmentPlan = {
      id: generateId(),
      name: planName.trim(),
      price,
      dailyProfit,
      durationDays: planNeverExpire ? 3650 : Math.max(1, durationDays),
      neverExpire: planNeverExpire,
      firstIncomeMode: planFirstIncome,
      description:
        planDesc.trim() || 'Managed Malika Project portfolio with daily returns.',
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    const res = await createPlanApi(newPlan);
    if (!res.ok) {
      showToast({ type: 'error', title: 'Create Failed', message: res.error || 'Could not create plan in MySQL.' });
      return;
    }
    const createdPlan = res.id ? { ...newPlan, id: res.id } : newPlan;
    onUpdateDb({ ...db, plans: [createdPlan, ...db.plans] }, { skipRemote: true });
    flashNotice(`Created plan "${createdPlan.name}".`);
    resetPlanForm();
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = promoCodeInput.trim().toUpperCase().replace(/\s+/g, '');
    const reward = Math.max(1, Math.floor(Number(promoRewardInput)));
    const maxUses = Math.max(1, Math.floor(Number(promoMaxUsesInput)));
    if (!cleanCode || !Number.isFinite(reward) || !Number.isFinite(maxUses)) return;

    if (promoCodes.some((p) => p.code.toUpperCase() === cleanCode)) {
      flashNotice(`Promo code "${cleanCode}" already exists.`);
      return;
    }

    const res = await createPromoApi({
      code: cleanCode,
      rewardAmount: reward,
      maxUses,
    });
    if (!res.ok) {
      showToast({
        type: 'error',
        title: 'Promo Error',
        message: res.error || 'Could not create promo code.',
      });
      return;
    }

    const created: PromoCode = {
      id: res.id || generateId(),
      code: cleanCode,
      rewardAmount: reward,
      maxUses,
      usedByUserIds: [],
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    onUpdateDb({ ...db, promoCodes: [created, ...promoCodes] }, { skipRemote: true });
    setPromoCodeInput('');
    flashNotice(`Created promo code ${cleanCode} (+Rs. ${reward.toLocaleString()}, max ${maxUses} uses).`);
  };

  const handleDirectActivatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activatingPlan) return;
    const targetUser = db.users.find((u) => u.id === directUserId);
    const targetPlan = db.plans.find((p) => p.id === directPlanId);
    if (!targetUser || !targetPlan) return;

    setActivatingPlan(true);
    try {
      const res = await activateAdminUserPlanApi({
        userId: targetUser.id,
        planId: targetPlan.id,
        mode: 'standard',
        neverExpireOverride: directNeverExpire,
      });
      if (!res.ok) {
        showToast({ type: 'error', title: 'Activation Failed', message: res.error || 'Could not activate user plan in MySQL.' });
        return;
      }

      flashNotice(
        `Activated ${targetPlan.name} (${
          directNeverExpire ? 'Never Expire' : `${targetPlan.durationDays} Days`
        }) for ${targetUser.name}.`
      );
      const fresh = await pullRemoteState(db.settings);
      if (fresh) {
        onUpdateDb(fresh, { skipRemote: true });
      }
    } finally {
      setActivatingPlan(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const { url } = await uploadImageToImgBB(file, 'payment_logo');
      setPmLogo(url);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Upload Failed',
        message: err instanceof Error ? err.message : 'Unable to upload payment logo.',
      });
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleAddMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pmName.trim() || !pmNumber.trim()) return;
    const newMethod: PaymentMethod = {
      id: generateId(),
      name: pmName.trim(),
      logoUrl: pmLogo.trim(),
      accountNumber: pmNumber.trim(),
      holderName: pmHolder.trim(),
      isAvailable: pmAvailable,
      createdAt: new Date().toISOString(),
    };
    const res = await upsertPaymentMethodApi(newMethod);
    if (!res.ok) {
      showToast({ type: 'error', title: 'Save Failed', message: res.error || 'Could not add payment method to MySQL.' });
      return;
    }
    const saved = res.id ? { ...newMethod, id: res.id } : newMethod;
    onUpdateDb({ ...db, paymentMethods: [saved, ...db.paymentMethods] }, { skipRemote: true });
    setPmName('');
    setPmNumber('');
    setPmHolder('');
    setPmLogo('');
    flashNotice(`Added payment method "${saved.name}".`);
  };

  const handleUpdateMethodLogo = async (
    methodId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const targetMethod = db.paymentMethods.find((m) => m.id === methodId);
    if (!targetMethod) return;
    setUploadingMethodId(methodId);
    try {
      const { url } = await uploadImageToImgBB(file, 'payment_logo');
      const updated = { ...targetMethod, logoUrl: url };
      const res = await upsertPaymentMethodApi(updated);
      if (!res.ok) {
        showToast({ type: 'error', title: 'Save Failed', message: res.error || 'Could not update gateway logo in MySQL.' });
        return;
      }
      onUpdateDb(
        {
          ...db,
          paymentMethods: db.paymentMethods.map((item) =>
            item.id === methodId ? updated : item
          ),
        },
        { skipRemote: true }
      );
      flashNotice('Updated gateway logo image.');
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Upload Failed',
        message: err instanceof Error ? err.message : 'Unable to update gateway logo.',
      });
    } finally {
      setUploadingMethodId(null);
      e.target.value = '';
    }
  };

  const handleToggleDiscount = async () => {
    if (savingDiscount) return;
    const nextEnabled = !Boolean(db.settings.discountEnabled);
    const pct = Math.min(90, Math.max(1, Number(db.settings.discountPercent || 10)));
    setSavingDiscount(true);
    try {
      const res = await updateAdminSettingsApi({
        discountEnabled: nextEnabled,
        discountPercent: pct,
      });
      if (!res.ok) {
        showToast({
          type: 'error',
          title: 'Update Failed',
          message: res.error || 'Could not save discount status to database.',
        });
        return;
      }
      onUpdateDb(
        {
          ...db,
          settings: {
            ...db.settings,
            discountEnabled: nextEnabled,
            discountPercent: pct,
          },
        },
        { skipRemote: true }
      );
      flashNotice(
        nextEnabled
          ? `Festival Discount (${pct}% OFF) is now LIVE for all users!`
          : 'Discount turned off for all users.'
      );
    } finally {
      setSavingDiscount(false);
    }
  };

  const handleSaveDiscountPercent = async (nextPctRaw: number) => {
    const pct = Math.min(90, Math.max(1, Math.round(nextPctRaw || 10)));
    setSavingDiscount(true);
    try {
      const res = await updateAdminSettingsApi({
        discountEnabled: Boolean(db.settings.discountEnabled),
        discountPercent: pct,
      });
      if (!res.ok) {
        showToast({
          type: 'error',
          title: 'Save Failed',
          message: res.error || 'Could not save discount percentage.',
        });
        return;
      }
      onUpdateDb(
        {
          ...db,
          settings: { ...db.settings, discountPercent: pct },
        },
        { skipRemote: true }
      );
      flashNotice(`Updated plan discount to ${pct}% for all users.`);
    } finally {
      setSavingDiscount(false);
    }
  };

  const handleSaveSpinReward = async (nextValRaw: number) => {
    if (savingSpinReward) return;
    const rewardAmount = Math.max(1, Math.min(50000, Math.round(nextValRaw || 5)));
    setSavingSpinReward(true);
    try {
      const res = await updateAdminSettingsApi({ spinRewardAmount: rewardAmount });
      if (!res.ok) {
        showToast({
          type: 'error',
          title: 'Save Failed',
          message: res.error || 'Could not update Lucky Spin prize amount.',
        });
        return;
      }
      setSpinRewardInput(String(rewardAmount));
      setSettingsForm((prev) => ({ ...prev, spinRewardAmount: rewardAmount }));
      onUpdateDb(
        {
          ...db,
          settings: { ...db.settings, spinRewardAmount: rewardAmount },
        },
        { skipRemote: true }
      );
      setSpinSummary((prev) => (prev ? { ...prev, spinRewardAmount: rewardAmount } : prev));
      flashNotice(`4D Lucky Spin winning prize set to Rs. ${rewardAmount.toLocaleString()}.`);
    } finally {
      setSavingSpinReward(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedRules = rulesText
      .split('\n')
      .map((r) => r.trim())
      .filter(Boolean);

    const nextSettings: PlatformSettings = {
      ...settingsForm,
      withdrawalRules: cleanedRules,
    };

    const res = await updateAdminSettingsApi(nextSettings);
    if (!res.ok) {
      showToast({
        type: 'error',
        title: 'Save Failed',
        message: res.error || 'Could not persist platform settings to MySQL.',
      });
      return;
    }

    onUpdateDb(
      {
        ...db,
        settings: nextSettings,
      },
      { skipRemote: true }
    );
    flashNotice('Platform settings saved across Malika Project.');
  };

  const handleAdminSendMessage = (payload: { text?: string; imageUrl?: string }) => {
    if (!selectedChatUserId) return;
    const targetUser = db.users.find((u) => u.id === selectedChatUserId);
    if (!targetUser) return;
    const cleanText = (payload.text || '').trim();
    if (!cleanText && !payload.imageUrl) return;

    const msg: ChatMessage = {
      id: generateId(),
      threadUserId: targetUser.id,
      threadUserName: targetUser.name,
      senderRole: 'admin',
      senderName: adminUser.name,
      text: cleanText,
      imageUrl: payload.imageUrl,
      createdAt: new Date().toISOString(),
    };

    const nextMap = { ...loadAdminChatArchive() };
    nextMap[targetUser.id] = [...(nextMap[targetUser.id] || []), msg];
    saveAdminChatArchive(nextMap);
    setAdminArchiveMap(nextMap);

    onUpdateDb(
      {
        ...db,
        chatRelayQueue: [...db.chatRelayQueue, msg],
      },
      { skipRemote: true }
    );
    isAdminNearBottomRef.current = true;
    setShowAdminJumpBottom(false);
    void sendChatMessageDirectly(msg);
    setChatInput('');
  };

  const handleAdminChatImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingChatImg(true);
    try {
      const { url } = await uploadImageToImgBB(file, 'chat');
      handleAdminSendMessage({ imageUrl: url, text: chatInput.trim() || 'Shared an image' });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Upload Failed',
        message: err instanceof Error ? err.message : 'Unable to send chat image.',
      });
    } finally {
      setUploadingChatImg(false);
      e.target.value = '';
    }
  };

  const handleToggleUserModeration = async (
    target: User,
    field: 'isAccountBlocked' | 'isChatBlocked'
  ) => {
    if (target.role === 'admin') return;
    const nextValue = !Boolean(target[field]);
    setModeratingUserId(target.id);
    try {
      const payload =
        field === 'isAccountBlocked'
          ? { isAccountBlocked: nextValue }
          : { isChatBlocked: nextValue };
      const res = await moderateAdminUserApi(target.id, payload);
      if (!res.ok) {
        showToast({
          type: 'error',
          title: 'Update Failed',
          message: res.error || 'Could not update user block status.',
        });
        return;
      }
      onUpdateDb(
        {
          ...db,
          users: db.users.map((item) =>
            item.id === target.id ? { ...item, [field]: nextValue } : item
          ),
        },
        { skipRemote: true }
      );
      const label =
        field === 'isAccountBlocked'
          ? nextValue
            ? `${target.name}'s account has been blocked & logged out.`
            : `${target.name}'s account has been unblocked.`
          : nextValue
          ? `${target.name}'s live chat has been blocked.`
          : `${target.name}'s live chat has been unblocked.`;
      flashNotice(label);
    } finally {
      setModeratingUserId(null);
    }
  };

  const nonAdminUsers = useMemo(
    () => db.users.filter((u) => u.role !== 'admin'),
    [db.users]
  );

  const indexedUsers = useMemo(
    () =>
      nonAdminUsers.map((u) => ({
        user: u,
        nameLower: u.name.toLowerCase(),
        phoneLower: u.phone.toLowerCase(),
        phoneDigits: normalizePhone(u.phone).toLowerCase(),
        codeLower: u.referralCode.toLowerCase(),
      })),
    [nonAdminUsers]
  );

  const filteredUsers = useMemo(() => {
    const raw = deferredUserSearch.trim().toLowerCase();
    if (!raw) return nonAdminUsers;
    const rawDigits = normalizePhone(raw).toLowerCase();
    return indexedUsers
      .filter(
        (entry) =>
          entry.nameLower.includes(raw) ||
          entry.phoneLower.includes(raw) ||
          (rawDigits.length > 0 && entry.phoneDigits.includes(rawDigits)) ||
          entry.codeLower.includes(raw)
      )
      .map((entry) => entry.user);
  }, [deferredUserSearch, indexedUsers, nonAdminUsers]);

  const USERS_PER_PAGE = 10;
  const totalUserPages = Math.max(1, Math.ceil(filteredUsers.length / USERS_PER_PAGE));
  const safeUsersPage = Math.min(usersPage, totalUserPages);
  const paginatedUsers = useMemo(
    () =>
      filteredUsers.slice(
        (safeUsersPage - 1) * USERS_PER_PAGE,
        safeUsersPage * USERS_PER_PAGE
      ),
    [filteredUsers, safeUsersPage]
  );

  // Build All Chats inbox threads (only users with messages by default; newest message on TOP)
  const chatInboxThreads = useMemo(() => {
    const userMap = new Map<string, User>();
    nonAdminUsers.forEach((u) => userMap.set(u.id, u));

    const threadIds = new Set<string>();
    Object.keys(adminArchiveMap).forEach((uid) => {
      if ((adminArchiveMap[uid] || []).length > 0) {
        threadIds.add(uid);
      }
    });
    db.chatRelayQueue.forEach((m) => {
      if (m.threadUserId) threadIds.add(m.threadUserId);
    });

    const q = chatSearch.trim().toLowerCase();
    const qDigits = normalizePhone(q).toLowerCase();

    // When searching, allow matching any registered user too
    if (q) {
      nonAdminUsers.forEach((u) => {
        const matches =
          u.name.toLowerCase().includes(q) ||
          u.phone.toLowerCase().includes(q) ||
          (qDigits.length > 0 && normalizePhone(u.phone).toLowerCase().includes(qDigits));
        if (matches) threadIds.add(u.id);
      });
    }

    const readMap = getAdminThreadReadMap();
    const readIds = getAdminReadMessageIds();
    const items = Array.from(threadIds)
      .map((uid) => {
        const userObj = userMap.get(uid);
        const archived = (adminArchiveMap[uid] || []).filter(
          (m) => (m.senderRole as string) !== 'ai'
        );
        const queued = db.chatRelayQueue.filter(
          (m) => m.threadUserId === uid && (m.senderRole as string) !== 'ai'
        );
        const mergedMap = new Map<string, ChatMessage>();
        archived.forEach((m) => mergedMap.set(m.id, m));
        queued.forEach((m) => mergedMap.set(m.id, m));
        const messages = Array.from(mergedMap.values()).sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
        const lastRead = readMap[uid] || 0;
        const unreadCount = messages.filter(
          (m) =>
            m.senderRole === 'user' &&
            !m.seenByRecipient &&
            !readIds.has(m.id) &&
            new Date(m.createdAt).getTime() > lastRead
        ).length;
        const lastMsg = messages[messages.length - 1] || null;
        const lastMsgTime = messages.reduce(
          (max, m) => Math.max(max, new Date(m.createdAt).getTime() || 0),
          0
        );

        const displayName = userObj?.name || lastMsg?.threadUserName || 'Investor';
        const displayPhone = userObj?.phone || '';

        return {
          userId: uid,
          user: userObj || null,
          displayName,
          displayPhone,
          messages,
          unreadCount,
          lastMsg,
          lastMsgTime,
        };
      })
      .filter((t) => {
        if (!q) return t.messages.length > 0;
        return (
          t.displayName.toLowerCase().includes(q) ||
          t.displayPhone.toLowerCase().includes(q) ||
          (qDigits.length > 0 && normalizePhone(t.displayPhone).toLowerCase().includes(qDigits))
        );
      });

    // Always put the user who sent the latest message at the VERY TOP
    items.sort((a, b) => {
      if (b.lastMsgTime !== a.lastMsgTime) return b.lastMsgTime - a.lastMsgTime;
      return b.unreadCount - a.unreadCount;
    });

    return items;
  }, [nonAdminUsers, adminArchiveMap, db.chatRelayQueue, chatSearch]);

  const navItems: { id: AdminSection; label: string; badge?: number }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'deposits', label: 'Deposits', badge: pendingDeposits.length },
    { id: 'withdrawals', label: 'Withdrawals', badge: pendingWithdrawals.length },
    { id: 'whatsapp_tasks', label: 'WhatsApp Tasks', badge: pendingWhatsapp.length },
    { id: 'withdrawal_proofs', label: 'Withdrawal Proofs', badge: pendingProofs.length },
    { id: 'plans', label: 'Plans' },
    {
      id: 'active_plans',
      label: 'Active Plans',
      badge: db.userPlans.filter((p) => p.isLeaderPlan && p.status === 'active').length,
    },
    { id: 'promos', label: 'Promo Codes', badge: promoCodes.length },
    { id: 'spin', label: '4D Lucky Spin' },
    { id: 'methods', label: 'Payment Methods' },
    { id: 'users', label: 'Users', badge: nonAdminUsers.length },
    { id: 'chat', label: 'Live Chat', badge: unreadChatCount },
    { id: 'settings', label: 'Settings & API' },
  ];

  const activeThreadMessages = useMemo(() => {
    if (!selectedChatUserId) return [];
    const archived = (adminArchiveMap[selectedChatUserId] || []).filter(
      (m) => (m.senderRole as string) !== 'ai'
    );
    const queued = db.chatRelayQueue.filter(
      (m) => m.threadUserId === selectedChatUserId && (m.senderRole as string) !== 'ai'
    );
    const mergedMap = new Map<string, ChatMessage>();
    archived.forEach((m) => mergedMap.set(m.id, m));
    queued.forEach((m) => mergedMap.set(m.id, m));
    return Array.from(mergedMap.values()).sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }, [selectedChatUserId, adminArchiveMap, db.chatRelayQueue]);

  const teamLookupTarget = teamLookupPhone.trim()
    ? db.users.find(
        (u) =>
          u.role !== 'admin' &&
          (normalizePhone(u.phone) === normalizePhone(teamLookupPhone) ||
            u.phone.includes(teamLookupPhone.trim()))
      )
    : undefined;

  const handleUploadPosterImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPoster(true);
    try {
      const { url } = await uploadImageToImgBB(file, 'poster');
      const res = await updateAdminSettingsApi({ planListPosterUrl: url });
      if (!res.ok) {
        showToast({ type: 'error', title: 'Save Failed', message: res.error || 'Could not save poster URL to database.' });
        return;
      }
      setPosterUrlInput(url);
      onUpdateDb(
        {
          ...db,
          settings: { ...db.settings, planListPosterUrl: url },
        },
        { skipRemote: true }
      );
      flashNotice('Updated official Plan List Poster image.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Poster upload failed.';
      showToast({ type: 'error', title: 'Upload Failed', message: msg });
    } finally {
      setUploadingPoster(false);
      e.target.value = '';
    }
  };

  return (
    <div className="min-h-screen bg-[#110122] text-white flex flex-col admin-shell">
      {/* Side Menu Drawer (Mobile & Tablet) */}
      <AnimatePresence>
        {isSideDrawerOpen && (
          <div className="fixed inset-0 z-[9999] bg-black/85 flex lg:hidden">
            <motion.div
              initial={{ x: -280, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -280, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="w-72 bg-[#170430] border-r border-[#FDE68A]/30 p-4 flex flex-col justify-between h-full"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[#FDE68A]/20">
                  <div className="flex items-center gap-2.5">
                    <MalikaLogoImage className="w-9 h-9 shrink-0" />
                    <span className="font-display font-bold text-base text-[#FDE68A]">
                      Admin Menu
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsSideDrawerOpen(false)}
                    className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold flex items-center justify-center cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                <nav className="space-y-1 overflow-y-auto max-h-[75vh]">
                  {navItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (item.id === 'chat') setSelectedChatUserId('');
                        if (item.id === 'users') {
                          setUsersSubView('list');
                          setUsersPage(1);
                        }
                        setSection(item.id);
                        setIsSideDrawerOpen(false);
                      }}
                      className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between transition-colors cursor-pointer ${
                        section === item.id
                          ? 'royal-btn-gold text-[#1E0B36]'
                          : 'text-purple-200 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span>{item.label}</span>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-400 text-[#1E0B36] text-[10px] font-mono font-bold tabular-nums">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  ))}
                </nav>
              </div>

              <button
                type="button"
                onClick={onExitAdmin}
                className="w-full h-10 rounded-xl bg-red-600/20 border border-red-400/40 text-red-200 text-xs font-bold hover:bg-red-600/30 cursor-pointer"
              >
                Back to Main Website
              </button>
            </motion.div>
            <div className="flex-1" onClick={() => setIsSideDrawerOpen(false)} />
          </div>
        )}
      </AnimatePresence>

      {/* Clean Full-Screen Sticky Top Header */}
      <header className="sticky top-0 z-40 h-16 px-4 sm:px-6 bg-[#170430] border-b border-[#FDE68A]/30 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setIsSideDrawerOpen(true)}
            className="lg:hidden w-10 h-10 rounded-xl bg-[#280A52] border border-[#FDE68A]/40 text-[#FDE68A] flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Open Admin Menu"
          >
            <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <MalikaLogoImage className="w-9 h-9 shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display text-base sm:text-lg font-bold text-[#FDE68A] truncate">
              Admin Command Center
            </h1>
            <p className="text-[11px] text-purple-200/80 hidden sm:block truncate">
              Manage deposits, withdrawals, users, plans &amp; platform configuration
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onExitAdmin}
          className="h-10 px-4 rounded-xl royal-btn-gold text-xs font-extrabold cursor-pointer whitespace-nowrap shrink-0"
        >
          Back to Main Website
        </button>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Persistent Clean Desktop Sidebar */}
        <aside className="hidden lg:flex w-60 shrink-0 flex-col justify-between bg-[#15032D] border-r border-[#FDE68A]/20 p-3">
          <nav className="space-y-1 sticky top-20">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'chat') setSelectedChatUserId('');
                  if (item.id === 'users') {
                    setUsersSubView('list');
                    setUsersPage(1);
                  }
                  setSection(item.id);
                }}
                className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between transition-colors cursor-pointer ${
                  section === item.id
                    ? 'royal-btn-gold text-[#1E0B36]'
                    : 'text-purple-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span>{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-400 text-[#1E0B36] text-[10px] font-mono font-bold tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </aside>

        {/* Clean Full-Width Main Content Area */}
        <div className="flex-1 min-w-0 p-4 sm:p-6 space-y-5 w-full">
          {!diagnostics.connected && diagnostics.lastError && (
            <div className="rounded-2xl bg-amber-500/15 border border-amber-400/60 p-4">
              <h2 className="font-display font-bold text-sm text-[#FDE68A]">
                MySQL Backend Connection Pending
              </h2>
              <p className="text-xs text-purple-100 mt-1">
                {diagnostics.lastError}. Verify DB_HOST, DB_USER, DB_PASSWORD, and DB_NAME in your Hostinger Node.js environment variables.
              </p>
            </div>
          )}

          {notice && (
            <div className="p-3.5 rounded-2xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-100 text-xs sm:text-sm font-medium">
              {notice}
            </div>
          )}

          {/* 1. OVERVIEW */}
      {section === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="royal-glass-card rounded-2xl p-5">
              <span className="block text-xs text-purple-200">Registered Investors</span>
              <span className="font-mono text-2xl font-bold text-white tabular-nums">
                {nonAdminUsers.length}
              </span>
            </div>
            <div className="royal-glass-card rounded-2xl p-5">
              <span className="block text-xs text-purple-200">Total Platform Invested</span>
              <span className="font-mono text-2xl font-bold text-[#FDE68A] tabular-nums">
                Rs.{' '}
                {nonAdminUsers
                  .reduce((acc, u) => acc + u.totalInvested, 0)
                  .toLocaleString()}
              </span>
            </div>
            <div className="royal-glass-card rounded-2xl p-5">
              <span className="block text-xs text-purple-200">Pending Deposits</span>
              <span className="font-mono text-2xl font-bold text-amber-300 tabular-nums">
                {pendingDeposits.length}
              </span>
            </div>
            <div className="royal-glass-card rounded-2xl p-5">
              <span className="block text-xs text-purple-200">Pending Withdrawals</span>
              <span className="font-mono text-2xl font-bold text-red-300 tabular-nums">
                {pendingWithdrawals.length}
              </span>
            </div>
          </div>

          <div className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-3">
            <h2 className="font-display font-bold text-lg text-[#FDE68A]">
              Team Leaders Performance Overview
            </h2>
            {nonAdminUsers.filter((u) => u.isTeamLeader || getTeamDownline(db, u).level1.length > 0)
              .length === 0 ? (
              <p className="text-xs text-purple-200/80">
                Team Leader commission &amp; team volume metrics will appear here once users invite members.
              </p>
            ) : (
              <div className="divide-y divide-[#FDE68A]/15 text-xs">
                {nonAdminUsers
                  .filter((u) => u.isTeamLeader || getTeamDownline(db, u).level1.length > 0)
                  .map((leader) => {
                    const stats = getTeamDownline(db, leader);
                    return (
                      <div
                        key={leader.id}
                        className="py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <span className="font-bold text-sm text-white">{leader.name}</span>
                          <span className="block text-purple-200/85 tabular-nums">
                            {leader.phone} · Team: {stats.level1.length + stats.level2.length + stats.level3.length} members
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-4 font-mono tabular-nums">
                          <span className="text-purple-100">
                            Team Invested:{' '}
                            <strong className="text-[#FDE68A]">
                              Rs. {stats.totalTeamVolume.toLocaleString()}
                            </strong>
                          </span>
                          <span className="text-purple-100">
                            Total Commission:{' '}
                            <strong className="text-emerald-300">
                              Rs. {leader.referralCommissionEarned.toLocaleString()}
                            </strong>
                          </span>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. DEPOSITS QUEUE */}
      {section === 'deposits' && (
        <div className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display font-bold text-lg text-[#FDE68A]">
              Deposit Requests ({db.deposits.length})
            </h2>
            {/* 3 Sub-tabs */}
            <div className="flex items-center gap-1.5 bg-[#17052C] p-1.5 rounded-2xl border border-[#FDE68A]/30">
              {(['pending', 'approved', 'rejected'] as const).map((tab) => {
                const count = db.deposits.filter((d) => d.status === tab).length;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setDepositTab(tab)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold capitalize transition-all cursor-pointer ${
                      depositTab === tab
                        ? 'royal-btn-gold text-[#1E0B36]'
                        : 'text-purple-200 hover:text-white'
                    }`}
                  >
                    {tab} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {db.deposits.filter((d) => d.status === depositTab).length === 0 ? (
            <p className="text-xs text-purple-200/80 py-8 text-center">
              No {depositTab} deposit requests found.
            </p>
          ) : (
            <div className="space-y-4">
              {db.deposits
                .filter((d) => d.status === depositTab)
                .map((dep) => {
                  const isThisReviewing = reviewingDepositId === dep.id;
                  const isJustCompleted = justCompletedDepositId === dep.id;
                  const isAnyReviewing = Boolean(reviewingDepositId);

                  return (
                    <div
                      key={dep.id}
                      className={`rounded-2xl border transition-all duration-300 p-4 flex flex-col md:flex-row gap-4 justify-between items-start md:items-center ${
                        isThisReviewing
                          ? 'border-amber-400/80 bg-[#250d44] shadow-lg shadow-amber-500/10'
                          : isJustCompleted
                          ? 'border-emerald-400/90 bg-[#122822] shadow-lg shadow-emerald-500/20'
                          : 'border-[#FDE68A]/35 bg-[#1B0738]/75'
                      }`}
                    >
                      <div className="flex gap-4 items-center min-w-0">
                        <ResilientImage
                          src={sanitizeUrl(dep.screenshotUrl)}
                          alt="Deposit proof"
                          fallbackLabel="Receipt"
                          onClick={() => setPreviewLightboxUrl(dep.screenshotUrl || null)}
                          className="w-20 h-20 rounded-xl object-cover border border-[#FDE68A]/40 bg-black/20 shrink-0 cursor-pointer hover:scale-105 transition-transform"
                        />
                        <div className="space-y-1 text-xs min-w-0">
                          <p className="font-bold text-sm text-white truncate">
                            {dep.userName} · <span className="font-mono text-[#FDE68A]">{dep.userPhone}</span>
                          </p>
                          <p className="text-purple-100 font-semibold">
                            {dep.planName} · Rs. {dep.amount.toLocaleString()} via {dep.methodName}
                          </p>
                          {dep.transactionNote && (
                            <p className="text-purple-200 font-mono text-[11px] break-all">Note/TID: {dep.transactionNote}</p>
                          )}
                          <div className="text-purple-300/80 flex items-center gap-1.5 flex-wrap">
                            <span>{new Date(dep.createdAt).toLocaleString()}</span>
                            <span>·</span>
                            <span>Status:</span>
                            <span
                              className={`font-bold uppercase ${
                                (isJustCompleted && justCompletedDepositAction === 'approved') || dep.status === 'approved'
                                  ? 'text-emerald-300'
                                  : (isJustCompleted && justCompletedDepositAction === 'rejected') || dep.status === 'rejected'
                                  ? 'text-red-400'
                                  : 'text-[#FDE68A]'
                              }`}
                            >
                              {isJustCompleted ? justCompletedDepositAction : dep.status}
                            </span>
                            {isThisReviewing && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/40 animate-pulse">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-ping" />
                                Processing action...
                              </span>
                            )}
                            {isJustCompleted && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-400/20 text-emerald-300 border border-emerald-400/40">
                                ✓ Completed! Moving card...
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {dep.status === 'pending' && (
                        <div className="flex items-center gap-2 self-end md:self-center shrink-0">
                          <button
                            type="button"
                            disabled={isAnyReviewing}
                            onClick={() => handleReviewDeposit(dep.id, true)}
                            className={`px-4 h-10 rounded-xl text-white text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                              isThisReviewing && reviewingDepositAction === 'approve'
                                ? 'bg-emerald-700 opacity-90 cursor-wait'
                                : isAnyReviewing
                                ? 'bg-emerald-600/40 text-emerald-200/50 cursor-not-allowed'
                                : 'bg-emerald-600 hover:bg-emerald-500 cursor-pointer active:scale-95 shadow-md'
                            }`}
                          >
                            {isThisReviewing && reviewingDepositAction === 'approve' ? (
                              <>
                                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                <span>Approving &amp; Activating...</span>
                              </>
                            ) : (
                              'Approve & Activate'
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={isAnyReviewing}
                            onClick={() => handleReviewDeposit(dep.id, false)}
                            className={`px-4 h-10 rounded-xl text-white text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                              isThisReviewing && reviewingDepositAction === 'reject'
                                ? 'bg-red-700 opacity-90 cursor-wait'
                                : isAnyReviewing
                                ? 'bg-red-600/40 text-red-200/50 cursor-not-allowed'
                                : 'bg-red-600 hover:bg-red-500 cursor-pointer active:scale-95 shadow-md'
                            }`}
                          >
                            {isThisReviewing && reviewingDepositAction === 'reject' ? (
                              <>
                                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                <span>Rejecting...</span>
                              </>
                            ) : (
                              'Reject'
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* 3. WITHDRAWALS QUEUE */}
      {section === 'withdrawals' && (
        <div className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-lg text-[#FDE68A]">
                Withdrawal Requests ({db.withdrawals.length})
              </h2>
              <p className="text-xs text-purple-200">
                Active Tax Mode:{' '}
                <span className="font-bold text-[#FDE68A] uppercase">
                  {db.settings.withdrawalTaxMode === 'pay_first'
                    ? 'Mode B · User Pays Tax First'
                    : 'Mode A · Deduct from Amount'}
                </span>
              </p>
            </div>
            {/* 3 Sub-tabs */}
            <div className="flex items-center gap-1.5 bg-[#17052C] p-1.5 rounded-2xl border border-[#FDE68A]/30">
              {(['pending', 'approved', 'rejected'] as const).map((tab) => {
                const count = db.withdrawals.filter((w) => w.status === tab).length;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setWithdrawalTab(tab)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold capitalize transition-all cursor-pointer ${
                      withdrawalTab === tab
                        ? 'royal-btn-gold text-[#1E0B36]'
                        : 'text-purple-200 hover:text-white'
                    }`}
                  >
                    {tab} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {db.withdrawals.filter((w) => w.status === withdrawalTab).length === 0 ? (
            <p className="text-xs text-purple-200/80 py-8 text-center">
              No {withdrawalTab} withdrawal requests found.
            </p>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3.5">
              {db.withdrawals
                .filter((w) => w.status === withdrawalTab)
                .map((wd) => {
                  const isModeB = wd.taxMode === 'pay_first';
                  const isThisWdReviewing = reviewingWithdrawalId === wd.id;
                  const isJustCompleted = justCompletedWdId === wd.id;
                  const isAnyWdReviewing = Boolean(reviewingWithdrawalId);

                  return (
                    <div
                      key={wd.id}
                      className={`rounded-2xl border transition-all duration-300 p-4 flex flex-col justify-between gap-4 shadow-lg ${
                        isThisWdReviewing
                          ? 'border-amber-400/80 bg-[#250d44] shadow-amber-500/10'
                          : isJustCompleted
                          ? 'border-emerald-400/90 bg-[#122822] shadow-emerald-500/20'
                          : 'border-[#FDE68A]/40 bg-gradient-to-br from-[#230949]/95 to-[#16042E]/95'
                      }`}
                    >
                      {/* Clean Card Header: Method Name & Status */}
                      <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#FDE68A]/20">
                        <div className="flex items-center gap-3 min-w-0">
                          <PaymentMethodBrandIcon
                            methodName={wd.methodName}
                            logoUrl={
                              db.paymentMethods.find(
                                (m) => m.name.toLowerCase().trim() === wd.methodName.toLowerCase().trim()
                              )?.logoUrl
                            }
                            className="w-11 h-11 shrink-0"
                          />
                          <div className="min-w-0">
                            <span className="text-[10px] uppercase tracking-wider text-purple-200/75 font-bold block">
                              Payment Method
                            </span>
                            <h3 className="font-display font-bold text-base text-[#FDE68A] truncate">
                              {wd.methodName}
                            </h3>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {isThisWdReviewing && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/40 animate-pulse">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-ping" />
                              Processing...
                            </span>
                          )}
                          {isJustCompleted && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-400/20 text-emerald-300 border border-emerald-400/40">
                              ✓ Completed!
                            </span>
                          )}
                          <span
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase shrink-0 ${
                              (isJustCompleted && justCompletedWdAction === 'approved') || wd.status === 'approved'
                                ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                                : (isJustCompleted && justCompletedWdAction === 'rejected') || wd.status === 'rejected'
                                ? 'bg-rose-500/20 border border-rose-400/50 text-rose-300'
                                : 'bg-amber-500/20 border border-amber-400/50 text-[#FDE68A]'
                            }`}
                          >
                            {isJustCompleted ? justCompletedWdAction : wd.status}
                          </span>
                        </div>
                      </div>

                      {/* Focused Copyable Payout Details: Name, Number & Amount to Send */}
                      <div className="space-y-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2 rounded-xl bg-[#130329] border border-[#FDE68A]/20 px-3 py-2">
                          <div className="min-w-0">
                            <span className="text-[10px] text-purple-300/80 block">Account Holder Name</span>
                            <span className="font-bold text-sm text-white truncate block">
                              {wd.holderName}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(wd.holderName);
                              flashNotice(`Copied Name: ${wd.holderName}`);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-purple-500/25 hover:bg-purple-500/40 border border-purple-400/40 text-purple-100 text-[11px] font-bold cursor-pointer shrink-0"
                          >
                            Copy
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-2 rounded-xl bg-[#130329] border border-[#FDE68A]/20 px-3 py-2">
                          <div className="min-w-0">
                            <span className="text-[10px] text-purple-300/80 block">Account Number</span>
                            <span className="font-mono font-bold text-sm text-[#FDE68A] truncate block">
                              {wd.accountNumber}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(wd.accountNumber);
                              flashNotice(`Copied Number: ${wd.accountNumber}`);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-400/20 hover:bg-amber-400/35 border border-amber-400/45 text-[#FDE68A] text-[11px] font-bold cursor-pointer shrink-0"
                          >
                            Copy
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-950/55 border border-emerald-400/40 px-3 py-2.5">
                          <div className="min-w-0">
                            <span className="text-[10px] text-emerald-200/85 font-semibold block">
                              Send Amount (After Tax)
                            </span>
                            <span className="font-mono font-extrabold text-base text-emerald-300 tabular-nums">
                              Rs. {wd.netAmount.toLocaleString()}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(String(wd.netAmount));
                              flashNotice(`Copied Send Amount: ${wd.netAmount}`);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/40 border border-emerald-400/50 text-emerald-200 text-[11px] font-bold cursor-pointer shrink-0"
                          >
                            Copy
                          </button>
                        </div>
                      </div>

                      {/* Tax Receipt Preview if Mode B */}
                      {isModeB && wd.taxPaymentScreenshotUrl && (
                        <div className="flex items-center gap-2.5 bg-[#120224] p-2 rounded-xl border border-amber-400/40">
                          <ResilientImage
                            src={sanitizeUrl(wd.taxPaymentScreenshotUrl)}
                            alt="Tax proof"
                            fallbackLabel="Tax Proof"
                            onClick={() => setPreviewLightboxUrl(wd.taxPaymentScreenshotUrl || null)}
                            className="w-12 h-12 rounded-lg object-cover border border-amber-400/50 cursor-pointer shrink-0"
                          />
                          <div className="text-left min-w-0">
                            <span className="text-[10px] text-amber-200 font-bold block">
                              Advance Tax Proof (Rs. {wd.taxAmount.toLocaleString()})
                            </span>
                            <span className="text-[10px] text-purple-300/80">Tap to preview receipt</span>
                          </div>
                        </div>
                      )}

                      {wd.status === 'pending' && (
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <button
                            type="button"
                            disabled={isAnyWdReviewing}
                            onClick={() => handleReviewWithdrawal(wd.id, true)}
                            className={`h-10 rounded-xl text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                              isThisWdReviewing && reviewingWithdrawalAction === 'approve'
                                ? 'bg-emerald-700 opacity-90 cursor-wait'
                                : isAnyWdReviewing
                                ? 'bg-emerald-600/40 text-emerald-200/50 cursor-not-allowed'
                                : 'bg-emerald-600 hover:bg-emerald-500 cursor-pointer active:scale-95 shadow-md'
                            }`}
                          >
                            {isThisWdReviewing && reviewingWithdrawalAction === 'approve' ? (
                              <>
                                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                <span>Approving...</span>
                              </>
                            ) : (
                              'Approve'
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={isAnyWdReviewing}
                            onClick={() => handleReviewWithdrawal(wd.id, false)}
                            className={`h-10 rounded-xl text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                              isThisWdReviewing && reviewingWithdrawalAction === 'reject'
                                ? 'bg-red-700 opacity-90 cursor-wait'
                                : isAnyWdReviewing
                                ? 'bg-red-600/40 text-red-200/50 cursor-not-allowed'
                                : 'bg-red-600 hover:bg-red-500 cursor-pointer active:scale-95 shadow-md'
                            }`}
                          >
                            {isThisWdReviewing && reviewingWithdrawalAction === 'reject' ? (
                              <>
                                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                <span>Rejecting...</span>
                              </>
                            ) : (
                              'Reject'
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* 4. WHATSAPP REWARD SCREENSHOTS */}
      {section === 'whatsapp_tasks' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display font-bold text-lg text-[#FDE68A]">
              Free Reward WhatsApp Screenshots ({db.whatsappTasks.length})
            </h2>
            <div className="flex items-center gap-1.5 bg-[#17052C] p-1.5 rounded-2xl border border-[#FDE68A]/30">
              {(['pending', 'approved', 'rejected'] as const).map((tab) => {
                const count = db.whatsappTasks.filter((t) => t.status === tab).length;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setWhatsappTaskTab(tab)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold capitalize transition-all cursor-pointer ${
                      whatsappTaskTab === tab
                        ? 'royal-btn-gold text-[#1E0B36]'
                        : 'text-purple-200 hover:text-white'
                    }`}
                  >
                    {tab} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {db.whatsappTasks.filter((t) => t.status === whatsappTaskTab).length === 0 ? (
            <div className="royal-glass-card rounded-3xl p-6 text-center">
              <p className="text-xs text-purple-200/80 py-4">
                No {whatsappTaskTab} WhatsApp screenshots found.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {db.whatsappTasks
                .filter((t) => t.status === whatsappTaskTab)
                .map((task) => {
                  const isThisTaskReviewing = reviewingTaskId === task.id;
                  const isJustCompleted = justCompletedTaskId === task.id;
                  const isAnyTaskReviewing = Boolean(reviewingTaskId);

                  return (
                    <div
                      key={task.id}
                      className={`rounded-2xl border transition-all duration-300 p-4 flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center ${
                        isThisTaskReviewing
                          ? 'border-amber-400/80 bg-[#250d44] shadow-amber-500/10'
                          : isJustCompleted
                          ? 'border-emerald-400/90 bg-[#122822] shadow-emerald-500/20'
                          : 'border-[#FDE68A]/35 bg-[#1B0738]/75'
                      }`}
                    >
                      <div className="flex items-center gap-4">
                        <ResilientImage
                          src={sanitizeUrl(task.screenshotUrl)}
                          alt="WhatsApp task screenshot"
                          fallbackLabel="Receipt"
                          onClick={() => setPreviewLightboxUrl(task.screenshotUrl || null)}
                          className="w-20 h-20 rounded-xl object-cover border border-[#FDE68A]/40 cursor-pointer shrink-0"
                        />
                        <div className="text-xs space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-sm text-white">
                              {task.userName} ({task.userPhone})
                            </p>
                            {isThisTaskReviewing && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/40 animate-pulse">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-ping" />
                                Processing...
                              </span>
                            )}
                            {isJustCompleted && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-400/20 text-emerald-300 border border-emerald-400/40">
                                ✓ Completed!
                              </span>
                            )}
                          </div>
                          <p className="font-mono text-[#FDE68A] font-bold">
                            Reward: Rs. {task.rewardAmount}
                          </p>
                          <p
                            className={`uppercase font-bold ${
                              (isJustCompleted && justCompletedTaskAction === 'approved') ||
                              task.status === 'approved'
                                ? 'text-emerald-300'
                                : (isJustCompleted && justCompletedTaskAction === 'rejected') ||
                                  task.status === 'rejected'
                                ? 'text-rose-300'
                                : 'text-amber-300'
                            }`}
                          >
                            {isJustCompleted ? justCompletedTaskAction : task.status}
                          </p>
                        </div>
                      </div>

                      {task.status === 'pending' && (
                        <div className="flex gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isAnyTaskReviewing}
                            onClick={() => void handleReviewWhatsappTask(task.id, true)}
                            className={`px-4 h-10 rounded-xl text-white text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
                              isThisTaskReviewing && reviewingTaskAction === 'approve'
                                ? 'bg-emerald-700 opacity-90 cursor-wait'
                                : isAnyTaskReviewing
                                ? 'bg-emerald-600/40 text-emerald-200/50 cursor-not-allowed'
                                : 'bg-emerald-600 hover:bg-emerald-500 cursor-pointer active:scale-95 shadow-md'
                            }`}
                          >
                            {isThisTaskReviewing && reviewingTaskAction === 'approve' ? (
                              <>
                                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                <span>Approving...</span>
                              </>
                            ) : (
                              `Approve (+Rs. ${task.rewardAmount})`
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={isAnyTaskReviewing}
                            onClick={() => void handleReviewWhatsappTask(task.id, false)}
                            className={`px-4 h-10 rounded-xl text-white text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
                              isThisTaskReviewing && reviewingTaskAction === 'reject'
                                ? 'bg-red-700 opacity-90 cursor-wait'
                                : isAnyTaskReviewing
                                ? 'bg-red-600/40 text-red-200/50 cursor-not-allowed'
                                : 'bg-red-600 hover:bg-red-500 cursor-pointer active:scale-95 shadow-md'
                            }`}
                          >
                            {isThisTaskReviewing && reviewingTaskAction === 'reject' ? (
                              <>
                                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                <span>Rejecting...</span>
                              </>
                            ) : (
                              'Reject'
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* 5. WITHDRAWAL PROOFS SHOWCASE QUEUE */}
      {section === 'withdrawal_proofs' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display font-bold text-lg text-[#FDE68A]">
              Withdrawal Proofs Showcase Queue ({db.proofs.length})
            </h2>
            <div className="flex items-center gap-1.5 bg-[#17052C] p-1.5 rounded-2xl border border-[#FDE68A]/30">
              {(['pending', 'approved', 'rejected'] as const).map((tab) => {
                const count = db.proofs.filter((p) => p.status === tab).length;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setProofTab(tab)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold capitalize transition-all cursor-pointer ${
                      proofTab === tab
                        ? 'royal-btn-gold text-[#1E0B36]'
                        : 'text-purple-200 hover:text-white'
                    }`}
                  >
                    {tab} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {db.proofs.filter((p) => p.status === proofTab).length === 0 ? (
            <div className="royal-glass-card rounded-3xl p-6 text-center">
              <p className="text-xs text-purple-200/80 py-4">
                No {proofTab} withdrawal proofs found.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {db.proofs
                .filter((p) => p.status === proofTab)
                .map((prf) => {
                  const isThisProofReviewing = reviewingProofId === prf.id;
                  const isJustCompleted = justCompletedProofId === prf.id;
                  const isAnyProofReviewing = Boolean(reviewingProofId);

                  return (
                    <div
                      key={prf.id}
                      className={`rounded-2xl border transition-all duration-300 p-4 flex flex-col md:flex-row gap-4 justify-between items-start md:items-center ${
                        isThisProofReviewing
                          ? 'border-amber-400/80 bg-[#250d44] shadow-amber-500/10'
                          : isJustCompleted
                          ? 'border-emerald-400/90 bg-[#122822] shadow-emerald-500/20'
                          : 'border-[#FDE68A]/35 bg-[#1B0738]/75'
                      }`}
                    >
                      <div className="flex items-center gap-4">
                        <ResilientImage
                          src={sanitizeUrl(prf.screenshotUrl)}
                          alt="Withdrawal proof"
                          fallbackLabel="Proof"
                          onClick={() => setPreviewLightboxUrl(prf.screenshotUrl || null)}
                          className="w-20 h-20 rounded-xl object-cover border border-[#FDE68A]/40 cursor-pointer shrink-0"
                        />
                        <div className="text-xs space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-sm text-white">{prf.userName}</p>
                            {isThisProofReviewing && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/40 animate-pulse">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-ping" />
                                Processing...
                              </span>
                            )}
                            {isJustCompleted && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-400/20 text-emerald-300 border border-emerald-400/40">
                                ✓ Completed!
                              </span>
                            )}
                          </div>
                          <p className="text-purple-100">{prf.comment}</p>
                          <p className="text-purple-200">
                            Status:{' '}
                            <span
                              className={`font-bold uppercase ${
                                (isJustCompleted && justCompletedProofAction === 'approved') ||
                                prf.status === 'approved'
                                  ? 'text-emerald-300'
                                  : (isJustCompleted && justCompletedProofAction === 'rejected') ||
                                    prf.status === 'rejected'
                                  ? 'text-rose-300'
                                  : 'text-[#FDE68A]'
                              }`}
                            >
                              {isJustCompleted ? justCompletedProofAction : prf.status}
                            </span>
                            {prf.status === 'approved' ? ` · Rewarded Rs. ${prf.rewardAmount}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {prf.status === 'pending' && (
                          <>
                            <label className="text-xs text-purple-100 flex items-center gap-1.5">
                              <span>Reward (1-10):</span>
                              <input
                                type="number"
                                min={1}
                                max={10}
                                placeholder="Auto"
                                disabled={isAnyProofReviewing}
                                value={proofRewards[prf.id] ?? ''}
                                onChange={(e) =>
                                  setProofRewards({
                                    ...proofRewards,
                                    [prf.id]: Number(e.target.value),
                                  })
                                }
                                className="w-16 h-9 px-2 rounded-lg royal-gaming-input font-mono text-xs disabled:opacity-50"
                              />
                            </label>
                            <button
                              type="button"
                              disabled={isAnyProofReviewing}
                              onClick={() => void handleReviewProof(prf.id, true)}
                              className={`px-4 h-9 rounded-xl text-white text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
                                isThisProofReviewing && reviewingProofAction === 'approve'
                                  ? 'bg-emerald-700 opacity-90 cursor-wait'
                                  : isAnyProofReviewing
                                  ? 'bg-emerald-600/40 text-emerald-200/50 cursor-not-allowed'
                                  : 'bg-emerald-600 hover:bg-emerald-500 cursor-pointer active:scale-95 shadow-md'
                              }`}
                            >
                              {isThisProofReviewing && reviewingProofAction === 'approve' ? (
                                <>
                                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                  <span>Approving...</span>
                                </>
                              ) : (
                                'Approve & Reward (1–10 PKR)'
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isAnyProofReviewing}
                              onClick={() => void handleReviewProof(prf.id, false)}
                              className={`px-4 h-9 rounded-xl text-white text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
                                isThisProofReviewing && reviewingProofAction === 'reject'
                                  ? 'bg-amber-700 opacity-90 cursor-wait'
                                  : isAnyProofReviewing
                                  ? 'bg-amber-600/40 text-amber-200/50 cursor-not-allowed'
                                  : 'bg-amber-600 hover:bg-amber-500 cursor-pointer active:scale-95 shadow-md'
                              }`}
                            >
                              {isThisProofReviewing && reviewingProofAction === 'reject' ? (
                                <>
                                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                  <span>Rejecting...</span>
                                </>
                              ) : (
                                'Reject'
                              )}
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeleteProof(prf.id)}
                          disabled={deletingProofId === prf.id || isAnyProofReviewing}
                          className="px-4 h-9 rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-300/50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-55"
                        >
                          <RoyalSvg kind="trash" className="w-3.5 h-3.5" />
                          <span>{deletingProofId === prf.id ? 'Deleting...' : 'Delete'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* 5. PLANS & DISCOUNT TOGGLE */}
      {section === 'plans' && (
        <div className="space-y-6">
          {/* Plans Festival Discount Control */}
          <div className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display font-bold text-lg text-[#FDE68A]">
                  Plans Festival Discount Control
                </h2>
                <p className="text-xs text-purple-200 mt-0.5">
                  Turn ON discount to apply promotional pricing across all plans and trigger gift/rain animation on website.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-[#FDE68A]">
                  {db.settings.discountEnabled ? 'Live for All Users 🎉' : 'Standard Theme'}
                </span>
                <button
                  type="button"
                  disabled={savingDiscount}
                  onClick={() => void handleToggleDiscount()}
                  className={`px-5 py-2.5 rounded-xl font-bold text-xs cursor-pointer transition-all disabled:opacity-60 whitespace-nowrap ${
                    db.settings.discountEnabled
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-[0_0_15px_rgba(16,185,129,0.5)]'
                      : 'bg-white/10 hover:bg-white/20 text-purple-200 border border-[#FDE68A]/30'
                  }`}
                >
                  {savingDiscount
                    ? 'Updating...'
                    : db.settings.discountEnabled
                    ? 'TURN OFF DISCOUNT'
                    : 'TURN ON DISCOUNT'}
                </button>
              </div>
            </div>

            {db.settings.discountEnabled && (
              <div className="pt-3 border-t border-[#FDE68A]/20 flex flex-wrap items-center gap-3">
                <label className="text-xs font-semibold text-[#FDE68A]">
                  Discount Percentage (%):
                </label>
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={settingsForm.discountPercent || 10}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setSettingsForm((prev) => ({ ...prev, discountPercent: val }));
                  }}
                  className="w-24 h-10 px-3 rounded-xl royal-gaming-input font-mono text-sm text-[#FDE68A] font-bold"
                />
                <button
                  type="button"
                  disabled={savingDiscount}
                  onClick={() => void handleSaveDiscountPercent(settingsForm.discountPercent || 10)}
                  className="h-10 px-4 rounded-xl royal-btn-gold text-xs font-extrabold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  Apply % to All Users
                </button>
                <span className="text-xs text-purple-300">
                  Active across site: {db.settings.discountPercent || 10}% OFF all plans.
                </span>
              </div>
            )}
          </div>

          {/* Plan List Poster Image Manager */}
          <div className="royal-glass-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-base sm:text-lg text-[#FDE68A]">
                  Plan List Poster Image (View Plan List Popup)
                </h2>
                <p className="text-xs text-purple-200 mt-0.5">
                  Upload or paste URL for the poster displayed when users tap &quot;View Plan List&quot;.
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const res = await updateAdminSettingsApi({ planListPosterUrl: DEFAULT_PLAN_POSTER_URL });
                  if (!res.ok) {
                    showToast({ type: 'error', title: 'Save Failed', message: res.error || 'Could not reset poster URL.' });
                    return;
                  }
                  setPosterUrlInput(DEFAULT_PLAN_POSTER_URL);
                  onUpdateDb(
                    {
                      ...db,
                      settings: { ...db.settings, planListPosterUrl: DEFAULT_PLAN_POSTER_URL },
                    },
                    { skipRemote: true }
                  );
                  flashNotice('Reset Plan List Poster to official default image.');
                }}
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-[#FDE68A] cursor-pointer self-start sm:self-auto"
              >
                Reset to Official Poster
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-start gap-4">
              <div className="w-24 h-32 rounded-xl overflow-hidden border border-[#FDE68A]/40 bg-[#140328] shrink-0">
                <ResilientImage
                  src={db.settings.planListPosterUrl || DEFAULT_PLAN_POSTER_URL}
                  alt="Current Plan Poster"
                  fallbackLabel="Poster"
                  onClick={() =>
                    setPreviewLightboxUrl(
                      db.settings.planListPosterUrl || DEFAULT_PLAN_POSTER_URL
                    )
                  }
                  className="w-full h-full object-cover cursor-pointer"
                />
              </div>

              <div className="flex-1 w-full space-y-3">
                <div className="flex flex-wrap gap-2">
                  <label className="px-4 h-10 rounded-xl royal-btn-gold text-xs font-extrabold flex items-center gap-2 cursor-pointer">
                    <RoyalSvg kind="upload" className="w-4 h-4" />
                    <span>{uploadingPoster ? 'Uploading Poster...' : 'Upload New Poster Image'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingPoster}
                      onChange={handleUploadPosterImage}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={posterUrlInput}
                    onChange={(e) => setPosterUrlInput(e.target.value)}
                    placeholder="Or paste direct poster image URL..."
                    className="flex-1 h-10 px-3 rounded-xl royal-gaming-input text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const clean = posterUrlInput.trim() || DEFAULT_PLAN_POSTER_URL;
                      const res = await updateAdminSettingsApi({ planListPosterUrl: clean });
                      if (!res.ok) {
                        showToast({ type: 'error', title: 'Save Failed', message: res.error || 'Could not save poster URL.' });
                        return;
                      }
                      onUpdateDb(
                        {
                          ...db,
                          settings: { ...db.settings, planListPosterUrl: clean },
                        },
                        { skipRemote: true }
                      );
                      flashNotice('Saved custom Plan List Poster URL.');
                    }}
                    className="px-4 h-10 rounded-xl royal-btn-glow text-xs font-bold cursor-pointer shrink-0"
                  >
                    Save URL
                  </button>
                </div>
              </div>
            </div>
          </div>

          <section className="royal-velvet-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="font-display font-bold text-lg text-[#FDE68A]">
                Manually Activate Any User&apos;s Plan (Non-Expiring)
              </h2>
              <p className="text-xs text-purple-100/90 mt-0.5">
                Activate a plan directly for any member or Team Leader and keep it active without expiry.
              </p>
            </div>

            {nonAdminUsers.length === 0 || db.plans.length === 0 ? (
              <p className="text-xs text-purple-100">
                Create at least one plan below and wait for a registered user to activate manually.
              </p>
            ) : (
              <form onSubmit={handleDirectActivatePlan} className="grid sm:grid-cols-4 gap-3 items-end">
                <div>
                  <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                    Select User
                  </label>
                  <select
                    value={directUserId}
                    onChange={(e) => setDirectUserId(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl royal-gaming-input text-sm"
                  >
                    {nonAdminUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.isTeamLeader ? 'Leader' : 'Member'})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                    Select Plan
                  </label>
                  <select
                    value={directPlanId}
                    onChange={(e) => setDirectPlanId(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl royal-gaming-input text-sm"
                  >
                    {db.plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (Rs. {p.price.toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center gap-2 h-11 px-3 rounded-xl royal-gaming-input text-xs font-semibold text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={directNeverExpire}
                    onChange={(e) => setDirectNeverExpire(e.target.checked)}
                  />
                  <span>Never Expire (No Expiry)</span>
                </label>
                <button
                  type="submit"
                  className="h-11 px-4 rounded-xl royal-btn-gold text-xs font-bold cursor-pointer"
                >
                  Activate Plan Now
                </button>
              </form>
            )}
          </section>

          <section className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-[#FDE68A]">
                {editingPlanId ? 'Edit Investment Plan' : 'Create Investment Plan'}
              </h2>
              {editingPlanId && (
                <button
                  type="button"
                  onClick={resetPlanForm}
                  className="text-xs font-semibold text-[#FDE68A] underline cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <form onSubmit={handleSavePlan} className="grid sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                placeholder="Plan Name (e.g. Royal Gold Tier)"
                className="h-11 px-3.5 rounded-xl royal-gaming-input text-sm"
              />
              <input
                type="number"
                required
                value={planPrice}
                onChange={(e) => setPlanPrice(e.target.value)}
                placeholder="Investment Price (PKR)"
                className="h-11 px-3.5 rounded-xl royal-gaming-input text-sm font-mono"
              />
              <input
                type="number"
                required
                value={planDaily}
                onChange={(e) => setPlanDaily(e.target.value)}
                placeholder="Daily Profit (PKR)"
                className="h-11 px-3.5 rounded-xl royal-gaming-input text-sm font-mono"
              />
              <input
                type="number"
                disabled={planNeverExpire}
                value={planDays}
                onChange={(e) => setPlanDays(e.target.value)}
                placeholder="Duration Days"
                className="h-11 px-3.5 rounded-xl royal-gaming-input text-sm font-mono disabled:opacity-50"
              />
              <select
                value={planFirstIncome}
                onChange={(e) => setPlanFirstIncome(e.target.value as FirstIncomeMode)}
                className="h-11 px-3 rounded-xl royal-gaming-input text-sm"
              >
                <option value="instant">First Income: Instant on Activation</option>
                <option value="after_24h">First Income: After 24 Hours</option>
              </select>
              <label className="flex items-center gap-2 h-11 px-3 rounded-xl royal-gaming-input text-xs font-semibold text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={planNeverExpire}
                  onChange={(e) => setPlanNeverExpire(e.target.checked)}
                />
                <span>Never Expire (Lifetime)</span>
              </label>
              <input
                type="text"
                value={planDesc}
                onChange={(e) => setPlanDesc(e.target.value)}
                placeholder="Plan description..."
                className="sm:col-span-2 h-11 px-3.5 rounded-xl royal-gaming-input text-sm"
              />
              <button
                type="submit"
                className="h-11 rounded-xl royal-btn-gold text-xs font-bold cursor-pointer"
              >
                {editingPlanId ? 'Save Changes' : 'Add Plan'}
              </button>
            </form>

            {db.plans.length === 0 ? (
              <p className="text-xs text-purple-200/80 py-4 text-center">
                No plans created yet. Add your first plan above.
              </p>
            ) : (
              <div className="divide-y divide-[#FDE68A]/15 pt-3">
                {db.plans.map((p) => (
                  <div
                    key={p.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-sm text-white">{p.name}</p>
                      <p className="text-purple-200/85 tabular-nums">
                        Price Rs. {p.price.toLocaleString()} · Daily Rs.{' '}
                        {p.dailyProfit.toLocaleString()} ·{' '}
                        {p.neverExpire ? 'Never Expire' : `${p.durationDays} Days`} · First Income:{' '}
                        {p.firstIncomeMode === 'instant' ? 'Instant' : '24 Hours'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => startEditPlan(p)}
                        className="px-3 py-1.5 rounded-lg bg-white/10 text-[#FDE68A] font-semibold cursor-pointer hover:bg-white/20"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const nextActive = !p.isActive;
                          const res = await updatePlanApi(p.id, { isActive: nextActive });
                          if (!res.ok) {
                            showToast({ type: 'error', title: 'Error', message: res.error || 'Failed to update plan status.' });
                            return;
                          }
                          onUpdateDb(
                            {
                              ...db,
                              plans: db.plans.map((item) =>
                                item.id === p.id ? { ...item, isActive: nextActive } : item
                              ),
                            },
                            { skipRemote: true }
                          );
                        }}
                        className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                          p.isActive
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/50'
                            : 'bg-white/10 text-purple-200'
                        }`}
                      >
                        {p.isActive ? 'Active' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await deletePlanApi(p.id);
                          if (!res.ok) {
                            showToast({ type: 'error', title: 'Error', message: res.error || 'Failed to delete plan.' });
                            return;
                          }
                          onUpdateDb(
                            {
                              ...db,
                              plans: db.plans.filter((item) => item.id !== p.id),
                            },
                            { skipRemote: true }
                          );
                          flashNotice(`Deleted plan "${p.name}".`);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-red-500/20 border border-red-400/40 text-red-200 font-semibold cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ACTIVE PLANS SECTION */}
      {section === 'active_plans' && (
        <div className="space-y-6">
          <div className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display font-bold text-lg text-[#FDE68A]">
                  Direct Plan Activation (User vs Leader)
                </h2>
                <p className="text-xs text-purple-200 mt-0.5">
                  Search user by phone number, select a plan, and choose User (no commission) or Leader (24h target cron).
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {/* Dedicated Reconcile Missing Commissions Button */}
                <button
                  type="button"
                  disabled={reconcilingCommissions}
                  onClick={handleReconcileCommissions}
                  className="royal-sheen-btn px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-[#1E0B36] font-bold text-xs shadow-md cursor-pointer shrink-0 disabled:opacity-50 flex items-center gap-1.5 self-start sm:self-auto"
                  title="Check and credit any missing referral commissions & recover approved WhatsApp rewards"
                >
                  <RoyalSvg kind="check" className="w-4 h-4" />
                  {reconcilingCommissions ? 'Fixing Commissions...' : 'Fix Missing Referral Commissions'}
                </button>

                {/* Dedicated Fix 10 Users Double Profit Button */}
                <button
                  type="button"
                  disabled={restoringUsers}
                  onClick={handleRestoreDoublePlanUsers}
                  className="royal-sheen-btn px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-[#1E0B36] font-bold text-xs shadow-md cursor-pointer shrink-0 disabled:opacity-50 flex items-center gap-1.5 self-start sm:self-auto"
                  title="10 users ka double profit remove karein aur legitimate single profit balance set karein"
                >
                  <RoyalSvg kind="check" className="w-4 h-4" />
                  {restoringUsers ? 'Fixing Profits...' : 'Fix 10 Users Double Profit'}
                </button>
              </div>
            </div>

            <form onSubmit={handleActivateAdminPlan} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#FDE68A] mb-1.5">
                    User Phone Number
                  </label>
                  <input
                    type="text"
                    required
                    value={apPhoneInput}
                    onChange={(e) => setApPhoneInput(e.target.value)}
                    placeholder="e.g. 03001234567"
                    className="w-full h-11 px-3.5 rounded-xl royal-gaming-input font-mono text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#FDE68A] mb-1.5">
                    Select Investment Plan
                  </label>
                  <select
                    value={apSelectedPlanId}
                    onChange={(e) => setApSelectedPlanId(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl royal-gaming-input text-sm"
                  >
                    {db.plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (Rs. {p.price.toLocaleString()} · Daily Rs. {p.dailyProfit.toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* User Details Preview Card */}
              {apPhoneInput.trim() !== '' && (
                <div className="rounded-2xl bg-[#160430]/90 border border-[#FDE68A]/30 p-4">
                  {lookupUserForActivePlan ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div>
                        <span className="block text-[11px] text-purple-300">Target User Found</span>
                        <span className="font-bold text-sm text-white">{lookupUserForActivePlan.name}</span>
                        <span className="font-mono text-[#FDE68A] ml-2">({lookupUserForActivePlan.phone})</span>
                      </div>
                      <div className="flex gap-4 font-mono">
                        <span className="text-purple-200">
                          Balance: <strong className="text-emerald-300">Rs. {lookupUserForActivePlan.balance.toLocaleString()}</strong>
                        </span>
                        <span className="text-purple-200">
                          Invested: <strong className="text-white">Rs. {lookupUserForActivePlan.totalInvested.toLocaleString()}</strong>
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-amber-300 font-semibold">
                      No registered user found matching phone &quot;{apPhoneInput}&quot;. Please verify number.
                    </p>
                  )}
                </div>
              )}

              {/* Choose User or Leader */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#FDE68A]">
                  Plan Activation Mode
                </label>
                <div className="grid sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setApPlanType('user')}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                      apPlanType === 'user'
                        ? 'royal-btn-gold text-[#1E0B36] border-[#FDE68A] shadow-md font-bold'
                        : 'bg-[#180534] border-[#FDE68A]/30 text-purple-200 hover:text-white'
                    }`}
                  >
                    <span className="block text-sm font-bold">User Plan</span>
                    <span className="text-xs opacity-90 block mt-0.5">
                      Activates plan immediately. Distributes Level 1, 2 &amp; 3 upline referral commissions.
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setApPlanType('leader')}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                      apPlanType === 'leader'
                        ? 'royal-btn-gold text-[#1E0B36] border-[#FDE68A] shadow-md font-bold'
                        : 'bg-[#180534] border-[#FDE68A]/30 text-purple-200 hover:text-white'
                    }`}
                  >
                    <span className="block text-sm font-bold">Team Leader Plan</span>
                    <span className="text-xs opacity-90 block mt-0.5">
                      Sets a 24-hour Level 1 deposit target. Automatically expires if target is not met.
                    </span>
                  </button>
                </div>

                {apPlanType === 'user' && (
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#FDE68A] cursor-pointer pt-1 px-1">
                    <input
                      type="checkbox"
                      checked={apDistributeCommission}
                      onChange={(e) => setApDistributeCommission(e.target.checked)}
                      className="rounded border-[#FDE68A]/40 text-amber-500"
                    />
                    <span>Distribute Upline Referral Commissions (L1: {db.settings.level1Percent}%, L2: {db.settings.level2Percent}%, L3: {db.settings.level3Percent}%)</span>
                  </label>
                )}
              </div>

              {/* Extra Form if Leader selected */}
              {apPlanType === 'leader' && (
                <div className="rounded-2xl bg-[#1B0738] border border-amber-400/40 p-4 space-y-3">
                  <h3 className="text-xs font-bold text-[#FDE68A]">Team Leader 24-Hour Target Settings</h3>
                  <div>
                    <label className="block text-xs font-semibold text-purple-200 mb-1">
                      Level 1 Deposit Target (PKR)
                    </label>
                    <input
                      type="number"
                      required
                      min={100}
                      value={apLevel1Target}
                      onChange={(e) => setApLevel1Target(e.target.value)}
                      className="w-full sm:w-64 h-10 px-3 rounded-xl royal-gaming-input font-mono text-sm text-[#FDE68A] font-bold"
                    />
                    <p className="text-[11px] text-purple-300 mt-1">
                      Cron job will continuously check Level 1 downline volume. If target is not reached within 24 hours of activation, plan status automatically updates to &quot;Expired&quot;.
                    </p>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={!lookupUserForActivePlan}
                className="royal-sheen-btn w-full h-12 rounded-xl royal-btn-gold font-bold text-sm disabled:opacity-45 cursor-pointer shadow-lg"
              >
                Activate Plan Now
              </button>
            </form>
          </div>

          {/* List of All Active / Leader / Expired Plans */}
          <div className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display font-bold text-lg text-[#FDE68A]">
              Active &amp; Admin-Activated Plans ({db.userPlans.length})
            </h2>

            {db.userPlans.length === 0 ? (
              <p className="text-xs text-purple-200/80 py-6 text-center">
                No user plans active in the system yet.
              </p>
            ) : (
              <div className="space-y-3">
                {db.userPlans.map((up) => {
                  const u = db.users.find((usr) => usr.id === up.userId);
                  const isLeader = up.isLeaderPlan;
                  const deadlinePassed = up.targetDeadline ? new Date(up.targetDeadline).getTime() <= Date.now() : false;

                  return (
                    <div
                      key={up.id}
                      className="rounded-2xl border border-[#FDE68A]/30 bg-[#17052C]/80 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-white">
                            {u ? u.name : 'Unknown User'}
                          </span>
                          <span className="font-mono text-[#FDE68A]">({u ? u.phone : 'N/A'})</span>
                          {isLeader ? (
                            <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-[10px] font-bold text-[#FDE68A]">
                              Team Leader Plan (Target: Rs. {(up.teamLeaderTarget || 0).toLocaleString()})
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-400/40 text-[10px] font-semibold text-purple-200">
                              User Plan (No Upline Commission)
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              up.status === 'active'
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                                : up.status === 'expired'
                                ? 'bg-red-500/20 text-red-300 border border-red-400/40'
                                : 'bg-purple-500/20 text-purple-300'
                            }`}
                          >
                            {up.status}
                          </span>
                        </div>

                        <p className="text-purple-100 font-semibold">
                          {up.planName} · Rs. {up.investedAmount.toLocaleString()} · Daily Rs. {up.dailyProfit.toLocaleString()}
                        </p>

                        {isLeader && up.targetDeadline && (
                          <p className="font-mono text-purple-200">
                            Deadline: {new Date(up.targetDeadline).toLocaleString()} · Target Achieved:{' '}
                            <strong className={up.targetAchieved ? 'text-emerald-300' : deadlinePassed ? 'text-red-400' : 'text-amber-300'}>
                              {up.targetAchieved ? 'YES ✓' : deadlinePassed ? 'EXPIRED (Target Missed)' : 'Pending (Within 24h)'}
                            </strong>
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await deleteAdminUserPlanApi(up.id);
                            if (!res.ok) {
                              showToast({ type: 'error', title: 'Delete Failed', message: res.error || 'Could not remove user plan from database.' });
                              return;
                            }
                            onUpdateDb(
                              {
                                ...db,
                                userPlans: db.userPlans.filter((item) => item.id !== up.id),
                              },
                              { skipRemote: true }
                            );
                            flashNotice('Removed user plan record from database.');
                          }}
                          className="px-3 py-1.5 rounded-xl bg-red-600/20 border border-red-400/40 text-red-200 font-semibold cursor-pointer hover:bg-red-600/30"
                        >
                          Revoke / Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6. PROMO CODES MANAGER */}
      {section === 'promos' && (
        <div className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="font-display font-bold text-lg text-[#FDE68A]">
              Promo Codes Manager ({promoCodes.length})
            </h2>
            <p className="text-xs text-purple-200/85 mt-0.5">
              Create redeemable gift codes that users can claim inside More -&gt; Promo Code.
            </p>
          </div>

          <form onSubmit={handleCreatePromo} className="grid sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                Promo Code
              </label>
              <input
                type="text"
                required
                value={promoCodeInput}
                onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                placeholder="e.g. ROYAL500"
                className="w-full h-11 px-3.5 rounded-xl royal-gaming-input font-mono text-sm uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                Reward Amount (PKR)
              </label>
              <input
                type="number"
                required
                min={1}
                value={promoRewardInput}
                onChange={(e) => setPromoRewardInput(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl royal-gaming-input font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                Max Redemptions
              </label>
              <input
                type="number"
                required
                min={1}
                value={promoMaxUsesInput}
                onChange={(e) => setPromoMaxUsesInput(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl royal-gaming-input font-mono text-sm"
              />
            </div>
            <button
              type="submit"
              className="h-11 px-4 rounded-xl royal-btn-gold text-xs font-bold cursor-pointer"
            >
              Create Promo Code
            </button>
          </form>

          {promoCodes.length === 0 ? (
            <p className="text-xs text-purple-200/80 py-6 text-center">
              No promo codes created yet. Create a promo code above for your members.
            </p>
          ) : (
            <div className="divide-y divide-[#FDE68A]/15">
              {promoCodes.map((promo) => (
                <div
                  key={promo.id}
                  className="py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-mono font-bold text-base text-[#FDE68A]">
                      {promo.code}
                    </p>
                    <p className="text-purple-200/85 tabular-nums">
                      Reward: Rs. {promo.rewardAmount.toLocaleString()} · Used:{' '}
                      {promo.usedByUserIds.length} / {promo.maxUses}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const nextActive = !promo.isActive;
                        const res = await togglePromoApi(promo.id, nextActive);
                        if (!res.ok) {
                          showToast({ type: 'error', title: 'Error', message: res.error || 'Failed to update promo.' });
                          return;
                        }
                        onUpdateDb(
                          {
                            ...db,
                            promoCodes: promoCodes.map((item) =>
                              item.id === promo.id ? { ...item, isActive: nextActive } : item
                            ),
                          },
                          { skipRemote: true }
                        );
                      }}
                      className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                        promo.isActive
                          ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/50'
                          : 'bg-white/10 text-purple-200'
                      }`}
                    >
                      {promo.isActive ? 'Active' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await deletePromoApi(promo.id);
                        if (!res.ok) {
                          showToast({ type: 'error', title: 'Error', message: res.error || 'Failed to delete promo.' });
                          return;
                        }
                        onUpdateDb(
                          {
                            ...db,
                            promoCodes: promoCodes.filter((item) => item.id !== promo.id),
                          },
                          { skipRemote: true }
                        );
                        flashNotice(`Deleted promo code ${promo.code}.`);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-red-500/20 border border-red-400/40 text-red-200 font-semibold cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 7. PAYMENT METHODS */}
      {section === 'methods' && (
        <div className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-5">
          <h2 className="font-display font-bold text-lg text-[#FDE68A]">
            Deposit Payment Methods
          </h2>

          <form onSubmit={handleAddMethod} className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1">Method Name</label>
              <input
                type="text"
                required
                value={pmName}
                onChange={(e) => setPmName(e.target.value)}
                placeholder="e.g. JazzCash"
                className="w-full h-11 px-3 rounded-xl royal-gaming-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1">Account Number</label>
              <input
                type="text"
                required
                value={pmNumber}
                onChange={(e) => setPmNumber(e.target.value)}
                placeholder="03001234567"
                className="w-full h-11 px-3 rounded-xl royal-gaming-input text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                Holder Name (Optional)
              </label>
              <input
                type="text"
                value={pmHolder}
                onChange={(e) => setPmHolder(e.target.value)}
                placeholder="Leave blank to hide"
                className="w-full h-11 px-3 rounded-xl royal-gaming-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                Gateway Logo
              </label>
              <label className="h-11 px-3 rounded-xl royal-gaming-input flex items-center justify-center gap-2 text-xs font-semibold text-[#FDE68A] cursor-pointer hover:bg-white/10">
                {pmLogo ? (
                  <img
                    src={pmLogo}
                    alt="Preview"
                    className="w-6 h-6 rounded-md object-cover border border-[#FDE68A]/50 shrink-0"
                  />
                ) : (
                  <RoyalSvg kind="upload" className="w-4 h-4 shrink-0" />
                )}
                <span className="truncate">
                  {uploadingLogo ? 'Uploading...' : pmLogo ? 'Logo Ready' : 'Upload Logo'}
                </span>
                <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
              </label>
            </div>
            <button
              type="submit"
              className="h-11 px-4 rounded-xl royal-btn-gold text-xs font-bold cursor-pointer"
            >
              Add Method
            </button>
          </form>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-purple-100 cursor-pointer">
            <input
              type="checkbox"
              checked={pmAvailable}
              onChange={(e) => setPmAvailable(e.target.checked)}
            />
            <span>Mark as Available Immediately (uncheck for Coming Soon)</span>
          </label>

          {db.paymentMethods.length === 0 ? (
            <p className="text-xs text-purple-200/80 py-4 text-center">
              No payment methods added yet. Users will see &quot;Coming Soon&quot; until you add a gateway.
            </p>
          ) : (
            <div className="divide-y divide-[#FDE68A]/15 pt-2">
              {db.paymentMethods.map((m) => (
                <div
                  key={m.id}
                  className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <PaymentMethodBrandIcon
                      methodName={m.name}
                      logoUrl={m.logoUrl}
                      className="w-11 h-11 rounded-xl shrink-0"
                    />
                    <div className="text-xs">
                      <p className="font-bold text-sm text-white">{m.name}</p>
                      <p className="text-purple-200/85 tabular-nums">
                        No: <span className="font-mono text-[#FDE68A]">{m.accountNumber}</span> ·{' '}
                        {m.holderName ? `Holder: ${m.holderName}` : 'Holder Hidden'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <label className="px-3 py-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/35 border border-[#FDE68A]/45 text-[#FDE68A] font-semibold cursor-pointer inline-flex items-center gap-1.5">
                      <RoyalSvg kind="upload" className="w-3.5 h-3.5" />
                      <span>
                        {uploadingMethodId === m.id ? 'Uploading...' : 'Change Logo'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingMethodId === m.id}
                        onChange={(e) => handleUpdateMethodLogo(m.id, e)}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={async () => {
                        const updated = { ...m, isAvailable: !m.isAvailable };
                        const res = await upsertPaymentMethodApi(updated);
                        if (!res.ok) {
                          showToast({ type: 'error', title: 'Error', message: res.error || 'Failed to update payment method.' });
                          return;
                        }
                        onUpdateDb(
                          {
                            ...db,
                            paymentMethods: db.paymentMethods.map((item) =>
                              item.id === m.id ? updated : item
                            ),
                          },
                          { skipRemote: true }
                        );
                      }}
                      className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                        m.isAvailable
                          ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/50'
                          : 'bg-amber-500/20 text-[#FDE68A] border border-amber-400/50'
                      }`}
                    >
                      {m.isAvailable ? 'Available' : 'Coming Soon'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await deletePaymentMethodApi(m.id);
                        if (!res.ok) {
                          showToast({ type: 'error', title: 'Error', message: res.error || 'Failed to delete payment method.' });
                          return;
                        }
                        onUpdateDb(
                          {
                            ...db,
                            paymentMethods: db.paymentMethods.filter((item) => item.id !== m.id),
                          },
                          { skipRemote: true }
                        );
                        flashNotice(`Deleted payment method "${m.name}".`);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-red-500/20 border border-red-400/40 text-red-200 font-semibold cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 8. DEDICATED USERS PAGE (10/Page Single-Line Rows + Fast Search + Team Lookup Sub-Tab) */}
      {section === 'users' && (
        <div className="space-y-4">
          {/* Top Users Header & Sub-View Switch */}
          <div className="royal-glass-card rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-lg text-[#FDE68A]">
                Registered Users ({nonAdminUsers.length})
              </h2>
              <p className="text-xs text-purple-200/80">
                10 users per page · Instant search by name, mobile number, or referral code
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setUsersSubView('list');
                  setUsersPage(1);
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  usersSubView === 'list'
                    ? 'royal-btn-gold text-[#1E0B36]'
                    : 'bg-[#180534] border border-[#FDE68A]/30 text-purple-100 hover:bg-[#270A52]'
                }`}
              >
                All Users (10/Page)
              </button>
              <button
                type="button"
                onClick={() => setUsersSubView('lookup')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  usersSubView === 'lookup'
                    ? 'royal-btn-gold text-[#1E0B36]'
                    : 'bg-[#180534] border border-[#FDE68A]/30 text-purple-100 hover:bg-[#270A52]'
                }`}
              >
                Phone Team Lookup
              </button>
            </div>
          </div>

          {usersSubView === 'lookup' ? (
            /* Phone Number Team Investments Inspector (L1 / L2 / L3 with Dates & Amounts) */
            <div className="royal-glass-card rounded-2xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display font-bold text-base text-[#FDE68A]">
                    Phone Lookup · Level 1, 2 &amp; 3 Team Investments
                  </h3>
                  <p className="text-xs text-purple-200/85">
                    Enter any user&apos;s phone number to inspect exact investment amounts &amp; dates across L1, L2 &amp; L3.
                  </p>
                </div>
                <input
                  type="text"
                  value={teamLookupPhone}
                  onChange={(e) => setTeamLookupPhone(e.target.value)}
                  placeholder="Enter user phone (e.g. 0300...)"
                  className="h-10 px-3.5 rounded-xl royal-gaming-input font-mono text-sm sm:w-64"
                />
              </div>

              {teamLookupPhone.trim() !== '' && !teamLookupTarget && (
                <p className="text-xs text-amber-300 font-semibold">
                  No user found matching phone &quot;{teamLookupPhone}&quot;.
                </p>
              )}

              {teamLookupTarget && (() => {
                const downline = getTeamDownline(db, teamLookupTarget);
                const levels: { label: string; list: User[] }[] = [
                  { label: `Level 1 (Direct · Rs. ${downline.level1Volume.toLocaleString()})`, list: downline.level1 },
                  { label: `Level 2 (Rs. ${downline.level2Volume.toLocaleString()})`, list: downline.level2 },
                  { label: `Level 3 (Rs. ${downline.level3Volume.toLocaleString()})`, list: downline.level3 },
                ];
                return (
                  <div className="space-y-4 pt-2 border-t border-[#FDE68A]/20">
                    <div className="rounded-xl bg-[#16042E] border border-[#FDE68A]/35 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div>
                        <span className="font-bold text-sm text-white">{teamLookupTarget.name}</span>{' '}
                        <span className="font-mono text-[#FDE68A]">({teamLookupTarget.phone})</span>
                        <span className="block text-purple-200/80 mt-0.5">
                          Code: {teamLookupTarget.referralCode} · Own Invested: Rs.{' '}
                          {teamLookupTarget.totalInvested.toLocaleString()} · Commission: Rs.{' '}
                          {teamLookupTarget.referralCommissionEarned.toLocaleString()}
                        </span>
                      </div>
                      <span className="font-mono font-bold text-emerald-300">
                        Total Team Volume: Rs. {downline.totalTeamVolume.toLocaleString()}
                      </span>
                    </div>

                    <div className="grid lg:grid-cols-3 gap-3">
                      {levels.map((lvl) => (
                        <div
                          key={lvl.label}
                          className="rounded-xl bg-[#16042E]/85 border border-[#FDE68A]/25 p-3 space-y-2.5"
                        >
                          <h4 className="font-display font-bold text-xs text-[#FDE68A]">
                            {lvl.label} · {lvl.list.length} Members
                          </h4>
                          {lvl.list.length === 0 ? (
                            <p className="text-[11px] text-purple-200/70">No members in this tier.</p>
                          ) : (
                            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                              {lvl.list.map((m) => {
                                const mPlans = db.userPlans.filter((up) => up.userId === m.id);
                                return (
                                  <div
                                    key={m.id}
                                    className="rounded-lg bg-[#210744] border border-[#FDE68A]/20 p-2.5 text-[11px] space-y-1"
                                  >
                                    <div className="flex justify-between gap-2 font-bold">
                                      <span className="text-white truncate">{m.name}</span>
                                      <span className="font-mono text-emerald-300 shrink-0">
                                        Rs. {m.totalInvested.toLocaleString()}
                                      </span>
                                    </div>
                                    <p className="font-mono text-purple-200/80">{m.phone}</p>
                                    {mPlans.length === 0 ? (
                                      <p className="text-purple-300/60 italic">No investments yet</p>
                                    ) : (
                                      <div className="space-y-1 pt-1 border-t border-white/10">
                                        {mPlans.map((up) => (
                                          <div key={up.id} className="flex justify-between gap-2 text-[10px]">
                                            <span className="text-purple-100 truncate">
                                              {up.planName} ({new Date(up.activatedAt).toLocaleDateString()})
                                            </span>
                                            <span className="font-mono text-[#FDE68A] shrink-0">
                                              Rs. {up.investedAmount.toLocaleString()}
                                            </span>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          ) : (
            /* Dedicated Paginated Single-Line Users Table (10 Users Per Page) */
            <div className="royal-glass-card rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-purple-200/90 tabular-nums">
                  <span className="font-bold text-white">
                    {filteredUsers.length === 0
                      ? '0 results'
                      : `Showing ${(safeUsersPage - 1) * USERS_PER_PAGE + 1}–${Math.min(
                          safeUsersPage * USERS_PER_PAGE,
                          filteredUsers.length
                        )} of ${filteredUsers.length}`}
                  </span>
                  <span>· Page {safeUsersPage} of {totalUserPages}</span>
                </div>

                <div className="relative sm:w-80">
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Fast search name, phone, or code..."
                    className="w-full h-10 pl-3.5 pr-9 rounded-xl royal-gaming-input text-sm"
                  />
                  {userSearch && (
                    <button
                      type="button"
                      onClick={() => setUserSearch('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md bg-white/10 hover:bg-white/20 text-xs text-white flex items-center justify-center cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>

              {paginatedUsers.length === 0 ? (
                <p className="text-xs text-purple-200/80 py-8 text-center">
                  {userSearch.trim()
                    ? `No users match "${userSearch.trim()}".`
                    : 'No registered users found yet.'}
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {paginatedUsers.map((u, idx) => {
                    const rowNum = (safeUsersPage - 1) * USERS_PER_PAGE + idx + 1;
                    const team = getTeamDownline(db, u);
                    const isModBusy = moderatingUserId === u.id;
                    return (
                      <div
                        key={u.id}
                        className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                          u.isAccountBlocked
                            ? 'bg-[#2A071B]/90 border-rose-400/50'
                            : 'bg-[#170430]/95 border-[#FDE68A]/25 hover:border-[#FDE68A]/50'
                        }`}
                      >
                        {/* Card Top Identity Row */}
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#6D28D9] to-[#3B0764] border border-[#FDE68A]/50 flex items-center justify-center font-display font-bold text-sm text-[#FDE68A] shrink-0">
                              {u.name.slice(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[11px] font-mono text-purple-300/80 tabular-nums">
                                  #{rowNum}
                                </span>
                                <h3 className="font-display font-bold text-sm text-white truncate">
                                  {u.name}
                                </h3>
                              </div>
                              <p className="text-xs font-mono text-[#FDE68A]/90 tabular-nums mt-0.5">
                                {u.phone} · <span className="text-purple-200">{u.referralCode}</span>
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
                            {u.isTeamLeader && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-400/20 border border-amber-300/50 text-[10px] font-bold text-[#FDE68A]">
                                Leader
                              </span>
                            )}
                            {u.isAccountBlocked && (
                              <span className="px-2 py-0.5 rounded-md bg-rose-500/25 border border-rose-400/60 text-[10px] font-bold text-rose-200">
                                Acc Blocked
                              </span>
                            )}
                            {u.isChatBlocked && (
                              <span className="px-2 py-0.5 rounded-md bg-orange-500/25 border border-orange-400/60 text-[10px] font-bold text-orange-200">
                                Chat Blocked
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Clean 4-Metric Card Grid */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                          <div className="rounded-xl bg-[#220846]/90 border border-[#FDE68A]/15 px-2.5 py-2">
                            <span className="block text-[10px] text-purple-200/75">Balance</span>
                            <span className="font-mono font-bold text-emerald-300 tabular-nums">
                              Rs. {u.balance.toLocaleString()}
                            </span>
                          </div>
                          <div className="rounded-xl bg-[#220846]/90 border border-[#FDE68A]/15 px-2.5 py-2">
                            <span className="block text-[10px] text-purple-200/75">Invested</span>
                            <span className="font-mono font-bold text-white tabular-nums">
                              Rs. {u.totalInvested.toLocaleString()}
                            </span>
                          </div>
                          <div className="rounded-xl bg-[#220846]/90 border border-[#FDE68A]/15 px-2.5 py-2">
                            <span className="block text-[10px] text-purple-200/75">Commission</span>
                            <span className="font-mono font-bold text-[#FDE68A] tabular-nums">
                              Rs. {u.referralCommissionEarned.toLocaleString()}
                            </span>
                          </div>
                          <div className="rounded-xl bg-[#220846]/90 border border-[#FDE68A]/15 px-2.5 py-2">
                            <span className="block text-[10px] text-purple-200/75">Team L1/L2/L3</span>
                            <span className="font-mono font-bold text-purple-100 tabular-nums">
                              {team.level1.length}/{team.level2.length}/{team.level3.length}
                            </span>
                          </div>
                        </div>

                        {/* Wrapped Action Buttons (No Slide Scroll) */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#FDE68A]/15">
                          <button
                            type="button"
                            onClick={() => {
                              setBalanceModal({ user: u, mode: 'plus' });
                              setBalanceAmountInput('');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] cursor-pointer"
                          >
                            + Plus
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setBalanceModal({ user: u, mode: 'cut' });
                              setBalanceAmountInput('');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px] cursor-pointer"
                          >
                            - Cut
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditUserModal(u);
                              setEditName(u.name);
                              setEditPhone(u.phone);
                              setEditRefCode(u.referralCode);
                              setEditReferredBy(u.referredByCode || '');
                              setEditIsLeader(u.isTeamLeader);
                              setEditPassword('');
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-[#FDE68A]/45 bg-[#2A0B57] hover:bg-[#381073] font-bold text-[#FDE68A] text-[11px] cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setInspectedUser(u)}
                            className="px-2.5 py-1.5 rounded-lg border border-[#FDE68A]/35 bg-white/10 hover:bg-white/20 font-semibold text-white text-[11px] cursor-pointer"
                          >
                            Team
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const nextLeader = !u.isTeamLeader;
                              const res = await updateAdminUserApi(u.id, { isTeamLeader: nextLeader });
                              if (!res.ok) {
                                showToast({ type: 'error', title: 'Update Failed', message: res.error || 'Failed to update Team Leader status.' });
                                return;
                              }
                              onUpdateDb(
                                {
                                  ...db,
                                  users: db.users.map((item) =>
                                    item.id === u.id
                                      ? { ...item, isTeamLeader: nextLeader }
                                      : item
                                  ),
                                },
                                { skipRemote: true }
                              );
                              flashNotice(
                                nextLeader
                                  ? `${u.name} marked as Team Leader.`
                                  : `Removed Team Leader role from ${u.name}.`
                              );
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-amber-400/45 bg-amber-500/20 font-semibold text-[#FDE68A] text-[11px] cursor-pointer"
                          >
                            {u.isTeamLeader ? 'Unset Leader' : 'Leader'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedChatUserId(u.id);
                              setSection('chat');
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-purple-400/45 bg-purple-600/25 hover:bg-purple-600/40 font-semibold text-purple-100 text-[11px] cursor-pointer"
                          >
                            Chat
                          </button>
                          <button
                            type="button"
                            onClick={() => onImpersonateUser(u.id)}
                            className="px-2.5 py-1.5 rounded-lg royal-btn-glow text-white font-bold text-[11px] cursor-pointer"
                          >
                            Login
                          </button>
                          <button
                            type="button"
                            disabled={isModBusy}
                            onClick={() => void handleToggleUserModeration(u, 'isAccountBlocked')}
                            className={`px-2.5 py-1.5 rounded-lg font-bold text-[11px] cursor-pointer disabled:opacity-50 ${
                              u.isAccountBlocked
                                ? 'bg-emerald-600/90 hover:bg-emerald-500 text-white'
                                : 'bg-rose-700/85 hover:bg-rose-600 text-white border border-rose-400/50'
                            }`}
                          >
                            {u.isAccountBlocked ? 'Unblock Acc' : 'Block Acc'}
                          </button>
                          <button
                            type="button"
                            disabled={isModBusy}
                            onClick={() => void handleToggleUserModeration(u, 'isChatBlocked')}
                            className={`px-2.5 py-1.5 rounded-lg font-bold text-[11px] cursor-pointer disabled:opacity-50 ${
                              u.isChatBlocked
                                ? 'bg-emerald-600/90 hover:bg-emerald-500 text-white'
                                : 'bg-amber-700/85 hover:bg-amber-600 text-white border border-amber-400/50'
                            }`}
                          >
                            {u.isChatBlocked ? 'Unblock Chat' : 'Block Chat'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Clean Numbered Pagination Controls (1, 2, 3...) */}
              {totalUserPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    disabled={safeUsersPage <= 1}
                    onClick={() => setUsersPage((p) => Math.max(1, p - 1))}
                    className="px-3.5 py-1.5 rounded-xl bg-[#180534] border border-[#FDE68A]/35 text-xs font-bold text-[#FDE68A] disabled:opacity-40 cursor-pointer hover:bg-[#2A0B57]"
                  >
                    ← Prev
                  </button>

                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {Array.from({ length: totalUserPages }, (_, i) => i + 1)
                      .filter((p) => {
                        if (totalUserPages <= 7) return true;
                        return (
                          p === 1 ||
                          p === 2 ||
                          p === totalUserPages ||
                          Math.abs(p - safeUsersPage) <= 1
                        );
                      })
                      .map((p, i, arr) => {
                        const prevPage = arr[i - 1];
                        const showEllipsis = prevPage !== undefined && p - prevPage > 1;
                        return (
                          <React.Fragment key={p}>
                            {showEllipsis && (
                              <span className="px-1.5 text-xs text-purple-300/70">...</span>
                            )}
                            <button
                              type="button"
                              onClick={() => setUsersPage(p)}
                              className={`min-w-[34px] h-8 px-2.5 rounded-lg text-xs font-mono font-bold transition-colors cursor-pointer ${
                                safeUsersPage === p
                                  ? 'royal-btn-gold text-[#1E0B36]'
                                  : 'bg-[#180534] border border-[#FDE68A]/30 text-purple-100 hover:bg-[#2A0B57]'
                              }`}
                            >
                              {p}
                            </button>
                          </React.Fragment>
                        );
                      })}
                  </div>

                  <button
                    type="button"
                    disabled={safeUsersPage >= totalUserPages}
                    onClick={() => setUsersPage((p) => Math.min(totalUserPages, p + 1))}
                    className="px-3.5 py-1.5 rounded-xl bg-[#180534] border border-[#FDE68A]/35 text-xs font-bold text-[#FDE68A] disabled:opacity-40 cursor-pointer hover:bg-[#2A0B57]"
                  >
                    Next →
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 9. REDESIGNED ADMIN LIVE CHAT (Split-Pane on Desktop, Drill-Down on Mobile, Newest Always on Top) */}
      {section === 'chat' && (() => {
        const unreadThreadsCount = chatInboxThreads.filter((t) => t.unreadCount > 0).length;
        const visibleInboxThreads =
          chatFilter === 'unread'
            ? chatInboxThreads.filter((t) => t.unreadCount > 0)
            : chatInboxThreads;
        const selectedUser = selectedChatUserId
          ? db.users.find((u) => u.id === selectedChatUserId)
          : undefined;
        const isModBusy = selectedUser ? moderatingUserId === selectedUser.id : false;

        const formatAdminDay = (iso: string): string => {
          const d = new Date(iso);
          if (!Number.isFinite(d.getTime())) return 'Recent';
          const now = new Date();
          const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
          const targetStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
          const diffDays = Math.round((todayStart - targetStart) / 86400000);
          if (diffDays === 0) return 'Today';
          if (diffDays === 1) return 'Yesterday';
          return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
        };

        const quickReplyTemplates = [
          'Please share your payment screenshot here.',
          'Your request is being verified, please wait a moment.',
          'Approved! Please refresh your dashboard.',
        ];

        return (
          <div className="royal-glass-card rounded-3xl overflow-hidden border border-[#FDE68A]/35 lg:grid lg:grid-cols-[330px_1fr] lg:h-[76vh] lg:min-h-[540px] lg:max-h-[820px]">
            {/* Left Pane: Inbox List (Hidden on mobile when a thread is open, always visible on lg:) */}
            <div
              className={`${
                selectedChatUserId ? 'hidden lg:flex' : 'flex'
              } flex-col lg:border-r border-[#FDE68A]/20 min-h-0 bg-[#14042A]/90`}
            >
              <div className="p-4 border-b border-[#FDE68A]/20 bg-gradient-to-r from-[#230847] via-[#2B0B56] to-[#1B0538] space-y-3 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="font-display font-bold text-base text-[#FDE68A] truncate">
                      Support Inbox ({chatInboxThreads.length})
                    </h2>
                    <p className="text-[11px] text-purple-200/75 truncate">
                      Newest messages stay on top
                    </p>
                  </div>

                  {/* All / Unread Segmented Control */}
                  <div className="flex items-center p-0.5 rounded-xl bg-black/35 border border-[#FDE68A]/25 shrink-0">
                    <button
                      type="button"
                      onClick={() => setChatFilter('all')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
                        chatFilter === 'all'
                          ? 'royal-btn-gold text-[#1E0B36]'
                          : 'text-purple-200/80 hover:text-white'
                      }`}
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => setChatFilter('unread')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap tabular-nums ${
                        chatFilter === 'unread'
                          ? 'bg-rose-600 text-white'
                          : 'text-purple-200/80 hover:text-white'
                      }`}
                    >
                      Unread ({unreadThreadsCount})
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  value={chatSearch}
                  onChange={(e) => setChatSearch(e.target.value)}
                  placeholder="Search name or phone..."
                  className="w-full h-9 px-3 rounded-xl royal-gaming-input text-xs"
                />
              </div>

              {visibleInboxThreads.length === 0 ? (
                <div className="flex-1 p-8 text-center flex flex-col items-center justify-center space-y-2.5">
                  <div className="w-11 h-11 rounded-2xl bg-[#270952] border border-[#FDE68A]/35 flex items-center justify-center text-[#FDE68A]">
                    <RoyalSvg kind="chat" className="w-5 h-5" />
                  </div>
                  <p className="font-display font-bold text-sm text-[#FDE68A]">
                    {chatFilter === 'unread'
                      ? 'No unread messages'
                      : chatSearch.trim()
                      ? 'No matching users'
                      : 'No messages yet'}
                  </p>
                  <p className="text-xs text-purple-200/70 max-w-xs">
                    {chatFilter === 'unread'
                      ? 'Switch to All to view previous conversations.'
                      : 'When a user sends a message, they will appear right at the top.'}
                  </p>
                </div>
              ) : (
                <div className="flex-1 divide-y divide-[#FDE68A]/10 overflow-y-auto max-h-[66vh] lg:max-h-none">
                  {visibleInboxThreads.map((thread) => {
                    const last = thread.lastMsg;
                    const isSelected = selectedChatUserId === thread.userId;
                    const previewText = !last
                      ? 'Tap to open chat'
                      : last.imageUrl && !last.text
                      ? 'Shared an image'
                      : `${last.senderRole === 'admin' ? 'You: ' : ''}${last.text}`;
                    const timeStr = last
                      ? new Date(last.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '';

                    return (
                      <button
                        key={thread.userId}
                        type="button"
                        onClick={() => setSelectedChatUserId(thread.userId)}
                        className={`w-full px-3.5 py-3 flex items-center justify-between gap-2.5 text-left cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#461389]/80 border-r-2 border-[#FDE68A]'
                            : thread.unreadCount > 0
                            ? 'bg-[#360E6B]/60 hover:bg-[#441385]/75'
                            : 'hover:bg-white/5'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className="relative w-10 h-10 rounded-xl bg-gradient-to-br from-[#6D28D9] to-[#3B0764] border border-[#FDE68A]/45 flex items-center justify-center font-display font-bold text-xs text-[#FDE68A] shrink-0">
                            {thread.displayName.slice(0, 2).toUpperCase()}
                            {thread.unreadCount > 0 && (
                              <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-rose-500 border-2 border-[#14042A]" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="font-bold text-xs sm:text-sm text-white truncate">
                                {thread.displayName}
                              </span>
                              {timeStr && (
                                <span className="text-[10px] text-purple-200/70 tabular-nums shrink-0">
                                  {timeStr}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <p
                                className={`text-xs truncate ${
                                  thread.unreadCount > 0
                                    ? 'text-white font-semibold'
                                    : 'text-purple-200/70'
                                }`}
                              >
                                {previewText}
                              </p>
                              {thread.unreadCount > 0 && (
                                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-rose-600 text-white text-[10px] font-mono font-bold tabular-nums shrink-0">
                                  {thread.unreadCount}
                                </span>
                              )}
                            </div>

                            {(thread.displayPhone ||
                              thread.user?.isAccountBlocked ||
                              thread.user?.isChatBlocked) && (
                              <div className="flex items-center gap-1.5 text-[10px] text-[#FDE68A]/80 truncate tabular-nums">
                                {thread.displayPhone && <span>{thread.displayPhone}</span>}
                                {thread.user?.isAccountBlocked && (
                                  <span className="text-rose-300 font-semibold">· Acc Blocked</span>
                                )}
                                {thread.user?.isChatBlocked && (
                                  <span className="text-amber-300 font-semibold">· Chat Blocked</span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Pane: Conversation Workspace */}
            <div
              className={`${
                selectedChatUserId ? 'flex' : 'hidden lg:flex'
              } flex-col h-[76vh] min-h-[500px] lg:h-full lg:min-h-0 bg-[#120326]/95`}
            >
              {!selectedChatUserId ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
                  <div className="w-14 h-14 rounded-3xl bg-[#240848] border border-[#FDE68A]/40 flex items-center justify-center text-[#FDE68A] shadow-lg">
                    <RoyalSvg kind="chat" className="w-7 h-7" />
                  </div>
                  <h3 className="font-display font-bold text-lg text-[#FDE68A]">
                    Select a Conversation
                  </h3>
                  <p className="text-xs text-purple-200/75 max-w-sm leading-relaxed">
                    Choose any user from the inbox on the left to read their messages, inspect shared screenshots, and reply in real time.
                  </p>
                </div>
              ) : (
                <>
                  {/* Conversation Top Header */}
                  <div className="px-3.5 sm:px-5 py-3 border-b border-[#FDE68A]/25 bg-gradient-to-r from-[#230847] via-[#2C0B57] to-[#1D053B] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => setSelectedChatUserId('')}
                        className="lg:hidden px-2.5 py-1.5 rounded-xl bg-[#160430] hover:bg-[#310B66] border border-[#FDE68A]/45 text-xs font-bold text-[#FDE68A] cursor-pointer shrink-0 flex items-center gap-1 whitespace-nowrap"
                      >
                        <RoyalSvg kind="chevron" className="w-3.5 h-3.5 rotate-180" />
                        <span>Inbox</span>
                      </button>

                      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#6D28D9] to-[#3B0764] border border-[#FDE68A]/50 flex items-center justify-center font-display font-bold text-xs text-[#FDE68A] shrink-0">
                        {(selectedUser?.name || 'IN').slice(0, 2).toUpperCase()}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-display font-bold text-sm sm:text-base text-white truncate">
                            {selectedUser?.name || 'Investor'}
                          </p>
                          {selectedUser?.isAccountBlocked && (
                            <span className="text-[10px] font-bold text-rose-300 whitespace-nowrap">
                              · Acc Blocked
                            </span>
                          )}
                          {selectedUser?.isChatBlocked && (
                            <span className="text-[10px] font-bold text-amber-300 whitespace-nowrap">
                              · Chat Blocked
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-mono text-[#FDE68A]/90 truncate tabular-nums">
                          {selectedUser?.phone || ''}{' '}
                          {selectedUser
                            ? `· Bal: Rs. ${selectedUser.balance.toLocaleString()}`
                            : ''}
                        </p>
                      </div>
                    </div>

                    {selectedUser && (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isModBusy}
                          onClick={() =>
                            void handleToggleUserModeration(selectedUser, 'isAccountBlocked')
                          }
                          className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                            selectedUser.isAccountBlocked
                              ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              : 'bg-rose-600 hover:bg-rose-500 text-white border border-rose-300/40'
                          }`}
                        >
                          {selectedUser.isAccountBlocked ? 'Unblock Acc' : 'Block Acc'}
                        </button>
                        <button
                          type="button"
                          disabled={isModBusy}
                          onClick={() =>
                            void handleToggleUserModeration(selectedUser, 'isChatBlocked')
                          }
                          className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                            selectedUser.isChatBlocked
                              ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              : 'bg-amber-600 hover:bg-amber-500 text-white border border-amber-300/40'
                          }`}
                        >
                          {selectedUser.isChatBlocked ? 'Unblock Chat' : 'Block Chat'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onImpersonateUser(selectedUser.id)}
                          className="px-3 py-1.5 rounded-xl royal-btn-glow text-[11px] font-bold text-white cursor-pointer whitespace-nowrap"
                        >
                          Open Account
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Scrollable Messages Feed (Scroll-Lock Preserved) */}
                  <div className="relative flex-1 min-h-0 flex flex-col">
                    <div
                      ref={adminChatScrollRef}
                      onScroll={(e) => {
                        const el = e.currentTarget;
                        const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
                        const nearBottom = distFromBottom < 80;
                        isAdminNearBottomRef.current = nearBottom;
                        setShowAdminJumpBottom(!nearBottom && activeThreadMessages.length > 0);
                      }}
                      className="flex-1 overflow-y-auto p-4 sm:p-5 bg-[#120326]/90 select-text"
                    >
                      {activeThreadMessages.length === 0 ? (
                        <div className="h-full flex items-center justify-center text-xs text-purple-200/80">
                          No messages in this conversation yet. Send a reply below.
                        </div>
                      ) : (
                        activeThreadMessages.map((m, idx) => {
                          const isMine = m.senderRole === 'admin';
                          const prev = idx > 0 ? activeThreadMessages[idx - 1] : null;
                          const next =
                            idx < activeThreadMessages.length - 1
                              ? activeThreadMessages[idx + 1]
                              : null;
                          const dayLabel = formatAdminDay(m.createdAt);
                          const prevDayLabel = prev ? formatAdminDay(prev.createdAt) : '';
                          const showDayDivider = !prev || dayLabel !== prevDayLabel;
                          const sameSenderAsPrev = Boolean(
                            prev && !showDayDivider && prev.senderRole === m.senderRole
                          );
                          const sameSenderAsNext = Boolean(
                            next &&
                              formatAdminDay(next.createdAt) === dayLabel &&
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
                                  sameSenderAsPrev ? 'mt-1' : 'mt-3.5'
                                }`}
                              >
                                {!sameSenderAsPrev && (
                                  <span
                                    className={`text-[10px] font-bold mb-1 px-1 ${
                                      isMine ? 'text-[#FDE68A]' : 'text-purple-200'
                                    }`}
                                  >
                                    {isMine ? 'Malika Team (You)' : selectedUser?.name || 'User'}
                                  </span>
                                )}

                                <div
                                  className={`max-w-[82%] sm:max-w-[72%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm space-y-2 shadow-md ${
                                    isMine
                                      ? 'royal-btn-glow text-white rounded-br-sm border border-[#FDE68A]/40'
                                      : 'bg-[#2B0C59]/95 border border-[#FDE68A]/45 text-white rounded-bl-sm'
                                  }`}
                                >
                                  {m.imageUrl && (() => {
                                    const imgSrc = sanitizeUrl(m.imageUrl) || m.imageUrl.trim();
                                    if (!imgSrc) return null;
                                    return (
                                      <div
                                        role="button"
                                        tabIndex={0}
                                        aria-label="Open chat screenshot in popup"
                                        onClick={() => setPreviewLightboxUrl(imgSrc)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            setPreviewLightboxUrl(imgSrc);
                                          }
                                        }}
                                        className="group relative block overflow-hidden rounded-xl border border-[#FDE68A]/35 hover:border-[#FDE68A]/85 bg-black/40 p-1 cursor-pointer transition-all"
                                      >
                                        <ResilientImage
                                          src={imgSrc}
                                          alt="Attachment"
                                          fallbackLabel="Tap to View Image"
                                          className="max-h-60 rounded-lg object-contain"
                                        />
                                        <span className="pointer-events-none absolute bottom-2 right-2 px-2 py-0.5 rounded-lg bg-black/75 border border-[#FDE68A]/45 text-[10px] font-bold text-[#FDE68A] shadow-md group-hover:bg-[#1E073B]/95 transition-colors">
                                          🔍 View
                                        </span>
                                      </div>
                                    );
                                  })()}
                                  {m.text && (
                                    <p className="break-words whitespace-pre-line">{m.text}</p>
                                  )}
                                </div>

                                {!sameSenderAsNext && (
                                  <span className="text-[10px] text-purple-300/75 mt-1 px-1 tabular-nums">
                                    {new Date(m.createdAt).toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                )}
                              </div>
                            </React.Fragment>
                          );
                        })
                      )}
                    </div>

                    {showAdminJumpBottom && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!adminChatScrollRef.current) return;
                          adminChatScrollRef.current.scrollTo({
                            top: adminChatScrollRef.current.scrollHeight,
                            behavior: 'smooth',
                          });
                          isAdminNearBottomRef.current = true;
                          setShowAdminJumpBottom(false);
                        }}
                        className="absolute bottom-3 right-3 px-3.5 py-1.5 rounded-full royal-btn-gold text-[11px] font-extrabold shadow-lg cursor-pointer flex items-center gap-1 whitespace-nowrap"
                      >
                        <span>↓</span>
                        <span>Latest</span>
                      </button>
                    )}
                  </div>

                  {/* Quick Reply Templates + Composer */}
                  <div className="border-t border-[#FDE68A]/25 bg-[#1D053B]/95 shrink-0">
                    <div className="px-3 sm:px-4 pt-2 flex items-center gap-1.5 overflow-x-auto">
                      {quickReplyTemplates.map((tpl) => (
                        <button
                          key={tpl}
                          type="button"
                          onClick={() => setChatInput(tpl)}
                          className="px-2.5 py-1 rounded-lg bg-[#2C0B57] hover:bg-[#3B1074] border border-[#FDE68A]/25 text-[11px] font-medium text-purple-100 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                        >
                          {tpl}
                        </button>
                      ))}
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleAdminSendMessage({ text: chatInput });
                      }}
                      className="p-3 sm:p-4 flex items-center gap-2.5"
                    >
                      <label className="w-10 h-10 rounded-xl bg-[#14042A] border border-[#FDE68A]/40 text-[#FDE68A] flex items-center justify-center cursor-pointer shrink-0 hover:bg-[#2F0D60]">
                        <RoyalSvg kind="upload" className="w-4 h-4" />
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingChatImg}
                          onChange={handleAdminChatImage}
                          className="hidden"
                        />
                      </label>
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder={
                          uploadingChatImg
                            ? 'Uploading image...'
                            : 'Type your reply to user...'
                        }
                        className="flex-1 h-10 px-3.5 rounded-xl royal-gaming-input text-sm"
                      />
                      <button
                        type="submit"
                        disabled={!chatInput.trim()}
                        className="h-10 px-4 rounded-xl royal-btn-gold flex items-center justify-center gap-1.5 font-extrabold text-xs disabled:opacity-50 cursor-pointer shrink-0 whitespace-nowrap"
                        aria-label="Send reply"
                      >
                        <span>Send</span>
                        <RoyalSvg kind="send" className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* 10. SETTINGS & MEDIA HOSTING KEY */}
      {section === 'spin' && (
        <div className="space-y-4">
          <div className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-lg text-[#FDE68A]">
                  4D Lucky Spin Control &amp; Winning Prize
                </h2>
                <p className="text-xs text-purple-200/85 mt-0.5">
                  Wheel displays Rs. 5 – Rs. 5,000 slices to users. Set the exact winning prize below (default Rs. 5, hidden from users).
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadAdminSpinSummary()}
                className="px-3.5 py-2 rounded-xl royal-btn-glow text-xs font-bold cursor-pointer shrink-0 self-start sm:self-auto"
              >
                {loadingSpinSummary ? 'Refreshing...' : 'Refresh Logs'}
              </button>
            </div>

            {/* 3 KPI Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl bg-[#130326] border border-[#FDE68A]/45 p-4">
                <p className="text-[11px] text-purple-200/80">Active Winning Prize</p>
                <p className="font-mono font-extrabold text-2xl text-[#FDE68A] tabular-nums mt-1">
                  Rs. {(spinSummary?.spinRewardAmount ?? settingsForm.spinRewardAmount ?? 5).toLocaleString()}
                </p>
              </div>
              <div className="rounded-2xl bg-[#130326] border border-emerald-400/35 p-4">
                <p className="text-[11px] text-purple-200/80">Total Spins Played</p>
                <p className="font-mono font-extrabold text-2xl text-white tabular-nums mt-1">
                  {(spinSummary?.totalSpinsPlayed ?? 0).toLocaleString()}
                </p>
              </div>
              <div className="rounded-2xl bg-[#130326] border border-emerald-400/35 p-4">
                <p className="text-[11px] text-purple-200/80">Total Spin Payout</p>
                <p className="font-mono font-extrabold text-2xl text-emerald-300 tabular-nums mt-1">
                  Rs. {(spinSummary?.totalSpinPayout ?? 0).toLocaleString()}
                </p>
              </div>
            </div>

            {/* Configure Active Winning Reward */}
            <div className="rounded-2xl bg-[#140328] border border-[#FDE68A]/35 p-4 space-y-3">
              <p className="text-xs font-bold text-[#FDE68A]">
                Quick Select or Custom Spin Winning Amount (PKR)
              </p>

              <div className="flex flex-wrap gap-2">
                {[5, 50, 150, 500, 1000, 2000, 3500, 5000].map((amt) => {
                  const isCurrent =
                    Number(spinRewardInput) === amt &&
                    Number(spinSummary?.spinRewardAmount ?? settingsForm.spinRewardAmount ?? 5) === amt;
                  return (
                    <button
                      key={amt}
                      type="button"
                      disabled={savingSpinReward}
                      onClick={() => void handleSaveSpinReward(amt)}
                      className={`px-3 py-2 rounded-xl font-mono text-xs font-extrabold cursor-pointer transition-all ${
                        isCurrent
                          ? 'royal-btn-gold text-[#1B0738] shadow-md'
                          : 'bg-[#210742] hover:bg-[#330C63] border border-[#FDE68A]/30 text-white'
                      }`}
                    >
                      Rs. {amt.toLocaleString()}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <input
                  type="number"
                  min={1}
                  max={50000}
                  value={spinRewardInput}
                  onChange={(e) => setSpinRewardInput(e.target.value)}
                  placeholder="Enter winning amount (e.g. 5)"
                  className="flex-1 h-11 px-3.5 rounded-xl royal-gaming-input font-mono text-sm"
                />
                <button
                  type="button"
                  disabled={savingSpinReward}
                  onClick={() => void handleSaveSpinReward(Number(spinRewardInput))}
                  className="h-11 px-6 rounded-xl royal-btn-gold text-xs sm:text-sm font-extrabold cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  {savingSpinReward ? 'Saving...' : 'Save Spin Reward'}
                </button>
              </div>
            </div>
          </div>

          {/* Recent User Spins History */}
          <div className="royal-glass-card rounded-3xl p-5 space-y-3">
            <h3 className="font-display font-bold text-base text-[#FDE68A]">
              Recent User Spin Wins ({spinSummary?.recentSpins.length ?? 0})
            </h3>
            {!spinSummary || spinSummary.recentSpins.length === 0 ? (
              <p className="text-xs text-purple-200/75 py-4 text-center">
                No user spins recorded yet.
              </p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {spinSummary.recentSpins.map((sp) => (
                  <div
                    key={sp.id}
                    className="rounded-xl bg-[#140328] border border-[#FDE68A]/20 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate">
                        {sp.userName}{' '}
                        <span className="font-mono font-normal text-purple-200/80">
                          ({sp.userPhone})
                        </span>
                      </p>
                      <p className="text-[10.5px] text-purple-300/75 tabular-nums">
                        {new Date(sp.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <span className="font-mono font-extrabold text-sm text-emerald-300 tabular-nums shrink-0">
                      +Rs. {sp.rewardAmount.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-lg text-[#FDE68A]">
                Platform Rules, Media Hosting &amp; Commission Settings
              </h2>
              <p className="text-xs text-purple-200/85">
                Database Engine: Hostinger MySQL (Express API){' '}
                · {diagnostics.connected ? 'MySQL Sync Active' : 'Standby'}
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2 lg:col-span-3 rounded-2xl bg-[#1E073E]/85 border border-[#FDE68A]/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#FDE68A]">
                  Server-Side ImgBB Media Hosting (<code className="font-mono">/api/upload</code>)
                </p>
                <p className="text-[11px] text-purple-200/85 mt-0.5">
                  ImgBB API keys are kept strictly on the Express backend via{' '}
                  <code className="font-mono text-[#FDE68A]">IMGBB_API_KEY</code> in <code className="font-mono">.env</code> and never exposed to browsers.
                </p>
              </div>
              <span
                className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 ${
                  settingsForm.imgbbConfigured || diagnostics.imgbbConfigured
                    ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200'
                    : 'bg-amber-500/20 border border-amber-400/50 text-amber-200'
                }`}
              >
                {settingsForm.imgbbConfigured || diagnostics.imgbbConfigured
                  ? 'IMGBB_API_KEY Configured'
                  : 'Set IMGBB_API_KEY in .env'}
              </span>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                WhatsApp Channel URL
              </label>
              <input
                type="url"
                value={settingsForm.whatsappChannelUrl}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, whatsappChannelUrl: e.target.value })
                }
                className="w-full h-11 px-3.5 rounded-xl royal-gaming-input text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                Free Reward Amount (PKR)
              </label>
              <input
                type="number"
                value={settingsForm.whatsappRewardAmount}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    whatsappRewardAmount: Number(e.target.value),
                  })
                }
                className="w-full h-11 px-3.5 rounded-xl royal-gaming-input font-mono text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                Registration Bonus (PKR)
              </label>
              <input
                type="number"
                value={settingsForm.registrationBonus}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    registrationBonus: Number(e.target.value),
                  })
                }
                className="w-full h-11 px-3.5 rounded-xl royal-gaming-input font-mono text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                Minimum Deposit (PKR)
              </label>
              <input
                type="number"
                value={settingsForm.minDeposit}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, minDeposit: Number(e.target.value) })
                }
                className="w-full h-11 px-3.5 rounded-xl royal-gaming-input font-mono text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                Minimum Withdrawal (PKR)
              </label>
              <input
                type="number"
                value={settingsForm.minWithdrawal}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    minWithdrawal: Number(e.target.value),
                  })
                }
                className="w-full h-11 px-3.5 rounded-xl royal-gaming-input font-mono text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                Withdrawal Tax Rate (%)
              </label>
              <input
                type="number"
                step="0.5"
                value={settingsForm.withdrawalTaxPercent}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    withdrawalTaxPercent: Number(e.target.value),
                  })
                }
                className="w-full h-11 px-3.5 rounded-xl royal-gaming-input font-mono text-sm"
              />
            </div>

            {/* WITHDRAWAL TAX MODE & RECEIVING DESK CONFIGURATION */}
            <div className="sm:col-span-2 lg:col-span-3 rounded-2xl bg-[#140228] border border-[#FDE68A]/35 p-4 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#FDE68A] flex items-center gap-2">
                  <RoyalSvg kind="withdraw" className="w-4 h-4 text-[#FDE68A]" />
                  <span>Withdrawal Tax Logic &amp; Policy Modes</span>
                </h3>
                <p className="text-xs text-purple-200 mt-0.5">
                  Select how withholding tax is enforced when users request withdrawals.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <label
                  onClick={async () => {
                    if (settingsForm.withdrawalTaxMode === 'deduct_from_amount') return;
                    const res = await updateAdminSettingsApi({ withdrawalTaxMode: 'deduct_from_amount' });
                    if (!res.ok) {
                      showToast({ type: 'error', title: 'Update Failed', message: res.error || 'Could not update tax mode.' });
                      return;
                    }
                    setSettingsForm({ ...settingsForm, withdrawalTaxMode: 'deduct_from_amount' });
                    onUpdateDb(
                      { ...db, settings: { ...db.settings, withdrawalTaxMode: 'deduct_from_amount' } },
                      { skipRemote: true }
                    );
                    flashNotice('Switched to Mode A: Tax Deducted From Amount.');
                  }}
                  className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2 cursor-pointer transition-all ${
                    settingsForm.withdrawalTaxMode === 'deduct_from_amount'
                      ? 'bg-amber-400/15 border-amber-300 text-white'
                      : 'bg-[#1C0637]/70 border-[#FDE68A]/25 text-purple-200 hover:bg-[#250849]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[#FDE68A]">Mode A: Deduct from User&apos;s Amount</span>
                    <input
                      type="radio"
                      name="withdrawalTaxMode"
                      checked={settingsForm.withdrawalTaxMode === 'deduct_from_amount'}
                      onChange={() => {}}
                      className="accent-amber-400"
                    />
                  </div>
                  <p className="text-[11px] text-purple-100/90 leading-relaxed">
                    Tax is deducted silently from user’s requested amount. User does not see tax while requesting, only sees it later in Transaction History.
                  </p>
                </label>

                <label
                  onClick={async () => {
                    if (settingsForm.withdrawalTaxMode === 'pay_first') return;
                    const res = await updateAdminSettingsApi({ withdrawalTaxMode: 'pay_first' });
                    if (!res.ok) {
                      showToast({ type: 'error', title: 'Update Failed', message: res.error || 'Could not update tax mode.' });
                      return;
                    }
                    setSettingsForm({ ...settingsForm, withdrawalTaxMode: 'pay_first' });
                    onUpdateDb(
                      { ...db, settings: { ...db.settings, withdrawalTaxMode: 'pay_first' } },
                      { skipRemote: true }
                    );
                    flashNotice('Switched to Mode B: User Must Pay Tax First (Active Immediately).');
                  }}
                  className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2 cursor-pointer transition-all ${
                    settingsForm.withdrawalTaxMode === 'pay_first'
                      ? 'bg-amber-400/15 border-amber-300 text-white'
                      : 'bg-[#1C0637]/70 border-[#FDE68A]/25 text-purple-200 hover:bg-[#250849]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[#FDE68A]">Mode B: User Must Pay Tax First</span>
                    <input
                      type="radio"
                      name="withdrawalTaxMode"
                      checked={settingsForm.withdrawalTaxMode === 'pay_first'}
                      onChange={() => {}}
                      className="accent-amber-400"
                    />
                  </div>
                  <p className="text-[11px] text-purple-100/90 leading-relaxed">
                    When user enters amount, a popup with tax details appears. User deposits advance tax and uploads screenshot. Admin verifies &amp; approves or rejects both together.
                  </p>
                </label>
              </div>

              {/* Mode B Advance Tax Collection Desk Account */}
              <div className="pt-3 border-t border-[#FDE68A]/20">
                <span className="block text-xs font-bold text-[#FDE68A] mb-2">
                  Official Advance Tax Collection Desk (Mode B Deposit Account)
                </span>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-purple-200 mb-1">
                      Desk Payout Method
                    </label>
                    <input
                      type="text"
                      value={settingsForm.taxPaymentMethodName || ''}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          taxPaymentMethodName: e.target.value,
                        })
                      }
                      placeholder="Easypaisa"
                      className="w-full h-10 px-3 rounded-xl royal-gaming-input text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-purple-200 mb-1">
                      Desk Account / Mobile Number
                    </label>
                    <input
                      type="text"
                      value={settingsForm.taxPaymentAccountNumber || ''}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          taxPaymentAccountNumber: e.target.value,
                        })
                      }
                      placeholder="03451234567"
                      className="w-full h-10 px-3 rounded-xl royal-gaming-input text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-purple-200 mb-1">
                      Desk Account Title / Holder
                    </label>
                    <input
                      type="text"
                      value={settingsForm.taxPaymentHolderName || ''}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          taxPaymentHolderName: e.target.value,
                        })
                      }
                      placeholder="Malika Finance Desk"
                      className="w-full h-10 px-3 rounded-xl royal-gaming-input text-xs"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                Level 1 Commission (%)
              </label>
              <input
                type="number"
                step="0.5"
                value={settingsForm.level1Percent}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    level1Percent: Number(e.target.value),
                  })
                }
                className="w-full h-11 px-3.5 rounded-xl royal-gaming-input font-mono text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                Level 2 Commission (%)
              </label>
              <input
                type="number"
                step="0.5"
                value={settingsForm.level2Percent}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    level2Percent: Number(e.target.value),
                  })
                }
                className="w-full h-11 px-3.5 rounded-xl royal-gaming-input font-mono text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                Level 3 Commission (%)
              </label>
              <input
                type="number"
                step="0.5"
                value={settingsForm.level3Percent}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    level3Percent: Number(e.target.value),
                  })
                }
                className="w-full h-11 px-3.5 rounded-xl royal-gaming-input font-mono text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                4D Spin Winning Prize (PKR)
              </label>
              <input
                type="number"
                min={1}
                value={settingsForm.spinRewardAmount ?? 5}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    spinRewardAmount: Number(e.target.value),
                  })
                }
                className="w-full h-11 px-3.5 rounded-xl royal-gaming-input font-mono text-sm"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                Withdrawal Rules (One rule per line)
              </label>
              <textarea
                rows={4}
                value={rulesText}
                onChange={(e) => setRulesText(e.target.value)}
                className="w-full p-3.5 rounded-xl royal-gaming-input text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            className="h-12 px-8 rounded-xl royal-btn-gold text-sm font-bold cursor-pointer"
          >
            Save All Platform Settings
          </button>
        </form>
      )}

      {/* Team Leader / Member Full L1-L2-L3 Modal */}
      {typeof document !== 'undefined' &&
        inspectedUser &&
        (() => {
          const team = getTeamDownline(db, inspectedUser);
          return createPortal(
            <div className="fixed inset-0 z-[9500] bg-[#120426]/90 flex items-center justify-center p-4">
              <div className="bg-[#180534] border border-[#FDE68A]/35 w-full max-w-2xl rounded-3xl overflow-hidden max-h-[90vh] flex flex-col shadow-2xl">
                <div className="px-6 py-4 bg-gradient-to-r from-[#2D0B5A] to-[#1D063E] border-b border-[#FDE68A]/25 text-white flex items-center justify-between">
                  <div>
                    <h3 className="font-display font-bold text-lg text-[#FDE68A]">
                      {inspectedUser.name} — Complete Team Report
                    </h3>
                    <p className="text-xs text-purple-200 tabular-nums">
                      {inspectedUser.phone} · Total Commission Rs.{' '}
                      {inspectedUser.referralCommissionEarned.toLocaleString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectedUser(null)}
                    className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center cursor-pointer"
                  >
                    <RoyalSvg kind="close" className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-6 overflow-y-auto space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="bg-[#1B0738]/75 rounded-2xl p-3 border border-[#FDE68A]/25">
                      <span className="block text-purple-200">Level 1 Inv.</span>
                      <span className="font-mono font-bold text-sm text-white tabular-nums">
                        Rs. {team.level1Volume.toLocaleString()}
                      </span>
                    </div>
                    <div className="bg-[#1B0738]/75 rounded-2xl p-3 border border-[#FDE68A]/25">
                      <span className="block text-purple-200">Level 2 Inv.</span>
                      <span className="font-mono font-bold text-sm text-white tabular-nums">
                        Rs. {team.level2Volume.toLocaleString()}
                      </span>
                    </div>
                    <div className="bg-[#1B0738]/75 rounded-2xl p-3 border border-[#FDE68A]/25">
                      <span className="block text-purple-200">Level 3 Inv.</span>
                      <span className="font-mono font-bold text-sm text-white tabular-nums">
                        Rs. {team.level3Volume.toLocaleString()}
                      </span>
                    </div>
                    <div className="bg-amber-500/15 rounded-2xl p-3 border border-[#FDE68A]/50">
                      <span className="block text-[#FDE68A]">Total Team Inv.</span>
                      <span className="font-mono font-bold text-sm text-white tabular-nums">
                        Rs. {team.totalTeamVolume.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {[
                    { title: 'Level 1 Direct Members', list: team.level1 },
                    { title: 'Level 2 Members', list: team.level2 },
                    { title: 'Level 3 Members', list: team.level3 },
                  ].map((grp) => (
                    <div key={grp.title} className="space-y-2">
                      <h4 className="font-display font-bold text-sm text-[#FDE68A]">
                        {grp.title} ({grp.list.length})
                      </h4>
                      {grp.list.length === 0 ? (
                        <p className="text-xs text-purple-200/80">None yet.</p>
                      ) : (
                        <div className="rounded-2xl border border-[#FDE68A]/20 bg-[#1B0738]/60 divide-y divide-[#FDE68A]/10 text-xs">
                          {grp.list.map((m) => {
                            const memberPlans = db.userPlans.filter((up) => up.userId === m.id);
                            return (
                              <div key={m.id} className="px-4 py-3 space-y-1.5">
                                <div className="flex justify-between gap-2">
                                  <div>
                                    <span className="font-bold text-white">{m.name}</span>{' '}
                                    <span className="text-purple-200 font-mono">({m.phone})</span>
                                    <span className="block text-[11px] text-purple-300/80">
                                      {m.joinedViaLink ? 'Joined via Referral Link' : 'Manual Invite Code'}
                                    </span>
                                  </div>
                                  <span className="font-mono font-bold text-[#FDE68A] tabular-nums">
                                    Rs. {m.totalInvested.toLocaleString()}
                                  </span>
                                </div>
                                {memberPlans.length > 0 && (
                                  <div className="pl-2 border-l-2 border-[#FDE68A]/35 space-y-0.5 text-[11px]">
                                    {memberPlans.map((up) => (
                                      <div key={up.id} className="flex justify-between gap-2 text-purple-200/90">
                                        <span>
                                          {up.planName} · {new Date(up.activatedAt).toLocaleString()}
                                        </span>
                                        <span className="font-mono text-emerald-300">
                                          Rs. {up.investedAmount.toLocaleString()} ({up.status})
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>,
            document.body
          );
        })()}

      {/* Balance Plus / Cut Modal */}
      {typeof document !== 'undefined' &&
        balanceModal &&
        createPortal(
          <div className="fixed inset-0 z-[9500] bg-[#120426]/90 flex items-center justify-center p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (savingBalanceAdjust) return;
                const delta = Math.max(1, Math.round(Number(balanceAmountInput)));
                if (!Number.isFinite(delta) || delta <= 0) return;

                const isPlus = balanceModal.mode === 'plus';
                const target = balanceModal.user;

                setSavingBalanceAdjust(true);
                try {
                  const res = await adjustAdminUserBalanceApi(target.id, {
                    mode: balanceModal.mode,
                    amount: delta,
                  });

                  if (!res.ok) {
                    showToast({
                      type: 'error',
                      title: 'Balance Update Failed',
                      message: res.error || 'Could not update user balance in MySQL.',
                    });
                    return;
                  }

                  const nextBalance =
                    res.balance ??
                    (isPlus ? target.balance + delta : Math.max(0, target.balance - delta));
                  const nextUsers = db.users.map((u) =>
                    u.id === target.id
                      ? res.user
                        ? { ...u, ...res.user, balance: nextBalance }
                        : { ...u, balance: nextBalance }
                      : u
                  );
                  const txItem = res.transaction ?? {
                    id: generateId(),
                    userId: target.id,
                    type: 'admin_adjustment' as const,
                    title: isPlus
                      ? `Admin Balance Added (+Rs. ${delta.toLocaleString()})`
                      : `Admin Balance Cut (-Rs. ${delta.toLocaleString()})`,
                    amount: delta,
                    meta: `New balance: Rs. ${nextBalance.toLocaleString()}`,
                    createdAt: new Date().toISOString(),
                  };

                  onUpdateDb(
                    {
                      ...db,
                      users: nextUsers,
                      transactions: [txItem, ...db.transactions],
                    },
                    { skipRemote: true }
                  );

                  flashNotice(
                    isPlus
                      ? `Added Rs. ${delta.toLocaleString()} to ${target.name}'s wallet (New: Rs. ${nextBalance.toLocaleString()}).`
                      : `Deducted Rs. ${delta.toLocaleString()} from ${target.name}'s wallet (New: Rs. ${nextBalance.toLocaleString()}).`
                  );
                  setBalanceModal(null);

                  const fresh = await pullRemoteState(db.settings);
                  if (fresh) {
                    onUpdateDb(fresh, { skipRemote: true });
                  }
                } finally {
                  setSavingBalanceAdjust(false);
                }
              }}
              className="bg-[#180534] border border-[#FDE68A]/40 w-full max-w-sm rounded-3xl p-6 space-y-4 shadow-2xl"
            >
              <div>
                <h3
                  className={`font-display font-bold text-lg ${
                    balanceModal.mode === 'plus' ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {balanceModal.mode === 'plus' ? '+ Balance Plus' : '- Balance Cut'} ·{' '}
                  {balanceModal.user.name}
                </h3>
                <p className="text-xs text-purple-200/80 mt-0.5 tabular-nums">
                  Current Balance: Rs. {balanceModal.user.balance.toLocaleString()}
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                  {balanceModal.mode === 'plus'
                    ? 'Amount to Add (PKR)'
                    : 'Amount to Deduct (PKR)'}
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  disabled={savingBalanceAdjust}
                  value={balanceAmountInput}
                  onChange={(e) => setBalanceAmountInput(e.target.value)}
                  placeholder="e.g. 500"
                  className="w-full h-11 px-3.5 rounded-xl royal-gaming-input font-mono text-base font-bold disabled:opacity-60"
                />
              </div>

              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  disabled={savingBalanceAdjust}
                  onClick={() => setBalanceModal(null)}
                  className="px-4 h-10 rounded-xl border border-[#FDE68A]/35 text-xs font-semibold text-purple-100 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBalanceAdjust}
                  className={`px-5 h-10 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-60 flex items-center gap-1.5 ${
                    balanceModal.mode === 'plus'
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      : 'bg-rose-600 hover:bg-rose-500 text-white'
                  }`}
                >
                  {savingBalanceAdjust ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : balanceModal.mode === 'plus' ? (
                    'Add Balance'
                  ) : (
                    'Cut Balance'
                  )}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Edit User Details Modal */}
      {typeof document !== 'undefined' &&
        editUserModal &&
        createPortal(
          <div className="fixed inset-0 z-[9500] bg-[#120426]/90 flex items-center justify-center p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (savingEditUser || !editName.trim() || !editPhone.trim()) return;
                setSavingEditUser(true);
                try {
                  const res = await updateAdminUserApi(editUserModal.id, {
                    name: editName.trim(),
                    phone: normalizePhone(editPhone),
                    referralCode: editRefCode.trim().toUpperCase() || editUserModal.referralCode,
                    referredByCode: editReferredBy.trim().toUpperCase() || null,
                    isTeamLeader: editIsLeader,
                    password: editPassword.trim() || undefined,
                  });
                  if (!res.ok) {
                    showToast({ type: 'error', title: 'Update Failed', message: res.error || 'Failed to update user details.' });
                    return;
                  }
                  onUpdateDb(
                    {
                      ...db,
                      users: db.users.map((u) =>
                        u.id === editUserModal.id
                          ? {
                              ...u,
                              name: editName.trim(),
                              phone: normalizePhone(editPhone),
                              referralCode: editRefCode.trim().toUpperCase() || u.referralCode,
                              referredByCode: editReferredBy.trim().toUpperCase() || null,
                              isTeamLeader: editIsLeader,
                            }
                          : u
                      ),
                    },
                    { skipRemote: true }
                  );
                  flashNotice(`Updated details & password for ${editName.trim()}.`);
                  setEditUserModal(null);
                  const fresh = await pullRemoteState(db.settings);
                  if (fresh) onUpdateDb(fresh, { skipRemote: true });
                } finally {
                  setSavingEditUser(false);
                }
              }}
              className="bg-[#180534] border border-[#FDE68A]/40 w-full max-w-md rounded-3xl p-6 space-y-4 shadow-2xl"
            >
              <h3 className="font-display font-bold text-lg text-[#FDE68A]">
                Edit User Details · {editUserModal.name}
              </h3>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#FDE68A] mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl royal-gaming-input text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#FDE68A] mb-1">Phone Number</label>
                  <input
                    type="text"
                    required
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl royal-gaming-input font-mono text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#FDE68A] mb-1">Invite Code</label>
                    <input
                      type="text"
                      required
                      value={editRefCode}
                      onChange={(e) => setEditRefCode(e.target.value.toUpperCase())}
                      className="w-full h-10 px-3 rounded-xl royal-gaming-input font-mono text-sm uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#FDE68A] mb-1">Upline Code</label>
                    <input
                      type="text"
                      value={editReferredBy}
                      onChange={(e) => setEditReferredBy(e.target.value.toUpperCase())}
                      placeholder="None"
                      className="w-full h-10 px-3 rounded-xl royal-gaming-input font-mono text-sm uppercase"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editIsLeader}
                    onChange={(e) => setEditIsLeader(e.target.checked)}
                  />
                  <span>Team Leader Role</span>
                </label>

                <div>
                  <label className="block text-xs font-semibold text-[#FDE68A] mb-1">New Password (leave blank to keep current)</label>
                  <input
                    type="text"
                    value={editPassword}
                    onChange={(e) => setEditPassword(e.target.value)}
                    placeholder="Enter new password (optional)"
                    className="w-full h-10 px-3 rounded-xl royal-gaming-input text-sm"
                  />
                </div>
              </div>

              <div className="flex gap-2 justify-end pt-2">
                <button
                  type="button"
                  disabled={savingEditUser}
                  onClick={() => setEditUserModal(null)}
                  className="px-4 h-10 rounded-xl border border-[#FDE68A]/35 text-xs font-semibold text-purple-100 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEditUser}
                  className="px-5 h-10 rounded-xl royal-btn-gold text-xs font-bold cursor-pointer disabled:opacity-60 flex items-center gap-1.5"
                >
                  {savingEditUser ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-[#20063F]/30 border-t-[#20063F] rounded-full animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    'Save Changes'
                  )}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Screenshot Preview Lightbox */}
      <ImageLightboxModal
        imageUrl={previewLightboxUrl}
        title="Screenshot Preview"
        onClose={() => setPreviewLightboxUrl(null)}
      />
        </div>
      </div>
    </div>
  );
};
