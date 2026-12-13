import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AppDatabase,
  ChatMessage,
  DepositRequest,
  InvestmentPlan,
  PaymentMethod,
  PlatformSettings,
  PromoCode,
  Transaction,
  User,
  UserPlan,
  WithdrawalProof,
  WithdrawalRequest,
  WhatsappTaskSubmission,
} from '../types';

const DEFAULT_SUPABASE_URL = 'https://caxiznokgxapssxcwomt.supabase.co';
const DEFAULT_PUBLISHABLE_ANON_KEY = 'sb_publishable_kud03kv6iZ_NV9hfxdyAvQ_hjLu7xwz';

const supabaseUrl =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || DEFAULT_SUPABASE_URL;

const supabaseAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
  DEFAULT_PUBLISHABLE_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient = createClient(supabaseUrl, supabaseAnonKey);

export interface SupabaseSyncDiagnostics {
  connected: boolean;
  permissionDenied: boolean;
  lastError: string | null;
}

let lastDiagnostics: SupabaseSyncDiagnostics = {
  connected: false,
  permissionDenied: false,
  lastError: null,
};

export function getSupabaseDiagnostics(): SupabaseSyncDiagnostics {
  return lastDiagnostics;
}

// ============================================================================
// Relational Row Mappers (Supabase PostgreSQL <-> TypeScript)
// ============================================================================

function mapSettingsFromRow(
  row: Record<string, unknown>,
  fallback: PlatformSettings,
  extras?: Partial<PlatformSettings> | null
): PlatformSettings {
  return {
    platformName: String(row.platform_name ?? fallback.platformName),
    imgbbApiKey: String(row.imgbb_api_key ?? fallback.imgbbApiKey),
    whatsappChannelUrl: String(row.whatsapp_channel_url ?? fallback.whatsappChannelUrl),
    whatsappRewardAmount: Number(row.whatsapp_reward_amount ?? fallback.whatsappRewardAmount),
    registrationBonus: Number(row.registration_bonus ?? fallback.registrationBonus),
    minDeposit: Number(row.min_deposit ?? fallback.minDeposit),
    minWithdrawal: Number(row.min_withdrawal ?? fallback.minWithdrawal),
    withdrawalTaxPercent: Number(row.withdrawal_tax_percent ?? fallback.withdrawalTaxPercent),
    withdrawalTaxMode:
      (extras?.withdrawalTaxMode as PlatformSettings['withdrawalTaxMode']) ??
      (row.withdrawal_tax_mode as PlatformSettings['withdrawalTaxMode']) ??
      fallback.withdrawalTaxMode ??
      'deduct_from_amount',
    taxPaymentMethodName:
      extras?.taxPaymentMethodName ??
      (row.tax_payment_method_name ? String(row.tax_payment_method_name) : fallback.taxPaymentMethodName),
    taxPaymentAccountNumber:
      extras?.taxPaymentAccountNumber ??
      (row.tax_payment_account_number ? String(row.tax_payment_account_number) : fallback.taxPaymentAccountNumber),
    taxPaymentHolderName:
      extras?.taxPaymentHolderName ??
      (row.tax_payment_holder_name ? String(row.tax_payment_holder_name) : fallback.taxPaymentHolderName),
    level1Percent: Number(row.level1_percent ?? fallback.level1Percent),
    level2Percent: Number(row.level2_percent ?? fallback.level2Percent),
    level3Percent: Number(row.level3_percent ?? fallback.level3Percent),
    teamLeader24hTarget: Number(row.team_leader_24h_target ?? fallback.teamLeader24hTarget),
    discountEnabled: Boolean(extras?.discountEnabled ?? row.discount_enabled ?? fallback.discountEnabled),
    discountPercent: Number(extras?.discountPercent ?? row.discount_percent ?? fallback.discountPercent),
    planListPosterUrl:
      extras?.planListPosterUrl ??
      (row.plan_list_poster_url ? String(row.plan_list_poster_url) : fallback.planListPosterUrl),
    withdrawalRules:
      Array.isArray(row.withdrawal_rules) && row.withdrawal_rules.length > 0
        ? (row.withdrawal_rules as string[])
        : fallback.withdrawalRules,
  };
}

