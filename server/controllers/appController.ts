import type { Request, Response } from 'express';
import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import {
  checkDatabaseConnection,
  ensureSchema,
  executeTargetUsersRebalance,
  generateUuid,
  getDbPool,
  parseJsonField,
  toIsoString,
  toMysqlDatetime,
  withTransaction,
} from '../config/db';
import type { AuthenticatedRequest } from '../middleware/auth';
import {
  buildSpinWheelSlices,
  getPublicBootstrapData,
  getScopedStateForUser,
  mapChatRow,
  mapSettingsRow,
  mapUserRow,
  persistStateMutation,
} from '../models/malikaModel';

export async function getHealth(_req: Request, res: Response): Promise<void> {
  const status = await checkDatabaseConnection();
  res.status(status.ok ? 200 : 503).json({
    ok: status.ok,
    engine: 'mysql',
    imgbbConfigured: Boolean(process.env.IMGBB_API_KEY?.trim()),
    errorMessage: status.error,
  });
}

export async function getPublicBootstrap(_req: Request, res: Response): Promise<void> {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  try {
    const data = await getPublicBootstrapData();
    res.json(data);
  } catch (err) {
    res.status(503).json({
      error: err instanceof Error ? err.message : 'Database connection unavailable.',
    });
  }
}

export async function getAppState(req: AuthenticatedRequest, res: Response): Promise<void> {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  try {
    const db = await getScopedStateForUser(req.authUser);
    res.json({ db });
  } catch (err) {
    res.status(503).json({
      error: err instanceof Error ? err.message : 'Failed to fetch application state from MySQL.',
    });
  }
}

export async function postAppState(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const { db, prevDb, changedUserIds, deletedIds } = req.body || {};
  if (!db || typeof db !== 'object') {
    res.status(400).json({ error: 'Invalid database payload.' });
    return;
  }
  try {
    await persistStateMutation(
      req.authUser,
      db as Record<string, unknown>,
      prevDb && typeof prevDb === 'object' ? (prevDb as Record<string, unknown>) : null,
      {
        changedUserIds: Array.isArray(changedUserIds) ? changedUserIds.map(String) : undefined,
        deletedIds: deletedIds && typeof deletedIds === 'object' ? deletedIds : undefined,
      }
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to save state to MySQL.',
    });
  }
}

// ============================================================================
// Chat Controllers
// ============================================================================

export async function sendChatMessage(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const message = req.body?.message as Record<string, unknown> | undefined;
  if (!message || !message.threadUserId) {
    res.status(400).json({ error: 'Invalid chat message payload.' });
    return;
  }

  const threadUserId = String(message.threadUserId).trim();
  const isAdmin = req.authUser.role === 'admin';
  if (!isAdmin && threadUserId !== req.authUser.id) {
    res.status(403).json({ error: 'You can only send messages in your own support thread.' });
    return;
  }
  if (!isAdmin && req.authUser.isChatBlocked) {
    res.status(403).json({
      error: 'Your live chat access has been blocked by Admin.',
      code: 'CHAT_BLOCKED',
    });
    return;
  }

  const senderRole = isAdmin && message.senderRole === 'admin' ? 'admin' : 'user';
  const senderName =
    senderRole === 'admin' ? String(message.senderName || req.authUser.name || 'Admin') : req.authUser.name;
  const msgId = String(message.id || generateUuid());

  try {
    await ensureSchema();
    const [ownerRows] = await getDbPool().query<RowDataPacket[]>(
      'SELECT id, name FROM users WHERE id = ? LIMIT 1',
      [threadUserId]
    );
    if (!ownerRows.length) {
      res.status(404).json({ error: 'Chat thread user not found.' });
      return;
    }

    const userMsgTime = message.createdAt ? new Date(String(message.createdAt)) : new Date();
    const userMsgText = String(message.text || '');

    await getDbPool().query(
      `INSERT INTO chat_messages (
        id, thread_user_id, thread_user_name, sender_role, sender_name, text, image_url, seen_by_recipient, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
      ON DUPLICATE KEY UPDATE text = VALUES(text), image_url = VALUES(image_url)`,
      [
        msgId,
        threadUserId,
        String(ownerRows[0].name || 'User'),
        senderRole,
        senderName,
        userMsgText,
        message.imageUrl ? String(message.imageUrl) : null,
        toMysqlDatetime(userMsgTime),
      ]
    );

    res.json({ ok: true, id: msgId });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to save chat message.',
    });
  }
}

export async function getChatMessages(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const fetchAllForAdmin = req.authUser.role === 'admin' && req.query.all === '1';
  const requestedThreadId = String(req.query.threadUserId || req.authUser.id).trim();
  if (req.authUser.role !== 'admin' && requestedThreadId !== req.authUser.id) {
    res.status(403).json({ error: 'Forbidden.' });
    return;
  }

  try {
    await ensureSchema();
    const [rows] = fetchAllForAdmin
      ? await getDbPool().query<RowDataPacket[]>(
          `SELECT * FROM chat_messages
           WHERE sender_role IN ('user', 'admin')
           ORDER BY created_at ASC`
        )
      : await getDbPool().query<RowDataPacket[]>(
          `SELECT * FROM chat_messages
           WHERE thread_user_id = ? AND sender_role IN ('user', 'admin')
           ORDER BY created_at ASC`,
          [requestedThreadId]
        );
    res.json({
      messages: rows.map((r) => mapChatRow(r)),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load thread messages.',
    });
  }
}

export async function markChatThreadRead(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const isAdmin = req.authUser.role === 'admin';
  const threadUserId = isAdmin
    ? String(req.body?.threadUserId || '').trim()
    : req.authUser.id;

  if (!threadUserId) {
    res.status(400).json({ error: 'threadUserId is required.' });
    return;
  }
  if (!isAdmin && threadUserId !== req.authUser.id) {
    res.status(403).json({ error: 'Forbidden.' });
    return;
  }

  try {
    await ensureSchema();
    if (isAdmin) {
      await getDbPool().query(
        `UPDATE chat_messages
         SET seen_by_recipient = 1
         WHERE thread_user_id = ? AND sender_role = 'user' AND seen_by_recipient = 0`,
        [threadUserId]
      );
    } else {
      await getDbPool().query(
        `UPDATE chat_messages
         SET seen_by_recipient = 1
         WHERE thread_user_id = ? AND sender_role = 'admin' AND seen_by_recipient = 0`,
        [threadUserId]
      );
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to mark chat messages as read.',
    });
  }
}

// ============================================================================
// REST Resource Controllers (Plans, Payment Methods, Deposits, Withdrawals, Proofs, Promos, Admin)
// ============================================================================

export async function listPlans(_req: Request, res: Response): Promise<void> {
  try {
    await ensureSchema();
    const [rows] = await getDbPool().query<RowDataPacket[]>(
      'SELECT * FROM investment_plans ORDER BY price ASC, created_at DESC'
    );
    res.json({
      plans: rows.map((r) => ({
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
      })),
    });
  } catch (err) {
    res.status(503).json({ error: err instanceof Error ? err.message : 'Failed to load plans.' });
  }
}

