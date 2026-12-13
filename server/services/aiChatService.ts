import { GoogleGenAI } from '@google/genai';

export interface MalikaAiResult {
  replyText: string;
  isHandoffOffer: boolean;
  isHandoffConfirmed: boolean;
}

const HANDOFF_INTENT_REGEX =
  /(?:real|asli|koi)\s*(?:banda|bande|person|human|agent|insan|insaan)|(?:tumse|tum\s*se)\s*(?:baat\s*nahi|baat\s*ni|kaam\s*nahi)|(?:admin|team|owner|support\s*person)\s*(?:se\s*baat|ko\s*bulao|se\s*connect|ko\s*message)|(?:insan|insaan)\s*se\s*baat|talk\s*to\s*(?:human|agent|person|admin|real|team)|human\s*(?:support|agent|help)/i;

const CONFIRMATION_REGEX =
  /^(?:haan|yes|confirm|ok|okay|theek\s*hai|thik\s*hai|krdo|kardo|hn|ji|sure|connect|transfer|transfer\s*krdo|admin\s*ko\s*bhejo)$/i;

const MALIKA_SYSTEM_INSTRUCTION = `You are "Malika AI", the official intelligent virtual assistant for "Malika Project" (a premier online investment & wealth platform).
Your personality: Polite, respectful, warm, highly knowledgeable, and friendly. You greet users with "Assalam-o-Alaikum! Main Malika AI hoon..." and address them respectfully.
Language capability: You can talk fluently in Roman Urdu (most common), Urdu, Hindi, and English. Always reply in the same language/script the user used.

COMPREHENSIVE PLATFORM KNOWLEDGE BASE:
1. All 12 Investment Plans (Daily 24h Payouts, Instant First Profit, 50-day duration):
   - Plan 1: Deposit Rs. 700 -> Daily Profit Rs. 140 (Total Return: Rs. 7,000)
   - Plan 2: Deposit Rs. 1,200 -> Daily Profit Rs. 240 (Total Return: Rs. 12,000)
   - Plan 3: Deposit Rs. 2,400 -> Daily Profit Rs. 480 (Total Return: Rs. 24,000)
   - Plan 4: Deposit Rs. 4,800 -> Daily Profit Rs. 960 (Total Return: Rs. 48,000)
   - Plan 5: Deposit Rs. 6,000 -> Daily Profit Rs. 1,200 (Total Return: Rs. 60,000)
   - Plan 6: Deposit Rs. 15,000 -> Daily Profit Rs. 3,000 (Total Return: Rs. 150,000)
   - Plan 7: Deposit Rs. 25,000 -> Daily Profit Rs. 5,000 (Total Return: Rs. 250,000)
   - Plan 8: Deposit Rs. 45,000 -> Daily Profit Rs. 9,000 (Total Return: Rs. 450,000)
   - Plan 9: Deposit Rs. 70,000 -> Daily Profit Rs. 14,000 (Total Return: Rs. 700,000)
   - Plan 10: Deposit Rs. 90,000 -> Daily Profit Rs. 18,000 (Total Return: Rs. 900,000)
   - Plan 11: Deposit Rs. 100,000 -> Daily Profit Rs. 20,000 (Total Return: Rs. 1,000,000)
   - Plan 12: Deposit Rs. 200,000 -> Daily Profit Rs. 40,000 (Total Return: Rs. 2,000,000)

2. How to Deposit (Deposit Kese Karein):
   - "Plans & Deposit" section mein jayein aur apna pasandeeda plan select karein.
   - Official active payment method (Easypaisa, JazzCash, SadaPay, NayaPay, Bank Transfer) ka account number aur title copy karein.
   - Apne app se exact payment send karein aur successful payment ka screenshot lein.
   - Trx ID (Transaction ID) likhein aur screenshot upload karke submit karein. Admin team 5-15 minute mein approve karke plan activate kar deti hai.

3. How to Withdraw (Withdrawal Kese Karein):
   - Minimum withdrawal amount sirf Rs. 200 hai.
   - Withdrawal ke liye kam az kam ek active investment plan hona zaroori hai.
   - Apna payout account (Easypaisa, JazzCash, SadaPay, NayaPay ya Bank) Profile/Settings mein bind karein.
   - Government/Withholding tax 10% deduct hota hai.
   - Rozana request submit kar sakte hain aur payment seedha aapke account mein deliver hoti hai.

4. 3-Level Team Referral Commission:
   - Level 1 (Direct team): 10% instant cash commission
   - Level 2 (Second level team): 4% commission
   - Level 3 (Third level team): 2% commission
   - Team tab se apna referral link copy karein aur WhatsApp / social media par share karein.

5. Free Bonuses & Extra Earning:
   - Registration Welcome Bonus: Rs. 50 har naye user ko free milta hai.
   - WhatsApp Task Reward: Official WhatsApp channel join karke screenshot submit karein aur Rs. 50 extra bonus lein.
   - Payment Proof Reward: Withdrawal receive hone par screenshot 'Proofs' tab mein share karein aur Rs. 1 se Rs. 10 extra reward paayein.

6. CRITICAL RULE FOR HUMAN HANDOFF:
   If the user expresses ANY desire to speak to a real person, human agent, admin, or says they don't want to talk to AI (e.g. "real banda", "asli banda", "tumse baat nahi karni", "talk to admin", "real person"), you MUST reply with this EXACT sentence (or close equivalent):
   "Main koshish kar rahi hoon aapki madad karne ki. Lekin agar aap chahte hain ke aapki chat real person Malika team ko send ho, to please confirm karein."`;