function mapUserFromRow(r: Record<string, unknown>): User {
  return {
    id: String(r.id),
    name: String(r.name),
    phone: String(r.phone),
    passwordHash: String(r.password_hash || ''),
    role: r.role === 'admin' ? 'admin' : 'user',
    isTeamLeader: Boolean(r.is_team_leader),
    referralCode: String(r.referral_code),
    referredByCode: r.referred_by_code ? String(r.referred_by_code) : null,
    joinedViaLink: Boolean(r.joined_via_link),
    balance: Number(r.balance ?? 0),
    totalInvested: Number(r.total_invested ?? 0),
    totalEarned: Number(r.total_earned ?? 0),
    totalWithdrawn: Number(r.total_withdrawn ?? 0),
    referralCommissionEarned: Number(r.referral_commission_earned ?? 0),
    taskRewardEarned: Number(r.task_reward_earned ?? 0),
    whatsappRewardStatus: (r.whatsapp_reward_status as User['whatsappRewardStatus']) || 'none',
    whatsappScreenshotUrl: r.whatsapp_screenshot_url ? String(r.whatsapp_screenshot_url) : undefined,
    boundMethodName: r.bound_method_name ? String(r.bound_method_name) : undefined,
    boundAccountNumber: r.bound_account_number ? String(r.bound_account_number) : undefined,
    boundHolderName: r.bound_holder_name ? String(r.bound_holder_name) : undefined,
    createdAt: String(r.created_at),
  };
}

function mapUserToRow(u: User) {
  return {
    id: u.id,
    name: u.name,
    phone: u.phone,
    password_hash: u.passwordHash,
    role: u.role,
    is_team_leader: u.isTeamLeader,
    referral_code: u.referralCode,
    referred_by_code: u.referredByCode,
    joined_via_link: u.joinedViaLink,
    balance: u.balance,
    total_invested: u.totalInvested,
    total_earned: u.totalEarned,
    total_withdrawn: u.totalWithdrawn,
    referral_commission_earned: u.referralCommissionEarned,
    task_reward_earned: u.taskRewardEarned,
    whatsapp_reward_status: u.whatsappRewardStatus,
    whatsapp_screenshot_url: u.whatsappScreenshotUrl ?? null,
    bound_method_name: u.boundMethodName ?? null,
    bound_account_number: u.boundAccountNumber ?? null,
    bound_holder_name: u.boundHolderName ?? null,
    created_at: u.createdAt,
  };
}

function mapPlanFromRow(r: Record<string, unknown>): InvestmentPlan {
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
    createdAt: String(r.created_at),
  };
}

function mapPlanToRow(p: InvestmentPlan) {
  return {
    id: p.id,
    name: p.name,
    price: p.price,
    daily_profit: p.dailyProfit,
    duration_days: p.durationDays,
    never_expire: p.neverExpire,
    first_income_mode: p.firstIncomeMode,
    description: p.description,
    is_active: p.isActive,
    created_at: p.createdAt,
  };
}

function mapMethodFromRow(r: Record<string, unknown>): PaymentMethod {
  return {
    id: String(r.id),
    name: String(r.name),
    logoUrl: String(r.logo_url || ''),
    accountNumber: String(r.account_number),
    holderName: String(r.holder_name || ''),
    isAvailable: Boolean(r.is_available),
    createdAt: String(r.created_at),
  };
}

function mapMethodToRow(m: PaymentMethod) {
  return {
    id: m.id,
    name: m.name,
    logo_url: m.logoUrl,
    account_number: m.accountNumber,
    holder_name: m.holderName,
    is_available: m.isAvailable,
    created_at: m.createdAt,
  };
}

function mapUserPlanFromRow(
  r: Record<string, unknown>,
  extra?: Partial<UserPlan>
): UserPlan {
  const rawStatus = extra?.status ?? (r.status as UserPlan['status']);
  const status: UserPlan['status'] =
    rawStatus === 'expired' ? 'expired' : rawStatus === 'completed' ? 'completed' : 'active';
  return {
    id: String(r.id),
    userId: String(r.user_id),
    planId: String(r.plan_id),
    planName: String(r.plan_name),
    investedAmount: Number(r.invested_amount),
    dailyProfit: Number(r.daily_profit),
    neverExpire: Boolean(r.never_expire),
    firstIncomeMode: r.first_income_mode === 'after_24h' ? 'after_24h' : 'instant',
    activatedAt: String(r.activated_at),
    nextPayoutAt: String(r.next_payout_at),
    lastPayoutAt: r.last_payout_at ? String(r.last_payout_at) : undefined,
    expiresAt: r.expires_at ? String(r.expires_at) : null,
    totalCyclesPaid: Number(r.total_cycles_paid ?? 0),
    status,
    activatedByAdmin: Boolean(r.activated_by_admin),
    isLeaderPlan: extra?.isLeaderPlan ?? (r.is_leader_plan !== undefined ? Boolean(r.is_leader_plan) : undefined),
    teamLeaderTarget:
      extra?.teamLeaderTarget ?? (r.team_leader_target !== undefined ? Number(r.team_leader_target) : undefined),
    targetDeadline:
      extra?.targetDeadline ?? (r.target_deadline ? String(r.target_deadline) : undefined),
    targetAchieved:
      extra?.targetAchieved ?? (r.target_achieved !== undefined ? Boolean(r.target_achieved) : undefined),
  };
}

