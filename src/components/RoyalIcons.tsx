import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AI_ICONS,
  AI_THUMBNAILS,
  DASH_PNG_ICONS,
  MORE_PNG_ICONS,
  NAV_PNG_ICONS,
  OFFICIAL_LOGO_PATH,
  PROOFS_PNG_ICONS,
  TEAM_PNG_ICONS,
} from '../lib/assets';
import { getCachedAssetSrc } from '../lib/assetCache';
import { sanitizeUrl } from '../lib/imgbb';

type AiIconKey = keyof typeof AI_ICONS;
export type NavPngIconKey = keyof typeof NAV_PNG_ICONS;
export type DashPngIconKey = keyof typeof DASH_PNG_ICONS;
export type TeamPngIconKey = keyof typeof TEAM_PNG_ICONS;
export type ProofsPngIconKey = keyof typeof PROOFS_PNG_ICONS;
export type MorePngIconKey = keyof typeof MORE_PNG_ICONS;
type AiThumbKey = keyof typeof AI_THUMBNAILS;

interface AiIconProps {
  name: AiIconKey;
  alt: string;
  className?: string;
}

export const AiIconImage: React.FC<AiIconProps> = ({ name, alt, className = 'w-10 h-10' }) => {
  const [failed, setFailed] = useState(false);
  const src = getCachedAssetSrc(AI_ICONS[name]);

  if (failed) {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-xl bg-gradient-to-br from-[#6D28D9] to-[#E5B842] text-white font-display font-bold text-xs shadow-sm ${className}`}
        aria-label={alt}
      >
        {alt.slice(0, 2).toUpperCase()}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover rounded-xl shadow-sm border border-[#FDE68A]/55 ${className}`}
    />
  );
};

interface NavPngIconProps {
  name: NavPngIconKey;
  alt: string;
  active?: boolean;
  className?: string;
}

export const NavPngIcon: React.FC<NavPngIconProps> = ({
  name,
  alt,
  active = false,
  className = 'w-8 h-8',
}) => {
  const [failed, setFailed] = useState(false);
  const src = getCachedAssetSrc(NAV_PNG_ICONS[name]);

  if (failed) {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-xl bg-gradient-to-br from-[#6D28D9] to-[#F5C94C] text-[#1E073B] font-display font-bold text-xs shadow-sm ${className}`}
        aria-label={alt}
      >
        {alt.slice(0, 2).toUpperCase()}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-contain select-none transition-transform duration-150 ${
        active ? 'brightness-110' : 'brightness-95'
      } ${className}`}
    />
  );
};

interface DashPngIconProps {
  name: DashPngIconKey;
  alt: string;
  glow?: boolean;
  className?: string;
}

export const DashPngIcon: React.FC<DashPngIconProps> = ({
  name,
  alt,
  glow = true,
  className = 'w-11 h-11',
}) => {
  const [failed, setFailed] = useState(false);
  const src = getCachedAssetSrc(DASH_PNG_ICONS[name]);

  if (failed) {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-xl bg-gradient-to-br from-[#6D28D9] to-[#F5C94C] text-[#1E073B] font-display font-bold text-xs shadow-sm ${className}`}
        aria-label={alt}
      >
        {alt.slice(0, 2).toUpperCase()}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-contain select-none ${glow ? 'brightness-105' : ''} ${className}`}
    />
  );
};

interface TeamPngIconProps {
  name: TeamPngIconKey;
  alt: string;
  glow?: boolean;
  className?: string;
}

export const TeamPngIcon: React.FC<TeamPngIconProps> = ({
  name,
  alt,
  glow = true,
  className = 'w-11 h-11',
}) => {
  const [failed, setFailed] = useState(false);
  const src = getCachedAssetSrc(TEAM_PNG_ICONS[name]);

  if (failed) {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-xl bg-gradient-to-br from-[#6D28D9] to-[#F5C94C] text-[#1E073B] font-display font-bold text-xs shadow-sm ${className}`}
        aria-label={alt}
      >
        {alt.slice(0, 2).toUpperCase()}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-contain select-none ${glow ? 'brightness-105' : ''} ${className}`}
    />
  );
};

interface ProofsPngIconProps {
  name: ProofsPngIconKey;
  alt: string;
  glow?: boolean;
  className?: string;
}

export const ProofsPngIcon: React.FC<ProofsPngIconProps> = ({
  name,
  alt,
  glow = true,
  className = 'w-11 h-11',
}) => {
  const [failed, setFailed] = useState(false);
  const src = getCachedAssetSrc(PROOFS_PNG_ICONS[name]);

  if (failed) {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-xl bg-gradient-to-br from-[#6D28D9] to-[#F5C94C] text-[#1E073B] font-display font-bold text-xs shadow-sm ${className}`}
        aria-label={alt}
      >
        {alt.slice(0, 2).toUpperCase()}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-contain select-none ${glow ? 'brightness-105' : ''} ${className}`}
    />
  );
};

interface MorePngIconProps {
  name: MorePngIconKey;
  alt: string;
  glow?: boolean;
  className?: string;
}

export const MorePngIcon: React.FC<MorePngIconProps> = ({
  name,
  alt,
  glow = true,
  className = 'w-11 h-11',
}) => {
  const [failed, setFailed] = useState(false);
  const src = getCachedAssetSrc(MORE_PNG_ICONS[name]);

  if (failed) {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-xl bg-gradient-to-br from-[#6D28D9] to-[#F5C94C] text-[#1E073B] font-display font-bold text-xs shadow-sm ${className}`}
        aria-label={alt}
      >
        {alt.slice(0, 2).toUpperCase()}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-contain select-none ${glow ? 'brightness-105' : ''} ${className}`}
    />
  );
};

export const MalikaLogoImage: React.FC<{ className?: string }> = ({
  className = 'w-12 h-12',
}) => {
  const [failed, setFailed] = useState(false);
  const src = getCachedAssetSrc(OFFICIAL_LOGO_PATH);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center rounded-full royal-purple-gradient text-[#FDE68A] font-display font-bold border-2 border-[#F5C94C] ${className}`}
      >
        MP
      </div>
    );
  }

  return (
    <img
      src={src}
      alt="Malika Project Official Emblem"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover rounded-full border-2 border-[#F5C94C]/85 shadow-md ${className}`}
    />
  );
};

