import { motion } from 'motion/react';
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
  const crestSrc = getCachedAssetSrc(AI_BACKGROUNDS.royalCrestOrb);
  const isUltra = preferences.glowIntensity === 'ultra';
  const animateMotion = preferences.highMotion;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none"
    >
      {/* Unified Deep Amethyst & Royal Purple Silk Canvas (Avoids Heavy Flat Black) */}
      <div className="absolute inset-0 bg-gradient-to-br from-[#1B0738] via-[#341068] to-[#23094A]" />

      {/* Animated Velvet Curtains & Gold Filigree */}
      <motion.img
        src={velvetSrc}
        alt=""
        referrerPolicy="no-referrer"
        animate={
          animateMotion
            ? {
                scale: [1.03, 1.09, 1.03],
                x: [0, -16, 0],
                y: [0, -10, 0],
              }
            : undefined
        }
        transition={{
          duration: 24,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className="absolute inset-0 w-full h-full object-cover opacity-35 mix-blend-soft-light"
      />

      {/* Top-Right Rotating Ornate Royal Crest */}
      <motion.img
        src={crestSrc}
        alt=""
        referrerPolicy="no-referrer"
        animate={
          animateMotion
            ? {
                rotate: [0, 360],
                scale: [1, 1.07, 1],
              }
            : undefined
        }
        transition={{
          rotate: { duration: 85, repeat: Infinity, ease: 'linear' },
          scale: { duration: 14, repeat: Infinity, ease: 'easeInOut' },
        }}
        className={`absolute -top-32 -right-32 w-[420px] h-[420px] sm:w-[560px] sm:h-[560px] rounded-full object-cover mix-blend-screen ${
          isUltra ? 'opacity-28' : 'opacity-16'
        }`}
      />

      {/* Bottom-Left Counter-Rotating Crest */}
      <motion.img
        src={crestSrc}
        alt=""
        referrerPolicy="no-referrer"
        animate={
          animateMotion
            ? {
                rotate: [360, 0],
                y: [0, -20, 0],
              }
            : undefined
        }
        transition={{
          rotate: { duration: 110, repeat: Infinity, ease: 'linear' },
          y: { duration: 12, repeat: Infinity, ease: 'easeInOut' },
        }}
        className={`absolute -bottom-36 -left-32 w-[380px] h-[380px] sm:w-[460px] sm:h-[460px] rounded-full object-cover mix-blend-screen ${
          isUltra ? 'opacity-24' : 'opacity-14'
        }`}
      />

      {/* Floating Gaming Rim Glows */}
      <motion.div
        animate={
          animateMotion
            ? {
                opacity: isUltra ? [0.28, 0.55, 0.28] : [0.16, 0.3, 0.16],
                scale: [1, 1.15, 1],
              }
            : undefined
        }
        transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute top-12 left-1/4 w-80 h-80 rounded-full bg-[#F59E0B]/25 blur-3xl"
      />

      <motion.div
        animate={
          animateMotion
            ? {
                opacity: isUltra ? [0.24, 0.48, 0.24] : [0.14, 0.26, 0.14],
                scale: [1.06, 0.94, 1.06],
              }
            : undefined
        }
        transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute bottom-16 right-1/4 w-96 h-96 rounded-full bg-[#A855F7]/30 blur-3xl"
      />

      {/* Soft Royal Silk Scrim for Crisp Foreground Readability */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#1E083D]/40 via-[#2B0C57]/35 to-[#1A0636]/55" />
    </div>
  );
};