function mapUserPlanToRow(up: UserPlan) {
  return {
    id: up.id,
    user_id: up.userId,
    plan_id: up.planId,
    plan_name: up.planName,
    invested_amount: up.investedAmount,
    daily_profit: up.dailyProfit,
    never_expire: up.neverExpire,
    first_income_mode: up.firstIncomeMode,
    activated_at: up.activatedAt,
    next_payout_at: up.nextPayoutAt,
    last_payout_at: up.lastPayoutAt ?? null,
    expires_at: up.expiresAt ?? null,
    total_cycles_paid: up.totalCyclesPaid,
    status: up.status === 'expired' ? 'completed' : up.status,
    activated_by_admin: up.activatedByAdmin,
  };
}

function mapDepositFromRow(r: Record<string, unknown>): DepositRequest {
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
    status: (r.status as DepositRequest['status']) || 'pending',
    createdAt: String(r.created_at),
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : undefined,
  };
}

function mapDepositToRow(d: DepositRequest) {
  return {
    id: d.id,
    user_id: d.userId,
    user_name: d.userName,
    user_phone: d.userPhone,
    plan_id: d.planId,
    plan_name: d.planName,
    amount: d.amount,
    method_id: d.methodId,
    method_name: d.methodName,
    screenshot_url: d.screenshotUrl,
    transaction_note: d.transactionNote,
    status: d.status,
    created_at: d.createdAt,
    reviewed_at: d.reviewedAt ?? null,
  };
}

function mapWithdrawalFromRow(
  r: Record<string, unknown>,
  extra?: Partial<WithdrawalRequest>
): WithdrawalRequest {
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
    taxMode: extra?.taxMode ?? (r.tax_mode as WithdrawalRequest['taxMode']) ?? undefined,
    taxPaymentScreenshotUrl:
      extra?.taxPaymentScreenshotUrl ??
      (r.tax_payment_screenshot_url ? String(r.tax_payment_screenshot_url) : undefined),
    taxTransactionNote:
      extra?.taxTransactionNote ??
      (r.tax_transaction_note ? String(r.tax_transaction_note) : undefined),
    status: (r.status as WithdrawalRequest['status']) || 'pending',
    createdAt: String(r.created_at),
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : undefined,
  };
}

function mapWithdrawalToRow(w: WithdrawalRequest) {
  return {
    id: w.id,
    user_id: w.userId,
    user_name: w.userName,
    user_phone: w.userPhone,
    method_name: w.methodName,
    account_number: w.accountNumber,
    holder_name: w.holderName,
    gross_amount: w.grossAmount,
    tax_percent: w.taxPercent,
    tax_amount: w.taxAmount,
    net_amount: w.netAmount,
    status: w.status,
    created_at: w.createdAt,
    reviewed_at: w.reviewedAt ?? null,
  };
}

function mapProofFromRow(r: Record<string, unknown>): WithdrawalProof {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    userName: String(r.user_name),
    screenshotUrl: String(r.screenshot_url),
    comment: String(r.comment || ''),
    rewardAmount: Number(r.reward_amount ?? 0),
    status: (r.status as WithdrawalProof['status']) || 'pending',
    createdAt: String(r.created_at),
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : undefined,
  };
}

function mapProofToRow(p: WithdrawalProof) {
  return {
    id: p.id,
    user_id: p.userId,
    user_name: p.userName,
    screenshot_url: p.screenshotUrl,
    comment: p.comment,
    reward_amount: p.rewardAmount,
    status: p.status,
    created_at: p.createdAt,
    reviewed_at: p.reviewedAt ?? null,
  };
}

function mapWhatsappFromRow(r: Record<string, unknown>): WhatsappTaskSubmission {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    userName: String(r.user_name),
    userPhone: String(r.user_phone),
    screenshotUrl: String(r.screenshot_url),
    rewardAmount: Number(r.reward_amount),
    status: (r.status as WhatsappTaskSubmission['status']) || 'pending',
    createdAt: String(r.created_at),
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : undefined,
  };
}

function mapWhatsappToRow(t: WhatsappTaskSubmission) {
  return {
    id: t.id,
    user_id: t.userId,
    user_name: t.userName,
    user_phone: t.userPhone,
    screenshot_url: t.screenshotUrl,
    reward_amount: t.rewardAmount,
    status: t.status,
    created_at: t.createdAt,
    reviewed_at: t.reviewedAt ?? null,
  };
}

