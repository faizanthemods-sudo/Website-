import crypto from 'crypto';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import {
  ensureSchema,
  getDbPool,
  parseJsonField,
  toIsoString,
  toMysqlDatetime,
  withTransaction,
} from '../config/db';

export interface AppUserDto {
  id: string;
  name: string;
  phone: string;
  passwordHash: string;
  role: 'user' | 'admin';
  isTeamLeader: boolean;
  isAccountBlocked: boolean;
  isChatBlocked: boolean;
  isAiChatActive: boolean;
  referralCode: string;
  referredByCode: string | null;
  joinedViaLink: boolean;
  balance: number;
  totalInvested: number;
  totalEarned: number;
  totalWithdrawn: number;
  referralCommissionEarned: number;
  taskRewardEarned: number;
  whatsappRewardStatus: 'none' | 'pending' | 'approved' | 'rejected';
  whatsappScreenshotUrl?: string;
  boundMethodName?: string;
  boundAccountNumber?: string;
  boundHolderName?: string;
  createdAt: string;
}

export interface PlatformSettingsDto {
  platformName: string;
  imgbbConfigured?: boolean;
  whatsappChannelUrl: string;
  whatsappRewardAmount: number;
  registrationBonus: number;
  minDeposit: number;
  minWithdrawal: number;
  withdrawalTaxPercent: number;
  withdrawalTaxMode: 'deduct_from_amount' | 'pay_first';
  taxPaymentMethodName?: string;
  taxPaymentAccountNumber?: string;
  taxPaymentHolderName?: string;
  level1Percent: number;
  level2Percent: number;
  level3Percent: number;
  teamLeader24hTarget: number;
  discountEnabled: boolean;
  discountPercent: number;
  spinRewardAmount?: number;
  planListPosterUrl?: string;
  withdrawalRules: string[];
}

export interface AppDatabaseDto {
  users: AppUserDto[];
  plans: Record<string, unknown>[];
  userPlans: Record<string, unknown>[];
  paymentMethods: Record<string, unknown>[];
  deposits: Record<string, unknown>[];
  withdrawals: Record<string, unknown>[];
  proofs: Record<string, unknown>[];
  whatsappTasks: Record<string, unknown>[];
  transactions: Record<string, unknown>[];
  promoCodes: Record<string, unknown>[];
  chatRelayQueue: Record<string, unknown>[];
  settings: PlatformSettingsDto;
}

export function mapUserRow(r: RowDataPacket): AppUserDto {
  return {
    id: String(r.id),
    name: String(r.name),
    phone: String(r.phone),
    passwordHash: '', // Never expose password hashes to clients
    role: r.role === 'admin' ? 'admin' : 'user',
    isTeamLeader: Boolean(r.is_team_leader),
    isAccountBlocked: Boolean(r.is_account_blocked),
    isChatBlocked: Boolean(r.is_chat_blocked),
    isAiChatActive: r.is_ai_chat_active === undefined || r.is_ai_chat_active === null ? true : Boolean(r.is_ai_chat_active),
    referralCode: String(r.referral_code),
    referredByCode: r.referred_by_code ? String(r.referred_by_code) : null,
    joinedViaLink: Boolean(r.joined_via_link),
    balance: Number(r.balance ?? 0),
    totalInvested: Number(r.total_invested ?? 0),
    totalEarned: Number(r.total_earned ?? 0),
    totalWithdrawn: Number(r.total_withdrawn ?? 0),
    referralCommissionEarned: Number(r.referral_commission_earned ?? 0),
    taskRewardEarned: Number(r.task_reward_earned ?? 0),
    whatsappRewardStatus: (r.whatsapp_reward_status as AppUserDto['whatsappRewardStatus']) || 'none',
    whatsappScreenshotUrl: r.whatsapp_screenshot_url ? String(r.whatsapp_screenshot_url) : undefined,
    boundMethodName: r.bound_method_name ? String(r.bound_method_name) : undefined,
    boundAccountNumber: r.bound_account_number ? String(r.bound_account_number) : undefined,
    boundHolderName: r.bound_holder_name ? String(r.bound_holder_name) : undefined,
    createdAt: toIsoString(r.created_at),
  };
}

function maskPhoneServer(phone: string): string {
  const clean = phone.replace(/[\s\-()]/g, '').trim();
  if (clean.length <= 6) return `${clean.slice(0, 2)}****`;
  return `${clean.slice(0, 4)}****${clean.slice(-3)}`;
}

export function mapSettingsRow(
  r?: RowDataPacket | null,
  includeAdminSecrets = false
): PlatformSettingsDto {
  const imgbbConfigured = Boolean(process.env.IMGBB_API_KEY?.trim());
  const defaultRules = [
    'You must have at least one active investment plan before submitting a withdrawal.',
    'Bind your payout account accurately before placing a withdrawal request.',
    'Withdrawal requests are verified and processed daily by our finance desk.',
    'Upload your received payout screenshot in Proofs to earn an automatic Rs. 1–10 bonus.',
  ];
  if (!r) {
    return {
      platformName: 'Malika Project',
      imgbbConfigured,
      whatsappChannelUrl: 'https://whatsapp.com/channel/',
      whatsappRewardAmount: 50,
      registrationBonus: 50,
      minDeposit: 700,
      minWithdrawal: 200,
      withdrawalTaxPercent: 10,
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
      ...(includeAdminSecrets ? { spinRewardAmount: 5 } : {}),
      planListPosterUrl: '/src/assets/images/malika_plan_list_poster_1797149000100.jpg',
      withdrawalRules: defaultRules,
    };
  }
  const rules = parseJsonField<string[]>(r.withdrawal_rules, defaultRules);
  return {
    platformName: String(r.platform_name || 'Malika Project'),
    imgbbConfigured,
    whatsappChannelUrl: String(r.whatsapp_channel_url || 'https://whatsapp.com/channel/'),
    whatsappRewardAmount: Number(r.whatsapp_reward_amount ?? 50),
    registrationBonus: Number(r.registration_bonus ?? 50),
    minDeposit: Number(r.min_deposit ?? 700),
    minWithdrawal: Number(r.min_withdrawal ?? 200),
    withdrawalTaxPercent: Number(r.withdrawal_tax_percent ?? 10),
    withdrawalTaxMode: r.withdrawal_tax_mode === 'pay_first' ? 'pay_first' : 'deduct_from_amount',
    taxPaymentMethodName: String(r.tax_payment_method_name || 'Easypaisa'),
    taxPaymentAccountNumber: String(r.tax_payment_account_number || '03451234567'),
    taxPaymentHolderName: String(r.tax_payment_holder_name || 'Malika Finance Desk'),
    level1Percent: Number(r.level1_percent ?? 10),
    level2Percent: Number(r.level2_percent ?? 4),
    level3Percent: Number(r.level3_percent ?? 2),
    teamLeader24hTarget: Number(r.team_leader_24h_target ?? 5000),
    discountEnabled: Boolean(r.discount_enabled),
    discountPercent: Number(r.discount_percent ?? 10),
    ...(includeAdminSecrets
      ? { spinRewardAmount: Math.max(1, Number(r.spin_reward_amount ?? 5)) }
      : {}),
    planListPosterUrl: r.plan_list_poster_url ? String(r.plan_list_poster_url) : undefined,
    withdrawalRules: Array.isArray(rules) && rules.length > 0 ? rules : defaultRules,
  };
}

export const BASE_SPIN_WHEEL_SLICES = [5, 1000, 50, 3500, 150, 5000, 500, 2000] as const;

export function buildSpinWheelSlices(configuredReward: number): number[] {
  const cleanReward = Math.max(1, Math.round(Number(configuredReward) || 5));
  const slices: number[] = [...BASE_SPIN_WHEEL_SLICES];
  if (!slices.includes(cleanReward)) {
    // Seamlessly replace one mid-tier slot (150) without exposing target selection
    slices[4] = cleanReward;
  }
  return slices;
}

