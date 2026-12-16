import {
  DEFAULT_POSTER_IMAGE_PATH,
  FREE_REWARD_ICON_PATH,
} from './assets';
import { syncDynamicImageCaches, syncPosterAssetCache } from './assetCache';
import { pullRemoteState, pushRemoteState } from './api';
import type {
  AppDatabase,
  ChatMessage,
  InvestmentPlan,
  PlatformSettings,
  ScreenPreferences,
  User,
  UserPlan,
  WithdrawalProof,
} from '../types';

const LEGACY_DB_STORAGE_KEY = 'malika_project_db_v3';
const LEGACY_CHAT_ARCHIVE_PREFIX = 'malika_chat_archive_v3_';
const LEGACY_ADMIN_CHAT_ARCHIVE_KEY = 'malika_admin_chat_archive_v3';

const SESSION_STORAGE_KEY = 'malika_project_session_v3';
const SCREEN_PREFS_KEY = 'malika_screen_prefs_v1';

// Strict Whitelisted Selective LocalStorage Keys (NO balances, NO passwords, NO tokens, NO full transactions)
export const CACHE_USER_PROFILE_KEY = 'malika_cache_user_profile_v1';
export const CACHE_PLANS_KEY = 'malika_cache_plans_v1';
export const CACHE_ACTIVE_PLANS_KEY = 'malika_cache_active_plans_v1';
export const CACHE_POSTER_KEY = 'malika_cache_poster_v1';
export const CACHE_PAYMENT_LOGOS_KEY = 'malika_cache_payment_logos_v1';
export const CACHE_PROOF_THUMBS_KEY = 'malika_cache_proof_thumbs_v1';

interface CachedUserProfile {
  id: string;
  name: string;
  role: 'user' | 'admin';
  isTeamLeader: boolean;
  referralCode: string;
  whatsappRewardStatus: User['whatsappRewardStatus'];
}

interface CachedPlansSnapshot {
  plans: InvestmentPlan[];
  discountEnabled: boolean;
  discountPercent: number;
  minDeposit: number;
  updatedAt: string;
}

interface CachedActivePlansSnapshot {
  userId: string;
  activePlans: UserPlan[];
  updatedAt: string;
}

interface CachedPosterSnapshot {
  url: string;
  updatedAt: string;
}

interface CachedPaymentLogo {
  id: string;
  name: string;
  logoUrl: string;
  isAvailable: boolean;
}

interface CachedProofThumbnail {
  id: string;
  userId: string;
  userName: string;
  screenshotUrl: string;
  comment: string;
  rewardAmount: number;
  status: 'approved';
  createdAt: string;
}

const TWO_HOURS_MS = 120 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Generates a valid RFC4122 UUID so every record inserts cleanly into MySQL primary keys.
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