function mapTransactionFromRow(r: Record<string, unknown>): Transaction {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    type: r.type as Transaction['type'],
    title: String(r.title),
    amount: Number(r.amount),
    taxAmount: r.tax_amount !== null && r.tax_amount !== undefined ? Number(r.tax_amount) : undefined,
    netAmount: r.net_amount !== null && r.net_amount !== undefined ? Number(r.net_amount) : undefined,
    meta: r.meta ? String(r.meta) : undefined,
    createdAt: String(r.created_at),
  };
}

function mapTransactionToRow(tx: Transaction) {
  return {
    id: tx.id,
    user_id: tx.userId,
    type: tx.type,
    title: tx.title,
    amount: tx.amount,
    tax_amount: tx.taxAmount ?? null,
    net_amount: tx.netAmount ?? null,
    meta: tx.meta ?? null,
    created_at: tx.createdAt,
  };
}

function mapChatFromRow(r: Record<string, unknown>, users: User[]): ChatMessage {
  const threadUser = users.find((u) => u.id === String(r.thread_user_id));
  return {
    id: String(r.id),
    threadUserId: String(r.thread_user_id),
    threadUserName: threadUser?.name || String(r.sender_name || 'User'),
    senderRole: r.sender_role === 'admin' ? 'admin' : 'user',
    senderName: String(r.sender_name || 'User'),
    text: String(r.text || ''),
    imageUrl: r.image_url ? String(r.image_url) : undefined,
    createdAt: String(r.created_at),
  };
}

function mapChatToRow(m: ChatMessage) {
  return {
    id: m.id,
    thread_user_id: m.threadUserId,
    sender_role: m.senderRole,
    sender_name: m.senderName,
    text: m.text,
    image_url: m.imageUrl ?? null,
    seen_by_recipient: false,
    created_at: m.createdAt,
  };
}

// ============================================================================
// Direct Supabase Authentication (Strict Database Persistence)
// ============================================================================

export async function registerUserInSupabase(params: {
  id: string;
  name: string;
  phone: string;
  passwordHash: string;
  referralCode: string;
  enteredReferralCode: string;
  urlHasRef: boolean;
  defaultSettings: PlatformSettings;
  transactionId: string;
}): Promise<{ user: User; db: AppDatabase }> {
  const cleanPhone = params.phone.trim();

  // Check if phone number is already registered in live Supabase users table
  const { data: existingPhone, error: phoneCheckErr } = await supabase
    .from('users')
    .select('id, phone')
    .eq('phone', cleanPhone)
    .maybeSingle();

  if (phoneCheckErr) {
    throw new Error(phoneCheckErr.message || 'Unable to verify phone number with Supabase.');
  }
  if (existingPhone) {
    throw new Error('This mobile number is already registered. Please sign in.');
  }

  let validRefCode: string | null = null;
  const cleanedRefInput = params.enteredReferralCode.trim().replace(/\s+/g, '').toUpperCase();
  if (cleanedRefInput) {
    let resolvedViaApi = false;
    try {
      const apiRes = await fetch('/api/auth/resolve-referral', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: cleanedRefInput }),
      });
      if (apiRes.status === 404) {
        throw new Error('Referral code not found. Leave it blank if you do not have one.');
      }
      if (apiRes.ok && apiRes.status !== 204) {
        const json = (await apiRes.json()) as { referralCode?: string | null };
        if (json.referralCode) {
          validRefCode = json.referralCode;
          resolvedViaApi = true;
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('Referral code not found')) {
        throw err;
      }
    }

    if (!resolvedViaApi) {
      const { data: uplineRow, error: refErr } = await supabase
        .from('users')
        .select('referral_code')
        .ilike('referral_code', cleanedRefInput)
        .maybeSingle();

      if (refErr) {
        throw new Error('Could not validate referral code with Supabase.');
      }
      if (!uplineRow) {
        throw new Error('Referral code not found. Leave it blank if you do not have one.');
      }
      validRefCode = String(uplineRow.referral_code);
    }
  }

  // Pull current registration bonus directly from Supabase platform_settings
  const { data: settingsRow } = await supabase
    .from('platform_settings')
    .select('registration_bonus')
    .eq('id', 1)
    .maybeSingle();

  const bonus = Math.max(
    0,
    Number(settingsRow?.registration_bonus ?? params.defaultSettings.registrationBonus ?? 0)
  );
  const nowIso = new Date().toISOString();

  const newUser: User = {
    id: params.id,
    name: params.name.trim(),
    phone: cleanPhone,
    passwordHash: params.passwordHash,
    role: 'user',
    isTeamLeader: false,
    referralCode: params.referralCode,
    referredByCode: validRefCode,
    joinedViaLink: Boolean(validRefCode && params.urlHasRef),
    balance: bonus,
    totalInvested: 0,
    totalEarned: bonus,
    totalWithdrawn: 0,
    referralCommissionEarned: 0,
    taskRewardEarned: 0,
    whatsappRewardStatus: 'none',
    createdAt: nowIso,
  };

  // Try server endpoint first if configured, otherwise direct Supabase insert
  let insertedViaApi = false;
  try {
    const apiRes = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user: newUser,
        bonusTransaction:
          bonus > 0
            ? {
                id: params.transactionId,
                userId: newUser.id,
                type: 'signup_bonus',
                title: 'Welcome Registration Bonus',
                amount: bonus,
                meta: 'Credited on account registration',
                createdAt: nowIso,
              }
            : null,
      }),
    });
    if (apiRes.ok) {
      insertedViaApi = true;
    } else if (apiRes.status !== 204) {
      const errBody = await apiRes.json().catch(() => ({}));
      if (errBody?.error) {
        throw new Error(String(errBody.error));
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('already registered')) {
      throw err;
    }
  }

  if (!insertedViaApi) {
    const { data: insertedRow, error: insertErr } = await supabase
      .from('users')
      .insert(mapUserToRow(newUser))
      .select('*')
      .single();

    if (insertErr || !insertedRow) {
      throw new Error(insertErr?.message || 'Failed to save your account in Supabase.');
    }

    if (bonus > 0) {
      const { error: txErr } = await supabase.from('transactions').insert({
        id: params.transactionId,
        user_id: newUser.id,
        type: 'signup_bonus',
        title: 'Welcome Registration Bonus',
        amount: bonus,
        tax_amount: null,
        net_amount: null,
        meta: 'Credited on account registration',
        created_at: nowIso,
      });
      if (txErr) {
        console.warn('Signup bonus transaction warning:', txErr.message);
      }
    }
  }

  const freshDb = await pullSupabaseState(params.defaultSettings);
  if (!freshDb) {
    throw new Error('Account saved, but failed to load dashboard from Supabase.');
  }

  const savedUser = freshDb.users.find((u) => u.id === newUser.id) || newUser;
  return { user: savedUser, db: freshDb };
}