function mapPlanRow(r: RowDataPacket) {
  return {
    id: String(r.id),
    name: String(r.name),
    price: Number(r.price),
    dailyProfit: Number(r.daily_profit),
    durationDays: Number(r.duration_days),
    neverExpire: Boolean(r.never_expire),
    firstIncomeMode: r.first_income_mode === 'after_24h' ? 'after_24h' : 'instant',
    description: String(r.description || ''),
    isActive: Boolean(r.is_active),
    createdAt: toIsoString(r.created_at),
  };
}

function mapMethodRow(r: RowDataPacket) {
  return {
    id: String(r.id),
    name: String(r.name),
    logoUrl: String(r.logo_url || ''),
    accountNumber: String(r.account_number),
    holderName: String(r.holder_name || ''),
    isAvailable: Boolean(r.is_available),
    createdAt: toIsoString(r.created_at),
  };
}

function mapUserPlanRow(r: RowDataPacket) {
  const status =
    r.status === 'expired' ? 'expired' : r.status === 'completed' ? 'completed' : 'active';
  return {
    id: String(r.id),
    userId: String(r.user_id),
    planId: String(r.plan_id),
    planName: String(r.plan_name),
    investedAmount: Number(r.invested_amount),
    dailyProfit: Number(r.daily_profit),
    neverExpire: Boolean(r.never_expire),
    firstIncomeMode: r.first_income_mode === 'after_24h' ? 'after_24h' : 'instant',
    activatedAt: toIsoString(r.activated_at),
    nextPayoutAt: toIsoString(r.next_payout_at),
    lastPayoutAt: r.last_payout_at ? toIsoString(r.last_payout_at) : undefined,
    expiresAt: r.expires_at ? toIsoString(r.expires_at) : null,
    totalCyclesPaid: Number(r.total_cycles_paid ?? 0),
    status,
    activatedByAdmin: Boolean(r.activated_by_admin),
    isLeaderPlan: Boolean(r.is_leader_plan),
    teamLeaderTarget:
      r.team_leader_target !== null && r.team_leader_target !== undefined
        ? Number(r.team_leader_target)
        : undefined,
    targetDeadline: r.target_deadline ? toIsoString(r.target_deadline) : undefined,
    targetAchieved: Boolean(r.target_achieved),
  };
}

function mapDepositRow(r: RowDataPacket) {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    userName: String(r.user_name),
    userPhone: String(r.user_phone),
    planId: String(r.plan_id),
    planName: String(r.plan_name),
    amount: Number(r.amount),
    methodId: String(r.method_id),
    methodName: String(r.method_name),
    screenshotUrl: String(r.screenshot_url),
    transactionNote: String(r.transaction_note || ''),
    status: (r.status as 'pending' | 'approved' | 'rejected') || 'pending',
    createdAt: toIsoString(r.created_at),
    reviewedAt: r.reviewed_at ? toIsoString(r.reviewed_at) : undefined,
  };
}

function mapWithdrawalRow(r: RowDataPacket) {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    userName: String(r.user_name),
    userPhone: String(r.user_phone),
    methodName: String(r.method_name),
    accountNumber: String(r.account_number),
    holderName: String(r.holder_name),
    grossAmount: Number(r.gross_amount),
    taxPercent: Number(r.tax_percent),
    taxAmount: Number(r.tax_amount),
    netAmount: Number(r.net_amount),
    taxMode: r.tax_mode === 'pay_first' ? 'pay_first' : 'deduct_from_amount',
    taxPaymentScreenshotUrl: r.tax_payment_screenshot_url
      ? String(r.tax_payment_screenshot_url)
      : undefined,
    taxTransactionNote: r.tax_transaction_note ? String(r.tax_transaction_note) : undefined,
    status: (r.status as 'pending' | 'approved' | 'rejected') || 'pending',
    createdAt: toIsoString(r.created_at),
    reviewedAt: r.reviewed_at ? toIsoString(r.reviewed_at) : undefined,
  };
}

function mapProofRow(r: RowDataPacket) {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    userName: String(r.user_name),
    screenshotUrl: String(r.screenshot_url),
    comment: String(r.comment || ''),
    rewardAmount: Number(r.reward_amount ?? 0),
    status: (r.status as 'pending' | 'approved' | 'rejected') || 'pending',
    createdAt: toIsoString(r.created_at),
    reviewedAt: r.reviewed_at ? toIsoString(r.reviewed_at) : undefined,
  };
}

function mapWhatsappRow(r: RowDataPacket) {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    userName: String(r.user_name),
    userPhone: String(r.user_phone),
    screenshotUrl: String(r.screenshot_url),
    rewardAmount: Number(r.reward_amount ?? 0),
    status: (r.status as 'pending' | 'approved' | 'rejected') || 'pending',
    createdAt: toIsoString(r.created_at),
    reviewedAt: r.reviewed_at ? toIsoString(r.reviewed_at) : undefined,
  };
}

function mapTransactionRow(r: RowDataPacket) {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    type: String(r.type),
    title: String(r.title),
    amount: Number(r.amount),
    taxAmount: r.tax_amount !== null && r.tax_amount !== undefined ? Number(r.tax_amount) : undefined,
    netAmount: r.net_amount !== null && r.net_amount !== undefined ? Number(r.net_amount) : undefined,
    meta: r.meta ? String(r.meta) : undefined,
    createdAt: toIsoString(r.created_at),
  };
}

function mapPromoRow(r: RowDataPacket) {
  return {
    id: String(r.id),
    code: String(r.code),
    rewardAmount: Number(r.reward_amount),
    maxUses: Number(r.max_uses),
    usedByUserIds: parseJsonField<string[]>(r.used_by_user_ids, []),
    isActive: Boolean(r.is_active),
    createdAt: toIsoString(r.created_at),
  };
}

export function mapChatRow(r: RowDataPacket, usersById?: Map<string, AppUserDto>) {
  const threadUserId = String(r.thread_user_id);
  const owner = usersById?.get(threadUserId);
  return {
    id: String(r.id),
    threadUserId,
    threadUserName: owner?.name || String(r.thread_user_name || r.sender_name || 'User'),
    senderRole: r.sender_role === 'admin' ? ('admin' as const) : ('user' as const),
    senderName: String(r.sender_name || 'User'),
    text: String(r.text || ''),
    imageUrl: r.image_url ? String(r.image_url) : undefined,
    seenByRecipient: Boolean(r.seen_by_recipient),
    createdAt: toIsoString(r.created_at),
  };
}

export async function getPublicBootstrapData(): Promise<{
  plans: Record<string, unknown>[];
  paymentMethods: Record<string, unknown>[];
  settings: PlatformSettingsDto;
  hasAdmin: boolean;
}> {
  await ensureSchema();
  const db = getDbPool();
  const [[settingsRows], [plansRows], [methodsRows], [adminCountRows]] = await Promise.all([
    db.query<RowDataPacket[]>('SELECT * FROM platform_settings WHERE id = 1 LIMIT 1'),
    db.query<RowDataPacket[]>(
      'SELECT * FROM investment_plans WHERE is_active = 1 ORDER BY price ASC, created_at DESC'
    ),
    db.query<RowDataPacket[]>(
      'SELECT id, name, logo_url, is_available, created_at FROM payment_methods ORDER BY created_at DESC'
    ),
    db.query<RowDataPacket[]>("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'"),
  ]);

  return {
    settings: mapSettingsRow(settingsRows[0]),
    plans: plansRows.map(mapPlanRow),
    paymentMethods: methodsRows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      logoUrl: String(r.logo_url || ''),
      accountNumber: '',
      holderName: '',
      isAvailable: Boolean(r.is_available),
      createdAt: toIsoString(r.created_at),
    })),
    hasAdmin: Number(adminCountRows[0]?.cnt ?? 0) > 0,
  };
}

