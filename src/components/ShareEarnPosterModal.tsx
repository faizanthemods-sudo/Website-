import QRCode from 'qrcode';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { OFFICIAL_LOGO_PATH } from '../lib/assets';
import { getCachedAssetSrc } from '../lib/assetCache';
import type { AppDatabase, User } from '../types';
import { RoyalSvg } from './RoyalIcons';
import { showToast } from './ToastPortal';

export interface ShareEarnPosterModalProps {
  isOpen: boolean;
  db: AppDatabase;
  currentUser: User;
  onClose: () => void;
}

type PosterTheme = 'royal' | 'emerald';
type MessageLang = 'roman' | 'urdu' | 'english';

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient
): void {
  drawRoundedRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokeRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  stroke: string | CanvasGradient,
  lineWidth = 2
): void {
  drawRoundedRectPath(ctx, x, y, w, h, r);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function drawDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  fill: string
): void {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy - size);
  ctx.lineTo(cx + size, cy);
  ctx.lineTo(cx, cy + size);
  ctx.lineTo(cx - size, cy);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const clean = text.trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function loadImageSafe(src: string, useCors = true): Promise<HTMLImageElement | null> {
  const clean = (src || '').trim();
  if (!clean || typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    if (useCors && !clean.startsWith('blob:') && !clean.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.referrerPolicy = 'no-referrer';
    const timeout = window.setTimeout(() => resolve(null), 3500);
    img.onload = () => {
      window.clearTimeout(timeout);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timeout);
      resolve(null);
    };
    img.src = clean;
  });
}

function isImageSafeForCanvasExport(img: HTMLImageElement): boolean {
  try {
    const probe = document.createElement('canvas');
    probe.width = 2;
    probe.height = 2;
    const pctx = probe.getContext('2d');
    if (!pctx) return false;
    pctx.drawImage(img, 0, 0, 2, 2);
    probe.toDataURL('image/png');
    return true;
  } catch {
    return false;
  }
}

