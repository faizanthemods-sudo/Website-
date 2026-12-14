import type { Request, Response } from 'express';
import type { RowDataPacket } from 'mysql2/promise';
import {
  checkDatabaseConnection,
  ensureSchema,
  generateUuid,
  getDbPool,
  parseJsonField,
  toIsoString,
  toMysqlDatetime,
  withTransaction,
} from '../config/db';
import type { AuthenticatedRequest } from '../middleware/auth';
import {
  getPublicBootstrapData,
  getScopedStateForUser,
  mapChatRow,
  mapSettingsRow,
  mapUserRow,
  persistStateMutation,
} from '../models/malikaModel';
import { generateMalikaAiReply, type AiChatHistoryItem } from '../services/aiChatService';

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
  const { db, prevDb } = req.body || {};
  if (!db || typeof db !== 'object') {
    res.status(400).json({ error: 'Invalid database payload.' });
    return;
  }
  try {
    await persistStateMutation(
      req.authUser,
      db as Record<string, unknown>,
      prevDb && typeof prevDb === 'object' ? (prevDb as Record<string, unknown>) : null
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
      'SELECT id, name, is_ai_chat_active FROM users WHERE id = ? LIMIT 1',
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

    const isAiActive =
      ownerRows[0].is_ai_chat_active === undefined || ownerRows[0].is_ai_chat_active === null
        ? true
        : Boolean(ownerRows[0].is_ai_chat_active);

    if (senderRole === 'user' && isAiActive) {
      const [histRows] = await getDbPool().query<RowDataPacket[]>(
        `SELECT sender_role, sender_name, text, created_at
         FROM chat_messages
         WHERE thread_user_id = ? AND id != ?
         ORDER BY created_at DESC
         LIMIT 16`,
        [threadUserId, msgId]
      );

      const history: AiChatHistoryItem[] = [...histRows].reverse().map((r) => ({
        senderRole:
          r.sender_role === 'admin' ? 'admin' : r.sender_role === 'ai' ? 'ai' : 'user',
        senderName: String(r.sender_name || 'User'),
        text: String(r.text || ''),
        createdAt: toIsoString(r.created_at),
      }));

      const promptInput =
        userMsgText.trim() ||
        (message.imageUrl ? 'User uploaded a screenshot image in chat.' : 'Hello');

      const aiResult = await generateMalikaAiReply({
        userId: threadUserId,
        userName: String(ownerRows[0].name || 'User'),
        userMessage: promptInput,
        history,
      });

      if (aiResult.transferToHuman) {
        await getDbPool().query('UPDATE users SET is_ai_chat_active = 0 WHERE id = ?', [
          threadUserId,
        ]);
      }

      const aiMsgId = generateUuid();
      const aiTime = new Date(Math.max(Date.now(), userMsgTime.getTime() + 60));
      await getDbPool().query(
        `INSERT INTO chat_messages (
          id, thread_user_id, thread_user_name, sender_role, sender_name, text, image_url, seen_by_recipient, created_at
        ) VALUES (?, ?, ?, 'ai', 'Malika AI', ?, NULL, 0, ?)`,
        [
          aiMsgId,
          threadUserId,
          String(ownerRows[0].name || 'User'),
          aiResult.replyText,
          toMysqlDatetime(aiTime),
        ]
      );

      res.json({
        ok: true,
        id: msgId,
        isAiChatActive: !aiResult.transferToHuman,
        handoffOffer: aiResult.handoffOffer,
        transferredToHuman: aiResult.transferToHuman,
        aiReplyMessage: {
          id: aiMsgId,
          threadUserId,
          threadUserName: String(ownerRows[0].name || 'User'),
          senderRole: 'ai' as const,
          senderName: 'Malika AI',
          text: aiResult.replyText,
          seenByRecipient: false,
          createdAt: aiTime.toISOString(),
        },
      });
      return;
    }

    res.json({ ok: true, id: msgId, isAiChatActive: isAiActive });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to save chat message.',
    });
  }
}

export async function confirmHumanChat(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const userId = req.authUser.id;
  try {
    await ensureSchema();
    await getDbPool().query('UPDATE users SET is_ai_chat_active = 0 WHERE id = ?', [userId]);

    const msgId = generateUuid();
    const now = new Date();
    const confirmText =
      'Confirmed! Aapki chat ab hamari real Malika Team (Admin Support) ko transfer kar di gayi hai. Hamari team jald hi aap se yahan baat karegi!';

    await getDbPool().query(
      `INSERT INTO chat_messages (
        id, thread_user_id, thread_user_name, sender_role, sender_name, text, image_url, seen_by_recipient, created_at
      ) VALUES (?, ?, ?, 'ai', 'Malika AI', ?, NULL, 0, ?)`,
      [msgId, userId, req.authUser.name, confirmText, toMysqlDatetime(now)]
    );

    res.json({
      ok: true,
      isAiChatActive: false,
      message: {
        id: msgId,
        threadUserId: userId,
        threadUserName: req.authUser.name,
        senderRole: 'ai' as const,
        senderName: 'Malika AI',
        text: confirmText,
        seenByRecipient: false,
        createdAt: now.toISOString(),
      },
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to connect to Malika Team.',
    });
  }
}

