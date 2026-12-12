import { pullSupabaseState, pushSupabaseState } from './supabase';
import type {
  AppDatabase,
  ChatMessage,
  InvestmentPlan,
  PlatformSettings,
  ScreenPreferences,
  User,
  UserPlan,
} from '../types';

const DB_STORAGE_KEY = 'malika_project_db_v3';
const SESSION_STORAGE_KEY = 'malika_project_session_v3';
const SCREEN_PREFS_KEY = 'malika_screen_prefs_v1';
const CHAT_ARCHIVE_PREFIX = 'malika_chat_archive_v3_';
const ADMIN_CHAT_ARCHIVE_KEY = 'malika_admin_chat_archive_v3';

const TWO_HOURS_MS = 120 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Generates a valid RFC4122 UUID so every record inserts cleanly into Supabase uuid columns.
 */
export function generateId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function normalizePhone(phone: string): string {
  return phone.replace(/[\s\-()]/g, '').trim();
}

export function maskPhone(phone: string): string {
  const clean = normalizePhone(phone);
  if (clean.length <= 6) return `${clean.slice(0, 2)}****`;
  return `${clean.slice(0, 4)}****${clean.slice(-3)}`;
}

export function generateReferralCode(name: string): string {
  const base = name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4) || 'MLK';
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${base}${rand}`;
}

export async function hashPassword(password: string): Promise<string> {
  const data = new TextEncoder().encode(`malika_salt::${password}`);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const bytes = Array.from(new Uint8Array(hashBuffer));
    return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let hash = 0;
  for (let i = 0; i < password.length; i += 1) {
    hash = (hash << 5) - hash + password.charCodeAt(i);
    hash |= 0;
  }
  return `h_${Math.abs(hash).toString(16)}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash) return false;
  const computed = await hashPassword(password);
  return computed === storedHash;
}

export function getDefaultSettings(): PlatformSettings {
  return {
    platformName: 'Malika Project',
    imgbbApiKey: '',
    whatsappChannelUrl: 'https://whatsapp.com/channel/',
    whatsappRewardAmount: 50,
    registrationBonus: 0,
    minDeposit: 500,
    minWithdrawal: 300,
    withdrawalTaxPercent: 5,
    withdrawalTaxMode: 'deduct_from_amount',
    taxPaymentMethodName: 'Easypaisa',
    taxPaymentAccountNumber: '03451234567',
    taxPaymentHolderName: 'Malika Finance Desk',
    level1Percent: 10,
    level2Percent: 4,
    level3Percent: 2,
    teamLeader24hTarget: 5000,
    discountEnabled: false,
    discountPercent: 10,
    withdrawalRules: [
      'You must have at least one active investment plan before submitting a withdrawal.',
      'Bind your payout account accurately before placing a withdrawal request.',
      'Withdrawal requests are verified and processed daily by our finance desk.',
      'Upload your received payout screenshot in Proofs to earn an automatic Rs. 1–10 bonus.',
    ],
  };
}

function createCleanInitialDatabase(): AppDatabase {
  return {
    users: [],
    plans: [],
    userPlans: [],
    paymentMethods: [],
    deposits: [],
    withdrawals: [],
    proofs: [],
    whatsappTasks: [],
    transactions: [],
    promoCodes: [],
    chatRelayQueue: [],
    settings: getDefaultSettings(),
  };
}

export function loadDatabase(): AppDatabase {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (!raw) {
      return createCleanInitialDatabase();
    }
    const parsed = JSON.parse(raw) as AppDatabase;
    return {
      ...createCleanInitialDatabase(),
      ...parsed,
      settings: {
        ...getDefaultSettings(),
        ...(parsed.settings || {}),
      },
    };
  } catch {
    return createCleanInitialDatabase();
  }
}

export function saveDatabase(db: AppDatabase, prevDb?: AppDatabase | null): void {
  try {
    localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage quota warning
  }
  void pushSupabaseState(db, prevDb);
}

