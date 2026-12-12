import { motion } from 'motion/react';
import React from 'react';
import type { AppTab } from '../types';
import { MalikaLogoImage, NavPngIcon, type NavPngIconKey } from './RoyalIcons';

export interface PrimaryNavTabItem {
  id: 'home' | 'proofs' | 'plans' | 'team' | 'more';
  label: string;
  pngIcon: NavPngIconKey;
}

// Exact 5-Tab Navigation Order: Home -> Proofs -> Plans -> Team -> More (Support kept OUT)
export const PRIMARY_NAV_TABS: PrimaryNavTabItem[] = [
  { id: 'home', label: 'Home', pngIcon: 'home' },
  { id: 'proofs', label: 'Proofs', pngIcon: 'proofs' },
  { id: 'plans', label: 'Plans', pngIcon: 'plans' },
  { id: 'team', label: 'Team', pngIcon: 'team' },
  { id: 'more', label: 'More', pngIcon: 'more' },
];

interface RoyalHeaderProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

export const RoyalHeader: React.FC<RoyalHeaderProps> = ({ activeTab, onSelectTab }) => {
  return (
    <header className="sticky top-0 z-30 royal-header-shell">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8 relative">
        {/* Zone 1: Glowing Brand Emblem + Single-Element Metallic Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="flex items-center gap-3 whitespace-nowrap shrink-0 cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A] rounded-xl"
        >
          <span className="relative flex items-center justify-center p-[2px] rounded-full bg-gradient-to-br from-[#FDE68A] via-[#A855F7] to-[#D97706] shadow-[0_0_20px_rgba(253,230,138,0.42)] group-hover:shadow-[0_0_26px_rgba(253,230,138,0.7)] transition-shadow duration-200">
            <MalikaLogoImage className="w-9 h-9 sm:w-10 sm:h-10 border-0 shadow-none" />
          </span>
          <span className="font-display text-lg sm:text-xl font-bold tracking-tight royal-brand-shine">
            Malika Project
          </span>
        </button>

        {/* Zone 2: Desktop Single-Line Gaming Navigation Links */}
        <nav
          aria-label="Primary Desktop Navigation"
          className="hidden lg:flex items-center gap-2"
        >
          {PRIMARY_NAV_TABS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative px-3.5 py-2 flex items-center gap-2 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-200 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A] ${
                  isActive ? 'text-[#FDE68A]' : 'text-purple-100/85 hover:text-white'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="desktopHeaderTabGlow"
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-gradient-to-b from-[#6D28D9]/45 to-[#3B0764]/65 border border-[#FDE68A]/40 shadow-[0_0_18px_-4px_rgba(253,230,138,0.45)] pointer-events-none"
                  />
                )}
                <NavPngIcon
                  name={item.pngIcon}
                  alt={item.label}
                  active={isActive}
                  className="relative z-10 w-5 h-5"
                />
                <span className="relative z-10">{item.label}</span>
                {isActive && (
                  <motion.span
                    layoutId="desktopHeaderUnderline"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute left-3 right-3 -bottom-0.5 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[#FDE68A] to-transparent shadow-[0_0_10px_#FDE68A]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Glowing CTA */}
        <div className="shrink-0 flex items-center">
          <button
            type="button"
            onClick={() => onSelectTab('plans')}
            className="px-4 py-2 rounded-xl royal-btn-gold text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <NavPngIcon name="plans" alt="" className="w-4 h-4 drop-shadow-none" />
            <span>Recharge</span>
          </button>
        </div>
      </div>

      {/* Animated Gold & Amethyst Light Beam Under Header */}
      <div className="h-[2px] w-full bg-[#FDE68A]/15 royal-header-beam pointer-events-none" />
    </header>
  );
};

interface RoyalBottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

export const RoyalBottomNav: React.FC<RoyalBottomNavProps> = ({
  activeTab,
  onSelectTab,
}) => {
  return (
    <nav
      aria-label="Primary Mobile Navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 px-2.5 pb-safe pointer-events-none"
    >
      <div className="pointer-events-auto max-w-lg mx-auto mb-1.5 rounded-[22px] royal-bottom-dock relative">
        {/* Top Glowing Rim Shimmer */}
        <div className="absolute top-0 left-6 right-6 h-[1.5px] rounded-full royal-header-beam pointer-events-none opacity-90" />

        <div className="grid grid-cols-5 items-end h-[66px] px-1.5 pb-1">
          {PRIMARY_NAV_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const isCenter = tab.id === 'plans';

            return (
              <motion.button
                key={tab.id}
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={() => onSelectTab(tab.id)}
                className="relative flex flex-col items-center justify-end h-full min-h-[48px] pb-1 pt-1 cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A] rounded-2xl"
              >
                {/* Active Gaming Pedestal Spotlight */}
                {isActive && (
                  <motion.span
                    layoutId="mobileDockActivePod"
                    transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                    className="absolute inset-x-1 top-1 bottom-0.5 rounded-2xl bg-gradient-to-b from-[#7E22CE]/50 via-[#4C1D95]/45 to-[#2E1065]/60 border border-[#FDE68A]/45 shadow-[0_0_22px_-4px_rgba(253,230,138,0.42)] pointer-events-none"
                  />
                )}

                {/* Active Top Gold Beacon Line */}
                {isActive && (
                  <motion.span
                    layoutId="mobileDockTopBeacon"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute -top-[1px] w-8 h-[3px] rounded-full bg-gradient-to-r from-[#F59E0B] via-[#FEF3C7] to-[#F59E0B] shadow-[0_0_12px_#FDE68A] pointer-events-none"
                  />
                )}

                {/* Floating Shiny Gaming PNG Icon */}
                <span
                  className={`relative z-10 flex items-center justify-center transition-transform duration-200 ${
                    isActive
                      ? '-translate-y-1.5 scale-110'
                      : isCenter
                      ? '-translate-y-0.5'
                      : 'translate-y-0'
                  }`}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full bg-[radial-gradient(circle,rgba(253,230,138,0.48)_0%,rgba(168,85,247,0.32)_50%,transparent_75%)] blur-md scale-125 pointer-events-none"
                    />
                  )}
                  <NavPngIcon
                    name={tab.pngIcon}
                    alt={tab.label}
                    active={isActive}
                    className={
                      isCenter
                        ? isActive
                          ? 'w-9 h-9'
                          : 'w-8 h-8'
                        : isActive
                        ? 'w-8 h-8'
                        : 'w-7 h-7'
                    }
                  />
                </span>

                {/* Single-line Crisp Gaming Label */}
                <span
                  className={`relative z-10 text-[10.5px] leading-tight tracking-tight whitespace-nowrap mt-0.5 transition-colors duration-200 ${
                    isActive
                      ? 'font-bold text-[#FDE68A] drop-shadow-[0_1px_6px_rgba(253,230,138,0.45)]'
                      : 'font-semibold text-purple-200/85'
                  }`}
                >
                  {tab.label}
                </span>
              </motion.button>
            );
          })}
        </div>
      </div>
    </nav>
  );
};
