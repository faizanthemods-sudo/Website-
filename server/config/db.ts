import crypto from 'crypto';
import mysql, { type Pool, type PoolConnection, type RowDataPacket } from 'mysql2/promise';

let pool: Pool | null = null;
let schemaInitialized = false;

export function isMysqlConfigured(): boolean {
  return Boolean(
    process.env.DB_HOST?.trim() &&
      process.env.DB_USER?.trim() &&
      process.env.DB_NAME?.trim()
  );
}

export function getDbPool(): Pool {
  if (!pool) {
    const host = process.env.DB_HOST?.trim() || '127.0.0.1';
    const port = Number(process.env.DB_PORT) || 3306;
    const user = process.env.DB_USER?.trim() || 'root';
    const password = process.env.DB_PASSWORD ?? '';
    const database = process.env.DB_NAME?.trim() || 'malika_project';

    pool = mysql.createPool({
      host,
      port,
      user,
      password,
      database,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      charset: 'utf8mb4',
      timezone: 'Z',
    });
  }
  return pool;
}

export function generateUuid(): string {
  return crypto.randomUUID();
}

export function toMysqlDatetime(input?: string | Date | null): string | null {
  if (!input) return null;
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 23).replace('T', ' ');
}

export function toIsoString(input: unknown): string {
  if (!input) return new Date().toISOString();
  if (input instanceof Date) return input.toISOString();
  const str = String(input).trim();
  if (!str) return new Date().toISOString();
  if (str.includes('T') && (str.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(str))) {
    const d = new Date(str);
    return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }
  const normalized = str.replace(' ', 'T') + (str.endsWith('Z') ? '' : 'Z');
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

export function parseJsonField<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'object') return value as T;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export async function withTransaction<T>(
  fn: (conn: PoolConnection) => Promise<T>
): Promise<T> {
  await ensureSchema();
  const conn = await getDbPool().getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

export async function checkDatabaseConnection(): Promise<{
  ok: boolean;
  error: string | null;
}> {
  try {
    await ensureSchema();
    await getDbPool().query('SELECT 1');
    return { ok: true, error: null };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'MySQL connection failed',
    };
  }
}

