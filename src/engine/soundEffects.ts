export interface AudioSfx {
  uiClick(): void;
  place(): void;
  clear(lines: number, comboLevel: number): void;
}

type PlayTone = (
  start: number, end: number, duration: number, type: OscillatorType, peak: number, delay?: number,
) => void;

export function createSoundEffects(playTone: PlayTone, place: () => void): AudioSfx {
  return {
    uiClick() {
      playTone(580, 660, 0.06, 'sine', 0.25);
    },
    place,
    clear(lines: number, comboLevel: number) {
      const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
      const baseIndex = Math.min(pentatonic.length - 1, Math.max(0, comboLevel - 1));
      const notes = Math.min(5, lines + 1);
      const voiceScale = Math.pow(notes, -0.35);
      const noteGain = 0.31 * voiceScale;
      for (let i = 0; i < notes; i++) {
        const f = pentatonic[Math.min(pentatonic.length - 1, baseIndex + i)] * (comboLevel > 3 ? 1.1 : 1);
        playTone(f * 0.94, f, 0.22, 'triangle', noteGain, i * 0.052);
      }
      // Clear harmonics synced with the square particles (~205ms)
      playTone(680, 1040, 0.09, 'sine', 0.16 * voiceScale, 0.205);
      playTone(920, 1320, 0.08, 'sine', 0.13 * voiceScale, 0.25);
      if (lines >= 2 || comboLevel >= 2) {
        playTone(740, 1180, 0.14, 'sine', 0.14 * voiceScale, 0.09);
        playTone(1046.5, 783.99, 0.18, 'sine', 0.12 * voiceScale, 0.31);
      }
    },
  };
}