let inFlightIncomeJob: Promise<void> | null = null;
let lastIncomeJobAt = 0;

export async function processServerDueIncomesAndTargets(force = false): Promise<void> {
  const now = Date.now();
  if (!force && inFlightIncomeJob) {
    return inFlightIncomeJob;
  }
  if (!force && now - lastIncomeJobAt < 4000) {
    return;
  }

  const run = (async () => {
    await ensureSchema();
    const nowMs = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;

    await withTransaction(async (conn) => {
      // 1. Evaluate active 24-hour Team Leader target plans first
      const [leaderPlanRows] = await conn.query<RowDataPacket[]>(
        `SELECT up.*, u.referral_code AS owner_referral_code
         FROM user_plans up
         JOIN users u ON u.id = up.user_id
         WHERE up.status = 'active'
           AND up.is_leader_plan = 1
           AND up.target_achieved = 0
           AND up.target_deadline IS NOT NULL
         FOR UPDATE`
      );

      for (const lp of leaderPlanRows) {
        const deadlineMs = new Date(toIsoString(lp.target_deadline)).getTime();
        const targetAmt = Math.max(0, Number(lp.team_leader_target ?? 0));
        const ownerRefCode = String(lp.owner_referral_code || '').trim();
        let l1Volume = 0;

        if (ownerRefCode) {
          const [volRows] = await conn.query<RowDataPacket[]>(
            `SELECT COALESCE(SUM(up_l1.invested_amount), 0) AS total_vol
             FROM user_plans up_l1
             JOIN users u_l1 ON u_l1.id = up_l1.user_id
             WHERE u_l1.id <> ?
               AND UPPER(TRIM(COALESCE(u_l1.referred_by_code, ''))) = UPPER(TRIM(?))
               AND up_l1.activated_at >= ?
               AND up_l1.activated_at <= ?`,
            [
              String(lp.user_id),
              ownerRefCode,
              toMysqlDatetime(toIsoString(lp.activated_at)),
              toMysqlDatetime(toIsoString(lp.target_deadline)),
            ]
          );
          l1Volume = Number(volRows[0]?.total_vol ?? 0);
        }

        if (targetAmt > 0 && l1Volume >= targetAmt) {
          await conn.query('UPDATE user_plans SET target_achieved = 1 WHERE id = ?', [String(lp.id)]);
        } else if (nowMs >= deadlineMs) {
          await conn.query("UPDATE user_plans SET status = 'expired' WHERE id = ?", [String(lp.id)]);
        }
      }

      // 2. Process all due 24-hour payout cycles atomically with idempotent transaction keys
      const [activePlanRows] = await conn.query<RowDataPacket[]>(
        "SELECT * FROM user_plans WHERE status = 'active' FOR UPDATE"
      );

      for (const up of activePlanRows) {
        const uid = String(up.user_id);
        const neverExpire = Boolean(up.never_expire);
        const expiresAtMs = up.expires_at ? new Date(toIsoString(up.expires_at)).getTime() : null;
        let nextPayoutMs = new Date(toIsoString(up.next_payout_at)).getTime();
        if (!Number.isFinite(nextPayoutMs)) continue;

        if (!neverExpire && expiresAtMs && expiresAtMs <= nowMs && nextPayoutMs > nowMs) {
          await conn.query("UPDATE user_plans SET status = 'completed' WHERE id = ?", [String(up.id)]);
          continue;
        }

        if (nextPayoutMs > nowMs) continue;

        let cyclesEarned = 0;
        let lastPayoutIso: string | null = null;
        while (nextPayoutMs <= nowMs) {
          if (!neverExpire && expiresAtMs && nextPayoutMs > expiresAtMs) break;
          cyclesEarned += 1;
          lastPayoutIso = new Date(nextPayoutMs).toISOString();
          nextPayoutMs += dayMs;
          if (cyclesEarned >= 30) break;
        }

        if (cyclesEarned > 0) {
          const prevCycles = Number(up.total_cycles_paid ?? 0);
          const newTotalCycles = prevCycles + cyclesEarned;
          const profit = Number(up.daily_profit) * cyclesEarned;
          const expiredNow = !neverExpire && expiresAtMs && expiresAtMs <= nowMs;

          await conn.query(
            `UPDATE user_plans
             SET total_cycles_paid = ?, last_payout_at = ?, next_payout_at = ?, status = ?
             WHERE id = ?`,
            [
              newTotalCycles,
              toMysqlDatetime(lastPayoutIso),
              toMysqlDatetime(new Date(nextPayoutMs)),
              expiredNow ? 'completed' : 'active',
              String(up.id),
            ]
          );

          const payoutStampSec = lastPayoutIso
            ? Math.floor(new Date(lastPayoutIso).getTime() / 1000)
            : Math.floor(nowMs / 1000);
          const rawTxKey = `tx-inc-${String(up.id)}-${newTotalCycles}-${payoutStampSec}`;
          const txId =
            rawTxKey.length <= 64
              ? rawTxKey
              : `tx-inc-${crypto.createHash('sha256').update(rawTxKey).digest('hex').slice(0, 56)}`;

          const [txRes] = await conn.query<ResultSetHeader>(
            `INSERT IGNORE INTO transactions (id, user_id, type, title, amount, meta, created_at)
             VALUES (?, ?, 'plan_income', ?, ?, ?, ?)`,
            [
              txId,
              uid,
              `${String(up.plan_name)} Daily Income (${cyclesEarned}x)`,
              profit,
              neverExpire ? 'Lifetime Plan Cycle' : '24-Hour Automated Payout',
              toMysqlDatetime(new Date(nowMs)),
            ]
          );

          if (txRes.affectedRows > 0 && profit > 0) {
            await conn.query(
              'UPDATE users SET balance = balance + ?, total_earned = total_earned + ? WHERE id = ?',
              [profit, profit, uid]
            );
          }
        } else if (!neverExpire && expiresAtMs && expiresAtMs <= nowMs) {
          await conn.query("UPDATE user_plans SET status = 'completed' WHERE id = ?", [String(up.id)]);
        }
      }
    });

    lastIncomeJobAt = Date.now();
  })();

  inFlightIncomeJob = run.finally(() => {
    if (inFlightIncomeJob === run) {
      inFlightIncomeJob = null;
    }
  });

  return inFlightIncomeJob;
}