interface SectionThumbnailBannerProps {
  thumb: AiThumbKey;
  title: string;
  subtitle: string;
  icon?: AiIconKey;
  rightSlot?: React.ReactNode;
}

export const SectionThumbnailBanner: React.FC<SectionThumbnailBannerProps> = ({
  thumb,
  title,
  subtitle,
  icon,
  rightSlot,
}) => {
  const [failed, setFailed] = useState(false);
  const src = getCachedAssetSrc(AI_THUMBNAILS[thumb]);

  return (
    <div className="relative rounded-3xl overflow-hidden border border-[#FDE68A]/45 shadow-xl shadow-[#180534]/60 min-h-[128px] sm:min-h-[148px] flex items-end">
      {!failed ? (
        <img
          src={src}
          alt={title}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="absolute inset-0 w-full h-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 royal-velvet-card" />
      )}
      <div className="absolute inset-0 bg-gradient-to-r from-[#1D073D]/95 via-[#2B0C59]/80 to-[#1D073D]/55" />

      <div className="relative z-10 w-full p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          {icon && <AiIconImage name={icon} alt={title} className="w-12 h-12 shrink-0" />}
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#FDE68A] tracking-tight">
              {title}
            </h1>
            <p className="text-xs sm:text-sm text-purple-100/90 mt-0.5">{subtitle}</p>
          </div>
        </div>
        {rightSlot && <div className="shrink-0">{rightSlot}</div>}
      </div>
    </div>
  );
};