export async function loginUserInSupabase(params: {
  phone: string;
  passwordHash: string;
  defaultSettings: PlatformSettings;
}): Promise<{ user: User; db: AppDatabase }> {
  const cleanPhone = params.phone.trim();

  // Check API login first if server Service Role is active
  try {
    const apiRes = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: cleanPhone, passwordHash: params.passwordHash }),
    });
    if (apiRes.status === 401 || apiRes.status === 404) {
      const body = await apiRes.json().catch(() => ({}));
      throw new Error(body?.error || 'Invalid phone number or password.');
    }
    if (apiRes.ok) {
      const json = (await apiRes.json()) as { user: User };
      const freshDb = await pullSupabaseState(params.defaultSettings);
      if (!freshDb) {
        throw new Error('Authenticated, but could not load Supabase dashboard data.');
      }
      return { user: json.user, db: freshDb };
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Invalid') ||
        err.message.includes('No account') ||
        err.message.includes('Incorrect'))
    ) {
      throw err;
    }
  }

  // Direct Supabase lookup via Anon client
  const { data: userRow, error: queryErr } = await supabase
    .from('users')
    .select('*')
    .eq('phone', cleanPhone)
    .maybeSingle();

  if (queryErr) {
    throw new Error(queryErr.message || 'Unable to connect to Supabase authentication.');
  }
  if (!userRow) {
    throw new Error('No account found with this mobile number.');
  }

  const mappedUser = mapUserFromRow(userRow as Record<string, unknown>);
  if (mappedUser.passwordHash !== params.passwordHash) {
    throw new Error('Incorrect password. Please try again.');
  }

  const freshDb = await pullSupabaseState(params.defaultSettings);
  if (!freshDb) {
    throw new Error('Could not load dashboard data from Supabase.');
  }

  return { user: mappedUser, db: freshDb };
}

// ============================================================================
// Live Relational Pull & Push
// ============================================================================