export async function hydrateDatabaseFromSupabase(): Promise<AppDatabase | null> {
  const remote = await pullSupabaseState(getDefaultSettings());
  if (remote) {
    try {
      localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(remote));
    } catch {
      // Ignore
    }
    return remote;
  }
  return null;
}

export interface SessionState {
  authUserId: string | null;
  impersonatedUserId: string | null;
}

export function loadSession(): SessionState {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return { authUserId: null, impersonatedUserId: null };
    return JSON.parse(raw) as SessionState;
  } catch {
    return { authUserId: null, impersonatedUserId: null };
  }
}

export function saveSession(session: SessionState): void {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore
  }
}

export function getDefaultScreenPreferences(): ScreenPreferences {
  return {
    neonBorders: true,
    highMotion: true,
    glowIntensity: 'ultra',
  };
}

export function loadScreenPreferences(): ScreenPreferences {
  try {
    const raw = localStorage.getItem(SCREEN_PREFS_KEY);
    if (!raw) return getDefaultScreenPreferences();
    return {
      ...getDefaultScreenPreferences(),
      ...(JSON.parse(raw) as Partial<ScreenPreferences>),
    };
  } catch {
    return getDefaultScreenPreferences();
  }
}

export function saveScreenPreferences(prefs: ScreenPreferences): void {
  try {
    localStorage.setItem(SCREEN_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore
  }
}

export function redeemPromoCodeInDb(
  db: AppDatabase,
  userId: string,
  rawCode: string
): { ok: true; db: AppDatabase; rewardAmount: number } | { ok: false; error: string } {
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized) {
    return { ok: false, error: 'Please enter a promo code.' };
  }

  const promoIdx = (db.promoCodes || []).findIndex(
    (p) => p.code.trim().toUpperCase() === normalized
  );
  if (promoIdx === -1) {
    return { ok: false, error: 'Promo code not found or expired.' };
  }

  const promo = db.promoCodes[promoIdx];
  if (!promo.isActive) {
    return { ok: false, error: 'This promo code is currently paused.' };
  }
  if (promo.usedByUserIds.includes(userId)) {
    return { ok: false, error: 'You have already redeemed this promo code.' };
  }
  if (promo.usedByUserIds.length >= promo.maxUses) {
    return { ok: false, error: 'This promo code has reached its maximum usage limit.' };
  }

  const userIdx = db.users.findIndex((u) => u.id === userId);
  if (userIdx === -1) {
    return { ok: false, error: 'User account not found.' };
  }

  const reward = Math.max(0, promo.rewardAmount);
  const nextUsers = [...db.users];
  nextUsers[userIdx] = {
    ...nextUsers[userIdx],
    balance: nextUsers[userIdx].balance + reward,
    totalEarned: nextUsers[userIdx].totalEarned + reward,
    taskRewardEarned: nextUsers[userIdx].taskRewardEarned + reward,
  };

  const nextPromos = [...db.promoCodes];
  nextPromos[promoIdx] = {
    ...promo,
    usedByUserIds: [...promo.usedByUserIds, userId],
  };

  const nextDb: AppDatabase = {
    ...db,
    users: nextUsers,
    promoCodes: nextPromos,
    transactions: [
      {
        id: generateId(),
        userId,
        type: 'promo_reward',
        title: `Promo Code Redeemed (${promo.code})`,
        amount: reward,
        meta: 'Instant Bonus Credit',
        createdAt: new Date().toISOString(),
      },
      ...db.transactions,
    ],
  };

  return { ok: true, db: nextDb, rewardAmount: reward };
}

