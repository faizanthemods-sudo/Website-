import type {
  AdminSpinSummaryResponse,
  AppDatabase,
  ChatMessage,
  DepositRequest,
  InvestmentPlan,
  PaymentMethod,
  PlatformSettings,
  SpinPlayResponse,
  SpinStatusResponse,
  Transaction,
  User,
  UserPlan,
  WhatsappTaskSubmission,
  WithdrawalProof,
  WithdrawalRequest,
} from '../types';

function resolveApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
  if (!configured) return '/api';
  const cleaned = configured.replace(/\/+$/, '');
  return cleaned;
}

export const API_BASE_URL = resolveApiBaseUrl();

// Auth token stored strictly in JavaScript runtime memory (never in localStorage/sessionStorage)
let inMemoryAuthToken: string | null = null;

export class AccountBlockedError extends Error {
  code = 'ACCOUNT_BLOCKED' as const;
  constructor(message = 'Your account has been blocked by Admin.') {
    super(message);
    this.name = 'AccountBlockedError';
  }
}

type AccountBlockedCallback = (message: string) => void;
const accountBlockedListeners = new Set<AccountBlockedCallback>();

export function onAccountBlocked(cb: AccountBlockedCallback): () => void {
  accountBlockedListeners.add(cb);
  return () => {
    accountBlockedListeners.delete(cb);
  };
}

function notifyAccountBlocked(message: string): void {
  inMemoryAuthToken = null;
  accountBlockedListeners.forEach((cb) => cb(message));
}

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token && token.trim() ? token.trim() : null;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export interface BackendSyncDiagnostics {
  connected: boolean;
  permissionDenied: boolean;
  imgbbConfigured: boolean;
  lastError: string | null;
}

let lastDiagnostics: BackendSyncDiagnostics = {
  connected: false,
  permissionDenied: false,
  imgbbConfigured: false,
  lastError: null,
};

export function getBackendDiagnostics(): BackendSyncDiagnostics {
  return lastDiagnostics;
}

let inFlightPushCount = 0;
let lastRemoteMutationAt = 0;
let pushQueuePromise: Promise<boolean> = Promise.resolve(true);

export function markRemoteSyncMutation(): void {
  lastRemoteMutationAt = Date.now();
}

export function hasPendingRemoteSync(): boolean {
  return inFlightPushCount > 0;
}

export function getLastRemoteMutationAt(): number {
  return lastRemoteMutationAt;
}

async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (inMemoryAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const res = await fetch(`${API_BASE_URL}${normalizedPath}`, {
    cache: 'no-store',
    ...init,
    headers,
    credentials: 'include',
  });

  if (res.status === 403 && normalizedPath !== '/auth/login') {
    const cloneBody = await res
      .clone()
      .json()
      .catch(() => ({})) as { code?: string; error?: string };
    if (cloneBody?.code === 'ACCOUNT_BLOCKED') {
      notifyAccountBlocked(cloneBody.error || 'Your account has been blocked by Admin.');
    }
  }

  return res;
}

export interface PublicBootstrapPayload {
  plans: InvestmentPlan[];
  paymentMethods: PaymentMethod[];
  settings: PlatformSettings;
  hasAdmin: boolean;
}

export async function fetchPublicBootstrap(): Promise<PublicBootstrapPayload | null> {
  try {
    const res = await apiFetch('/public/bootstrap');
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      lastDiagnostics = {
        ...lastDiagnostics,
        connected: false,
        lastError: errBody?.error ? String(errBody.error) : `HTTP ${res.status}`,
      };
      return null;
    }
    const json = (await res.json()) as PublicBootstrapPayload;
    lastDiagnostics = {
      connected: true,
      permissionDenied: false,
      imgbbConfigured: Boolean(json.settings?.imgbbConfigured),
      lastError: null,
    };
    return json;
  } catch (err) {
    lastDiagnostics = {
      ...lastDiagnostics,
      connected: false,
      lastError: err instanceof Error ? err.message : 'Unable to reach server',
    };
    return null;
  }
}