export async function pullSupabaseState(defaultSettings: PlatformSettings): Promise<AppDatabase | null> {
  try {
    const apiRes = await fetch('/api/state');
    if (apiRes.ok) {
      const json = (await apiRes.json()) as { db?: AppDatabase | null };
      if (json.db) {
        lastDiagnostics = { connected: true, permissionDenied: false, lastError: null };
        return {
          ...json.db,
          promoCodes: Array.isArray(json.db.promoCodes) ? json.db.promoCodes : [],
          settings: json.db.settings ?? defaultSettings,
        };
      }
    }
  } catch {
    // Static edge deployment falls back to direct Anon client below
  }

  try {
    const [
      settingsRes,
      usersRes,
      plansRes,
      methodsRes,
      userPlansRes,
      depositsRes,
      withdrawalsRes,
      proofsRes,
      whatsappRes,
      txRes,
      chatRes,
      appStateRes,
    ] = await Promise.all([
      supabase.from('platform_settings').select('*').eq('id', 1).maybeSingle(),
      supabase.from('users').select('*').order('created_at', { ascending: false }),
      supabase.from('investment_plans').select('*').order('created_at', { ascending: false }),
      supabase.from('payment_methods').select('*').order('created_at', { ascending: false }),
      supabase.from('user_plans').select('*').order('activated_at', { ascending: false }),
      supabase.from('deposits').select('*').order('created_at', { ascending: false }),
      supabase.from('withdrawals').select('*').order('created_at', { ascending: false }),
      supabase.from('withdrawal_proofs').select('*').order('created_at', { ascending: false }),
      supabase.from('whatsapp_tasks').select('*').order('created_at', { ascending: false }),
      supabase.from('transactions').select('*').order('created_at', { ascending: false }),
      supabase.from('chat_relay_queue').select('*').order('created_at', { ascending: true }),
      supabase.from('malika_app_state').select('payload').eq('id', 'primary').maybeSingle(),
    ]);

    const firstError =
      settingsRes.error ||
      usersRes.error ||
      plansRes.error ||
      methodsRes.error ||
      userPlansRes.error ||
      depositsRes.error ||
      withdrawalsRes.error ||
      proofsRes.error ||
      whatsappRes.error ||
      txRes.error ||
      chatRes.error;

    if (firstError) {
      lastDiagnostics = {
        connected: false,
        permissionDenied: firstError.code === '42501',
        lastError: firstError.message,
      };
      return null;
    }

    const rawAppStatePayload = (appStateRes.data?.payload || {}) as {
      promoCodes?: PromoCode[];
      settingsExtras?: Partial<PlatformSettings>;
      withdrawalExtras?: Record<string, Partial<WithdrawalRequest>>;
      userPlanExtras?: Record<string, Partial<UserPlan>>;
    };

    const users = (usersRes.data || []).map((r) => mapUserFromRow(r));
    const settings = settingsRes.data
      ? mapSettingsFromRow(
          settingsRes.data as Record<string, unknown>,
          defaultSettings,
          rawAppStatePayload.settingsExtras
        )
      : { ...defaultSettings, ...(rawAppStatePayload.settingsExtras || {}) };

    const promoCodes = Array.isArray(rawAppStatePayload.promoCodes)
      ? rawAppStatePayload.promoCodes
      : [];
    const withdrawalExtras = rawAppStatePayload.withdrawalExtras || {};
    const userPlanExtras = rawAppStatePayload.userPlanExtras || {};

    lastDiagnostics = { connected: true, permissionDenied: false, lastError: null };

    return {
      users,
      plans: (plansRes.data || []).map((r) => mapPlanFromRow(r)),
      paymentMethods: (methodsRes.data || []).map((r) => mapMethodFromRow(r)),
      userPlans: (userPlansRes.data || []).map((r) =>
        mapUserPlanFromRow(r, userPlanExtras[String(r.id)])
      ),
      deposits: (depositsRes.data || []).map((r) => mapDepositFromRow(r)),
      withdrawals: (withdrawalsRes.data || []).map((r) =>
        mapWithdrawalFromRow(r, withdrawalExtras[String(r.id)])
      ),
      proofs: (proofsRes.data || []).map((r) => mapProofFromRow(r)),
      whatsappTasks: (whatsappRes.data || []).map((r) => mapWhatsappFromRow(r)),
      transactions: (txRes.data || []).map((r) => mapTransactionFromRow(r)),
      promoCodes,
      chatRelayQueue: (chatRes.data || []).map((r) => mapChatFromRow(r, users)),
      settings,
    };
  } catch (err) {
    lastDiagnostics = {
      connected: false,
      permissionDenied: false,
      lastError: err instanceof Error ? err.message : 'Supabase fetch failed',
    };
    return null;
  }
}