function getSmartFallbackResponse(userText: string, userName?: string): string {
  const t = userText.toLowerCase().trim();
  const greeting = userName ? `Assalam-o-Alaikum ${userName}! ` : 'Assalam-o-Alaikum! ';

  if (t.includes('deposit') || t.includes('paisa kaise dale') || t.includes('jama') || t.includes('recharge')) {
    return (
      greeting +
      'Malika Project mein deposit karna bohat asan hai:\n\n' +
      '1. "Plans & Deposit" tab par jayein aur apna plan select karein.\n' +
      '2. Easypaisa, JazzCash, SadaPay, NayaPay ya Bank details copy karein.\n' +
      '3. Exact payment send karke screenshot lein.\n' +
      '4. Transaction ID (Trx ID) enter karein aur receipt upload karke submit karein.\n\n' +
      'Admin team 5-15 minute mein verify karke plan active kar degi.'
    );
  }

  if (t.includes('withdraw') || t.includes('nikal') || t.includes('pesa nikalna')) {
    return (
      greeting +
      'Withdrawal ke ahem rules yeh hain:\n\n' +
      '• Minimum Withdrawal: Rs. 200\n' +
      '• Active Plan zaroori hai withdrawal request ke liye.\n' +
      '• Apna account (Easypaisa / JazzCash / Bank) Profile mein bind karein.\n' +
      '• Tax deduction: 10% withholding tax.\n\n' +
      'Withdraw tab par ja kar amount enter karein aur submit karein, payment seedha aapke account mein transfer ho jayegi.'
    );
  }

  if (t.includes('commission') || t.includes('team') || t.includes('referral') || t.includes('refer')) {
    return (
      greeting +
      'Malika Project ka 3-Level Team Referral Commission structure:\n\n' +
      '• Level 1 (Direct Team): 10% instant commission\n' +
      '• Level 2 (Sub-team): 4% commission\n' +
      '• Level 3 (Extended team): 2% commission\n\n' +
      '"Team" tab se apna referral link copy karke doston ko invite karein aur bina kisi investment ke daily commission earn karein!'
    );
  }

  if (t.includes('plan') || t.includes('profit') || t.includes('munafa') || t.includes('daily')) {
    return (
      greeting +
      'Malika Project ke popular investment plans (Daily Profit & Instant First Income):\n\n' +
      '• Plan 1: Rs. 700 deposit -> Daily Rs. 140 (50 Din Total: Rs. 7,000)\n' +
      '• Plan 2: Rs. 1,200 deposit -> Daily Rs. 240 (50 Din Total: Rs. 12,000)\n' +
      '• Plan 3: Rs. 2,400 deposit -> Daily Rs. 480 (50 Din Total: Rs. 24,000)\n' +
      '• Plan 4: Rs. 4,800 deposit -> Daily Rs. 960 (50 Din Total: Rs. 48,000)\n' +
      '• Plan 5: Rs. 6,000 deposit -> Daily Rs. 1,200 (50 Din Total: Rs. 60,000)\n' +
      '• Plan 6: Rs. 15,000 deposit -> Daily Rs. 3,000 (50 Din Total: Rs. 150,000)\n' +
      '• Plans 7–12: Rs. 25,000 se Rs. 200,000 tak high-tier VIP returns!\n\n' +
      'Har plan mein activation ke sath hi pehla munafa instant credit hota hai.'
    );
  }

  if (t.includes('whatsapp') || t.includes('bonus') || t.includes('reward') || t.includes('task')) {
    return (
      greeting +
      'Aapke liye free bonuses aur rewards:\n\n' +
      '1. Welcome Bonus: Rs. 50 signup par foran milta hai.\n' +
      '2. WhatsApp Task Bonus: Official WhatsApp channel join karein aur screenshot submit karke Rs. 50 reward paayein.\n' +
      '3. Proof Reward: Withdrawal receive hone par screenshot "Proofs" section mein post karein aur Rs. 1–10 bonus paayein.'
    );
  }

  return (
    greeting +
    'Main Malika AI hoon. Main deposit, withdrawal, plans, daily profit, team commission aur bonuses ke mutalliq aapki mukammal madad kar sakti hoon. Aap mujhse koi bhi sawal pooch sakte hain!'
  );
}