export async function fetchCurrentSessionUser(): Promise<User | null> {
  try {
    const res = await apiFetch('/auth/me');
    if (!res.ok) {
      if (res.status === 401) {
        setAuthToken(null);
      }
      return null;
    }
    const json = (await res.json()) as { token?: string; user?: User };
    if (json.token) {
      setAuthToken(json.token);
    }
    return json.user ?? null;
  } catch {
    return null;
  }
}

export async function logoutFromServer(): Promise<void> {
  setAuthToken(null);
  try {
    await apiFetch('/auth/logout', { method: 'POST' });
  } catch {
    // Best-effort cookie clear
  }
}

export async function resolveReferralApi(code: string): Promise<string | null> {
  const cleanCode = code.trim().replace(/\s+/g, '').toUpperCase();
  if (!cleanCode) return null;
  const res = await apiFetch('/auth/resolve-referral', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: cleanCode }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    referralCode?: string | null;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(json.error || 'Referral code not found. Leave it blank if you do not have one.');
  }
  return json.referralCode ?? null;
}

export async function registerUserApi(params: {
  name: string;
  phone: string;
  password: string;
  enteredReferralCode: string;
  urlHasRef: boolean;
  defaultSettings: PlatformSettings;
}): Promise<{ user: User; db: AppDatabase }> {
  const res = await apiFetch('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: params.name.trim(),
      phone: params.phone.trim(),
      password: params.password,
      enteredReferralCode: params.enteredReferralCode.trim().replace(/\s+/g, '').toUpperCase(),
      urlHasRef: params.urlHasRef,
    }),
  });

  const json = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: User;
    error?: string;
  };

  if (!res.ok || !json.user) {
    throw new Error(json.error || 'Registration failed. Please try again.');
  }

  if (json.token) {
    setAuthToken(json.token);
  }

  const freshDb = await pullRemoteState(params.defaultSettings);
  if (!freshDb) {
    throw new Error('Account created, but failed to load dashboard data from MySQL.');
  }

  const savedUser = freshDb.users.find((u) => u.id === json.user!.id) || json.user;
  return { user: savedUser, db: freshDb };
}

export async function loginUserApi(params: {
  phone: string;
  password: string;
  defaultSettings: PlatformSettings;
}): Promise<{ user: User; db: AppDatabase }> {
  const res = await apiFetch('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      phone: params.phone.trim(),
      password: params.password,
    }),
  });

  const json = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: User;
    error?: string;
    code?: string;
  };

  if (res.status === 403 && json.code === 'ACCOUNT_BLOCKED') {
    throw new AccountBlockedError(json.error || 'Your account has been blocked by Admin.');
  }

  if (!res.ok || !json.user) {
    throw new Error(json.error || 'Invalid phone number or password.');
  }

  if (json.token) {
    setAuthToken(json.token);
  }

  const freshDb = await pullRemoteState(params.defaultSettings);
  if (!freshDb) {
    throw new Error('Authenticated, but could not load dashboard data from MySQL.');
  }

  const syncedUser = freshDb.users.find((u) => u.id === json.user!.id) || json.user;
  return { user: syncedUser, db: freshDb };
}

export async function bootstrapAdminApi(params: {
  name: string;
  phone: string;
  password: string;
  defaultSettings: PlatformSettings;
}): Promise<{ user: User; db: AppDatabase }> {
  const res = await apiFetch('/auth/bootstrap-admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: params.name.trim(),
      phone: params.phone.trim(),
      password: params.password,
    }),
  });

  const json = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: User;
    error?: string;
  };

  if (!res.ok || !json.user) {
    throw new Error(json.error || 'Failed to initialize admin account.');
  }

  if (json.token) {
    setAuthToken(json.token);
  }

  const freshDb = await pullRemoteState(params.defaultSettings);
  if (!freshDb) {
    throw new Error('Admin created, but could not load dashboard data from MySQL.');
  }

  return { user: json.user, db: freshDb };
}