export function getDefaultSettings(): PlatformSettings {
  return {
    platformName: 'Malika Project',
    imgbbConfigured: false,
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
    planListPosterUrl: DEFAULT_POSTER_IMAGE_PATH,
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

function safeReadJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJsonIfChanged(key: string, payload: unknown, signatureOverride?: string): boolean {
  try {
    const nextSig = signatureOverride ?? JSON.stringify(payload);
    const prevRaw = localStorage.getItem(key);
    if (prevRaw && signatureOverride === undefined && prevRaw === nextSig) {
      return false;
    }
    if (prevRaw && signatureOverride !== undefined) {
      const prevParsed = JSON.parse(prevRaw) as { _sig?: string };
      if (prevParsed._sig === signatureOverride) {
        return false;
      }
      localStorage.setItem(key, JSON.stringify({ ...(payload as object), _sig: signatureOverride }));
      return true;
    }
    localStorage.setItem(key, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * Purges legacy full-DB and chat keys that previously contained balances, passwordHashes, or tokens.
 */
export function purgeLegacySensitiveStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(LEGACY_DB_STORAGE_KEY);
    localStorage.removeItem(LEGACY_ADMIN_CHAT_ARCHIVE_KEY);
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LEGACY_CHAT_ARCHIVE_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Smart Selective Cache Synchronization:
 * Only updates the exact cache slice that changed (Poster OR Plans OR Active Plans OR User Name OR Logos/Proofs).
 * NEVER saves user balances, password hashes, tokens, API keys, or full transaction records in localStorage.
 */
export function syncSelectiveCaches(db: AppDatabase, authUserId?: string | null): void {
  if (typeof window === 'undefined') return;

  // 1. Poster Image Cache (updates ONLY poster when Admin changes poster URL)
  const nextPosterUrl = (db.settings.planListPosterUrl || DEFAULT_POSTER_IMAGE_PATH).trim();
  const prevPoster = safeReadJson<CachedPosterSnapshot>(CACHE_POSTER_KEY);
  if (!prevPoster || prevPoster.url !== nextPosterUrl) {
    try {
      localStorage.setItem(
        CACHE_POSTER_KEY,
        JSON.stringify({ url: nextPosterUrl, updatedAt: new Date().toISOString() } satisfies CachedPosterSnapshot)
      );
    } catch {
      // Ignore
    }
    void syncPosterAssetCache(nextPosterUrl, prevPoster?.url);
  }

  // 2. Currently Available Plans + Discount Settings (updates ONLY when Plans or Discount change)
  const availablePlans = db.plans.filter((p) => p.isActive);
  const plansSig = JSON.stringify({
    plans: availablePlans,
    discountEnabled: Boolean(db.settings.discountEnabled),
    discountPercent: Number(db.settings.discountPercent || 0),
    minDeposit: Number(db.settings.minDeposit || 0),
  });
  safeWriteJsonIfChanged(
    CACHE_PLANS_KEY,
    {
      plans: availablePlans,
      discountEnabled: Boolean(db.settings.discountEnabled),
      discountPercent: Number(db.settings.discountPercent || 0),
      minDeposit: Number(db.settings.minDeposit || 0),
      updatedAt: new Date().toISOString(),
    } satisfies CachedPlansSnapshot,
    plansSig
  );

  // 3. Authenticated User Safe Display Profile (Name & role ONLY — NO balance, NO phone, NO passwordHash)
  const resolvedUserId = authUserId ?? loadSession().authUserId;
  const authUser = resolvedUserId ? db.users.find((u) => u.id === resolvedUserId) : null;
  if (authUser) {
    const safeProfile: CachedUserProfile = {
      id: authUser.id,
      name: authUser.name,
      role: authUser.role,
      isTeamLeader: authUser.isTeamLeader,
      referralCode: authUser.referralCode,
      whatsappRewardStatus: authUser.whatsappRewardStatus,
    };
    safeWriteJsonIfChanged(CACHE_USER_PROFILE_KEY, safeProfile);

    // 4. Active Plans Basic Info for current user (NO balance or private ledger)
    const activeBasicPlans: UserPlan[] = db.userPlans
      .filter((up) => up.userId === authUser.id && up.status === 'active')
      .map((up) => ({
        id: up.id,
        userId: up.userId,
        planId: up.planId,
        planName: up.planName,
        investedAmount: up.investedAmount,
        dailyProfit: up.dailyProfit,
        neverExpire: up.neverExpire,
        firstIncomeMode: up.firstIncomeMode,
        activatedAt: up.activatedAt,
        nextPayoutAt: up.nextPayoutAt,
        lastPayoutAt: up.lastPayoutAt,
        expiresAt: up.expiresAt,
        totalCyclesPaid: up.totalCyclesPaid,
        status: up.status,
        activatedByAdmin: up.activatedByAdmin,
        isLeaderPlan: up.isLeaderPlan,
        teamLeaderTarget: up.teamLeaderTarget,
        targetDeadline: up.targetDeadline,
        targetAchieved: up.targetAchieved,
      }));

    const activeSig = JSON.stringify({ userId: authUser.id, activePlans: activeBasicPlans });
    safeWriteJsonIfChanged(
      CACHE_ACTIVE_PLANS_KEY,
      {
        userId: authUser.id,
        activePlans: activeBasicPlans,
        updatedAt: new Date().toISOString(),
      } satisfies CachedActivePlansSnapshot,
      activeSig
    );
  } else if (resolvedUserId === null) {
    try {
      localStorage.removeItem(CACHE_USER_PROFILE_KEY);
      localStorage.removeItem(CACHE_ACTIVE_PLANS_KEY);
    } catch {
      // Ignore
    }
  }

  // 5. Payment Method Logos & Approved Proof Thumbnails (Public Visual Assets Only)
  const logoItems: CachedPaymentLogo[] = db.paymentMethods.map((m) => ({
    id: m.id,
    name: m.name,
    logoUrl: m.logoUrl || '',
    isAvailable: m.isAvailable,
  }));
  const logosChanged = safeWriteJsonIfChanged(CACHE_PAYMENT_LOGOS_KEY, logoItems);

  const proofThumbs: CachedProofThumbnail[] = db.proofs
    .filter((p) => p.status === 'approved' && Boolean(p.screenshotUrl))
    .slice(0, 60)
    .map((p) => ({
      id: p.id,
      userId: p.userId,
      userName: p.userName,
      screenshotUrl: p.screenshotUrl,
      comment: p.comment,
      rewardAmount: p.rewardAmount,
      status: 'approved',
      createdAt: p.createdAt,
    }));
  const proofsChanged = safeWriteJsonIfChanged(CACHE_PROOF_THUMBS_KEY, proofThumbs);

  if (logosChanged || proofsChanged) {
    const mediaUrls = [
      FREE_REWARD_ICON_PATH,
      ...logoItems.map((m) => m.logoUrl),
      ...proofThumbs.map((p) => p.screenshotUrl),
    ].filter(Boolean);
    void syncDynamicImageCaches(mediaUrls);
  }
}

export function loadDatabase(): AppDatabase {
  purgeLegacySensitiveStorage();
  const base = createCleanInitialDatabase();

  try {
    const session = loadSession();
    const cachedProfile = safeReadJson<CachedUserProfile>(CACHE_USER_PROFILE_KEY);
    const cachedPlans = safeReadJson<CachedPlansSnapshot>(CACHE_PLANS_KEY);
    const cachedActivePlans = safeReadJson<CachedActivePlansSnapshot>(CACHE_ACTIVE_PLANS_KEY);
    const cachedPoster = safeReadJson<CachedPosterSnapshot>(CACHE_POSTER_KEY);
    const cachedProofs = safeReadJson<CachedProofThumbnail[]>(CACHE_PROOF_THUMBS_KEY);

    if (cachedProfile && session.authUserId && cachedProfile.id === session.authUserId) {
      base.users = [
        {
          id: cachedProfile.id,
          name: cachedProfile.name,
          phone: '',
          passwordHash: '',
          role: cachedProfile.role,
          isTeamLeader: Boolean(cachedProfile.isTeamLeader),
          referralCode: cachedProfile.referralCode,
          referredByCode: null,
          joinedViaLink: false,
          balance: 0,
          totalInvested: 0,
          totalEarned: 0,
          totalWithdrawn: 0,
          referralCommissionEarned: 0,
          taskRewardEarned: 0,
          whatsappRewardStatus: cachedProfile.whatsappRewardStatus || 'none',
          createdAt: '',
        },
      ];
    }

    if (cachedPlans && Array.isArray(cachedPlans.plans)) {
      base.plans = cachedPlans.plans;
      base.settings = {
        ...base.settings,
        discountEnabled: Boolean(cachedPlans.discountEnabled),
        discountPercent: Number(cachedPlans.discountPercent || 10),
        minDeposit: Number(cachedPlans.minDeposit || base.settings.minDeposit),
      };
    }

    if (
      cachedActivePlans &&
      session.authUserId &&
      cachedActivePlans.userId === session.authUserId &&
      Array.isArray(cachedActivePlans.activePlans)
    ) {
      base.userPlans = cachedActivePlans.activePlans;
    }

    if (cachedPoster?.url) {
      base.settings = {
        ...base.settings,
        planListPosterUrl: cachedPoster.url,
      };
    }

    if (Array.isArray(cachedProofs)) {
      base.proofs = cachedProofs as WithdrawalProof[];
    }

    const cachedPaymentLogos = safeReadJson<CachedPaymentLogo[]>(CACHE_PAYMENT_LOGOS_KEY);
    if (Array.isArray(cachedPaymentLogos) && cachedPaymentLogos.length > 0) {
      base.paymentMethods = cachedPaymentLogos.map((m) => ({
        id: m.id,
        name: m.name,
        logoUrl: m.logoUrl || '',
        accountNumber: '',
        holderName: '',
        isAvailable: Boolean(m.isAvailable),
        createdAt: '',
      }));
    }
  } catch {
    return base;
  }

  return base;
}

export function saveDatabase(db: AppDatabase, prevDb?: AppDatabase | null): Promise<boolean> {
  syncSelectiveCaches(db);
  return pushRemoteState(db, prevDb);
}

export async function hydrateDatabaseFromServer(): Promise<AppDatabase | null> {
  const remote = await pullRemoteState(getDefaultSettings());
  if (remote) {
    syncSelectiveCaches(remote);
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
    investedAmountOverride?: number;
    activatedByAdmin: boolean;
  }
): AppDatabase {
  const { userId, plan, neverExpireOverride, investedAmountOverride, activatedByAdmin } = params;
  const nowMs = Date.now();
  const isLifetime = neverExpireOverride ?? plan.neverExpire;
  const isInstant = plan.firstIncomeMode === 'instant';
  const effectiveInvested = Math.max(0, Number(investedAmountOverride ?? plan.price) || 0);

  const nextPayoutMs = nowMs + DAY_MS;
  const expiresAt = isLifetime ? null : new Date(nowMs + plan.durationDays * DAY_MS).toISOString();

  const newUserPlan: UserPlan = {
    id: generateId(),
    userId,
    planId: plan.id,
    planName: plan.name,
    investedAmount: effectiveInvested,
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
      totalInvested: target.totalInvested + effectiveInvested,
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
      { level: 1, pct: Number(db.settings.level1Percent) || 0 },
      { level: 2, pct: Number(db.settings.level2Percent) || 0 },
      { level: 3, pct: Number(db.settings.level3Percent) || 0 },
    ];

    const visitedUserIds = new Set<string>([target.id]);
    let currentRefCode = target.referredByCode?.trim() || null;

    for (const { level, pct } of rates) {
      if (!currentRefCode) break;
      const normalizedRef = currentRefCode.trim().toUpperCase();
      const uplineIdx = users.findIndex(
        (u) => u.referralCode.trim().toUpperCase() === normalizedRef
      );
      if (uplineIdx === -1) break;

      const upline = users[uplineIdx];
      if (visitedUserIds.has(upline.id)) break;
      visitedUserIds.add(upline.id);

      const commission = Math.round((effectiveInvested * pct) / 100);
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
          meta: `${pct}% of Rs. ${effectiveInvested.toLocaleString()} plan activation`,
          createdAt: new Date(nowMs).toISOString(),
        });
      }
      currentRefCode = upline.referredByCode?.trim() || null;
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
  const code = (user.referralCode || '').trim().toUpperCase();
  const level1 = db.users.filter(
    (u) => (u.referredByCode || '').trim().toUpperCase() === code
  );
  const l1Codes = new Set(level1.map((u) => (u.referralCode || '').trim().toUpperCase()));

  const level2 = db.users.filter(
    (u) => u.referredByCode && l1Codes.has(u.referredByCode.trim().toUpperCase())
  );
  const l2Codes = new Set(level2.map((u) => (u.referralCode || '').trim().toUpperCase()));

  const level3 = db.users.filter(
    (u) => u.referredByCode && l2Codes.has(u.referredByCode.trim().toUpperCase())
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

const USER_CHAT_STORAGE_PREFIX = 'malika_user_chat_v4_';
const USER_CHAT_READ_AT_PREFIX = 'malika_user_chat_read_v4_';
const USER_CHAT_READ_IDS_PREFIX = 'malika_user_chat_read_ids_v4_';
const USER_CHAT_NOTIFIED_IDS_PREFIX = 'malika_user_chat_notified_v4_';
const ADMIN_CHAT_STORAGE_KEY = 'malika_admin_chat_v4';
const ADMIN_CHAT_READ_MAP_KEY = 'malika_admin_chat_read_v4';
const ADMIN_CHAT_READ_IDS_KEY = 'malika_admin_chat_read_ids_v4';
const ADMIN_CHAT_NOTIFIED_IDS_KEY = 'malika_admin_chat_notified_v4';

const memoryUserChatArchives = new Map<string, ChatMessage[]>();
let memoryAdminChatArchive: Record<string, ChatMessage[]> | null = null;

function readIdSet(key: string): Set<string> {
  if (typeof window === 'undefined' || !key) return new Set();
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function appendIdSet(key: string, ids: string[], maxKeep = 300): void {
  if (typeof window === 'undefined' || !key || ids.length === 0) return;
  try {
    const current = Array.from(readIdSet(key));
    const existing = new Set(current);
    let changed = false;
    for (const id of ids) {
      if (id && !existing.has(id)) {
        existing.add(id);
        current.push(id);
        changed = true;
      }
    }
    if (changed) {
      localStorage.setItem(key, JSON.stringify(current.slice(-maxKeep)));
    }
  } catch {
    // Ignore storage errors
  }
}

function mergeAndSortMessages(lists: ChatMessage[][]): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();
  for (const list of lists) {
    for (const msg of list) {
      if (msg && msg.id) {
        const prev = byId.get(msg.id);
        byId.set(msg.id, {
          ...prev,
          ...msg,
          seenByRecipient: Boolean(prev?.seenByRecipient || msg.seenByRecipient),
        });
      }
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}

export function loadUserChatArchive(userId: string): ChatMessage[] {
  if (!userId) return [];
  const inMem = memoryUserChatArchives.get(userId);
  if (inMem && inMem.length > 0) return inMem;
  if (typeof window === 'undefined') return inMem || [];
  try {
    const raw = localStorage.getItem(`${USER_CHAT_STORAGE_PREFIX}${userId}`);
    if (!raw) return inMem || [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const sorted = mergeAndSortMessages([parsed as ChatMessage[]]);
      memoryUserChatArchives.set(userId, sorted);
      return sorted;
    }
  } catch {
    // Ignore storage read errors
  }
  return inMem || [];
}

export function saveUserChatArchive(userId: string, messages: ChatMessage[]): void {
  if (!userId) return;
  const cleaned = mergeAndSortMessages([messages]).slice(-200);
  memoryUserChatArchives.set(userId, cleaned);
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`${USER_CHAT_STORAGE_PREFIX}${userId}`, JSON.stringify(cleaned));
  } catch {
    try {
      const compact = cleaned.slice(-80).map((m) =>
        m.imageUrl && m.imageUrl.startsWith('data:') && m.imageUrl.length > 32768
          ? { ...m, imageUrl: undefined }
          : m
      );
      localStorage.setItem(`${USER_CHAT_STORAGE_PREFIX}${userId}`, JSON.stringify(compact));
    } catch {
      // Ignore quota errors
    }
  }
}

export function getUserChatReadAt(userId: string): number {
  if (typeof window === 'undefined' || !userId) return 0;
  try {
    const raw = localStorage.getItem(`${USER_CHAT_READ_AT_PREFIX}${userId}`);
    return raw ? Number(raw) || 0 : 0;
  } catch {
    return 0;
  }
}

export function getUserReadMessageIds(userId: string): Set<string> {
  if (!userId) return new Set();
  return readIdSet(`${USER_CHAT_READ_IDS_PREFIX}${userId}`);
}

export function getUserNotifiedMessageIds(userId: string): Set<string> {
  if (!userId) return new Set();
  return readIdSet(`${USER_CHAT_NOTIFIED_IDS_PREFIX}${userId}`);
}

export function markUserMessagesNotified(userId: string, ids: string[]): void {
  if (!userId || ids.length === 0) return;
  appendIdSet(`${USER_CHAT_NOTIFIED_IDS_PREFIX}${userId}`, ids);
}

export function markUserChatRead(
  userId: string,
  timestampMs = Date.now(),
  messageIds: string[] = []
): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const prev = getUserChatReadAt(userId);
    localStorage.setItem(`${USER_CHAT_READ_AT_PREFIX}${userId}`, String(Math.max(prev, timestampMs)));
    if (messageIds.length > 0) {
      appendIdSet(`${USER_CHAT_READ_IDS_PREFIX}${userId}`, messageIds);
      appendIdSet(`${USER_CHAT_NOTIFIED_IDS_PREFIX}${userId}`, messageIds);
    }
  } catch {
    // Ignore
  }
}

export function loadAdminChatArchive(): Record<string, ChatMessage[]> {
  if (memoryAdminChatArchive) return memoryAdminChatArchive;
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(ADMIN_CHAT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, ChatMessage[]>;
      if (parsed && typeof parsed === 'object') {
        memoryAdminChatArchive = parsed;
        return parsed;
      }
    }
  } catch {
    // Ignore
  }
  memoryAdminChatArchive = {};
  return memoryAdminChatArchive;
}

export function saveAdminChatArchive(map: Record<string, ChatMessage[]>): void {
  const trimmed: Record<string, ChatMessage[]> = {};
  for (const [uid, list] of Object.entries(map)) {
    if (Array.isArray(list) && list.length > 0) {
      trimmed[uid] = mergeAndSortMessages([list]).slice(-100);
    }
  }
  memoryAdminChatArchive = trimmed;
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ADMIN_CHAT_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore quota errors
  }
}

export function getAdminThreadReadMap(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(ADMIN_CHAT_READ_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getAdminReadMessageIds(): Set<string> {
  return readIdSet(ADMIN_CHAT_READ_IDS_KEY);
}

export function getAdminNotifiedMessageIds(): Set<string> {
  return readIdSet(ADMIN_CHAT_NOTIFIED_IDS_KEY);
}

export function markAdminMessagesNotified(ids: string[]): void {
  if (ids.length === 0) return;
  appendIdSet(ADMIN_CHAT_NOTIFIED_IDS_KEY, ids);
}

export function markAdminThreadRead(
  threadUserId: string,
  timestampMs = Date.now(),
  messageIds: string[] = []
): void {
  if (typeof window === 'undefined' || !threadUserId) return;
  try {
    const map = getAdminThreadReadMap();
    map[threadUserId] = Math.max(map[threadUserId] || 0, timestampMs);
    localStorage.setItem(ADMIN_CHAT_READ_MAP_KEY, JSON.stringify(map));
    if (messageIds.length > 0) {
      appendIdSet(ADMIN_CHAT_READ_IDS_KEY, messageIds);
      appendIdSet(ADMIN_CHAT_NOTIFIED_IDS_KEY, messageIds);
    }
  } catch {
    // Ignore
  }
}

export function purgeExpiredRelayMessages(db: AppDatabase): { db: AppDatabase; purged: boolean } {
  // Chat history is persisted relationally in MySQL chat_messages; keep client state intact.
  return { db, purged: false };
}

export function consumeRelayMessagesForUser(
  db: AppDatabase,
  userId: string
): { db: AppDatabase; archive: ChatMessage[]; newlyReceived: ChatMessage[] } {
  const existing = loadUserChatArchive(userId);
  const existingIds = new Set(existing.map((m) => m.id));

  // Merge ALL messages belonging to this user's thread (both user-sent and admin replies)
  const threadMessages = db.chatRelayQueue.filter((m) => m.threadUserId === userId);
  const newlyReceived = threadMessages.filter((m) => !existingIds.has(m.id));
  const merged = mergeAndSortMessages([existing, threadMessages]);

  if (newlyReceived.length > 0 || merged.length !== existing.length) {
    saveUserChatArchive(userId, merged);
  }

  return {
    db,
    archive: merged,
    newlyReceived,
  };
}

export function consumeRelayMessagesForAdmin(
  db: AppDatabase,
  threadUserId: string
): { db: AppDatabase; archiveMap: Record<string, ChatMessage[]>; newlyReceived: ChatMessage[] } {
  const archiveMap = { ...loadAdminChatArchive() };
  const threadExisting = archiveMap[threadUserId] || [];
  const existingIds = new Set(threadExisting.map((m) => m.id));

  const incomingForThread = db.chatRelayQueue.filter((m) => m.threadUserId === threadUserId);
  const newlyReceived = incomingForThread.filter((m) => !existingIds.has(m.id));
  const merged = mergeAndSortMessages([threadExisting, incomingForThread]);

  if (newlyReceived.length > 0 || merged.length !== threadExisting.length) {
    archiveMap[threadUserId] = merged;
    saveAdminChatArchive(archiveMap);
  }

  const latestUserMsgTime = merged.reduce(
    (max, m) => Math.max(max, new Date(m.createdAt).getTime() || 0),
    Date.now()
  );
  const readIds = merged.filter((m) => m.senderRole === 'user').map((m) => m.id);
  markAdminThreadRead(threadUserId, latestUserMsgTime, readIds);

  return {
    db,
    archiveMap,
    newlyReceived,
  };
}

export function getUnreadMessagesForUser(db: AppDatabase, userId: string): ChatMessage[] {
  const readAt = getUserChatReadAt(userId);
  const readIds = getUserReadMessageIds(userId);
  const archive = loadUserChatArchive(userId).filter((m) => m.senderRole !== ('ai' as string));
  const combined = mergeAndSortMessages([
    archive,
    db.chatRelayQueue.filter(
      (m) => m.threadUserId === userId && m.senderRole !== ('ai' as string)
    ),
  ]);
  return combined.filter(
    (m) =>
      m.senderRole === 'admin' &&
      !m.seenByRecipient &&
      !readIds.has(m.id) &&
      new Date(m.createdAt).getTime() > readAt
  );
}

export function getUnreadCountForUser(db: AppDatabase, userId: string): number {
  return getUnreadMessagesForUser(db, userId).length;
}

export function getUnreadMessagesForAdmin(db: AppDatabase): ChatMessage[] {
  const readMap = getAdminThreadReadMap();
  const readIds = getAdminReadMessageIds();
  return db.chatRelayQueue.filter((m) => {
    if (m.senderRole !== 'user') return false;
    if (m.seenByRecipient || readIds.has(m.id)) return false;
    const lastRead = readMap[m.threadUserId] || 0;
    return new Date(m.createdAt).getTime() > lastRead;
  });
}

export function getUnreadCountForAdmin(db: AppDatabase): number {
  return getUnreadMessagesForAdmin(db).length;
}
