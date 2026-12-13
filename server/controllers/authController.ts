import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import type { Request, Response } from 'express';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import {
  ensureSchema,
  generateUuid,
  getDbPool,
  toMysqlDatetime,
  withTransaction,
} from '../config/db';
import {
  clearAuthCookie,
  setAuthCookie,
  signAuthToken,
  type AuthenticatedRequest,
} from '../middleware/auth';
import { mapUserRow } from '../models/malikaModel';

function normalizePhoneServer(phone: string): string {
  return phone.replace(/[\s\-()]/g, '').trim();
}

function generateReferralCodeServer(name: string): string {
  const base = name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4) || 'MLK';
  const rand = crypto.randomInt(1000, 9999);
  return `${base}${rand}`;
}

async function verifyPasswordWithLegacyUpgrade(
  plainPassword: string,
  storedHash: string,
  userId: string,
  conn?: PoolConnection
): Promise<boolean> {
  if (!storedHash || !plainPassword) return false;

  if (storedHash.startsWith('$2a$') || storedHash.startsWith('$2b$') || storedHash.startsWith('$2y$')) {
    return bcrypt.compare(plainPassword, storedHash);
  }

  // Legacy SHA-256 hex compatibility for accounts migrated from earlier database dumps
  if (/^[a-f0-9]{64}$/i.test(storedHash)) {
    const legacyHex = crypto
      .createHash('sha256')
      .update(`malika_salt::${plainPassword}`)
      .digest('hex');
    const a = Buffer.from(legacyHex.toLowerCase(), 'utf8');
    const b = Buffer.from(storedHash.toLowerCase(), 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      const upgradedHash = await bcrypt.hash(plainPassword, 10);
      const executor = conn ?? getDbPool();
      await executor.query('UPDATE users SET password_hash = ? WHERE id = ?', [upgradedHash, userId]);
      return true;
    }
  }

  return false;
}

export async function getAdminBootstrapStatus(_req: Request, res: Response): Promise<void> {
  try {
    await ensureSchema();
    const [rows] = await getDbPool().query<RowDataPacket[]>(
      "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'"
    );
    res.json({ hasAdmin: Number(rows[0]?.cnt ?? 0) > 0 });
  } catch (err) {
    res.status(503).json({
      error: err instanceof Error ? err.message : 'Database connection unavailable.',
    });
  }
}

export async function bootstrapAdmin(req: Request, res: Response): Promise<void> {
  const rawName = String(req.body?.name || '').trim();
  const cleanPhone = normalizePhoneServer(String(req.body?.phone || ''));
  const plainPassword = String(req.body?.password || '');

  if (rawName.length < 2 || rawName.length > 120) {
    res.status(400).json({ error: 'Please enter a valid admin name (2-120 characters).' });
    return;
  }
  if (cleanPhone.length < 8 || cleanPhone.length > 24) {
    res.status(400).json({ error: 'Please enter a valid mobile number.' });
    return;
  }
  if (plainPassword.length < 6 || plainPassword.length > 128) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  try {
    const adminUser = await withTransaction(async (conn) => {
      const [adminRows] = await conn.query<RowDataPacket[]>(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' FOR UPDATE"
      );
      if (Number(adminRows[0]?.cnt ?? 0) > 0) {
        const err = new Error('An admin account already exists. Please sign in.');
        (err as Error & { statusCode?: number }).statusCode = 409;
        throw err;
      }

      const [phoneRows] = await conn.query<RowDataPacket[]>(
        'SELECT id FROM users WHERE phone = ? LIMIT 1',
        [cleanPhone]
      );
      if (phoneRows.length > 0) {
        const err = new Error('This mobile number is already registered.');
        (err as Error & { statusCode?: number }).statusCode = 409;
        throw err;
      }

      const id = generateUuid();
      const passwordHash = await bcrypt.hash(plainPassword, 10);
      const refCode = generateReferralCodeServer(rawName);
      const nowSql = toMysqlDatetime(new Date());

      await conn.query(
        `INSERT INTO users (
          id, name, phone, password_hash, role, is_team_leader, referral_code, referred_by_code,
          joined_via_link, balance, total_invested, total_earned, total_withdrawn,
          referral_commission_earned, task_reward_earned, created_at
        ) VALUES (?, ?, ?, ?, 'admin', 1, ?, NULL, 0, 0, 0, 0, 0, 0, 0, ?)`,
        [id, rawName, cleanPhone, passwordHash, refCode, nowSql]
      );

      await conn.query(
        `INSERT INTO profiles (user_id, whatsapp_reward_status) VALUES (?, 'none')`,
        [id]
      );

      const [createdRows] = await conn.query<RowDataPacket[]>(
        `SELECT u.*, p.whatsapp_reward_status, p.whatsapp_screenshot_url,
                p.bound_method_name, p.bound_account_number, p.bound_holder_name
         FROM users u
         LEFT JOIN profiles p ON p.user_id = u.id
         WHERE u.id = ?
         LIMIT 1`,
        [id]
      );
      return mapUserRow(createdRows[0]);
    });

    const token = signAuthToken(adminUser);
    setAuthCookie(req, res, token);
    res.status(201).json({ token, user: adminUser });
  } catch (err) {
    const statusCode = (err as Error & { statusCode?: number }).statusCode || 500;
    res.status(statusCode).json({
      error: err instanceof Error ? err.message : 'Failed to initialize admin account.',
    });
  }
}