export async function pullRemoteState(defaultSettings: PlatformSettings): Promise<AppDatabase | null> {
  try {
    const res = await apiFetch('/state');
    if (res.status === 401) {
      setAuthToken(null);
      return null;
    }
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      lastDiagnostics = {
        ...lastDiagnostics,
        connected: false,
        permissionDenied: res.status === 403,
        lastError: errBody?.error ? String(errBody.error) : `HTTP ${res.status}`,
      };
      return null;
    }

    const json = (await res.json()) as { db?: AppDatabase | null };
    if (!json.db) return null;

    lastDiagnostics = {
      connected: true,
      permissionDenied: false,
      imgbbConfigured: Boolean(json.db.settings?.imgbbConfigured),
      lastError: null,
    };

    return {
      ...json.db,
      promoCodes: Array.isArray(json.db.promoCodes) ? json.db.promoCodes : [],
      settings: json.db.settings ?? defaultSettings,
    };
  } catch (err) {
    lastDiagnostics = {
      ...lastDiagnostics,
      connected: false,
      lastError: err instanceof Error ? err.message : 'Backend sync failed',
    };
    return null;
  }
}

function buildStateSyncPayload(db: AppDatabase, prevDb?: AppDatabase | null) {
  if (!prevDb) {
    return { db };
  }

  const prevUsersById = new Map((prevDb.users || []).map((u) => [u.id, u]));
  const changedUserIds: string[] = [];
  for (const u of db.users || []) {
    const prevU = prevUsersById.get(u.id);
    if (
      !prevU ||
      prevU.name !== u.name ||
      prevU.phone !== u.phone ||
      prevU.role !== u.role ||
      prevU.isTeamLeader !== u.isTeamLeader ||
      prevU.isAccountBlocked !== u.isAccountBlocked ||
      prevU.isChatBlocked !== u.isChatBlocked ||
      prevU.referralCode !== u.referralCode ||
      prevU.referredByCode !== u.referredByCode ||
      prevU.joinedViaLink !== u.joinedViaLink ||
      prevU.balance !== u.balance ||
      prevU.totalInvested !== u.totalInvested ||
      prevU.totalEarned !== u.totalEarned ||
      prevU.totalWithdrawn !== u.totalWithdrawn ||
      prevU.referralCommissionEarned !== u.referralCommissionEarned ||
      prevU.taskRewardEarned !== u.taskRewardEarned ||
      prevU.whatsappRewardStatus !== u.whatsappRewardStatus ||
      prevU.whatsappScreenshotUrl !== u.whatsappScreenshotUrl ||
      prevU.boundMethodName !== u.boundMethodName ||
      prevU.boundAccountNumber !== u.boundAccountNumber ||
      prevU.boundHolderName !== u.boundHolderName
    ) {
      changedUserIds.push(u.id);
    }
  }

  const diffDeletedIds = <T extends { id: string }>(prevArr: T[] | undefined, nextArr: T[] | undefined): string[] => {
    if (!Array.isArray(prevArr) || prevArr.length === 0) return [];
    const nextIds = new Set((nextArr || []).map((item) => item.id));
    return prevArr.filter((item) => !nextIds.has(item.id)).map((item) => item.id);
  };

  return {
    db,
    changedUserIds,
    deletedIds: {
      plans: diffDeletedIds(prevDb.plans, db.plans),
      paymentMethods: diffDeletedIds(prevDb.paymentMethods, db.paymentMethods),
      promoCodes: diffDeletedIds(prevDb.promoCodes, db.promoCodes),
      proofs: diffDeletedIds(prevDb.proofs, db.proofs),
      userPlans: diffDeletedIds(prevDb.userPlans, db.userPlans),
    },
  };
}

export async function pushRemoteState(
  db: AppDatabase,
  prevDb?: AppDatabase | null
): Promise<boolean> {
  markRemoteSyncMutation();
  inFlightPushCount += 1;

  const runPush = async (): Promise<boolean> => {
    try {
      const payload = buildStateSyncPayload(db, prevDb);
      const res = await apiFetch('/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        lastDiagnostics = {
          ...lastDiagnostics,
          connected: false,
          permissionDenied: res.status === 403,
          lastError: errBody?.error ? String(errBody.error) : `HTTP ${res.status}`,
        };
        return false;
      }
      lastDiagnostics = {
        ...lastDiagnostics,
        connected: true,
        permissionDenied: false,
        lastError: null,
      };
      markRemoteSyncMutation();
      return true;
    } catch (err) {
      lastDiagnostics = {
        ...lastDiagnostics,
        connected: false,
        lastError: err instanceof Error ? err.message : 'Failed to save state',
      };
      return false;
    } finally {
      inFlightPushCount = Math.max(0, inFlightPushCount - 1);
      markRemoteSyncMutation();
    }
  };

  const chained = pushQueuePromise.then(runPush, runPush);
  pushQueuePromise = chained;
  return chained;
}

