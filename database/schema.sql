-- Malika Project — Hostinger MySQL / MariaDB Schema
-- Compatible with MySQL 8.0+ and MariaDB 10.6+
-- Import via phpMyAdmin or MySQL CLI: mysql -u USER -p DATABASE < database/schema.sql

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS `users` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `phone` VARCHAR(32) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('user', 'admin') NOT NULL DEFAULT 'user',
  `is_team_leader` TINYINT(1) NOT NULL DEFAULT 0,
  `is_account_blocked` TINYINT(1) NOT NULL DEFAULT 0,
  `is_chat_blocked` TINYINT(1) NOT NULL DEFAULT 0,
  `is_ai_chat_active` TINYINT(1) NOT NULL DEFAULT 1,
  `referral_code` VARCHAR(32) NOT NULL,
  `referred_by_code` VARCHAR(32) NULL,
  `joined_via_link` TINYINT(1) NOT NULL DEFAULT 0,
  `balance` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  `total_invested` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  `total_earned` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  `total_withdrawn` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  `referral_commission_earned` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  `task_reward_earned` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_phone` (`phone`),
  UNIQUE KEY `uq_users_referral_code` (`referral_code`),
  KEY `idx_users_referred_by` (`referred_by_code`),
  KEY `idx_users_role_created` (`role`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `profiles` (
  `user_id` VARCHAR(64) NOT NULL,
  `whatsapp_reward_status` ENUM('none', 'pending', 'approved', 'rejected') NOT NULL DEFAULT 'none',
  `whatsapp_screenshot_url` TEXT NULL,
  `bound_method_name` VARCHAR(100) NULL,
  `bound_account_number` VARCHAR(64) NULL,
  `bound_holder_name` VARCHAR(191) NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_profiles_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `platform_settings` (
  `id` INT NOT NULL DEFAULT 1,
  `platform_name` VARCHAR(191) NOT NULL DEFAULT 'Malika Project',
  `whatsapp_channel_url` TEXT NOT NULL,
  `whatsapp_reward_amount` DECIMAL(12,2) NOT NULL DEFAULT 50.00,
  `registration_bonus` DECIMAL(12,2) NOT NULL DEFAULT 50.00,
  `min_deposit` DECIMAL(12,2) NOT NULL DEFAULT 700.00,
  `min_withdrawal` DECIMAL(12,2) NOT NULL DEFAULT 200.00,
  `withdrawal_tax_percent` DECIMAL(5,2) NOT NULL DEFAULT 10.00,
  `withdrawal_tax_mode` ENUM('deduct_from_amount', 'pay_first') NOT NULL DEFAULT 'deduct_from_amount',
  `tax_payment_method_name` VARCHAR(100) NOT NULL DEFAULT 'Easypaisa',
  `tax_payment_account_number` VARCHAR(64) NOT NULL DEFAULT '03451234567',
  `tax_payment_holder_name` VARCHAR(191) NOT NULL DEFAULT 'Malika Finance Desk',
  `level1_percent` DECIMAL(5,2) NOT NULL DEFAULT 10.00,
  `level2_percent` DECIMAL(5,2) NOT NULL DEFAULT 4.00,
  `level3_percent` DECIMAL(5,2) NOT NULL DEFAULT 2.00,
  `team_leader_24h_target` DECIMAL(14,2) NOT NULL DEFAULT 5000.00,
  `discount_enabled` TINYINT(1) NOT NULL DEFAULT 0,
  `discount_percent` DECIMAL(5,2) NOT NULL DEFAULT 10.00,
  `spin_reward_amount` DECIMAL(12,2) NOT NULL DEFAULT 5.00,
  `plan_list_poster_url` TEXT NULL,
  `withdrawal_rules` JSON NOT NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `investment_plans` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `price` DECIMAL(14,2) NOT NULL,
  `daily_profit` DECIMAL(14,2) NOT NULL,
  `duration_days` INT NOT NULL DEFAULT 50,
  `never_expire` TINYINT(1) NOT NULL DEFAULT 0,
  `first_income_mode` ENUM('instant', 'after_24h') NOT NULL DEFAULT 'instant',
  `description` TEXT NOT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_plans_active_price` (`is_active`, `price`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payment_methods` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `logo_url` TEXT NOT NULL,
  `account_number` VARCHAR(100) NOT NULL,
  `holder_name` VARCHAR(191) NOT NULL DEFAULT '',
  `is_available` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_methods_available` (`is_available`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_plans` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `plan_id` VARCHAR(64) NOT NULL,
  `plan_name` VARCHAR(191) NOT NULL,
  `invested_amount` DECIMAL(14,2) NOT NULL,
  `daily_profit` DECIMAL(14,2) NOT NULL,
  `never_expire` TINYINT(1) NOT NULL DEFAULT 0,
  `first_income_mode` ENUM('instant', 'after_24h') NOT NULL DEFAULT 'instant',
  `activated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `next_payout_at` DATETIME(3) NOT NULL,
  `last_payout_at` DATETIME(3) NULL,
  `expires_at` DATETIME(3) NULL,
  `total_cycles_paid` INT NOT NULL DEFAULT 0,
  `status` ENUM('active', 'completed', 'expired') NOT NULL DEFAULT 'active',
  `activated_by_admin` TINYINT(1) NOT NULL DEFAULT 0,
  `is_leader_plan` TINYINT(1) NOT NULL DEFAULT 0,
  `team_leader_target` DECIMAL(14,2) NULL,
  `target_deadline` DATETIME(3) NULL,
  `target_achieved` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_user_plans_user_status` (`user_id`, `status`),
  KEY `idx_user_plans_activated` (`activated_at`),
  CONSTRAINT `fk_user_plans_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `deposits` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `user_name` VARCHAR(191) NOT NULL,
  `user_phone` VARCHAR(32) NOT NULL,
  `plan_id` VARCHAR(64) NOT NULL,
  `plan_name` VARCHAR(191) NOT NULL,
  `amount` DECIMAL(14,2) NOT NULL,
  `method_id` VARCHAR(64) NOT NULL,
  `method_name` VARCHAR(191) NOT NULL,
  `screenshot_url` TEXT NOT NULL,
  `transaction_note` TEXT NOT NULL,
  `status` ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `reviewed_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  KEY `idx_deposits_user_status` (`user_id`, `status`),
  KEY `idx_deposits_created` (`created_at`),
  CONSTRAINT `fk_deposits_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `withdrawals` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `user_name` VARCHAR(191) NOT NULL,
  `user_phone` VARCHAR(32) NOT NULL,
  `method_name` VARCHAR(191) NOT NULL,
  `account_number` VARCHAR(100) NOT NULL,
  `holder_name` VARCHAR(191) NOT NULL,
  `gross_amount` DECIMAL(14,2) NOT NULL,
  `tax_percent` DECIMAL(5,2) NOT NULL,
  `tax_amount` DECIMAL(14,2) NOT NULL,
  `net_amount` DECIMAL(14,2) NOT NULL,
  `tax_mode` ENUM('deduct_from_amount', 'pay_first') NOT NULL DEFAULT 'deduct_from_amount',
  `tax_payment_screenshot_url` TEXT NULL,
  `tax_transaction_note` TEXT NULL,
  `status` ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `reviewed_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  KEY `idx_withdrawals_user_status` (`user_id`, `status`),
  KEY `idx_withdrawals_created` (`created_at`),
  CONSTRAINT `fk_withdrawals_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `withdrawal_proofs` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `user_name` VARCHAR(191) NOT NULL,
  `screenshot_url` TEXT NOT NULL,
  `comment` TEXT NOT NULL,
  `reward_amount` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `status` ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `reviewed_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  KEY `idx_proofs_status_created` (`status`, `created_at`),
  CONSTRAINT `fk_proofs_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `whatsapp_tasks` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `user_name` VARCHAR(191) NOT NULL,
  `user_phone` VARCHAR(32) NOT NULL,
  `screenshot_url` TEXT NOT NULL,
  `reward_amount` DECIMAL(12,2) NOT NULL,
  `status` ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `reviewed_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  KEY `idx_whatsapp_user_status` (`user_id`, `status`),
  CONSTRAINT `fk_whatsapp_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `transactions` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `type` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `amount` DECIMAL(14,2) NOT NULL,
  `tax_amount` DECIMAL(14,2) NULL,
  `net_amount` DECIMAL(14,2) NULL,
  `meta` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_transactions_user_created` (`user_id`, `created_at`),
  CONSTRAINT `fk_transactions_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `promo_codes` (
  `id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(64) NOT NULL,
  `reward_amount` DECIMAL(12,2) NOT NULL,
  `max_uses` INT NOT NULL DEFAULT 100,
  `used_by_user_ids` JSON NOT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_promo_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chat_messages` (
  `id` VARCHAR(64) NOT NULL,
  `thread_user_id` VARCHAR(64) NOT NULL,
  `thread_user_name` VARCHAR(191) NOT NULL DEFAULT '',
  `sender_role` VARCHAR(32) NOT NULL DEFAULT 'user',
  `sender_name` VARCHAR(191) NOT NULL,
  `text` TEXT NOT NULL,
  `image_url` TEXT NULL,
  `seen_by_recipient` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_chat_thread_created` (`thread_user_id`, `created_at`),
  CONSTRAINT `fk_chat_thread_user` FOREIGN KEY (`thread_user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `uploaded_images` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NULL,
  `category` VARCHAR(64) NOT NULL DEFAULT 'general',
  `image_url` TEXT NOT NULL,
  `delete_url` TEXT NULL,
  `file_name` VARCHAR(255) NULL,
  `mime_type` VARCHAR(100) NULL,
  `file_size` INT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_uploads_user_created` (`user_id`, `created_at`),
  CONSTRAINT `fk_uploads_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `spin_logs` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `reward_amount` DECIMAL(12,2) NOT NULL DEFAULT 5.00,
  `landed_index` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_spin_logs_user_created` (`user_id`, `created_at`),
  CONSTRAINT `fk_spin_logs_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
