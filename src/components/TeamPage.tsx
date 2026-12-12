import { AnimatePresence, motion } from 'motion/react';
import QRCode from 'qrcode';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getTeamDownline, maskPhone } from '../lib/store';
import type { AppDatabase, ScreenPreferences, User } from '../types';
import {
  DashPngIcon,
  NavPngIcon,
  RoyalSvg,
  SectionThumbnailBanner,
  TeamPngIcon,
  type TeamPngIconKey,
} from './RoyalIcons';
import { showToast } from './ToastPortal';

interface TeamPageProps {
  db: AppDatabase;
  currentUser: User;
  screenPrefs: ScreenPreferences;
}

const TIER_META: Record<
  1 | 2 | 3,
  {
    title: string;
    subtitle: string;
    icon: TeamPngIconKey;
    accentText: string;
    accentBorder: string;
  }
> = {
  1: {
    title: 'Level 1 Tier',
    subtitle: 'Direct Royal Guild',
    icon: 'tier1',
    accentText: 'text-[#FDE68A]',
    accentBorder: 'border-[#FDE68A]/55',
  },
  2: {
    title: 'Level 2 Tier',
    subtitle: 'Amethyst Network',
    icon: 'tier2',
    accentText: 'text-purple-200',
    accentBorder: 'border-purple-400/50',
  },
  3: {
    title: 'Level 3 Tier',
    subtitle: 'Diamond Expansion',
    icon: 'tier3',
    accentText: 'text-cyan-200',
    accentBorder: 'border-cyan-300/45',
  },
};

