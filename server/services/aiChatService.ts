import { GoogleGenAI } from '@google/genai';
import type { RowDataPacket } from 'mysql2/promise';
import { getDbPool } from '../config/db';
import { mapSettingsRow } from '../models/malikaModel';

export interface AiChatHistoryItem {
  senderRole: 'user' | 'admin' | 'ai';
  senderName: string;
  text: string;
  createdAt: string;
}

export interface MalikaAiResult {
  replyText: string;
  handoffOffer: boolean;
  transferToHuman: boolean;
}

function detectLanguageStyle(text: string): 'urdu_script' | 'roman_urdu' | 'english' {
  if (/[\u0600-\u06FF]/.test(text)) return 'urdu_script';
  const romanWords =
    /\b(kese|kaise|krna|karna|karen|karein|krna|kitna|kitni|hai|hain|hun|hoon|hu|nai|nahi|nhi|kya|kia|ap|aap|mujhe|muje|mera|meri|mere|chahiye|chaye|batao|btao|btayen|banda|bande|insan|madad|paise|paisay|raqam|nikalna|jama|kardo|krdo|theek|thik|haan|han|hn|shukriya|bhai|yaar|yr|kuch|tumsey|tumse|baat)\b/i;
  if (romanWords.test(text)) return 'roman_urdu';
  return 'english';
}