export const RoyalSvg: React.FC<{
  kind:
    | 'copy'
    | 'check'
    | 'upload'
    | 'qr'
    | 'history'
    | 'settings'
    | 'admin'
    | 'logout'
    | 'send'
    | 'close'
    | 'whatsapp'
    | 'bell'
    | 'chevron'
    | 'user'
    | 'lock'
    | 'plus'
    | 'eye'
    | 'eyeOff'
    | 'ticket'
    | 'monitor'
    | 'deposit'
    | 'withdraw'
    | 'support'
    | 'chat'
    | 'trophy'
    | 'trash';
  className?: string;
}> = ({ kind, className = 'w-4 h-4' }) => {
  switch (kind) {
    case 'copy':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect x="8" y="8" width="12" height="12" rx="3" stroke="currentColor" strokeWidth="2" />
          <path
            d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'check':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M5 13l4 4L19 7"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'upload':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 16V4m0 0l-4 4m4-4l4 4"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'qr':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect x="3" y="3" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="2" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="2" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="2" />
          <path
            d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h2"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'history':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
          <path d="M12 7v5l3 2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'settings':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="3.5" stroke="currentColor" strokeWidth="2" />
          <path
            d="M12 2v3m0 14v3M4.93 4.93l2.12 2.12m9.9 9.9l2.12 2.12M2 12h3m14 0h3M4.93 19.07l2.12-2.12m9.9-9.9l2.12-2.12"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'admin':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6l7-3z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M9.5 12l2 2 3.5-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'logout':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14l5-5-5-5m5 5H9"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'send':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'close':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M6 6l12 12M18 6L6 18"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'whatsapp':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 3a9 9 0 0 0-7.7 13.6L3 21l4.6-1.2A9 9 0 1 0 12 3z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M9.5 9.5c.4 2.2 2.8 4.6 5 5l1.4-1.2 1.8.8c-.4 1.3-1.7 2-3.2 1.8-3.1-.5-5.9-3.3-6.4-6.4-.2-1.5.5-2.8 1.8-3.2l.8 1.8-1.2 1.4z"
            fill="currentColor"
          />
        </svg>
      );
    case 'bell':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9zm-4.3 13a2 2 0 0 1-3.4 0"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'chevron':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M9 6l6 6-6 6"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'user':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="2" />
          <path
            d="M5 20a7 7 0 0 1 14 0"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'lock':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect x="4" y="11" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="2" />
          <path
            d="M8 11V7a4 4 0 0 1 8 0v4"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'plus':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'eye':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
    case 'eyeOff':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.3 4.3M6.2 6.2A17.7 17.7 0 0 0 2 12s3.5 7 10 7a10.4 10.4 0 0 0 4.3-.9"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'ticket':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4V7z"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path d="M9 12h6m-3-3v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'monitor':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect x="3" y="4" width="18" height="12" rx="2.5" stroke="currentColor" strokeWidth="2" />
          <path d="M8 20h8M12 16v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'deposit':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M12 4v11m0 0l-4-4m4 4l4-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="4" y="16" width="16" height="4" rx="1.5" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
    case 'withdraw':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M12 15V4m0 0L8 8m4-4l4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="4" y="16" width="16" height="4" rx="1.5" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
    case 'support':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M4 13v-1a8 8 0 0 1 16 0v1m-14 0h2v5H6a2 2 0 0 1-2-2v-1a2 2 0 0 1 2-2zm10 0h2a2 2 0 0 1 2 2v1a2 2 0 0 1-2 2h-2v-5z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M16 18a4 4 0 0 1-4 3h-1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'chat':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M4 6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H9l-5 4V6z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M8 9h8M8 13h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'trophy':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M8 4h8v6a4 4 0 0 1-8 0V4zm-4 2h4v3a3 3 0 0 1-4-3zm12 0h4a3 3 0 0 1-4 3V6zM12 14v5m-4 2h8"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'trash':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M4 7h16M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3m2 0l-1 13a2 2 0 0 1-2 1.8H10a2 2 0 0 1-2-1.8L7 7"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M10 11v6M14 11v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
  }
};

interface PaymentMethodBrandIconProps {
  methodName: string;
  logoUrl?: string;
  className?: string;
  showBadgeBorder?: boolean;
}