export function processDuePlanIncomes(db: AppDatabase): { db: AppDatabase; updated: boolean } {
  const nowMs = Date.now();
  let updated = false;
  const users = [...db.users];
  const transactions = [...db.transactions];

  const nextUserPlans = db.userPlans.map((up) => {
    if (up.status !== 'active') return up;

    if (!up.neverExpire && up.expiresAt && new Date(up.expiresAt).getTime() <= nowMs) {
      updated = true;
      return { ...up, status: 'completed' as const };
    }

    let nextPayoutMs = new Date(up.nextPayoutAt).getTime();
    if (nextPayoutMs > nowMs) return up;

    let cyclesEarned = 0;
    let lastPayoutIso = up.lastPayoutAt;

    while (nextPayoutMs <= nowMs) {
      if (!up.neverExpire && up.expiresAt && nextPayoutMs > new Date(up.expiresAt).getTime()) {
        break;
      }
      cyclesEarned += 1;
      lastPayoutIso = new Date(nextPayoutMs).toISOString();
      nextPayoutMs += DAY_MS;
      if (cyclesEarned >= 30) break;
    }

    if (cyclesEarned > 0) {
      updated = true;
      const totalIncome = cyclesEarned * up.dailyProfit;
      const userIdx = users.findIndex((u) => u.id === up.userId);
      if (userIdx !== -1) {
        const usr = users[userIdx];
        users[userIdx] = {
          ...usr,
          balance: usr.balance + totalIncome,
          totalEarned: usr.totalEarned + totalIncome,
        };
        transactions.unshift({
          id: generateId(),
          userId: up.userId,
          type: 'plan_income',
          title: `${up.planName} Daily Income (${cyclesEarned}x)`,
          amount: totalIncome,
          meta: up.neverExpire ? 'Lifetime Plan Cycle' : '24-Hour Automated Payout',
          createdAt: new Date().toISOString(),
        });
      }

      const isNowExpired =
        !up.neverExpire && up.expiresAt && new Date(up.expiresAt).getTime() <= nowMs;

      return {
        ...up,
        totalCyclesPaid: up.totalCyclesPaid + cyclesEarned,
        lastPayoutAt: lastPayoutIso,
        nextPayoutAt: new Date(nextPayoutMs).toISOString(),
        status: isNowExpired ? ('completed' as const) : ('active' as const),
      };
    }

    return up;
  });

  if (updated) {
    return {
      db: { ...db, users, transactions, userPlans: nextUserPlans },
      updated: true,
    };
  }
  return { db, updated: false };
}

export function activateUserPlan(
  db: AppDatabase,
  params: {
    userId: string;
    plan: InvestmentPlan;
    neverExpireOverride?: boolean;
    activatedByAdmin: boolean;
  }
): AppDatabase {
  const { userId, plan, neverExpireOverride, activatedByAdmin } = params;
  const nowMs = Date.now();
  const isLifetime = neverExpireOverride ?? plan.neverExpire;
  const isInstant = plan.firstIncomeMode === 'instant';

  const nextPayoutMs = nowMs + DAY_MS;
  const expiresAt = isLifetime ? null : new Date(nowMs + plan.durationDays * DAY_MS).toISOString();

  const newUserPlan: UserPlan = {
    id: generateId(),
    userId,
    planId: plan.id,
    planName: plan.name,
    investedAmount: plan.price,
    dailyProfit: plan.dailyProfit,
    neverExpire: isLifetime,
    firstIncomeMode: plan.firstIncomeMode,
    activatedAt: new Date(nowMs).toISOString(),
    nextPayoutAt: new Date(nextPayoutMs).toISOString(),
    lastPayoutAt: isInstant ? new Date(nowMs).toISOString() : undefined,
    expiresAt,
    totalCyclesPaid: isInstant ? 1 : 0,
    status: 'active',
    activatedByAdmin,
  };

  const users = [...db.users];
  const transactions = [...db.transactions];

  const targetIdx = users.findIndex((u) => u.id === userId);
  if (targetIdx !== -1) {
    const target = users[targetIdx];
    const instantCredit = isInstant ? plan.dailyProfit : 0;
    users[targetIdx] = {
      ...target,
      totalInvested: target.totalInvested + plan.price,
      balance: target.balance + instantCredit,
      totalEarned: target.totalEarned + instantCredit,
    };

    if (instantCredit > 0) {
      transactions.unshift({
        id: generateId(),
        userId: target.id,
        type: 'plan_income',
        title: `${plan.name} Instant First Income`,
        amount: instantCredit,
        meta: 'Credited on plan activation',
        createdAt: new Date(nowMs).toISOString(),
      });
    }

    const rates = [
      { level: 1, pct: db.settings.level1Percent },
      { level: 2, pct: db.settings.level2Percent },
      { level: 3, pct: db.settings.level3Percent },
    ];

    let currentRefCode = target.referredByCode;
    for (const { level, pct } of rates) {
      if (!currentRefCode) break;
      const uplineIdx = users.findIndex(
        (u) => u.referralCode.toUpperCase() === currentRefCode!.toUpperCase()
      );
      if (uplineIdx === -1) break;

      const upline = users[uplineIdx];
      const commission = Math.round((plan.price * pct) / 100);
      if (commission > 0) {
        users[uplineIdx] = {
          ...upline,
          balance: upline.balance + commission,
          totalEarned: upline.totalEarned + commission,
          referralCommissionEarned: upline.referralCommissionEarned + commission,
        };
        transactions.unshift({
          id: generateId(),
          userId: upline.id,
          type: 'referral_commission',
          title: `Level ${level} Commission (${target.name})`,
          amount: commission,
          meta: `${pct}% of Rs. ${plan.price.toLocaleString()} plan activation`,
          createdAt: new Date(nowMs).toISOString(),
        });
      }
      currentRefCode = upline.referredByCode;
    }
  }

  return {
    ...db,
    users,
    transactions,
    userPlans: [newUserPlan, ...db.userPlans],
  };
}

