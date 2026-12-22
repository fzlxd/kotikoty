export interface AudioSfx {
  pick(): void;
  select(): void;
  uiClick(): void;
  invalid(): void;
  trayRefill(): void;
  newBest(): void;
  place(): void;
  clear(lines: number, comboLevel: number): void;
  allClear(): void;
  gameOver(): void;
}

type PlayTone = (
  start: number, end: number, duration: number, type: OscillatorType, peak: number, delay?: number,
) => void;

export function createSoundEffects(playTone: PlayTone, place: () => void): AudioSfx {
  return {
    pick() {
      playTone(460, 560, 0.08, 'triangle', 0.29);
    },
    select() {
      playTone(540, 700, 0.09, 'sine', 0.235);
      playTone(720, 860, 0.07, 'triangle', 0.16, 0.035);
    },
    uiClick() {
      playTone(580, 660, 0.06, 'sine', 0.25);
    },
    invalid() {
      playTone(230, 175, 0.11, 'triangle', 0.28);
      playTone(195, 145, 0.11, 'sine', 0.195, 0.055);
    },
    trayRefill() {
      playTone(440, 523.25, 0.09, 'sine', 0.23, 0);
      playTone(523.25, 659.25, 0.1, 'sine', 0.23, 0.05);
      playTone(659.25, 783.99, 0.12, 'triangle', 0.25, 0.1);
    },
    newBest() {
      const fanfare = [587.33, 739.99, 880, 1174.66];
      fanfare.forEach((f, idx) => {
        playTone(f, f * 1.01, 0.24, 'triangle', 0.19, idx * 0.065);
      });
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
      // Bubble-pop harmonics synced with center burst (~205ms)
      playTone(680, 1040, 0.09, 'sine', 0.16 * voiceScale, 0.205);
      playTone(920, 1320, 0.08, 'sine', 0.13 * voiceScale, 0.25);
      if (lines >= 2 || comboLevel >= 2) {
        playTone(740, 1180, 0.14, 'sine', 0.14 * voiceScale, 0.09);
        playTone(1046.5, 783.99, 0.18, 'sine', 0.12 * voiceScale, 0.31);
      }
    },
    allClear() {
      const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      chord.forEach((f, idx) => {
        playTone(f, f * 1.01, 0.42, 'triangle', 0.15, idx * 0.06);
      });
    },
    gameOver() {
      playTone(440, 392, 0.24, 'sine', 0.21, 0);
      playTone(392, 349, 0.26, 'sine', 0.21, 0.18);
      playTone(349, 293.66, 0.42, 'sine', 0.21, 0.36);
    },
  };
}