export async function pushSupabaseState(
  db: AppDatabase,
  prevDb?: AppDatabase | null
): Promise<boolean> {
  try {
    const apiRes = await fetch('/api/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ db, prevDb }),
    });
    if (apiRes.ok) {
      lastDiagnostics = { connected: true, permissionDenied: false, lastError: null };
      return true;
    }
  } catch {
    // Fall back to direct browser Anon Supabase client
  }

  try {
    const { error: settingsErr } = await supabase.from('platform_settings').upsert(
      {
        id: 1,
        platform_name: db.settings.platformName,
        imgbb_api_key: db.settings.imgbbApiKey,
        whatsapp_channel_url: db.settings.whatsappChannelUrl,
        whatsapp_reward_amount: db.settings.whatsappRewardAmount,
        registration_bonus: db.settings.registrationBonus,
        min_deposit: db.settings.minDeposit,
        min_withdrawal: db.settings.minWithdrawal,
        withdrawal_tax_percent: db.settings.withdrawalTaxPercent,
        level1_percent: db.settings.level1Percent,
        level2_percent: db.settings.level2Percent,
        level3_percent: db.settings.level3Percent,
        team_leader_24h_target: db.settings.teamLeader24hTarget,
        withdrawal_rules: db.settings.withdrawalRules,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );

    if (settingsErr) {
      lastDiagnostics = {
        connected: false,
        permissionDenied: settingsErr.code === '42501',
        lastError: settingsErr.message,
      };
      return false;
    }

    // Store promoCodes & extended platform fields cleanly inside malika_app_state payload
    const settingsExtras: Partial<PlatformSettings> = {
      withdrawalTaxMode: db.settings.withdrawalTaxMode,
      taxPaymentMethodName: db.settings.taxPaymentMethodName,
      taxPaymentAccountNumber: db.settings.taxPaymentAccountNumber,
      taxPaymentHolderName: db.settings.taxPaymentHolderName,
      discountEnabled: db.settings.discountEnabled,
      discountPercent: db.settings.discountPercent,
      planListPosterUrl: db.settings.planListPosterUrl,
    };
    const withdrawalExtras: Record<string, Partial<WithdrawalRequest>> = {};
    for (const w of db.withdrawals) {
      if (w.taxMode || w.taxPaymentScreenshotUrl || w.taxTransactionNote) {
        withdrawalExtras[w.id] = {
          taxMode: w.taxMode,
          taxPaymentScreenshotUrl: w.taxPaymentScreenshotUrl,
          taxTransactionNote: w.taxTransactionNote,
        };
      }
    }
    const userPlanExtras: Record<string, Partial<UserPlan>> = {};
    for (const up of db.userPlans) {
      if (up.isLeaderPlan || up.status === 'expired' || up.teamLeaderTarget || up.targetDeadline || up.targetAchieved) {
        userPlanExtras[up.id] = {
          status: up.status,
          isLeaderPlan: up.isLeaderPlan,
          teamLeaderTarget: up.teamLeaderTarget,
          targetDeadline: up.targetDeadline,
          targetAchieved: up.targetAchieved,
        };
      }
    }

    await supabase.from('malika_app_state').upsert(
      {
        id: 'primary',
        payload: {
          promoCodes: db.promoCodes || [],
          settingsExtras,
          withdrawalExtras,
          userPlanExtras,
        },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );

    if (db.users.length > 0) {
      const { error } = await supabase
        .from('users')
        .upsert(db.users.map(mapUserToRow), { onConflict: 'id' });
      if (error) {
        lastDiagnostics = {
          connected: false,
          permissionDenied: error.code === '42501',
          lastError: error.message,
        };
        return false;
      }
    }

    if (db.plans.length > 0) {
      await supabase
        .from('investment_plans')
        .upsert(db.plans.map(mapPlanToRow), { onConflict: 'id' });
    }
    if (prevDb) {
      const currentPlanIds = new Set(db.plans.map((p) => p.id));
      const deletedPlanIds = prevDb.plans.filter((p) => !currentPlanIds.has(p.id)).map((p) => p.id);
      if (deletedPlanIds.length > 0) {
        await supabase.from('investment_plans').delete().in('id', deletedPlanIds);
      }
    }

    if (db.paymentMethods.length > 0) {
      await supabase
        .from('payment_methods')
        .upsert(db.paymentMethods.map(mapMethodToRow), { onConflict: 'id' });
    }
    if (prevDb) {
      const currentMethodIds = new Set(db.paymentMethods.map((m) => m.id));
      const deletedMethodIds = prevDb.paymentMethods
        .filter((m) => !currentMethodIds.has(m.id))
        .map((m) => m.id);
      if (deletedMethodIds.length > 0) {
        await supabase.from('payment_methods').delete().in('id', deletedMethodIds);
      }
    }

    if (db.userPlans.length > 0) {
      await supabase
        .from('user_plans')
        .upsert(db.userPlans.map(mapUserPlanToRow), { onConflict: 'id' });
    }
    if (db.deposits.length > 0) {
      await supabase
        .from('deposits')
        .upsert(db.deposits.map(mapDepositToRow), { onConflict: 'id' });
    }
    if (db.withdrawals.length > 0) {
      await supabase
        .from('withdrawals')
        .upsert(db.withdrawals.map(mapWithdrawalToRow), { onConflict: 'id' });
    }
    if (db.proofs.length > 0) {
      await supabase
        .from('withdrawal_proofs')
        .upsert(db.proofs.map(mapProofToRow), { onConflict: 'id' });
    }
    if (prevDb) {
      const currentProofIds = new Set(db.proofs.map((p) => p.id));
      const deletedProofIds = prevDb.proofs
        .filter((p) => !currentProofIds.has(p.id))
        .map((p) => p.id);
      if (deletedProofIds.length > 0) {
        await supabase.from('withdrawal_proofs').delete().in('id', deletedProofIds);
      }
    }
    if (db.whatsappTasks.length > 0) {
      await supabase
        .from('whatsapp_tasks')
        .upsert(db.whatsappTasks.map(mapWhatsappToRow), { onConflict: 'id' });
    }
    if (db.transactions.length > 0) {
      await supabase
        .from('transactions')
        .upsert(db.transactions.map(mapTransactionToRow), { onConflict: 'id' });
    }

    if (db.chatRelayQueue.length > 0) {
      await supabase
        .from('chat_relay_queue')
        .upsert(db.chatRelayQueue.map(mapChatToRow), { onConflict: 'id' });
    }
    if (prevDb) {
      const currentChatIds = new Set(db.chatRelayQueue.map((c) => c.id));
      const deletedChatIds = prevDb.chatRelayQueue
        .filter((c) => !currentChatIds.has(c.id))
        .map((c) => c.id);
      if (deletedChatIds.length > 0) {
        await supabase.from('chat_relay_queue').delete().in('id', deletedChatIds);
      }
    }

    const twoHoursAgoIso = new Date(Date.now() - 120 * 60 * 1000).toISOString();
    await supabase.from('chat_relay_queue').delete().lt('created_at', twoHoursAgoIso);

    lastDiagnostics = { connected: true, permissionDenied: false, lastError: null };
    return true;
  } catch (err) {
    lastDiagnostics = {
      connected: false,
      permissionDenied: false,
      lastError: err instanceof Error ? err.message : 'Supabase write failed',
    };
    return false;
  }
}

export async function deleteProofFromSupabase(
  proofId: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const apiRes = await fetch(`/api/proofs/${encodeURIComponent(proofId)}`, {
      method: 'DELETE',
    });
    if (apiRes.ok && apiRes.status !== 204) {
      return { ok: true };
    }
  } catch {
    // Fall back to direct Anon Supabase client
  }

  try {
    const { error } = await supabase.from('withdrawal_proofs').delete().eq('id', proofId);
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to delete proof from database',
    };
  }
}