export function activateAdminDirectPlan(
  db: AppDatabase,
  params: {
    userId: string;
    plan: InvestmentPlan;
    planType: 'user' | 'leader';
    level1Target?: number;
  }
): AppDatabase {
  const { userId, plan, planType, level1Target } = params;
  const nowMs = Date.now();
  const isLeader = planType === 'leader';
  const isInstant = plan.firstIncomeMode === 'instant';

  const nextPayoutMs = nowMs + DAY_MS;
  const expiresAt = plan.neverExpire ? null : new Date(nowMs + plan.durationDays * DAY_MS).toISOString();
  const targetDeadline = isLeader ? new Date(nowMs + 24 * 60 * 60 * 1000).toISOString() : undefined;

  const newUserPlan: UserPlan = {
    id: generateId(),
    userId,
    planId: plan.id,
    planName: plan.name,
    investedAmount: plan.price,
    dailyProfit: plan.dailyProfit,
    neverExpire: plan.neverExpire,
    firstIncomeMode: plan.firstIncomeMode,
    activatedAt: new Date(nowMs).toISOString(),
    nextPayoutAt: new Date(nextPayoutMs).toISOString(),
    lastPayoutAt: isInstant ? new Date(nowMs).toISOString() : undefined,
    expiresAt,
    totalCyclesPaid: isInstant ? 1 : 0,
    status: 'active',
    activatedByAdmin: true,
    isLeaderPlan: isLeader,
    teamLeaderTarget: isLeader ? (level1Target || db.settings.teamLeader24hTarget || 5000) : undefined,
    targetDeadline,
    targetAchieved: false,
  };

  const users = [...db.users];
  const transactions = [...db.transactions];
  const targetIdx = users.findIndex((u) => u.id === userId);

  if (targetIdx !== -1) {
    const target = users[targetIdx];
    const instantCredit = isInstant ? plan.dailyProfit : 0;
    users[targetIdx] = {
      ...target,
      totalInvested: target.totalInvested + plan.price,
      balance: target.balance + instantCredit,
      totalEarned: target.totalEarned + instantCredit,
      isTeamLeader: isLeader ? true : target.isTeamLeader,
    };

    if (instantCredit > 0) {
      transactions.unshift({
        id: generateId(),
        userId: target.id,
        type: 'plan_income',
        title: `${plan.name} Instant First Income`,
        amount: instantCredit,
        meta: isLeader ? 'Admin Direct Leader Plan Activation' : 'Admin Direct User Plan Activation',
        createdAt: new Date(nowMs).toISOString(),
      });
    }

    // CRITICAL: If 'user' selected -> NO commission goes to upline!
    // If 'leader' selected -> also direct activation without normal deposit commission, or set target.
  }

  return {
    ...db,
    users,
    transactions,
    userPlans: [newUserPlan, ...db.userPlans],
  };
}

