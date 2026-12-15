let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playToneSequence(
  notes: { freq: number; delay: number; duration: number; gain: number; type?: OscillatorType }[]
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = note.type || 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.delay);

      gainNode.gain.setValueAtTime(0.0001, now + note.delay);
      gainNode.gain.exponentialRampToValueAtTime(note.gain, now + note.delay + 0.015);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + note.delay + note.duration);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start(now + note.delay);
      osc.stop(now + note.delay + note.duration + 0.02);
    }
  } catch {
    // Ignore Web Audio errors when autoplay is blocked before interaction
  }
}

/**
 * Pleasant ascending crystal chime played for Users when Malika AI or Admin replies.
 */
export function playUserReceiveSound(): void {
  playToneSequence([
    { freq: 659.25, delay: 0, duration: 0.13, gain: 0.09, type: 'sine' },
    { freq: 987.77, delay: 0.09, duration: 0.2, gain: 0.1, type: 'triangle' },
  ]);
}

/**
 * Distinct authoritative 3-note alert chime played for Admin when a User sends a message.
 */
export function playAdminReceiveSound(): void {
  playToneSequence([
    { freq: 440, delay: 0, duration: 0.1, gain: 0.09, type: 'triangle' },
    { freq: 587.33, delay: 0.09, duration: 0.11, gain: 0.1, type: 'triangle' },
    { freq: 880, delay: 0.18, duration: 0.22, gain: 0.11, type: 'sine' },
  ]);
}

/**
 * Tactile mechanical clapper tick when a spinning wheel peg passes the top needle.
 */
export function playSpinPegTickSound(intensity = 0.7): void {
  const clamped = Math.max(0.25, Math.min(1, intensity));
  playToneSequence([
    { freq: 1120 + clamped * 260, delay: 0, duration: 0.028, gain: 0.045 * clamped, type: 'triangle' },
    { freq: 340, delay: 0.005, duration: 0.032, gain: 0.03 * clamped, type: 'sine' },
  ]);
}

/**
 * Triumphant royal fanfare when the 4D Lucky Spin lands and credits cash.
 */
export function playSpinJackpotSound(): void {
  playToneSequence([
    { freq: 523.25, delay: 0, duration: 0.12, gain: 0.09, type: 'triangle' },
    { freq: 659.25, delay: 0.08, duration: 0.12, gain: 0.09, type: 'triangle' },
    { freq: 783.99, delay: 0.16, duration: 0.14, gain: 0.1, type: 'sine' },
    { freq: 1046.5, delay: 0.25, duration: 0.32, gain: 0.12, type: 'triangle' },
    { freq: 1318.5, delay: 0.36, duration: 0.4, gain: 0.1, type: 'sine' },
  ]);
}