export async function deleteProofFromApi(
  proofId: string
): Promise<{ ok: boolean; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch(`/proofs/${encodeURIComponent(proofId)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      return { ok: false, error: errBody?.error || 'Failed to delete proof.' };
    }
    markRemoteSyncMutation();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to delete proof.',
    };
  }
}

export async function sendChatMessageDirectly(
  msg: ChatMessage
): Promise<{ ok: boolean; error?: string; code?: string }> {
  try {
    const res = await apiFetch('/chat/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: msg }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      code?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        error: body?.error || 'Failed to send chat message.',
        code: body?.code ? String(body.code) : undefined,
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to send chat message.',
    };
  }
}

export async function fetchAllAdminChatMessages(): Promise<ChatMessage[]> {
  try {
    const res = await apiFetch('/chat/messages?all=1');
    if (!res.ok) return [];
    const json = (await res.json()) as { messages?: ChatMessage[] };
    return Array.isArray(json.messages) ? json.messages : [];
  } catch {
    return [];
  }
}

export async function fetchThreadChatMessages(threadUserId: string): Promise<ChatMessage[]> {
  try {
    const res = await apiFetch(
      `/chat/messages?threadUserId=${encodeURIComponent(threadUserId)}`
    );
    if (!res.ok) return [];
    const json = (await res.json()) as { messages?: ChatMessage[] };
    return Array.isArray(json.messages) ? json.messages : [];
  } catch {
    return [];
  }
}

export async function uploadImageViaServer(
  file: File,
  category = 'general'
): Promise<{ url: string; viaImgBB: boolean; notConfigured?: boolean }> {
  const formData = new FormData();
  formData.append('image', file);
  formData.append('category', category);

  const res = await apiFetch('/upload', {
    method: 'POST',
    body: formData,
  });

  if (res.status === 503) {
    const errBody = await res.json().catch(() => ({}));
    return {
      url: '',
      viaImgBB: false,
      notConfigured: true,
      ...(errBody ? {} : {}),
    };
  }

  const json = (await res.json().catch(() => ({}))) as {
    url?: string;
    viaImgBB?: boolean;
    error?: string;
  };

  if (!res.ok || !json.url) {
    throw new Error(json.error || 'Image upload failed.');
  }

  return {
    url: json.url,
    viaImgBB: Boolean(json.viaImgBB),
  };
}

export async function markThreadChatReadApi(threadUserId?: string): Promise<void> {
  try {
    await apiFetch('/chat/read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(threadUserId ? { threadUserId } : {}),
    });
  } catch {
    // Best effort server read sync
  }
}

export async function moderateAdminUserApi(
  userId: string,
  moderation: { isAccountBlocked?: boolean; isChatBlocked?: boolean }
): Promise<{ ok: boolean; user?: User; error?: string }> {
  try {
    const res = await apiFetch(`/admin/users/${encodeURIComponent(userId)}/moderation`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(moderation),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      user?: User;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to update block status.' };
    }
    return { ok: true, user: json.user };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update block status.',
    };
  }
}

export async function updateAdminUserApi(
  userId: string,
  payload: { name?: string; phone?: string; role?: string; isTeamLeader?: boolean; balance?: number; referralCode?: string; referredByCode?: string | null; password?: string }
): Promise<{ ok: boolean; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch(`/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to update user.' };
    }
    markRemoteSyncMutation();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update user.',
    };
  }
}

