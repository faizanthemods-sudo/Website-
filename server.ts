import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const supabaseUrl =
  process.env.SUPABASE_URL?.trim() ||
  process.env.VITE_SUPABASE_URL?.trim() ||
  'https://caxiznokgxapssxcwomt.supabase.co';

const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';

const supabaseAdmin = serviceRoleKey
  ? createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  : null;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', async (_req, res) => {
    if (!supabaseAdmin) {
      res.json({
        ok: true,
        serverSupabaseMode: 'anon-client',
        hasServiceRole: false,
      });
      return;
    }

    try {
      const { error } = await supabaseAdmin.from('users').select('id').limit(1);
      res.json({
        ok: !error,
        hasServiceRole: true,
        permissionError: error?.code === '42501',
        errorMessage: error?.message || null,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        hasServiceRole: true,
        errorMessage: err instanceof Error ? err.message : 'Supabase check failed',
      });
    }
  });

  app.get('/api/state', async (_req, res) => {
    if (!supabaseAdmin) {
      res.status(204).end();
      return;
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
        supabaseAdmin.from('platform_settings').select('*').eq('id', 1).maybeSingle(),
        supabaseAdmin.from('users').select('*').order('created_at', { ascending: false }),
        supabaseAdmin.from('investment_plans').select('*').order('created_at', { ascending: false }),
        supabaseAdmin.from('payment_methods').select('*').order('created_at', { ascending: false }),
        supabaseAdmin.from('user_plans').select('*').order('activated_at', { ascending: false }),
        supabaseAdmin.from('deposits').select('*').order('created_at', { ascending: false }),
        supabaseAdmin.from('withdrawals').select('*').order('created_at', { ascending: false }),
        supabaseAdmin.from('withdrawal_proofs').select('*').order('created_at', { ascending: false }),
        supabaseAdmin.from('whatsapp_tasks').select('*').order('created_at', { ascending: false }),
        supabaseAdmin.from('transactions').select('*').order('created_at', { ascending: false }),
        supabaseAdmin.from('chat_relay_queue').select('*').order('created_at', { ascending: true }),
        supabaseAdmin.from('malika_app_state').select('payload').eq('id', 'primary').maybeSingle(),
      ]);

      const err = settingsRes.error || usersRes.error;
      if (err) {
        res.status(err.code === '42501' ? 403 : 500).json({ error: err.message });
        return;
      }

      const users = (usersRes.data || []).map((r) => ({
        id: r.id,
        name: r.name,
        phone: r.phone,
        passwordHash: r.password_hash,
        role: r.role,
        isTeamLeader: r.is_team_leader,
        referralCode: r.referral_code,
        referredByCode: r.referred_by_code,
        joinedViaLink: r.joined_via_link,
        balance: Number(r.balance),
        totalInvested: Number(r.total_invested),
        totalEarned: Number(r.total_earned),
        totalWithdrawn: Number(r.total_withdrawn),
        referralCommissionEarned: Number(r.referral_commission_earned),
        taskRewardEarned: Number(r.task_reward_earned),
        whatsappRewardStatus: r.whatsapp_reward_status,
        whatsappScreenshotUrl: r.whatsapp_screenshot_url || undefined,
        boundMethodName: r.bound_method_name || undefined,
        boundAccountNumber: r.bound_account_number || undefined,
        boundHolderName: r.bound_holder_name || undefined,
        createdAt: r.created_at,
      }));

    const rawPayload = (appStateRes.data?.payload || {}) as {
      promoCodes?: unknown[];
      settingsExtras?: Record<string, unknown>;
      withdrawalExtras?: Record<string, Record<string, unknown>>;
      userPlanExtras?: Record<string, Record<string, unknown>>;
    };
    const settingsExtras = rawPayload.settingsExtras || {};
    const withdrawalExtras = rawPayload.withdrawalExtras || {};
    const userPlanExtras = rawPayload.userPlanExtras || {};

      res.json({
        db: {
          users,
          plans: (plansRes.data || []).map((r) => ({
            id: r.id,
            name: r.name,
            price: Number(r.price),
            dailyProfit: Number(r.daily_profit),
            durationDays: Number(r.duration_days),
            neverExpire: Boolean(r.never_expire),
            firstIncomeMode: r.first_income_mode,
            description: r.description || '',
            isActive: Boolean(r.is_active),
            createdAt: r.created_at,
          })),
          paymentMethods: (methodsRes.data || []).map((r) => ({
            id: r.id,
            name: r.name,
            logoUrl: r.logo_url || '',
            accountNumber: r.account_number,
            holderName: r.holder_name || '',
            isAvailable: Boolean(r.is_available),
            createdAt: r.created_at,
          })),
          userPlans: (userPlansRes.data || []).map((r) => {
            const extra = userPlanExtras[String(r.id)] || {};
            return {
              id: r.id,
              userId: r.user_id,
              planId: r.plan_id,
              planName: r.plan_name,
              investedAmount: Number(r.invested_amount),
              dailyProfit: Number(r.daily_profit),
              neverExpire: Boolean(r.never_expire),
              firstIncomeMode: r.first_income_mode,
              activatedAt: r.activated_at,
              nextPayoutAt: r.next_payout_at,
              lastPayoutAt: r.last_payout_at || undefined,
              expiresAt: r.expires_at || null,
              totalCyclesPaid: Number(r.total_cycles_paid),
              status: extra.status || r.status,
              activatedByAdmin: Boolean(r.activated_by_admin),
              isLeaderPlan: extra.isLeaderPlan,
              teamLeaderTarget: extra.teamLeaderTarget,
              targetDeadline: extra.targetDeadline,
              targetAchieved: extra.targetAchieved,
            };
          }),
          deposits: (depositsRes.data || []).map((r) => ({
            id: r.id,
            userId: r.user_id,
            userName: r.user_name,
            userPhone: r.user_phone,
            planId: r.plan_id,
            planName: r.plan_name,
            amount: Number(r.amount),
            methodId: r.method_id,
            methodName: r.method_name,
            screenshotUrl: r.screenshot_url,
            transactionNote: r.transaction_note || '',
            status: r.status,
            createdAt: r.created_at,
            reviewedAt: r.reviewed_at || undefined,
          })),
          withdrawals: (withdrawalsRes.data || []).map((r) => {
            const extra = withdrawalExtras[String(r.id)] || {};
            return {
              id: r.id,
              userId: r.user_id,
              userName: r.user_name,
              userPhone: r.user_phone,
              methodName: r.method_name,
              accountNumber: r.account_number,
              holderName: r.holder_name,
              grossAmount: Number(r.gross_amount),
              taxPercent: Number(r.tax_percent),
              taxAmount: Number(r.tax_amount),
              netAmount: Number(r.net_amount),
              taxMode: extra.taxMode,
              taxPaymentScreenshotUrl: extra.taxPaymentScreenshotUrl,
              taxTransactionNote: extra.taxTransactionNote,
              status: r.status,
              createdAt: r.created_at,
              reviewedAt: r.reviewed_at || undefined,
            };
          }),
          proofs: (proofsRes.data || []).map((r) => ({
            id: r.id,
            userId: r.user_id,
            userName: r.user_name,
            screenshotUrl: r.screenshot_url,
            comment: r.comment || '',
            rewardAmount: Number(r.reward_amount),
            status: r.status,
            createdAt: r.created_at,
            reviewedAt: r.reviewed_at || undefined,
          })),
          whatsappTasks: (whatsappRes.data || []).map((r) => ({
            id: r.id,
            userId: r.user_id,
            userName: r.user_name,
            userPhone: r.user_phone,
            screenshotUrl: r.screenshot_url,
            rewardAmount: Number(r.reward_amount),
            status: r.status,
            createdAt: r.created_at,
            reviewedAt: r.reviewed_at || undefined,
          })),
          transactions: (txRes.data || []).map((r) => ({
            id: r.id,
            userId: r.user_id,
            type: r.type,
            title: r.title,
            amount: Number(r.amount),
            taxAmount: r.tax_amount !== null ? Number(r.tax_amount) : undefined,
            netAmount: r.net_amount !== null ? Number(r.net_amount) : undefined,
            meta: r.meta || undefined,
            createdAt: r.created_at,
          })),
          promoCodes: Array.isArray(rawPayload.promoCodes) ? rawPayload.promoCodes : [],
          chatRelayQueue: (chatRes.data || []).map((r) => ({
            id: r.id,
            threadUserId: r.thread_user_id,
            threadUserName: users.find((u) => u.id === r.thread_user_id)?.name || r.sender_name,
            senderRole: r.sender_role,
            senderName: r.sender_name,
            text: r.text || '',
            imageUrl: r.image_url || undefined,
            createdAt: r.created_at,
          })),
          settings: settingsRes.data
            ? {
                platformName: settingsRes.data.platform_name,
                imgbbApiKey: settingsRes.data.imgbb_api_key || '',
                whatsappChannelUrl: settingsRes.data.whatsapp_channel_url,
                whatsappRewardAmount: Number(settingsRes.data.whatsapp_reward_amount),
                registrationBonus: Number(settingsRes.data.registration_bonus),
                minDeposit: Number(settingsRes.data.min_deposit),
                minWithdrawal: Number(settingsRes.data.min_withdrawal),
                withdrawalTaxPercent: Number(settingsRes.data.withdrawal_tax_percent),
                withdrawalTaxMode: settingsExtras.withdrawalTaxMode || 'deduct_from_amount',
                taxPaymentMethodName: settingsExtras.taxPaymentMethodName ?? 'Easypaisa',
                taxPaymentAccountNumber: settingsExtras.taxPaymentAccountNumber ?? '03451234567',
                taxPaymentHolderName: settingsExtras.taxPaymentHolderName ?? 'Malika Finance Desk',
                level1Percent: Number(settingsRes.data.level1_percent),
                level2Percent: Number(settingsRes.data.level2_percent),
                level3Percent: Number(settingsRes.data.level3_percent),
                teamLeader24hTarget: Number(settingsRes.data.team_leader_24h_target),
                discountEnabled: Boolean(settingsExtras.discountEnabled ?? false),
                discountPercent: Number(settingsExtras.discountPercent ?? 10),
                planListPosterUrl: settingsExtras.planListPosterUrl ?? undefined,
                withdrawalRules: Array.isArray(settingsRes.data.withdrawal_rules)
                  ? settingsRes.data.withdrawal_rules
                  : [],
              }
            : null,
        },
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to fetch relational state',
      });
    }
  });

  app.post('/api/state', async (req, res) => {
    if (!supabaseAdmin) {
      res.status(204).end();
      return;
    }
    const { db, prevDb } = req.body || {};
    if (!db || typeof db !== 'object') {
      res.status(400).json({ error: 'Invalid database payload' });
      return;
    }

    try {
      await supabaseAdmin.from('platform_settings').upsert(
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

      const settingsExtras = {
        withdrawalTaxMode: db.settings.withdrawalTaxMode,
        taxPaymentMethodName: db.settings.taxPaymentMethodName,
        taxPaymentAccountNumber: db.settings.taxPaymentAccountNumber,
        taxPaymentHolderName: db.settings.taxPaymentHolderName,
        discountEnabled: db.settings.discountEnabled,
        discountPercent: db.settings.discountPercent,
        planListPosterUrl: db.settings.planListPosterUrl,
      };
      const withdrawalExtras: Record<string, Record<string, unknown>> = {};
      if (Array.isArray(db.withdrawals)) {
        for (const w of db.withdrawals as Record<string, unknown>[]) {
          if (w.taxMode || w.taxPaymentScreenshotUrl || w.taxTransactionNote) {
            withdrawalExtras[String(w.id)] = {
              taxMode: w.taxMode,
              taxPaymentScreenshotUrl: w.taxPaymentScreenshotUrl,
              taxTransactionNote: w.taxTransactionNote,
            };
          }
        }
      }
      const userPlanExtras: Record<string, Record<string, unknown>> = {};
      if (Array.isArray(db.userPlans)) {
        for (const up of db.userPlans as Record<string, unknown>[]) {
          if (up.isLeaderPlan || up.status === 'expired' || up.teamLeaderTarget || up.targetDeadline || up.targetAchieved) {
            userPlanExtras[String(up.id)] = {
              status: up.status,
              isLeaderPlan: up.isLeaderPlan,
              teamLeaderTarget: up.teamLeaderTarget,
              targetDeadline: up.targetDeadline,
              targetAchieved: up.targetAchieved,
            };
          }
        }
      }

      await supabaseAdmin.from('malika_app_state').upsert(
        {
          id: 'primary',
          payload: {
            promoCodes: Array.isArray(db.promoCodes) ? db.promoCodes : [],
            settingsExtras,
            withdrawalExtras,
            userPlanExtras,
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );

      if (Array.isArray(db.users) && db.users.length > 0) {
        await supabaseAdmin.from('users').upsert(
          db.users.map((u: Record<string, unknown>) => ({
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
          })),
          { onConflict: 'id' }
        );
      }

      if (Array.isArray(db.plans) && db.plans.length > 0) {
        await supabaseAdmin.from('investment_plans').upsert(
          db.plans.map((p: Record<string, unknown>) => ({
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
          })),
          { onConflict: 'id' }
        );
      }

      if (prevDb?.plans && Array.isArray(db.plans)) {
        const curIds = new Set(db.plans.map((p: { id: string }) => p.id));
        const delIds = prevDb.plans.filter((p: { id: string }) => !curIds.has(p.id)).map((p: { id: string }) => p.id);
        if (delIds.length > 0) await supabaseAdmin.from('investment_plans').delete().in('id', delIds);
      }

      if (Array.isArray(db.paymentMethods) && db.paymentMethods.length > 0) {
        await supabaseAdmin.from('payment_methods').upsert(
          db.paymentMethods.map((m: Record<string, unknown>) => ({
            id: m.id,
            name: m.name,
            logo_url: m.logoUrl,
            account_number: m.accountNumber,
            holder_name: m.holderName,
            is_available: m.isAvailable,
            created_at: m.createdAt,
          })),
          { onConflict: 'id' }
        );
      }

      if (prevDb?.paymentMethods && Array.isArray(db.paymentMethods)) {
        const curIds = new Set(db.paymentMethods.map((m: { id: string }) => m.id));
        const delIds = prevDb.paymentMethods
          .filter((m: { id: string }) => !curIds.has(m.id))
          .map((m: { id: string }) => m.id);
        if (delIds.length > 0) await supabaseAdmin.from('payment_methods').delete().in('id', delIds);
      }

      if (Array.isArray(db.userPlans) && db.userPlans.length > 0) {
        await supabaseAdmin.from('user_plans').upsert(
          db.userPlans.map((up: Record<string, unknown>) => ({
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
          })),
          { onConflict: 'id' }
        );
      }

      if (Array.isArray(db.deposits) && db.deposits.length > 0) {
        await supabaseAdmin.from('deposits').upsert(
          db.deposits.map((d: Record<string, unknown>) => ({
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
          })),
          { onConflict: 'id' }
        );
      }

      if (Array.isArray(db.withdrawals) && db.withdrawals.length > 0) {
        await supabaseAdmin.from('withdrawals').upsert(
          db.withdrawals.map((w: Record<string, unknown>) => ({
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
          })),
          { onConflict: 'id' }
        );
      }

      if (Array.isArray(db.proofs) && db.proofs.length > 0) {
        await supabaseAdmin.from('withdrawal_proofs').upsert(
          db.proofs.map((p: Record<string, unknown>) => ({
            id: p.id,
            user_id: p.userId,
            user_name: p.userName,
            screenshot_url: p.screenshotUrl,
            comment: p.comment,
            reward_amount: p.rewardAmount,
            status: p.status,
            created_at: p.createdAt,
            reviewed_at: p.reviewedAt ?? null,
          })),
          { onConflict: 'id' }
        );
      }

      if (prevDb?.proofs && Array.isArray(db.proofs)) {
        const curIds = new Set(db.proofs.map((p: { id: string }) => p.id));
        const delIds = prevDb.proofs
          .filter((p: { id: string }) => !curIds.has(p.id))
          .map((p: { id: string }) => p.id);
        if (delIds.length > 0) {
          await supabaseAdmin.from('withdrawal_proofs').delete().in('id', delIds);
        }
      }

      if (Array.isArray(db.whatsappTasks) && db.whatsappTasks.length > 0) {
        await supabaseAdmin.from('whatsapp_tasks').upsert(
          db.whatsappTasks.map((t: Record<string, unknown>) => ({
            id: t.id,
            user_id: t.userId,
            user_name: t.userName,
            user_phone: t.userPhone,
            screenshot_url: t.screenshotUrl,
            reward_amount: t.rewardAmount,
            status: t.status,
            created_at: t.createdAt,
            reviewed_at: t.reviewedAt ?? null,
          })),
          { onConflict: 'id' }
        );
      }

      if (Array.isArray(db.transactions) && db.transactions.length > 0) {
        await supabaseAdmin.from('transactions').upsert(
          db.transactions.map((tx: Record<string, unknown>) => ({
            id: tx.id,
            user_id: tx.userId,
            type: tx.type,
            title: tx.title,
            amount: tx.amount,
            tax_amount: tx.taxAmount ?? null,
            net_amount: tx.netAmount ?? null,
            meta: tx.meta ?? null,
            created_at: tx.createdAt,
          })),
          { onConflict: 'id' }
        );
      }

      if (Array.isArray(db.chatRelayQueue) && db.chatRelayQueue.length > 0) {
        await supabaseAdmin.from('chat_relay_queue').upsert(
          db.chatRelayQueue.map((c: Record<string, unknown>) => ({
            id: c.id,
            thread_user_id: c.threadUserId,
            sender_role: c.senderRole,
            sender_name: c.senderName,
            text: c.text,
            image_url: c.imageUrl ?? null,
            seen_by_recipient: false,
            created_at: c.createdAt,
          })),
          { onConflict: 'id' }
        );
      }

      if (prevDb?.chatRelayQueue && Array.isArray(db.chatRelayQueue)) {
        const curIds = new Set(db.chatRelayQueue.map((c: { id: string }) => c.id));
        const delIds = prevDb.chatRelayQueue
          .filter((c: { id: string }) => !curIds.has(c.id))
          .map((c: { id: string }) => c.id);
        if (delIds.length > 0) await supabaseAdmin.from('chat_relay_queue').delete().in('id', delIds);
      }

      const twoHoursAgoIso = new Date(Date.now() - 120 * 60 * 1000).toISOString();
      await supabaseAdmin.from('chat_relay_queue').delete().lt('created_at', twoHoursAgoIso);

      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to persist relational state',
      });
    }
  });

  app.post('/api/auth/resolve-referral', async (req, res) => {
    if (!supabaseAdmin) {
      res.status(204).end();
      return;
    }
    const cleanCode = String(req.body?.code || '')
      .trim()
      .replace(/\s+/g, '')
      .toUpperCase();
    if (!cleanCode) {
      res.json({ referralCode: null });
      return;
    }
    try {
      const { data: uplineRow, error } = await supabaseAdmin
        .from('users')
        .select('referral_code, name')
        .ilike('referral_code', cleanCode)
        .maybeSingle();
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      if (!uplineRow) {
        res.status(404).json({ error: 'Referral code not found. Leave it blank if you do not have one.' });
        return;
      }
      res.json({ referralCode: String(uplineRow.referral_code), sponsorName: String(uplineRow.name || '') });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Referral lookup failed' });
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    if (!supabaseAdmin) {
      res.status(204).end();
      return;
    }
    const { user, bonusTransaction } = req.body || {};
    if (!user || !user.id || !user.phone || !user.name || !user.passwordHash) {
      res.status(400).json({ error: 'Invalid registration payload' });
      return;
    }

    try {
      const { data: existing } = await supabaseAdmin
        .from('users')
        .select('id')
        .eq('phone', String(user.phone).trim())
        .maybeSingle();

      if (existing) {
        res.status(409).json({ error: 'This mobile number is already registered. Please sign in.' });
        return;
      }

      const { error: insertErr } = await supabaseAdmin.from('users').insert({
        id: user.id,
        name: user.name,
        phone: String(user.phone).trim(),
        password_hash: user.passwordHash,
        role: 'user',
        is_team_leader: false,
        referral_code: user.referralCode,
        referred_by_code: user.referredByCode ?? null,
        joined_via_link: Boolean(user.joinedViaLink),
        balance: Number(user.balance ?? 0),
        total_invested: 0,
        total_earned: Number(user.totalEarned ?? 0),
        total_withdrawn: 0,
        referral_commission_earned: 0,
        task_reward_earned: 0,
        whatsapp_reward_status: 'none',
        created_at: user.createdAt || new Date().toISOString(),
      });

      if (insertErr) {
        res.status(500).json({ error: insertErr.message });
        return;
      }

      if (bonusTransaction) {
        await supabaseAdmin.from('transactions').insert({
          id: bonusTransaction.id,
          user_id: bonusTransaction.userId,
          type: bonusTransaction.type,
          title: bonusTransaction.title,
          amount: bonusTransaction.amount,
          meta: bonusTransaction.meta,
          created_at: bonusTransaction.createdAt,
        });
      }

      res.status(201).json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Registration failed' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    if (!supabaseAdmin) {
      res.status(204).end();
      return;
    }
    const { phone, passwordHash } = req.body || {};
    if (!phone || !passwordHash) {
      res.status(400).json({ error: 'Phone and password required.' });
      return;
    }

    try {
      const { data: r, error } = await supabaseAdmin
        .from('users')
        .select('*')
        .eq('phone', String(phone).trim())
        .maybeSingle();

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      if (!r) {
        res.status(404).json({ error: 'No account found with this mobile number.' });
        return;
      }
      if (r.password_hash !== passwordHash) {
        res.status(401).json({ error: 'Incorrect password. Please try again.' });
        return;
      }

      res.json({
        user: {
          id: r.id,
          name: r.name,
          phone: r.phone,
          passwordHash: r.password_hash,
          role: r.role,
          isTeamLeader: r.is_team_leader,
          referralCode: r.referral_code,
          referredByCode: r.referred_by_code,
          joinedViaLink: r.joined_via_link,
          balance: Number(r.balance),
          totalInvested: Number(r.total_invested),
          totalEarned: Number(r.total_earned),
          totalWithdrawn: Number(r.total_withdrawn),
          referralCommissionEarned: Number(r.referral_commission_earned),
          taskRewardEarned: Number(r.task_reward_earned),
          whatsappRewardStatus: r.whatsapp_reward_status,
          whatsappScreenshotUrl: r.whatsapp_screenshot_url || undefined,
          boundMethodName: r.bound_method_name || undefined,
          boundAccountNumber: r.bound_account_number || undefined,
          boundHolderName: r.bound_holder_name || undefined,
          createdAt: r.created_at,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Login failed' });
    }
  });

  app.delete('/api/proofs/:id', async (req, res) => {
    if (!supabaseAdmin) {
      res.status(204).end();
      return;
    }
    const proofId = String(req.params.id || '').trim();
    if (!proofId) {
      res.status(400).json({ error: 'Proof ID is required.' });
      return;
    }

    try {
      const { error } = await supabaseAdmin.from('withdrawal_proofs').delete().eq('id', proofId);
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete withdrawal proof',
      });
    }
  });

  app.post('/api/chat/send', async (req, res) => {
    if (!supabaseAdmin) {
      res.status(204).end();
      return;
    }
    const { message } = req.body || {};
    if (!message || !message.id || !message.threadUserId || !message.senderRole) {
      res.status(400).json({ error: 'Invalid chat message payload' });
      return;
    }

    try {
      const { error } = await supabaseAdmin.from('chat_relay_queue').upsert({
        id: message.id,
        thread_user_id: message.threadUserId,
        sender_role: message.senderRole,
        sender_name: message.senderName || 'User',
        text: message.text || '',
        image_url: message.imageUrl || null,
        seen_by_recipient: false,
        created_at: message.createdAt || new Date().toISOString(),
      });

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to save chat message',
      });
    }
  });

  app.get('/api/chat/messages', async (req, res) => {
    if (!supabaseAdmin) {
      res.status(204).end();
      return;
    }
    const threadUserId = String(req.query.threadUserId || '').trim();
    if (!threadUserId) {
      res.status(400).json({ error: 'threadUserId query param is required' });
      return;
    }

    try {
      const { data, error } = await supabaseAdmin
        .from('chat_relay_queue')
        .select('*')
        .eq('thread_user_id', threadUserId)
        .order('created_at', { ascending: true });

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      res.json({
        messages: (data || []).map((r) => ({
          id: r.id,
          threadUserId: r.thread_user_id,
          threadUserName: r.sender_name,
          senderRole: r.sender_role,
          senderName: r.sender_name,
          text: r.text || '',
          imageUrl: r.image_url || undefined,
          createdAt: r.created_at,
        })),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to fetch thread messages',
      });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Malika Project server running on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