export const PaymentMethodBrandIcon: React.FC<PaymentMethodBrandIconProps> = ({
  methodName,
  logoUrl,
  className = 'w-10 h-10',
  showBadgeBorder = true,
}) => {
  const normalized = (methodName || '').toLowerCase().trim();
  const cleanCustomUrl = sanitizeUrl(logoUrl);
  const hasRealCustomLogo = Boolean(cleanCustomUrl) && cleanCustomUrl !== AI_ICONS.recharge;

  const [imgFailed, setImgFailed] = useState(false);
  const [resolvedCustomSrc, setResolvedCustomSrc] = useState<string>(() =>
    hasRealCustomLogo ? getCachedAssetSrc(cleanCustomUrl) : ''
  );

  React.useEffect(() => {
    setImgFailed(false);
    setResolvedCustomSrc(hasRealCustomLogo ? getCachedAssetSrc(cleanCustomUrl) : '');
  }, [cleanCustomUrl, hasRealCustomLogo]);

  React.useEffect(() => {
    if (!hasRealCustomLogo || typeof window === 'undefined') return;
    const syncResolved = () => {
      const next = getCachedAssetSrc(cleanCustomUrl);
      setResolvedCustomSrc((prev) => (prev !== next ? next : prev));
    };
    window.addEventListener('malika:asset-resolved', syncResolved);
    return () => window.removeEventListener('malika:asset-resolved', syncResolved);
  }, [cleanCustomUrl, hasRealCustomLogo]);

  if (hasRealCustomLogo && !imgFailed) {
    return (
      <div
        className={`relative shrink-0 rounded-2xl overflow-hidden flex items-center justify-center select-none bg-white/95 shadow-md ${
          showBadgeBorder ? 'border border-[#FDE68A]/55' : ''
        } ${className}`}
        title={methodName || 'Payment Gateway'}
      >
        <img
          src={resolvedCustomSrc || cleanCustomUrl}
          alt={methodName || 'Payment Gateway'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => {
            if (resolvedCustomSrc !== cleanCustomUrl) {
              setResolvedCustomSrc(cleanCustomUrl);
            } else {
              setImgFailed(true);
            }
          }}
          className="w-full h-full object-cover"
        />
        <span className="sr-only">{methodName || 'Payment Gateway'}</span>
      </div>
    );
  }

  // 1. Easypaisa: Signature Emerald Green + White Modern Badge
  if (normalized.includes('easypaisa') || normalized.includes('easy')) {
    return (
      <div
        className={`relative shrink-0 rounded-2xl overflow-hidden flex items-center justify-center select-none shadow-md ${
          showBadgeBorder ? 'border border-[#00E575]/40' : ''
        } ${className}`}
        style={{
          background: 'linear-gradient(135deg, #00A859 0%, #007D43 55%, #004D28 100%)',
          boxShadow: '0 4px 14px rgba(0, 168, 89, 0.45)',
        }}
        title="Easypaisa"
      >
        <svg viewBox="0 0 48 48" fill="none" className="w-4/5 h-4/5" aria-label="Easypaisa">
          {/* Subtle background glow circle */}
          <circle cx="24" cy="24" r="20" fill="white" fillOpacity="0.08" />
          {/* Easypaisa Signature Modern Monogram / Shape */}
          <path
            d="M24 10C16.268 10 10 16.268 10 24C10 31.732 16.268 38 24 38C29.28 38 33.88 35.08 36.3 30.76"
            stroke="white"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          <path
            d="M18 24H36C36.8 24 37.5 23.4 37.3 22.6C36.2 18.2 32.5 15 28 15"
            stroke="white"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <circle cx="24" cy="24" r="3.2" fill="#FDE68A" />
          <circle cx="36" cy="14" r="2.5" fill="#5CFFA9" />
        </svg>
        <span className="sr-only">Easypaisa</span>
      </div>
    );
  }

  // 2. JazzCash: Signature Red-Ruby Flame + Warm Gold Accent
  if (normalized.includes('jazzcash') || normalized.includes('jazz')) {
    return (
      <div
        className={`relative shrink-0 rounded-2xl overflow-hidden flex items-center justify-center select-none shadow-md ${
          showBadgeBorder ? 'border border-[#FF4D5E]/40' : ''
        } ${className}`}
        style={{
          background: 'linear-gradient(135deg, #FF1F3D 0%, #B8001F 60%, #5E000F 100%)',
          boxShadow: '0 4px 14px rgba(222, 31, 39, 0.5)',
        }}
        title="JazzCash"
      >
        <svg viewBox="0 0 48 48" fill="none" className="w-4/5 h-4/5" aria-label="JazzCash">
          {/* Warm Flame Glow */}
          <circle cx="24" cy="24" r="18" fill="url(#jcFlameGlow)" fillOpacity="0.25" />
          {/* Flame Stylized Curves */}
          <path
            d="M26 8C26 8 32 14 32 21C32 26 28.5 29 25 30C28 26 27 22 25 20C23 18 20 20 19 23C17.5 20 18.5 16 21 14C23 12 26 8 26 8Z"
            fill="#FFD23F"
          />
          <path
            d="M20 23C20 23 23 25 23 28C23 30 21.5 31.5 20 32C22 34 25 35 28 33C31 31 33 27 33 22C33 16 28 12 28 12C28 12 30 17 28 20C26.5 22.5 23 21 20 23Z"
            fill="#FFAA00"
          />
          <text
            x="24"
            y="43"
            textAnchor="middle"
            fill="white"
            fontSize="9"
            fontWeight="900"
            fontFamily="sans-serif"
            letterSpacing="-0.5"
          >
            JC
          </text>
          <defs>
            <radialGradient id="jcFlameGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFE066" />
              <stop offset="100%" stopColor="#FF1F3D" stopOpacity="0" />
            </radialGradient>
          </defs>
        </svg>
        <span className="sr-only">JazzCash</span>
      </div>
    );
  }

  // 3. SadaPay: Signature Cyan + Coral Overlapping Discs
  if (normalized.includes('sadapay') || normalized.includes('sada')) {
    return (
      <div
        className={`relative shrink-0 rounded-2xl overflow-hidden flex items-center justify-center select-none shadow-md ${
          showBadgeBorder ? 'border border-[#00D2B4]/40' : ''
        } ${className}`}
        style={{
          background: 'linear-gradient(135deg, #141419 0%, #0D161C 100%)',
          boxShadow: '0 4px 14px rgba(0, 210, 180, 0.35)',
        }}
        title="SadaPay"
      >
        <svg viewBox="0 0 48 48" fill="none" className="w-4/5 h-4/5" aria-label="SadaPay">
          {/* Overlapping Cyan & Coral Circles */}
          <circle cx="19" cy="24" r="11" fill="#00D2B4" fillOpacity="0.9" />
          <circle cx="29" cy="24" r="11" fill="#FF6B6B" fillOpacity="0.9" style={{ mixBlendMode: 'screen' }} />
          <path
            d="M24 16.5C26.3 18.5 27.8 21.1 27.8 24C27.8 26.9 26.3 29.5 24 31.5C21.7 29.5 20.2 26.9 20.2 24C20.2 21.1 21.7 18.5 24 16.5Z"
            fill="#FFFFFF"
            fillOpacity="0.4"
          />
          <text
            x="24"
            y="43"
            textAnchor="middle"
            fill="#FDE68A"
            fontSize="8"
            fontWeight="800"
            fontFamily="sans-serif"
            letterSpacing="0.5"
          >
            SADA
          </text>
        </svg>
        <span className="sr-only">SadaPay</span>
      </div>
    );
  }

  // 4. NayaPay: Signature Electric Orange + Arc Monogram
  if (normalized.includes('nayapay') || normalized.includes('naya')) {
    return (
      <div
        className={`relative shrink-0 rounded-2xl overflow-hidden flex items-center justify-center select-none shadow-md ${
          showBadgeBorder ? 'border border-[#FF8C33]/45' : ''
        } ${className}`}
        style={{
          background: 'linear-gradient(135deg, #FF6600 0%, #D84300 70%, #8A2500 100%)',
          boxShadow: '0 4px 14px rgba(255, 102, 0, 0.45)',
        }}
        title="NayaPay"
      >
        <svg viewBox="0 0 48 48" fill="none" className="w-4/5 h-4/5" aria-label="NayaPay">
          <circle cx="24" cy="24" r="19" stroke="white" strokeWidth="2.5" strokeDasharray="5 3" strokeOpacity="0.35" />
          {/* Bold stylized N */}
          <path
            d="M17 33V15L31 33V15"
            stroke="white"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="31" cy="15" r="3" fill="#FFE57F" />
        </svg>
        <span className="sr-only">NayaPay</span>
      </div>
    );
  }

  // 5. Bank Account / Raast / Transfer: Deep Royal Navy + Gold Columns & Raast Orbit
  return (
    <div
      className={`relative shrink-0 rounded-2xl overflow-hidden flex items-center justify-center select-none shadow-md ${
        showBadgeBorder ? 'border border-[#FDE68A]/45' : ''
      } ${className}`}
      style={{
        background: 'linear-gradient(135deg, #0A1C38 0%, #152E5A 60%, #071224 100%)',
        boxShadow: '0 4px 14px rgba(253, 230, 138, 0.25)',
      }}
      title={methodName || 'Bank Transfer'}
    >
      <svg viewBox="0 0 48 48" fill="none" className="w-4/5 h-4/5" aria-label="Bank Transfer">
        <path d="M24 8L8 16V19H40V16L24 8Z" fill="#FDE68A" />
        <rect x="11" y="21" width="4" height="13" rx="1.5" fill="#FDE68A" fillOpacity="0.9" />
        <rect x="19" y="21" width="4" height="13" rx="1.5" fill="#FDE68A" fillOpacity="0.9" />
        <rect x="27" y="21" width="4" height="13" rx="1.5" fill="#FDE68A" fillOpacity="0.9" />
        <rect x="35" y="21" width="4" height="13" rx="1.5" fill="#FDE68A" fillOpacity="0.9" />
        <rect x="7" y="36" width="34" height="4" rx="1.5" fill="#FDE68A" />
        <circle cx="24" cy="13" r="2" fill="#0A1C38" />
      </svg>
      <span className="sr-only">{methodName || 'Bank Transfer'}</span>
    </div>
  );
};