function isHumanTransferRequest(text: string): boolean {
  const t = text.toLowerCase();
  const patterns = [
    /real\s*(person|banda|bande|human|agent|team|admin|support|insan)/i,
    /(also|asl|asli|sahi)\s*(bande|banda|insan|person|admin)/i,
    /\b(bande|insan|human|admin|agent|representative|operator)\b.*(baat|chat|talk|connect|send|bhejo|do|karo|karni|krni)/i,
    /(baat|chat|talk|connect|send|bhejo).*(bande|insan|human|admin|agent|team|malika team|person)/i,
    /(tum|ai|bot).*(baat|chat).*(nai|nahi|nhi|na|mat|no|stop|off)/i,
    /(nai|nahi|nhi).*(tumse|tumsey|ai|bot).*(baat|chat)/i,
    /(talk to|speak to|connect me|transfer to|chat with).*(human|person|admin|agent|team|support)/i,
    /\b(don'?t want ai|no ai|off ai|stop ai|ai off|real support)\b/i,
  ];
  return patterns.some((re) => re.test(t));
}

function isConfirmationMessage(text: string): boolean {
  const cleaned = text
    .toLowerCase()
    .replace(/[!.,?👍✅👌🙏]/g, ' ')
    .trim();
  if (!cleaned) return false;
  const confirmWords =
    /^(ok|okay|okie|haan|han|hn|haa|yes|yup|yeah|confirm|confirmed|krdo|kardo|kar do|kr do|bhej do|bhejdo|send|theek|thik|theek hai|thik hai|ji|ji haan|ji bilkul|sure|please|pls|alright|done)$/i;
  if (confirmWords.test(cleaned)) return true;
  if (
    cleaned.length <= 40 &&
    /\b(confirm|haan|han|hn|ok|yes|krdo|kar do|kardo|bhej do|transfer)\b/i.test(cleaned) &&
    !/\b(no|nahi|nai|nhi|cancel|mat)\b/i.test(cleaned)
  ) {
    return true;
  }
  return false;
}

function wasHandoffOfferedRecently(history: AiChatHistoryItem[]): boolean {
  const lastAiOrAdmin = [...history]
    .reverse()
    .find((m) => m.senderRole === 'ai' || m.senderRole === 'admin');
  if (!lastAiOrAdmin || lastAiOrAdmin.senderRole !== 'ai') return false;
  const txt = lastAiOrAdmin.text.toLowerCase();
  return (
    (txt.includes('confirm') || txt.includes('تصدیق')) &&
    (txt.includes('malika team') || txt.includes('real person') || txt.includes('ملکہ ٹیم'))
  );
}

async function loadLivePlatformContext(userId: string) {
  const pool = getDbPool();
  const [
    [settingsRows],
    [plansRows],
    [methodsRows],
    [userRows],
    [userPlansRows],
  ] = await Promise.all([
    pool.query<RowDataPacket[]>('SELECT * FROM platform_settings WHERE id = 1 LIMIT 1'),
    pool.query<RowDataPacket[]>(
      'SELECT name, price, daily_profit, duration_days, never_expire, first_income_mode FROM investment_plans WHERE is_active = 1 ORDER BY price ASC'
    ),
    pool.query<RowDataPacket[]>(
      'SELECT name, account_number, holder_name, is_available FROM payment_methods ORDER BY created_at DESC'
    ),
    pool.query<RowDataPacket[]>(
      `SELECT u.name, u.phone, u.balance, u.total_invested, u.total_earned, u.total_withdrawn, u.referral_code,
              p.whatsapp_reward_status, p.bound_method_name, p.bound_account_number
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.id = ? LIMIT 1`,
      [userId]
    ),
    pool.query<RowDataPacket[]>(
      "SELECT plan_name, invested_amount, daily_profit, status FROM user_plans WHERE user_id = ? AND status = 'active'",
      [userId]
    ),
  ]);

  const settings = mapSettingsRow(settingsRows[0]);
  const user = userRows[0] || null;
  const availableMethods = methodsRows.filter((m) => Boolean(m.is_available));
  const discountPct = settings.discountEnabled ? Number(settings.discountPercent || 0) : 0;

  const plansSummary = plansRows
    .map((p) => {
      const basePrice = Number(p.price);
      const effectivePrice =
        discountPct > 0 ? Math.max(1, Math.round(basePrice * (1 - discountPct / 100))) : basePrice;
      const daily = Number(p.daily_profit);
      const dur = Boolean(p.never_expire) ? 'Lifetime' : `${Number(p.duration_days)} Days`;
      return `${String(p.name)}: Price Rs.${effectivePrice}${
        discountPct > 0 ? ` (was Rs.${basePrice}, ${discountPct}% OFF)` : ''
      }, Daily Profit Rs.${daily}, Duration ${dur}, First Income ${
        p.first_income_mode === 'after_24h' ? 'After 24h' : 'Instant on approval'
      }`;
    })
    .join('\n');

  const methodsSummary = availableMethods.length
    ? availableMethods
        .map(
          (m) =>
            `${String(m.name)} (Account: ${String(m.account_number)}${
              m.holder_name ? `, Title: ${String(m.holder_name)}` : ''
            })`
        )
        .join(' | ')
    : 'Currently configured inside Plans -> Deposit screen';

  return {
    settings,
    user,
    activeUserPlans: userPlansRows,
    plansSummary,
    methodsSummary,
    discountPct,
  };
}

function buildSmartFallbackReply(
  userMessage: string,
  ctx: Awaited<ReturnType<typeof loadLivePlatformContext>>
): string {
  const lang = detectLanguageStyle(userMessage);
  const t = userMessage.toLowerCase();
  const s = ctx.settings;

  const isDepositQ =
    /deposit|recharge|plan buy|buy plan|jama|invest|paise bhej|screenshot|activate/i.test(t);
  const isWithdrawQ =
    /withdraw|withdrawal|cash out|nikal|payout|fee|tax|bind|account/i.test(t);
  const isTeamQ =
    /team|commission|referral|invite|level|refer|downline/i.test(t);
  const isPlansQ =
    /plan|plans|package|profit|daily|earning|income|discount|offer/i.test(t);
  const isRewardQ =
    /reward|whatsapp|free|promo|code|voucher|proof|bonus/i.test(t);

  if (isDepositQ) {
    if (lang === 'english') {
      return `To make a deposit on ${s.platformName}:
1. Open the "Plans" tab and choose any investment plan (Minimum Deposit: Rs. ${s.minDeposit.toLocaleString()}${
        ctx.discountPct > 0 ? ` — currently ${ctx.discountPct}% OFF!` : ''
      }).
2. Tap "Buy / Deposit", select an available payment method (${ctx.methodsSummary}), and copy the account number.
3. Send the exact plan amount from your Easypaisa/JazzCash/Bank app and save the payment screenshot.
4. Upload that screenshot in the Deposit popup and tap Submit. Once Admin verifies it, your plan activates with instant first profit!`;
    }
    return `${s.platformName} par Deposit karne ka tarika bohat asaan hai:
1. "Plans" tab khol kar apna pasandeeda plan select karein (Minimum Deposit: Rs. ${s.minDeposit.toLocaleString()}${
      ctx.discountPct > 0 ? ` — abhi ${ctx.discountPct}% Discount chal raha hai!` : ''
    }).
2. "Buy / Deposit" par click karein aur available payment method (${ctx.methodsSummary}) select karke account number copy karein.
3. Apne JazzCash/Easypaisa/Bank se exact amount send karein aur payment screenshot le lein.
4. Deposit popup mein screenshot upload karke Submit kar dein. Admin verify karte hi aapka plan active ho jayega aur pehli profit foran mil jayegi!`;
  }

  if (isWithdrawQ) {
    const feeLine =
      s.withdrawalTaxMode === 'pay_first'
        ? `Fee Policy: ${s.withdrawalTaxPercent}% withdrawal fee pehle (${s.taxPaymentMethodName || 'Easypaisa'} ${s.taxPaymentAccountNumber || ''}) par pay karke uska screenshot lagana hota hai, taake poora amount mile.`
        : `Fee Policy: ${s.withdrawalTaxPercent}% tax withdrawal amount se automatically cut hota hai (koi advance fee nahi bhejni).`;

    if (lang === 'english') {
      return `How to Withdraw on ${s.platformName}:
• Minimum Withdrawal: Rs. ${s.minWithdrawal.toLocaleString()} (Requires at least 1 active plan).
• First go to the "Withdraw" page and bind your payout method, Account Holder Name, and Account Number once.
• Enter your withdrawal amount and submit.
• ${
        s.withdrawalTaxMode === 'pay_first'
          ? `Tax Mode: ${s.withdrawalTaxPercent}% tax must be paid first to ${s.taxPaymentMethodName} (${s.taxPaymentAccountNumber}) with screenshot.`
          : `Tax Mode: ${s.withdrawalTaxPercent}% is deducted automatically from your payout amount.`
      }
• Admin processes withdrawals daily, and sharing your payout screenshot in "Proofs" earns an extra Rs. 1–10 bonus!`;
    }
    return `${s.platformName} se Withdrawal karne ka mukammal tarika:
• Minimum Withdrawal: Rs. ${s.minWithdrawal.toLocaleString()} hai (kam az kam 1 active plan zaroori hai).
• Sab se pehle "Withdraw" page par ja kar apna Payout Method, Account Holder Name aur Account Number bind karein.
• Phir amount likh kar Withdraw request submit karein.
• ${feeLine}
• Admin daily payouts approve karte hain, aur payout milne ke baad "Proofs" mein screenshot share karne par Rs. 1–10 extra bonus bhi milta hai!`;
  }

  if (isTeamQ) {
    if (lang === 'english') {
      return `${s.platformName} 3-Level Team Commission Structure:
• Level 1 (Direct Invites): ${s.level1Percent}% instant commission on every deposit
• Level 2 (Friends of Level 1): ${s.level2Percent}% commission
• Level 3 (Tier 3 Members): ${s.level3Percent}% commission
Your personal invite code is ${ctx.user?.referral_code || 'in your Team tab'}. Share your referral link from Home or Team to build your passive income!`;
    }
    return `${s.platformName} ka 3-Level Team Commission bohat shandar hai:
• Level 1 (Direct Members): Har deposit par ${s.level1Percent}% commission
• Level 2 (Unke agay members): ${s.level2Percent}% commission
• Level 3 (Teesra level): ${s.level3Percent}% commission
Aapka invite code "${ctx.user?.referral_code || ''}" Home aur Team page par mojood hai — link share karein aur team bonus kamayein!`;
  }

  if (isPlansQ) {
    const shortPlans = ctx.plansSummary.split('\n').slice(0, 6).join('\n• ');
    if (lang === 'english') {
      return `Here are our active VIP Plans (${ctx.discountPct > 0 ? `${ctx.discountPct}% Special Discount Active!` : 'Daily Automated 24h Returns'}):
• ${shortPlans}
Open the "Plans" tab to view all 12 tiers and activate yours anytime!`;
    }
    return `${s.platformName} ke VIP Investment Plans (${ctx.discountPct > 0 ? `${ctx.discountPct}% Discount Offer ON hai!` : 'Rozana 24 ghante mein auto profit'}):
• ${shortPlans}
Tamam 12 plans dekhne aur activate karne ke liye "Plans" tab open karein!`;
  }

  if (isRewardQ) {
    if (lang === 'english') {
      return `Earn Free Bonuses on ${s.platformName}:
• Welcome Signup Bonus: Rs. ${s.registrationBonus.toLocaleString()}
• WhatsApp Channel Task: Follow our channel and upload a screenshot on the Home dashboard to earn Rs. ${s.whatsappRewardAmount.toLocaleString()}!
• Withdrawal Proof Reward: Post your payout screenshot in "Proofs" for Rs. 1–10 extra reward.
• Promo Codes: Check "More -> Promo Code" to redeem gift codes shared on our WhatsApp channel!`;
    }
    return `${s.platformName} par Free Bonuses kamane ke tarike:
• Signup Welcome Bonus: Rs. ${s.registrationBonus.toLocaleString()}
• WhatsApp Free Reward: Home page par WhatsApp Channel follow karke screenshot upload karein aur Rs. ${s.whatsappRewardAmount.toLocaleString()} hasil karein!
• Withdrawal Proof Bonus: "Proofs" tab mein payout screenshot lagane par Rs. 1–10 milte hain.
• Promo Code: "More -> Promo Code" mein WhatsApp channel ke gift codes laga kar instant bonus payein!`;
  }

  if (lang === 'english') {
    return `Hello ${ctx.user?.name || 'Valued Member'}! I'm Malika AI, your 24/7 assistant for ${s.platformName}.
Your current wallet balance is Rs. ${Number(ctx.user?.balance || 0).toLocaleString()} with ${ctx.activeUserPlans.length} active plan(s).
Ask me anything about deposits, withdrawals, VIP plans, team commissions (${s.level1Percent}%/${s.level2Percent}%/${s.level3Percent}%), WhatsApp rewards (Rs. ${s.whatsappRewardAmount}), or promo codes!`;
  }
  return `Assalam-o-Alaikum ${ctx.user?.name || 'Member'}! Main Malika AI hoon, ${s.platformName} par aapki har madad ke liye 24/7 mojood hoon.
Aapka current wallet balance Rs. ${Number(ctx.user?.balance || 0).toLocaleString()} hai aur ${ctx.activeUserPlans.length} active plan(s) hain.
Aap mujhse Deposit, Withdrawal, Plans, Team Commission (${s.level1Percent}%/${s.level2Percent}%/${s.level3Percent}%), WhatsApp Reward (Rs. ${s.whatsappRewardAmount}), ya Promo Codes ke baray mein kisi bhi zuban mein pooch sakte hain!`;
}

export async function generateMalikaAiReply(params: {
  userId: string;
  userName: string;
  userMessage: string;
  history: AiChatHistoryItem[];
}): Promise<MalikaAiResult> {
  const { userId, userName, userMessage, history } = params;
  const lang = detectLanguageStyle(userMessage);
  const ctx = await loadLivePlatformContext(userId);

  // 1. Check if AI previously offered human handoff and user is now confirming
  if (wasHandoffOfferedRecently(history) && isConfirmationMessage(userMessage)) {
    const replyText =
      lang === 'english'
        ? 'Confirmed! Your chat has been transferred to our real Malika Team support desk. An agent will reply to you right here shortly!'
        : lang === 'urdu_script'
        ? 'جی بالکل! آپ کی چیٹ اب ملکہ ٹیم (ریئل سپورٹ ایجنٹ) کو ٹرانسفر کر دی گئی ہے۔ ہماری ٹیم جلد ہی آپ کو یہاں جواب دے گی!'
        : 'Confirmed! Aapki chat ab hamari real Malika Team (Admin Support) ko transfer kar di gayi hai. Hamari team jald hi aap se yahan baat karegi!';

    return {
      replyText,
      handoffOffer: false,
      transferToHuman: true,
    };
  }

  // 2. Check if user is asking for a real person / rejecting AI
  if (isHumanTransferRequest(userMessage)) {
    const replyText =
      lang === 'english'
        ? 'I am trying my best to help you right away! However, if you want your chat sent to a real person from the Malika Team, please click the Confirm button below or reply "OK / Confirm".'
        : lang === 'urdu_script'
        ? 'میں پوری کوشش کر رہا ہوں آپ کی مدد کرنے کی، لیکن اگر آپ چاہتے ہیں کہ آپ کی چیٹ ملکہ ٹیم کے کسی حقیقی نمائندے کو بھیج دی جائے تو براہِ کرم نیچے Confirm بٹن دبائیں یا "OK / Confirm" لکھ کر بھیجیں۔'
        : 'Main poori koshish kar raha hoon aapki madad karne ki! Lekin agar aap chahte hain ke aapki chat real person (Malika Team) ko send kar di jaye, to please neeche "Confirm" button dabayein ya "ok / confirm" likh kar bhej dein.';

    return {
      replyText,
      handoffOffer: true,
      transferToHuman: false,
    };
  }

  // 3. Call Gemini AI ('gemini-4-hydrogen') with full live platform knowledge + conversation history
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const s = ctx.settings;
      const recentTranscript = history
        .slice(-14)
        .map((m) => {
          const who =
            m.senderRole === 'admin'
              ? 'Malika Team (Human Admin)'
              : m.senderRole === 'ai'
              ? 'Malika AI'
              : `User (${m.senderName})`;
          return `${who}: ${m.text}`;
        })
        .join('\n');

      const systemInstruction = `You are "Malika AI", the warm, super-friendly, smart, and trustworthy official customer support assistant for "${s.platformName}" (a Pakistani investment & rewards web platform).
CRITICAL LANGUAGE RULE:
- Always reply in the EXACT same language & script the user uses (if Roman Urdu, reply in natural polite Roman Urdu; if Urdu script, reply in Urdu; if English, reply in clear friendly English; if another language, match that language).
- Be concise, well-formatted with clean bullet points or numbered steps, and encouraging. Never invent fake rules or account numbers.

LIVE PLATFORM CONFIGURATION:
- Platform Name: ${s.platformName}
- Registration Welcome Bonus: Rs. ${s.registrationBonus}
- Minimum Deposit: Rs. ${s.minDeposit}
- Minimum Withdrawal: Rs. ${s.minWithdrawal}
- Withdrawal Tax/Fee: ${s.withdrawalTaxPercent}% (Mode: ${
        s.withdrawalTaxMode === 'pay_first'
          ? `Pay First — user sends ${s.withdrawalTaxPercent}% fee to ${s.taxPaymentMethodName || 'Easypaisa'} (${s.taxPaymentAccountNumber || ''}, Title: ${s.taxPaymentHolderName || ''}) and uploads tax receipt screenshot`
          : `Deduct From Amount — ${s.withdrawalTaxPercent}% is deducted automatically from withdrawal amount`
      })
- Team Referral Commissions: Level 1 = ${s.level1Percent}%, Level 2 = ${s.level2Percent}%, Level 3 = ${s.level3Percent}%
- Team Leader 24h Target: Rs. ${s.teamLeader24hTarget}
- Free WhatsApp Channel Follow Reward: Rs. ${s.whatsappRewardAmount} (Channel URL: ${s.whatsappChannelUrl}) — user follows channel and uploads screenshot on Home dashboard
- Withdrawal Proof Reward: Rs. 1–10 bonus when sharing payout screenshot in "Proofs" tab
- Promo Codes: Users redeem promo codes inside "More -> Promo Code"
- Discount Offer Status: ${
        s.discountEnabled ? `ACTIVE (${s.discountPercent}% OFF on all plans!)` : 'Not currently active'
      }

ACTIVE PAYMENT METHODS FOR DEPOSITS:
${ctx.methodsSummary}

ACTIVE INVESTMENT PLANS:
${ctx.plansSummary}

CURRENT USER CONTEXT:
- Name: ${ctx.user?.name || userName}
- Wallet Balance: Rs. ${Number(ctx.user?.balance || 0).toLocaleString()}
- Total Invested: Rs. ${Number(ctx.user?.total_invested || 0).toLocaleString()}
- Total Earned: Rs. ${Number(ctx.user?.total_earned || 0).toLocaleString()}
- Total Withdrawn: Rs. ${Number(ctx.user?.total_withdrawn || 0).toLocaleString()}
- Referral Code: ${ctx.user?.referral_code || 'N/A'}
- Active Plans Count: ${ctx.activeUserPlans.length}
- WhatsApp Reward Status: ${ctx.user?.whatsapp_reward_status || 'none'}
- Bound Payout Method: ${
        ctx.user?.bound_method_name
          ? `${ctx.user.bound_method_name} (${ctx.user.bound_account_number})`
          : 'Not bound yet (user binds inside Withdraw tab)'
      }

HOW-TO GUIDES TO EXPLAIN CLEARLY:
- Deposit: Go to Plans tab -> pick plan -> Buy / Deposit -> pick available payment method -> copy account number -> send exact money -> upload receipt screenshot -> submit -> Admin approves & activates plan.
- Withdrawal: Go to Withdraw tab -> bind payout account once -> enter amount -> ${
        s.withdrawalTaxMode === 'pay_first'
          ? 'pay advance tax & upload tax proof -> submit'
          : 'submit (tax auto-deducted)'
      } -> Admin sends payout daily.
- Remember you can read earlier messages from User, Malika AI, AND Malika Team (Admin) in the transcript to give seamless continuity.
- Never include markdown ticks or ask the user to confirm transfer unless they asked for a human.`;

      const prompt = recentTranscript
        ? `Recent conversation history:\n${recentTranscript}\n\nLatest User message: ${userMessage}`
        : `User message: ${userMessage}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
          temperature: 0.55,
          maxOutputTokens: 550,
        },
      });

      const aiText = response.text?.trim();
      if (aiText) {
        return {
          replyText: aiText,
          handoffOffer: false,
          transferToHuman: false,
        };
      }
    } catch (err) {
      console.warn('[Malika AI] Gemini fallback triggered:', err instanceof Error ? err.message : err);
    }
  }

  return {
    replyText: buildSmartFallbackReply(userMessage, ctx),
    handoffOffer: false,
    transferToHuman: false,
  };
}
