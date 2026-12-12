import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AI_ICONS } from '../lib/assets';
import { getCachedAssetSrc } from '../lib/assetCache';
import { sanitizeUrl, uploadImageToImgBB } from '../lib/imgbb';
import {
  activateAdminDirectPlan,
  activateUserPlan,
  consumeRelayMessagesForAdmin,
  generateId,
  getTeamDownline,
  getUnreadCountForAdmin,
  loadAdminChatArchive,
  normalizePhone,
  saveAdminChatArchive,
} from '../lib/store';
import {
  deleteProofFromSupabase,
  getSupabaseDiagnostics,
  isSupabaseConfigured,
  sendChatMessageDirectly,
} from '../lib/supabase';
import type {
  AppDatabase,
  ChatMessage,
  FirstIncomeMode,
  InvestmentPlan,
  PaymentMethod,
  PlatformSettings,
  PromoCode,
  User,
} from '../types';
import { MalikaLogoImage, PaymentMethodBrandIcon, RoyalSvg } from './RoyalIcons';
import { showToast } from './ToastPortal';

interface AdminPanelProps {
  db: AppDatabase;
  adminUser: User;
  onUpdateDb: (next: AppDatabase) => void;
  onImpersonateUser: (userId: string) => void;
  onExitAdmin: () => void;
}

type AdminSection =
  | 'overview'
  | 'deposits'
  | 'withdrawals'
  | 'screenshots'
  | 'plans'
  | 'active_plans'
  | 'promos'
  | 'methods'
  | 'users'
  | 'chat'
  | 'settings';

const SUPABASE_GRANT_SQL = `grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter table public.malika_app_state enable row level security;
drop policy if exists "Allow app state read/write" on public.malika_app_state;
create policy "Allow app state read/write" on public.malika_app_state for all to anon, authenticated, service_role using (true) with check (true);`;

