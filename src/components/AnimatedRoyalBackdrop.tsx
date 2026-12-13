import React from 'react';
import { AI_BACKGROUNDS } from '../lib/assets';
import { getCachedAssetSrc } from '../lib/assetCache';
import type { ScreenPreferences } from '../types';

interface AnimatedRoyalBackdropProps {
  preferences?: ScreenPreferences;
}

export const AnimatedRoyalBackdrop: React.FC<AnimatedRoyalBackdropProps> = ({
  preferences = { neonBorders: true, highMotion: true, glowIntensity: 'ultra' },
}) => {
  const velvetSrc = getCachedAssetSrc(AI_BACKGROUNDS.royalVelvet);
  const isUltra = preferences.glowIntensity === 'ultra';

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none"
      style={{ contain: 'strict', transform: 'translate3d(0, 0, 0)' }}
    >
      {/* Unified Deep Amethyst & Royal Purple Canvas */}
      <div className="absolute inset-0 bg-gradient-to-br from-[#1B0738] via-[#2D0E5C] to-[#1D063B]" />

      {/* Subtle Silk Texture Overlay (GPU static, zero frame-drop) */}
      <img
        src={velvetSrc}
        alt=""
        decoding="async"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover opacity-20"
      />

      {/* Lightweight Radial Glow Accents (No expensive animated blur-3xl layers) */}
      <div
        className="absolute inset-0"
        style={{
          background: isUltra
            ? 'radial-gradient(circle at 82% 14%, rgba(245, 158, 11, 0.16) 0%, transparent 45%), radial-gradient(circle at 18% 82%, rgba(168, 85, 247, 0.22) 0%, transparent 48%)'
            : 'radial-gradient(circle at 82% 14%, rgba(245, 158, 11, 0.1) 0%, transparent 42%)',
        }}
      />

      {/* Crisp Readability Scrim */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#1E083D]/35 via-[#2B0C57]/30 to-[#180533]/60" />
    </div>
  );
};
