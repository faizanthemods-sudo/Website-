import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SPIN_ASSETS } from '../lib/assets';
import { getCachedAssetSrc } from '../lib/assetCache';
import { fetchSpinStatusApi, playSpinWheelApi } from '../lib/api';
import { playSpinJackpotSound, playSpinPegTickSound } from '../lib/sound';
import { hydrateDatabaseFromServer } from '../lib/store';
import type {
  AppDatabase,
  AppTab,
  ScreenPreferences,
  SpinLogItem,
  User,
} from '../types';
import { PakistanBadge, RoyalSvg } from './RoyalIcons';
import { showToast } from './ToastPortal';

interface SpinWheelPageProps {
  db: AppDatabase;
  currentUser: User;
  screenPrefs: ScreenPreferences;
  onUpdateDb: (next: AppDatabase, options?: { skipRemote?: boolean }) => void;
  onNavigate: (tab: AppTab) => void;
  onBack: () => void;
}

const DEFAULT_WHEEL_SLICES = [5, 1000, 50, 3500, 150, 5000, 500, 2000];

const SLICE_PALETTES = [
  { fillStart: '#FDE047', fillEnd: '#CA8A04', text: '#1A052B', sub: '#3B0D66' }, // Gold
  { fillStart: '#6D28D9', fillEnd: '#3B0764', text: '#FEF3C7', sub: '#DDD6FE' }, // Royal Purple
  { fillStart: '#10B981', fillEnd: '#065F46', text: '#FFFFFF', sub: '#D1FAE5' }, // Emerald
  { fillStart: '#E11D48', fillEnd: '#881337', text: '#FFF1F2', sub: '#FECDD3' }, // Ruby
  { fillStart: '#F59E0B', fillEnd: '#92400E', text: '#1C0702', sub: '#451A03' }, // Amber Gold
  { fillStart: '#7E22CE', fillEnd: '#2E1065', text: '#FDE68A', sub: '#E9D5FF' }, // Velvet Violet
  { fillStart: '#0D9488', fillEnd: '#134E4A', text: '#FFFFFF', sub: '#CCFBF1' }, // Teal Gem
  { fillStart: '#B91C1C', fillEnd: '#450A0A', text: '#FEF08A', sub: '#FECACA' }, // Imperial Crimson
];

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function buildWedgePath(
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number
): string {
  const start = polarToCartesian(cx, cy, radius, endAngle);
  const end = polarToCartesian(cx, cy, radius, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}

function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

export const SpinWheelPage: React.FC<SpinWheelPageProps> = ({
  db,
  currentUser,
  screenPrefs,
  onUpdateDb,
  onNavigate,
  onBack,
}) => {
  const isOfferTheme = Boolean(db.settings.discountEnabled);

  const [loading, setLoading] = useState(true);
  const [remainingSpins, setRemainingSpins] = useState(0);
  const [totalEarnedSpins, setTotalEarnedSpins] = useState(0);
  const [usedSpins, setUsedSpins] = useState(0);
  const [selfInvestmentsCount, setSelfInvestmentsCount] = useState(0);
  const [qualifiedL1Count, setQualifiedL1Count] = useState(0);
  const [nextL1Progress, setNextL1Progress] = useState(0);
  const [wheelSlices, setWheelSlices] = useState<number[]>(DEFAULT_WHEEL_SLICES);
  const [history, setHistory] = useState<SpinLogItem[]>([]);

  const [wheelAngle, setWheelAngle] = useState(0);
  const [clapperTilt, setClapperTilt] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [winPopup, setWinPopup] = useState<{
    amount: number;
    remainingSpins: number;
    newBalance: number;
  } | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const wheelAngleRef = useRef(0);
  const animFrameRef = useRef<number | null>(null);
  const clapperTimeoutRef = useRef<number | null>(null);
  const soundEnabledRef = useRef(true);
  soundEnabledRef.current = soundEnabled;

  const loadSpinStatus = useCallback(async () => {
    const res = await fetchSpinStatusApi();
    if (res.ok && res.data) {
      setRemainingSpins(res.data.remainingSpins);
      setTotalEarnedSpins(res.data.totalEarnedSpins);
      setUsedSpins(res.data.usedSpins);
      setSelfInvestmentsCount(res.data.selfInvestmentsCount);
      setQualifiedL1Count(res.data.qualifiedL1Count);
      setNextL1Progress(res.data.nextL1Progress);
      if (Array.isArray(res.data.wheelSlices) && res.data.wheelSlices.length === 8) {
        setWheelSlices(res.data.wheelSlices);
      }
      setHistory(Array.isArray(res.data.history) ? res.data.history : []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadSpinStatus();
    return () => {
      if (animFrameRef.current !== null) {
        window.cancelAnimationFrame(animFrameRef.current);
      }
      if (clapperTimeoutRef.current !== null) {
        window.clearTimeout(clapperTimeoutRef.current);
      }
    };
  }, [loadSpinStatus]);

  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://malikaproject.com';
  const referralLink = `${origin}/?ref=${currentUser.referralCode}`;

  const handleCopyInvite = () => {
    navigator.clipboard?.writeText(referralLink);
    setCopiedInvite(true);
    showToast({
      type: 'success',
      title: 'Referral Link Copied',
      message: 'Share with Level-1 members. Every 2 invested referrals unlock +1 Spin!',
    });
    window.setTimeout(() => setCopiedInvite(false), 1800);
  };

  const triggerSpinAnimation = useCallback(
    (landedIndex: number, rewardAmount: number, nextRemaining: number, nextBalance: number) => {
      const sliceCount = wheelSlices.length || 8;
      const sliceDeg = 360 / sliceCount;

      // Center of slice[landedIndex] at rotation=0 is at (landedIndex * sliceDeg + sliceDeg/2) deg CW from top
      const sliceCenterAtZero = landedIndex * sliceDeg + sliceDeg / 2;
      const jitter = (Math.random() - 0.5) * 14; // keep well inside the 45° slice
      const desiredMod = (360 - sliceCenterAtZero + jitter + 360) % 360;

      const startAngle = wheelAngleRef.current;
      const currentMod = ((startAngle % 360) + 360) % 360;
      const deltaMod = (desiredMod - currentMod + 360) % 360;
      const totalRotation = 7 * 360 + deltaMod;

      const durationMs = 5200;
      const startTime = performance.now();
      let lastPegBucket = Math.floor(startAngle / sliceDeg);

      const step = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        const eased = easeOutQuart(progress);
        const current = startAngle + totalRotation * eased;

        wheelAngleRef.current = current;
        setWheelAngle(current);

        // Detect crossing of any brass peg boundary for tactile needle flick + click sound
        const pegBucket = Math.floor(current / sliceDeg);
        if (pegBucket !== lastPegBucket) {
          lastPegBucket = pegBucket;
          const speedRatio = Math.max(0.25, 1 - progress * 0.72);
          setClapperTilt(-28 * speedRatio - 8);
          if (clapperTimeoutRef.current !== null) {
            window.clearTimeout(clapperTimeoutRef.current);
          }
          clapperTimeoutRef.current = window.setTimeout(() => {
            setClapperTilt(0);
          }, 75);

          if (soundEnabledRef.current) {
            playSpinPegTickSound(speedRatio);
          }
        }

        if (progress < 1) {
          animFrameRef.current = window.requestAnimationFrame(step);
        } else {
          animFrameRef.current = null;
          setIsSpinning(false);
          setClapperTilt(0);
          if (soundEnabledRef.current) {
            playSpinJackpotSound();
          }
          setWinPopup({
            amount: rewardAmount,
            remainingSpins: nextRemaining,
            newBalance: nextBalance,
          });
          void hydrateDatabaseFromServer().then((freshDb) => {
            if (freshDb) onUpdateDb(freshDb, { skipRemote: true });
          });
        }
      };

      animFrameRef.current = window.requestAnimationFrame(step);
    },
    [onUpdateDb, wheelSlices.length]
  );

  const handleSpinNow = async () => {
    if (isSpinning || loading) return;
    if (remainingSpins <= 0) {
      showToast({
        type: 'info',
        title: 'Earn More Spins',
        message: 'Invest in any plan (+1 Spin) or invite 2 invested Level-1 members (+1 Spin).',
      });
      return;
    }

    setIsSpinning(true);
    setWinPopup(null);

    const res = await playSpinWheelApi();
    if (!res.ok || !res.data) {
      setIsSpinning(false);
      showToast({
        type: 'error',
        title: 'Spin Unavailable',
        message: res.error || 'Could not start spin right now.',
      });
      void loadSpinStatus();
      return;
    }

    const d = res.data;
    if (Array.isArray(d.wheelSlices) && d.wheelSlices.length === 8) {
      setWheelSlices(d.wheelSlices);
    }
    setRemainingSpins(d.remainingSpins);
    setTotalEarnedSpins(d.totalEarnedSpins);
    setUsedSpins(d.usedSpins);
    setSelfInvestmentsCount(d.selfInvestmentsCount);
    setQualifiedL1Count(d.qualifiedL1Count);
    setNextL1Progress(d.nextL1Progress);
    setHistory(Array.isArray(d.history) ? d.history : []);

    triggerSpinAnimation(d.landedIndex, d.rewardAmount, d.remainingSpins, d.newBalance);
  };

  const perimeterBulbs = useMemo(() => {
    const count = 24;
    return Array.from({ length: count }, (_, idx) => {
      const deg = (idx * 360) / count;
      const rad = ((deg - 90) * Math.PI) / 180;
      const x = 50 + 47.4 * Math.cos(rad);
      const y = 50 + 47.4 * Math.sin(rad);
      return { idx, x, y, even: idx % 2 === 0 };
    });
  }, []);

  const sliceCount = wheelSlices.length || 8;
  const sliceDeg = 360 / sliceCount;

  return (
    <div className="space-y-4 sm:space-y-5 pb-12 page-enter">
      {/* Top Bar */}
      <div
        className={`rounded-2xl border p-3.5 sm:p-4 flex items-center justify-between gap-3 shadow-lg ${
          isOfferTheme
            ? 'bg-gradient-to-r from-[#0A4032] via-[#062921] to-[#24071A] border-[#FDE047]/45'
            : 'bg-gradient-to-r from-[#2D0A5C] via-[#210747] to-[#160433] border-[#FDE68A]/40'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            disabled={isSpinning}
            className="w-10 h-10 rounded-xl bg-black/30 hover:bg-black/45 border border-[#FDE68A]/45 flex items-center justify-center text-[#FDE68A] cursor-pointer shrink-0 disabled:opacity-50"
            aria-label="Back to Home"
          >
            <RoyalSvg kind="chevron" className="w-5 h-5 rotate-180" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display font-extrabold text-base sm:text-xl text-[#FDE68A] truncate">
                Royal 4D Lucky Spin
              </h1>
              <PakistanBadge />
            </div>
            <p className="text-[11px] sm:text-xs text-purple-200/85 truncate">
              Win instant PKR cash prizes up to Rs. 5,000 straight to your wallet
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSoundEnabled((prev) => !prev)}
          className="px-3 py-2 rounded-xl bg-black/30 hover:bg-black/45 border border-[#FDE68A]/35 text-[11px] font-bold text-[#FDE68A] cursor-pointer shrink-0 whitespace-nowrap"
        >
          {soundEnabled ? '🔊 Sound On' : '🔇 Muted'}
        </button>
      </div>

      {/* Main 4D Studio Stage */}
      <section
        className={`neon-border-wrap shadow-2xl ${
          screenPrefs.neonBorders ? '' : 'neon-border-static'
        }`}
      >
        <div className="neon-border-inner relative overflow-hidden p-4 sm:p-6">
          {/* Generated Photorealistic 4D Podium & Lighting Stage */}
          <img
            src={getCachedAssetSrc(SPIN_ASSETS.podium)}
            alt="Royal 4D Prize Stage"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none select-none"
          />
          <div
            aria-hidden="true"
            className={`absolute inset-0 pointer-events-none ${
              isOfferTheme
                ? 'bg-gradient-to-b from-[#041D17]/80 via-[#05231B]/65 to-[#03120F]/95'
                : 'bg-gradient-to-b from-[#160330]/80 via-[#1E0540]/65 to-[#0D021E]/95'
            }`}
          />

          <div className="relative z-10 flex flex-col items-center space-y-5">
            {/* Top Spin Balance Ribbon */}
            <div className="w-full flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl bg-black/45 border border-[#FDE68A]/45 backdrop-blur-sm">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-[#1B0738] flex items-center justify-center font-black text-lg shadow-md">
                  🎡
                </span>
                <div>
                  <span className="block text-[10px] uppercase tracking-wider text-purple-200/80 font-bold">
                    Available Spins
                  </span>
                  <span className="font-mono font-black text-lg sm:text-xl text-[#FDE68A] tabular-nums leading-none">
                    {loading ? '...' : remainingSpins}
                  </span>
                </div>
              </div>

              <div className="text-right">
                <span className="block text-[10px] uppercase tracking-wider text-purple-200/80 font-bold">
                  Wallet Balance
                </span>
                <span className="font-mono font-extrabold text-sm sm:text-base text-emerald-300 tabular-nums">
                  Rs. {currentUser.balance.toLocaleString()}
                </span>
              </div>
            </div>

            {/* 4D Tilted Wheel Container */}
            <div className="spin-4d-stage relative w-full max-w-[340px] sm:max-w-[390px] pt-5 pb-3 flex flex-col items-center">
              {/* Top 4D Ruby & Gold Clapper Pointer */}
              <div
                style={{
                  transform: `rotate(${clapperTilt}deg)`,
                  transformOrigin: '50% 8px',
                  transition: 'transform 70ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className="relative z-30 -mb-5 drop-shadow-[0_6px_12px_rgba(0,0,0,0.85)] pointer-events-none"
              >
                <svg width="46" height="54" viewBox="0 0 46 54" fill="none">
                  <defs>
                    <linearGradient id="pointerGold" x1="0" y1="0" x2="46" y2="54" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#FEF08A" />
                      <stop offset="50%" stopColor="#F59E0B" />
                      <stop offset="100%" stopColor="#92400E" />
                    </linearGradient>
                    <linearGradient id="pointerRuby" x1="23" y1="10" x2="23" y2="48" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#FB7185" />
                      <stop offset="100%" stopColor="#9F1239" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M23 52L6 16C3.5 10.5 7.5 3 14 3H32C38.5 3 42.5 10.5 40 16L23 52Z"
                    fill="url(#pointerGold)"
                    stroke="#FFFBEB"
                    strokeWidth="2"
                  />
                  <path d="M23 44L12 16C11 13 13 9 16.5 9H29.5C33 9 35 13 34 16L23 44Z" fill="url(#pointerRuby)" />
                  <circle cx="23" cy="14" r="4.5" fill="#FEF3C7" stroke="#B45309" strokeWidth="1.5" />
                </svg>
              </div>

              {/* 3D Pedestal Rim Shadow & Extrusion */}
              <div className="relative w-full aspect-square flex items-center justify-center">
                {/* Ambient Golden Floor Glow */}
                <div
                  aria-hidden="true"
                  className="absolute -bottom-3 w-[82%] h-10 rounded-full bg-amber-400/35 blur-xl pointer-events-none"
                />

                <div className="spin-4d-disc-tilt relative w-full h-full">
                  {/* Extruded 3D Side Skirt for Physical Wheel Depth */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 translate-y-[12px] rounded-full bg-gradient-to-b from-[#78350F] via-[#451A03] to-[#1C0A00] border-2 border-[#D97706]/50 shadow-[0_22px_36px_rgba(0,0,0,0.85)]"
                  />

                  {/* Main Outer 24K Gold Beveled Wheel Housing */}
                  <div className="relative w-full h-full rounded-full p-3.5 sm:p-4 bg-gradient-to-br from-[#FEF08A] via-[#D97706] to-[#78350F] shadow-[inset_0_3px_8px_rgba(255,255,255,0.7),inset_0_-6px_14px_rgba(69,26,3,0.9),0_12px_28px_rgba(0,0,0,0.75)]">
                    {/* 24 Perimeter Chasing LED Bulbs */}
                    {perimeterBulbs.map((b) => (
                      <span
                        key={b.idx}
                        style={{ left: `${b.x}%`, top: `${b.y}%` }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full border border-white/70 ${
                          b.even
                            ? `spin-bulb-even bg-[#FEF9C3] shadow-[0_0_8px_#FDE047]`
                            : `spin-bulb-odd bg-emerald-300 shadow-[0_0_8px_#34D399]`
                        }`}
                      />
                    ))}

                    {/* Rotating Wheel SVG Surface */}
                    <div
                      style={{ transform: `rotate(${wheelAngle}deg)` }}
                      className="relative w-full h-full rounded-full overflow-hidden border-4 border-[#451A03] shadow-[inset_0_0_24px_rgba(0,0,0,0.85)] will-change-transform"
                    >
                      <svg viewBox="0 0 400 400" className="w-full h-full">
                        <defs>
                          {SLICE_PALETTES.map((pal, idx) => (
                            <radialGradient
                              key={`grad-${idx}`}
                              id={`sliceGrad-${idx}`}
                              cx="50%"
                              cy="50%"
                              r="65%"
                            >
                              <stop offset="15%" stopColor={pal.fillStart} />
                              <stop offset="100%" stopColor={pal.fillEnd} />
                            </radialGradient>
                          ))}
                          <radialGradient id="wheelGloss" cx="42%" cy="32%" r="68%">
                            <stop offset="0%" stopColor="rgba(255,255,255,0.28)" />
                            <stop offset="55%" stopColor="rgba(255,255,255,0.03)" />
                            <stop offset="100%" stopColor="rgba(0,0,0,0.32)" />
                          </radialGradient>
                        </defs>

                        {wheelSlices.map((amt, idx) => {
                          const startDeg = idx * sliceDeg;
                          const endDeg = (idx + 1) * sliceDeg;
                          const midDeg = startDeg + sliceDeg / 2;
                          const pal = SLICE_PALETTES[idx % SLICE_PALETTES.length];
                          const pegPos = polarToCartesian(200, 200, 191, startDeg);

                          return (
                            <g key={`slice-${idx}-${amt}`}>
                              <path
                                d={buildWedgePath(200, 200, 198, startDeg, endDeg)}
                                fill={`url(#sliceGrad-${idx % SLICE_PALETTES.length})`}
                                stroke="#FDE68A"
                                strokeWidth="2.2"
                              />
                              {/* Prize Label Oriented Along Radial Center */}
                              <g transform={`rotate(${midDeg} 200 200)`}>
                                <text
                                  x="200"
                                  y="56"
                                  textAnchor="middle"
                                  fill={pal.sub}
                                  fontSize="11"
                                  fontWeight="800"
                                  letterSpacing="0.8"
                                >
                                  PKR
                                </text>
                                <text
                                  x="200"
                                  y="82"
                                  textAnchor="middle"
                                  fill={pal.text}
                                  fontSize={amt >= 1000 ? '20' : '23'}
                                  fontWeight="900"
                                  fontFamily="JetBrains Mono, monospace"
                                >
                                  {amt.toLocaleString()}
                                </text>
                              </g>
                              {/* Metallic Brass Divider Peg */}
                              <circle
                                cx={pegPos.x}
                                cy={pegPos.y}
                                r="5.5"
                                fill="#FEF08A"
                                stroke="#78350F"
                                strokeWidth="2"
                              />
                            </g>
                          );
                        })}

                        {/* Glassy 4D Studio Specular Reflection */}
                        <circle cx="200" cy="200" r="198" fill="url(#wheelGloss)" pointerEvents="none" />
                      </svg>
                    </div>

                    {/* Studio-Generated 3D Gold Crown Centerpiece Hub */}
                    <button
                      type="button"
                      onClick={() => void handleSpinNow()}
                      disabled={isSpinning || loading || remainingSpins <= 0}
                      aria-label="Spin the 4D Lucky Wheel"
                      className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[26%] aspect-square rounded-full p-1 bg-gradient-to-br from-[#FEF9C3] via-[#F59E0B] to-[#78350F] shadow-[0_8px_22px_rgba(0,0,0,0.85),0_0_24px_rgba(250,204,21,0.5)] cursor-pointer disabled:cursor-not-allowed transition-transform active:scale-95 z-20"
                    >
                      <div className="relative w-full h-full rounded-full overflow-hidden border-2 border-[#FEF3C7]/90">
                        <img
                          src={getCachedAssetSrc(SPIN_ASSETS.emblem)}
                          alt="Malika Royal Hub"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent flex items-end justify-center pb-1.5">
                          <span className="font-display font-black text-[10px] sm:text-xs tracking-wider text-[#FEF08A] drop-shadow">
                            {isSpinning ? 'SPIN...' : 'SPIN'}
                          </span>
                        </span>
                      </div>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Primary Spin CTA Button */}
            <div className="w-full max-w-sm space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleSpinNow()}
                disabled={isSpinning || loading || remainingSpins <= 0}
                className={`w-full min-h-[52px] rounded-2xl font-display font-black text-sm sm:text-base tracking-wide flex items-center justify-center gap-2.5 shadow-xl transition-all cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
                  remainingSpins > 0
                    ? 'royal-sheen-btn royal-btn-gold text-[#1B0738] hover:brightness-105 active:scale-[0.98]'
                    : 'bg-white/10 border border-[#FDE68A]/35 text-purple-200'
                }`}
              >
                <span className="text-lg">{isSpinning ? '✨' : remainingSpins > 0 ? '👑' : '🔒'}</span>
                <span>
                  {isSpinning
                    ? 'Spinning 4D Lucky Wheel...'
                    : remainingSpins > 0
                    ? `SPIN NOW (${remainingSpins} Left)`
                    : '0 Spins Available'}
                </span>
              </button>

              {remainingSpins <= 0 && !loading && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('plans')}
                    className="min-h-[44px] px-3 rounded-xl royal-btn-gold text-xs font-extrabold cursor-pointer whitespace-nowrap"
                  >
                    Invest Plan (+1 Spin)
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="min-h-[44px] px-3 rounded-xl royal-btn-glow text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    {copiedInvite ? 'Link Copied ✓' : 'Invite Team (+1 Spin)'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* How to Unlock Spins & Live Eligibility Breakdown */}
      <section className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display font-bold text-sm sm:text-base text-[#FDE68A]">
            How to Earn Lucky Spins
          </h2>
          <span className="text-[11px] font-mono text-purple-200/85 tabular-nums">
            Earned {totalEarnedSpins} · Used {usedSpins}
          </span>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          {/* Self Plan Rule */}
          <div className="rounded-xl bg-black/30 border border-[#FDE68A]/30 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-white">1. Self Plan Investment</span>
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-bold text-emerald-200 whitespace-nowrap">
                +1 Spin / Plan
              </span>
            </div>
            <p className="text-[11.5px] text-purple-200/85 leading-relaxed">
              Every time you activate an investment plan yourself, you unlock <strong>+1 Spin</strong> automatically.
            </p>
            <div className="pt-1 flex items-center justify-between text-xs border-t border-white/10 tabular-nums">
              <span className="text-purple-200/75">Your Invested Plans</span>
              <span className="font-mono font-bold text-[#FDE68A]">
                {selfInvestmentsCount} ({selfInvestmentsCount} Spins)
              </span>
            </div>
          </div>

          {/* Level 1 Referrals Rule */}
          <div className="rounded-xl bg-black/30 border border-[#FDE68A]/30 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-white">2. Level-1 Invested Team</span>
              <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/50 text-[10px] font-bold text-[#FDE68A] whitespace-nowrap">
                +1 Spin / 2 Invites
              </span>
            </div>
            <p className="text-[11.5px] text-purple-200/85 leading-relaxed">
              Invite direct <strong>Level-1</strong> members. Every <strong>2 invested members</strong> unlock <strong>+1 Spin</strong>.
            </p>
            <div className="space-y-1.5 pt-1 border-t border-white/10">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="text-purple-200/75">Invested Level-1</span>
                <span className="font-mono font-bold text-emerald-300">
                  {qualifiedL1Count} ({Math.floor(qualifiedL1Count / 2)} Spins)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    style={{ width: `${nextL1Progress === 1 ? 50 : 0}%` }}
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
                  />
                </div>
                <span className="text-[10.5px] font-mono text-purple-200/80 tabular-nums whitespace-nowrap">
                  {nextL1Progress}/2 toward next
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Recent Spin Rewards History */}
      <section className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display font-bold text-sm sm:text-base text-[#FDE68A]">
            Recent Spin Rewards
          </h2>
          <span className="text-[11px] text-purple-200/75">{history.length} Spins</span>
        </div>

        {history.length === 0 ? (
          <div className="rounded-xl bg-black/25 border border-[#FDE68A]/20 p-5 text-center space-y-1">
            <p className="text-xs font-bold text-white">No spins played yet</p>
            <p className="text-[11px] text-purple-200/75">
              Spin the 4D Lucky Wheel to win instant wallet cash rewards.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {history.map((item) => (
              <div
                key={item.id}
                className="rounded-xl bg-black/30 border border-[#FDE68A]/20 px-3.5 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/45 flex items-center justify-center text-base shrink-0">
                    🪙
                  </span>
                  <div className="min-w-0">
                    <p className="font-display font-bold text-xs sm:text-sm text-white truncate">
                      4D Lucky Spin Prize
                    </p>
                    <p className="text-[10.5px] text-purple-200/75 tabular-nums truncate">
                      {new Date(item.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>
                <span className="font-mono font-extrabold text-sm text-emerald-300 tabular-nums shrink-0">
                  +Rs. {item.rewardAmount.toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Winning 4D Coin Celebration Modal */}
      {winPopup &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9500] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setWinPopup(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Spin Prize Won"
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-sm rounded-3xl border-2 border-[#FDE047] bg-gradient-to-b from-[#3A0D70] via-[#220646] to-[#120329] p-6 text-center shadow-2xl overflow-hidden page-enter"
            >
              {/* Falling Golden Coin Particles */}
              <div aria-hidden="true" className="absolute inset-x-0 top-0 h-44 pointer-events-none overflow-hidden">
                {[-75, -45, -18, 12, 42, 74, -55, 28].map((drift, i) => (
                  <span
                    key={i}
                    style={{
                      left: `${12 + i * 11}%`,
                      animationDelay: `${i * 75}ms`,
                      ['--coin-drift' as string]: `${drift}px`,
                    }}
                    className="spin-coin-particle absolute top-0 text-xl select-none"
                  >
                    🪙
                  </span>
                ))}
              </div>

              <div className="relative z-10 space-y-4">
                <div className="w-20 h-20 rounded-full mx-auto p-1 bg-gradient-to-br from-[#FEF08A] to-[#D97706] shadow-[0_0_28px_rgba(250,204,21,0.55)]">
                  <img
                    src={getCachedAssetSrc(SPIN_ASSETS.emblem)}
                    alt="Prize Medal"
                    className="w-full h-full rounded-full object-cover"
                  />
                </div>

                <div className="space-y-1">
                  <p className="text-[11px] font-black uppercase tracking-widest text-[#FDE68A]">
                    Congratulations!
                  </p>
                  <h2 className="font-display font-black text-3xl text-emerald-300 tabular-nums">
                    +Rs. {winPopup.amount.toLocaleString()}
                  </h2>
                  <p className="text-xs text-purple-100/90">
                    Instant prize credited to your wallet balance.
                  </p>
                </div>

                <div className="rounded-xl bg-black/35 border border-[#FDE68A]/30 px-3.5 py-2.5 flex items-center justify-between text-xs tabular-nums">
                  <span className="text-purple-200/80">Updated Wallet</span>
                  <span className="font-mono font-bold text-[#FDE68A]">
                    Rs. {winPopup.newBalance.toLocaleString()}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setWinPopup(null)}
                  className="w-full min-h-[46px] rounded-xl royal-btn-gold text-sm font-extrabold cursor-pointer shadow-lg"
                >
                  {winPopup.remainingSpins > 0
                    ? `Collect & Spin Again (${winPopup.remainingSpins} Left)`
                    : 'Collect Cash Reward'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