export const ShareEarnPosterModal: React.FC<ShareEarnPosterModalProps> = ({
  isOpen,
  db,
  currentUser,
  onClose,
}) => {
  const [theme, setTheme] = useState<PosterTheme>(() =>
    db.settings.discountEnabled ? 'emerald' : 'royal'
  );
  const [lang, setLang] = useState<MessageLang>('roman');
  const [showExactAmounts, setShowExactAmounts] = useState(true);
  const [customMessage, setCustomMessage] = useState('');
  const [isMessageEdited, setIsMessageEdited] = useState(false);
  const [posterUrl, setPosterUrl] = useState('');
  const [isRendering, setIsRendering] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isSharingNative, setIsSharingNative] = useState(false);

  const posterBlobRef = useRef<Blob | null>(null);

  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://malikaproject.com';
  const referralLink = `${origin}/?ref=${currentUser.referralCode}`;

  const activeUserPlans = useMemo(
    () => db.userPlans.filter((up) => up.userId === currentUser.id && up.status === 'active'),
    [db.userPlans, currentUser.id]
  );

  const dailyYield = useMemo(
    () => activeUserPlans.reduce((sum, up) => sum + up.dailyProfit, 0),
    [activeUserPlans]
  );

  const builtPresetMessage = useMemo(() => {
    const platform = db.settings.platformName || 'Malika Project';
    const l1 = db.settings.level1Percent;
    const l2 = db.settings.level2Percent;
    const l3 = db.settings.level3Percent;
    const waBonus = db.settings.whatsappRewardAmount;

    if (lang === 'urdu') {
      const highlightLine =
        dailyYield > 0 && showExactAmounts
          ? `💎 میرا روزانہ آٹو پلان منافع Rs. ${dailyYield.toLocaleString()} جاری ہے!`
          : showExactAmounts
          ? `🎁 جوائن کرنے پر فری Rs. ${waBonus} واٹس ایپ ریوارڈ اور روزانہ 24 گھنٹے آٹو منافع حاصل کریں!`
          : `🎁 روزانہ 24 گھنٹے آٹو منافع اور واٹس ایپ جوائننگ بونس حاصل کریں!`;

      return [
        `👑 *${platform} — روزانہ آن لائن کمائی (پاکستان)*`,
        `السلام علیکم! میں *${currentUser.name}* ہوں۔`,
        highlightLine,
        ``,
        `💰 *3 لیول ٹیم کمیشن:*`,
        `• لیول 1: ${l1}% | لیول 2: ${l2}% | لیول 3: ${l3}%`,
        `🏦 JazzCash اور EasyPaisa کی سہولت دستیاب ہے`,
        ``,
        `🎟️ میرا ریفرل کوڈ: *${currentUser.referralCode}*`,
        `🔗 ابھی میرے لنک سے جوائن کریں:`,
        `${referralLink}`,
      ].join('\n');
    }

    if (lang === 'english') {
      const highlightLine =
        dailyYield > 0 && showExactAmounts
          ? `💎 Earning Rs. ${dailyYield.toLocaleString()} daily automatically with my active plan!`
          : showExactAmounts
          ? `🎁 Claim Rs. ${waBonus} Free WhatsApp Channel Bonus + Automated 24h Plan Profits!`
          : `🎁 Automated 24h Plan Returns + Free Welcome Perks on Signup!`;

      return [
        `👑 *${platform} — Daily PKR Earning Partner Hub*`,
        `Hi, I'm *${currentUser.name}*.`,
        highlightLine,
        ``,
        `🤝 *3-Level Team Commissions:*`,
        `Level 1: ${l1}% · Level 2: ${l2}% · Level 3: ${l3}%`,
        `💳 24h Automated Profit Cycles · JazzCash & EasyPaisa Supported`,
        ``,
        `🎟️ Invite Code: *${currentUser.referralCode}*`,
        `🔗 Join directly via my invite link:`,
        `${referralLink}`,
      ].join('\n');
    }

    // Roman Urdu (default WhatsApp viral message)
    const highlightLine =
      dailyYield > 0 && showExactAmounts
        ? `💎 Meri daily plan income Rs. ${dailyYield.toLocaleString()} har 24 ghantay me auto add ho rahi hai!`
        : showExactAmounts
        ? `🎁 Free Rs. ${waBonus} WhatsApp Channel Bonus + Rozana Auto Profit Plans!`
        : `🎁 Rozana 24 ghantay auto profit plans aur team rewards hasil karein!`;

    return [
      `👑 *${platform} — Rozana Earning Platform (Pakistan)*`,
      `Assalam-o-Alaikum! Main *${currentUser.name}* baat kar raha/rahi hoon.`,
      highlightLine,
      ``,
      `💰 *3-Level Team Commission:*`,
      `• Level 1: ${l1}% | Level 2: ${l2}% | Level 3: ${l3}%`,
      `🏦 JazzCash aur EasyPaisa se fast transaction`,
      ``,
      `🎟️ Mera Invite Code: *${currentUser.referralCode}*`,
      `🔗 Abhi mere link se join karein:`,
      `${referralLink}`,
    ].join('\n');
  }, [
    currentUser.name,
    currentUser.referralCode,
    dailyYield,
    db.settings.level1Percent,
    db.settings.level2Percent,
    db.settings.level3Percent,
    db.settings.platformName,
    db.settings.whatsappRewardAmount,
    lang,
    referralLink,
    showExactAmounts,
  ]);

  useEffect(() => {
    if (!isMessageEdited) {
      setCustomMessage(builtPresetMessage);
    }
  }, [builtPresetMessage, isMessageEdited]);

  const activeMessage = isMessageEdited ? customMessage : builtPresetMessage;

  const generatePosterCanvas = useCallback(async () => {
    if (!isOpen || typeof document === 'undefined') return;
    setIsRendering(true);

    try {
      const W = 1080;
      const H = 1350;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const isEmerald = theme === 'emerald';
      const palette = isEmerald
        ? {
            bgTop: '#031E17',
            bgMid: '#0A3E30',
            bgBot: '#091B17',
            glowA: 'rgba(16, 185, 129, 0.32)',
            glowB: 'rgba(250, 204, 21, 0.24)',
            cardBg: 'rgba(4, 28, 22, 0.90)',
            subCardBg: 'rgba(3, 19, 15, 0.95)',
            gold: '#FDE047',
            goldSoft: '#FEF08A',
            mutedText: '#D1FAE5',
            accentText: '#6EE7B7',
          }
        : {
            bgTop: '#14022B',
            bgMid: '#310B66',
            bgBot: '#0D021E',
            glowA: 'rgba(168, 85, 247, 0.34)',
            glowB: 'rgba(253, 230, 138, 0.24)',
            cardBg: 'rgba(24, 5, 53, 0.90)',
            subCardBg: 'rgba(15, 3, 35, 0.95)',
            gold: '#FDE68A',
            goldSoft: '#FEF3C7',
            mutedText: '#E9D5FF',
            accentText: '#6EE7B7',
          };

      // 1. Luxury Gradient Canvas
      const bgGrad = ctx.createLinearGradient(0, 0, W, H);
      bgGrad.addColorStop(0, palette.bgTop);
      bgGrad.addColorStop(0.5, palette.bgMid);
      bgGrad.addColorStop(1, palette.bgBot);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      // Ambient royal radial halos
      const glowTop = ctx.createRadialGradient(W / 2, 160, 20, W / 2, 160, 560);
      glowTop.addColorStop(0, palette.glowA);
      glowTop.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glowTop;
      ctx.fillRect(0, 0, W, H);

      const glowBot = ctx.createRadialGradient(W - 140, H - 240, 20, W - 140, H - 240, 540);
      glowBot.addColorStop(0, palette.glowB);
      glowBot.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glowBot;
      ctx.fillRect(0, 0, W, H);

      // Subtle diagonal architectural sheen lines
      ctx.save();
      ctx.strokeStyle = 'rgba(253, 230, 138, 0.045)';
      ctx.lineWidth = 2;
      for (let i = -H; i < W + H; i += 90) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i - 420, H);
        ctx.stroke();
      }
      ctx.restore();

      // Double luxury golden border frame + diamond corner accents
      const frameGrad = ctx.createLinearGradient(0, 0, W, H);
      frameGrad.addColorStop(0, '#FEF08A');
      frameGrad.addColorStop(0.5, '#F59E0B');
      frameGrad.addColorStop(1, '#FDE68A');
      strokeRoundedRect(ctx, 28, 28, W - 56, H - 56, 40, frameGrad, 4);
      strokeRoundedRect(ctx, 44, 44, W - 88, H - 88, 30, 'rgba(253, 230, 138, 0.25)', 1.5);
      drawDiamond(ctx, 44, 44, 8, palette.gold);
      drawDiamond(ctx, W - 44, 44, 8, palette.gold);
      drawDiamond(ctx, 44, H - 44, 8, palette.gold);
      drawDiamond(ctx, W - 44, H - 44, 8, palette.gold);

      // Load Logo & Scannable Referral QR Code in parallel
      const logoSrc = getCachedAssetSrc(OFFICIAL_LOGO_PATH);
      const [rawLogoImg, qrDataUrl] = await Promise.all([
        loadImageSafe(logoSrc, true),
        QRCode.toDataURL(referralLink, {
          width: 240,
          margin: 1,
          color: {
            dark: '#190433',
            light: '#FFFFFF',
          },
        }).catch(() => ''),
      ]);
      const safeLogoImg =
        rawLogoImg && isImageSafeForCanvasExport(rawLogoImg) ? rawLogoImg : null;
      const safeQrImg = qrDataUrl ? await loadImageSafe(qrDataUrl, false) : null;

      // 2. Top Brand Header
      const headerY = 78;
      const logoSize = 98;
      const logoX = 76;
      ctx.save();
      ctx.beginPath();
      ctx.arc(logoX + logoSize / 2, headerY + logoSize / 2, logoSize / 2 + 5, 0, Math.PI * 2);
      ctx.fillStyle = frameGrad;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(logoX + logoSize / 2, headerY + logoSize / 2, logoSize / 2, 0, Math.PI * 2);
      ctx.clip();
      if (safeLogoImg) {
        ctx.drawImage(safeLogoImg, logoX, headerY, logoSize, logoSize);
      } else {
        ctx.fillStyle = '#2B0757';
        ctx.fillRect(logoX, headerY, logoSize, logoSize);
        ctx.fillStyle = '#FDE68A';
        ctx.font = 'bold 52px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('M', logoX + logoSize / 2, headerY + logoSize / 2 + 2);
      }
      ctx.restore();

      const platformName = (db.settings.platformName || 'Malika Project').trim();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = palette.gold;
      ctx.font = '800 44px system-ui, -apple-system, sans-serif';
      ctx.fillText(platformName, 198, headerY + 46);

      ctx.fillStyle = palette.mutedText;
      ctx.font = '600 22px system-ui, -apple-system, sans-serif';
      ctx.fillText('Official VIP Earning Hub · Pakistan', 198, headerY + 82);

      // Right Trust Stamp
      fillRoundedRect(ctx, W - 266, headerY + 18, 190, 56, 16, 'rgba(6, 95, 70, 0.92)');
      strokeRoundedRect(ctx, W - 266, headerY + 18, 190, 56, 16, 'rgba(52, 211, 153, 0.72)', 2);
      ctx.fillStyle = '#ECFDF5';
      ctx.font = '800 20px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PKR · OFFICIAL', W - 171, headerY + 53);

      // Hairline divider
      ctx.strokeStyle = 'rgba(253, 230, 138, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(76, 206);
      ctx.lineTo(W - 76, 206);
      ctx.stroke();

      // 3. Invited By / VIP Partner Identity Section
      ctx.textAlign = 'left';
      ctx.fillStyle = palette.goldSoft;
      ctx.font = '700 21px system-ui, -apple-system, sans-serif';
      ctx.fillText('SPECIAL TEAM INVITATION BY', 76, 254);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 54px system-ui, -apple-system, sans-serif';
      const displayNameLines = wrapCanvasText(ctx, currentUser.name || 'Malika Member', W - 400);
      const renderedName = displayNameLines[0] || 'Malika Member';
      ctx.fillText(renderedName, 76, 316);

      ctx.fillStyle = palette.mutedText;
      ctx.font = '600 22px system-ui, -apple-system, sans-serif';
      ctx.fillText('Join my team & earn automated daily profits in PKR', 76, 354);

      // Partner Code box on right
      fillRoundedRect(ctx, W - 310, 250, 234, 86, 20, palette.subCardBg);
      strokeRoundedRect(ctx, W - 310, 250, 234, 86, 20, 'rgba(253, 230, 138, 0.5)', 2);
      ctx.textAlign = 'center';
      ctx.fillStyle = palette.mutedText;
      ctx.font = '600 17px system-ui, -apple-system, sans-serif';
      ctx.fillText('PARTNER CODE', W - 193, 280);
      ctx.fillStyle = palette.gold;
      ctx.font = '800 30px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(currentUser.referralCode, W - 193, 318);

      // 4. Center Earning & Platform Highlights Card (Zero Withdrawal Proofs)
      const cardX = 76;
      const cardY = 386;
      const cardW = W - 152;
      const cardH = 388;

      fillRoundedRect(ctx, cardX, cardY, cardW, cardH, 30, palette.cardBg);
      strokeRoundedRect(ctx, cardX, cardY, cardW, cardH, 30, 'rgba(253, 230, 138, 0.52)', 2.5);

      // Top highlight pill inside center card
      ctx.textAlign = 'left';
      if (dailyYield > 0 && showExactAmounts) {
        fillRoundedRect(ctx, cardX + 36, cardY + 30, 345, 42, 12, 'rgba(250, 204, 21, 0.16)');
        strokeRoundedRect(ctx, cardX + 36, cardY + 30, 345, 42, 12, 'rgba(253, 230, 138, 0.55)', 1.5);
        ctx.fillStyle = palette.gold;
        ctx.font = '800 19px system-ui, -apple-system, sans-serif';
        ctx.fillText('★  ACTIVE DAILY PLAN EARNING', cardX + 54, cardY + 58);

        ctx.fillStyle = palette.gold;
        ctx.font = '900 72px system-ui, -apple-system, sans-serif';
        ctx.fillText(`Rs. ${dailyYield.toLocaleString()} / 24h`, cardX + 36, cardY + 158);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 24px system-ui, -apple-system, sans-serif';
        ctx.fillText(
          `${activeUserPlans.length} Active Royal Plan${activeUserPlans.length === 1 ? '' : 's'} · Automated 24-Hour Income`,
          cardX + 36,
          cardY + 202
        );
      } else {
        fillRoundedRect(ctx, cardX + 36, cardY + 30, 355, 42, 12, 'rgba(16, 185, 129, 0.18)');
        strokeRoundedRect(ctx, cardX + 36, cardY + 30, 355, 42, 12, 'rgba(52, 211, 153, 0.55)', 1.5);
        ctx.fillStyle = palette.accentText;
        ctx.font = '800 19px system-ui, -apple-system, sans-serif';
        ctx.fillText('★  DAILY AUTO EARNING PLATFORM', cardX + 54, cardY + 58);

        ctx.fillStyle = palette.gold;
        ctx.font = '900 64px system-ui, -apple-system, sans-serif';
        ctx.fillText(
          showExactAmounts
            ? `Free Rs. ${db.settings.whatsappRewardAmount} Bonus`
            : 'Daily PKR Auto Income',
          cardX + 36,
          cardY + 154
        );

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 24px system-ui, -apple-system, sans-serif';
        ctx.fillText(
          'Automated 24h Plan Profits · 3-Level Team Commissions · Spin Rewards',
          cardX + 36,
          cardY + 200
        );
      }

      // 3 Benefit Pillars Row inside center card
      const pillarY = cardY + 234;
      const pillarGap = 18;
      const pillarW = (cardW - 72 - pillarGap * 2) / 3;
      const pillarH = 122;

      const pillars = [
        {
          kicker: 'WELCOME PERK',
          title: showExactAmounts
            ? `Rs. ${db.settings.whatsappRewardAmount} Free`
            : 'WhatsApp Bonus',
          color: palette.gold,
        },
        {
          kicker: 'PROFIT CYCLE',
          title: 'Every 24 Hours',
          color: '#FFFFFF',
        },
        {
          kicker: 'PK GATEWAYS',
          title: 'JazzCash · EasyPaisa',
          color: palette.accentText,
        },
      ];

      pillars.forEach((p, idx) => {
        const px = cardX + 36 + idx * (pillarW + pillarGap);
        fillRoundedRect(ctx, px, pillarY, pillarW, pillarH, 18, palette.subCardBg);
        strokeRoundedRect(ctx, px, pillarY, pillarW, pillarH, 18, 'rgba(253, 230, 138, 0.25)', 1.5);

        ctx.textAlign = 'left';
        ctx.fillStyle = palette.mutedText;
        ctx.font = '700 17px system-ui, -apple-system, sans-serif';
        ctx.fillText(p.kicker, px + 20, pillarY + 42);

        ctx.fillStyle = p.color;
        ctx.font = '800 24px system-ui, -apple-system, sans-serif';
        ctx.fillText(p.title, px + 20, pillarY + 86);
      });

      // 5. 3-Level Team Commission Strip
      const tierY = 804;
      const tierGap = 22;
      const tierW = (W - 152 - tierGap * 2) / 3;
      const tiers = [
        { label: 'Level 1 Direct', pct: `${db.settings.level1Percent}%`, highlight: true },
        { label: 'Level 2 Team', pct: `${db.settings.level2Percent}%`, highlight: false },
        { label: 'Level 3 Network', pct: `${db.settings.level3Percent}%`, highlight: false },
      ];

      tiers.forEach((tier, idx) => {
        const tx = 76 + idx * (tierW + tierGap);
        fillRoundedRect(
          ctx,
          tx,
          tierY,
          tierW,
          134,
          24,
          tier.highlight ? 'rgba(250, 204, 21, 0.14)' : palette.cardBg
        );
        strokeRoundedRect(
          ctx,
          tx,
          tierY,
          tierW,
          134,
          24,
          tier.highlight ? palette.gold : 'rgba(253, 230, 138, 0.30)',
          tier.highlight ? 2.5 : 1.5
        );

        ctx.textAlign = 'center';
        ctx.fillStyle = palette.mutedText;
        ctx.font = '700 20px system-ui, -apple-system, sans-serif';
        ctx.fillText(tier.label, tx + tierW / 2, tierY + 46);

        ctx.fillStyle = tier.highlight ? palette.gold : '#FFFFFF';
        ctx.font = '900 48px system-ui, -apple-system, sans-serif';
        ctx.fillText(tier.pct, tx + tierW / 2, tierY + 106);
      });

      // 6. Bottom Gold VIP Invite Ticket with Scannable QR Code + Code + Link
      const ticketY = 970;
      const ticketH = 304;
      const goldTicket = ctx.createLinearGradient(76, ticketY, W - 76, ticketY + ticketH);
      goldTicket.addColorStop(0, '#F59E0B');
      goldTicket.addColorStop(0.5, '#FDE047');
      goldTicket.addColorStop(1, '#EAB308');

      fillRoundedRect(ctx, 76, ticketY, W - 152, ticketH, 30, goldTicket);
      strokeRoundedRect(ctx, 76, ticketY, W - 152, ticketH, 30, '#FEF9C3', 3);

      // Left White-Framed Scannable QR Box
      const qrBoxX = 104;
      const qrBoxY = ticketY + 26;
      const qrBoxSize = 186;
      fillRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 20, '#FFFFFF');
      strokeRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 20, '#1A0536', 3);
      if (safeQrImg) {
        ctx.drawImage(safeQrImg, qrBoxX + 10, qrBoxY + 10, qrBoxSize - 20, qrBoxSize - 20);
      } else {
        ctx.fillStyle = '#190433';
        ctx.font = '800 22px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('JOIN NOW', qrBoxX + qrBoxSize / 2, qrBoxY + qrBoxSize / 2);
      }

      // Dark Invite Code Box next to QR
      const infoX = qrBoxX + qrBoxSize + 24;
      const infoW = W - 104 - infoX;
      fillRoundedRect(ctx, infoX, ticketY + 26, infoW, 110, 20, '#1A0536');
      ctx.textAlign = 'left';
      ctx.fillStyle = '#E9D5FF';
      ctx.font = '700 18px system-ui, -apple-system, sans-serif';
      ctx.fillText('USE INVITE CODE ON SIGNUP', infoX + 24, ticketY + 60);

      ctx.fillStyle = '#FDE047';
      ctx.font = '900 44px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(currentUser.referralCode, infoX + 24, ticketY + 112);

      // Call to action line next to QR
      ctx.fillStyle = '#190433';
      ctx.font = '900 32px system-ui, -apple-system, sans-serif';
      ctx.fillText('Scan QR or Tap Link to Join', infoX, ticketY + 178);

      ctx.fillStyle = '#330A61';
      ctx.font = '700 20px system-ui, -apple-system, sans-serif';
      ctx.fillText(`Team Leader: ${renderedName}`, infoX, ticketY + 210);

      // Referral URL bottom pill inside ticket
      fillRoundedRect(ctx, 104, ticketY + 226, W - 208, 54, 15, 'rgba(25, 4, 51, 0.94)');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 22px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      const linkText = referralLink.length > 56 ? `${referralLink.slice(0, 53)}...` : referralLink;
      ctx.fillText(linkText, W / 2, ticketY + 261);

      try {
        const dataUrl = canvas.toDataURL('image/png');
        setPosterUrl(dataUrl);
        await new Promise<void>((resolve) => {
          canvas.toBlob((blob) => {
            posterBlobRef.current = blob;
            resolve();
          }, 'image/png');
        });
      } catch {
        posterBlobRef.current = null;
      }
    } finally {
      setIsRendering(false);
    }
  }, [
    activeUserPlans.length,
    currentUser.name,
    currentUser.referralCode,
    dailyYield,
    db.settings.level1Percent,
    db.settings.level2Percent,
    db.settings.level3Percent,
    db.settings.platformName,
    db.settings.whatsappRewardAmount,
    isOpen,
    referralLink,
    showExactAmounts,
    theme,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    void generatePosterCanvas();
  }, [isOpen, generatePosterCanvas]);

  if (!isOpen || typeof document === 'undefined') return null;

  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(activeMessage)}`;

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard?.writeText(activeMessage);
      setCopiedMsg(true);
      showToast({
        type: 'success',
        title: 'Message Copied',
        message: 'Ready to paste into WhatsApp Status or Groups.',
      });
      window.setTimeout(() => setCopiedMsg(false), 1800);
    } catch {
      showToast({
        type: 'error',
        title: 'Copy Failed',
        message: 'Please copy the message text manually from the box.',
      });
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard?.writeText(referralLink);
      setCopiedLink(true);
      showToast({
        type: 'success',
        title: 'Referral Link Copied',
        message: referralLink,
      });
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      showToast({
        type: 'error',
        title: 'Copy Failed',
        message: referralLink,
      });
    }
  };

  const handleDownloadPoster = () => {
    if (!posterUrl) return;
    const anchor = document.createElement('a');
    anchor.href = posterUrl;
    anchor.download = `malika-share-${currentUser.referralCode.toLowerCase()}.png`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    showToast({
      type: 'success',
      title: 'Poster Downloaded',
      message: 'Share this PNG poster directly on your WhatsApp Status.',
    });
  };

  const handleOneTapShare = async () => {
    setIsSharingNative(true);
    try {
      try {
        await navigator.clipboard?.writeText(activeMessage);
      } catch {
        // Ignore clipboard errors inside native share flow
      }

      const blob = posterBlobRef.current;
      const nav = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };

      if (blob && typeof File !== 'undefined' && typeof nav.share === 'function') {
        const file = new File([blob], `malika-share-${currentUser.referralCode.toLowerCase()}.png`, {
          type: 'image/png',
        });
        if (typeof nav.canShare === 'function' && nav.canShare({ files: [file] })) {
          await nav.share({
            files: [file],
            title: `${db.settings.platformName} — Share & Earn`,
            text: activeMessage,
          });
          showToast({
            type: 'success',
            title: 'Shared Successfully',
            message: 'Invite message copied & poster shared.',
          });
          return;
        }
      }

      if (typeof nav.share === 'function') {
        await nav.share({
          title: `${db.settings.platformName} — Join via ${currentUser.name}`,
          text: activeMessage,
          url: referralLink,
        });
        showToast({
          type: 'success',
          title: 'Link Shared',
          message: 'Invite message & link shared.',
        });
        return;
      }

      handleDownloadPoster();
      showToast({
        type: 'info',
        title: 'Poster Saved & Message Copied',
        message: 'Now tap Send on WhatsApp to share with your status or groups.',
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      handleDownloadPoster();
    } finally {
      setIsSharingNative(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[8300] bg-black/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Share and Earn WhatsApp Poster Generator"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-3xl border-2 border-[#FDE68A]/70 bg-gradient-to-b from-[#290852] via-[#1B0539] to-[#110224] text-white shadow-2xl page-enter"
      >
        {/* Top Modal Header */}
        <div className="sticky top-0 z-20 px-4 sm:px-6 py-3.5 bg-[#1B0539]/95 backdrop-blur-md border-b border-[#FDE68A]/25 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#FDE68A] truncate">
              Share &amp; Earn · VIP Invite Poster Studio
            </p>
            <h2 className="font-display text-base sm:text-xl font-extrabold text-white truncate">
              WhatsApp Status &amp; Group Share Card
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Share and Earn generator"
            className="min-w-[44px] min-h-[44px] rounded-full bg-white/10 hover:bg-white/20 border border-[#FDE68A]/35 text-white flex items-center justify-center font-bold text-sm cursor-pointer shrink-0 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Two-Column Content */}
        <div className="p-4 sm:p-6 grid lg:grid-cols-12 gap-5 items-start">
          {/* Left: Live Poster Preview */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-purple-200">
                VIP Poster · QR + Code + Link
              </span>
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#110225] border border-[#FDE68A]/25">
                <button
                  type="button"
                  onClick={() => setTheme('royal')}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap transition-colors ${
                    theme === 'royal'
                      ? 'bg-[#FDE68A] text-[#1A0536]'
                      : 'text-purple-200 hover:text-white'
                  }`}
                >
                  Royal Gold
                </button>
                <button
                  type="button"
                  onClick={() => setTheme('emerald')}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap transition-colors ${
                    theme === 'emerald'
                      ? 'bg-emerald-400 text-[#04221A]'
                      : 'text-purple-200 hover:text-white'
                  }`}
                >
                  Emerald VIP
                </button>
              </div>
            </div>

            <div className="rounded-2xl overflow-hidden border border-[#FDE68A]/40 bg-[#100222] shadow-xl aspect-[4/5] flex items-center justify-center relative">
              {posterUrl ? (
                <img
                  src={posterUrl}
                  alt={`${currentUser.name} Share & Earn Poster`}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="text-center p-6 space-y-2">
                  <p className="text-sm font-bold text-[#FDE68A]">Preparing Poster...</p>
                  <p className="text-xs text-purple-200/80">
                    Rendering your name, QR code, and referral link
                  </p>
                </div>
              )}
              {isRendering && (
                <div className="absolute inset-0 bg-black/45 backdrop-blur-[1px] flex items-center justify-center">
                  <span className="px-3.5 py-2 rounded-xl bg-[#1A0536]/95 border border-[#FDE68A]/50 text-xs font-bold text-[#FDE68A]">
                    Updating Poster...
                  </span>
                </div>
              )}
            </div>

            {/* Privacy Option */}
            <div className="flex items-center justify-between gap-2 text-xs pt-1">
              <label className="flex items-center gap-2 cursor-pointer select-none text-purple-100">
                <input
                  type="checkbox"
                  checked={showExactAmounts}
                  onChange={(e) => setShowExactAmounts(e.target.checked)}
                  className="w-4 h-4 accent-amber-400 rounded cursor-pointer"
                />
                <span>Show Daily Plan / Bonus Rs. Amount</span>
              </label>
            </div>
          </div>

          {/* Right: Ready-Made Bilingual Message + 1-Click Share Controls */}
          <div className="lg:col-span-7 space-y-4">
            {/* Summary Info Line */}
            <div className="rounded-2xl border border-[#FDE68A]/25 bg-[#14042B]/85 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-bold text-[#FDE68A]">
                  Your Invite Code &amp; Scannable QR Included
                </span>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-[#FDE68A]/35 text-[11px] font-bold text-white cursor-pointer whitespace-nowrap"
                >
                  {copiedLink ? 'Link Copied!' : 'Copy Link Only'}
                </button>
              </div>
              <p className="font-mono text-[11px] sm:text-xs text-purple-100 break-all">
                {referralLink}
              </p>
              <p className="text-[11px] text-purple-200/80">
                Clean team invite poster with your name, scannable QR, 3-level commission rates, and referral link.
              </p>
            </div>

            {/* Language Selector for Ready-Made Message */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-xs font-bold text-[#FDE68A]">
                  Ready-Made WhatsApp Message
                </label>

                <div className="flex items-center gap-1 p-1 rounded-xl bg-[#110225] border border-[#FDE68A]/25">
                  <button
                    type="button"
                    onClick={() => {
                      setLang('roman');
                      setIsMessageEdited(false);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap transition-colors ${
                      lang === 'roman'
                        ? 'bg-[#FDE68A] text-[#1A0536]'
                        : 'text-purple-200 hover:text-white'
                    }`}
                  >
                    Roman Urdu
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLang('urdu');
                      setIsMessageEdited(false);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap transition-colors ${
                      lang === 'urdu'
                        ? 'bg-[#FDE68A] text-[#1A0536]'
                        : 'text-purple-200 hover:text-white'
                    }`}
                  >
                    اردو (Urdu)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLang('english');
                      setIsMessageEdited(false);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap transition-colors ${
                      lang === 'english'
                        ? 'bg-[#FDE68A] text-[#1A0536]'
                        : 'text-purple-200 hover:text-white'
                    }`}
                  >
                    English
                  </button>
                </div>
              </div>

              <textarea
                value={activeMessage}
                onChange={(e) => {
                  setCustomMessage(e.target.value);
                  setIsMessageEdited(true);
                }}
                rows={8}
                dir={lang === 'urdu' ? 'rtl' : 'ltr'}
                aria-label="Ready-made WhatsApp message"
                className={`w-full rounded-2xl border border-[#FDE68A]/35 bg-[#120329] p-3.5 text-xs sm:text-sm text-white leading-relaxed focus:outline-none focus:border-[#FDE68A] ${
                  lang === 'urdu' ? 'font-urdu text-right' : 'font-sans'
                }`}
              />

              {isMessageEdited && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setIsMessageEdited(false);
                      setCustomMessage(builtPresetMessage);
                    }}
                    className="text-[11px] font-semibold text-[#FDE68A] hover:underline cursor-pointer"
                  >
                    Reset to Default Message
                  </button>
                </div>
              )}
            </div>

            {/* 1-Click Share Action Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={isRendering || !posterUrl || isSharingNative}
                onClick={handleOneTapShare}
                className="min-h-[48px] px-4 py-2.5 rounded-2xl royal-btn-gold text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap disabled:opacity-60 shadow-lg"
              >
                <RoyalSvg kind="whatsapp" className="w-4 h-4 shrink-0" />
                <span>{isSharingNative ? 'Opening Share...' : '1-Tap Share Poster + Msg'}</span>
              </button>

              <a
                href={whatsappShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-300/60 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shadow-lg transition-colors"
              >
                <RoyalSvg kind="whatsapp" className="w-4 h-4 shrink-0" />
                <span>Send on WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={handleCopyMessage}
                className="min-h-[46px] px-4 py-2.5 rounded-2xl royal-btn-glow text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <RoyalSvg kind="copy" className="w-4 h-4 shrink-0" />
                <span>{copiedMsg ? 'Message Copied!' : 'Copy Ready Message'}</span>
              </button>

              <button
                type="button"
                disabled={isRendering || !posterUrl}
                onClick={handleDownloadPoster}
                className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 border border-[#FDE68A]/45 text-[#FDE68A] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap disabled:opacity-60 transition-colors"
              >
                <RoyalSvg kind="upload" className="w-4 h-4 shrink-0 rotate-180" />
                <span>Download Poster PNG</span>
              </button>
            </div>

            <p className="text-[11px] text-purple-200/80 leading-relaxed">
              Status Tip: Tap <strong className="text-white">1-Tap Share Poster + Msg</strong> on mobile to send the poster straight to WhatsApp Status or Groups with your message already copied.
            </p>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