export async function resolveReferral(req: Request, res: Response): Promise<void> {
  const cleanCode = String(req.body?.code || '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();

  if (!cleanCode) {
    res.json({ referralCode: null });
    return;
  }

  try {
    await ensureSchema();
    const [rows] = await getDbPool().query<RowDataPacket[]>(
      'SELECT referral_code, name FROM users WHERE UPPER(referral_code) = ? LIMIT 1',
      [cleanCode]
    );

    if (!rows.length) {
      res.status(404).json({
        error: 'Referral code not found. Leave it blank if you do not have one.',
      });
      return;
    }

    res.json({
      referralCode: String(rows[0].referral_code),
      sponsorName: String(rows[0].name || ''),
    });
  } catch (err) {
    res.status(503).json({
      error: err instanceof Error ? err.message : 'Referral lookup failed.',
    });
  }
}

export async function registerUser(req: Request, res: Response): Promise<void> {
  const cleanName = String(req.body?.name || '').trim();
  const cleanPhone = normalizePhoneServer(String(req.body?.phone || ''));
  const plainPassword = String(req.body?.password || '');
  const rawReferral = String(req.body?.referralCode || req.body?.enteredReferralCode || '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();
  const urlHasRef = Boolean(req.body?.urlHasRef);

  if (cleanName.length < 2 || cleanName.length > 120) {
    res.status(400).json({ error: 'Please enter your name (2-120 characters).' });
    return;
  }
  if (cleanPhone.length < 8 || cleanPhone.length > 24) {
    res.status(400).json({ error: 'Please enter a valid Pakistani mobile number.' });
    return;
  }
  if (plainPassword.length < 6 || plainPassword.length > 128) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  try {
    const newUser = await withTransaction(async (conn) => {
      const [existing] = await conn.query<RowDataPacket[]>(
        'SELECT id FROM users WHERE phone = ? LIMIT 1',
        [cleanPhone]
      );
      if (existing.length > 0) {
        const err = new Error('This mobile number is already registered. Please sign in.');
        (err as Error & { statusCode?: number }).statusCode = 409;
        throw err;
      }

      let validRefCode: string | null = null;
      if (rawReferral) {
        const [uplineRows] = await conn.query<RowDataPacket[]>(
          'SELECT referral_code FROM users WHERE UPPER(referral_code) = ? LIMIT 1',
          [rawReferral]
        );
        if (!uplineRows.length) {
          const err = new Error('Referral code not found. Leave it blank if you do not have one.');
          (err as Error & { statusCode?: number }).statusCode = 404;
          throw err;
        }
        validRefCode = String(uplineRows[0].referral_code);
      }

      const [settingsRows] = await conn.query<RowDataPacket[]>(
        'SELECT registration_bonus FROM platform_settings WHERE id = 1 LIMIT 1'
      );
      const bonus = Math.max(0, Number(settingsRows[0]?.registration_bonus ?? 0));

      const userId = generateUuid();
      const passwordHash = await bcrypt.hash(plainPassword, 10);
      let myReferralCode = generateReferralCodeServer(cleanName);
      for (let i = 0; i < 4; i += 1) {
        const [dupRef] = await conn.query<RowDataPacket[]>(
          'SELECT id FROM users WHERE referral_code = ? LIMIT 1',
          [myReferralCode]
        );
        if (!dupRef.length) break;
        myReferralCode = generateReferralCodeServer(cleanName);
      }

      const nowSql = toMysqlDatetime(new Date());

      await conn.query(
        `INSERT INTO users (
          id, name, phone, password_hash, role, is_team_leader, referral_code, referred_by_code,
          joined_via_link, balance, total_invested, total_earned, total_withdrawn,
          referral_commission_earned, task_reward_earned, created_at
        ) VALUES (?, ?, ?, ?, 'user', 0, ?, ?, ?, ?, 0, ?, 0, 0, 0, ?)`,
        [
          userId,
          cleanName,
          cleanPhone,
          passwordHash,
          myReferralCode,
          validRefCode,
          validRefCode && urlHasRef ? 1 : 0,
          bonus,
          bonus,
          nowSql,
        ]
      );

      await conn.query(
        `INSERT INTO profiles (user_id, whatsapp_reward_status) VALUES (?, 'none')`,
        [userId]
      );

      if (bonus > 0) {
        await conn.query(
          `INSERT INTO transactions (id, user_id, type, title, amount, meta, created_at)
           VALUES (?, ?, 'signup_bonus', 'Welcome Registration Bonus', ?, 'Credited on account registration', ?)`,
          [generateUuid(), userId, bonus, nowSql]
        );
      }

      const [createdRows] = await conn.query<RowDataPacket[]>(
        `SELECT u.*, p.whatsapp_reward_status, p.whatsapp_screenshot_url,
                p.bound_method_name, p.bound_account_number, p.bound_holder_name
         FROM users u
         LEFT JOIN profiles p ON p.user_id = u.id
         WHERE u.id = ?
         LIMIT 1`,
        [userId]
      );
      return mapUserRow(createdRows[0]);
    });

    const token = signAuthToken(newUser);
    setAuthCookie(req, res, token);
    res.status(201).json({ token, user: newUser });
  } catch (err) {
    const statusCode = (err as Error & { statusCode?: number }).statusCode || 500;
    res.status(statusCode).json({
      error: err instanceof Error ? err.message : 'Registration failed.',
    });
  }
}

export async function loginUser(req: Request, res: Response): Promise<void> {
  const cleanPhone = normalizePhoneServer(String(req.body?.phone || ''));
  const plainPassword = String(req.body?.password || '');

  if (!cleanPhone || !plainPassword) {
    res.status(400).json({ error: 'Phone number and password are required.' });
    return;
  }

  try {
    await ensureSchema();
    const [rows] = await getDbPool().query<RowDataPacket[]>(
      `SELECT u.*, p.whatsapp_reward_status, p.whatsapp_screenshot_url,
              p.bound_method_name, p.bound_account_number, p.bound_holder_name
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.phone = ?
       LIMIT 1`,
      [cleanPhone]
    );

    if (!rows.length) {
      res.status(401).json({ error: 'Invalid phone number or password.' });
      return;
    }

    const row = rows[0];
    const valid = await verifyPasswordWithLegacyUpgrade(
      plainPassword,
      String(row.password_hash || ''),
      String(row.id)
    );

    if (!valid) {
      res.status(401).json({ error: 'Invalid phone number or password.' });
      return;
    }

    const user = mapUserRow(row);
    if (user.isAccountBlocked && user.role !== 'admin') {
      clearAuthCookie(req, res);
      res.status(403).json({
        error: 'Your account has been blocked by Admin. Please contact support.',
        code: 'ACCOUNT_BLOCKED',
      });
      return;
    }

    const token = signAuthToken(user);
    setAuthCookie(req, res, token);
    res.json({ token, user });
  } catch (err) {
    res.status(503).json({
      error: err instanceof Error ? err.message : 'Unable to connect to MySQL authentication.',
    });
  }
}

export async function getCurrentUser(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const token = req.authToken || signAuthToken(req.authUser);
  res.json({ token, user: req.authUser });
}

export async function logoutUser(req: Request, res: Response): Promise<void> {
  clearAuthCookie(req, res);
  res.json({ ok: true });
}

export async function changePassword(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');

  if (!currentPassword || !newPassword) {
    res.status(400).json({ error: 'Current password and new password are required.' });
    return;
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    res.status(400).json({ error: 'New password must be at least 6 characters.' });
    return;
  }

  try {
    await ensureSchema();
    const [rows] = await getDbPool().query<RowDataPacket[]>(
      'SELECT password_hash FROM users WHERE id = ? LIMIT 1',
      [req.authUser.id]
    );
    if (!rows.length) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    const valid = await verifyPasswordWithLegacyUpgrade(
      currentPassword,
      String(rows[0].password_hash || ''),
      req.authUser.id
    );
    if (!valid) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await getDbPool().query('UPDATE users SET password_hash = ? WHERE id = ?', [
      newHash,
      req.authUser.id,
    ]);

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to change password.',
    });
  }
}

export async function changeUserRole(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.authUser || req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Admin access required.' });
    return;
  }
  const userId = String(req.params.id || '').trim();
  const role = String(req.body?.role || '').trim() === 'admin' ? 'admin' : 'user';

  if (!userId) {
    res.status(400).json({ error: 'User ID is required.' });
    return;
  }
  if (userId === req.authUser.id && role !== 'admin') {
    res.status(400).json({ error: 'You cannot remove your own admin role.' });
    return;
  }

  try {
    await ensureSchema();
    await getDbPool().query('UPDATE users SET role = ? WHERE id = ?', [role, userId]);
    const [updatedRows] = await getDbPool().query<RowDataPacket[]>(
      `SELECT u.*, p.whatsapp_reward_status, p.whatsapp_screenshot_url,
              p.bound_method_name, p.bound_account_number, p.bound_holder_name
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.id = ?
       LIMIT 1`,
      [userId]
    );
    res.json({ ok: true, user: mapUserRow(updatedRows[0]) });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to update user role.',
    });
  }
}