export function processTeamLeaderTargets(db: AppDatabase): { db: AppDatabase; updated: boolean } {
  const nowMs = Date.now();
  let updated = false;
  const nextUserPlans = db.userPlans.map((up) => {
    if (up.status !== 'active' || !up.isLeaderPlan || !up.targetDeadline || up.targetAchieved) {
      return up;
    }

    const deadlineMs = new Date(up.targetDeadline).getTime();
    const activatedMs = new Date(up.activatedAt).getTime();
    const target = up.teamLeaderTarget || 5000;

    const owner = db.users.find((u) => u.id === up.userId);
    if (!owner) return up;

    const code = owner.referralCode.toUpperCase();
    const level1Users = db.users.filter((u) => u.referredByCode?.toUpperCase() === code);
    const l1Ids = new Set(level1Users.map((u) => u.id));

    // Sum level 1 investments created between activatedAt and deadlineMs
    const l1Volume = db.userPlans
      .filter((p) => {
        if (!l1Ids.has(p.userId)) return false;
        const pTime = new Date(p.activatedAt).getTime();
        return pTime >= activatedMs && pTime <= Math.min(nowMs, deadlineMs);
      })
      .reduce((sum, p) => sum + p.investedAmount, 0);

    if (l1Volume >= target) {
      updated = true;
      return { ...up, targetAchieved: true };
    }

    if (nowMs > deadlineMs) {
      // 24 hours passed without reaching target -> automatically expire plan!
      updated = true;
      return { ...up, status: 'expired' as const };
    }

    return up;
  });

  if (updated) {
    return {
      db: { ...db, userPlans: nextUserPlans },
      updated: true,
    };
  }
  return { db, updated: false };
}

export interface DownlineLevelData {
  level1: User[];
  level2: User[];
  level3: User[];
  level1Volume: number;
  level2Volume: number;
  level3Volume: number;
  level1Volume24h: number;
  totalTeamVolume: number;
  totalDepositedMembers: number;
}

export function getTeamDownline(db: AppDatabase, user: User): DownlineLevelData {
  const code = user.referralCode.toUpperCase();
  const level1 = db.users.filter((u) => u.referredByCode?.toUpperCase() === code);
  const l1Codes = new Set(level1.map((u) => u.referralCode.toUpperCase()));

  const level2 = db.users.filter(
    (u) => u.referredByCode && l1Codes.has(u.referredByCode.toUpperCase())
  );
  const l2Codes = new Set(level2.map((u) => u.referralCode.toUpperCase()));

  const level3 = db.users.filter(
    (u) => u.referredByCode && l2Codes.has(u.referredByCode.toUpperCase())
  );

  const sumInvested = (list: User[]) => list.reduce((acc, item) => acc + item.totalInvested, 0);
  const level1Volume = sumInvested(level1);
  const level2Volume = sumInvested(level2);
  const level3Volume = sumInvested(level3);

  const cutoff24h = Date.now() - DAY_MS;
  const l1Ids = new Set(level1.map((u) => u.id));
  const level1Volume24h = db.userPlans
    .filter((up) => l1Ids.has(up.userId) && new Date(up.activatedAt).getTime() >= cutoff24h)
    .reduce((acc, up) => acc + up.investedAmount, 0);

  const allDownline = [...level1, ...level2, ...level3];
  const totalDepositedMembers = allDownline.filter((u) => u.totalInvested > 0).length;

  return {
    level1,
    level2,
    level3,
    level1Volume,
    level2Volume,
    level3Volume,
    level1Volume24h,
    totalTeamVolume: level1Volume + level2Volume + level3Volume,
    totalDepositedMembers,
  };
}