export async function toggleThreadAi(req: AuthenticatedRequest, res: Response): Promise<void> {
  const threadUserId = String(req.params.threadUserId || '').trim();
  const isAiChatActive = Boolean(req.body?.isAiChatActive);
  if (!threadUserId) {
    res.status(400).json({ error: 'threadUserId is required.' });
    return;
  }
  try {
    await ensureSchema();
    const [ownerRows] = await getDbPool().query<RowDataPacket[]>(
      'SELECT id, name FROM users WHERE id = ? LIMIT 1',
      [threadUserId]
    );
    if (!ownerRows.length) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    await getDbPool().query('UPDATE users SET is_ai_chat_active = ? WHERE id = ?', [
      isAiChatActive ? 1 : 0,
      threadUserId,
    ]);

    let systemMessage: Record<string, unknown> | undefined;
    if (isAiChatActive) {
      const msgId = generateUuid();
      const now = new Date();
      const resolvedText =
        'Your support query has been marked resolved by Malika Team! Malika AI is back active to help you anytime.';
      await getDbPool().query(
        `INSERT INTO chat_messages (
          id, thread_user_id, thread_user_name, sender_role, sender_name, text, image_url, seen_by_recipient, created_at
        ) VALUES (?, ?, ?, 'ai', 'Malika AI', ?, NULL, 0, ?)`,
        [msgId, threadUserId, String(ownerRows[0].name || 'User'), resolvedText, toMysqlDatetime(now)]
      );
      systemMessage = {
        id: msgId,
        threadUserId,
        threadUserName: String(ownerRows[0].name || 'User'),
        senderRole: 'ai',
        senderName: 'Malika AI',
        text: resolvedText,
        seenByRecipient: false,
        createdAt: now.toISOString(),
      };
    }

    res.json({ ok: true, isAiChatActive, message: systemMessage });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to update AI chat state.',
    });
  }
}