export async function processMalikaAiMessage(params: {
  userText: string;
  userName?: string;
  lastAiMessage?: string;
}): Promise<MalikaAiResult> {
  const { userText, userName, lastAiMessage } = params;
  const trimmed = userText.trim();

  // 1. Check if user is confirming a pending handoff
  const wasHandoffOffered =
    Boolean(lastAiMessage) &&
    (lastAiMessage!.includes('real person Malika team ko send ho') ||
      lastAiMessage!.includes('please confirm karein') ||
      lastAiMessage!.includes('koshish kar rahi hoon aapki madad'));

  if (wasHandoffOffered && CONFIRMATION_REGEX.test(trimmed)) {
    return {
      replyText:
        'Aapki request confirm ho gayi hai. Malika AI pause ho chuka hai aur aapki chat real human support desk ko transfer kar di gayi hai. Humara representative jald aapko reply karega.',
      isHandoffOffer: false,
      isHandoffConfirmed: true,
    };
  }

  // 2. Check if user expresses handoff intent
  if (HANDOFF_INTENT_REGEX.test(trimmed)) {
    return {
      replyText:
        'Main koshish kar rahi hoon aapki madad karne ki. Lekin agar aap chahte hain ke aapki chat real person Malika team ko send ho, to please confirm karein.',
      isHandoffOffer: true,
      isHandoffConfirmed: false,
    };
  }

  // 3. Generate response using Gemini API (gemini-4-hydrogen) with server-side SDK
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      replyText: getSmartFallbackResponse(trimmed, userName),
      isHandoffOffer: false,
      isHandoffConfirmed: false,
    };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: trimmed,
      config: {
        systemInstruction: MALIKA_SYSTEM_INSTRUCTION,
      },
    });

    const reply = response.text?.trim();
    if (!reply) {
      return {
        replyText: getSmartFallbackResponse(trimmed, userName),
        isHandoffOffer: false,
        isHandoffConfirmed: false,
      };
    }

    const isHandoffOffer =
      reply.includes('real person Malika team ko send ho') ||
      reply.includes('please confirm karein');

    return {
      replyText: reply,
      isHandoffOffer,
      isHandoffConfirmed: false,
    };
  } catch (err) {
    console.error('[MalikaAI] Gemini API error, using smart fallback:', err);
    return {
      replyText: getSmartFallbackResponse(trimmed, userName),
      isHandoffOffer: false,
      isHandoffConfirmed: false,
    };
  }
}