export function loadUserChatArchive(userId: string): ChatMessage[] {
  try {
    const raw = localStorage.getItem(`${CHAT_ARCHIVE_PREFIX}${userId}`);
    return raw ? (JSON.parse(raw) as ChatMessage[]) : [];
  } catch {
    return [];
  }
}

export function saveUserChatArchive(userId: string, messages: ChatMessage[]): void {
  try {
    localStorage.setItem(`${CHAT_ARCHIVE_PREFIX}${userId}`, JSON.stringify(messages));
  } catch {
    // Ignore
  }
}

export function loadAdminChatArchive(): Record<string, ChatMessage[]> {
  try {
    const raw = localStorage.getItem(ADMIN_CHAT_ARCHIVE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, ChatMessage[]>) : {};
  } catch {
    return {};
  }
}

export function saveAdminChatArchive(map: Record<string, ChatMessage[]>): void {
  try {
    localStorage.setItem(ADMIN_CHAT_ARCHIVE_KEY, JSON.stringify(map));
  } catch {
    // Ignore
  }
}

export function purgeExpiredRelayMessages(db: AppDatabase): { db: AppDatabase; purged: boolean } {
  const cutoff = Date.now() - TWO_HOURS_MS;
  const filtered = db.chatRelayQueue.filter(
    (msg) => new Date(msg.createdAt).getTime() >= cutoff
  );
  if (filtered.length === db.chatRelayQueue.length) {
    return { db, purged: false };
  }
  return {
    db: { ...db, chatRelayQueue: filtered },
    purged: true,
  };
}

export function consumeRelayMessagesForUser(
  db: AppDatabase,
  userId: string
): { db: AppDatabase; archive: ChatMessage[]; newlyReceived: ChatMessage[] } {
  const existing = loadUserChatArchive(userId);
  const existingIds = new Set(existing.map((m) => m.id));

  const incomingFromAdmin = db.chatRelayQueue.filter(
    (m) => m.threadUserId === userId && m.senderRole === 'admin'
  );

  const newlyReceived = incomingFromAdmin.filter((m) => !existingIds.has(m.id));
  const merged = [...existing, ...newlyReceived].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  if (newlyReceived.length > 0) {
    saveUserChatArchive(userId, merged);
  }

  const remainingQueue = db.chatRelayQueue.filter(
    (m) => !(m.threadUserId === userId && m.senderRole === 'admin')
  );

  return {
    db:
      remainingQueue.length !== db.chatRelayQueue.length
        ? { ...db, chatRelayQueue: remainingQueue }
        : db,
    archive: merged,
    newlyReceived,
  };
}

export function consumeRelayMessagesForAdmin(
  db: AppDatabase,
  threadUserId: string
): { db: AppDatabase; archiveMap: Record<string, ChatMessage[]>; newlyReceived: ChatMessage[] } {
  const archiveMap = loadAdminChatArchive();
  const threadExisting = archiveMap[threadUserId] || [];
  const existingIds = new Set(threadExisting.map((m) => m.id));

  const incomingFromUser = db.chatRelayQueue.filter(
    (m) => m.threadUserId === threadUserId && m.senderRole === 'user'
  );

  const newlyReceived = incomingFromUser.filter((m) => !existingIds.has(m.id));
  const merged = [...threadExisting, ...newlyReceived].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  if (newlyReceived.length > 0) {
    archiveMap[threadUserId] = merged;
    saveAdminChatArchive(archiveMap);
  }

  const remainingQueue = db.chatRelayQueue.filter(
    (m) => !(m.threadUserId === threadUserId && m.senderRole === 'user')
  );

  return {
    db:
      remainingQueue.length !== db.chatRelayQueue.length
        ? { ...db, chatRelayQueue: remainingQueue }
        : db,
    archiveMap,
    newlyReceived,
  };
}

export function getUnreadCountForUser(db: AppDatabase, userId: string): number {
  return db.chatRelayQueue.filter((m) => m.threadUserId === userId && m.senderRole === 'admin')
    .length;
}

export function getUnreadCountForAdmin(db: AppDatabase): number {
  return db.chatRelayQueue.filter((m) => m.senderRole === 'user').length;
}