export async function adjustAdminUserBalanceApi(
  userId: string,
  params: { mode: 'plus' | 'cut'; amount: number }
): Promise<{ ok: boolean; balance?: number; user?: User; transaction?: Transaction; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch(`/admin/users/${encodeURIComponent(userId)}/balance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      balance?: number;
      user?: User;
      transaction?: Transaction;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to update user balance.' };
    }
    markRemoteSyncMutation();
    return { ok: true, balance: json.balance, user: json.user, transaction: json.transaction };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update user balance.',
    };
  }
}

export async function createPlanApi(plan: InvestmentPlan): Promise<{ ok: boolean; id?: string; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch('/plans', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(plan),
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; id?: string; error?: string };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to create investment plan.' };
    }
    markRemoteSyncMutation();
    return { ok: true, id: json.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to create investment plan.',
    };
  }
}

export async function updatePlanApi(
  planId: string,
  updates: Partial<InvestmentPlan>
): Promise<{ ok: boolean; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch(`/plans/${encodeURIComponent(planId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to update investment plan.' };
    }
    markRemoteSyncMutation();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update investment plan.',
    };
  }
}

export async function deletePlanApi(planId: string): Promise<{ ok: boolean; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch(`/plans/${encodeURIComponent(planId)}`, {
      method: 'DELETE',
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to delete investment plan.' };
    }
    markRemoteSyncMutation();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to delete investment plan.',
    };
  }
}

export async function upsertPaymentMethodApi(
  method: PaymentMethod
): Promise<{ ok: boolean; id?: string; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch('/payment-methods', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(method),
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; id?: string; error?: string };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to save payment method.' };
    }
    markRemoteSyncMutation();
    return { ok: true, id: json.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save payment method.',
    };
  }
}

export async function deletePaymentMethodApi(
  methodId: string
): Promise<{ ok: boolean; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch(`/payment-methods/${encodeURIComponent(methodId)}`, {
      method: 'DELETE',
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to delete payment method.' };
    }
    markRemoteSyncMutation();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to delete payment method.',
    };
  }
}

export async function activateAdminUserPlanApi(params: {
  userId: string;
  planId: string;
  mode: 'direct' | 'standard';
  planType?: 'user' | 'leader';
  level1Target?: number;
  neverExpireOverride?: boolean;
  distributeCommission?: boolean;
}): Promise<{ ok: boolean; userPlan?: UserPlan; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch('/admin/user-plans', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      userPlan?: UserPlan;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to activate user plan.' };
    }
    markRemoteSyncMutation();
    return { ok: true, userPlan: json.userPlan };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to activate user plan.',
    };
  }
}

export async function deleteAdminUserPlanApi(
  userPlanId: string
): Promise<{ ok: boolean; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch(`/admin/user-plans/${encodeURIComponent(userPlanId)}`, {
      method: 'DELETE',
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to remove user plan.' };
    }
    markRemoteSyncMutation();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to remove user plan.',
    };
  }
}

export async function changePasswordApi(params: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await apiFetch('/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to change password.' };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to change password.',
    };
  }
}

export async function changeUserRoleApi(
  userId: string,
  role: 'user' | 'admin'
): Promise<{ ok: boolean; user?: User; error?: string }> {
  try {
    const res = await apiFetch(`/admin/users/${encodeURIComponent(userId)}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      user?: User;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to update user role.' };
    }
    return { ok: true, user: json.user };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update user role.',
    };
  }
}

export async function reviewWhatsappTaskApi(
  taskId: string,
  approve: boolean
): Promise<{ ok: boolean; status?: string; rewardAmount?: number; credited?: boolean; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch(`/whatsapp-tasks/${encodeURIComponent(taskId)}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approve }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      status?: string;
      rewardAmount?: number;
      credited?: boolean;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to review WhatsApp task.' };
    }
    markRemoteSyncMutation();
    return { ok: true, status: json.status, rewardAmount: json.rewardAmount, credited: json.credited };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to review WhatsApp task.',
    };
  }
}

export async function submitWhatsappTaskApi(params: {
  screenshotUrl: string;
}): Promise<{ ok: boolean; task?: WhatsappTaskSubmission; alreadyPending?: boolean; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch('/whatsapp-tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      task?: WhatsappTaskSubmission;
      alreadyPending?: boolean;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to submit WhatsApp task.' };
    }
    markRemoteSyncMutation();
    return { ok: true, task: json.task, alreadyPending: json.alreadyPending };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to submit WhatsApp task.',
    };
  }
}