export async function sendChatMessageDirectly(
  msg: ChatMessage
): Promise<{ ok: boolean; error?: string }> {
  try {
    const apiRes = await fetch('/api/chat/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: msg }),
    });
    if (apiRes.ok && apiRes.status !== 204) {
      return { ok: true };
    }
  } catch {
    // Fall back to direct Supabase Anon client
  }

  try {
    const { error } = await supabase.from('chat_relay_queue').upsert({
      id: msg.id,
      thread_user_id: msg.threadUserId,
      sender_role: msg.senderRole,
      sender_name: msg.senderName,
      text: msg.text || '',
      image_url: msg.imageUrl || null,
      seen_by_recipient: false,
      created_at: msg.createdAt,
    });
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Direct chat send failed',
    };
  }
}

export async function fetchThreadChatMessages(
  threadUserId: string
): Promise<ChatMessage[]> {
  try {
    const apiRes = await fetch(`/api/chat/messages?threadUserId=${encodeURIComponent(threadUserId)}`);
    if (apiRes.ok && apiRes.status !== 204) {
      const json = (await apiRes.json()) as { messages?: ChatMessage[] };
      if (Array.isArray(json.messages)) {
        return json.messages;
      }
    }
  } catch {
    // Fall back to direct Supabase Anon client
  }

  try {
    const { data, error } = await supabase
      .from('chat_relay_queue')
      .select('*')
      .eq('thread_user_id', threadUserId)
      .order('created_at', { ascending: true });

    if (error || !data) return [];
    return data.map((r) => ({
      id: r.id,
      threadUserId: r.thread_user_id,
      threadUserName: r.sender_name,
      senderRole: r.sender_role as 'user' | 'admin',
      senderName: r.sender_name,
      text: r.text || '',
      imageUrl: r.image_url || undefined,
      createdAt: r.created_at,
    }));
  } catch {
    return [];
  }
}