export const TeamPage: React.FC<TeamPageProps> = ({ db, currentUser, screenPrefs }) => {
  const [activeLevel, setActiveLevel] = useState<1 | 2 | 3>(1);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [selectedMember, setSelectedMember] = useState<User | null>(null);

  const qrTimerRef = useRef<number | null>(null);
  const linkCopiedTimerRef = useRef<number | null>(null);
  const codeCopiedTimerRef = useRef<number | null>(null);

  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://malikaproject.com';
  const referralLink = `${origin}/?ref=${currentUser.referralCode}`;

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(referralLink, {
      width: 260,
      margin: 2,
      color: {
        dark: '#2B0854',
        light: '#FFFDF7',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [referralLink]);

  useEffect(() => {
    return () => {
      if (qrTimerRef.current) window.clearTimeout(qrTimerRef.current);
      if (linkCopiedTimerRef.current) window.clearTimeout(linkCopiedTimerRef.current);
      if (codeCopiedTimerRef.current) window.clearTimeout(codeCopiedTimerRef.current);
    };
  }, []);

  const downline = getTeamDownline(db, currentUser);
  const totalMembers =
    downline.level1.length + downline.level2.length + downline.level3.length;

  const levelLists: Record<1 | 2 | 3, User[]> = {
    1: downline.level1,
    2: downline.level2,
    3: downline.level3,
  };

  const levelRates: Record<1 | 2 | 3, number> = {
    1: db.settings.level1Percent,
    2: db.settings.level2Percent,
    3: db.settings.level3Percent,
  };

  const levelVolumes: Record<1 | 2 | 3, number> = {
    1: downline.level1Volume,
    2: downline.level2Volume,
    3: downline.level3Volume,
  };

  const copyToClipboard = (value: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(value).catch(() => {});
      return;
    }
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
      document.execCommand('copy');
    } catch {
      // Ignore clipboard fallback error
    }
    document.body.removeChild(textarea);
  };

  const handleCopy = (value: string, type: 'link' | 'code') => {
    copyToClipboard(value);
    if (type === 'link') {
      setCopiedLink(true);
      showToast({
        type: 'success',
        title: 'Referral Link Copied',
        message: 'Share your private invite link with friends to earn 3-level commissions.',
      });
      if (linkCopiedTimerRef.current) window.clearTimeout(linkCopiedTimerRef.current);
      linkCopiedTimerRef.current = window.setTimeout(() => setCopiedLink(false), 2000);
    } else {
      setCopiedCode(true);
      showToast({
        type: 'success',
        title: 'Invite Code Copied',
        message: `Invite code ${value} copied to clipboard.`,
      });
      if (codeCopiedTimerRef.current) window.clearTimeout(codeCopiedTimerRef.current);
      codeCopiedTimerRef.current = window.setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const handleToggleQr = () => {
    if (qrLoading) return;

    if (showQr) {
      setShowQr(false);
      return;
    }

    setQrLoading(true);
    if (qrTimerRef.current) window.clearTimeout(qrTimerRef.current);
    qrTimerRef.current = window.setTimeout(() => {
      setQrLoading(false);
      setShowQr(true);
    }, 680);
  };

  const getMemberOwnTeamCount = (member: User): number => {
    const info = getTeamDownline(db, member);
    return info.level1.length + info.level2.length + info.level3.length;
  };

  const getMemberActivePlansCount = (member: User): number =>
    db.userPlans.filter((up) => up.userId === member.id && up.status === 'active').length;

  const activeTierMeta = TIER_META[activeLevel];
  const ultraGlow = screenPrefs.glowIntensity === 'ultra';

  return (
    <div className="space-y-7 pb-6">
      <SectionThumbnailBanner
        thumb="team"
        icon="team"
        title="Team & 3-Level Guild Network"
        subtitle="Grow your royal guild and earn instant commissions across 3 referral tiers"
        rightSlot={
          <div className="flex items-center gap-2.5 rounded-2xl bg-[#190535]/85 border border-[#FDE68A]/45 px-3.5 py-2 shadow-lg">
            <TeamPngIcon name="commission" alt="Commission Chest" className="w-9 h-9" />
            <div className="text-right">
              <span className="block text-[10px] uppercase tracking-wider text-purple-200/80">
                Team Bonus
              </span>
              <span className="font-mono font-bold text-sm text-[#FDE68A] tabular-nums">
                Rs. {currentUser.referralCommissionEarned.toLocaleString()}
              </span>
            </div>
          </div>
        }
      />

      {/* Royal Referral & QR Invitation Hub — Full referral link hidden, Copy Link + QR Loader */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
      >
        <div
          className={`neon-border-inner royal-glow-panel p-5 sm:p-7 space-y-6 ${
            ultraGlow ? 'shadow-[0_0_45px_-8px_rgba(245,158,11,0.38)]' : ''
          }`}
        >
          <div className="grid lg:grid-cols-12 gap-6 items-center">
            <div className={`${showQr ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-5`}>
              {/* Hub Heading */}
              <div className="flex items-start gap-4">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#581C87]/80 to-[#24084A]/95 border border-[#FDE68A]/50 flex items-center justify-center shrink-0 shadow-[0_0_24px_-4px_rgba(253,230,138,0.45)]">
                  <TeamPngIcon name="invite" alt="Guild Invitation" className="w-12 h-12" />
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#FDE68A]/90">
                    Royal Guild Recruitment
                  </span>
                  <h2 className="font-display font-bold text-xl sm:text-2xl text-white mt-0.5">
                    Invite Friends & Unlock 3-Tier Rewards
                  </h2>
                  <p className="text-xs sm:text-sm text-purple-200/85 mt-1 leading-relaxed">
                    Tap <strong className="text-[#FDE68A]">Copy Link</strong> to grab your private
                    invitation link or generate your scannable Guild QR Pass below.
                  </p>
                </div>
              </div>

              {/* Invite Code Box + Primary Actions */}
              <div className="grid sm:grid-cols-12 gap-3.5 items-stretch">
                {/* Invite Code Card */}
                <div className="sm:col-span-5 rounded-2xl bg-[#180534]/85 border border-[#FDE68A]/35 px-4 py-3 flex items-center justify-between gap-3 shadow-inner">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#2E0B5E] border border-[#FDE68A]/35 flex items-center justify-center shrink-0">
                      <NavPngIcon name="plans" alt="Invite Code Crest" className="w-7 h-7" active />
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[11px] text-purple-200/80">
                        Your Invite Code
                      </span>
                      <span className="font-mono font-bold text-base text-[#FDE68A] tracking-wider block truncate">
                        {currentUser.referralCode}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(currentUser.referralCode, 'code')}
                    className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-[#FDE68A]/35 text-xs font-bold text-white flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                  >
                    <RoyalSvg kind={copiedCode ? 'check' : 'copy'} className="w-3.5 h-3.5 text-[#FDE68A]" />
                    <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                {/* Primary Copy Link Button (No full URL displayed anywhere) */}
                <div className="sm:col-span-4">
                  <button
                    type="button"
                    onClick={() => handleCopy(referralLink, 'link')}
                    className="w-full h-full min-h-[56px] px-4 py-3 rounded-2xl royal-sheen-btn royal-btn-gold text-sm font-extrabold flex items-center justify-center gap-2.5 cursor-pointer"
                  >
                    <TeamPngIcon
                      name="invite"
                      alt="Copy Invite Link"
                      glow={false}
                      className="w-7 h-7 shrink-0"
                    />
                    <span>{copiedLink ? 'Link Copied!' : 'Copy Link'}</span>
                    <RoyalSvg
                      kind={copiedLink ? 'check' : 'copy'}
                      className="w-4 h-4 shrink-0"
                    />
                  </button>
                </div>

                {/* Show QR Code Button with Loading Animation */}
                <div className="sm:col-span-3">
                  <button
                    type="button"
                    onClick={handleToggleQr}
                    disabled={qrLoading}
                    aria-busy={qrLoading}
                    className={`w-full h-full min-h-[56px] px-4 py-3 rounded-2xl royal-sheen-btn royal-btn-glow text-sm font-bold flex items-center justify-center gap-2.5 cursor-pointer ${
                      qrLoading ? 'opacity-95 cursor-wait ring-2 ring-[#FDE68A]/60' : ''
                    }`}
                  >
                    {qrLoading ? (
                      <>
                        <span
                          className="w-5 h-5 rounded-full border-2 border-[#FDE68A]/30 border-t-[#FDE68A] animate-spin shrink-0"
                          aria-hidden="true"
                        />
                        <span className="text-[#FDE68A] whitespace-nowrap">Loading QR...</span>
                      </>
                    ) : (
                      <>
                        <TeamPngIcon
                          name="qr"
                          alt="QR Pass"
                          glow={false}
                          className="w-7 h-7 shrink-0"
                        />
                        <span className="whitespace-nowrap">
                          {showQr ? 'Hide QR Code' : 'Show QR Code'}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Commission Rates Strip */}
              <div className="grid grid-cols-3 gap-2.5 pt-1">
                {([1, 2, 3] as const).map((lvl) => (
                  <div
                    key={lvl}
                    className="rounded-xl bg-[#190536]/75 border border-[#FDE68A]/25 px-3 py-2 flex items-center gap-2.5"
                  >
                    <TeamPngIcon
                      name={TIER_META[lvl].icon}
                      alt={`Level ${lvl}`}
                      className="w-7 h-7 shrink-0"
                    />
                    <div className="min-w-0">
                      <span className="block text-[10px] text-purple-200/75 truncate">
                        Level {lvl} Rate
                      </span>
                      <span className="font-mono font-bold text-xs sm:text-sm text-emerald-300 tabular-nums">
                        {levelRates[lvl]}% Instant
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Animated QR Code Reveal Showcase */}
            <AnimatePresence>
              {showQr && (
                <motion.div
                  key="guild-qr-pass"
                  initial={{ opacity: 0, scale: 0.92, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.92, y: 8 }}
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                  className="lg:col-span-5 flex flex-col items-center justify-center rounded-2xl bg-gradient-to-b from-[#2B0A59]/90 to-[#16042E]/95 border border-[#FDE68A]/50 p-5 shadow-[0_0_32px_-6px_rgba(253,230,138,0.35)]"
                >
                  <div className="flex items-center gap-2 mb-3">
                    <TeamPngIcon name="qr" alt="Guild QR Pass" className="w-7 h-7" />
                    <span className="font-display font-bold text-sm text-[#FDE68A]">
                      Royal Guild QR Pass
                    </span>
                  </div>

                  <div className="relative p-2.5 rounded-2xl bg-white border-2 border-[#FDE68A] shadow-[0_0_26px_rgba(253,230,138,0.45)]">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt="Guild Referral QR Code"
                        className="w-40 h-40 rounded-lg block"
                      />
                    ) : (
                      <div className="w-40 h-40 rounded-lg bg-[#2B0C57] flex items-center justify-center text-xs text-purple-200">
                        Preparing QR...
                      </div>
                    )}
                  </div>

                  <p className="text-xs font-semibold text-[#FDE68A] mt-3 text-center">
                    Scan to Join Under {currentUser.name}
                  </p>
                  <p className="text-[11px] text-purple-200/75 mt-0.5 text-center">
                    Code: <span className="font-mono text-white">{currentUser.referralCode}</span>
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </motion.section>

      {/* Guild Analytics Strip with Custom PNG Icons */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: 0.05 }}
        className="grid grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4 flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#2D0B5C]/90 border border-[#FDE68A]/40 flex items-center justify-center shrink-0">
            <NavPngIcon name="team" alt="Total Team" className="w-9 h-9" active />
          </div>
          <div className="min-w-0">
            <span className="block text-xs text-purple-200/80 truncate">Total Team Members</span>
            <span className="font-mono font-bold text-xl text-white tabular-nums mt-0.5 block">
              {totalMembers}
            </span>
          </div>
        </div>

        <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4 flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#2D0B5C]/90 border border-emerald-400/40 flex items-center justify-center shrink-0">
            <DashPngIcon name="recharge" alt="Deposited Members" className="w-9 h-9" />
          </div>
          <div className="min-w-0">
            <span className="block text-xs text-purple-200/80 truncate">Deposited Members</span>
            <span className="font-mono font-bold text-xl text-emerald-300 tabular-nums mt-0.5 block">
              {downline.totalDepositedMembers} / {totalMembers}
            </span>
          </div>
        </div>

        <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4 flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#2D0B5C]/90 border border-[#FDE68A]/45 flex items-center justify-center shrink-0">
            <DashPngIcon name="reactor" alt="Team Volume" className="w-9 h-9" />
          </div>
          <div className="min-w-0">
            <span className="block text-xs text-purple-200/80 truncate">Total Team Volume</span>
            <span className="font-mono font-bold text-lg sm:text-xl text-[#FDE68A] tabular-nums mt-0.5 block truncate">
              Rs. {downline.totalTeamVolume.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4 flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#2D0B5C]/90 border border-[#FDE68A]/50 flex items-center justify-center shrink-0">
            <TeamPngIcon name="commission" alt="Your Commission" className="w-9 h-9" />
          </div>
          <div className="min-w-0">
            <span className="block text-xs text-purple-200/80 truncate">Your Commission</span>
            <span className="font-mono font-bold text-lg sm:text-xl text-white tabular-nums mt-0.5 block truncate">
              Rs. {currentUser.referralCommissionEarned.toLocaleString()}
            </span>
          </div>
        </div>
      </motion.section>

      {/* 3-Level Commission Tier Cards */}
      <section className="grid sm:grid-cols-3 gap-4">
        {([1, 2, 3] as const).map((lvl) => {
          const isSelected = activeLevel === lvl;
          const meta = TIER_META[lvl];
          return (
            <div
              key={lvl}
              className={`neon-border-wrap transition-transform duration-200 ${
                isSelected ? 'scale-[1.01]' : ''
              } ${isSelected && screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
            >
              <button
                type="button"
                onClick={() => setActiveLevel(lvl)}
                className={`w-full h-full neon-border-inner p-4 sm:p-5 text-left transition-all cursor-pointer flex flex-col justify-between gap-4 ${
                  isSelected
                    ? 'royal-velvet-card shadow-[0_0_28px_-6px_rgba(253,230,138,0.4)]'
                    : 'royal-glow-panel hover:brightness-110'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-12 h-12 rounded-2xl bg-[#1A0538]/85 border ${meta.accentBorder} flex items-center justify-center shrink-0 shadow-md`}
                    >
                      <TeamPngIcon name={meta.icon} alt={meta.title} className="w-9 h-9" />
                    </div>
                    <div className="min-w-0">
                      <span className={`font-display font-bold text-base block ${meta.accentText}`}>
                        {meta.title}
                      </span>
                      <span className="text-[11px] text-purple-200/80 block truncate">
                        {meta.subtitle}
                      </span>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-bold text-emerald-300 tabular-nums shrink-0">
                    {levelRates[lvl]}%
                  </span>
                </div>

                <div className="flex items-end justify-between border-t border-[#FDE68A]/15 pt-3">
                  <div>
                    <span className="block text-[11px] text-purple-200/75">Members</span>
                    <span className="font-mono text-lg font-bold text-white tabular-nums">
                      {levelLists[lvl].length}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[11px] text-purple-200/75">Tier Volume</span>
                    <span className="font-mono text-sm font-bold text-[#FDE68A] tabular-nums">
                      Rs. {levelVolumes[lvl].toLocaleString()}
                    </span>
                  </div>
                </div>
              </button>
            </div>
          );
        })}
      </section>

      {/* Level Member Explorer */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.08 }}
        className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
      >
        <div className="neon-border-inner royal-glow-panel p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#FDE68A]/20 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#1A0538]/90 border border-[#FDE68A]/45 flex items-center justify-center shrink-0">
                <TeamPngIcon
                  name={activeTierMeta.icon}
                  alt={activeTierMeta.title}
                  className="w-8 h-8"
                />
              </div>
              <div>
                <h3 className="font-display font-bold text-base sm:text-lg text-[#FDE68A]">
                  Level {activeLevel} Members ({levelLists[activeLevel].length})
                </h3>
                <p className="text-xs text-purple-200/80">
                  {activeTierMeta.subtitle} · {levelRates[activeLevel]}% Commission Tier
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#180534]/80 border border-[#FDE68A]/30 px-3.5 py-2 text-xs text-purple-200/90 tabular-nums self-start sm:self-auto">
              Level {activeLevel} Volume:{' '}
              <strong className="font-mono text-[#FDE68A] ml-1">
                Rs. {levelVolumes[activeLevel].toLocaleString()}
              </strong>
            </div>
          </div>

          {levelLists[activeLevel].length === 0 ? (
            <div className="rounded-2xl bg-[#180534]/75 border border-[#FDE68A]/25 p-8 text-center flex flex-col items-center">
              <div className="w-16 h-16 rounded-2xl bg-[#2B0A59]/80 border border-[#FDE68A]/40 flex items-center justify-center mb-3 shadow-[0_0_24px_-4px_rgba(253,230,138,0.35)]">
                <TeamPngIcon name="invite" alt="Invite Members" className="w-11 h-11" />
              </div>
              <p className="text-base font-display font-bold text-white">
                No members in Level {activeLevel} yet
              </p>
              <p className="text-xs sm:text-sm text-purple-200/80 mt-1 max-w-md">
                Copy your invite link or generate your Guild QR Pass to start growing your Level{' '}
                {activeLevel} squad.
              </p>
              <button
                type="button"
                onClick={() => handleCopy(referralLink, 'link')}
                className="mt-4 min-h-[44px] px-5 py-2.5 rounded-xl royal-sheen-btn royal-btn-gold text-xs font-extrabold flex items-center gap-2 cursor-pointer"
              >
                <TeamPngIcon name="invite" alt="Copy Link" glow={false} className="w-5 h-5" />
                <span>{copiedLink ? 'Link Copied!' : 'Copy Link'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {levelLists[activeLevel].map((member) => (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => setSelectedMember(member)}
                  className="w-full min-h-[68px] py-3 px-4 rounded-2xl bg-[#180534]/65 hover:bg-[#2A0B57]/75 border border-[#FDE68A]/20 hover:border-[#FDE68A]/50 flex items-center justify-between gap-3 text-left transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#4C1D95]/85 to-[#24084A] border border-[#FDE68A]/45 flex items-center justify-center shrink-0">
                      <TeamPngIcon
                        name={activeTierMeta.icon}
                        alt={member.name}
                        className="w-8 h-8"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate">{member.name}</p>
                      <p className="text-xs text-purple-200/80 tabular-nums mt-0.5 truncate">
                        {maskPhone(member.phone)} ·{' '}
                        {member.joinedViaLink ? 'Joined via Link' : 'Invite Code'} · Own Team:{' '}
                        {getMemberOwnTeamCount(member)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <span
                        className={`block font-mono text-xs sm:text-sm font-bold tabular-nums ${
                          member.totalInvested > 0 ? 'text-emerald-300' : 'text-purple-200/70'
                        }`}
                      >
                        {member.totalInvested > 0
                          ? `Rs. ${member.totalInvested.toLocaleString()}`
                          : 'Not Invested'}
                      </span>
                      <span className="block text-[11px] text-[#FDE68A]/80">View Profile</span>
                    </div>
                    <RoyalSvg kind="chevron" className="w-4 h-4 text-[#FDE68A]" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </motion.section>

      {/* Member Full Profile Modal via Portal (sits cleanly above Header & BottomNav) */}
      {typeof document !== 'undefined' &&
        selectedMember &&
        createPortal(
          <div className="fixed inset-0 z-[9000] bg-[#120328]/80 backdrop-blur-md flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              className="neon-border-wrap w-full max-w-md shadow-[0_24px_60px_-10px_rgba(10,2,26,0.95)]"
            >
              <div className="neon-border-inner overflow-hidden">
                <div className="px-6 py-4 royal-velvet-card text-white flex items-center justify-between border-b border-[#FDE68A]/25">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-[#1A0538]/85 border border-[#FDE68A]/50 flex items-center justify-center shrink-0">
                      <TeamPngIcon
                        name={activeTierMeta.icon}
                        alt={selectedMember.name}
                        className="w-8 h-8"
                      />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display font-bold text-lg text-[#FDE68A] truncate">
                        {selectedMember.name}
                      </h3>
                      <p className="text-xs text-purple-200 tabular-nums truncate">
                        {maskPhone(selectedMember.phone)} · Code {selectedMember.referralCode}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedMember(null)}
                    className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                    aria-label="Close member details"
                  >
                    <RoyalSvg kind="close" className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-6 space-y-4 text-sm royal-glow-panel">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-[#1B0738]/80 rounded-2xl p-3.5 border border-[#FDE68A]/30 flex items-center gap-2.5">
                      <DashPngIcon name="recharge" alt="Invested" className="w-8 h-8 shrink-0" />
                      <div className="min-w-0">
                        <span className="block text-[11px] text-purple-200/80">Invested</span>
                        <span className="font-mono font-bold text-sm text-[#FDE68A] tabular-nums truncate block">
                          Rs. {selectedMember.totalInvested.toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <div className="bg-[#1B0738]/80 rounded-2xl p-3.5 border border-[#FDE68A]/30 flex items-center gap-2.5">
                      <NavPngIcon name="team" alt="Own Team" className="w-8 h-8 shrink-0" active />
                      <div className="min-w-0">
                        <span className="block text-[11px] text-purple-200/80">Own Team</span>
                        <span className="font-mono font-bold text-sm text-white tabular-nums truncate block">
                          {getMemberOwnTeamCount(selectedMember)} Members
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[#FDE68A]/25 bg-[#1B0738]/65 divide-y divide-[#FDE68A]/15 text-xs">
                    <div className="flex justify-between px-4 py-3">
                      <span className="text-purple-200/80">Deposit Status</span>
                      <span className="font-semibold text-white">
                        {selectedMember.totalInvested > 0 ? 'Deposited & Active' : 'No Deposit Yet'}
                      </span>
                    </div>
                    <div className="flex justify-between px-4 py-3">
                      <span className="text-purple-200/80">Active Plans</span>
                      <span className="font-mono font-semibold text-white tabular-nums">
                        {getMemberActivePlansCount(selectedMember)}
                      </span>
                    </div>
                    <div className="flex justify-between px-4 py-3">
                      <span className="text-purple-200/80">Join Method</span>
                      <span className="font-semibold text-white">
                        {selectedMember.joinedViaLink ? 'Direct Link' : 'Invite Code / Direct'}
                      </span>
                    </div>
                    <div className="flex justify-between px-4 py-3">
                      <span className="text-purple-200/80">Total Profit Earned</span>
                      <span className="font-mono font-semibold text-emerald-300 tabular-nums">
                        Rs. {selectedMember.totalEarned.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between px-4 py-3">
                      <span className="text-purple-200/80">Joined On</span>
                      <span className="font-mono text-white tabular-nums">
                        {new Date(selectedMember.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>,
          document.body
        )}
    </div>
  );
};
