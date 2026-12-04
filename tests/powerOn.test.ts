import { describe, expect, it } from 'vitest';
import { createPowerOnSequence, powerOnIntensity } from '../src/core/powerOn';

describe('scene ignition', () => {
  it('offers distinct rhythms, including the double-pause-single pattern', () => {
    const sequences = [0, 0.25, 0.5, 0.75].map((value) => createPowerOnSequence(() => value));
    expect(new Set(sequences.map((s) => s.rhythm)).size).toBe(4);
    const peaks = sequences.map(
      ({ frames }) =>
        frames.filter(
          ([, power], i) =>
            i > 0 && i < frames.length - 1 && power > frames[i - 1][1] && power > frames[i + 1][1],
        ).length,
    );
    expect(peaks).toEqual([3, 2, 3, 4]);
    const original = sequences[0];
    const pauseStart = original.frames[5][0],
      pauseEnd = original.frames[6][0];
    expect(powerOnIntensity(original, (pauseStart + pauseEnd) / 2)).toBeCloseTo(0.02);
    expect(pauseEnd - pauseStart).toBeGreaterThan(original.frames[2][0] - original.frames[1][0]);
  });

  it('varies timing and brightness while always settling within 0.5–1 second', () => {
    let seed = 12345;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    const sequences = Array.from({ length: 100 }, () => createPowerOnSequence(random));
    expect(new Set(sequences.map((s) => s.duration)).size).toBe(100);
    expect(new Set(sequences.map((s) => s.frames[2][1])).size).toBe(100);
    for (const sequence of sequences) {
      expect(sequence.duration).toBeGreaterThanOrEqual(0.5);
      expect(sequence.duration).toBeLessThanOrEqual(1);
      expect(powerOnIntensity(sequence, 0)).toBe(0);
      expect(powerOnIntensity(sequence, sequence.duration)).toBe(1);
      expect(powerOnIntensity(sequence, 1)).toBe(1);
      for (let time = 0; time < 1; time += 0.01) {
        const power = powerOnIntensity(sequence, time);
        expect(power).toBeGreaterThanOrEqual(0);
        expect(power).toBeLessThanOrEqual(1);
        expect(powerOnIntensity(sequence, time)).toBe(power);
      }
    }
  });
});