export const GiftRainOverlay: React.FC<{ enabled: boolean; percent: number }> = ({ enabled }) => {
  if (!enabled) return null;

  const drops = Array.from({ length: 12 });

  return (
    <div aria-hidden="true" className="fixed inset-0 pointer-events-none z-[35] overflow-hidden">
      {drops.map((_, i) => {
        const left = `${(i * 8.3 + 2) % 95}%`;
        const duration = `${5.5 + (i % 4) * 1.2}s`;
        const delay = `${(i * 0.55) % 4.5}s`;
        const symbol = i % 3 === 0 ? '🎁' : i % 3 === 1 ? '✨' : '⭐';

        return (
          <div
            key={i}
            className="absolute top-0 text-base sm:text-lg opacity-70 gift-fall-item"
            style={{
              left,
              animationDuration: duration,
              animationDelay: delay,
            }}
          >
            {symbol}
          </div>
        );
      })}
    </div>
  );
};

export const PakistanFlagIcon: React.FC<{ className?: string }> = ({
  className = 'w-6 h-4',
}) => (
  <svg
    viewBox="0 0 28 20"
    className={`rounded-[3px] shrink-0 overflow-hidden shadow-sm border border-white/25 ${className}`}
    aria-label="Flag of Pakistan"
  >
    <rect width="7" height="20" x="0" y="0" fill="#FFFFFF" />
    <rect width="21" height="20" x="7" y="0" fill="#01411C" />
    <circle cx="17.8" cy="10" r="4.6" fill="#FFFFFF" />
    <circle cx="19.1" cy="9.2" r="3.9" fill="#01411C" />
    <polygon
      points="20.6,6.4 21.1,7.8 22.5,7.8 21.4,8.6 21.8,10 20.6,9.1 19.4,10 19.8,8.6 18.7,7.8 20.1,7.8"
      fill="#FFFFFF"
    />
  </svg>
);