export async function reviewProofApi(
  proofId: string,
  approve: boolean,
  rewardAmount?: number
): Promise<{ ok: boolean; status?: string; rewardAmount?: number; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch(`/proofs/${encodeURIComponent(proofId)}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approve, rewardAmount }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      status?: string;
      rewardAmount?: number;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to review withdrawal proof.' };
    }
    markRemoteSyncMutation();
    return { ok: true, status: json.status, rewardAmount: json.rewardAmount };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to review withdrawal proof.',
    };
  }
}

export async function redeemPromoCodeApi(
  code: string
): Promise<{
  ok: boolean;
  promoId?: string;
  code?: string;
  rewardAmount?: number;
  newBalance?: number;
  totalEarned?: number;
  taskRewardEarned?: number;
  transaction?: Transaction;
  error?: string;
}> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch('/promos/redeem', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: code.trim().toUpperCase().replace(/\s+/g, '') }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      promoId?: string;
      code?: string;
      rewardAmount?: number;
      newBalance?: number;
      totalEarned?: number;
      taskRewardEarned?: number;
      transaction?: Transaction;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to redeem promo code.' };
    }
    markRemoteSyncMutation();
    return {
      ok: true,
      promoId: json.promoId,
      code: json.code,
      rewardAmount: Number(json.rewardAmount ?? 0),
      newBalance: json.newBalance !== undefined ? Number(json.newBalance) : undefined,
      totalEarned: json.totalEarned !== undefined ? Number(json.totalEarned) : undefined,
      taskRewardEarned:
        json.taskRewardEarned !== undefined ? Number(json.taskRewardEarned) : undefined,
      transaction: json.transaction,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to redeem promo code.',
    };
  }
}

export async function createPromoApi(params: {
  code: string;
  rewardAmount: number;
  maxUses: number;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch('/promos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      id?: string;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to create promo code.' };
    }
    markRemoteSyncMutation();
    return { ok: true, id: json.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to create promo code.',
    };
  }
}

export async function togglePromoApi(
  promoId: string,
  isActive: boolean
): Promise<{ ok: boolean; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch(`/promos/${encodeURIComponent(promoId)}/toggle`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to toggle promo code.' };
    }
    markRemoteSyncMutation();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to toggle promo code.',
    };
  }
}

export async function deletePromoApi(
  promoId: string
): Promise<{ ok: boolean; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch(`/promos/${encodeURIComponent(promoId)}`, {
      method: 'DELETE',
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to delete promo code.' };
    }
    markRemoteSyncMutation();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to delete promo code.',
    };
  }
}

export async function updateAdminSettingsApi(
  settings: Partial<PlatformSettings>
): Promise<{ ok: boolean; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch('/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to save platform settings.' };
    }
    markRemoteSyncMutation();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save platform settings.',
    };
  }
}

export async function fetchSpinStatusApi(): Promise<{
  ok: boolean;
  data?: SpinStatusResponse;
  error?: string;
}> {
  try {
    const res = await apiFetch('/spin/status');
    const json = (await res.json().catch(() => ({}))) as SpinStatusResponse & { error?: string };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Could not load Lucky Spin status.' };
    }
    return { ok: true, data: json };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not load Lucky Spin status.',
    };
  }
}

export async function playSpinWheelApi(): Promise<{
  ok: boolean;
  data?: SpinPlayResponse;
  error?: string;
}> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch('/spin/play', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const json = (await res.json().catch(() => ({}))) as SpinPlayResponse & { error?: string };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Could not play spin.' };
    }
    markRemoteSyncMutation();
    return { ok: true, data: json };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not play spin.',
    };
  }
}

export async function fetchAdminSpinSummaryApi(): Promise<{
  ok: boolean;
  data?: AdminSpinSummaryResponse;
  error?: string;
}> {
  try {
    const res = await apiFetch('/admin/spins');
    const json = (await res.json().catch(() => ({}))) as AdminSpinSummaryResponse & {
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Could not load spin analytics.' };
    }
    return { ok: true, data: json };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not load spin analytics.',
    };
  }
}

export async function reviewDepositApi(
  depositId: string,
  approve: boolean
): Promise<{ ok: boolean; status?: string; alreadyReviewed?: boolean; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch(`/deposits/${encodeURIComponent(depositId)}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: approve ? 'approved' : 'rejected' }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      status?: string;
      alreadyReviewed?: boolean;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to review deposit.' };
    }
    markRemoteSyncMutation();
    return { ok: true, status: json.status, alreadyReviewed: json.alreadyReviewed };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to review deposit.',
    };
  }
}