export async function createPlan(req: AuthenticatedRequest, res: Response): Promise<void> {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const price = Number(b.price);
  const dailyProfit = Number(b.dailyProfit);
  const durationDays = Math.max(1, Number(b.durationDays || 50));
  if (!name || !Number.isFinite(price) || price <= 0 || !Number.isFinite(dailyProfit) || dailyProfit <= 0) {
    res.status(400).json({ error: 'Plan name, positive price, and positive dailyProfit are required.' });
    return;
  }
  const id = String(b.id || generateUuid());
  try {
    await ensureSchema();
    await getDbPool().query(
      `INSERT INTO investment_plans (
        id, name, price, daily_profit, duration_days, never_expire, first_income_mode, description, is_active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        name,
        price,
        dailyProfit,
        durationDays,
        b.neverExpire ? 1 : 0,
        b.firstIncomeMode === 'after_24h' ? 'after_24h' : 'instant',
        String(b.description || ''),
        b.isActive !== false ? 1 : 0,
        toMysqlDatetime(new Date()),
      ]
    );
    res.status(201).json({ ok: true, id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create plan.' });
  }
}

export async function updatePlan(req: AuthenticatedRequest, res: Response): Promise<void> {
  const planId = String(req.params.id || '').trim();
  const b = req.body || {};
  try {
    await ensureSchema();
    const [result] = await getDbPool().query(
      `UPDATE investment_plans SET
        name = COALESCE(?, name),
        price = COALESCE(?, price),
        daily_profit = COALESCE(?, daily_profit),
        duration_days = COALESCE(?, duration_days),
        never_expire = COALESCE(?, never_expire),
        first_income_mode = COALESCE(?, first_income_mode),
        description = COALESCE(?, description),
        is_active = COALESCE(?, is_active)
       WHERE id = ?`,
      [
        b.name !== undefined ? String(b.name) : null,
        b.price !== undefined ? Number(b.price) : null,
        b.dailyProfit !== undefined ? Number(b.dailyProfit) : null,
        b.durationDays !== undefined ? Number(b.durationDays) : null,
        b.neverExpire !== undefined ? (b.neverExpire ? 1 : 0) : null,
        b.firstIncomeMode !== undefined
          ? b.firstIncomeMode === 'after_24h'
            ? 'after_24h'
            : 'instant'
          : null,
        b.description !== undefined ? String(b.description) : null,
        b.isActive !== undefined ? (b.isActive ? 1 : 0) : null,
        planId,
      ]
    );
    const affected = (result as { affectedRows?: number }).affectedRows ?? 0;
    if (!affected) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update plan.' });
  }
}

export async function deletePlan(req: AuthenticatedRequest, res: Response): Promise<void> {
  const planId = String(req.params.id || '').trim();
  try {
    await ensureSchema();
    await getDbPool().query('DELETE FROM investment_plans WHERE id = ?', [planId]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete plan.' });
  }
}

export async function listPaymentMethods(_req: Request, res: Response): Promise<void> {
  try {
    await ensureSchema();
    const [rows] = await getDbPool().query<RowDataPacket[]>(
      'SELECT * FROM payment_methods ORDER BY created_at DESC'
    );
    res.json({
      paymentMethods: rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        logoUrl: String(r.logo_url || ''),
        accountNumber: String(r.account_number),
        holderName: String(r.holder_name || ''),
        isAvailable: Boolean(r.is_available),
        createdAt: toIsoString(r.created_at),
      })),
    });
  } catch (err) {
    res.status(503).json({ error: err instanceof Error ? err.message : 'Failed to load payment methods.' });
  }
}

export async function upsertPaymentMethod(req: AuthenticatedRequest, res: Response): Promise<void> {
  const b = req.body || {};
  const id = String(req.params.id || b.id || generateUuid()).trim();
  const name = String(b.name || '').trim();
  const accountNumber = String(b.accountNumber || '').trim();
  if (!name || !accountNumber) {
    res.status(400).json({ error: 'Method name and accountNumber are required.' });
    return;
  }
  try {
    await ensureSchema();
    await getDbPool().query(
      `INSERT INTO payment_methods (id, name, logo_url, account_number, holder_name, is_available, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name), logo_url = VALUES(logo_url), account_number = VALUES(account_number),
         holder_name = VALUES(holder_name), is_available = VALUES(is_available)`,
      [
        id,
        name,
        String(b.logoUrl || ''),
        accountNumber,
        String(b.holderName || ''),
        b.isAvailable !== false ? 1 : 0,
        toMysqlDatetime(new Date()),
      ]
    );
    res.json({ ok: true, id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save payment method.' });
  }
}

export async function deletePaymentMethod(req: AuthenticatedRequest, res: Response): Promise<void> {
  const id = String(req.params.id || '').trim();
  try {
    await ensureSchema();
    await getDbPool().query('DELETE FROM payment_methods WHERE id = ?', [id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete payment method.' });
  }
}

export async function listDeposits(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  try {
    await ensureSchema();
    const isAdmin = req.authUser.role === 'admin';
    const [rows] = isAdmin
      ? await getDbPool().query<RowDataPacket[]>('SELECT * FROM deposits ORDER BY created_at DESC')
      : await getDbPool().query<RowDataPacket[]>(
          'SELECT * FROM deposits WHERE user_id = ? ORDER BY created_at DESC',
          [req.authUser.id]
        );
    res.json({ deposits: rows });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load deposits.' });
  }
}

export async function createDeposit(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const b = req.body || {};
  const planId = String(b.planId || '').trim();
  const methodId = String(b.methodId || '').trim();
  const screenshotUrl = String(b.screenshotUrl || '').trim();
  const clientAmount = Number(b.amount);
  if (!planId || !methodId || !screenshotUrl) {
    res.status(400).json({ error: 'planId, methodId, and screenshotUrl are required.' });
    return;
  }

  try {
    await ensureSchema();
    const pool = getDbPool();

    const [[planRows], [methodRows], [settingsRows]] = await Promise.all([
      pool.query<RowDataPacket[]>('SELECT * FROM investment_plans WHERE id = ? LIMIT 1', [planId]),
      pool.query<RowDataPacket[]>('SELECT * FROM payment_methods WHERE id = ? LIMIT 1', [methodId]),
      pool.query<RowDataPacket[]>('SELECT discount_enabled, discount_percent FROM platform_settings WHERE id = 1 LIMIT 1'),
    ]);

    const dbPlan = planRows[0];
    if (!dbPlan || !dbPlan.is_active) {
      res.status(400).json({ error: 'Selected investment plan is unavailable.' });
      return;
    }

    const dbMethod = methodRows[0];
    if (!dbMethod || !dbMethod.is_available) {
      res.status(400).json({ error: 'Selected payment method is currently unavailable.' });
      return;
    }

    const basePrice = Number(dbPlan.price);
    const discEnabled = Boolean(settingsRows[0]?.discount_enabled);
    const discPct = discEnabled ? Math.min(90, Math.max(0, Number(settingsRows[0]?.discount_percent || 0))) : 0;
    const expectedPrice =
      discPct > 0 ? Math.max(1, Math.round(basePrice * (1 - discPct / 100))) : basePrice;

    if (Number.isFinite(clientAmount) && Math.abs(clientAmount - expectedPrice) > 1) {
      res.status(400).json({ error: `Invalid deposit amount. Expected Rs. ${expectedPrice.toLocaleString()}.` });
      return;
    }

    // Prevent duplicate deposit submission: if user already has a pending deposit for this plan
    const [existingPending] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM deposits WHERE user_id = ? AND plan_id = ? AND status = 'pending' LIMIT 1",
      [req.authUser.id, planId]
    );
    if (existingPending.length > 0) {
      res.status(400).json({
        error: 'You already have a pending deposit request for this plan. Please wait for Admin approval.',
        alreadyPending: true,
        id: existingPending[0].id,
      });
      return;
    }

    const id = generateUuid();
    const nowDate = new Date();
    const planName = String(dbPlan.name);
    const methodName = String(dbMethod.name);
    const txNote = String(b.transactionNote || '');

    await pool.query(
      `INSERT INTO deposits (
        id, user_id, user_name, user_phone, plan_id, plan_name, amount, method_id, method_name,
        screenshot_url, transaction_note, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [
        id,
        req.authUser.id,
        req.authUser.name,
        req.authUser.phone,
        planId,
        planName,
        expectedPrice,
        methodId,
        methodName,
        screenshotUrl,
        txNote,
        toMysqlDatetime(nowDate),
      ]
    );

    res.status(201).json({
      ok: true,
      id,
      deposit: {
        id,
        userId: req.authUser.id,
        userName: req.authUser.name,
        userPhone: req.authUser.phone,
        planId,
        planName,
        amount: expectedPrice,
        methodId,
        methodName,
        screenshotUrl,
        transactionNote: txNote,
        status: 'pending',
        createdAt: nowDate.toISOString(),
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to submit deposit.' });
  }
}

export async function distributeUplineReferralCommissions(
  conn: PoolConnection,
  userId: string,
  targetUserName: string,
  investedAmount: number,
  nowDt?: string | null
): Promise<Array<{ uplineId: string; uplineName: string; level: number; commission: number }>> {
  if (investedAmount <= 0) return [];
  const safeNowDt = nowDt || toMysqlDatetime(new Date()) || new Date().toISOString().slice(0, 23).replace('T', ' ');

  const [[settingsRows], [userRows]] = await Promise.all([
    conn.query<RowDataPacket[]>(
      'SELECT level1_percent, level2_percent, level3_percent FROM platform_settings WHERE id = 1 LIMIT 1'
    ),
    conn.query<RowDataPacket[]>(
      'SELECT id, name, referral_code, referred_by_code FROM users WHERE id = ? LIMIT 1',
      [userId]
    ),
  ]);

  const settings = settingsRows[0] || {};
  const targetUser = userRows[0];
  if (!targetUser) return [];

  const rates = [
    { level: 1, pct: Number(settings.level1_percent ?? 0) },
    { level: 2, pct: Number(settings.level2_percent ?? 0) },
    { level: 3, pct: Number(settings.level3_percent ?? 0) },
  ];

  const distributed: Array<{ uplineId: string; uplineName: string; level: number; commission: number }> = [];
  const visitedIds = new Set<string>([userId]);
  let currentRef = targetUser.referred_by_code ? String(targetUser.referred_by_code).trim() : null;

  for (const { level, pct } of rates) {
    if (!currentRef || pct <= 0) break;
    const [uplineRows] = await conn.query<RowDataPacket[]>(
      'SELECT id, name, referral_code, referred_by_code FROM users WHERE UPPER(TRIM(referral_code)) = UPPER(TRIM(?)) LIMIT 1 FOR UPDATE',
      [currentRef]
    );
    if (!uplineRows.length) break;
    const upline = uplineRows[0];
    const uplineId = String(upline.id);
    if (visitedIds.has(uplineId)) break;
    visitedIds.add(uplineId);

    const commission = Math.round((investedAmount * pct) / 100);
    if (commission > 0) {
      await conn.query(
        `UPDATE users SET
          balance = balance + ?,
          total_earned = total_earned + ?,
          referral_commission_earned = referral_commission_earned + ?
         WHERE id = ?`,
        [commission, commission, commission, uplineId]
      );
      await conn.query(
        `INSERT INTO transactions (id, user_id, type, title, amount, meta, created_at)
         VALUES (?, ?, 'referral_commission', ?, ?, ?, ?)`,
        [
          generateUuid(),
          uplineId,
          `Level ${level} Commission (${targetUserName || String(targetUser.name || 'Team Member')})`,
          commission,
          `${pct}% of Rs. ${investedAmount.toLocaleString()} plan activation`,
          safeNowDt,
        ]
      );
      distributed.push({
        uplineId,
        uplineName: String(upline.name || 'Upline'),
        level,
        commission,
      });
    }
    currentRef = upline.referred_by_code ? String(upline.referred_by_code).trim() : null;
  }

  return distributed;
}

export async function reviewDeposit(req: AuthenticatedRequest, res: Response): Promise<void> {
  const depositId = String(req.params.id || '').trim();
  const decision = req.body?.status === 'approved' ? 'approved' : req.body?.status === 'rejected' ? 'rejected' : null;
  if (!decision) {
    res.status(400).json({ error: 'status must be approved or rejected.' });
    return;
  }

  try {
    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM deposits WHERE id = ? FOR UPDATE',
        [depositId]
      );
      if (!rows.length) {
        const err = new Error('Deposit not found.');
        (err as Error & { statusCode?: number }).statusCode = 404;
        throw err;
      }
      const dep = rows[0];
      if (dep.status !== 'pending') {
        return { status: String(dep.status), alreadyReviewed: true };
      }

      const nowDt = toMysqlDatetime(new Date());
      await conn.query('UPDATE deposits SET status = ?, reviewed_at = ? WHERE id = ?', [
        decision,
        nowDt,
        depositId,
      ]);

      if (decision === 'approved') {
        const userId = String(dep.user_id);
        const planId = String(dep.plan_id);
        const planName = String(dep.plan_name);
        const amount = Number(dep.amount);

        const [planRows] = await conn.query<RowDataPacket[]>(
          'SELECT * FROM investment_plans WHERE id = ? LIMIT 1',
          [planId]
        );
        const p = planRows[0];
        const dailyProfit = p ? Number(p.daily_profit) : Math.max(1, Math.round(amount * 0.2));
        const durationDays = p ? Number(p.duration_days) : 50;
        const neverExpire = p ? Boolean(p.never_expire) : false;
        const firstIncomeMode = p ? (p.first_income_mode === 'after_24h' ? 'after_24h' : 'instant') : 'instant';

        const isInstant = firstIncomeMode === 'instant';
        const instantCredit = isInstant ? dailyProfit : 0;
        const userPlanId = generateUuid();
        const activatedAt = new Date();
        const nextPayoutAt = new Date(activatedAt.getTime() + 24 * 3600 * 1000);
        const expiresAt = neverExpire ? null : new Date(activatedAt.getTime() + durationDays * 24 * 3600 * 1000);

        await conn.query(
          `INSERT INTO user_plans (
            id, user_id, plan_id, plan_name, invested_amount, daily_profit, never_expire,
            first_income_mode, activated_at, next_payout_at, last_payout_at, expires_at, total_cycles_paid,
            status, activated_by_admin
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 0)`,
          [
            userPlanId,
            userId,
            planId,
            planName,
            amount,
            dailyProfit,
            neverExpire ? 1 : 0,
            firstIncomeMode,
            toMysqlDatetime(activatedAt),
            toMysqlDatetime(nextPayoutAt),
            isInstant ? toMysqlDatetime(activatedAt) : null,
            expiresAt ? toMysqlDatetime(expiresAt) : null,
            isInstant ? 1 : 0,
          ]
        );

        await conn.query(
          'UPDATE users SET total_invested = total_invested + ?, balance = balance + ?, total_earned = total_earned + ? WHERE id = ?',
          [amount, instantCredit, instantCredit, userId]
        );

        await conn.query(
          `INSERT INTO transactions (id, user_id, type, title, amount, meta, created_at)
           VALUES (?, ?, 'deposit', ?, ?, ?, ?)`,
          [
            generateUuid(),
            userId,
            `Deposit Approved (${planName})`,
            amount,
            `${String(dep.method_name || 'Wallet')} · Plan Activated`,
            nowDt,
          ]
        );

        if (isInstant && instantCredit > 0) {
          await conn.query(
            `INSERT INTO transactions (id, user_id, type, title, amount, meta, created_at)
             VALUES (?, ?, 'plan_income', ?, ?, 'Instant first profit credited on plan activation', ?)`,
            [generateUuid(), userId, `${planName} Instant First Income`, instantCredit, nowDt]
          );
        }

        // Distribute referral commissions to Level 1, Level 2, Level 3 uplines
        await distributeUplineReferralCommissions(
          conn,
          userId,
          String(dep.user_name || 'Team Member'),
          amount,
          nowDt
        );
      }

      return { status: decision, alreadyReviewed: false };
    });

    res.json({ ok: true, ...result });
  } catch (err) {
    const code = (err as Error & { statusCode?: number }).statusCode || 500;
    res.status(code).json({ error: err instanceof Error ? err.message : 'Failed to review deposit.' });
  }
}

export async function listWithdrawals(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  try {
    await ensureSchema();
    const isAdmin = req.authUser.role === 'admin';
    const [rows] = isAdmin
      ? await getDbPool().query<RowDataPacket[]>('SELECT * FROM withdrawals ORDER BY created_at DESC')
      : await getDbPool().query<RowDataPacket[]>(
          'SELECT * FROM withdrawals WHERE user_id = ? ORDER BY created_at DESC',
          [req.authUser.id]
        );
    res.json({ withdrawals: rows });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load withdrawals.' });
  }
}

export async function saveBoundPayoutAccount(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const methodName = String(req.body?.methodName || '').trim();
  const accountNumber = String(req.body?.accountNumber || '').trim();
  const holderName = String(req.body?.holderName || '').trim();

  if (!methodName || accountNumber.length < 6 || holderName.length < 2) {
    res.status(400).json({ error: 'Please enter valid payout method, account number, and holder name.' });
    return;
  }

  try {
    await ensureSchema();
    await getDbPool().query(
      `INSERT INTO profiles (user_id, bound_method_name, bound_account_number, bound_holder_name)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         bound_method_name = VALUES(bound_method_name),
         bound_account_number = VALUES(bound_account_number),
         bound_holder_name = VALUES(bound_holder_name)`,
      [req.authUser.id, methodName.slice(0, 100), accountNumber.slice(0, 100), holderName.slice(0, 160)]
    );
    res.json({
      ok: true,
      boundMethodName: methodName.slice(0, 100),
      boundAccountNumber: accountNumber.slice(0, 100),
      boundHolderName: holderName.slice(0, 160),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save payout account.' });
  }
}

export async function createWithdrawal(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const gross = Math.floor(Number(req.body?.amount));
  const taxScreenshotUrl = req.body?.taxPaymentScreenshotUrl
    ? String(req.body.taxPaymentScreenshotUrl).trim()
    : '';
  const taxTxNote = req.body?.taxTransactionNote ? String(req.body.taxTransactionNote).trim() : '';

  if (!Number.isFinite(gross) || gross <= 0) {
    res.status(400).json({ error: 'Enter a valid withdrawal amount.' });
    return;
  }

  const uid = req.authUser.id;
  try {
    await ensureSchema();
    const result = await withTransaction(async (conn) => {
      const [userRows] = await conn.query<RowDataPacket[]>(
        `SELECT u.id, u.name, u.phone, u.balance,
                p.bound_method_name, p.bound_account_number, p.bound_holder_name
         FROM users u
         LEFT JOIN profiles p ON p.user_id = u.id
         WHERE u.id = ?
         FOR UPDATE`,
        [uid]
      );
      if (!userRows.length) {
        const err = new Error('User account not found.');
        (err as Error & { statusCode?: number }).statusCode = 404;
        throw err;
      }

      const usr = userRows[0];
      const serverBalance = Number(usr.balance ?? 0);
      const boundMethod = String(usr.bound_method_name || '').trim();
      const boundNumber = String(usr.bound_account_number || '').trim();
      const boundHolder = String(usr.bound_holder_name || '').trim();

      if (!boundMethod || !boundNumber || !boundHolder) {
        const err = new Error('Please bind your payout account first.');
        (err as Error & { statusCode?: number }).statusCode = 400;
        throw err;
      }

      const [activePlanRows] = await conn.query<RowDataPacket[]>(
        "SELECT id FROM user_plans WHERE user_id = ? AND status = 'active' LIMIT 1",
        [uid]
      );
      if (!activePlanRows.length) {
        const err = new Error('An active investment plan is mandatory before requesting a withdrawal.');
        (err as Error & { statusCode?: number }).statusCode = 400;
        throw err;
      }

      const [pendingWdRows] = await conn.query<RowDataPacket[]>(
        "SELECT id FROM withdrawals WHERE user_id = ? AND status = 'pending' LIMIT 1 FOR UPDATE",
        [uid]
      );
      if (pendingWdRows.length > 0) {
        const err = new Error('You already have a pending withdrawal request. Please wait for review.');
        (err as Error & { statusCode?: number }).statusCode = 400;
        throw err;
      }

      const [settingsRows] = await conn.query<RowDataPacket[]>(
        'SELECT min_withdrawal, withdrawal_tax_percent, withdrawal_tax_mode FROM platform_settings WHERE id = 1 LIMIT 1'
      );
      const minW = Number(settingsRows[0]?.min_withdrawal ?? 200);
      const taxPct = Number(settingsRows[0]?.withdrawal_tax_percent ?? 5);
      const taxMode =
        settingsRows[0]?.withdrawal_tax_mode === 'pay_first' ? 'pay_first' : 'deduct_from_amount';

      if (gross < minW) {
        const err = new Error(`Minimum withdrawal amount is Rs. ${minW.toLocaleString()}.`);
        (err as Error & { statusCode?: number }).statusCode = 400;
        throw err;
      }
      if (gross > serverBalance) {
        const err = new Error('Insufficient wallet balance.');
        (err as Error & { statusCode?: number }).statusCode = 400;
        throw err;
      }
      if (taxMode === 'pay_first' && !taxScreenshotUrl) {
        const err = new Error('Advance tax payment screenshot is required before submitting withdrawal.');
        (err as Error & { statusCode?: number }).statusCode = 400;
        throw err;
      }

      const taxAmt = Math.max(0, Math.round((gross * taxPct) / 100));
      const netAmt = taxMode === 'pay_first' ? gross : Math.max(0, gross - taxAmt);
      const wdId = generateUuid();
      const txId = `tx-wd-${wdId}`;
      const nowDate = new Date();
      const nowDt = toMysqlDatetime(nowDate);
      const meta = `Pending · ${boundNumber}${taxMode === 'pay_first' ? ' · Advance Tax Submitted' : ''}`;

      await conn.query('UPDATE users SET balance = balance - ? WHERE id = ?', [gross, uid]);
      await conn.query(
        `INSERT INTO withdrawals (
          id, user_id, user_name, user_phone, method_name, account_number, holder_name,
          gross_amount, tax_percent, tax_amount, net_amount, tax_mode,
          tax_payment_screenshot_url, tax_transaction_note, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
        [
          wdId,
          uid,
          String(usr.name),
          String(usr.phone),
          boundMethod,
          boundNumber,
          boundHolder,
          gross,
          taxPct,
          taxAmt,
          netAmt,
          taxMode,
          taxScreenshotUrl || null,
          taxTxNote || null,
          nowDt,
        ]
      );

      await conn.query(
        `INSERT INTO transactions (id, user_id, type, title, amount, tax_amount, net_amount, meta, created_at)
         VALUES (?, ?, 'withdrawal', ?, ?, ?, ?, ?, ?)`,
        [txId, uid, `Withdrawal via ${boundMethod}`, gross, taxAmt, netAmt, meta, nowDt]
      );

      return {
        ok: true,
        newBalance: serverBalance - gross,
        withdrawal: {
          id: wdId,
          userId: uid,
          userName: String(usr.name),
          userPhone: String(usr.phone),
          methodName: boundMethod,
          accountNumber: boundNumber,
          holderName: boundHolder,
          grossAmount: gross,
          taxPercent: taxPct,
          taxAmount: taxAmt,
          netAmount: netAmt,
          taxMode,
          taxPaymentScreenshotUrl: taxScreenshotUrl || undefined,
          taxTransactionNote: taxTxNote || undefined,
          status: 'pending' as const,
          createdAt: nowDate.toISOString(),
        },
        transaction: {
          id: txId,
          userId: uid,
          type: 'withdrawal' as const,
          title: `Withdrawal via ${boundMethod}`,
          amount: gross,
          taxAmount: taxAmt,
          netAmount: netAmt,
          meta,
          createdAt: nowDate.toISOString(),
        },
      };
    });

    res.status(201).json(result);
  } catch (err) {
    const code = (err as Error & { statusCode?: number }).statusCode || 500;
    res.status(code).json({
      error: err instanceof Error ? err.message : 'Failed to submit withdrawal request.',
    });
  }
}

export async function reviewWithdrawal(req: AuthenticatedRequest, res: Response): Promise<void> {
  const id = String(req.params.id || '').trim();
  const decision = req.body?.status === 'approved' ? 'approved' : req.body?.status === 'rejected' ? 'rejected' : null;
  if (!decision) {
    res.status(400).json({ error: 'status must be approved or rejected.' });
    return;
  }
  try {
    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM withdrawals WHERE id = ? FOR UPDATE',
        [id]
      );
      if (!rows.length) {
        const err = new Error('Withdrawal not found.');
        (err as Error & { statusCode?: number }).statusCode = 404;
        throw err;
      }
      const w = rows[0];
      if (w.status !== 'pending') {
        return { status: String(w.status), alreadyReviewed: true };
      }
      await conn.query('UPDATE withdrawals SET status = ?, reviewed_at = ? WHERE id = ?', [
        decision,
        toMysqlDatetime(new Date()),
        id,
      ]);
      if (decision === 'approved') {
        await conn.query('UPDATE users SET total_withdrawn = total_withdrawn + ? WHERE id = ?', [
          Number(w.gross_amount),
          String(w.user_id),
        ]);
      } else if (decision === 'rejected') {
        await conn.query('UPDATE users SET balance = balance + ? WHERE id = ?', [
          Number(w.gross_amount),
          String(w.user_id),
        ]);
      }
      return { status: decision, alreadyReviewed: false };
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    const code = (err as Error & { statusCode?: number }).statusCode || 500;
    res.status(code).json({ error: err instanceof Error ? err.message : 'Failed to review withdrawal.' });
  }
}

export async function listProofs(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    await ensureSchema();
    const isAdmin = req.authUser?.role === 'admin';
    const [rows] = isAdmin
      ? await getDbPool().query<RowDataPacket[]>('SELECT * FROM withdrawal_proofs ORDER BY created_at DESC')
      : await getDbPool().query<RowDataPacket[]>(
          "SELECT * FROM withdrawal_proofs WHERE status = 'approved' OR user_id = ? ORDER BY created_at DESC",
          [req.authUser?.id || '']
        );
    res.json({ proofs: rows });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch proofs.' });
  }
}

export async function createProof(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const screenshotUrl = String(req.body?.screenshotUrl || '').trim();
  const comment = String(req.body?.comment || '').trim();

  if (!screenshotUrl) {
    res.status(400).json({ error: 'Withdrawal screenshot is required.' });
    return;
  }
  if (comment.length < 3) {
    res.status(400).json({ error: 'Please write a short payout comment (at least 3 characters).' });
    return;
  }

  try {
    await ensureSchema();
    const pool = getDbPool();
    const [approvedWd] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM withdrawals WHERE user_id = ? AND status = 'approved' LIMIT 1",
      [req.authUser.id]
    );
    if (!approvedWd.length) {
      res.status(400).json({
        error: 'You can upload a withdrawal proof after at least one withdrawal has been approved.',
      });
      return;
    }

    const id = generateUuid();
    const nowDate = new Date();
    await pool.query(
      `INSERT INTO withdrawal_proofs (
        id, user_id, user_name, screenshot_url, comment, reward_amount, status, created_at
      ) VALUES (?, ?, ?, ?, ?, 0, 'pending', ?)`,
      [id, req.authUser.id, req.authUser.name, screenshotUrl, comment, toMysqlDatetime(nowDate)]
    );

    res.status(201).json({
      ok: true,
      proof: {
        id,
        userId: req.authUser.id,
        userName: req.authUser.name,
        screenshotUrl,
        comment,
        rewardAmount: 0,
        status: 'pending' as const,
        createdAt: nowDate.toISOString(),
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to submit withdrawal proof.' });
  }
}

export async function deleteProof(req: AuthenticatedRequest, res: Response): Promise<void> {
  const proofId = String(req.params.id || '').trim();
  if (!proofId) {
    res.status(400).json({ error: 'Proof ID is required.' });
    return;
  }

  try {
    await ensureSchema();
    await getDbPool().query('DELETE FROM withdrawal_proofs WHERE id = ?', [proofId]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to delete withdrawal proof.',
    });
  }
}

export async function reviewProof(req: AuthenticatedRequest, res: Response): Promise<void> {
  const proofId = String(req.params.id || '').trim();
  const approve = Boolean(req.body?.approve);
  if (!proofId) {
    res.status(400).json({ error: 'Proof ID is required.' });
    return;
  }

  try {
    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM withdrawal_proofs WHERE id = ? FOR UPDATE',
        [proofId]
      );
      if (!rows.length) {
        const err = new Error('Withdrawal proof not found.');
        (err as Error & { statusCode?: number }).statusCode = 404;
        throw err;
      }
      const prf = rows[0];
      if (prf.status !== 'pending') {
        return {
          status: String(prf.status),
          rewardAmount: Number(prf.reward_amount ?? 0),
          alreadyReviewed: true,
        };
      }

      const rawReward = Number(req.body?.rewardAmount);
      const rewardAmount = approve
        ? Number.isFinite(rawReward) && rawReward >= 1
          ? Math.min(10, Math.max(1, Math.round(rawReward)))
          : Math.floor(Math.random() * 10) + 1
        : 0;
      const decision = approve ? 'approved' : 'rejected';
      const nowDt = toMysqlDatetime(new Date());

      await conn.query(
        'UPDATE withdrawal_proofs SET status = ?, reward_amount = ?, reviewed_at = ? WHERE id = ?',
        [decision, rewardAmount, nowDt, proofId]
      );

      if (approve && rewardAmount > 0) {
        await conn.query(
          'UPDATE users SET balance = balance + ?, total_earned = total_earned + ?, task_reward_earned = task_reward_earned + ? WHERE id = ?',
          [rewardAmount, rewardAmount, rewardAmount, String(prf.user_id)]
        );
        await conn.query(
          `INSERT INTO transactions (id, user_id, type, title, amount, meta, created_at)
           VALUES (?, ?, 'proof_reward', 'Withdrawal Proof Share Reward', ?, 'Published on Proofs Showcase', ?)`,
          [generateUuid(), String(prf.user_id), rewardAmount, nowDt]
        );
      }

      return { status: decision, rewardAmount, alreadyReviewed: false };
    });

    res.json({ ok: true, ...result });
  } catch (err) {
    const code = (err as Error & { statusCode?: number }).statusCode || 500;
    res.status(code).json({
      error: err instanceof Error ? err.message : 'Failed to review withdrawal proof.',
    });
  }
}

export async function reviewWhatsappTask(req: AuthenticatedRequest, res: Response): Promise<void> {
  const taskId = String(req.params.id || '').trim();
  const approve = Boolean(req.body?.approve);
  if (!taskId) {
    res.status(400).json({ error: 'Task ID is required.' });
    return;
  }

  try {
    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM whatsapp_tasks WHERE id = ? FOR UPDATE',
        [taskId]
      );
      if (!rows.length) {
        const err = new Error('WhatsApp task submission not found.');
        (err as Error & { statusCode?: number }).statusCode = 404;
        throw err;
      }
      const task = rows[0];
      if (task.status !== 'pending') {
        return {
          status: String(task.status),
          rewardAmount: Number(task.reward_amount ?? 0),
          alreadyReviewed: true,
        };
      }

      const decision = approve ? 'approved' : 'rejected';
      const [settingsRows] = await conn.query<RowDataPacket[]>(
        'SELECT whatsapp_reward_amount FROM platform_settings WHERE id = 1 LIMIT 1'
      );
      const defaultReward = Math.max(1, Number(settingsRows[0]?.whatsapp_reward_amount ?? 50));
      const rewardAmount = Number(task.reward_amount) > 0 ? Number(task.reward_amount) : defaultReward;
      const nowDt = toMysqlDatetime(new Date());
      const userId = String(task.user_id);

      // Check if user has ALREADY been credited a WhatsApp reward transaction
      const [existingRewardTx] = await conn.query<RowDataPacket[]>(
        "SELECT id FROM transactions WHERE user_id = ? AND type = 'whatsapp_reward' LIMIT 1",
        [userId]
      );

      const alreadyHasReward = existingRewardTx.length > 0;

      await conn.query(
        'UPDATE whatsapp_tasks SET status = ?, reward_amount = ?, reviewed_at = ? WHERE id = ?',
        [decision, rewardAmount, nowDt, taskId]
      );

      await conn.query(
        `INSERT INTO profiles (user_id, whatsapp_reward_status, whatsapp_screenshot_url)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE
           whatsapp_reward_status = VALUES(whatsapp_reward_status),
           whatsapp_screenshot_url = VALUES(whatsapp_screenshot_url)`,
        [userId, decision, String(task.screenshot_url || '')]
      );

      // If approving, reject any other pending tasks for this user so they don't linger
      if (approve) {
        await conn.query(
          "UPDATE whatsapp_tasks SET status = 'rejected', reviewed_at = ? WHERE user_id = ? AND id != ? AND status = 'pending'",
          [nowDt, userId, taskId]
        );
      }

      // Credit reward if approving and user has not received the reward transaction yet
      let credited = false;
      if (approve && !alreadyHasReward) {
        await conn.query(
          `UPDATE users SET
             balance = balance + ?,
             total_earned = total_earned + ?,
             task_reward_earned = task_reward_earned + ?
           WHERE id = ?`,
          [rewardAmount, rewardAmount, rewardAmount, userId]
        );
        await conn.query(
          `INSERT INTO transactions (id, user_id, type, title, amount, meta, created_at)
           VALUES (?, ?, 'whatsapp_reward', 'WhatsApp Channel Follow Reward', ?, 'One-time verified task bonus', ?)`,
          [generateUuid(), userId, rewardAmount, nowDt]
        );
        credited = true;
      }

      return {
        status: decision,
        rewardAmount: credited ? rewardAmount : (alreadyHasReward ? 0 : rewardAmount),
        alreadyReviewed: false,
        credited,
        alreadyHadReward: alreadyHasReward,
      };
    });

    res.json({ ok: true, ...result });
  } catch (err) {
    const code = (err as Error & { statusCode?: number }).statusCode || 500;
    res.status(code).json({
      error: err instanceof Error ? err.message : 'Failed to review WhatsApp task.',
    });
  }
}

export async function submitWhatsappTask(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const screenshotUrl = String(req.body?.screenshotUrl || '').trim();
  if (!screenshotUrl) {
    res.status(400).json({ error: 'screenshotUrl is required.' });
    return;
  }

  try {
    await ensureSchema();
    const result = await withTransaction(async (conn) => {
      const uid = req.authUser!.id;

      // 1. Check if user already claimed the reward
      const [existingTx] = await conn.query<RowDataPacket[]>(
        "SELECT id FROM transactions WHERE user_id = ? AND type = 'whatsapp_reward' LIMIT 1",
        [uid]
      );
      if (existingTx.length > 0) {
        const err = new Error('You have already received this one-time WhatsApp channel reward.');
        (err as Error & { statusCode?: number }).statusCode = 400;
        throw err;
      }

      // 2. Check if user already has an approved task
      const [existingApproved] = await conn.query<RowDataPacket[]>(
        "SELECT id FROM whatsapp_tasks WHERE user_id = ? AND status = 'approved' LIMIT 1",
        [uid]
      );
      if (existingApproved.length > 0) {
        const err = new Error('Your WhatsApp task has already been approved.');
        (err as Error & { statusCode?: number }).statusCode = 400;
        throw err;
      }

      // 3. Check if user already has a pending task
      const [existingPending] = await conn.query<RowDataPacket[]>(
        "SELECT * FROM whatsapp_tasks WHERE user_id = ? AND status = 'pending' LIMIT 1",
        [uid]
      );
      if (existingPending.length > 0) {
        return { task: existingPending[0], alreadyPending: true };
      }

      const [settingsRows] = await conn.query<RowDataPacket[]>(
        'SELECT whatsapp_reward_amount FROM platform_settings WHERE id = 1 LIMIT 1'
      );
      const rewardAmount = Math.max(1, Number(settingsRows[0]?.whatsapp_reward_amount ?? 50));
      const taskId = generateUuid();
      const nowDt = toMysqlDatetime(new Date());

      await conn.query(
        `INSERT INTO whatsapp_tasks (
          id, user_id, user_name, user_phone, screenshot_url, reward_amount, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
        [
          taskId,
          uid,
          req.authUser!.name,
          req.authUser!.phone,
          screenshotUrl,
          rewardAmount,
          nowDt,
        ]
      );

      await conn.query(
        `INSERT INTO profiles (user_id, whatsapp_reward_status, whatsapp_screenshot_url)
         VALUES (?, 'pending', ?)
         ON DUPLICATE KEY UPDATE
           whatsapp_reward_status = 'pending',
           whatsapp_screenshot_url = VALUES(whatsapp_screenshot_url)`,
        [uid, screenshotUrl]
      );

      return {
        task: {
          id: taskId,
          userId: uid,
          userName: req.authUser!.name,
          userPhone: req.authUser!.phone,
          screenshotUrl,
          rewardAmount,
          status: 'pending',
          createdAt: new Date().toISOString(),
        },
        alreadyPending: false,
      };
    });

    res.status(201).json({ ok: true, ...result });
  } catch (err) {
    const code = (err as Error & { statusCode?: number }).statusCode || 500;
    res.status(code).json({
      error: err instanceof Error ? err.message : 'Failed to submit WhatsApp task.',
    });
  }
}

export async function redeemPromoCode(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const code = String(req.body?.code || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!code) {
    res.status(400).json({ error: 'Please enter a promo code.' });
    return;
  }

  try {
    const uid = req.authUser.id;
    const result = await withTransaction(async (conn) => {
      const [promoRows] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM promo_codes WHERE UPPER(TRIM(code)) = ? LIMIT 1 FOR UPDATE',
        [code]
      );
      if (!promoRows.length || !promoRows[0].is_active) {
        const err = new Error('Promo code not found or paused.');
        (err as Error & { statusCode?: number }).statusCode = 404;
        throw err;
      }
      const p = promoRows[0];
      const used = parseJsonField<string[]>(p.used_by_user_ids, []);
      if (used.includes(uid)) {
        const err = new Error('You have already redeemed this promo code.');
        (err as Error & { statusCode?: number }).statusCode = 409;
        throw err;
      }
      if (used.length >= Number(p.max_uses)) {
        const err = new Error('This promo code has reached its usage limit.');
        (err as Error & { statusCode?: number }).statusCode = 409;
        throw err;
      }

      const [userRows] = await conn.query<RowDataPacket[]>(
        'SELECT id, balance, total_earned, task_reward_earned FROM users WHERE id = ? LIMIT 1 FOR UPDATE',
        [uid]
      );
      if (!userRows.length) {
        const err = new Error('User account not found.');
        (err as Error & { statusCode?: number }).statusCode = 404;
        throw err;
      }

      const reward = Math.max(0, Number(p.reward_amount));
      const nextUsed = [...used, uid];
      const nowDate = new Date();
      const nowDt = toMysqlDatetime(nowDate);
      const txId = generateUuid();
      const promoTitle = `Promo Code Redeemed (${String(p.code)})`;

      await conn.query('UPDATE promo_codes SET used_by_user_ids = ? WHERE id = ?', [
        JSON.stringify(nextUsed),
        String(p.id),
      ]);
      await conn.query(
        'UPDATE users SET balance = balance + ?, total_earned = total_earned + ?, task_reward_earned = task_reward_earned + ? WHERE id = ?',
        [reward, reward, reward, uid]
      );
      await conn.query(
        `INSERT INTO transactions (id, user_id, type, title, amount, meta, created_at)
         VALUES (?, ?, 'promo_reward', ?, ?, 'Instant Bonus Credit', ?)`,
        [txId, uid, promoTitle, reward, nowDt]
      );

      const newBalance = Number(userRows[0].balance ?? 0) + reward;
      const newTotalEarned = Number(userRows[0].total_earned ?? 0) + reward;
      const newTaskRewardEarned = Number(userRows[0].task_reward_earned ?? 0) + reward;

      return {
        promoId: String(p.id),
        code: String(p.code),
        rewardAmount: reward,
        newBalance,
        totalEarned: newTotalEarned,
        taskRewardEarned: newTaskRewardEarned,
        transaction: {
          id: txId,
          userId: uid,
          type: 'promo_reward' as const,
          title: promoTitle,
          amount: reward,
          meta: 'Instant Bonus Credit',
          createdAt: nowDate.toISOString(),
        },
      };
    });

    res.json({ ok: true, ...result });
  } catch (err) {
    const codeStatus = (err as Error & { statusCode?: number }).statusCode || 500;
    res.status(codeStatus).json({ error: err instanceof Error ? err.message : 'Promo redemption failed.' });
  }
}

export async function listPromos(_req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    await ensureSchema();
    const [rows] = await getDbPool().query<RowDataPacket[]>('SELECT * FROM promo_codes ORDER BY created_at DESC');
    res.json({ promoCodes: rows });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list promo codes.' });
  }
}

export async function createPromo(req: AuthenticatedRequest, res: Response): Promise<void> {
  const b = req.body || {};
  const code = String(b.code || '').trim().toUpperCase().replace(/\s+/g, '');
  const rewardAmount = Number(b.rewardAmount);
  const maxUses = Math.max(1, Number(b.maxUses || 100));
  if (!code || !Number.isFinite(rewardAmount) || rewardAmount <= 0) {
    res.status(400).json({ error: 'Promo code and positive rewardAmount required.' });
    return;
  }
  const id = generateUuid();
  try {
    await ensureSchema();
    const [existing] = await getDbPool().query<RowDataPacket[]>(
      'SELECT id FROM promo_codes WHERE UPPER(TRIM(code)) = ? LIMIT 1',
      [code]
    );
    if (existing.length > 0) {
      res.status(409).json({ error: `Promo code "${code}" already exists.` });
      return;
    }
    await getDbPool().query(
      `INSERT INTO promo_codes (id, code, reward_amount, max_uses, used_by_user_ids, is_active, created_at)
       VALUES (?, ?, ?, ?, '[]', 1, ?)`,
      [id, code, rewardAmount, maxUses, toMysqlDatetime(new Date())]
    );
    res.status(201).json({ ok: true, id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create promo code.' });
  }
}

export async function togglePromo(req: AuthenticatedRequest, res: Response): Promise<void> {
  const id = String(req.params.id || '').trim();
  const isActive = Boolean(req.body?.isActive);
  try {
    await ensureSchema();
    await getDbPool().query('UPDATE promo_codes SET is_active = ? WHERE id = ?', [
      isActive ? 1 : 0,
      id,
    ]);
    res.json({ ok: true, isActive });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to toggle promo code.' });
  }
}

export async function deletePromo(req: AuthenticatedRequest, res: Response): Promise<void> {
  const id = String(req.params.id || '').trim();
  try {
    await ensureSchema();
    await getDbPool().query('DELETE FROM promo_codes WHERE id = ?', [id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete promo code.' });
  }
}

export async function listAdminUsers(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    await ensureSchema();
    const q = String(req.query.q || '').trim();
    const [rows] = q
      ? await getDbPool().query<RowDataPacket[]>(
          `SELECT u.*, p.whatsapp_reward_status, p.whatsapp_screenshot_url,
                  p.bound_method_name, p.bound_account_number, p.bound_holder_name
           FROM users u
           LEFT JOIN profiles p ON p.user_id = u.id
           WHERE u.phone LIKE ? OR u.name LIKE ? OR u.referral_code LIKE ?
           ORDER BY u.created_at DESC`,
          [`%${q}%`, `%${q}%`, `%${q}%`]
        )
      : await getDbPool().query<RowDataPacket[]>(
          `SELECT u.*, p.whatsapp_reward_status, p.whatsapp_screenshot_url,
                  p.bound_method_name, p.bound_account_number, p.bound_holder_name
           FROM users u
           LEFT JOIN profiles p ON p.user_id = u.id
           ORDER BY u.created_at DESC`
        );
    res.json({ users: rows.map(mapUserRow) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch users.' });
  }
}

export async function updateAdminUser(req: AuthenticatedRequest, res: Response): Promise<void> {
  const id = String(req.params.id || '').trim();
  const b = req.body || {};
  try {
    await ensureSchema();
    const newPassword = String(b.password || '').trim();
    let passwordHashUpdate: string | null = null;
    if (newPassword.length > 0) {
      if (newPassword.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters.' });
        return;
      }
      passwordHashUpdate = await bcrypt.hash(newPassword, 10);
    }

    await getDbPool().query(
      `UPDATE users SET
        name = COALESCE(?, name),
        phone = COALESCE(?, phone),
        role = COALESCE(?, role),
        is_team_leader = COALESCE(?, is_team_leader),
        balance = COALESCE(?, balance),
        referral_code = COALESCE(?, referral_code),
        referred_by_code = COALESCE(?, referred_by_code),
        password_hash = COALESCE(?, password_hash)
       WHERE id = ?`,
      [
        b.name !== undefined ? String(b.name) : null,
        b.phone !== undefined ? String(b.phone) : null,
        b.role !== undefined ? (b.role === 'admin' ? 'admin' : 'user') : null,
        b.isTeamLeader !== undefined ? (b.isTeamLeader ? 1 : 0) : null,
        b.balance !== undefined ? Number(b.balance) : null,
        b.referralCode !== undefined ? String(b.referralCode).toUpperCase() : null,
        b.referredByCode !== undefined ? (b.referredByCode ? String(b.referredByCode).toUpperCase() : null) : null,
        passwordHashUpdate,
        id,
      ]
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update user.' });
  }
}

export async function adjustAdminUserBalance(req: AuthenticatedRequest, res: Response): Promise<void> {
  const id = String(req.params.id || '').trim();
  const mode = req.body?.mode === 'cut' ? 'cut' : req.body?.mode === 'plus' ? 'plus' : null;
  const amount = Math.round(Number(req.body?.amount));

  if (!id || !mode || !Number.isFinite(amount) || amount <= 0) {
    res.status(400).json({ error: 'Valid user id, mode (plus/cut), and positive amount are required.' });
    return;
  }

  try {
    const result = await withTransaction(async (conn) => {
      const [userRows] = await conn.query<RowDataPacket[]>(
        'SELECT id, name, balance FROM users WHERE id = ? FOR UPDATE',
        [id]
      );
      if (!userRows.length) {
        const err = new Error('User not found.');
        (err as Error & { statusCode?: number }).statusCode = 404;
        throw err;
      }

      const currentBalance = Number(userRows[0].balance ?? 0);
      const nextBalance =
        mode === 'plus'
          ? currentBalance + amount
          : Math.max(0, currentBalance - amount);

      await conn.query('UPDATE users SET balance = ? WHERE id = ?', [nextBalance, id]);

      const txId = generateUuid();
      const nowDate = new Date();
      const nowDt = toMysqlDatetime(nowDate);
      const title =
        mode === 'plus'
          ? `Admin Balance Added (+Rs. ${amount.toLocaleString()})`
          : `Admin Balance Cut (-Rs. ${amount.toLocaleString()})`;
      const meta = `New balance: Rs. ${nextBalance.toLocaleString()}`;

      await conn.query(
        `INSERT INTO transactions (id, user_id, type, title, amount, meta, created_at)
         VALUES (?, ?, 'admin_adjustment', ?, ?, ?, ?)`,
        [txId, id, title, amount, meta, nowDt]
      );

      const [updatedRows] = await conn.query<RowDataPacket[]>(
        `SELECT u.*, p.whatsapp_reward_status, p.whatsapp_screenshot_url,
                p.bound_method_name, p.bound_account_number, p.bound_holder_name
         FROM users u
         LEFT JOIN profiles p ON p.user_id = u.id
         WHERE u.id = ?
         LIMIT 1`,
        [id]
      );

      return {
        balance: nextBalance,
        user: mapUserRow(updatedRows[0]),
        transaction: {
          id: txId,
          userId: id,
          type: 'admin_adjustment' as const,
          title,
          amount,
          meta,
          createdAt: nowDate.toISOString(),
        },
      };
    });

    res.json({ ok: true, ...result });
  } catch (err) {
    const code = (err as Error & { statusCode?: number }).statusCode || 500;
    res.status(code).json({
      error: err instanceof Error ? err.message : 'Failed to update user balance.',
    });
  }
}

export async function activateAdminUserPlan(req: AuthenticatedRequest, res: Response): Promise<void> {
  const b = req.body || {};
  const userId = String(b.userId || '').trim();
  const planId = String(b.planId || '').trim();
  const mode = b.mode === 'standard' ? 'standard' : 'direct';
  const planType = b.planType === 'leader' ? 'leader' : 'user';
  const neverExpireOverride =
    typeof b.neverExpireOverride === 'boolean' ? b.neverExpireOverride : undefined;
  const level1TargetInput = Number(b.level1Target);

  if (!userId || !planId) {
    res.status(400).json({ error: 'userId and planId are required.' });
    return;
  }

  try {
    const result = await withTransaction(async (conn) => {
      const [[userRows], [planRows], [settingsRows]] = await Promise.all([
        conn.query<RowDataPacket[]>('SELECT * FROM users WHERE id = ? FOR UPDATE', [userId]),
        conn.query<RowDataPacket[]>('SELECT * FROM investment_plans WHERE id = ? LIMIT 1', [planId]),
        conn.query<RowDataPacket[]>('SELECT * FROM platform_settings WHERE id = 1 LIMIT 1'),
      ]);

      if (!userRows.length) {
        const err = new Error('Target user not found.');
        (err as Error & { statusCode?: number }).statusCode = 404;
        throw err;
      }
      if (!planRows.length) {
        const err = new Error('Investment plan not found.');
        (err as Error & { statusCode?: number }).statusCode = 404;
        throw err;
      }

      const targetUser = userRows[0];
      const plan = planRows[0];
      const settings = settingsRows[0] || {};

      const isLeader = mode === 'direct' && planType === 'leader';
      const isLifetime = mode === 'standard'
        ? (neverExpireOverride ?? Boolean(plan.never_expire))
        : Boolean(plan.never_expire);
      const firstIncomeMode = plan.first_income_mode === 'after_24h' ? 'after_24h' : 'instant';
      const isInstant = firstIncomeMode === 'instant';
      const investedAmount = Math.max(0, Number(plan.price) || 0);
      const dailyProfit = Math.max(0, Number(plan.daily_profit) || 0);
      const durationDays = Math.max(1, Number(plan.duration_days) || 30);

      const nowMs = Date.now();
      const nowDate = new Date(nowMs);
      const nowDt = toMysqlDatetime(nowDate);
      const dayMs = 24 * 60 * 60 * 1000;
      const nextPayoutDate = new Date(nowMs + dayMs);
      const expiresDate = isLifetime ? null : new Date(nowMs + durationDays * dayMs);
      const teamLeaderTarget = isLeader
        ? (Number.isFinite(level1TargetInput) && level1TargetInput > 0
            ? level1TargetInput
            : Number(settings.team_leader_24h_target ?? 5000))
        : null;
      const targetDeadlineDate = isLeader ? new Date(nowMs + dayMs) : null;
      const userPlanId = generateUuid();

      await conn.query(
        `INSERT INTO user_plans (
          id, user_id, plan_id, plan_name, invested_amount, daily_profit, never_expire,
          first_income_mode, activated_at, next_payout_at, last_payout_at, expires_at,
          total_cycles_paid, status, activated_by_admin, is_leader_plan,
          team_leader_target, target_deadline, target_achieved
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 1, ?, ?, ?, 0)`,
        [
          userPlanId,
          userId,
          planId,
          String(plan.name),
          investedAmount,
          dailyProfit,
          isLifetime ? 1 : 0,
          firstIncomeMode,
          nowDt,
          toMysqlDatetime(nextPayoutDate),
          isInstant ? nowDt : null,
          expiresDate ? toMysqlDatetime(expiresDate) : null,
          isInstant ? 1 : 0,
          isLeader ? 1 : 0,
          teamLeaderTarget,
          targetDeadlineDate ? toMysqlDatetime(targetDeadlineDate) : null,
        ]
      );

      const instantCredit = isInstant ? dailyProfit : 0;
      await conn.query(
        `UPDATE users SET
          total_invested = total_invested + ?,
          balance = balance + ?,
          total_earned = total_earned + ?,
          is_team_leader = IF(? = 1, 1, is_team_leader)
         WHERE id = ?`,
        [investedAmount, instantCredit, instantCredit, isLeader ? 1 : 0, userId]
      );

      if (instantCredit > 0) {
        const meta =
          mode === 'direct'
            ? isLeader
              ? 'Admin Direct Leader Plan Activation'
              : 'Admin Direct User Plan Activation'
            : 'Credited on plan activation';
        await conn.query(
          `INSERT INTO transactions (id, user_id, type, title, amount, meta, created_at)
           VALUES (?, ?, 'plan_income', ?, ?, ?, ?)`,
          [generateUuid(), userId, `${String(plan.name)} Instant First Income`, instantCredit, meta, nowDt]
        );
      }

      const shouldDistributeCommission =
        mode === 'standard' ||
        b.distributeCommission === true ||
        (mode === 'direct' && planType === 'user' && b.distributeCommission !== false);

      if (shouldDistributeCommission) {
        await distributeUplineReferralCommissions(
          conn,
          userId,
          String(targetUser.name || 'Team Member'),
          investedAmount,
          nowDt
        );
      }

      return {
        userPlan: {
          id: userPlanId,
          userId,
          planId,
          planName: String(plan.name),
          investedAmount,
          dailyProfit,
          neverExpire: isLifetime,
          firstIncomeMode,
          activatedAt: nowDate.toISOString(),
          nextPayoutAt: nextPayoutDate.toISOString(),
          lastPayoutAt: isInstant ? nowDate.toISOString() : undefined,
          expiresAt: expiresDate ? expiresDate.toISOString() : null,
          totalCyclesPaid: isInstant ? 1 : 0,
          status: 'active' as const,
          activatedByAdmin: true,
          isLeaderPlan: isLeader,
          teamLeaderTarget: teamLeaderTarget ?? undefined,
          targetDeadline: targetDeadlineDate ? targetDeadlineDate.toISOString() : undefined,
          targetAchieved: false,
        },
      };
    });

    res.status(201).json({ ok: true, ...result });
  } catch (err) {
    const code = (err as Error & { statusCode?: number }).statusCode || 500;
    res.status(code).json({
      error: err instanceof Error ? err.message : 'Failed to activate plan.',
    });
  }
}

export async function deleteAdminUserPlan(req: AuthenticatedRequest, res: Response): Promise<void> {
  const id = String(req.params.id || '').trim();
  if (!id) {
    res.status(400).json({ error: 'User plan ID is required.' });
    return;
  }
  try {
    await ensureSchema();
    await getDbPool().query('DELETE FROM user_plans WHERE id = ?', [id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to delete user plan.',
    });
  }
}

export async function moderateAdminUser(req: AuthenticatedRequest, res: Response): Promise<void> {
  const id = String(req.params.id || '').trim();
  const b = req.body || {};
  if (!id) {
    res.status(400).json({ error: 'User ID is required.' });
    return;
  }
  try {
    await ensureSchema();
    const [existingRows] = await getDbPool().query<RowDataPacket[]>(
      'SELECT id, role FROM users WHERE id = ? LIMIT 1',
      [id]
    );
    if (!existingRows.length) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (existingRows[0].role === 'admin') {
      res.status(400).json({ error: 'Cannot block an admin account.' });
      return;
    }

    await getDbPool().query(
      `UPDATE users SET
        is_account_blocked = COALESCE(?, is_account_blocked),
        is_chat_blocked = COALESCE(?, is_chat_blocked)
       WHERE id = ?`,
      [
        b.isAccountBlocked !== undefined ? (b.isAccountBlocked ? 1 : 0) : null,
        b.isChatBlocked !== undefined ? (b.isChatBlocked ? 1 : 0) : null,
        id,
      ]
    );

    const [updatedRows] = await getDbPool().query<RowDataPacket[]>(
      `SELECT u.*, p.whatsapp_reward_status, p.whatsapp_screenshot_url,
              p.bound_method_name, p.bound_account_number, p.bound_holder_name
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.id = ?
       LIMIT 1`,
      [id]
    );
    res.json({ ok: true, user: mapUserRow(updatedRows[0]) });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to update user block status.',
    });
  }
}

export async function getAdminSettings(_req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    await ensureSchema();
    const [rows] = await getDbPool().query<RowDataPacket[]>(
      'SELECT * FROM platform_settings WHERE id = 1 LIMIT 1'
    );
    res.json({ settings: mapSettingsRow(rows[0], true) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load settings.' });
  }
}

export async function updateAdminSettings(req: AuthenticatedRequest, res: Response): Promise<void> {
  const s = req.body || {};
  try {
    await ensureSchema();
    const spinRewardVal =
      s.spinRewardAmount !== undefined && Number.isFinite(Number(s.spinRewardAmount))
        ? Math.max(1, Math.round(Number(s.spinRewardAmount)))
        : null;
    await getDbPool().query(
      `UPDATE platform_settings SET
        platform_name = COALESCE(?, platform_name),
        whatsapp_channel_url = COALESCE(?, whatsapp_channel_url),
        whatsapp_reward_amount = COALESCE(?, whatsapp_reward_amount),
        registration_bonus = COALESCE(?, registration_bonus),
        min_deposit = COALESCE(?, min_deposit),
        min_withdrawal = COALESCE(?, min_withdrawal),
        withdrawal_tax_percent = COALESCE(?, withdrawal_tax_percent),
        withdrawal_tax_mode = COALESCE(?, withdrawal_tax_mode),
        tax_payment_method_name = COALESCE(?, tax_payment_method_name),
        tax_payment_account_number = COALESCE(?, tax_payment_account_number),
        tax_payment_holder_name = COALESCE(?, tax_payment_holder_name),
        level1_percent = COALESCE(?, level1_percent),
        level2_percent = COALESCE(?, level2_percent),
        level3_percent = COALESCE(?, level3_percent),
        team_leader_24h_target = COALESCE(?, team_leader_24h_target),
        discount_enabled = COALESCE(?, discount_enabled),
        discount_percent = COALESCE(?, discount_percent),
        spin_reward_amount = COALESCE(?, spin_reward_amount),
        plan_list_poster_url = COALESCE(?, plan_list_poster_url),
        withdrawal_rules = COALESCE(?, withdrawal_rules)
       WHERE id = 1`,
      [
        s.platformName !== undefined ? String(s.platformName) : null,
        s.whatsappChannelUrl !== undefined ? String(s.whatsappChannelUrl) : null,
        s.whatsappRewardAmount !== undefined ? Number(s.whatsappRewardAmount) : null,
        s.registrationBonus !== undefined ? Number(s.registrationBonus) : null,
        s.minDeposit !== undefined ? Number(s.minDeposit) : null,
        s.minWithdrawal !== undefined ? Number(s.minWithdrawal) : null,
        s.withdrawalTaxPercent !== undefined ? Number(s.withdrawalTaxPercent) : null,
        s.withdrawalTaxMode !== undefined
          ? s.withdrawalTaxMode === 'pay_first'
            ? 'pay_first'
            : 'deduct_from_amount'
          : null,
        s.taxPaymentMethodName !== undefined ? String(s.taxPaymentMethodName) : null,
        s.taxPaymentAccountNumber !== undefined ? String(s.taxPaymentAccountNumber) : null,
        s.taxPaymentHolderName !== undefined ? String(s.taxPaymentHolderName) : null,
        s.level1Percent !== undefined ? Number(s.level1Percent) : null,
        s.level2Percent !== undefined ? Number(s.level2Percent) : null,
        s.level3Percent !== undefined ? Number(s.level3Percent) : null,
        s.teamLeader24hTarget !== undefined ? Number(s.teamLeader24hTarget) : null,
        s.discountEnabled !== undefined ? (s.discountEnabled ? 1 : 0) : null,
        s.discountPercent !== undefined ? Number(s.discountPercent) : null,
        spinRewardVal,
        s.planListPosterUrl !== undefined ? String(s.planListPosterUrl) : null,
        Array.isArray(s.withdrawalRules) ? JSON.stringify(s.withdrawalRules) : null,
      ]
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update settings.' });
  }
}

// ============================================================================
// 4D Lucky Spin Controllers
// ============================================================================

async function computeUserSpinMetrics(
  conn: Pool | PoolConnection,
  userId: string,
  referralCode: string
) {
  const [[selfPlanRows], [l1Rows], [usedRows]] = await Promise.all([
    conn.query<RowDataPacket[]>(
      'SELECT COUNT(*) AS cnt FROM user_plans WHERE user_id = ?',
      [userId]
    ),
    conn.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS cnt
       FROM users u
       WHERE u.id <> ?
         AND UPPER(TRIM(COALESCE(u.referred_by_code, ''))) = UPPER(TRIM(?))
         AND (
           u.total_invested > 0
           OR EXISTS (SELECT 1 FROM user_plans up WHERE up.user_id = u.id)
         )`,
      [userId, referralCode]
    ),
    conn.query<RowDataPacket[]>(
      'SELECT COUNT(*) AS cnt FROM spin_logs WHERE user_id = ?',
      [userId]
    ),
  ]);

  const selfInvestmentsCount = Number(selfPlanRows[0]?.cnt ?? 0);
  const qualifiedL1Count = Number(l1Rows[0]?.cnt ?? 0);
  const usedSpins = Number(usedRows[0]?.cnt ?? 0);
  const totalEarnedSpins = selfInvestmentsCount + Math.floor(qualifiedL1Count / 2);
  const remainingSpins = Math.max(0, totalEarnedSpins - usedSpins);
  const nextL1Progress = qualifiedL1Count % 2;

  return {
    selfInvestmentsCount,
    qualifiedL1Count,
    usedSpins,
    totalEarnedSpins,
    remainingSpins,
    nextL1Progress,
  };
}

export async function getSpinStatus(req: AuthenticatedRequest, res: Response): Promise<void> {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  try {
    await ensureSchema();
    const pool = getDbPool();
    const [metrics, [settingsRows], [historyRows]] = await Promise.all([
      computeUserSpinMetrics(pool, req.authUser.id, req.authUser.referralCode),
      pool.query<RowDataPacket[]>('SELECT spin_reward_amount FROM platform_settings WHERE id = 1 LIMIT 1'),
      pool.query<RowDataPacket[]>(
        'SELECT id, reward_amount, landed_index, created_at FROM spin_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 30',
        [req.authUser.id]
      ),
    ]);

    const configuredReward = Math.max(1, Math.round(Number(settingsRows[0]?.spin_reward_amount ?? 5)));
    const wheelSlices = buildSpinWheelSlices(configuredReward);

    res.json({
      ...metrics,
      wheelSlices,
      history: historyRows.map((r) => ({
        id: String(r.id),
        rewardAmount: Number(r.reward_amount),
        landedIndex: Number(r.landed_index ?? 0),
        createdAt: toIsoString(r.created_at),
      })),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load Lucky Spin status.',
    });
  }
}

export async function playSpinWheel(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const uid = req.authUser.id;
  try {
    const result = await withTransaction(async (conn) => {
      const [userRows] = await conn.query<RowDataPacket[]>(
        'SELECT id, referral_code, balance FROM users WHERE id = ? FOR UPDATE',
        [uid]
      );
      if (!userRows.length) {
        const err = new Error('User account not found.');
        (err as Error & { statusCode?: number }).statusCode = 404;
        throw err;
      }

      const referralCode = String(userRows[0].referral_code || req.authUser!.referralCode);
      const metrics = await computeUserSpinMetrics(conn, uid, referralCode);

      if (metrics.remainingSpins <= 0) {
        const err = new Error(
          'No spins remaining. Earn +1 spin for every plan investment or every 2 invested Level-1 referrals.'
        );
        (err as Error & { statusCode?: number }).statusCode = 400;
        throw err;
      }

      const [settingsRows] = await conn.query<RowDataPacket[]>(
        'SELECT spin_reward_amount FROM platform_settings WHERE id = 1 LIMIT 1'
      );
      const rewardAmount = Math.max(1, Math.round(Number(settingsRows[0]?.spin_reward_amount ?? 5)));
      const wheelSlices = buildSpinWheelSlices(rewardAmount);
      const landedIndex = Math.max(0, wheelSlices.indexOf(rewardAmount));

      const nowDate = new Date();
      const nowDt = toMysqlDatetime(nowDate);
      const spinId = generateUuid();

      await conn.query(
        'INSERT INTO spin_logs (id, user_id, reward_amount, landed_index, created_at) VALUES (?, ?, ?, ?, ?)',
        [spinId, uid, rewardAmount, landedIndex, nowDt]
      );

      await conn.query(
        'UPDATE users SET balance = balance + ?, total_earned = total_earned + ?, task_reward_earned = task_reward_earned + ? WHERE id = ?',
        [rewardAmount, rewardAmount, rewardAmount, uid]
      );

      await conn.query(
        `INSERT INTO transactions (id, user_id, type, title, amount, meta, created_at)
         VALUES (?, ?, 'spin_reward', 'Royal 4D Spin Reward', ?, 'Lucky Spin Prize Credited', ?)`,
        [generateUuid(), uid, rewardAmount, nowDt]
      );

      const [[updatedUserRows], [historyRows]] = await Promise.all([
        conn.query<RowDataPacket[]>('SELECT balance FROM users WHERE id = ? LIMIT 1', [uid]),
        conn.query<RowDataPacket[]>(
          'SELECT id, reward_amount, landed_index, created_at FROM spin_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 30',
          [uid]
        ),
      ]);

      return {
        ok: true,
        rewardAmount,
        landedIndex,
        wheelSlices,
        remainingSpins: Math.max(0, metrics.remainingSpins - 1),
        totalEarnedSpins: metrics.totalEarnedSpins,
        usedSpins: metrics.usedSpins + 1,
        selfInvestmentsCount: metrics.selfInvestmentsCount,
        qualifiedL1Count: metrics.qualifiedL1Count,
        nextL1Progress: metrics.nextL1Progress,
        newBalance: Number(updatedUserRows[0]?.balance ?? 0),
        spinLog: {
          id: spinId,
          rewardAmount,
          landedIndex,
          createdAt: nowDate.toISOString(),
        },
        history: historyRows.map((r) => ({
          id: String(r.id),
          rewardAmount: Number(r.reward_amount),
          landedIndex: Number(r.landed_index ?? 0),
          createdAt: toIsoString(r.created_at),
        })),
      };
    });

    res.json(result);
  } catch (err) {
    const code = (err as Error & { statusCode?: number }).statusCode || 500;
    res.status(code).json({
      error: err instanceof Error ? err.message : 'Unable to spin right now.',
    });
  }
}

export async function getAdminSpinSummary(_req: AuthenticatedRequest, res: Response): Promise<void> {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  try {
    await ensureSchema();
    const pool = getDbPool();
    const [[aggRows], [settingsRows], [recentRows]] = await Promise.all([
      pool.query<RowDataPacket[]>(
        'SELECT COUNT(*) AS totalSpins, COALESCE(SUM(reward_amount), 0) AS totalPaid FROM spin_logs'
      ),
      pool.query<RowDataPacket[]>('SELECT spin_reward_amount FROM platform_settings WHERE id = 1 LIMIT 1'),
      pool.query<RowDataPacket[]>(
        `SELECT sl.id, sl.user_id, sl.reward_amount, sl.created_at, u.name AS user_name, u.phone AS user_phone
         FROM spin_logs sl
         LEFT JOIN users u ON u.id = sl.user_id
         ORDER BY sl.created_at DESC
         LIMIT 50`
      ),
    ]);

    res.json({
      totalSpinsPlayed: Number(aggRows[0]?.totalSpins ?? 0),
      totalSpinPayout: Number(aggRows[0]?.totalPaid ?? 0),
      spinRewardAmount: Math.max(1, Math.round(Number(settingsRows[0]?.spin_reward_amount ?? 5))),
      recentSpins: recentRows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        userName: String(r.user_name || 'User'),
        userPhone: String(r.user_phone || ''),
        rewardAmount: Number(r.reward_amount),
        createdAt: toIsoString(r.created_at),
      })),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load spin summary.',
    });
  }
}

export async function restoreDoublePlanUsers(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    await ensureSchema();
    const result = await executeTargetUsersRebalance();

    res.json({
      ok: true,
      affectedCount: result.affectedCount,
      users: result.users,
      message: 'Specified 10 accounts rebalanced: duplicate profit removed, withdrawals accounted for, and each user set to 1 single plan profit.',
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to rebalance target accounts.',
    });
  }
}