export const PakistanBadge: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span
    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#01411C]/90 border border-[#FDE68A]/55 text-[10px] font-bold text-white shadow-sm shrink-0 ${className}`}
    title="Official Pakistan Edition"
  >
    <PakistanFlagIcon className="w-4 h-3 rounded-[2px] border-0 shadow-none" />
    <span className="tracking-tight text-[#FDE68A]">PK</span>
  </span>
);

interface ResilientImageProps {
  src: string;
  alt: string;
  className?: string;
  onClick?: () => void;
  fallbackLabel?: string;
}

export const ResilientImage: React.FC<ResilientImageProps> = ({
  src,
  alt,
  className = '',
  onClick,
  fallbackLabel = 'Receipt Preview',
}) => {
  const safeSrc = src ? src.trim() : '';
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [retryCount, setRetryCount] = useState(0);
  const [resolvedSrc, setResolvedSrc] = useState<string>(() =>
    safeSrc ? getCachedAssetSrc(safeSrc) : ''
  );

  React.useEffect(() => {
    setStatus('loading');
    setRetryCount(0);
    setResolvedSrc(safeSrc ? getCachedAssetSrc(safeSrc) : '');
  }, [safeSrc]);

  React.useEffect(() => {
    if (!safeSrc || typeof window === 'undefined') return;
    const syncResolved = () => {
      const next = getCachedAssetSrc(safeSrc);
      setResolvedSrc((prev) => (prev !== next ? next : prev));
    };
    window.addEventListener('malika:asset-resolved', syncResolved);
    window.addEventListener('malika:poster-cache-updated', syncResolved);
    return () => {
      window.removeEventListener('malika:asset-resolved', syncResolved);
      window.removeEventListener('malika:poster-cache-updated', syncResolved);
    };
  }, [safeSrc]);

  if (!safeSrc || status === 'error') {
    return (
      <div
        onClick={onClick}
        className={`flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-[#2B0C59] to-[#16042E] border border-[#FDE68A]/30 text-center p-3 ${className}`}
      >
        <span className="w-8 h-8 rounded-full bg-amber-400/20 border border-[#FDE68A]/45 flex items-center justify-center text-[#FDE68A] text-xs font-bold">
          📷
        </span>
        <span className="text-[11px] font-semibold text-[#FDE68A]">{fallbackLabel}</span>
        {safeSrc && (
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              setStatus('loading');
              setResolvedSrc(safeSrc);
              setRetryCount((c) => c + 1);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                setStatus('loading');
                setResolvedSrc(safeSrc);
                setRetryCount((c) => c + 1);
              }
            }}
            className="inline-block px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold text-white cursor-pointer"
          >
            Tap to Retry
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      key={`${resolvedSrc}_${retryCount}`}
      src={resolvedSrc || safeSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onClick={onClick}
      onLoad={() => setStatus('loaded')}
      onError={() => {
        // If cached blob URL failed, fall back to original URL once before retrying
        if (resolvedSrc !== safeSrc) {
          setResolvedSrc(safeSrc);
          setRetryCount((c) => c + 1);
          return;
        }
        if (retryCount < 1 && safeSrc.startsWith('http')) {
          setRetryCount((c) => c + 1);
        } else {
          setStatus('error');
        }
      }}
      className={className}
    />
  );
};

export const DEFAULT_PLAN_POSTER_URL =
  '/assets/aistudio/WhatsApp_Image_2026-12-12_at_4.02.18_PM_a50af7fa.jpeg';

interface PlanListPosterModalProps {
  isOpen: boolean;
  posterUrl?: string;
  onClose: () => void;
}

export const PlanListPosterModal: React.FC<PlanListPosterModalProps> = ({
  isOpen,
  posterUrl,
  onClose,
}) => {
  if (!isOpen || typeof document === 'undefined') return null;

  const resolvedSrc = sanitizeUrl(posterUrl || DEFAULT_PLAN_POSTER_URL) || DEFAULT_PLAN_POSTER_URL;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Official Plan List Poster"
      className="fixed inset-0 z-[9400] bg-black/90 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg rounded-3xl bg-gradient-to-b from-[#2A0959] to-[#130228] border-2 border-[#FDE68A]/70 p-3 sm:p-4 shadow-2xl space-y-3 my-auto page-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 min-w-0">
            <MalikaLogoImage className="w-8 h-8 shrink-0" />
            <div className="min-w-0">
              <h3 className="font-display font-bold text-sm sm:text-base text-[#FDE68A] truncate">
                Official Plan List &amp; Profit Schedule
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white font-bold flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Close plan list poster"
          >
            ✕
          </button>
        </div>

        <div className="rounded-2xl overflow-hidden bg-[#120324] border border-[#FDE68A]/35 flex items-center justify-center max-h-[75vh]">
          <ResilientImage
            src={resolvedSrc}
            alt="Malika Project Official Plan List Poster"
            fallbackLabel="Plan List Poster"
            className="w-full max-h-[73vh] object-contain"
          />
        </div>
      </div>
    </div>,
    document.body
  );
};