export async function reviewWithdrawalApi(
  withdrawalId: string,
  approve: boolean
): Promise<{ ok: boolean; status?: string; alreadyReviewed?: boolean; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch(`/withdrawals/${encodeURIComponent(withdrawalId)}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: approve ? 'approved' : 'rejected' }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      status?: string;
      alreadyReviewed?: boolean;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to review withdrawal.' };
    }
    markRemoteSyncMutation();
    return { ok: true, status: json.status, alreadyReviewed: json.alreadyReviewed };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to review withdrawal.',
    };
  }
}

export async function restoreDoublePlanUsersApi(): Promise<{
  ok: boolean;
  unblockedUsersCount?: number;
  plansCleanedCount?: number;
  targetAccounts?: Array<{
    id: string;
    name: string;
    phone: string;
    isAccountBlocked: boolean;
    isChatBlocked: boolean;
    totalInvested: number;
    activePlansCount: number;
  }>;
  message?: string;
  error?: string;
}> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch('/admin/restore-double-plan-users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      unblockedUsersCount?: number;
      plansCleanedCount?: number;
      targetAccounts?: Array<{
        id: string;
        name: string;
        phone: string;
        isAccountBlocked: boolean;
        isChatBlocked: boolean;
        totalInvested: number;
        activePlansCount: number;
      }>;
      message?: string;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to restore double plan accounts.' };
    }
    markRemoteSyncMutation();
    return { ok: true, ...json };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to restore double plan accounts.',
    };
  }
}

export async function createDepositApi(params: {
  planId: string;
  methodId: string;
  amount: number;
  screenshotUrl: string;
  transactionNote?: string;
}): Promise<{ ok: boolean; id?: string; deposit?: DepositRequest; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch('/deposits', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      id?: string;
      deposit?: DepositRequest;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to submit deposit request.' };
    }
    markRemoteSyncMutation();
    return { ok: true, id: json.id, deposit: json.deposit };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to submit deposit request.',
    };
  }
}

export async function saveBoundPayoutApi(params: {
  methodName: string;
  accountNumber: string;
  holderName: string;
}): Promise<{
  ok: boolean;
  boundMethodName?: string;
  boundAccountNumber?: string;
  boundHolderName?: string;
  error?: string;
}> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch('/profile/payout', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      boundMethodName?: string;
      boundAccountNumber?: string;
      boundHolderName?: string;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to save payout account.' };
    }
    markRemoteSyncMutation();
    return {
      ok: true,
      boundMethodName: json.boundMethodName,
      boundAccountNumber: json.boundAccountNumber,
      boundHolderName: json.boundHolderName,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save payout account.',
    };
  }
}

export async function createWithdrawalApi(params: {
  amount: number;
  taxPaymentScreenshotUrl?: string;
  taxTransactionNote?: string;
}): Promise<{
  ok: boolean;
  newBalance?: number;
  withdrawal?: WithdrawalRequest;
  transaction?: Transaction;
  error?: string;
}> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch('/withdrawals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      newBalance?: number;
      withdrawal?: WithdrawalRequest;
      transaction?: Transaction;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to submit withdrawal request.' };
    }
    markRemoteSyncMutation();
    return {
      ok: true,
      newBalance: json.newBalance,
      withdrawal: json.withdrawal,
      transaction: json.transaction,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to submit withdrawal request.',
    };
  }
}

export async function createProofApi(params: {
  screenshotUrl: string;
  comment: string;
}): Promise<{ ok: boolean; proof?: WithdrawalProof; error?: string }> {
  markRemoteSyncMutation();
  try {
    const res = await apiFetch('/proofs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      proof?: WithdrawalProof;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Failed to submit withdrawal proof.' };
    }
    markRemoteSyncMutation();
    return { ok: true, proof: json.proof };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to submit withdrawal proof.',
    };
  }
}
