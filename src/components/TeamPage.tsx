import { motion } from 'motion/react';
import QRCode from 'qrcode';
import React, { useEffect, useState } from 'react';
import { getTeamDownline, maskPhone } from '../lib/store';
import type { AppDatabase, ScreenPreferences, User } from '../types';
import { RoyalSvg, SectionThumbnailBanner } from './RoyalIcons';

interface TeamPageProps {
  db: AppDatabase;
  currentUser: User;
  screenPrefs: ScreenPreferences;
}

export const TeamPage: React.FC<TeamPageProps> = ({ db, currentUser, screenPrefs }) => {
  const [activeLevel, setActiveLevel] = useState<1 | 2 | 3>(1);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showQr, setShowQr] = useState(true);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [selectedMember, setSelectedMember] = useState<User | null>(null);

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

  const handleCopy = (value: string, type: 'link' | 'code') => {
    navigator.clipboard?.writeText(value);
    if (type === 'link') {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } else {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    }
  };

  const getMemberOwnTeamCount = (member: User): number => {
    const info = getTeamDownline(db, member);
    return info.level1.length + info.level2.length + info.level3.length;
  };

  const getMemberActivePlansCount = (member: User): number =>
    db.userPlans.filter((up) => up.userId === member.id && up.status === 'active').length;

  return (
    <div className="space-y-6">
      <SectionThumbnailBanner
        thumb="team"
        icon="team"
        title="Team & 3-Level Guild Network"
        subtitle="Earn instant commissions on plan activations across 3 referral tiers"
      />

      {/* Referral Invite + Live Domain Link + QR Code */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className={`neon-border-wrap ${screenPrefs.neonBorders ? '' : 'neon-border-static'}`}
      >
        <div className="neon-border-inner p-5 sm:p-6 grid lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-8 space-y-4">
            <div>
              <h2 className="font-display font-bold text-lg text-[#FDE68A]">
                Your Official Invitation Link
              </h2>
              <p className="text-xs text-purple-200/80 mt-0.5">
                Live platform domain: {origin}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="flex-1 h-11 px-3.5 rounded-xl bg-[#1B0738]/80 border border-[#FDE68A]/30 flex items-center text-xs font-mono text-white truncate">
                {referralLink}
              </div>
              <button
                type="button"
                onClick={() => handleCopy(referralLink, 'link')}
                className="h-11 px-4 rounded-xl royal-btn-gold text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <RoyalSvg kind={copiedLink ? 'check' : 'copy'} className="w-4 h-4" />
                <span>{copiedLink ? 'Link Copied' : 'Copy Link'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="px-4 py-2 rounded-xl bg-[#1B0738]/70 border border-[#FDE68A]/35 flex items-center gap-3">
                <span className="text-xs text-purple-200">Invite Code:</span>
                <span className="font-mono font-bold text-sm text-[#FDE68A]">
                  {currentUser.referralCode}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(currentUser.referralCode, 'code')}
                  className="text-xs font-semibold text-white underline cursor-pointer"
                >
                  {copiedCode ? 'Copied' : 'Copy'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowQr((prev) => !prev)}
                className="px-4 py-2 rounded-xl royal-btn-glow text-xs font-semibold flex items-center gap-2 cursor-pointer"
              >
                <RoyalSvg kind="qr" className="w-4 h-4" />
                <span>{showQr ? 'Hide QR Code' : 'Show QR Code'}</span>
              </button>
            </div>
          </div>

          {showQr && (
            <div className="lg:col-span-4 flex flex-col items-center justify-center bg-[#1B0738]/75 rounded-2xl border border-[#FDE68A]/30 p-4">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Referral QR Code"
                  className="w-36 h-36 rounded-xl border-2 border-[#FDE68A]/60 bg-white p-1.5"
                />
              ) : (
                <div className="w-36 h-36 rounded-xl bg-[#2B0C57] border border-[#FDE68A]/30 flex items-center justify-center text-xs text-purple-200">
                  Generating QR...
                </div>
              )}
              <span className="text-[11px] font-semibold text-[#FDE68A] mt-2">
                Scan to Join Under {currentUser.name}
              </span>
            </div>
          )}
        </div>
      </motion.section>

      {/* Team Guild Analytics Strip */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: 0.05 }}
        className="grid grid-cols-2 lg:grid-cols-4 gap-3.5"
      >
        <div className="royal-glass-card rounded-2xl p-4">
          <span className="block text-xs text-purple-200/80">Total Team Members</span>
          <span className="font-mono font-bold text-xl text-white tabular-nums mt-0.5 block">
            {totalMembers}
          </span>
        </div>
        <div className="royal-glass-card rounded-2xl p-4">
          <span className="block text-xs text-purple-200/80">Deposited Members</span>
          <span className="font-mono font-bold text-xl text-emerald-300 tabular-nums mt-0.5 block">
            {downline.totalDepositedMembers} / {totalMembers}
          </span>
        </div>
        <div className="royal-glass-card rounded-2xl p-4">
          <span className="block text-xs text-purple-200/80">Total Team Volume</span>
          <span className="font-mono font-bold text-xl text-[#FDE68A] tabular-nums mt-0.5 block">
            Rs. {downline.totalTeamVolume.toLocaleString()}
          </span>
        </div>
        <div className="royal-glass-card rounded-2xl p-4">
          <span className="block text-xs text-purple-200/80">Your Commission</span>
          <span className="font-mono font-bold text-xl text-white tabular-nums mt-0.5 block">
            Rs. {currentUser.referralCommissionEarned.toLocaleString()}
          </span>
        </div>
      </motion.section>

      {/* Tier Breakdown Cards */}
      <section className="grid sm:grid-cols-3 gap-3.5">
        {([1, 2, 3] as const).map((lvl) => (
          <button
            key={lvl}
            type="button"
            onClick={() => setActiveLevel(lvl)}
            className={`rounded-2xl p-4 text-left border transition-all cursor-pointer ${
              activeLevel === lvl
                ? 'royal-velvet-card border-[#FDE68A] ring-2 ring-[#FDE68A]/35'
                : 'royal-glass-card hover:border-[#FDE68A]/60'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-display font-bold text-sm text-[#FDE68A]">
                Level {lvl} Tier
              </span>
              <span className="font-mono text-xs font-bold text-emerald-300 tabular-nums">
                {levelRates[lvl]}% Commission
              </span>
            </div>
            <p className="font-mono text-lg font-bold text-white tabular-nums mt-2">
              {levelLists[lvl].length} Members
            </p>
            <p className="text-xs text-purple-200/80 tabular-nums">
              Volume: Rs. {levelVolumes[lvl].toLocaleString()}
            </p>
          </button>
        ))}
      </section>

      {/* Level Member Explorer */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.08 }}
        className="royal-glass-card rounded-3xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#FDE68A]/20 pb-3">
          <h3 className="font-display font-bold text-base text-[#FDE68A]">
            Level {activeLevel} Members ({levelLists[activeLevel].length})
          </h3>
          <span className="text-xs text-purple-200/85 tabular-nums">
            Level {activeLevel} Investment:{' '}
            <strong className="font-mono text-white">
              Rs. {levelVolumes[activeLevel].toLocaleString()}
            </strong>
          </span>
        </div>

        {levelLists[activeLevel].length === 0 ? (
          <div className="rounded-2xl bg-[#1B0738]/65 border border-[#FDE68A]/20 p-8 text-center">
            <p className="text-sm font-semibold text-white">
              No members in Level {activeLevel} yet
            </p>
            <p className="text-xs text-purple-200/80 mt-1">
              Share your referral link or QR code to grow your Level {activeLevel} network.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#FDE68A]/15">
            {levelLists[activeLevel].map((member) => (
              <button
                key={member.id}
                type="button"
                onClick={() => setSelectedMember(member)}
                className="w-full py-3.5 px-3 flex items-center justify-between gap-3 text-left hover:bg-white/5 rounded-xl transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl royal-purple-gradient border border-[#FDE68A]/45 flex items-center justify-center shrink-0 text-[#FDE68A]">
                    <RoyalSvg kind="user" className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white truncate">{member.name}</p>
                    <p className="text-xs text-purple-200/80 tabular-nums mt-0.5">
                      {maskPhone(member.phone)} ·{' '}
                      {member.joinedViaLink ? 'Joined via Link' : 'Invite Code'} · Team:{' '}
                      {getMemberOwnTeamCount(member)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <span
                      className={`block font-mono text-xs font-bold tabular-nums ${
                        member.totalInvested > 0 ? 'text-emerald-300' : 'text-purple-200/70'
                      }`}
                    >
                      {member.totalInvested > 0
                        ? `Rs. ${member.totalInvested.toLocaleString()}`
                        : 'Not Invested'}
                    </span>
                    <span className="block text-[11px] text-purple-200/70">View Profile</span>
                  </div>
                  <RoyalSvg kind="chevron" className="w-4 h-4 text-[#FDE68A]" />
                </div>
              </button>
            ))}
          </div>
        )}
      </motion.section>

      {/* Member Full Profile Modal (Masked Phone, Activity & Own Team Size) */}
      {selectedMember && (
        <div className="fixed inset-0 z-50 bg-[#140529]/75 backdrop-blur-md flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="royal-glass-card w-full max-w-md rounded-3xl border border-[#FDE68A]/55 overflow-hidden"
          >
            <div className="px-6 py-4 royal-velvet-card text-white flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-lg text-[#FDE68A]">
                  {selectedMember.name}
                </h3>
                <p className="text-xs text-purple-200 tabular-nums">
                  {maskPhone(selectedMember.phone)} · Code {selectedMember.referralCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMember(null)}
                className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center cursor-pointer"
                aria-label="Close member details"
              >
                <RoyalSvg kind="close" className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-[#1B0738]/70 rounded-2xl p-3.5 border border-[#FDE68A]/25">
                  <span className="block text-xs text-purple-200/80">Invested Amount</span>
                  <span className="font-mono font-bold text-base text-[#FDE68A] tabular-nums">
                    Rs. {selectedMember.totalInvested.toLocaleString()}
                  </span>
                </div>
                <div className="bg-[#1B0738]/70 rounded-2xl p-3.5 border border-[#FDE68A]/25">
                  <span className="block text-xs text-purple-200/80">Own Team Size</span>
                  <span className="font-mono font-bold text-base text-white tabular-nums">
                    {getMemberOwnTeamCount(selectedMember)} Members
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-[#FDE68A]/25 bg-[#1B0738]/55 divide-y divide-[#FDE68A]/15 text-xs">
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-purple-200/80">Deposit Status</span>
                  <span className="font-semibold text-white">
                    {selectedMember.totalInvested > 0 ? 'Deposited & Active' : 'No Deposit Yet'}
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-purple-200/80">Active Plans</span>
                  <span className="font-mono font-semibold text-white tabular-nums">
                    {getMemberActivePlansCount(selectedMember)}
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-purple-200/80">Joined Via Referral Link</span>
                  <span className="font-semibold text-white">
                    {selectedMember.joinedViaLink ? 'Yes (Direct Link)' : 'Entered Code / Direct'}
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-purple-200/80">Total Profit Earned</span>
                  <span className="font-mono font-semibold text-emerald-300 tabular-nums">
                    Rs. {selectedMember.totalEarned.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-purple-200/80">Joined On</span>
                  <span className="font-mono text-white tabular-nums">
                    {new Date(selectedMember.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
};