interface ImageLightboxModalProps {
  imageUrl: string | null;
  title?: string;
  onClose: () => void;
}

export const ImageLightboxModal: React.FC<ImageLightboxModalProps> = ({
  imageUrl,
  title = 'Image Preview',
  onClose,
}) => {
  const [zoomed, setZoomed] = useState(false);

  const safeUrl = imageUrl ? sanitizeUrl(imageUrl) || imageUrl.trim() : '';

  useEffect(() => {
    setZoomed(false);
  }, [safeUrl]);

  useEffect(() => {
    if (!safeUrl || typeof window === 'undefined') return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [safeUrl, onClose]);

  if (!safeUrl || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      className="fixed inset-0 z-[9999] bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-3 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[92vh] rounded-3xl bg-gradient-to-b from-[#230746] to-[#120325] border border-[#FDE68A]/45 shadow-[0_24px_70px_-10px_rgba(0,0,0,0.95)] overflow-hidden flex flex-col page-enter"
      >
        {/* Top Lightbox Control Bar */}
        <div className="px-4 py-3 bg-[#180533]/95 border-b border-[#FDE68A]/25 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-[#FDE68A]/15 border border-[#FDE68A]/40 text-[#FDE68A] flex items-center justify-center text-sm shrink-0">
              🖼️
            </span>
            <div className="min-w-0">
              <p className="font-display font-bold text-sm text-[#FDE68A] truncate">{title}</p>
              <p className="text-[11px] text-purple-200/75 truncate">
                {zoomed ? 'Zoomed view · Tap image to reset' : 'Tap image to zoom in'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setZoomed((z) => !z)}
              className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/20 border border-[#FDE68A]/30 text-xs font-bold text-white cursor-pointer transition-colors whitespace-nowrap"
            >
              {zoomed ? 'Fit' : 'Zoom'}
            </button>
            <a
              href={safeUrl}
              download="malika-chat-image.jpg"
              target="_blank"
              rel="noopener noreferrer"
              className="h-9 px-3 rounded-xl royal-btn-gold text-xs font-extrabold flex items-center justify-center cursor-pointer whitespace-nowrap"
            >
              Save
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close image preview"
              className="w-10 h-10 rounded-full bg-white/15 hover:bg-rose-500/80 border border-white/25 text-white font-bold flex items-center justify-center cursor-pointer transition-colors"
            >
              <RoyalSvg kind="close" className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Image Stage */}
        <div className="flex-1 min-h-0 overflow-auto p-3 sm:p-5 bg-[#0C021A]/90 flex items-center justify-center">
          <ResilientImage
            src={safeUrl}
            alt={title}
            fallbackLabel="Image Preview Unavailable"
            onClick={() => setZoomed((z) => !z)}
            className={`rounded-2xl border border-[#FDE68A]/35 shadow-2xl transition-transform duration-200 select-none ${
              zoomed
                ? 'max-w-none w-auto max-h-none scale-125 sm:scale-150 origin-center cursor-zoom-out'
                : 'max-h-[72vh] max-w-full object-contain cursor-zoom-in'
            }`}
          />
        </div>
      </div>
    </div>,
    document.body
  );
};