export async function getScopedStateForUser(authUser: AppUserDto): Promise<AppDatabaseDto> {
  await ensureSchema();
  try {
    await processServerDueIncomesAndTargets(false);
  } catch {
    // Non-fatal: still return state if transient lock occurs
  }
  const db = getDbPool();

  const [
    [settingsRows],
    [usersRows],
    [plansRows],
    [methodsRows],
    [userPlansRows],
    [depositsRows],
    [withdrawalsRows],
    [proofsRows],
    [whatsappRows],
    [txRows],
    [promoRows],
    [chatRows],
  ] = await Promise.all([
    db.query<RowDataPacket[]>('SELECT * FROM platform_settings WHERE id = 1 LIMIT 1'),
    db.query<RowDataPacket[]>(
      `SELECT u.*, p.whatsapp_reward_status, p.whatsapp_screenshot_url,
              p.bound_method_name, p.bound_account_number, p.bound_holder_name
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       ORDER BY u.created_at DESC`
    ),
    db.query<RowDataPacket[]>('SELECT * FROM investment_plans ORDER BY price ASC, created_at DESC'),
    db.query<RowDataPacket[]>('SELECT * FROM payment_methods ORDER BY created_at DESC'),
    db.query<RowDataPacket[]>('SELECT * FROM user_plans ORDER BY activated_at DESC'),
    db.query<RowDataPacket[]>('SELECT * FROM deposits ORDER BY created_at DESC'),
    db.query<RowDataPacket[]>('SELECT * FROM withdrawals ORDER BY created_at DESC'),
    db.query<RowDataPacket[]>('SELECT * FROM withdrawal_proofs ORDER BY created_at DESC'),
    db.query<RowDataPacket[]>('SELECT * FROM whatsapp_tasks ORDER BY created_at DESC'),
    db.query<RowDataPacket[]>('SELECT * FROM transactions ORDER BY created_at DESC'),
    db.query<RowDataPacket[]>('SELECT * FROM promo_codes ORDER BY created_at DESC'),
    db.query<RowDataPacket[]>(
      "SELECT * FROM chat_messages WHERE sender_role IN ('user', 'admin') ORDER BY created_at ASC"
    ),
  ]);

  const allUsers = usersRows.map(mapUserRow);
  const usersById = new Map<string, AppUserDto>(allUsers.map((u) => [u.id, u]));
  const settings = mapSettingsRow(settingsRows[0], authUser.role === 'admin');
  const sanitizedUserPlans = userPlansRows.map(mapUserPlanRow);

  const uniqueDeposits = Array.from(
    new Map(depositsRows.map(mapDepositRow).map((d) => [d.id, d])).values()
  );
  const uniqueWithdrawals = Array.from(
    new Map(withdrawalsRows.map(mapWithdrawalRow).map((w) => [w.id, w])).values()
  );

  if (authUser.role === 'admin') {
    return {
      users: allUsers,
      plans: plansRows.map(mapPlanRow),
      paymentMethods: methodsRows.map(mapMethodRow),
      userPlans: sanitizedUserPlans,
      deposits: uniqueDeposits,
      withdrawals: uniqueWithdrawals,
      proofs: proofsRows.map(mapProofRow),
      whatsappTasks: whatsappRows.map(mapWhatsappRow),
      transactions: txRows.map(mapTransactionRow),
      promoCodes: promoRows.map(mapPromoRow),
      chatRelayQueue: chatRows.map((r) => mapChatRow(r, usersById)),
      settings,
    };
  }

  // Non-admin user: compute 3-level downline IDs so Team page works with privacy protection
  const myCode = authUser.referralCode.toUpperCase();
  const l1 = allUsers.filter((u) => u.referredByCode?.toUpperCase() === myCode);
  const l1Codes = new Set(l1.map((u) => u.referralCode.toUpperCase()));
  const l2 = allUsers.filter((u) => u.referredByCode && l1Codes.has(u.referredByCode.toUpperCase()));
  const l2Codes = new Set(l2.map((u) => u.referralCode.toUpperCase()));
  const l3 = allUsers.filter((u) => u.referredByCode && l2Codes.has(u.referredByCode.toUpperCase()));

  const downlineIds = new Set([...l1, ...l2, ...l3].map((u) => u.id));
  const freshAuthUser = usersById.get(authUser.id) || authUser;
  const sanitizedUsers: AppUserDto[] = [
    freshAuthUser,
    ...allUsers
      .filter((u) => u.id !== authUser.id && downlineIds.has(u.id))
      .map((m) => ({
        ...m,
        phone: maskPhoneServer(m.phone),
        balance: 0,
        boundMethodName: undefined,
        boundAccountNumber: undefined,
        boundHolderName: undefined,
        whatsappScreenshotUrl: undefined,
      })),
  ];

  // Include active plans for self + downline (so Team Member Detail popup shows their investments)
  const visiblePlanOwnerIds = new Set([authUser.id, ...downlineIds]);

  return {
    users: sanitizedUsers,
    plans: plansRows.map(mapPlanRow),
    paymentMethods: methodsRows.map(mapMethodRow),
    userPlans: sanitizedUserPlans.filter((up) => visiblePlanOwnerIds.has(up.userId)),
    deposits: uniqueDeposits.filter((d) => d.userId === authUser.id),
    withdrawals: uniqueWithdrawals.filter((w) => w.userId === authUser.id),
    proofs: proofsRows
      .map(mapProofRow)
      .filter((p) => p.status === 'approved' || p.userId === authUser.id),
    whatsappTasks: whatsappRows.map(mapWhatsappRow).filter((t) => t.userId === authUser.id),
    transactions: txRows.map(mapTransactionRow).filter((tx) => tx.userId === authUser.id),
    promoCodes: promoRows.map(mapPromoRow).map((p) => ({
      ...p,
      // Do not expose list of other users who redeemed a promo code
      usedByUserIds: p.usedByUserIds.includes(authUser.id) ? [authUser.id] : [],
      usedCount: p.usedByUserIds.length,
    })),
    chatRelayQueue: chatRows
      .map((r) => mapChatRow(r, usersById))
      .filter((c) => c.threadUserId === authUser.id),
    settings,
  };
}

