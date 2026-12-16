import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { RowDataPacket } from 'mysql2/promise';
import { ensureSchema, getDbPool } from '../config/db';
import { mapUserRow, type AppUserDto } from '../models/malikaModel';

export const AUTH_COOKIE_NAME = 'malika_token';

function resolveFallbackJwtSecret(): string {
  const secretPath = path.resolve(process.cwd(), '.malika_jwt_secret');
  try {
    if (fs.existsSync(secretPath)) {
      const stored = fs.readFileSync(secretPath, 'utf8').trim();
      if (stored.length >= 32) return stored;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretPath, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto
      .createHmac('sha256', 'malika-project-local-fallback')
      .update(`${process.env.DB_HOST || 'localhost'}:${process.env.DB_NAME || 'malika'}:${process.env.DB_USER || 'root'}`)
      .digest('hex');
  }
}

const LOCAL_JWT_FALLBACK = resolveFallbackJwtSecret();

function getJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  return configured && configured.length >= 8 ? configured : LOCAL_JWT_FALLBACK;
}

export interface JwtPayload {
  sub: string;
  role: 'user' | 'admin';
  phone: string;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AppUserDto;
  authToken?: string;
}

export function signAuthToken(user: { id: string; role: 'user' | 'admin'; phone: string }): string {
  const payload: JwtPayload = {
    sub: user.id,
    role: user.role,
    phone: user.phone,
  };
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '7d' });
}

export function verifyAuthToken(token: string): JwtPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as JwtPayload;
    if (!decoded || !decoded.sub) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header) return out;
  const parts = header.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return req.secure || proto === 'https';
}

export function setAuthCookie(req: Request, res: Response, token: string): void {
  const maxAgeSec = 7 * 24 * 60 * 60;
  const encoded = encodeURIComponent(token);
  if (isHttpsRequest(req)) {
    res.setHeader(
      'Set-Cookie',
      `${AUTH_COOKIE_NAME}=${encoded}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${AUTH_COOKIE_NAME}=${encoded}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; SameSite=Lax`
    );
  }
}

export function clearAuthCookie(req: Request, res: Response): void {
  if (isHttpsRequest(req)) {
    res.setHeader(
      'Set-Cookie',
      `${AUTH_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${AUTH_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`
    );
  }
}

function extractToken(req: Request): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return { token: bearer, viaCookie: false };
  }
  const cookies = parseCookies(req);
  if (cookies[AUTH_COOKIE_NAME]) {
    return { token: cookies[AUTH_COOKIE_NAME], viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

function hasValidSameOriginOrCustomHeader(req: Request): boolean {
  if (req.headers['x-requested-with']) return true;
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').trim();
  if (!origin || !host) return false;
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host === host;
  } catch {
    return false;
  }
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const { token, viaCookie } = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const isMutating = !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase());
  if (viaCookie && isMutating && !hasValidSameOriginOrCustomHeader(req)) {
    res.status(403).json({ error: 'Cross-site request blocked.' });
    return;
  }

  const decoded = verifyAuthToken(token);
  if (!decoded) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  try {
    await ensureSchema();
    const [rows] = await getDbPool().query<RowDataPacket[]>(
      `SELECT u.*, p.whatsapp_reward_status, p.whatsapp_screenshot_url,
              p.bound_method_name, p.bound_account_number, p.bound_holder_name
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.id = ?
       LIMIT 1`,
      [decoded.sub]
    );

    if (!rows.length) {
      res.status(401).json({ error: 'Account no longer exists. Please sign in again.' });
      return;
    }

    const mapped = mapUserRow(rows[0]);
    if (mapped.isAccountBlocked && mapped.role !== 'admin') {
      clearAuthCookie(req, res);
      res.status(403).json({
        error: 'Your account has been blocked by Admin.',
        code: 'ACCOUNT_BLOCKED',
      });
      return;
    }

    req.authUser = mapped;
    req.authToken = token;
    next();
  } catch (err) {
    res.status(503).json({
      error: err instanceof Error ? err.message : 'Database connection unavailable.',
    });
  }
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Admin access required.' });
    return;
  }
  next();
}
