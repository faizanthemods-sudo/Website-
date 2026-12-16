import QRCode from 'qrcode';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getTeamDownline, maskPhone } from '../lib/store';
import type { AppDatabase, ScreenPreferences, User } from '../types';
import {
  DashPngIcon,
  NavPngIcon,
  PakistanBadge,
  RoyalSvg,
  TeamPngIcon,
  type TeamPngIconKey,
} from './RoyalIcons';
import { ShareEarnPosterModal } from './ShareEarnPosterModal';
import { showToast } from './ToastPortal';

interface TeamPageProps {
  db: AppDatabase;
  currentUser: User;
  screenPrefs: ScreenPreferences;
}

const TIER_META: Record<
  1 | 2 | 3,
  {
    shortTitle: string;
    title: string;
    subtitle: string;
    icon: TeamPngIconKey;
    accentText: string;
  }
> = {
  1: {
    shortTitle: 'Level 1',
    title: 'Level 1 Team',
    subtitle: 'Direct Invites',
    icon: 'tier1',
    accentText: 'text-[#FDE68A]',
  },
  2: {
    shortTitle: 'Level 2',
    title: 'Level 2 Team',
    subtitle: '2nd Tier',
    icon: 'tier2',
    accentText: 'text-purple-200',
  },
  3: {
    shortTitle: 'Level 3',
    title: 'Level 3 Team',
    subtitle: '3rd Tier',
    icon: 'tier3',
    accentText: 'text-cyan-200',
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
  const [showSharePosterModal, setShowSharePosterModal] = useState(false);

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
      width: 240,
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
      // Ignore fallback error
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
        message: 'Share your invite link with friends to earn 3-level commissions.',
      });
      if (linkCopiedTimerRef.current) window.clearTimeout(linkCopiedTimerRef.current);
      linkCopiedTimerRef.current = window.setTimeout(() => setCopiedLink(false), 2000);
    } else {
      setCopiedCode(true);
      showToast({
        type: 'success',
        title: 'Invite Code Copied',
        message: `Invite code ${value} copied.`,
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
    }, 350);
  };

  const getMemberOwnTeamCount = (member: User): number => {
    const info = getTeamDownline(db, member);
    return info.level1.length + info.level2.length + info.level3.length;
  };

  const getMemberPlans = (member: User) =>
    db.userPlans.filter((up) => up.userId === member.id);

  const activeTierMeta = TIER_META[activeLevel];
  const selectedMemberPlans = selectedMember ? getMemberPlans(selectedMember) : [];

  return (
    <div className="space-y-4 sm:space-y-5 pb-8">
      {/* 1. Compact Personal Commission & Invite Card (Shows Name, Commission & Invite Tools Clearly) */}
      <section
        className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
      >
        <div className="neon-border-inner royal-glow-panel p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#581C87] to-[#24084A] border border-[#FDE68A]/50 flex items-center justify-center shrink-0">
                <TeamPngIcon name="invite" alt="My Team" className="w-9 h-9" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="font-display font-bold text-base sm:text-lg text-white truncate">
                    {currentUser.name}
                  </h1>
                  <PakistanBadge />
                </div>
                <p className="text-xs text-purple-200/85 truncate mt-0.5">
                  3-Tier Guild Network · L1 {levelRates[1]}% · L2 {levelRates[2]}% · L3 {levelRates[3]}%
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#160430] border border-[#FDE68A]/45 px-3.5 py-2 flex items-center justify-between sm:justify-end gap-3 shrink-0">
              <TeamPngIcon name="commission" alt="Your Commission" className="w-8 h-8 shrink-0" />
              <div className="text-right min-w-0">
                <span className="block text-[10px] uppercase tracking-wider text-purple-200/80">
                  Your Commission
                </span>
                <span className="font-mono font-extrabold text-sm sm:text-base text-[#FDE68A] tabular-nums">
                  Rs. {currentUser.referralCommissionEarned.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* Invite Code + Copy Link + QR Actions (Clean Non-Overlapping Row) */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-5 rounded-xl bg-[#180534]/90 border border-[#FDE68A]/35 px-3 py-2 flex items-center justify-between gap-2 min-w-0">
              <div className="min-w-0">
                <span className="block text-[10px] text-purple-200/75">Invite Code</span>
                <span className="font-mono font-bold text-sm text-[#FDE68A] truncate block">
                  {currentUser.referralCode}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(currentUser.referralCode, 'code')}
                className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-[#FDE68A]/35 text-[11px] font-bold text-white shrink-0 cursor-pointer"
              >
                {copiedCode ? 'Copied' : 'Copy'}
              </button>
            </div>

            <div className="sm:col-span-4 grid grid-cols-2 sm:contents gap-2">
              <button
                type="button"
                onClick={() => handleCopy(referralLink, 'link')}
                className="sm:col-span-4 min-h-[44px] px-2 sm:px-3 py-2 rounded-xl royal-sheen-btn royal-btn-gold text-[11px] min-[375px]:text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <RoyalSvg kind={copiedLink ? 'check' : 'copy'} className="w-3.5 h-3.5 shrink-0" />
                <span>{copiedLink ? 'Copied!' : 'Copy Invite Link'}</span>
              </button>

              <button
                type="button"
                onClick={handleToggleQr}
                disabled={qrLoading}
                className="sm:col-span-3 min-h-[44px] px-2 sm:px-3 py-2 rounded-xl royal-btn-glow text-[11px] min-[375px]:text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <TeamPngIcon name="qr" alt="QR" glow={false} className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                <span>{showQr ? 'Hide QR' : 'QR Code'}</span>
              </button>
            </div>
          </div>

          {/* Share & Earn 1-Click WhatsApp Poster CTA inside Refer Page */}
          <div className="rounded-2xl bg-gradient-to-r from-[#2D0959] via-[#1C063B] to-[#0A3027] border border-[#FDE68A]/45 p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 border border-[#FDE68A]/60 flex items-center justify-center shrink-0">
                <RoyalSvg kind="whatsapp" className="w-5 h-5 text-white" />
              </span>
              <div className="min-w-0">
                <p className="font-display font-bold text-xs sm:text-sm text-[#FDE68A] truncate">
                  Share &amp; Earn · 1-Click VIP Poster
                </p>
                <p className="text-[11px] text-purple-100/85 truncate">
                  Generate your QR invite poster &amp; ready Urdu/English message
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowSharePosterModal(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl royal-btn-gold text-xs font-extrabold whitespace-nowrap cursor-pointer shrink-0 shadow-md"
            >
              Create Share Poster →
            </button>
          </div>

          {showQr && (
            <div className="rounded-2xl bg-[#16042E] border border-[#FDE68A]/45 p-4 flex flex-col items-center justify-center text-center page-enter">
              <div className="p-2 rounded-xl bg-white border-2 border-[#FDE68A]">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt="Referral QR" className="w-36 h-36 rounded" />
                ) : (
                  <div className="w-36 h-36 bg-[#2B0C57] flex items-center justify-center text-xs">
                    Loading...
                  </div>
                )}
              </div>
              <p className="text-xs font-semibold text-[#FDE68A] mt-2">
                Scan to join under {currentUser.name}
              </p>
            </div>
          )}
        </div>
      </section>

      <ShareEarnPosterModal
        isOpen={showSharePosterModal}
        db={db}
        currentUser={currentUser}
        onClose={() => setShowSharePosterModal(false)}
      />

      {/* 2. Clean 4-Metric Strip — Zero Overflow / Text Cutoff */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
        <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-2.5 sm:p-3.5 flex items-center gap-2 sm:gap-2.5 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#2D0B5C]/90 border border-[#FDE68A]/40 flex items-center justify-center shrink-0">
            <NavPngIcon name="team" alt="Members" className="w-6 h-6 sm:w-7 sm:h-7" active />
          </div>
          <div className="min-w-0 flex-1">
            <span className="block text-[10.5px] sm:text-[11px] text-purple-200/80 leading-tight truncate">
              Team Members
            </span>
            <span className="font-mono font-bold text-sm sm:text-lg text-white tabular-nums block mt-0.5 truncate">
              {totalMembers}
            </span>
          </div>
        </div>

        <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-2.5 sm:p-3.5 flex items-center gap-2 sm:gap-2.5 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#2D0B5C]/90 border border-emerald-400/40 flex items-center justify-center shrink-0">
            <DashPngIcon name="recharge" alt="Deposited" className="w-6 h-6 sm:w-7 sm:h-7" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="block text-[10.5px] sm:text-[11px] text-purple-200/80 leading-tight truncate">
              Total Deposited
            </span>
            <span className="font-mono font-bold text-sm sm:text-lg text-emerald-300 tabular-nums block mt-0.5 truncate">
              {downline.totalDepositedMembers} / {totalMembers}
            </span>
          </div>
        </div>

        <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-2.5 sm:p-3.5 flex items-center gap-2 sm:gap-2.5 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#2D0B5C]/90 border border-[#FDE68A]/45 flex items-center justify-center shrink-0">
            <DashPngIcon name="reactor" alt="Team Volume" className="w-6 h-6 sm:w-7 sm:h-7" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="block text-[10.5px] sm:text-[11px] text-purple-200/80 leading-tight truncate">
              Team Volume
            </span>
            <span className="font-mono font-bold text-[13px] sm:text-base text-[#FDE68A] tabular-nums block mt-0.5 truncate">
              Rs. {downline.totalTeamVolume.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-2.5 sm:p-3.5 flex items-center gap-2 sm:gap-2.5 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#2D0B5C]/90 border border-[#FDE68A]/50 flex items-center justify-center shrink-0">
            <TeamPngIcon name="commission" alt="Your Commission" className="w-6 h-6 sm:w-7 sm:h-7" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="block text-[10.5px] sm:text-[11px] text-purple-200/80 leading-tight truncate">
              Your Commission
            </span>
            <span className="font-mono font-bold text-[13px] sm:text-base text-white tabular-nums block mt-0.5 truncate">
              Rs. {currentUser.referralCommissionEarned.toLocaleString()}
            </span>
          </div>
        </div>
      </section>

      {/* 3. Level 1 | Level 2 | Level 3 Tabs Strictly Side-By-Side in ONE Horizontal Row */}
      <section className="grid grid-cols-3 gap-1.5 sm:gap-3" role="tablist" aria-label="Team Levels">
        {([1, 2, 3] as const).map((lvl) => {
          const isSelected = activeLevel === lvl;
          const meta = TIER_META[lvl];
          return (
            <button
              key={lvl}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveLevel(lvl)}
              className={`rounded-2xl p-2 sm:p-3.5 text-center transition-colors cursor-pointer border flex flex-col items-center justify-between gap-1.5 min-w-0 ${
                isSelected
                  ? 'royal-velvet-card border-[#FDE68A]'
                  : 'royal-glow-panel border-[#FDE68A]/25 hover:border-[#FDE68A]/60'
              }`}
            >
              <div className="flex items-center justify-center gap-1 min-w-0">
                <TeamPngIcon
                  name={meta.icon}
                  alt={meta.shortTitle}
                  className="w-5 h-5 sm:w-7 sm:h-7 shrink-0"
                />
                <span className={`font-display font-bold text-[11px] min-[375px]:text-xs sm:text-sm truncate ${meta.accentText}`}>
                  {meta.shortTitle}
                </span>
              </div>

              <div className="w-full space-y-0.5 min-w-0">
                <span className="block text-[9.5px] sm:text-xs font-bold text-emerald-300 tabular-nums truncate">
                  {levelRates[lvl]}% · {levelLists[lvl].length} Users
                </span>
                <span className="block font-mono text-[10px] min-[375px]:text-[11px] sm:text-xs font-bold text-[#FDE68A] tabular-nums truncate">
                  Rs. {levelVolumes[lvl].toLocaleString()}
                </span>
              </div>
            </button>
          );
        })}
      </section>

      {/* 4. Active Level Member Explorer */}
      <section className="royal-glow-panel rounded-2xl border border-[#FDE68A]/35 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#FDE68A]/15">
          <div className="flex items-center gap-2.5 min-w-0">
            <TeamPngIcon name={activeTierMeta.icon} alt={activeTierMeta.title} className="w-7 h-7 shrink-0" />
            <div className="min-w-0">
              <h3 className="font-display font-bold text-sm sm:text-base text-[#FDE68A] truncate">
                {activeTierMeta.title} ({levelLists[activeLevel].length})
              </h3>
              <p className="text-[11px] text-purple-200/80 truncate">
                Tap any member to inspect full investment details
              </p>
            </div>
          </div>

          <span className="font-mono text-xs font-bold text-[#FDE68A] tabular-nums shrink-0">
            Rs. {levelVolumes[activeLevel].toLocaleString()}
          </span>
        </div>

        {levelLists[activeLevel].length === 0 ? (
          <div className="rounded-xl bg-[#180534]/75 border border-[#FDE68A]/20 p-6 text-center space-y-2">
            <p className="text-sm font-display font-bold text-white">
              No members in {activeTierMeta.shortTitle} yet
            </p>
            <p className="text-xs text-purple-200/80">
              Share your invite link above to earn {levelRates[activeLevel]}% commission on{' '}
              {activeTierMeta.shortTitle} deposits.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {levelLists[activeLevel].map((member) => {
              const estCommission = Math.round(
                member.totalInvested * (levelRates[activeLevel] / 100)
              );
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => setSelectedMember(member)}
                  className="w-full py-3 px-3.5 rounded-xl bg-[#180534]/75 hover:bg-[#2A0B57]/85 border border-[#FDE68A]/25 hover:border-[#FDE68A]/60 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#2C0A5C] border border-[#FDE68A]/45 flex items-center justify-center shrink-0">
                      <TeamPngIcon name={activeTierMeta.icon} alt={member.name} className="w-7 h-7" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate">{member.name}</p>
                      <p className="text-[11px] text-purple-200/80 tabular-nums truncate">
                        {maskPhone(member.phone)} · Team: {getMemberOwnTeamCount(member)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 text-right">
                    <div>
                      <span
                        className={`block font-mono text-xs font-bold tabular-nums ${
                          member.totalInvested > 0 ? 'text-emerald-300' : 'text-purple-200/70'
                        }`}
                      >
                        {member.totalInvested > 0
                          ? `Rs. ${member.totalInvested.toLocaleString()}`
                          : 'No Deposit'}
                      </span>
                      <span className="block text-[10px] font-mono text-[#FDE68A] tabular-nums">
                        Est. Comm: Rs. {estCommission.toLocaleString()}
                      </span>
                    </div>
                    <RoyalSvg kind="chevron" className="w-4 h-4 text-[#FDE68A]" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Member Full Profile Modal via Portal */}
      {typeof document !== 'undefined' &&
        selectedMember &&
        createPortal(
          <div
            className="fixed inset-0 z-[9400] bg-[#120328]/90 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
            onClick={() => setSelectedMember(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="neon-border-wrap w-full max-w-md shadow-2xl my-auto page-enter"
            >
              <div className="neon-border-inner overflow-hidden">
                <div className="px-5 py-4 royal-velvet-card text-white flex items-center justify-between border-b border-[#FDE68A]/25">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#1A0538]/85 border border-[#FDE68A]/50 flex items-center justify-center shrink-0">
                      <TeamPngIcon
                        name={activeTierMeta.icon}
                        alt={selectedMember.name}
                        className="w-7 h-7"
                      />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display font-bold text-base text-[#FDE68A] truncate">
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
                    className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                    aria-label="Close member details"
                  >
                    <RoyalSvg kind="close" className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-5 space-y-4 text-sm royal-glow-panel max-h-[75vh] overflow-y-auto">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-[#1B0738]/80 rounded-xl p-3 border border-[#FDE68A]/30">
                      <span className="block text-[11px] text-purple-200/80">Total Invested</span>
                      <span className="font-mono font-bold text-sm text-[#FDE68A] tabular-nums block mt-0.5">
                        Rs. {selectedMember.totalInvested.toLocaleString()}
                      </span>
                    </div>

                    <div className="bg-[#1B0738]/80 rounded-xl p-3 border border-emerald-400/35">
                      <span className="block text-[11px] text-purple-200/80">
                        Est. Commission ({levelRates[activeLevel]}%)
                      </span>
                      <span className="font-mono font-bold text-sm text-emerald-300 tabular-nums block mt-0.5">
                        Rs.{' '}
                        {Math.round(
                          selectedMember.totalInvested * (levelRates[activeLevel] / 100)
                        ).toLocaleString()}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#FDE68A]/25 bg-[#1B0738]/65 divide-y divide-[#FDE68A]/15 text-xs">
                    <div className="flex justify-between px-3.5 py-2.5">
                      <span className="text-purple-200/80">Own Referral Team</span>
                      <span className="font-mono font-semibold text-white tabular-nums">
                        {getMemberOwnTeamCount(selectedMember)} Members
                      </span>
                    </div>
                    <div className="flex justify-between px-3.5 py-2.5">
                      <span className="text-purple-200/80">Own Team Commission</span>
                      <span className="font-mono font-semibold text-[#FDE68A] tabular-nums">
                        Rs. {selectedMember.referralCommissionEarned.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between px-3.5 py-2.5">
                      <span className="text-purple-200/80">Member Profit Earned</span>
                      <span className="font-mono font-semibold text-emerald-300 tabular-nums">
                        Rs. {selectedMember.totalEarned.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between px-3.5 py-2.5">
                      <span className="text-purple-200/80">Join Method</span>
                      <span className="font-semibold text-white">
                        {selectedMember.joinedViaLink ? 'Direct Link' : 'Invite Code'}
                      </span>
                    </div>
                    <div className="flex justify-between px-3.5 py-2.5">
                      <span className="text-purple-200/80">Joined Date</span>
                      <span className="font-mono text-white tabular-nums">
                        {new Date(selectedMember.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>

                  {/* Member's Plan Investments Breakdown */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-[#FDE68A]">
                      Active &amp; Past Plan Investments ({selectedMemberPlans.length})
                    </h4>
                    {selectedMemberPlans.length === 0 ? (
                      <p className="text-xs text-purple-200/75 bg-[#16042E] border border-[#FDE68A]/20 rounded-xl p-3">
                        No plans activated by this member yet.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {selectedMemberPlans.map((up) => (
                          <div
                            key={up.id}
                            className="rounded-xl bg-[#16042E] border border-[#FDE68A]/25 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-white truncate">{up.planName}</p>
                              <p className="text-[10px] text-purple-200/75 tabular-nums">
                                Activated {new Date(up.activatedAt).toLocaleDateString()}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="font-mono font-bold text-[#FDE68A] tabular-nums block">
                                Rs. {up.investedAmount.toLocaleString()}
                              </span>
                              <span
                                className={`text-[10px] font-bold uppercase ${
                                  up.status === 'active'
                                    ? 'text-emerald-300'
                                    : 'text-purple-300/75'
                                }`}
                              >
                                {up.status}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