export const AdminPanel: React.FC<AdminPanelProps> = ({
  db,
  adminUser,
  onUpdateDb,
  onImpersonateUser,
  onExitAdmin,
}) => {
  const [section, setSection] = useState<AdminSection>('overview');
  const [notice, setNotice] = useState('');
  const [copiedSql, setCopiedSql] = useState(false);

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
  const [pmLogo, setPmLogo] = useState<string>(AI_ICONS.recharge);
  const [pmAvailable, setPmAvailable] = useState(true);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const [proofRewards, setProofRewards] = useState<Record<string, number>>({});
  const [deletingProofId, setDeletingProofId] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [inspectedUser, setInspectedUser] = useState<User | null>(null);
  const [balanceAdjustUser, setBalanceAdjustUser] = useState<User | null>(null);
  const [balanceAdjustAmount, setBalanceAdjustAmount] = useState('');
  const [previewLightboxUrl, setPreviewLightboxUrl] = useState<string | null>(null);
  const [depositTab, setDepositTab] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [withdrawalTab, setWithdrawalTab] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [isSideDrawerOpen, setIsSideDrawerOpen] = useState(false);

  // Active Plans Section state
  const [apPhoneInput, setApPhoneInput] = useState('');
  const [apSelectedPlanId, setApSelectedPlanId] = useState(db.plans[0]?.id || '');
  const [apPlanType, setApPlanType] = useState<'user' | 'leader'>('user');
  const [apLevel1Target, setApLevel1Target] = useState('5000');

  const lookupUserForActivePlan = db.users.find(
    (u) =>
      u.role !== 'admin' &&
      (normalizePhone(u.phone) === normalizePhone(apPhoneInput) || u.phone.includes(apPhoneInput.trim()))
  );

  const handleActivateAdminPlan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupUserForActivePlan) {
      showToast({ type: 'error', title: 'User Not Found', message: 'Please enter a valid registered user phone number.' });
      return;
    }
    const plan = db.plans.find((p) => p.id === apSelectedPlanId);
    if (!plan) {
      showToast({ type: 'error', title: 'Plan Required', message: 'Please select an investment plan.' });
      return;
    }

    const nextDb = activateAdminDirectPlan(db, {
      userId: lookupUserForActivePlan.id,
      plan,
      planType: apPlanType,
      level1Target: apPlanType === 'leader' ? Number(apLevel1Target) || 5000 : undefined,
    });

    onUpdateDb(nextDb);
    flashNotice(
      apPlanType === 'user'
        ? `Activated ${plan.name} for ${lookupUserForActivePlan.name} (No upline commission).`
        : `Activated ${plan.name} (Leader Plan) for ${lookupUserForActivePlan.name}. 24h Target: Rs. ${Number(apLevel1Target || 5000).toLocaleString()}.`
    );
    setApPhoneInput('');
  };

  // Admin Live Chat state
  const [selectedChatUserId, setSelectedChatUserId] = useState<string>(
    db.users.find((u) => u.role === 'user')?.id || ''
  );
  const [adminArchiveMap, setAdminArchiveMap] = useState<Record<string, ChatMessage[]>>(() =>
    loadAdminChatArchive()
  );
  const [chatInput, setChatInput] = useState('');
  const [uploadingChatImg, setUploadingChatImg] = useState(false);
  const lastAdminNotifiedIdsRef = useRef<Set<string>>(new Set());
  const adminChatScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSettingsForm(db.settings);
    setRulesText(db.settings.withdrawalRules.join('\n'));
  }, [db.settings]);

  const diagnostics = getSupabaseDiagnostics();
  const pendingDeposits = db.deposits.filter((d) => d.status === 'pending');
  const pendingWithdrawals = db.withdrawals.filter((w) => w.status === 'pending');
  const pendingWhatsapp = db.whatsappTasks.filter((t) => t.status === 'pending');
  const pendingProofs = db.proofs.filter((p) => p.status === 'pending');
  const unreadChatCount = getUnreadCountForAdmin(db);
  const promoCodes = db.promoCodes || [];

  useEffect(() => {
    const incoming = db.chatRelayQueue.filter((m) => m.senderRole === 'user');
    if (incoming.length === 0) return;
    const latest = incoming[incoming.length - 1];
    if (
      !(section === 'chat' && selectedChatUserId === latest.threadUserId) &&
      !lastAdminNotifiedIdsRef.current.has(latest.id)
    ) {
      lastAdminNotifiedIdsRef.current.add(latest.id);
      showToast({
        type: 'chat',
        title: `${latest.senderName} · Live Chat Message`,
        message: latest.text || 'Sent a photo',
        actionLabel: 'Reply',
        onAction: () => {
          setSelectedChatUserId(latest.threadUserId);
          setSection('chat');
        },
        durationMs: 5500,
      });
    }
  }, [db.chatRelayQueue, section, selectedChatUserId]);

  useEffect(() => {
    if (section !== 'chat' || !selectedChatUserId) return;
    const { db: nextDb, archiveMap, newlyReceived } = consumeRelayMessagesForAdmin(
      db,
      selectedChatUserId
    );
    setAdminArchiveMap(archiveMap);
    if (newlyReceived.length > 0 || nextDb !== db) {
      onUpdateDb(nextDb);
    }
  }, [section, selectedChatUserId, db, onUpdateDb]);

  useEffect(() => {
    if (section !== 'chat' || !adminChatScrollRef.current) return;
    adminChatScrollRef.current.scrollTop = adminChatScrollRef.current.scrollHeight;
  }, [section, selectedChatUserId, adminArchiveMap]);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    showToast({ type: 'success', title: 'Admin Action', message: msg });
    window.setTimeout(() => setNotice(''), 4000);
  };

  const handleReviewDeposit = (depositId: string, approve: boolean) => {
    const dep = db.deposits.find((d) => d.id === depositId);
    if (!dep || dep.status !== 'pending') return;

    let nextDb: AppDatabase = {
      ...db,
      deposits: db.deposits.map((d) =>
        d.id === depositId
          ? {
              ...d,
              status: approve ? 'approved' : 'rejected',
              reviewedAt: new Date().toISOString(),
            }
          : d
      ),
    };

    if (approve) {
      const plan = db.plans.find((p) => p.id === dep.planId);
      if (plan) {
        nextDb = activateUserPlan(nextDb, {
          userId: dep.userId,
          plan,
          activatedByAdmin: false,
        });
      }
      nextDb = {
        ...nextDb,
        transactions: [
          {
            id: generateId(),
            userId: dep.userId,
            type: 'deposit',
            title: `Deposit Approved (${dep.planName})`,
            amount: dep.amount,
            meta: `${dep.methodName} · Plan Activated`,
            createdAt: new Date().toISOString(),
          },
          ...nextDb.transactions,
        ],
      };
      flashNotice(`Approved deposit for ${dep.userName} & activated ${dep.planName}.`);
    } else {
      flashNotice(`Rejected deposit for ${dep.userName}.`);
    }

    onUpdateDb(nextDb);
  };

  const handleReviewWithdrawal = (wdId: string, approve: boolean) => {
    const wd = db.withdrawals.find((w) => w.id === wdId);
    if (!wd || wd.status !== 'pending') return;

    const isModeB = wd.taxMode === 'pay_first';

    const nextWithdrawals = db.withdrawals.map((w) =>
      w.id === wdId
        ? {
            ...w,
            status: approve ? ('approved' as const) : ('rejected' as const),
            reviewedAt: new Date().toISOString(),
          }
        : w
    );

    const nextUsers = db.users.map((u) => {
      if (u.id !== wd.userId) return u;
      if (approve) {
        return { ...u, totalWithdrawn: u.totalWithdrawn + wd.grossAmount };
      }
      return { ...u, balance: u.balance + wd.grossAmount };
    });

    const nextTransactions = db.transactions.map((tx) => {
      if (
        tx.userId === wd.userId &&
        tx.type === 'withdrawal' &&
        tx.amount === wd.grossAmount &&
        tx.meta?.startsWith('Pending')
      ) {
        return {
          ...tx,
          meta: `${approve ? 'Approved' : 'Rejected & Refunded'} · ${wd.accountNumber}${
            isModeB ? (approve ? ' · Tax Paid & Verified' : ' · Tax Proof Rejected') : ''
          }`,
        };
      }
      return tx;
    });

    onUpdateDb({
      ...db,
      withdrawals: nextWithdrawals,
      users: nextUsers,
      transactions: nextTransactions,
    });
    flashNotice(
      approve
        ? isModeB
          ? `Withdrawal of Rs. ${wd.grossAmount.toLocaleString()} & Advance Tax proof both APPROVED for ${wd.userName}.`
          : `Withdrawal of Rs. ${wd.netAmount.toLocaleString()} net approved for ${wd.userName}.`
        : isModeB
        ? `Withdrawal & Advance Tax payment both REJECTED. Rs. ${wd.grossAmount.toLocaleString()} refunded to ${wd.userName}.`
        : `Withdrawal rejected and Rs. ${wd.grossAmount.toLocaleString()} refunded to ${wd.userName}.`
    );
  };

  const handleReviewWhatsappTask = (taskId: string, approve: boolean) => {
    const task = db.whatsappTasks.find((t) => t.id === taskId);
    if (!task || task.status !== 'pending') return;

    const nextTasks = db.whatsappTasks.map((t) =>
      t.id === taskId
        ? {
            ...t,
            status: approve ? ('approved' as const) : ('rejected' as const),
            reviewedAt: new Date().toISOString(),
          }
        : t
    );

    const nextUsers = db.users.map((u) => {
      if (u.id !== task.userId) return u;
      if (approve) {
        return {
          ...u,
          whatsappRewardStatus: 'approved' as const,
          balance: u.balance + task.rewardAmount,
          totalEarned: u.totalEarned + task.rewardAmount,
          taskRewardEarned: u.taskRewardEarned + task.rewardAmount,
        };
      }
      return {
        ...u,
        whatsappRewardStatus: 'rejected' as const,
      };
    });

    const nextTransactions = approve
      ? [
          {
            id: generateId(),
            userId: task.userId,
            type: 'whatsapp_reward' as const,
            title: 'WhatsApp Channel Follow Reward',
            amount: task.rewardAmount,
            meta: 'One-time verified task bonus',
            createdAt: new Date().toISOString(),
          },
          ...db.transactions,
        ]
      : db.transactions;

    onUpdateDb({
      ...db,
      whatsappTasks: nextTasks,
      users: nextUsers,
      transactions: nextTransactions,
    });
    flashNotice(
      approve
        ? `Approved WhatsApp task & credited Rs. ${task.rewardAmount} to ${task.userName}.`
        : `Rejected WhatsApp screenshot for ${task.userName}.`
    );
  };

  const handleReviewProof = (proofId: string, approve: boolean) => {
    const prf = db.proofs.find((p) => p.id === proofId);
    if (!prf || prf.status !== 'pending') return;

    const chosenReward =
      proofRewards[proofId] ?? Math.floor(Math.random() * 10) + 1;
    const clampedReward = Math.min(10, Math.max(1, chosenReward));

    const nextProofs = db.proofs.map((p) =>
      p.id === proofId
        ? {
            ...p,
            status: approve ? ('approved' as const) : ('rejected' as const),
            rewardAmount: approve ? clampedReward : 0,
            reviewedAt: new Date().toISOString(),
          }
        : p
    );

    const nextUsers = approve
      ? db.users.map((u) =>
          u.id === prf.userId
            ? {
                ...u,
                balance: u.balance + clampedReward,
                totalEarned: u.totalEarned + clampedReward,
                taskRewardEarned: u.taskRewardEarned + clampedReward,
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
            amount: clampedReward,
            meta: 'Published on Proofs Showcase',
            createdAt: new Date().toISOString(),
          },
          ...db.transactions,
        ]
      : db.transactions;

    onUpdateDb({
      ...db,
      proofs: nextProofs,
      users: nextUsers,
      transactions: nextTransactions,
    });
    flashNotice(
      approve
        ? `Proof accepted & Rs. ${clampedReward} reward credited to ${prf.userName}.`
        : `Proof rejected for ${prf.userName}.`
    );
  };

  const handleDeleteProof = async (proofId: string) => {
    const prf = db.proofs.find((p) => p.id === proofId);
    if (!prf || deletingProofId) return;
    setDeletingProofId(proofId);

    const res = await deleteProofFromSupabase(proofId);
    if (!res.ok) {
      setDeletingProofId(null);
      showToast({
        type: 'error',
        title: 'Delete Failed',
        message: res.error || 'Could not remove proof from database.',
      });
      return;
    }

    onUpdateDb({
      ...db,
      proofs: db.proofs.filter((p) => p.id !== proofId),
    });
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

  const handleSavePlan = (e: React.FormEvent) => {
    e.preventDefault();
    const price = Number(planPrice);
    const dailyProfit = Number(planDaily);
    const durationDays = Number(planDays);
    if (!planName.trim() || price <= 0 || dailyProfit <= 0) return;

    if (editingPlanId) {
      const nextPlans = db.plans.map((p) =>
        p.id === editingPlanId
          ? {
              ...p,
              name: planName.trim(),
              price,
              dailyProfit,
              durationDays: planNeverExpire ? 3650 : Math.max(1, durationDays),
              neverExpire: planNeverExpire,
              firstIncomeMode: planFirstIncome,
              description: planDesc.trim() || p.description,
            }
          : p
      );
      onUpdateDb({ ...db, plans: nextPlans });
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

    onUpdateDb({ ...db, plans: [newPlan, ...db.plans] });
    flashNotice(`Created plan "${newPlan.name}".`);
    resetPlanForm();
  };

  const handleCreatePromo = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = promoCodeInput.trim().toUpperCase().replace(/\s+/g, '');
    const reward = Math.max(1, Math.floor(Number(promoRewardInput)));
    const maxUses = Math.max(1, Math.floor(Number(promoMaxUsesInput)));
    if (!cleanCode || !Number.isFinite(reward) || !Number.isFinite(maxUses)) return;

    if (promoCodes.some((p) => p.code.toUpperCase() === cleanCode)) {
      flashNotice(`Promo code "${cleanCode}" already exists.`);
      return;
    }

    const created: PromoCode = {
      id: generateId(),
      code: cleanCode,
      rewardAmount: reward,
      maxUses,
      usedByUserIds: [],
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    onUpdateDb({ ...db, promoCodes: [created, ...promoCodes] });
    setPromoCodeInput('');
    flashNotice(`Created promo code ${cleanCode} (+Rs. ${reward.toLocaleString()}, max ${maxUses} uses).`);
  };

  const handleDirectActivatePlan = (e: React.FormEvent) => {
    e.preventDefault();
    const targetUser = db.users.find((u) => u.id === directUserId);
    const targetPlan = db.plans.find((p) => p.id === directPlanId);
    if (!targetUser || !targetPlan) return;

    const nextDb = activateUserPlan(db, {
      userId: targetUser.id,
      plan: targetPlan,
      neverExpireOverride: directNeverExpire,
      activatedByAdmin: true,
    });

    onUpdateDb(nextDb);
    flashNotice(
      `Activated ${targetPlan.name} (${
        directNeverExpire ? 'Never Expire' : `${targetPlan.durationDays} Days`
      }) for ${targetUser.name}.`
    );
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const { url } = await uploadImageToImgBB(file, db.settings.imgbbApiKey);
      setPmLogo(url);
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleAddMethod = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pmName.trim() || !pmNumber.trim()) return;
    const newMethod: PaymentMethod = {
      id: generateId(),
      name: pmName.trim(),
      logoUrl: pmLogo || AI_ICONS.recharge,
      accountNumber: pmNumber.trim(),
      holderName: pmHolder.trim(),
      isAvailable: pmAvailable,
      createdAt: new Date().toISOString(),
    };
    onUpdateDb({ ...db, paymentMethods: [newMethod, ...db.paymentMethods] });
    setPmName('');
    setPmNumber('');
    setPmHolder('');
    flashNotice(`Added payment method "${newMethod.name}".`);
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedRules = rulesText
      .split('\n')
      .map((r) => r.trim())
      .filter(Boolean);

    onUpdateDb({
      ...db,
      settings: {
        ...settingsForm,
        withdrawalRules: cleanedRules,
      },
    });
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

    onUpdateDb({
      ...db,
      chatRelayQueue: [...db.chatRelayQueue, msg],
    });
    void sendChatMessageDirectly(msg);
    setChatInput('');
  };

  const handleAdminChatImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingChatImg(true);
    try {
      const { url } = await uploadImageToImgBB(file, db.settings.imgbbApiKey);
      handleAdminSendMessage({ imageUrl: url, text: chatInput.trim() || 'Shared an image' });
    } finally {
      setUploadingChatImg(false);
      e.target.value = '';
    }
  };

  const nonAdminUsers = db.users.filter((u) => u.role !== 'admin');
  const filteredUsers = nonAdminUsers.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) ||
      u.phone.toLowerCase().includes(q) ||
      u.referralCode.toLowerCase().includes(q)
    );
  });

  const navItems: { id: AdminSection; label: string; badge?: number }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'deposits', label: 'Deposits', badge: pendingDeposits.length },
    { id: 'withdrawals', label: 'Withdrawals', badge: pendingWithdrawals.length },
    {
      id: 'screenshots',
      label: 'Screenshots',
      badge: pendingWhatsapp.length + pendingProofs.length,
    },
    { id: 'plans', label: 'Plans' },
    {
      id: 'active_plans',
      label: 'Active Plans',
      badge: db.userPlans.filter((p) => p.isLeaderPlan && p.status === 'active').length,
    },
    { id: 'promos', label: 'Promo Codes', badge: promoCodes.length },
    { id: 'methods', label: 'Payment Methods' },
    { id: 'users', label: 'Users & Leaders' },
    { id: 'chat', label: 'Live Chat', badge: unreadChatCount },
    { id: 'settings', label: 'Settings & API' },
  ];

  const activeThreadMessages = selectedChatUserId
    ? adminArchiveMap[selectedChatUserId] || []
    : [];

  return (
    <div className="min-h-screen bg-[#110122] text-white p-4 sm:p-6 lg:p-8 space-y-6 relative">
      {/* Side Menu Drawer (Hamburger Menu) */}
      <AnimatePresence>
        {isSideDrawerOpen && (
          <div className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-sm flex">
            <motion.div
              initial={{ x: -280, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -280, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="w-72 bg-[#1B0738] border-r border-[#FDE68A]/30 p-5 flex flex-col justify-between h-full shadow-2xl"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-4 border-b border-[#FDE68A]/20">
                  <div className="flex items-center gap-3">
                    <MalikaLogoImage className="w-10 h-10 shrink-0" />
                    <span className="font-display font-bold text-base text-[#FDE68A]">Admin Menu</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsSideDrawerOpen(false)}
                    className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold flex items-center justify-center cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                <nav className="space-y-1.5 overflow-y-auto max-h-[75vh]">
                  {navItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSection(item.id);
                        setIsSideDrawerOpen(false);
                      }}
                      className={`w-full px-4 py-3 rounded-xl text-xs font-bold flex items-center justify-between transition-all cursor-pointer ${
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

              <div className="pt-4 border-t border-[#FDE68A]/20">
                <button
                  type="button"
                  onClick={onExitAdmin}
                  className="w-full h-11 rounded-xl bg-red-600/20 border border-red-400/40 text-red-200 text-xs font-bold hover:bg-red-600/30 cursor-pointer"
                >
                  Back to Main Website
                </button>
              </div>
            </motion.div>
            <div className="flex-1" onClick={() => setIsSideDrawerOpen(false)} />
          </div>
        )}
      </AnimatePresence>

      {/* Full-Screen Admin Header with Hamburger & Back to Main Website button */}
      <div className="royal-velvet-card rounded-3xl p-4 sm:p-6 text-white flex items-center justify-between gap-4 border border-[#FDE68A]/40 shadow-xl">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={() => setIsSideDrawerOpen(true)}
            className="w-11 h-11 rounded-2xl bg-[#280A52] border border-[#FDE68A]/40 text-[#FDE68A] hover:bg-[#340F6A] flex items-center justify-center cursor-pointer shadow-md shrink-0"
            aria-label="Open Admin Menu"
          >
            <svg viewBox="0 0 24 24" fill="none" className="w-6 h-6" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <div className="flex items-center gap-3">
            <MalikaLogoImage className="w-12 h-12 shrink-0 hidden sm:block" />
            <div>
              <h1 className="font-display text-lg sm:text-2xl font-bold text-[#FDE68A]">
                Admin Command Center
              </h1>
              <p className="text-xs text-purple-100 hidden sm:block">
                Full control over deposits, withdrawals, proofs, plans, and platform settings
              </p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onExitAdmin}
          className="h-11 px-5 rounded-xl royal-btn-gold text-xs font-extrabold cursor-pointer whitespace-nowrap shadow-md transition-transform active:scale-95"
        >
          Back to Main Website
        </button>
      </div>

      {/* Supabase Permission Warning Banner if 42501 detected on Supabase DB */}
      {diagnostics.permissionDenied && (
        <div className="rounded-3xl bg-amber-500/15 border border-amber-400/60 p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-sm text-[#FDE68A]">
                Supabase Table Permissions Required (Code 42501)
              </h2>
              <p className="text-xs text-purple-100 mt-0.5">
                Run this SQL once in Supabase SQL Editor if table reads/writes return permission denied:
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(SUPABASE_GRANT_SQL);
                setCopiedSql(true);
                window.setTimeout(() => setCopiedSql(false), 2000);
              }}
              className="px-3.5 py-2 rounded-xl royal-btn-gold text-xs font-bold shrink-0 cursor-pointer"
            >
              {copiedSql ? 'Copied SQL' : 'Copy SQL Fix'}
            </button>
          </div>
          <pre className="p-3 rounded-xl bg-[#160530]/90 border border-[#FDE68A]/35 text-[11px] font-mono text-purple-100 overflow-x-auto">
            {SUPABASE_GRANT_SQL}
          </pre>
        </div>
      )}

      {notice && (
        <div className="p-4 rounded-2xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-100 text-sm font-medium">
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
                .map((dep) => (
                  <div
                    key={dep.id}
                    className="rounded-2xl border border-[#FDE68A]/35 bg-[#1B0738]/75 p-4 flex flex-col md:flex-row gap-4 justify-between items-start md:items-center"
                  >
                    <div className="flex gap-4 items-center">
                      <img
                        src={sanitizeUrl(dep.screenshotUrl)}
                        alt="Deposit proof"
                        referrerPolicy="no-referrer"
                        onClick={() => setPreviewLightboxUrl(dep.screenshotUrl || null)}
                        className="w-20 h-20 rounded-xl object-cover border border-[#FDE68A]/40 bg-black/20 shrink-0 cursor-pointer hover:scale-105 transition-transform"
                        title="Click to zoom receipt"
                      />
                      <div className="space-y-1 text-xs">
                        <p className="font-bold text-sm text-white">
                          {dep.userName} · <span className="font-mono text-[#FDE68A]">{dep.userPhone}</span>
                        </p>
                        <p className="text-purple-100 font-semibold">
                          {dep.planName} · Rs. {dep.amount.toLocaleString()} via {dep.methodName}
                        </p>
                        {dep.transactionNote && (
                          <p className="text-purple-200 font-mono">Note/TID: {dep.transactionNote}</p>
                        )}
                        <p className="text-purple-300/80">
                          {new Date(dep.createdAt).toLocaleString()} · Status:{' '}
                          <span
                            className={`font-bold uppercase ${
                              dep.status === 'approved'
                                ? 'text-emerald-300'
                                : dep.status === 'rejected'
                                ? 'text-red-400'
                                : 'text-[#FDE68A]'
                            }`}
                          >
                            {dep.status}
                          </span>
                        </p>
                      </div>
                    </div>

                    {dep.status === 'pending' && (
                      <div className="flex items-center gap-2 self-end md:self-center">
                        <button
                          type="button"
                          onClick={() => handleReviewDeposit(dep.id, true)}
                          className="px-4 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition-transform active:scale-95 shadow-md"
                        >
                          Approve &amp; Activate
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewDeposit(dep.id, false)}
                          className="px-4 h-10 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer transition-transform active:scale-95 shadow-md"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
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
            <div className="space-y-3">
              {db.withdrawals
                .filter((w) => w.status === withdrawalTab)
                .map((wd) => {
                  const isModeB = wd.taxMode === 'pay_first';
                  return (
                    <div
                      key={wd.id}
                      className="rounded-2xl border border-[#FDE68A]/35 bg-[#1B0738]/75 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <PaymentMethodBrandIcon
                          methodName={wd.methodName}
                          className="w-12 h-12 shrink-0 mt-0.5"
                        />

                        <div className="space-y-1 text-xs min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-bold text-sm text-white">{wd.userName}</p>
                            <span className="font-mono text-purple-300">({wd.userPhone})</span>
                            {isModeB ? (
                              <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-[10px] font-bold text-[#FDE68A]">
                                Mode B · Advance Tax Paid
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-400/40 text-[10px] font-semibold text-purple-200">
                                Mode A · Deduct
                              </span>
                            )}
                          </div>

                          <p className="text-purple-100 font-semibold">
                            {wd.methodName} · <span className="font-mono text-[#FDE68A]">{wd.accountNumber}</span> · Holder: {wd.holderName}
                          </p>

                          <p className="font-mono text-purple-100 tabular-nums">
                            Gross: Rs. {wd.grossAmount.toLocaleString()} · Tax ({wd.taxPercent}%): Rs.{' '}
                            {wd.taxAmount.toLocaleString()} ·{' '}
                            <span className="font-bold text-emerald-300">
                              Net Pay: Rs. {wd.netAmount.toLocaleString()}
                            </span>
                          </p>

                          {isModeB && wd.taxTransactionNote && (
                            <p className="text-[11px] text-amber-200/90 font-mono">
                              Note/TID: {wd.taxTransactionNote}
                            </p>
                          )}

                          <p className="text-purple-300/80">
                            {new Date(wd.createdAt).toLocaleString()} · Status:{' '}
                            <span
                              className={`font-bold uppercase ${
                                wd.status === 'approved'
                                  ? 'text-emerald-300'
                                  : wd.status === 'rejected'
                                  ? 'text-red-400'
                                  : 'text-[#FDE68A]'
                              }`}
                            >
                              {wd.status}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 shrink-0">
                        {isModeB && wd.taxPaymentScreenshotUrl && (
                          <div className="flex items-center gap-2 bg-[#120224] p-1.5 rounded-2xl border border-amber-400/40">
                            <img
                              src={sanitizeUrl(wd.taxPaymentScreenshotUrl)}
                              alt="Tax proof"
                              referrerPolicy="no-referrer"
                              onClick={() => setPreviewLightboxUrl(wd.taxPaymentScreenshotUrl || null)}
                              className="w-14 h-14 rounded-xl object-cover border border-amber-400/50 cursor-pointer hover:scale-105 transition-transform"
                              title="Click to zoom tax screenshot"
                            />
                            <div className="pr-1 text-left">
                              <span className="text-[10px] text-amber-200 font-bold block leading-tight">
                                Tax Proof
                              </span>
                              <span className="font-mono text-[11px] font-bold text-white tabular-nums">
                                Rs. {wd.taxAmount.toLocaleString()}
                              </span>
                            </div>
                          </div>
                        )}

                        {wd.status === 'pending' && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleReviewWithdrawal(wd.id, true)}
                              className="px-4 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition-transform active:scale-95 shadow-md"
                            >
                              {isModeB ? 'Approve Both (Payout & Tax)' : 'Approve Payout'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReviewWithdrawal(wd.id, false)}
                              className="px-4 h-10 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer transition-transform active:scale-95 shadow-md"
                            >
                              {isModeB ? 'Reject Both' : 'Reject & Refund'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* 4. SCREENSHOTS REVIEW */}
      {section === 'screenshots' && (
        <div className="space-y-6">
          <section className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display font-bold text-lg text-[#FDE68A]">
              Free Reward WhatsApp Screenshots ({db.whatsappTasks.length})
            </h2>
            {db.whatsappTasks.length === 0 ? (
              <p className="text-xs text-purple-200/80 py-4">No WhatsApp screenshots submitted yet.</p>
            ) : (
              <div className="space-y-3">
                {db.whatsappTasks.map((task) => (
                  <div
                    key={task.id}
                    className="rounded-2xl border border-[#FDE68A]/35 bg-[#1B0738]/75 p-4 flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center"
                  >
                    <div className="flex items-center gap-4">
                      <img
                        src={sanitizeUrl(task.screenshotUrl)}
                        alt="WhatsApp task screenshot"
                        referrerPolicy="no-referrer"
                        className="w-20 h-20 rounded-xl object-cover border border-[#FDE68A]/40"
                      />
                      <div className="text-xs space-y-1">
                        <p className="font-bold text-sm text-white">
                          {task.userName} ({task.userPhone})
                        </p>
                        <p className="font-mono text-[#FDE68A] font-bold">
                          Reward: Rs. {task.rewardAmount}
                        </p>
                        <p className="text-purple-200 uppercase font-semibold">{task.status}</p>
                      </div>
                    </div>

                    {task.status === 'pending' && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleReviewWhatsappTask(task.id, true)}
                          className="px-4 h-10 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                        >
                          Approve (+Rs. {task.rewardAmount})
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewWhatsappTask(task.id, false)}
                          className="px-4 h-10 rounded-xl bg-red-600 text-white text-xs font-semibold cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display font-bold text-lg text-[#FDE68A]">
              Withdrawal Proofs Showcase Queue ({db.proofs.length})
            </h2>
            {db.proofs.length === 0 ? (
              <p className="text-xs text-purple-200/80 py-4">No withdrawal proofs submitted yet.</p>
            ) : (
              <div className="space-y-3">
                {db.proofs.map((prf) => (
                  <div
                    key={prf.id}
                    className="rounded-2xl border border-[#FDE68A]/35 bg-[#1B0738]/75 p-4 flex flex-col md:flex-row gap-4 justify-between items-start md:items-center"
                  >
                    <div className="flex items-center gap-4">
                      <img
                        src={sanitizeUrl(prf.screenshotUrl)}
                        alt="Withdrawal proof"
                        referrerPolicy="no-referrer"
                        className="w-20 h-20 rounded-xl object-cover border border-[#FDE68A]/40"
                      />
                      <div className="text-xs space-y-1">
                        <p className="font-bold text-sm text-white">{prf.userName}</p>
                        <p className="text-purple-100">{prf.comment}</p>
                        <p className="text-purple-200">
                          Status: <span className="font-bold uppercase text-[#FDE68A]">{prf.status}</span>
                          {prf.status === 'approved' ? ` · Rewarded Rs. ${prf.rewardAmount}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {prf.status === 'pending' && (
                        <>
                          <label className="text-xs text-purple-100 flex items-center gap-1.5">
                            <span>Reward (1-10):</span>
                            <input
                              type="number"
                              min={1}
                              max={10}
                              placeholder="Auto"
                              value={proofRewards[prf.id] ?? ''}
                              onChange={(e) =>
                                setProofRewards({
                                  ...proofRewards,
                                  [prf.id]: Number(e.target.value),
                                })
                              }
                              className="w-16 h-9 px-2 rounded-lg royal-gaming-input font-mono text-xs"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => handleReviewProof(prf.id, true)}
                            className="px-4 h-9 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            Approve &amp; Reward (1–10 PKR)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReviewProof(prf.id, false)}
                            className="px-4 h-9 rounded-xl bg-amber-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            Reject
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDeleteProof(prf.id)}
                        disabled={deletingProofId === prf.id}
                        className="px-4 h-9 rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-300/50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-55"
                      >
                        <RoyalSvg kind="trash" className="w-3.5 h-3.5" />
                        <span>{deletingProofId === prf.id ? 'Deleting...' : 'Delete'}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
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
                  {db.settings.discountEnabled ? 'Discount Active 🎉' : 'Discount Normal'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const nextEnabled = !db.settings.discountEnabled;
                    onUpdateDb({
                      ...db,
                      settings: { ...db.settings, discountEnabled: nextEnabled },
                    });
                    flashNotice(nextEnabled ? 'Festival Discount activated site-wide!' : 'Discount turned off.');
                  }}
                  className={`px-5 py-2.5 rounded-xl font-bold text-xs cursor-pointer transition-all ${
                    db.settings.discountEnabled
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-[0_0_15px_rgba(16,185,129,0.5)]'
                      : 'bg-white/10 hover:bg-white/20 text-purple-200 border border-[#FDE68A]/30'
                  }`}
                >
                  {db.settings.discountEnabled ? 'TURN OFF DISCOUNT' : 'TURN ON DISCOUNT'}
                </button>
              </div>
            </div>

            {db.settings.discountEnabled && (
              <div className="pt-3 border-t border-[#FDE68A]/20 flex items-center gap-4">
                <label className="text-xs font-semibold text-[#FDE68A]">
                  Discount Percentage (%):
                </label>
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={db.settings.discountPercent || 10}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    onUpdateDb({
                      ...db,
                      settings: { ...db.settings, discountPercent: val },
                    });
                  }}
                  className="w-28 h-10 px-3 rounded-xl royal-gaming-input font-mono text-sm text-[#FDE68A] font-bold"
                />
                <span className="text-xs text-purple-300">
                  All plan prices discounted by {db.settings.discountPercent || 10}% site-wide.
                </span>
              </div>
            )}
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
                        onClick={() =>
                          onUpdateDb({
                            ...db,
                            plans: db.plans.map((item) =>
                              item.id === p.id ? { ...item, isActive: !item.isActive } : item
                            ),
                          })
                        }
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
                        onClick={() =>
                          onUpdateDb({
                            ...db,
                            plans: db.plans.filter((item) => item.id !== p.id),
                          })
                        }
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
            <div>
              <h2 className="font-display font-bold text-lg text-[#FDE68A]">
                Direct Plan Activation (User vs Leader)
              </h2>
              <p className="text-xs text-purple-200 mt-0.5">
                Search user by phone number, select a plan, and choose User (no commission) or Leader (24h target cron).
              </p>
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
                      Activates plan immediately. No upline referral commission is paid out.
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
                          onClick={() => {
                            onUpdateDb({
                              ...db,
                              userPlans: db.userPlans.filter((item) => item.id !== up.id),
                            });
                            flashNotice('Removed user plan record.');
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
                      onClick={() =>
                        onUpdateDb({
                          ...db,
                          promoCodes: promoCodes.map((item) =>
                            item.id === promo.id ? { ...item, isActive: !item.isActive } : item
                          ),
                        })
                      }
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
                      onClick={() =>
                        onUpdateDb({
                          ...db,
                          promoCodes: promoCodes.filter((item) => item.id !== promo.id),
                        })
                      }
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
                <RoyalSvg kind="upload" className="w-4 h-4" />
                <span>{uploadingLogo ? 'Uploading...' : 'Upload Logo'}</span>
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
                    <img
                      src={getCachedAssetSrc(sanitizeUrl(m.logoUrl))}
                      alt={m.name}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-xl object-cover border border-[#FDE68A]/45"
                    />
                    <div className="text-xs">
                      <p className="font-bold text-sm text-white">{m.name}</p>
                      <p className="text-purple-200/85 tabular-nums">
                        No: <span className="font-mono text-[#FDE68A]">{m.accountNumber}</span> ·{' '}
                        {m.holderName ? `Holder: ${m.holderName}` : 'Holder Hidden'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateDb({
                          ...db,
                          paymentMethods: db.paymentMethods.map((item) =>
                            item.id === m.id
                              ? { ...item, isAvailable: !item.isAvailable }
                              : item
                          ),
                        })
                      }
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
                      onClick={() =>
                        onUpdateDb({
                          ...db,
                          paymentMethods: db.paymentMethods.filter((item) => item.id !== m.id),
                        })
                      }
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

      {/* 8. USERS & TEAM LEADERS */}
      {section === 'users' && (
        <div className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display font-bold text-lg text-[#FDE68A]">
              Users &amp; Team Leaders ({filteredUsers.length})
            </h2>
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search name, phone, or referral code..."
              className="h-10 px-3.5 rounded-xl royal-gaming-input text-sm sm:w-72"
            />
          </div>

          {filteredUsers.length === 0 ? (
            <p className="text-xs text-purple-200/80 py-6 text-center">
              No registered users found yet.
            </p>
          ) : (
            <div className="space-y-3">
              {filteredUsers.map((u) => {
                const team = getTeamDownline(db, u);
                return (
                  <div
                    key={u.id}
                    className="rounded-2xl border border-[#FDE68A]/30 bg-[#1B0738]/75 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-white">{u.name}</span>
                        {u.isTeamLeader && (
                          <span className="text-[11px] font-bold text-[#FDE68A]">
                            · Team Leader
                          </span>
                        )}
                      </div>
                      <p className="text-purple-200/90 tabular-nums">
                        Phone: <span className="font-mono text-white">{u.phone}</span> · Code:{' '}
                        <span className="font-mono font-semibold text-[#FDE68A]">{u.referralCode}</span> · Balance:{' '}
                        <span className="font-mono font-bold text-emerald-300">
                          Rs. {u.balance.toLocaleString()}
                        </span>
                      </p>
                      <p className="font-mono text-[11px] text-purple-200 tabular-nums">
                        L1 Inv: Rs. {team.level1Volume.toLocaleString()} ({team.level1.length}) ·
                        L2 Inv: Rs. {team.level2Volume.toLocaleString()} ({team.level2.length}) ·
                        L3 Inv: Rs. {team.level3Volume.toLocaleString()} ({team.level3.length}) ·
                        Comm: Rs. {u.referralCommissionEarned.toLocaleString()}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setInspectedUser(u)}
                        className="px-3 py-2 rounded-xl border border-[#FDE68A]/35 bg-white/10 font-semibold text-white cursor-pointer hover:bg-white/20"
                      >
                        Team Details
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateDb({
                            ...db,
                            users: db.users.map((item) =>
                              item.id === u.id
                                ? { ...item, isTeamLeader: !item.isTeamLeader }
                                : item
                            ),
                          })
                        }
                        className="px-3 py-2 rounded-xl border border-amber-400/45 bg-amber-500/20 font-semibold text-[#FDE68A] cursor-pointer"
                      >
                        {u.isTeamLeader ? 'Unset Leader' : 'Make Leader'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBalanceAdjustUser(u);
                          setBalanceAdjustAmount(String(u.balance));
                        }}
                        className="px-3 py-2 rounded-xl border border-[#FDE68A]/35 bg-white/10 font-semibold text-white cursor-pointer hover:bg-white/20"
                      >
                        Edit Balance
                      </button>
                      <button
                        type="button"
                        onClick={() => onImpersonateUser(u.id)}
                        className="px-3.5 py-2 rounded-xl royal-btn-glow text-white font-semibold cursor-pointer"
                      >
                        Login as User
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 9. ADMIN LIVE CHAT INBOX */}
      {section === 'chat' && (
        <div className="royal-glass-card rounded-3xl overflow-hidden grid md:grid-cols-12 h-[600px]">
          <div className="md:col-span-4 border-r border-[#FDE68A]/20 bg-[#180632]/80 overflow-y-auto divide-y divide-[#FDE68A]/10">
            {nonAdminUsers.length === 0 ? (
              <p className="p-4 text-xs text-purple-200/80">No users registered yet.</p>
            ) : (
              nonAdminUsers.map((u) => {
                const unread = db.chatRelayQueue.filter(
                  (m) => m.threadUserId === u.id && m.senderRole === 'user'
                ).length;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setSelectedChatUserId(u.id)}
                    className={`w-full px-4 py-3.5 flex items-center justify-between text-left cursor-pointer transition-colors ${
                      selectedChatUserId === u.id ? 'bg-[#461384]/80' : 'hover:bg-white/5'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate">{u.name}</p>
                      <p className="text-xs text-purple-200 font-mono tabular-nums">{u.phone}</p>
                    </div>
                    {unread > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-mono font-bold">
                        {unread}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          <div className="md:col-span-8 flex flex-col h-full overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#FDE68A]/20 bg-[#230847]/80 flex items-center justify-between shrink-0">
              <div>
                <p className="font-display font-bold text-sm text-[#FDE68A]">
                  {db.users.find((u) => u.id === selectedChatUserId)?.name || 'Select User'}
                </p>
                <p className="text-[11px] text-purple-200">
                  Direct Investor Concierge Thread
                </p>
              </div>
            </div>

            <div
              ref={adminChatScrollRef}
              className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#15042C]/65 chat-scroll-anchor"
            >
              {activeThreadMessages.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-purple-200/80">
                  No messages in this conversation yet.
                </div>
              ) : (
                activeThreadMessages.map((m) => {
                  const isMine = m.senderRole === 'admin';
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm space-y-2 ${
                          isMine
                            ? 'royal-btn-glow text-white rounded-br-sm'
                            : 'bg-[#2B0C59]/90 border border-[#FDE68A]/40 text-white rounded-bl-sm'
                        }`}
                      >
                        {m.imageUrl && (
                          <img
                            src={sanitizeUrl(m.imageUrl)}
                            alt="Attachment"
                            referrerPolicy="no-referrer"
                            className="max-h-48 rounded-xl object-contain"
                          />
                        )}
                        {m.text && <p className="break-words">{m.text}</p>}
                      </div>
                      <span className="text-[10px] text-purple-300/80 mt-1 tabular-nums">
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

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAdminSendMessage({ text: chatInput });
              }}
              className="p-3 border-t border-[#FDE68A]/20 bg-[#230847]/85 flex items-center gap-2 shrink-0"
            >
              <label className="w-10 h-10 rounded-xl bg-[#1B0738] border border-[#FDE68A]/35 text-[#FDE68A] flex items-center justify-center cursor-pointer shrink-0">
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
                placeholder={uploadingChatImg ? 'Uploading image...' : 'Reply to investor...'}
                className="flex-1 h-10 px-3.5 rounded-xl royal-gaming-input text-sm"
              />
              <button
                type="submit"
                disabled={!chatInput.trim()}
                className="w-10 h-10 rounded-xl royal-btn-gold flex items-center justify-center disabled:opacity-50 cursor-pointer shrink-0"
                aria-label="Send reply"
              >
                <RoyalSvg kind="send" className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 10. SETTINGS & MEDIA HOSTING KEY */}
      {section === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-lg text-[#FDE68A]">
                Platform Rules, Media Key &amp; Commission Settings
              </h2>
              <p className="text-xs text-purple-200/85">
                Supabase Endpoint: {isSupabaseConfigured ? 'https://caxiznokgxapssxcwomt.supabase.co' : 'Not Configured'}{' '}
                · {diagnostics.connected ? 'Cloud Sync Active' : diagnostics.permissionDenied ? 'Needs GRANT SQL (see banner)' : 'Sync Ready'}
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-semibold text-[#FDE68A] mb-1">
                Image Hosting API Key (Used for payment receipts, logos, proofs &amp; chat images)
              </label>
              <input
                type="text"
                value={settingsForm.imgbbApiKey}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, imgbbApiKey: e.target.value })
                }
                placeholder="Paste your cloud image hosting API key"
                className="w-full h-11 px-3.5 rounded-xl royal-gaming-input font-mono text-sm"
              />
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
                  onClick={() =>
                    setSettingsForm({ ...settingsForm, withdrawalTaxMode: 'deduct_from_amount' })
                  }
                  className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2 cursor-pointer transition-all ${
                    settingsForm.withdrawalTaxMode === 'deduct_from_amount'
                      ? 'bg-amber-400/15 border-amber-300 text-white shadow-[0_0_12px_rgba(253,230,138,0.25)]'
                      : 'bg-[#1C0637]/70 border-[#FDE68A]/25 text-purple-200 hover:bg-[#250849]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[#FDE68A]">Mode A: Deduct from User's Amount</span>
                    <input
                      type="radio"
                      name="withdrawalTaxMode"
                      checked={settingsForm.withdrawalTaxMode === 'deduct_from_amount'}
                      onChange={() =>
                        setSettingsForm({
                          ...settingsForm,
                          withdrawalTaxMode: 'deduct_from_amount',
                        })
                      }
                      className="accent-amber-400"
                    />
                  </div>
                  <p className="text-[11px] text-purple-100/90 leading-relaxed">
                    Tax is deducted silently from user’s requested amount. User does not see tax while requesting, only sees it later in Transaction History.
                  </p>
                </label>

                <label
                  onClick={() =>
                    setSettingsForm({ ...settingsForm, withdrawalTaxMode: 'pay_first' })
                  }
                  className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2 cursor-pointer transition-all ${
                    settingsForm.withdrawalTaxMode === 'pay_first'
                      ? 'bg-amber-400/15 border-amber-300 text-white shadow-[0_0_12px_rgba(253,230,138,0.25)]'
                      : 'bg-[#1C0637]/70 border-[#FDE68A]/25 text-purple-200 hover:bg-[#250849]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[#FDE68A]">Mode B: User Must Pay Tax First</span>
                    <input
                      type="radio"
                      name="withdrawalTaxMode"
                      checked={settingsForm.withdrawalTaxMode === 'pay_first'}
                      onChange={() =>
                        setSettingsForm({
                          ...settingsForm,
                          withdrawalTaxMode: 'pay_first',
                        })
                      }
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
      {inspectedUser && (() => {
        const team = getTeamDownline(db, inspectedUser);
        return (
          <div className="fixed inset-0 z-50 bg-[#120426]/80 backdrop-blur-md flex items-center justify-center p-4">
            <div className="royal-glass-card w-full max-w-2xl rounded-3xl overflow-hidden max-h-[90vh] flex flex-col">
              <div className="px-6 py-4 royal-velvet-card text-white flex items-center justify-between">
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
                        {grp.list.map((m) => (
                          <div key={m.id} className="px-4 py-2.5 flex justify-between gap-2">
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
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Balance Edit Modal */}
      {balanceAdjustUser && (
        <div className="fixed inset-0 z-50 bg-[#120426]/80 backdrop-blur-md flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const nextBal = Math.max(0, Number(balanceAdjustAmount));
              if (!Number.isFinite(nextBal)) return;
              onUpdateDb({
                ...db,
                users: db.users.map((u) =>
                  u.id === balanceAdjustUser.id ? { ...u, balance: nextBal } : u
                ),
              });
              setBalanceAdjustUser(null);
              flashNotice(`Updated balance for ${balanceAdjustUser.name}.`);
            }}
            className="royal-glass-card w-full max-w-sm rounded-3xl p-6 space-y-4 shadow-2xl"
          >
            <h3 className="font-display font-bold text-lg text-[#FDE68A]">
              Edit Balance · {balanceAdjustUser.name}
            </h3>
            <input
              type="number"
              required
              value={balanceAdjustAmount}
              onChange={(e) => setBalanceAdjustAmount(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl royal-gaming-input font-mono text-base font-bold"
            />
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setBalanceAdjustUser(null)}
                className="px-4 h-10 rounded-xl border border-[#FDE68A]/35 text-xs font-semibold text-purple-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 h-10 rounded-xl royal-btn-gold text-xs font-bold cursor-pointer"
              >
                Save Balance
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Screenshot Preview Lightbox */}
      {previewLightboxUrl && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md"
          onClick={() => setPreviewLightboxUrl(null)}
        >
          <div
            className="relative max-w-2xl max-h-[90vh] p-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewLightboxUrl(null)}
              className="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-white/20 text-white font-bold flex items-center justify-center hover:bg-white/40 cursor-pointer"
            >
              ✕
            </button>
            <img
              src={sanitizeUrl(previewLightboxUrl)}
              alt="Screenshot Preview"
              referrerPolicy="no-referrer"
              className="max-h-[85vh] max-w-full rounded-2xl object-contain border border-[#FDE68A]/50 shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
};
