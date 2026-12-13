-- Malika Project — Initial MySQL Seed Data
-- Run AFTER database/schema.sql:
-- mysql -u USER -p DATABASE < database/seed.sql
--
-- Admin Account Note:
-- Passwords are NEVER hardcoded in SQL or source files.
-- On first launch, visit the website and use "Claim Initial Admin Account"
-- (or register normally and run: UPDATE users SET role = 'admin' WHERE phone = 'YOUR_PHONE';).

INSERT IGNORE INTO `platform_settings` (
  `id`,
  `platform_name`,
  `whatsapp_channel_url`,
  `whatsapp_reward_amount`,
  `registration_bonus`,
  `min_deposit`,
  `min_withdrawal`,
  `withdrawal_tax_percent`,
  `withdrawal_tax_mode`,
  `tax_payment_method_name`,
  `tax_payment_account_number`,
  `tax_payment_holder_name`,
  `level1_percent`,
  `level2_percent`,
  `level3_percent`,
  `team_leader_24h_target`,
  `discount_enabled`,
  `discount_percent`,
  `plan_list_poster_url`,
  `withdrawal_rules`
) VALUES (
  1,
  'Malika Project',
  'https://whatsapp.com/channel/',
  50.00,
  50.00,
  700.00,
  200.00,
  10.00,
  'deduct_from_amount',
  'Easypaisa',
  '03451234567',
  'Malika Finance Desk',
  10.00,
  4.00,
  2.00,
  5000.00,
  0,
  10.00,
  '/src/assets/images/malika_plan_list_poster_1797149000100.jpg',
  JSON_ARRAY(
    'You must have at least one active investment plan before submitting a withdrawal.',
    'Bind your payout account accurately before placing a withdrawal request.',
    'Withdrawal requests are verified and processed daily by our finance desk.',
    'Upload your received payout screenshot in Proofs to earn an automatic Rs. 1–10 bonus.'
  )
);

INSERT IGNORE INTO `investment_plans` (`id`, `name`, `price`, `daily_profit`, `duration_days`, `never_expire`, `first_income_mode`, `description`, `is_active`) VALUES
('plan-01', 'Plan 1', 700.00, 140.00, 50, 0, 'instant', 'Starter VIP plan with instant first profit and automated 24h returns.', 1),
('plan-02', 'Plan 2', 1200.00, 240.00, 50, 0, 'instant', 'Balanced growth plan with instant first profit and 50-day returns.', 1),
('plan-03', 'Plan 3', 2400.00, 480.00, 50, 0, 'instant', 'Royal silver tier with daily automated payouts.', 1),
('plan-04', 'Plan 4', 4800.00, 960.00, 50, 0, 'instant', 'Royal gold tier with fast daily ROI.', 1),
('plan-05', 'Plan 5', 6000.00, 1200.00, 50, 0, 'instant', 'Executive tier with instant activation yield.', 1),
('plan-06', 'Plan 6', 15000.00, 3000.00, 50, 0, 'instant', 'Emerald crown portfolio with daily withdrawals.', 1),
('plan-07', 'Plan 7', 25000.00, 5000.00, 50, 0, 'instant', 'Ruby diamond tier with high daily returns.', 1),
('plan-08', 'Plan 8', 45000.00, 9000.00, 50, 0, 'instant', 'Sapphire elite tier with accelerated 24h yield.', 1),
('plan-09', 'Plan 9', 70000.00, 14000.00, 50, 0, 'instant', 'Platinum master tier for high volume investors.', 1),
('plan-10', 'Plan 10', 90000.00, 18000.00, 50, 0, 'instant', 'Titanium royal tier with premium daily earnings.', 1),
('plan-11', 'Plan 11', 100000.00, 20000.00, 50, 0, 'instant', 'Grand Sovereign tier with maximum daily ROI.', 1),
('plan-12', 'Plan 12', 200000.00, 40000.00, 50, 0, 'instant', 'Supreme Imperial tier with elite daily returns.', 1);

INSERT IGNORE INTO `payment_methods` (`id`, `name`, `logo_url`, `account_number`, `holder_name`, `is_available`) VALUES
('pm-easypaisa', 'Easypaisa', '', '03450000000', 'Malika Finance Desk', 1),
('pm-jazzcash', 'JazzCash', '', '03000000000', 'Malika Finance Desk', 1),
('pm-sadapay', 'SadaPay', '', '03110000000', 'Malika Finance Desk', 1),
('pm-nayapay', 'NayaPay', '', '03220000000', 'Malika Finance Desk', 1),
('pm-bank', 'Bank Transfer', '', 'PK00MALIKA0000000000', 'Malika Project PK', 1);

INSERT IGNORE INTO `promo_codes` (`id`, `code`, `reward_amount`, `max_uses`, `used_by_user_ids`, `is_active`) VALUES
('promo-welcome', 'MALIKA50', 50.00, 500, JSON_ARRAY(), 1);