export async function ensureSchema(): Promise<void> {
  if (schemaInitialized) return;
  const db = getDbPool();

  const statements = [
    `CREATE TABLE IF NOT EXISTS users (
      id VARCHAR(64) NOT NULL,
      name VARCHAR(191) NOT NULL,
      phone VARCHAR(32) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
      is_team_leader TINYINT(1) NOT NULL DEFAULT 0,
      is_account_blocked TINYINT(1) NOT NULL DEFAULT 0,
      is_chat_blocked TINYINT(1) NOT NULL DEFAULT 0,
      is_ai_chat_active TINYINT(1) NOT NULL DEFAULT 1,
      referral_code VARCHAR(32) NOT NULL,
      referred_by_code VARCHAR(32) NULL,
      joined_via_link TINYINT(1) NOT NULL DEFAULT 0,
      balance DECIMAL(14,2) NOT NULL DEFAULT 0.00,
      total_invested DECIMAL(14,2) NOT NULL DEFAULT 0.00,
      total_earned DECIMAL(14,2) NOT NULL DEFAULT 0.00,
      total_withdrawn DECIMAL(14,2) NOT NULL DEFAULT 0.00,
      referral_commission_earned DECIMAL(14,2) NOT NULL DEFAULT 0.00,
      task_reward_earned DECIMAL(14,2) NOT NULL DEFAULT 0.00,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      UNIQUE KEY uq_users_phone (phone),
      UNIQUE KEY uq_users_referral_code (referral_code),
      KEY idx_users_referred_by (referred_by_code),
      KEY idx_users_role_created (role, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS profiles (
      user_id VARCHAR(64) NOT NULL,
      whatsapp_reward_status ENUM('none', 'pending', 'approved', 'rejected') NOT NULL DEFAULT 'none',
      whatsapp_screenshot_url TEXT NULL,
      bound_method_name VARCHAR(100) NULL,
      bound_account_number VARCHAR(64) NULL,
      bound_holder_name VARCHAR(191) NULL,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (user_id),
      CONSTRAINT fk_profiles_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS platform_settings (
      id INT NOT NULL DEFAULT 1,
      platform_name VARCHAR(191) NOT NULL DEFAULT 'Malika Project',
      whatsapp_channel_url TEXT NOT NULL,
      whatsapp_reward_amount DECIMAL(12,2) NOT NULL DEFAULT 50.00,
      registration_bonus DECIMAL(12,2) NOT NULL DEFAULT 50.00,
      min_deposit DECIMAL(12,2) NOT NULL DEFAULT 700.00,
      min_withdrawal DECIMAL(12,2) NOT NULL DEFAULT 200.00,
      withdrawal_tax_percent DECIMAL(5,2) NOT NULL DEFAULT 10.00,
      withdrawal_tax_mode ENUM('deduct_from_amount', 'pay_first') NOT NULL DEFAULT 'deduct_from_amount',
      tax_payment_method_name VARCHAR(100) NOT NULL DEFAULT 'Easypaisa',
      tax_payment_account_number VARCHAR(64) NOT NULL DEFAULT '03451234567',
      tax_payment_holder_name VARCHAR(191) NOT NULL DEFAULT 'Malika Finance Desk',
      level1_percent DECIMAL(5,2) NOT NULL DEFAULT 10.00,
      level2_percent DECIMAL(5,2) NOT NULL DEFAULT 4.00,
      level3_percent DECIMAL(5,2) NOT NULL DEFAULT 2.00,
      team_leader_24h_target DECIMAL(14,2) NOT NULL DEFAULT 5000.00,
      discount_enabled TINYINT(1) NOT NULL DEFAULT 0,
      discount_percent DECIMAL(5,2) NOT NULL DEFAULT 10.00,
      spin_reward_amount DECIMAL(12,2) NOT NULL DEFAULT 5.00,
      plan_list_poster_url TEXT NULL,
      withdrawal_rules JSON NOT NULL,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS investment_plans (
      id VARCHAR(64) NOT NULL,
      name VARCHAR(191) NOT NULL,
      price DECIMAL(14,2) NOT NULL,
      daily_profit DECIMAL(14,2) NOT NULL,
      duration_days INT NOT NULL DEFAULT 50,
      never_expire TINYINT(1) NOT NULL DEFAULT 0,
      first_income_mode ENUM('instant', 'after_24h') NOT NULL DEFAULT 'instant',
      description TEXT NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_plans_active_price (is_active, price)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS payment_methods (
      id VARCHAR(64) NOT NULL,
      name VARCHAR(191) NOT NULL,
      logo_url TEXT NOT NULL,
      account_number VARCHAR(100) NOT NULL,
      holder_name VARCHAR(191) NOT NULL DEFAULT '',
      is_available TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_methods_available (is_available)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS user_plans (
      id VARCHAR(64) NOT NULL,
      user_id VARCHAR(64) NOT NULL,
      plan_id VARCHAR(64) NOT NULL,
      plan_name VARCHAR(191) NOT NULL,
      invested_amount DECIMAL(14,2) NOT NULL,
      daily_profit DECIMAL(14,2) NOT NULL,
      never_expire TINYINT(1) NOT NULL DEFAULT 0,
      first_income_mode ENUM('instant', 'after_24h') NOT NULL DEFAULT 'instant',
      activated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      next_payout_at DATETIME(3) NOT NULL,
      last_payout_at DATETIME(3) NULL,
      expires_at DATETIME(3) NULL,
      total_cycles_paid INT NOT NULL DEFAULT 0,
      status ENUM('active', 'completed', 'expired') NOT NULL DEFAULT 'active',
      activated_by_admin TINYINT(1) NOT NULL DEFAULT 0,
      is_leader_plan TINYINT(1) NOT NULL DEFAULT 0,
      team_leader_target DECIMAL(14,2) NULL,
      target_deadline DATETIME(3) NULL,
      target_achieved TINYINT(1) NOT NULL DEFAULT 0,
      PRIMARY KEY (id),
      KEY idx_user_plans_user_status (user_id, status),
      KEY idx_user_plans_activated (activated_at),
      CONSTRAINT fk_user_plans_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS deposits (
      id VARCHAR(64) NOT NULL,
      user_id VARCHAR(64) NOT NULL,
      user_name VARCHAR(191) NOT NULL,
      user_phone VARCHAR(32) NOT NULL,
      plan_id VARCHAR(64) NOT NULL,
      plan_name VARCHAR(191) NOT NULL,
      amount DECIMAL(14,2) NOT NULL,
      method_id VARCHAR(64) NOT NULL,
      method_name VARCHAR(191) NOT NULL,
      screenshot_url TEXT NOT NULL,
      transaction_note TEXT NOT NULL,
      status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      reviewed_at DATETIME(3) NULL,
      PRIMARY KEY (id),
      KEY idx_deposits_user_status (user_id, status),
      KEY idx_deposits_created (created_at),
      CONSTRAINT fk_deposits_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS withdrawals (
      id VARCHAR(64) NOT NULL,
      user_id VARCHAR(64) NOT NULL,
      user_name VARCHAR(191) NOT NULL,
      user_phone VARCHAR(32) NOT NULL,
      method_name VARCHAR(191) NOT NULL,
      account_number VARCHAR(100) NOT NULL,
      holder_name VARCHAR(191) NOT NULL,
      gross_amount DECIMAL(14,2) NOT NULL,
      tax_percent DECIMAL(5,2) NOT NULL,
      tax_amount DECIMAL(14,2) NOT NULL,
      net_amount DECIMAL(14,2) NOT NULL,
      tax_mode ENUM('deduct_from_amount', 'pay_first') NOT NULL DEFAULT 'deduct_from_amount',
      tax_payment_screenshot_url TEXT NULL,
      tax_transaction_note TEXT NULL,
      status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      reviewed_at DATETIME(3) NULL,
      PRIMARY KEY (id),
      KEY idx_withdrawals_user_status (user_id, status),
      KEY idx_withdrawals_created (created_at),
      CONSTRAINT fk_withdrawals_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS withdrawal_proofs (
      id VARCHAR(64) NOT NULL,
      user_id VARCHAR(64) NOT NULL,
      user_name VARCHAR(191) NOT NULL,
      screenshot_url TEXT NOT NULL,
      comment TEXT NOT NULL,
      reward_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      reviewed_at DATETIME(3) NULL,
      PRIMARY KEY (id),
      KEY idx_proofs_status_created (status, created_at),
      CONSTRAINT fk_proofs_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS whatsapp_tasks (
      id VARCHAR(64) NOT NULL,
      user_id VARCHAR(64) NOT NULL,
      user_name VARCHAR(191) NOT NULL,
      user_phone VARCHAR(32) NOT NULL,
      screenshot_url TEXT NOT NULL,
      reward_amount DECIMAL(12,2) NOT NULL,
      status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      reviewed_at DATETIME(3) NULL,
      PRIMARY KEY (id),
      KEY idx_whatsapp_user_status (user_id, status),
      CONSTRAINT fk_whatsapp_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS transactions (
      id VARCHAR(64) NOT NULL,
      user_id VARCHAR(64) NOT NULL,
      type VARCHAR(64) NOT NULL,
      title VARCHAR(255) NOT NULL,
      amount DECIMAL(14,2) NOT NULL,
      tax_amount DECIMAL(14,2) NULL,
      net_amount DECIMAL(14,2) NULL,
      meta TEXT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_transactions_user_created (user_id, created_at),
      CONSTRAINT fk_transactions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS promo_codes (
      id VARCHAR(64) NOT NULL,
      code VARCHAR(64) NOT NULL,
      reward_amount DECIMAL(12,2) NOT NULL,
      max_uses INT NOT NULL DEFAULT 100,
      used_by_user_ids JSON NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      UNIQUE KEY uq_promo_code (code)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS chat_messages (
      id VARCHAR(64) NOT NULL,
      thread_user_id VARCHAR(64) NOT NULL,
      thread_user_name VARCHAR(191) NOT NULL DEFAULT '',
      sender_role VARCHAR(32) NOT NULL DEFAULT 'user',
      sender_name VARCHAR(191) NOT NULL,
      text TEXT NOT NULL,
      image_url TEXT NULL,
      seen_by_recipient TINYINT(1) NOT NULL DEFAULT 0,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_chat_thread_created (thread_user_id, created_at),
      CONSTRAINT fk_chat_thread_user FOREIGN KEY (thread_user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS uploaded_images (
      id VARCHAR(64) NOT NULL,
      user_id VARCHAR(64) NULL,
      category VARCHAR(64) NOT NULL DEFAULT 'general',
      image_url TEXT NOT NULL,
      delete_url TEXT NULL,
      file_name VARCHAR(255) NULL,
      mime_type VARCHAR(100) NULL,
      file_size INT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_uploads_user_created (user_id, created_at),
      CONSTRAINT fk_uploads_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS spin_logs (
      id VARCHAR(64) NOT NULL,
      user_id VARCHAR(64) NOT NULL,
      reward_amount DECIMAL(12,2) NOT NULL DEFAULT 5.00,
      landed_index INT NOT NULL DEFAULT 0,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_spin_logs_user_created (user_id, created_at),
      CONSTRAINT fk_spin_logs_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  ];

  for (const sql of statements) {
    await db.query(sql);
  }

  // Safely add moderation columns on existing Hostinger MySQL databases
  const ensureUserColumn = async (columnName: string, definitionSql: string) => {
    const [colRows] = await db.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS cnt
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = ?`,
      [columnName]
    );
    if (Number(colRows[0]?.cnt ?? 0) === 0) {
      await db.query(`ALTER TABLE users ADD COLUMN \`${columnName}\` ${definitionSql}`);
    }
  };
  await ensureUserColumn('is_account_blocked', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER is_team_leader');
  await ensureUserColumn('is_chat_blocked', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER is_account_blocked');
  await ensureUserColumn('is_ai_chat_active', 'TINYINT(1) NOT NULL DEFAULT 1 AFTER is_chat_blocked');

  const ensureSettingsColumn = async (columnName: string, definitionSql: string) => {
    const [colRows] = await db.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS cnt
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'platform_settings' AND COLUMN_NAME = ?`,
      [columnName]
    );
    if (Number(colRows[0]?.cnt ?? 0) === 0) {
      await db.query(`ALTER TABLE platform_settings ADD COLUMN \`${columnName}\` ${definitionSql}`);
    }
  };
  await ensureSettingsColumn('spin_reward_amount', 'DECIMAL(12,2) NOT NULL DEFAULT 5.00 AFTER discount_percent');

  // Ensure chat_messages.sender_role supports 'ai' alongside 'user' and 'admin'
  try {
    await db.query(
      "ALTER TABLE chat_messages MODIFY COLUMN `sender_role` VARCHAR(32) NOT NULL DEFAULT 'user'"
    );
  } catch {
    // Ignore if already compatible
  }

  // Ensure default platform settings row exists
  const defaultRules = JSON.stringify([
    'You must have at least one active investment plan before submitting a withdrawal.',
    'Bind your payout account accurately before placing a withdrawal request.',
    'Withdrawal requests are verified and processed daily by our finance desk.',
    'Upload your received payout screenshot in Proofs to earn an automatic Rs. 1–10 bonus.',
  ]);
  await db.query(
    `INSERT IGNORE INTO platform_settings (
      id, platform_name, whatsapp_channel_url, whatsapp_reward_amount, registration_bonus,
      min_deposit, min_withdrawal, withdrawal_tax_percent, withdrawal_tax_mode,
      tax_payment_method_name, tax_payment_account_number, tax_payment_holder_name,
      level1_percent, level2_percent, level3_percent, team_leader_24h_target,
      discount_enabled, discount_percent, plan_list_poster_url, withdrawal_rules
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      1,
      'Malika Project',
      'https://whatsapp.com/channel/',
      50,
      50,
      700,
      200,
      10,
      'deduct_from_amount',
      'Easypaisa',
      '03451234567',
      'Malika Finance Desk',
      10,
      4,
      2,
      5000,
      0,
      10,
      '/src/assets/images/malika_plan_list_poster_1797149000100.jpg',
      defaultRules,
    ]
  );

  // Ensure all 12 default investment plans exist
  const defaultPlans = [
    ['plan-01', 'Plan 1', 700.00, 140.00, 50, 0, 'instant', 'Starter VIP plan with instant first profit and automated 24h returns.', 1],
    ['plan-02', 'Plan 2', 1200.00, 240.00, 50, 0, 'instant', 'Balanced growth plan with instant first profit and 50-day returns.', 1],
    ['plan-03', 'Plan 3', 2400.00, 480.00, 50, 0, 'instant', 'Royal silver tier with daily automated payouts.', 1],
    ['plan-04', 'Plan 4', 4800.00, 960.00, 50, 0, 'instant', 'Royal gold tier with fast daily ROI.', 1],
    ['plan-05', 'Plan 5', 6000.00, 1200.00, 50, 0, 'instant', 'Executive tier with instant activation yield.', 1],
    ['plan-06', 'Plan 6', 15000.00, 3000.00, 50, 0, 'instant', 'Emerald crown portfolio with daily withdrawals.', 1],
    ['plan-07', 'Plan 7', 25000.00, 5000.00, 50, 0, 'instant', 'Ruby diamond tier with high daily returns.', 1],
    ['plan-08', 'Plan 8', 45000.00, 9000.00, 50, 0, 'instant', 'Sapphire elite tier with accelerated 24h yield.', 1],
    ['plan-09', 'Plan 9', 70000.00, 14000.00, 50, 0, 'instant', 'Platinum master tier for high volume investors.', 1],
    ['plan-10', 'Plan 10', 90000.00, 18000.00, 50, 0, 'instant', 'Titanium royal tier with premium daily earnings.', 1],
    ['plan-11', 'Plan 11', 100000.00, 20000.00, 50, 0, 'instant', 'Grand Sovereign tier with maximum daily ROI.', 1],
    ['plan-12', 'Plan 12', 200000.00, 40000.00, 50, 0, 'instant', 'Supreme Imperial tier with elite daily returns.', 1],
  ];
  for (const p of defaultPlans) {
    await db.query(
      `INSERT INTO investment_plans (id, name, price, daily_profit, duration_days, never_expire, first_income_mode, description, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name),
         price = VALUES(price),
         daily_profit = VALUES(daily_profit),
         duration_days = VALUES(duration_days),
         is_active = VALUES(is_active)`,
      p
    );
  }

  // Deduplicate active user plans (keep earliest activated active plan per user and plan)
  await db.query(`
    DELETE up1 FROM user_plans up1
    JOIN user_plans up2 ON up1.user_id = up2.user_id AND up1.plan_id = up2.plan_id AND up1.status = 'active' AND up2.status = 'active'
    WHERE up1.activated_at > up2.activated_at OR (up1.activated_at = up2.activated_at AND up1.id > up2.id)
  `);

  await executeTargetUsersRebalance(db);
  await cleanupDuplicateWhatsappRewards(db);
  await fixUncreditedApprovedWhatsappTasks(db);
  await reconcileMissingReferralCommissions(db);

  schemaInitialized = true;
}

export const TARGET_RESTORE_PHONES = [
  '03290196747',
  '03192214854',
  '03400537571',
  '03103002937',
  '03280021798',
  '03131767335',
  '03217147574',
  '03107259308',
  '03096273744',
  '03467300262',
] as const;

export async function executeTargetUsersRebalance(dbPool?: Pool): Promise<{
  affectedCount: number;
  users: Array<{
    phone: string;
    name: string;
    activePlanName: string;
    dailyProfit: number;
    totalWithdrawn: number;
    newBalance: number;
    newTotalEarned: number;
  }>;
}> {
  const pool = dbPool || getDbPool();
  const placeholders = TARGET_RESTORE_PHONES.map(() => '?').join(',');

  // 1. Unblock accounts
  await pool.query(
    `UPDATE users
     SET is_account_blocked = 0, is_chat_blocked = 0
     WHERE phone IN (${placeholders})
        OR REPLACE(REPLACE(REPLACE(phone, '+92', '0'), '-', ''), ' ', '') IN (${placeholders})`,
    [...TARGET_RESTORE_PHONES, ...TARGET_RESTORE_PHONES]
  );

  // 2. Remove any duplicate active plans so each target user has only ONE active plan
  await pool.query(
    `DELETE up1 FROM user_plans up1
     JOIN user_plans up2 ON up1.user_id = up2.user_id AND up1.status = 'active' AND up2.status = 'active'
     WHERE (up1.activated_at > up2.activated_at OR (up1.activated_at = up2.activated_at AND up1.id > up2.id))
       AND up1.user_id IN (
         SELECT id FROM (
           SELECT id FROM users
           WHERE phone IN (${placeholders})
              OR REPLACE(REPLACE(REPLACE(phone, '+92', '0'), '-', ''), ' ', '') IN (${placeholders})
         ) AS target_users
       )`,
    [...TARGET_RESTORE_PHONES, ...TARGET_RESTORE_PHONES]
  );

  // 3. System-wide deduplication: identical user and plan_id
  await pool.query(`
    DELETE up1 FROM user_plans up1
    JOIN user_plans up2 ON up1.user_id = up2.user_id AND up1.plan_id = up2.plan_id AND up1.status = 'active' AND up2.status = 'active'
    WHERE up1.activated_at > up2.activated_at OR (up1.activated_at = up2.activated_at AND up1.id > up2.id)
  `);

  // 4. Fetch target users
  const [targetUserRows] = await pool.query<RowDataPacket[]>(
    `SELECT u.id, u.name, u.phone, u.balance, u.total_invested, u.total_earned, u.total_withdrawn,
            u.referral_commission_earned, u.task_reward_earned
     FROM users u
     WHERE u.phone IN (${placeholders})
        OR REPLACE(REPLACE(REPLACE(u.phone, '+92', '0'), '-', ''), ' ', '') IN (${placeholders})`,
    [...TARGET_RESTORE_PHONES, ...TARGET_RESTORE_PHONES]
  );

  const [settingsRows] = await pool.query<RowDataPacket[]>(
    'SELECT registration_bonus FROM platform_settings WHERE id = 1 LIMIT 1'
  );
  const regBonus = Number(settingsRows[0]?.registration_bonus ?? 50);

  const results: Array<{
    phone: string;
    name: string;
    activePlanName: string;
    dailyProfit: number;
    totalWithdrawn: number;
    newBalance: number;
    newTotalEarned: number;
  }> = [];

  for (const u of targetUserRows) {
    const userId = String(u.id);

    // Get single active plan
    const [planRows] = await pool.query<RowDataPacket[]>(
      `SELECT * FROM user_plans
       WHERE user_id = ? AND status = 'active'
       ORDER BY activated_at ASC, id ASC
       LIMIT 1`,
      [userId]
    );

    const activePlan = planRows[0];
    const dailyProfit = activePlan ? Number(activePlan.daily_profit) : 0;
    const planName = activePlan ? String(activePlan.plan_name) : 'No Active Plan';
    const investedAmount = activePlan ? Number(activePlan.invested_amount) : 0;

    // Reset single active plan payout timer to 24h from now and total_cycles_paid to 1
    if (activePlan) {
      await pool.query(
        `UPDATE user_plans
         SET total_cycles_paid = 1,
             last_payout_at = NOW(),
             next_payout_at = DATE_ADD(NOW(), INTERVAL 24 HOUR)
         WHERE id = ?`,
        [String(activePlan.id)]
      );
    }

    // Pending withdrawals
    const [pendingWdRows] = await pool.query<RowDataPacket[]>(
      "SELECT COALESCE(SUM(gross_amount), 0) AS pendingSum FROM withdrawals WHERE user_id = ? AND status = 'pending'",
      [userId]
    );
    const pendingWd = Number(pendingWdRows[0]?.pendingSum ?? 0);
    const totalWithdrawn = Number(u.total_withdrawn ?? 0);
    const refEarned = Number(u.referral_commission_earned ?? 0);
    const taskEarned = Number(u.task_reward_earned ?? 0);

    // Strictly 1-time single plan profit + bonus + rewards:
    const legitimateTotalEarned = dailyProfit + regBonus + refEarned + taskEarned;

    // Correct remaining balance:
    // If user already withdrew (or has pending withdrawal), subtract from legitimate earnings.
    // If they withdrew their profit, the extra balance is set to 0.
    // If they haven't withdrawn, balance is strictly 1-plan profit (+ bonus).
    const newBalance = Math.max(0, legitimateTotalEarned - totalWithdrawn - pendingWd);

    await pool.query(
      `UPDATE users
       SET balance = ?,
           total_earned = ?,
           total_invested = ?
       WHERE id = ?`,
      [newBalance, legitimateTotalEarned, investedAmount, userId]
    );

    // Keep only 1 plan_income transaction for this user
    await pool.query(
      `DELETE tx1 FROM transactions tx1
       JOIN transactions tx2 ON tx1.user_id = tx2.user_id AND tx1.type = 'plan_income' AND tx2.type = 'plan_income'
       WHERE (tx1.created_at > tx2.created_at OR (tx1.created_at = tx2.created_at AND tx1.id > tx2.id))
         AND tx1.user_id = ?`,
      [userId]
    );

    results.push({
      phone: String(u.phone),
      name: String(u.name),
      activePlanName: planName,
      dailyProfit,
      totalWithdrawn,
      newBalance,
      newTotalEarned: legitimateTotalEarned,
    });
  }

  return { affectedCount: results.length, users: results };
}

export async function cleanupDuplicateWhatsappRewards(dbPool?: Pool): Promise<number> {
  const pool = dbPool || getDbPool();
  try {
    // 1. Find users who have more than 1 whatsapp_reward transaction
    const [dupRows] = await pool.query<RowDataPacket[]>(
      `SELECT user_id, COUNT(*) as cnt, SUM(amount) as total_amount
       FROM transactions
       WHERE type = 'whatsapp_reward'
       GROUP BY user_id
       HAVING cnt > 1`
    );

    let cleanedUsersCount = 0;

    for (const row of dupRows) {
      const uid = String(row.user_id);
      const [txRows] = await pool.query<RowDataPacket[]>(
        `SELECT id, amount, created_at
         FROM transactions
         WHERE user_id = ? AND type = 'whatsapp_reward'
         ORDER BY created_at ASC, id ASC`,
        [uid]
      );

      if (txRows.length > 1) {
        const extraTxs = txRows.slice(1);
        const excessAmount = extraTxs.reduce((sum, t) => sum + Number(t.amount || 0), 0);
        const extraIds = extraTxs.map((t) => t.id);

        if (extraIds.length > 0) {
          const placeholders = extraIds.map(() => '?').join(',');
          await pool.query(`DELETE FROM transactions WHERE id IN (${placeholders})`, extraIds);

          if (excessAmount > 0) {
            await pool.query(
              `UPDATE users
               SET balance = GREATEST(0, balance - ?),
                   total_earned = GREATEST(0, total_earned - ?),
                   task_reward_earned = GREATEST(0, task_reward_earned - ?)
               WHERE id = ?`,
              [excessAmount, excessAmount, excessAmount, uid]
            );
          }
          cleanedUsersCount++;
        }
      }
    }

    // 2. Deduplicate whatsapp_tasks: if user has an approved task, keep only the earliest approved task and delete others
    await pool.query(`
      DELETE t1 FROM whatsapp_tasks t1
      JOIN whatsapp_tasks t2 ON t1.user_id = t2.user_id AND t1.id != t2.id
      WHERE (t2.status = 'approved' AND t1.status != 'approved')
         OR (t1.status = 'approved' AND t2.status = 'approved' AND (t1.created_at > t2.created_at OR (t1.created_at = t2.created_at AND t1.id > t2.id)))
    `);

    // 3. Remove duplicate pending whatsapp_tasks (keep only 1 pending task per user)
    await pool.query(`
      DELETE t1 FROM whatsapp_tasks t1
      JOIN whatsapp_tasks t2 ON t1.user_id = t2.user_id AND t1.id != t2.id AND t1.status = 'pending' AND t2.status = 'pending'
      WHERE t1.created_at > t2.created_at OR (t1.created_at = t2.created_at AND t1.id > t2.id)
    `);

    // 4. Ensure profiles.whatsapp_reward_status is 'approved' for users with an approved task or transaction
    await pool.query(`
      UPDATE profiles p
      JOIN (
        SELECT DISTINCT user_id FROM whatsapp_tasks WHERE status = 'approved'
        UNION
        SELECT DISTINCT user_id FROM transactions WHERE type = 'whatsapp_reward'
      ) valid_users ON p.user_id = valid_users.user_id
      SET p.whatsapp_reward_status = 'approved'
    `);

    return cleanedUsersCount;
  } catch (err) {
    console.error('cleanupDuplicateWhatsappRewards error:', err);
    return 0;
  }
}

export async function fixUncreditedApprovedWhatsappTasks(dbPool?: Pool): Promise<number> {
  const pool = dbPool || getDbPool();
  try {
    const [settingsRows] = await pool.query<RowDataPacket[]>(
      'SELECT whatsapp_reward_amount FROM platform_settings WHERE id = 1 LIMIT 1'
    );
    const defaultReward = Math.max(1, Number(settingsRows[0]?.whatsapp_reward_amount ?? 50));

    // Find users who have an approved whatsapp task BUT no whatsapp_reward transaction
    const [uncredited] = await pool.query<RowDataPacket[]>(`
      SELECT wt.id as task_id, wt.user_id, wt.reward_amount, wt.created_at
      FROM whatsapp_tasks wt
      WHERE wt.status = 'approved'
        AND NOT EXISTS (
          SELECT 1 FROM transactions tx
          WHERE tx.user_id = wt.user_id AND tx.type = 'whatsapp_reward'
        )
    `);

    let count = 0;
    const nowDt = toMysqlDatetime(new Date());
    const creditedUserIds = new Set<string>();

    for (const row of uncredited) {
      const uid = String(row.user_id);
      if (creditedUserIds.has(uid)) continue;
      creditedUserIds.add(uid);

      const amount = Number(row.reward_amount) > 0 ? Number(row.reward_amount) : defaultReward;

      await pool.query(
        `UPDATE users SET
           balance = balance + ?,
           total_earned = total_earned + ?,
           task_reward_earned = task_reward_earned + ?
         WHERE id = ?`,
        [amount, amount, amount, uid]
      );

      await pool.query(
        `INSERT INTO transactions (id, user_id, type, title, amount, meta, created_at)
         VALUES (?, ?, 'whatsapp_reward', 'WhatsApp Channel Follow Reward', ?, 'One-time verified task bonus (Recovered)', ?)`,
        [generateUuid(), uid, amount, nowDt]
      );
      count++;
    }

    return count;
  } catch (err) {
    console.error('fixUncreditedApprovedWhatsappTasks error:', err);
    return 0;
  }
}

export async function reconcileMissingReferralCommissions(
  dbPool?: Pool
): Promise<{ fixedCount: number; totalCredited: number }> {
  const pool = dbPool || getDbPool();
  try {
    const [[settingsRows], [userRows]] = await Promise.all([
      pool.query<RowDataPacket[]>(
        'SELECT level1_percent, level2_percent, level3_percent FROM platform_settings WHERE id = 1 LIMIT 1'
      ),
      pool.query<RowDataPacket[]>(
        'SELECT id, name, referral_code, referred_by_code, total_invested FROM users WHERE total_invested > 0'
      ),
    ]);

    const settings = settingsRows[0] || {};
    const rates = [
      { level: 1, pct: Number(settings.level1_percent ?? 0) },
      { level: 2, pct: Number(settings.level2_percent ?? 0) },
      { level: 3, pct: Number(settings.level3_percent ?? 0) },
    ];

    let fixedCount = 0;
    let totalCredited = 0;
    const nowDt = toMysqlDatetime(new Date());

    const [allUsers] = await pool.query<RowDataPacket[]>(
      'SELECT id, name, referral_code, referred_by_code FROM users'
    );
    const userByRefCode = new Map<string, RowDataPacket>();
    for (const u of allUsers) {
      if (u.referral_code) {
        userByRefCode.set(String(u.referral_code).trim().toUpperCase(), u);
      }
    }

    for (const user of userRows) {
      const invested = Number(user.total_invested || 0);
      if (invested <= 0 || !user.referred_by_code) continue;

      const visitedIds = new Set<string>([String(user.id)]);
      let currentRef = String(user.referred_by_code).trim().toUpperCase();

      for (const { level, pct } of rates) {
        if (!currentRef || pct <= 0) break;
        const upline = userByRefCode.get(currentRef);
        if (!upline) break;
        const uplineId = String(upline.id);
        if (visitedIds.has(uplineId)) break;
        visitedIds.add(uplineId);

        // Check if upline ALREADY has any referral_commission transaction referencing this user
        const [existing] = await pool.query<RowDataPacket[]>(
          `SELECT id FROM transactions
           WHERE user_id = ? AND type = 'referral_commission'
             AND (title LIKE ? OR meta LIKE ?)
           LIMIT 1`,
          [
            uplineId,
            `%(${String(user.name)})%`,
            `%${String(user.name)}%`,
          ]
        );

        if (existing.length === 0) {
          const commission = Math.round((invested * pct) / 100);
          if (commission > 0) {
            await pool.query(
              `UPDATE users SET
                 balance = balance + ?,
                 total_earned = total_earned + ?,
                 referral_commission_earned = referral_commission_earned + ?
               WHERE id = ?`,
              [commission, commission, commission, uplineId]
            );
            await pool.query(
              `INSERT INTO transactions (id, user_id, type, title, amount, meta, created_at)
               VALUES (?, ?, 'referral_commission', ?, ?, ?, ?)`,
              [
                generateUuid(),
                uplineId,
                `Level ${level} Commission (${String(user.name)})`,
                commission,
                `${pct}% of Rs. ${invested.toLocaleString()} plan activation (Recovered)`,
                nowDt,
              ]
            );
            fixedCount++;
            totalCredited += commission;
          }
        }

        currentRef = upline.referred_by_code
          ? String(upline.referred_by_code).trim().toUpperCase()
          : '';
      }
    }

    return { fixedCount, totalCredited };
  } catch (err) {
    console.error('reconcileMissingReferralCommissions error:', err);
    return { fixedCount: 0, totalCredited: 0 };
  }
}



