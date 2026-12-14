import React from 'react';
import { createPortal } from 'react-dom';
import type { AppTab } from '../types';
import { MalikaLogoImage, NavPngIcon, RoyalSvg, type NavPngIconKey } from './RoyalIcons';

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
  onOpenUploadProof: () => void;
  discountEnabled?: boolean;
  discountPercent?: number;
}

export const RoyalHeader: React.FC<RoyalHeaderProps> = ({
  activeTab,
  onSelectTab,
  onOpenUploadProof,
  discountEnabled = false,
  discountPercent = 10,
}) => {
  return (
    <header className="sticky top-0 z-40 royal-header-shell">
      <div className="max-w-6xl mx-auto px-2 sm:px-6 h-15 sm:h-16 flex items-center justify-between gap-1 sm:gap-4 relative">
        {/* Zone 1: Brand Emblem + Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="flex items-center gap-1.5 sm:gap-2.5 whitespace-nowrap min-w-0 cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A] rounded-xl"
        >
          <span className="relative flex items-center justify-center p-[1.5px] rounded-full bg-gradient-to-br from-[#FDE68A] via-[#A855F7] to-[#D97706] shrink-0">
            <MalikaLogoImage className="w-6 h-6 min-[360px]:w-7 min-[360px]:h-7 sm:w-9 sm:h-9 border-0 shadow-none" />
          </span>
          <span className="font-display text-[12px] min-[360px]:text-[13.5px] min-[400px]:text-base sm:text-xl font-bold tracking-tight royal-brand-shine truncate">
            Malika Project
          </span>
        </button>

        {/* Zone 2: Desktop Single-Line Gaming Navigation Links */}
        <nav
          aria-label="Primary Desktop Navigation"
          className="hidden lg:flex items-center gap-1.5"
        >
          {PRIMARY_NAV_TABS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative px-3.5 py-2 flex items-center gap-2 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A] ${
                  isActive
                    ? discountEnabled
                      ? 'text-[#FDE68A] bg-gradient-to-b from-emerald-700/60 to-rose-900/60 border border-[#FDE68A]/55'
                      : 'text-[#FDE68A] bg-gradient-to-b from-[#6D28D9]/50 to-[#3B0764]/70 border border-[#FDE68A]/45'
                    : 'text-purple-100/85 hover:text-white border border-transparent'
                }`}
              >
                <NavPngIcon
                  name={item.pngIcon}
                  alt={item.label}
                  active={isActive}
                  className="relative z-10 w-5 h-5"
                />
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Compact Dual Actions — Upload Screenshot & Recharge */}
        <div className="shrink-0 flex items-center gap-1.5 sm:gap-2.5">
          <button
            type="button"
            onClick={onOpenUploadProof}
            className={`px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl border border-[#FDE68A]/55 text-[#FDE68A] text-[10.5px] min-[400px]:text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer transition-colors active:scale-95 ${
              discountEnabled
                ? 'bg-[#08392D] hover:bg-[#0D4D3D]'
                : 'bg-[#2E0B5E] hover:bg-[#3F127D]'
            }`}
            title="Upload Withdrawal Screenshot"
          >
            <RoyalSvg kind="upload" className="hidden min-[380px]:block w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">Upload</span>
            <span className="hidden sm:inline">Upload Screenshot</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('plans')}
            className="px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl royal-btn-gold text-[10.5px] min-[400px]:text-xs font-extrabold whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer"
          >
            <NavPngIcon
              name="plans"
              alt=""
              className="hidden min-[380px]:block w-3.5 h-3.5 sm:w-4 sm:h-4"
            />
            <span>Recharge</span>
          </button>
        </div>
      </div>

      {/* Live Festival Plan Discount Strip when Offer is ON */}
      {discountEnabled && (
        <button
          type="button"
          onClick={() => onSelectTab('plans')}
          className="w-full py-1 px-3 bg-gradient-to-r from-rose-700/95 via-amber-500/95 to-emerald-700/95 text-[#14051F] text-[10.5px] sm:text-xs font-extrabold tracking-wide flex items-center justify-center gap-1.5 cursor-pointer border-t border-[#FEF08A]/50 shadow-inner"
        >
          <span className="shrink-0">🎊</span>
          <span className="truncate">
            FESTIVAL OFFER: {discountPercent}% OFF ALL PLANS — TAP TO CLAIM
          </span>
          <span className="shrink-0">🎁</span>
        </button>
      )}

      {/* Crisp Gold Rim Under Header */}
      <div className="h-[1.5px] w-full bg-gradient-to-r from-transparent via-[#FDE68A]/45 to-transparent pointer-events-none" />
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
  const navContent = (
    <nav
      aria-label="Primary Mobile Navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-[60] px-2 pb-safe pointer-events-none"
    >
      <div className="pointer-events-auto max-w-lg mx-auto mb-1.5 rounded-[22px] royal-bottom-dock relative">
        <div className="grid grid-cols-5 items-end h-[62px] px-1.5 pb-1">
          {PRIMARY_NAV_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const isCenter = tab.id === 'plans';

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className="relative flex flex-col items-center justify-end h-full min-h-[48px] pb-1 pt-1 cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A] rounded-2xl active:scale-95 transition-transform duration-100"
              >
                {isActive && (
                  <>
                    <span className="absolute inset-x-1 top-1 bottom-0.5 rounded-2xl bg-gradient-to-b from-[#7E22CE]/55 via-[#4C1D95]/50 to-[#2E1065]/65 border border-[#FDE68A]/45 pointer-events-none" />
                    <span className="absolute -top-[1px] w-8 h-[3px] rounded-full bg-gradient-to-r from-[#F59E0B] via-[#FEF3C7] to-[#F59E0B] pointer-events-none" />
                  </>
                )}

                <span
                  className={`relative z-10 flex items-center justify-center transition-transform duration-150 ${
                    isActive
                      ? '-translate-y-1 scale-105'
                      : isCenter
                      ? '-translate-y-0.5'
                      : 'translate-y-0'
                  }`}
                >
                  <NavPngIcon
                    name={tab.pngIcon}
                    alt={tab.label}
                    active={isActive}
                    className={
                      isCenter
                        ? isActive
                          ? 'w-7 h-7'
                          : 'w-6 h-6'
                        : isActive
                        ? 'w-7 h-7'
                        : 'w-6 h-6'
                    }
                  />
                </span>

                <span
                  className={`relative z-10 text-[10.5px] leading-tight tracking-tight whitespace-nowrap mt-0.5 transition-colors duration-150 ${
                    isActive
                      ? 'font-bold text-[#FDE68A]'
                      : 'font-semibold text-purple-200/85'
                  }`}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );

  if (typeof document !== 'undefined') {
    return createPortal(navContent, document.body);
  }

  return navContent;
};