export async function getChatMessages(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const requestedThreadId = String(req.query.threadUserId || req.authUser.id).trim();
  if (req.authUser.role !== 'admin' && requestedThreadId !== req.authUser.id) {
    res.status(403).json({ error: 'Forbidden.' });
    return;
  }

  try {
    await ensureSchema();
    const [rows] = await getDbPool().query<RowDataPacket[]>(
      'SELECT * FROM chat_messages WHERE thread_user_id = ? ORDER BY created_at ASC',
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
         WHERE thread_user_id = ? AND sender_role IN ('admin', 'ai') AND seen_by_recipient = 0`,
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
  const amount = Number(b.amount);
  if (!planId || !methodId || !screenshotUrl || !Number.isFinite(amount) || amount <= 0) {
    res.status(400).json({ error: 'planId, methodId, amount, and screenshotUrl are required.' });
    return;
  }

  try {
    await ensureSchema();
    const id = generateUuid();
    await getDbPool().query(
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
        String(b.planName || 'Investment Plan'),
        amount,
        methodId,
        String(b.methodName || 'PKR Wallet'),
        screenshotUrl,
        String(b.transactionNote || ''),
        toMysqlDatetime(new Date()),
      ]
    );
    res.status(201).json({ ok: true, id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to submit deposit.' });
  }
}

export async function reviewDeposit(req: AuthenticatedRequest, res: Response): Promise<void> {
  const depositId = String(req.params.id || '').trim();
  const decision = req.body?.status === 'approved' ? 'approved' : req.body?.status === 'rejected' ? 'rejected' : null;
  if (!decision) {
    res.status(400).json({ error: 'status must be approved or rejected.' });
    return;
  }

  try {
    await ensureSchema();
    await getDbPool().query(
      'UPDATE deposits SET status = ?, reviewed_at = ? WHERE id = ?',
      [decision, toMysqlDatetime(new Date()), depositId]
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update deposit.' });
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

export async function reviewWithdrawal(req: AuthenticatedRequest, res: Response): Promise<void> {
  const id = String(req.params.id || '').trim();
  const decision = req.body?.status === 'approved' ? 'approved' : req.body?.status === 'rejected' ? 'rejected' : null;
  if (!decision) {
    res.status(400).json({ error: 'status must be approved or rejected.' });
    return;
  }
  try {
    await withTransaction(async (conn) => {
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
        return;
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
    });
    res.json({ ok: true });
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
      const rewardAmount = Number(task.reward_amount ?? 0);
      const nowDt = toMysqlDatetime(new Date());

      await conn.query(
        'UPDATE whatsapp_tasks SET status = ?, reviewed_at = ? WHERE id = ?',
        [decision, nowDt, taskId]
      );

      await conn.query(
        `INSERT INTO profiles (user_id, whatsapp_reward_status, whatsapp_screenshot_url)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE whatsapp_reward_status = VALUES(whatsapp_reward_status)`,
        [String(task.user_id), decision, String(task.screenshot_url || '')]
      );

      if (approve && rewardAmount > 0) {
        await conn.query(
          'UPDATE users SET balance = balance + ?, total_earned = total_earned + ?, task_reward_earned = task_reward_earned + ? WHERE id = ?',
          [rewardAmount, rewardAmount, rewardAmount, String(task.user_id)]
        );
        await conn.query(
          `INSERT INTO transactions (id, user_id, type, title, amount, meta, created_at)
           VALUES (?, ?, 'whatsapp_reward', 'WhatsApp Channel Follow Reward', ?, 'One-time verified task bonus', ?)`,
          [generateUuid(), String(task.user_id), rewardAmount, nowDt]
        );
      }

      return { status: decision, rewardAmount, alreadyReviewed: false };
    });

    res.json({ ok: true, ...result });
  } catch (err) {
    const code = (err as Error & { statusCode?: number }).statusCode || 500;
    res.status(code).json({
      error: err instanceof Error ? err.message : 'Failed to review WhatsApp task.',
    });
  }
}

export async function redeemPromoCode(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const code = String(req.body?.code || '').trim().toUpperCase();
  if (!code) {
    res.status(400).json({ error: 'Please enter a promo code.' });
    return;
  }

  try {
    const rewardAmount = await withTransaction(async (conn) => {
      const [promoRows] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM promo_codes WHERE UPPER(code) = ? LIMIT 1 FOR UPDATE',
        [code]
      );
      if (!promoRows.length || !promoRows[0].is_active) {
        const err = new Error('Promo code not found or paused.');
        (err as Error & { statusCode?: number }).statusCode = 404;
        throw err;
      }
      const p = promoRows[0];
      const used = parseJsonField<string[]>(p.used_by_user_ids, []);
      if (used.includes(req.authUser!.id)) {
        const err = new Error('You have already redeemed this promo code.');
        (err as Error & { statusCode?: number }).statusCode = 409;
        throw err;
      }
      if (used.length >= Number(p.max_uses)) {
        const err = new Error('This promo code has reached its usage limit.');
        (err as Error & { statusCode?: number }).statusCode = 409;
        throw err;
      }

      const reward = Math.max(0, Number(p.reward_amount));
      const nextUsed = [...used, req.authUser!.id];
      await conn.query('UPDATE promo_codes SET used_by_user_ids = ? WHERE id = ?', [
        JSON.stringify(nextUsed),
        String(p.id),
      ]);
      await conn.query(
        'UPDATE users SET balance = balance + ?, total_earned = total_earned + ?, task_reward_earned = task_reward_earned + ? WHERE id = ?',
        [reward, reward, reward, req.authUser!.id]
      );
      await conn.query(
        `INSERT INTO transactions (id, user_id, type, title, amount, meta, created_at)
         VALUES (?, ?, 'promo_reward', ?, ?, 'Instant Bonus Credit', ?)`,
        [generateUuid(), req.authUser!.id, `Promo Code Redeemed (${String(p.code)})`, reward, toMysqlDatetime(new Date())]
      );
      return reward;
    });

    res.json({ ok: true, rewardAmount });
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
  const code = String(b.code || '').trim().toUpperCase();
  const rewardAmount = Number(b.rewardAmount);
  const maxUses = Math.max(1, Number(b.maxUses || 100));
  if (!code || !Number.isFinite(rewardAmount) || rewardAmount <= 0) {
    res.status(400).json({ error: 'Promo code and positive rewardAmount required.' });
    return;
  }
  const id = generateUuid();
  try {
    await ensureSchema();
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
    await getDbPool().query(
      `UPDATE users SET
        name = COALESCE(?, name),
        phone = COALESCE(?, phone),
        role = COALESCE(?, role),
        is_team_leader = COALESCE(?, is_team_leader),
        balance = COALESCE(?, balance)
       WHERE id = ?`,
      [
        b.name !== undefined ? String(b.name) : null,
        b.phone !== undefined ? String(b.phone) : null,
        b.role !== undefined ? (b.role === 'admin' ? 'admin' : 'user') : null,
        b.isTeamLeader !== undefined ? (b.isTeamLeader ? 1 : 0) : null,
        b.balance !== undefined ? Number(b.balance) : null,
        id,
      ]
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update user.' });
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
    res.json({ settings: mapSettingsRow(rows[0]) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load settings.' });
  }
}

export async function updateAdminSettings(req: AuthenticatedRequest, res: Response): Promise<void> {
  const s = req.body || {};
  try {
    await ensureSchema();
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
        s.planListPosterUrl !== undefined ? String(s.planListPosterUrl) : null,
        Array.isArray(s.withdrawalRules) ? JSON.stringify(s.withdrawalRules) : null,
      ]
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update settings.' });
  }
}