async function upsertUserAndProfile(conn: PoolConnection, u: Record<string, unknown>, preservePassword = true) {
  const id = String(u.id);
  const [[existingRow]] = [
    await conn.query<RowDataPacket[]>('SELECT id, password_hash FROM users WHERE id = ? LIMIT 1', [id]),
  ];

  const existingHash = existingRow[0]?.password_hash ? String(existingRow[0].password_hash) : '';
  const finalHash = preservePassword && existingHash ? existingHash : String(u.passwordHash || existingHash || '');

  const isAccountBlockedVal = u.role === 'admin' ? 0 : u.isAccountBlocked ? 1 : 0;
  const isChatBlockedVal = u.role === 'admin' ? 0 : u.isChatBlocked ? 1 : 0;

  if (existingRow.length > 0) {
    // Do NOT overwrite financial balances or earned totals from generic state syncs
    await conn.query(
      `UPDATE users SET
        name = ?, phone = ?, password_hash = ?, role = ?, is_team_leader = ?,
        is_account_blocked = ?, is_chat_blocked = ?,
        referral_code = ?, referred_by_code = ?, joined_via_link = ?
       WHERE id = ?`,
      [
        String(u.name),
        String(u.phone),
        finalHash,
        u.role === 'admin' ? 'admin' : 'user',
        u.isTeamLeader ? 1 : 0,
        isAccountBlockedVal,
        isChatBlockedVal,
        String(u.referralCode),
        u.referredByCode ? String(u.referredByCode) : null,
        u.joinedViaLink ? 1 : 0,
        id,
      ]
    );
  } else {
    await conn.query(
      `INSERT INTO users (
        id, name, phone, password_hash, role, is_team_leader,
        is_account_blocked, is_chat_blocked, referral_code, referred_by_code,
        joined_via_link, balance, total_invested, total_earned, total_withdrawn,
        referral_commission_earned, task_reward_earned, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        String(u.name),
        String(u.phone),
        finalHash,
        u.role === 'admin' ? 'admin' : 'user',
        u.isTeamLeader ? 1 : 0,
        isAccountBlockedVal,
        isChatBlockedVal,
        String(u.referralCode),
        u.referredByCode ? String(u.referredByCode) : null,
        u.joinedViaLink ? 1 : 0,
        Number(u.balance ?? 0),
        Number(u.totalInvested ?? 0),
        Number(u.totalEarned ?? 0),
        Number(u.totalWithdrawn ?? 0),
        Number(u.referralCommissionEarned ?? 0),
        Number(u.taskRewardEarned ?? 0),
        toMysqlDatetime(u.createdAt ? String(u.createdAt) : new Date()),
      ]
    );
  }

  await conn.query(
    `INSERT INTO profiles (
      user_id, whatsapp_reward_status, whatsapp_screenshot_url,
      bound_method_name, bound_account_number, bound_holder_name
    ) VALUES (?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      whatsapp_reward_status = VALUES(whatsapp_reward_status),
      whatsapp_screenshot_url = VALUES(whatsapp_screenshot_url),
      bound_method_name = VALUES(bound_method_name),
      bound_account_number = VALUES(bound_account_number),
      bound_holder_name = VALUES(bound_holder_name)`,
    [
      id,
      String(u.whatsappRewardStatus || 'none'),
      u.whatsappScreenshotUrl ? String(u.whatsappScreenshotUrl) : null,
      u.boundMethodName ? String(u.boundMethodName) : null,
      u.boundAccountNumber ? String(u.boundAccountNumber) : null,
      u.boundHolderName ? String(u.boundHolderName) : null,
    ]
  );
}

export interface StateMutationHints {
  changedUserIds?: string[];
  deletedIds?: {
    plans?: string[];
    paymentMethods?: string[];
    promoCodes?: string[];
    proofs?: string[];
    userPlans?: string[];
  };
}

export async function persistStateMutation(
  authUser: AppUserDto,
  dbPayload: Record<string, unknown>,
  prevDbPayload?: Record<string, unknown> | null,
  hints?: StateMutationHints | null
): Promise<void> {
  await withTransaction(async (conn) => {
    const users = Array.isArray(dbPayload.users) ? (dbPayload.users as Record<string, unknown>[]) : [];
    const plans = Array.isArray(dbPayload.plans) ? (dbPayload.plans as Record<string, unknown>[]) : [];
    const paymentMethods = Array.isArray(dbPayload.paymentMethods)
      ? (dbPayload.paymentMethods as Record<string, unknown>[])
      : [];
    const userPlans = Array.isArray(dbPayload.userPlans)
      ? (dbPayload.userPlans as Record<string, unknown>[])
      : [];
    const deposits = Array.isArray(dbPayload.deposits)
      ? (dbPayload.deposits as Record<string, unknown>[])
      : [];
    const withdrawals = Array.isArray(dbPayload.withdrawals)
      ? (dbPayload.withdrawals as Record<string, unknown>[])
      : [];
    const proofs = Array.isArray(dbPayload.proofs)
      ? (dbPayload.proofs as Record<string, unknown>[])
      : [];
    const whatsappTasks = Array.isArray(dbPayload.whatsappTasks)
      ? (dbPayload.whatsappTasks as Record<string, unknown>[])
      : [];
    const transactions = Array.isArray(dbPayload.transactions)
      ? (dbPayload.transactions as Record<string, unknown>[])
      : [];
    const promoCodes = Array.isArray(dbPayload.promoCodes)
      ? (dbPayload.promoCodes as Record<string, unknown>[])
      : [];
    const chatRelayQueue = Array.isArray(dbPayload.chatRelayQueue)
      ? (dbPayload.chatRelayQueue as Record<string, unknown>[])
      : [];

    if (authUser.role === 'admin') {
      // Admin can persist platform settings, plans, payment methods, users, and reviews
      const s = (dbPayload.settings || {}) as Record<string, unknown>;
      if (s && Object.keys(s).length > 0) {
        const spinRewardUpdate =
          s.spinRewardAmount !== undefined && Number.isFinite(Number(s.spinRewardAmount))
            ? Math.max(1, Math.round(Number(s.spinRewardAmount)))
            : null;
        await conn.query(
          `UPDATE platform_settings SET
            platform_name = ?, whatsapp_channel_url = ?, whatsapp_reward_amount = ?,
            registration_bonus = ?, min_deposit = ?, min_withdrawal = ?,
            withdrawal_tax_percent = ?, withdrawal_tax_mode = ?,
            tax_payment_method_name = ?, tax_payment_account_number = ?, tax_payment_holder_name = ?,
            level1_percent = ?, level2_percent = ?, level3_percent = ?, team_leader_24h_target = ?,
            discount_enabled = ?, discount_percent = ?,
            spin_reward_amount = COALESCE(?, spin_reward_amount),
            plan_list_poster_url = ?, withdrawal_rules = ?
           WHERE id = 1`,
          [
            String(s.platformName || 'Malika Project'),
            String(s.whatsappChannelUrl || 'https://whatsapp.com/channel/'),
            Number(s.whatsappRewardAmount ?? 50),
            Number(s.registrationBonus ?? 0),
            Number(s.minDeposit ?? 500),
            Number(s.minWithdrawal ?? 300),
            Number(s.withdrawalTaxPercent ?? 5),
            s.withdrawalTaxMode === 'pay_first' ? 'pay_first' : 'deduct_from_amount',
            String(s.taxPaymentMethodName || 'Easypaisa'),
            String(s.taxPaymentAccountNumber || '03451234567'),
            String(s.taxPaymentHolderName || 'Malika Finance Desk'),
            Number(s.level1Percent ?? 10),
            Number(s.level2Percent ?? 4),
            Number(s.level3Percent ?? 2),
            Number(s.teamLeader24hTarget ?? 5000),
            s.discountEnabled ? 1 : 0,
            Number(s.discountPercent ?? 10),
            spinRewardUpdate,
            s.planListPosterUrl ? String(s.planListPosterUrl) : null,
            JSON.stringify(Array.isArray(s.withdrawalRules) ? s.withdrawalRules : []),
          ]
        );
      }

      // Only upsert users that actually changed when change hints or prevDb are available,
      // preventing stale admin snapshots from overwriting concurrent user balance/profile updates.
      const prevUsersArr = Array.isArray(prevDbPayload?.users)
        ? (prevDbPayload!.users as Record<string, unknown>[])
        : null;
      const changedUserIdSet = Array.isArray(hints?.changedUserIds)
        ? new Set(hints!.changedUserIds.map(String))
        : null;

      if (changedUserIdSet !== null) {
        for (const u of users) {
          if (changedUserIdSet.has(String(u.id))) {
            await upsertUserAndProfile(conn, u, true);
          }
        }
      } else if (prevUsersArr !== null) {
        const prevUsersById = new Map(prevUsersArr.map((pu) => [String(pu.id), pu]));
        for (const u of users) {
          const prevU = prevUsersById.get(String(u.id));
          if (!prevU || JSON.stringify(prevU) !== JSON.stringify(u)) {
            await upsertUserAndProfile(conn, u, true);
          }
        }
      } else {
        for (const u of users) {
          await upsertUserAndProfile(conn, u, true);
        }
      }

      for (const p of plans) {
        await conn.query(
          `INSERT INTO investment_plans (
            id, name, price, daily_profit, duration_days, never_expire, first_income_mode, description, is_active, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            name = VALUES(name), price = VALUES(price), daily_profit = VALUES(daily_profit),
            duration_days = VALUES(duration_days), never_expire = VALUES(never_expire),
            first_income_mode = VALUES(first_income_mode), description = VALUES(description),
            is_active = VALUES(is_active)`,
          [
            String(p.id),
            String(p.name),
            Number(p.price),
            Number(p.dailyProfit),
            Number(p.durationDays ?? 30),
            p.neverExpire ? 1 : 0,
            p.firstIncomeMode === 'after_24h' ? 'after_24h' : 'instant',
            String(p.description || ''),
            p.isActive ? 1 : 0,
            toMysqlDatetime(p.createdAt ? String(p.createdAt) : new Date()),
          ]
        );
      }

      const deletedPlanIds = new Set<string>(
        Array.isArray(hints?.deletedIds?.plans) ? hints!.deletedIds!.plans.map(String) : []
      );
      const prevPlans = Array.isArray(prevDbPayload?.plans)
        ? (prevDbPayload!.plans as { id: string }[])
        : [];
      const currentPlanIds = new Set(plans.map((p) => String(p.id)));
      for (const oldP of prevPlans) {
        if (!currentPlanIds.has(String(oldP.id))) {
          deletedPlanIds.add(String(oldP.id));
        }
      }
      for (const delId of deletedPlanIds) {
        await conn.query('DELETE FROM investment_plans WHERE id = ?', [delId]);
      }

      for (const m of paymentMethods) {
        await conn.query(
          `INSERT INTO payment_methods (
            id, name, logo_url, account_number, holder_name, is_available, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            name = VALUES(name), logo_url = VALUES(logo_url), account_number = VALUES(account_number),
            holder_name = VALUES(holder_name), is_available = VALUES(is_available)`,
          [
            String(m.id),
            String(m.name),
            String(m.logoUrl || ''),
            String(m.accountNumber || ''),
            String(m.holderName || ''),
            m.isAvailable ? 1 : 0,
            toMysqlDatetime(m.createdAt ? String(m.createdAt) : new Date()),
          ]
        );
      }

      const deletedMethodIds = new Set<string>(
        Array.isArray(hints?.deletedIds?.paymentMethods)
          ? hints!.deletedIds!.paymentMethods.map(String)
          : []
      );
      const prevMethods = Array.isArray(prevDbPayload?.paymentMethods)
        ? (prevDbPayload!.paymentMethods as { id: string }[])
        : [];
      const currentMethodIds = new Set(paymentMethods.map((m) => String(m.id)));
      for (const oldM of prevMethods) {
        if (!currentMethodIds.has(String(oldM.id))) {
          deletedMethodIds.add(String(oldM.id));
        }
      }
      for (const delId of deletedMethodIds) {
        await conn.query('DELETE FROM payment_methods WHERE id = ?', [delId]);
      }

      for (const pc of promoCodes) {
        await conn.query(
          `INSERT INTO promo_codes (id, code, reward_amount, max_uses, used_by_user_ids, is_active, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             code = VALUES(code), reward_amount = VALUES(reward_amount), max_uses = VALUES(max_uses),
             is_active = VALUES(is_active)`,
          [
            String(pc.id),
            String(pc.code).toUpperCase(),
            Number(pc.rewardAmount),
            Number(pc.maxUses ?? 100),
            JSON.stringify(Array.isArray(pc.usedByUserIds) ? pc.usedByUserIds : []),
            pc.isActive ? 1 : 0,
            toMysqlDatetime(pc.createdAt ? String(pc.createdAt) : new Date()),
          ]
        );
      }

      const deletedPromoIds = new Set<string>(
        Array.isArray(hints?.deletedIds?.promoCodes) ? hints!.deletedIds!.promoCodes.map(String) : []
      );
      const prevPromos = Array.isArray(prevDbPayload?.promoCodes)
        ? (prevDbPayload!.promoCodes as { id: string }[])
        : [];
      const currentPromoIds = new Set(promoCodes.map((pc) => String(pc.id)));
      for (const oldPc of prevPromos) {
        if (!currentPromoIds.has(String(oldPc.id))) {
          deletedPromoIds.add(String(oldPc.id));
        }
      }
      for (const delId of deletedPromoIds) {
        await conn.query('DELETE FROM promo_codes WHERE id = ?', [delId]);
      }

      for (const up of userPlans) {
        await conn.query(
          `INSERT INTO user_plans (
            id, user_id, plan_id, plan_name, invested_amount, daily_profit, never_expire,
            first_income_mode, activated_at, next_payout_at, last_payout_at, expires_at,
            total_cycles_paid, status, activated_by_admin, is_leader_plan,
            team_leader_target, target_deadline, target_achieved
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            next_payout_at = VALUES(next_payout_at), last_payout_at = VALUES(last_payout_at),
            total_cycles_paid = VALUES(total_cycles_paid), status = VALUES(status),
            target_achieved = VALUES(target_achieved)`,
          [
            String(up.id),
            String(up.userId),
            String(up.planId),
            String(up.planName),
            Number(up.investedAmount),
            Number(up.dailyProfit),
            up.neverExpire ? 1 : 0,
            up.firstIncomeMode === 'after_24h' ? 'after_24h' : 'instant',
            toMysqlDatetime(String(up.activatedAt)),
            toMysqlDatetime(String(up.nextPayoutAt)),
            toMysqlDatetime(up.lastPayoutAt ? String(up.lastPayoutAt) : null),
            toMysqlDatetime(up.expiresAt ? String(up.expiresAt) : null),
            Number(up.totalCyclesPaid ?? 0),
            up.status === 'expired' ? 'expired' : up.status === 'completed' ? 'completed' : 'active',
            up.activatedByAdmin ? 1 : 0,
            up.isLeaderPlan ? 1 : 0,
            up.teamLeaderTarget !== undefined ? Number(up.teamLeaderTarget) : null,
            toMysqlDatetime(up.targetDeadline ? String(up.targetDeadline) : null),
            up.targetAchieved ? 1 : 0,
          ]
        );
      }

      const deletedUserPlanIds = new Set<string>(
        Array.isArray(hints?.deletedIds?.userPlans) ? hints!.deletedIds!.userPlans.map(String) : []
      );
      const prevUserPlans = Array.isArray(prevDbPayload?.userPlans)
        ? (prevDbPayload!.userPlans as { id: string }[])
        : [];
      const currentUserPlanIds = new Set(userPlans.map((up) => String(up.id)));
      for (const oldUp of prevUserPlans) {
        if (!currentUserPlanIds.has(String(oldUp.id))) {
          deletedUserPlanIds.add(String(oldUp.id));
        }
      }
      for (const delId of deletedUserPlanIds) {
        await conn.query('DELETE FROM user_plans WHERE id = ?', [delId]);
      }

      for (const d of deposits) {
        await conn.query(
          `INSERT INTO deposits (
            id, user_id, user_name, user_phone, plan_id, plan_name, amount, method_id, method_name,
            screenshot_url, transaction_note, status, created_at, reviewed_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            status = IF(deposits.status = 'pending', VALUES(status), deposits.status),
            reviewed_at = COALESCE(deposits.reviewed_at, VALUES(reviewed_at))`,
          [
            String(d.id),
            String(d.userId),
            String(d.userName),
            String(d.userPhone),
            String(d.planId),
            String(d.planName),
            Number(d.amount),
            String(d.methodId),
            String(d.methodName),
            String(d.screenshotUrl),
            String(d.transactionNote || ''),
            String(d.status || 'pending'),
            toMysqlDatetime(String(d.createdAt)),
            toMysqlDatetime(d.reviewedAt ? String(d.reviewedAt) : null),
          ]
        );
      }

      for (const w of withdrawals) {
        await conn.query(
          `INSERT INTO withdrawals (
            id, user_id, user_name, user_phone, method_name, account_number, holder_name,
            gross_amount, tax_percent, tax_amount, net_amount, tax_mode,
            tax_payment_screenshot_url, tax_transaction_note, status, created_at, reviewed_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            status = IF(withdrawals.status = 'pending', VALUES(status), withdrawals.status),
            reviewed_at = COALESCE(withdrawals.reviewed_at, VALUES(reviewed_at))`,
          [
            String(w.id),
            String(w.userId),
            String(w.userName),
            String(w.userPhone),
            String(w.methodName),
            String(w.accountNumber),
            String(w.holderName),
            Number(w.grossAmount),
            Number(w.taxPercent),
            Number(w.taxAmount),
            Number(w.netAmount),
            w.taxMode === 'pay_first' ? 'pay_first' : 'deduct_from_amount',
            w.taxPaymentScreenshotUrl ? String(w.taxPaymentScreenshotUrl) : null,
            w.taxTransactionNote ? String(w.taxTransactionNote) : null,
            String(w.status || 'pending'),
            toMysqlDatetime(String(w.createdAt)),
            toMysqlDatetime(w.reviewedAt ? String(w.reviewedAt) : null),
          ]
        );
      }

      for (const p of proofs) {
        await conn.query(
          `INSERT INTO withdrawal_proofs (
            id, user_id, user_name, screenshot_url, comment, reward_amount, status, created_at, reviewed_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            reward_amount = IF(withdrawal_proofs.status = 'pending', VALUES(reward_amount), withdrawal_proofs.reward_amount),
            status = IF(withdrawal_proofs.status = 'pending', VALUES(status), withdrawal_proofs.status),
            reviewed_at = COALESCE(withdrawal_proofs.reviewed_at, VALUES(reviewed_at))`,
          [
            String(p.id),
            String(p.userId),
            String(p.userName),
            String(p.screenshotUrl),
            String(p.comment || ''),
            Number(p.rewardAmount ?? 0),
            String(p.status || 'pending'),
            toMysqlDatetime(String(p.createdAt)),
            toMysqlDatetime(p.reviewedAt ? String(p.reviewedAt) : null),
          ]
        );
      }

      const deletedProofIds = new Set<string>(
        Array.isArray(hints?.deletedIds?.proofs) ? hints!.deletedIds!.proofs.map(String) : []
      );
      const prevProofs = Array.isArray(prevDbPayload?.proofs)
        ? (prevDbPayload!.proofs as { id: string }[])
        : [];
      const currentProofIds = new Set(proofs.map((p) => String(p.id)));
      for (const oldPrf of prevProofs) {
        if (!currentProofIds.has(String(oldPrf.id))) {
          deletedProofIds.add(String(oldPrf.id));
        }
      }
      for (const delId of deletedProofIds) {
        await conn.query('DELETE FROM withdrawal_proofs WHERE id = ?', [delId]);
      }

      for (const t of whatsappTasks) {
        await conn.query(
          `INSERT INTO whatsapp_tasks (
            id, user_id, user_name, user_phone, screenshot_url, reward_amount, status, created_at, reviewed_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            status = IF(whatsapp_tasks.status = 'pending', VALUES(status), whatsapp_tasks.status),
            reviewed_at = COALESCE(whatsapp_tasks.reviewed_at, VALUES(reviewed_at))`,
          [
            String(t.id),
            String(t.userId),
            String(t.userName),
            String(t.userPhone),
            String(t.screenshotUrl),
            Number(t.rewardAmount),
            String(t.status || 'pending'),
            toMysqlDatetime(String(t.createdAt)),
            toMysqlDatetime(t.reviewedAt ? String(t.reviewedAt) : null),
          ]
        );
      }

      for (const tx of transactions) {
        await conn.query(
          `INSERT IGNORE INTO transactions (
            id, user_id, type, title, amount, tax_amount, net_amount, meta, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            String(tx.id),
            String(tx.userId),
            String(tx.type),
            String(tx.title),
            Number(tx.amount),
            tx.taxAmount !== undefined && tx.taxAmount !== null ? Number(tx.taxAmount) : null,
            tx.netAmount !== undefined && tx.netAmount !== null ? Number(tx.netAmount) : null,
            tx.meta ? String(tx.meta) : null,
            toMysqlDatetime(String(tx.createdAt)),
          ]
        );
      }

      for (const c of chatRelayQueue) {
        await conn.query(
          `INSERT INTO chat_messages (
            id, thread_user_id, thread_user_name, sender_role, sender_name, text, image_url, seen_by_recipient, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
          ON DUPLICATE KEY UPDATE text = VALUES(text), image_url = VALUES(image_url)`,
          [
            String(c.id),
            String(c.threadUserId),
            String(c.threadUserName || c.senderName || 'User'),
            c.senderRole === 'admin' ? 'admin' : c.senderRole === 'ai' ? 'ai' : 'user',
            String(c.senderName || 'Admin'),
            String(c.text || ''),
            c.imageUrl ? String(c.imageUrl) : null,
            toMysqlDatetime(String(c.createdAt)),
          ]
        );
      }
      return;
    }

    // =========================================================================
    // NORMAL USER ROLE: Strictly scoped to authUser.id (no privilege escalation)
    // =========================================================================
    const uid = authUser.id;
    const selfPayload = users.find((u) => String(u.id) === uid);
    if (selfPayload) {
      // Only allow updating own bound payout profile and pending WhatsApp screenshot
      const nextWhatsappStatus =
        authUser.whatsappRewardStatus === 'approved'
          ? 'approved'
          : selfPayload.whatsappRewardStatus === 'pending'
          ? 'pending'
          : authUser.whatsappRewardStatus;

      await conn.query(
        `INSERT INTO profiles (
          user_id, whatsapp_reward_status, whatsapp_screenshot_url,
          bound_method_name, bound_account_number, bound_holder_name
        ) VALUES (?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          whatsapp_reward_status = VALUES(whatsapp_reward_status),
          whatsapp_screenshot_url = VALUES(whatsapp_screenshot_url),
          bound_method_name = VALUES(bound_method_name),
          bound_account_number = VALUES(bound_account_number),
          bound_holder_name = VALUES(bound_holder_name)`,
        [
          uid,
          nextWhatsappStatus,
          selfPayload.whatsappScreenshotUrl
            ? String(selfPayload.whatsappScreenshotUrl)
            : authUser.whatsappScreenshotUrl ?? null,
          selfPayload.boundMethodName ? String(selfPayload.boundMethodName) : authUser.boundMethodName ?? null,
          selfPayload.boundAccountNumber
            ? String(selfPayload.boundAccountNumber)
            : authUser.boundAccountNumber ?? null,
          selfPayload.boundHolderName ? String(selfPayload.boundHolderName) : authUser.boundHolderName ?? null,
        ]
      );
    }

    // Insert only new pending deposits belonging to authUser (validated against plan & method)
    for (const d of deposits) {
      if (String(d.userId) !== uid) continue;
      const planId = String(d.planId || '').trim();
      const methodId = String(d.methodId || '').trim();
      if (!planId || !methodId || !d.screenshotUrl) continue;

      const [[planRows], [methodRows], [depSettingsRows]] = await Promise.all([
        conn.query<RowDataPacket[]>(
          'SELECT id, name, price, is_active FROM investment_plans WHERE id = ? LIMIT 1',
          [planId]
        ),
        conn.query<RowDataPacket[]>(
          'SELECT id, name, is_available FROM payment_methods WHERE id = ? LIMIT 1',
          [methodId]
        ),
        conn.query<RowDataPacket[]>(
          'SELECT discount_enabled, discount_percent FROM platform_settings WHERE id = 1 LIMIT 1'
        ),
      ]);
      const dbPlan = planRows[0];
      const dbMethod = methodRows[0];
      if (!dbPlan || !dbPlan.is_active || !dbMethod || !dbMethod.is_available) continue;

      const basePrice = Number(dbPlan.price);
      const discEnabled = Boolean(depSettingsRows[0]?.discount_enabled);
      const discPct = discEnabled ? Math.min(90, Math.max(0, Number(depSettingsRows[0]?.discount_percent || 0))) : 0;
      const expectedPrice =
        discPct > 0 ? Math.max(1, Math.round(basePrice * (1 - discPct / 100))) : basePrice;

      const [[existingPending]] = [
        await conn.query<RowDataPacket[]>(
          "SELECT id FROM deposits WHERE user_id = ? AND plan_id = ? AND status = 'pending' LIMIT 1",
          [uid, planId]
        ),
      ];
      if (existingPending.length > 0) continue;

      await conn.query(
        `INSERT IGNORE INTO deposits (
          id, user_id, user_name, user_phone, plan_id, plan_name, amount, method_id, method_name,
          screenshot_url, transaction_note, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
        [
          String(d.id),
          uid,
          authUser.name,
          authUser.phone,
          planId,
          String(dbPlan.name),
          expectedPrice,
          methodId,
          String(dbMethod.name),
          String(d.screenshotUrl),
          String(d.transactionNote || ''),
          toMysqlDatetime(String(d.createdAt)),
        ]
      );
    }

    // Insert new pending withdrawals belonging to authUser & deduct server-verified balance atomically
    for (const w of withdrawals) {
      if (String(w.userId) !== uid) continue;
      const [[existingWd]] = [
        await conn.query<RowDataPacket[]>('SELECT id FROM withdrawals WHERE id = ? LIMIT 1', [
          String(w.id),
        ]),
      ];
      if (existingWd.length > 0) continue;

      const [[existingPendingWd]] = [
        await conn.query<RowDataPacket[]>(
          "SELECT id FROM withdrawals WHERE user_id = ? AND status = 'pending' LIMIT 1",
          [uid]
        ),
      ];
      if (existingPendingWd.length > 0) continue;

      const gross = Math.floor(Number(w.grossAmount));
      if (!Number.isFinite(gross) || gross <= 0) continue;

      const [[curUserRow]] = [
        await conn.query<RowDataPacket[]>('SELECT balance FROM users WHERE id = ? FOR UPDATE', [uid]),
      ];
      const serverBalance = Number(curUserRow[0]?.balance ?? 0);
      if (gross > serverBalance) continue;

      const [[settingsRow]] = [
        await conn.query<RowDataPacket[]>('SELECT * FROM platform_settings WHERE id = 1 LIMIT 1'),
      ];
      const minW = Number(settingsRow[0]?.min_withdrawal ?? 200);
      const taxPct = Number(settingsRow[0]?.withdrawal_tax_percent ?? 10);
      const taxMode = settingsRow[0]?.withdrawal_tax_mode === 'pay_first' ? 'pay_first' : 'deduct_from_amount';
      if (gross < minW) continue;

      const taxAmt = Math.max(0, Math.round((gross * taxPct) / 100));
      const netAmt = taxMode === 'pay_first' ? gross : Math.max(0, gross - taxAmt);

      await conn.query('UPDATE users SET balance = balance - ? WHERE id = ?', [gross, uid]);
      await conn.query(
        `INSERT INTO withdrawals (
          id, user_id, user_name, user_phone, method_name, account_number, holder_name,
          gross_amount, tax_percent, tax_amount, net_amount, tax_mode,
          tax_payment_screenshot_url, tax_transaction_note, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
        [
          String(w.id),
          uid,
          authUser.name,
          authUser.phone,
          String(w.methodName),
          String(w.accountNumber),
          String(w.holderName),
          gross,
          taxPct,
          taxAmt,
          netAmt,
          taxMode,
          w.taxPaymentScreenshotUrl ? String(w.taxPaymentScreenshotUrl) : null,
          w.taxTransactionNote ? String(w.taxTransactionNote) : null,
          toMysqlDatetime(String(w.createdAt)),
        ]
      );
      await conn.query(
        `INSERT IGNORE INTO transactions (id, user_id, type, title, amount, tax_amount, net_amount, meta, created_at)
         VALUES (?, ?, 'withdrawal', ?, ?, ?, ?, ?, ?)`,
        [
          `tx-wd-${String(w.id)}`,
          uid,
          `Withdrawal via ${String(w.methodName)}`,
          gross,
          taxAmt,
          netAmt,
          `Pending · ${String(w.accountNumber)}${taxMode === 'pay_first' ? ' · Advance Tax Submitted' : ''}`,
          toMysqlDatetime(String(w.createdAt)),
        ]
      );
    }

    // Insert new pending withdrawal proofs belonging to authUser
    for (const p of proofs) {
      if (String(p.userId) !== uid) continue;
      await conn.query(
        `INSERT IGNORE INTO withdrawal_proofs (
          id, user_id, user_name, screenshot_url, comment, reward_amount, status, created_at
        ) VALUES (?, ?, ?, ?, ?, 0, 'pending', ?)`,
        [
          String(p.id),
          uid,
          authUser.name,
          String(p.screenshotUrl),
          String(p.comment || ''),
          toMysqlDatetime(String(p.createdAt)),
        ]
      );
    }

    // Insert new pending WhatsApp channel submissions belonging to authUser
    for (const t of whatsappTasks) {
      if (String(t.userId) !== uid) continue;

      const [[userProf]] = [
        await conn.query<RowDataPacket[]>(
          "SELECT whatsapp_reward_status FROM profiles WHERE user_id = ? LIMIT 1",
          [uid]
        ),
      ];
      if (userProf[0]?.whatsapp_reward_status === 'approved') continue;

      const [[existingApproved]] = [
        await conn.query<RowDataPacket[]>(
          "SELECT id FROM whatsapp_tasks WHERE user_id = ? AND status = 'approved' LIMIT 1",
          [uid]
        ),
      ];
      if (existingApproved.length > 0) continue;

      const [[existingPending]] = [
        await conn.query<RowDataPacket[]>(
          "SELECT id FROM whatsapp_tasks WHERE user_id = ? AND status = 'pending' LIMIT 1",
          [uid]
        ),
      ];
      if (existingPending.length > 0) continue;

      await conn.query(
        `INSERT IGNORE INTO whatsapp_tasks (
          id, user_id, user_name, user_phone, screenshot_url, reward_amount, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
        [
          String(t.id),
          uid,
          authUser.name,
          authUser.phone,
          String(t.screenshotUrl),
          Number(t.rewardAmount ?? 50),
          toMysqlDatetime(String(t.createdAt)),
        ]
      );
    }

    // Server-validated Promo Code redemptions
    for (const pc of promoCodes) {
      const usedArr = Array.isArray(pc.usedByUserIds) ? (pc.usedByUserIds as string[]) : [];
      if (!usedArr.includes(uid)) continue;
      const [promoRows] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM promo_codes WHERE id = ? FOR UPDATE',
        [String(pc.id)]
      );
      const dbPromo = promoRows[0];
      if (!dbPromo || !dbPromo.is_active) continue;
      const existingUsed = parseJsonField<string[]>(dbPromo.used_by_user_ids, []);
      if (existingUsed.includes(uid) || existingUsed.length >= Number(dbPromo.max_uses)) continue;

      const reward = Math.max(0, Number(dbPromo.reward_amount));
      const nextUsed = [...existingUsed, uid];
      await conn.query('UPDATE promo_codes SET used_by_user_ids = ? WHERE id = ?', [
        JSON.stringify(nextUsed),
        String(dbPromo.id),
      ]);
      await conn.query(
        'UPDATE users SET balance = balance + ?, total_earned = total_earned + ?, task_reward_earned = task_reward_earned + ? WHERE id = ?',
        [reward, reward, reward, uid]
      );
      await conn.query(
        `INSERT IGNORE INTO transactions (id, user_id, type, title, amount, meta, created_at)
         VALUES (?, ?, 'promo_reward', ?, ?, 'Instant Bonus Credit', ?)`,
        [
          `tx-promo-${String(dbPromo.id)}-${uid}`,
          uid,
          `Promo Code Redeemed (${String(dbPromo.code)})`,
          reward,
          toMysqlDatetime(new Date()),
        ]
      );
    }

    // Plan daily incomes and Team Leader 24h targets are processed atomically server-side
    // via processServerDueIncomesAndTargets().

    // Chat messages authored by authUser (skip if user is chat-blocked)
    if (!authUser.isChatBlocked) {
      for (const c of chatRelayQueue) {
        if (String(c.threadUserId) !== uid || c.senderRole !== 'user') continue;
      await conn.query(
        `INSERT IGNORE INTO chat_messages (
          id, thread_user_id, thread_user_name, sender_role, sender_name, text, image_url, seen_by_recipient, created_at
        ) VALUES (?, ?, ?, 'user', ?, ?, ?, 0, ?)`,
        [
          String(c.id),
          uid,
          authUser.name,
          authUser.name,
          String(c.text || ''),
          c.imageUrl ? String(c.imageUrl) : null,
          toMysqlDatetime(String(c.createdAt)),
        ]
      );
      }
    }
  });
}
