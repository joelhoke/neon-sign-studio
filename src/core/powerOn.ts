// Relative segment lengths and power levels. Each opening gets a new rhythm,
// timing, and brightness envelope; frames only sample that fixed envelope.
const rhythms = {
  'double-pause-single': [
    [4, 0],
    [5, 0.8],
    [5, 0.02],
    [6, 0.9],
    [6, 0.02],
    [28, 0.02],
    [7, 1],
    [8, 0.02],
    [5, 0.02],
    [18, 1],
  ],
  'quick-double': [
    [4, 0],
    [6, 0.85],
    [7, 0.02],
    [7, 1],
    [7, 0.02],
    [12, 0.02],
    [20, 1],
  ],
  hesitant: [
    [7, 0],
    [8, 0.65],
    [7, 0.02],
    [26, 0.02],
    [5, 0.9],
    [5, 0.02],
    [5, 1],
    [6, 0.02],
    [15, 1],
  ],
  sputter: [
    [3, 0],
    [5, 0.65],
    [5, 0.02],
    [5, 0.95],
    [5, 0.02],
    [5, 0.75],
    [6, 0.02],
    [14, 0.02],
    [6, 1],
    [6, 0.02],
    [18, 1],
  ],
} as const;

export interface PowerOnSequence {
  rhythm: keyof typeof rhythms;
  duration: number;
  frames: readonly (readonly [number, number])[];
}

export function createPowerOnSequence(random: () => number = Math.random): PowerOnSequence {
  const names = Object.keys(rhythms) as (keyof typeof rhythms)[];
  const rhythm = names[Math.floor(random() * names.length)];
  const duration = 0.5 + random() * 0.5;
  const segments = rhythms[rhythm].map(([weight, power]) => ({
    weight: weight * (0.75 + random() * 0.5),
    power: power > 0.1 ? power * (0.75 + random() * 0.25) : power,
  }));
  const total = segments.reduce((sum, segment) => sum + segment.weight, 0);
  const frames: [number, number][] = [[0, 0]];
  let elapsed = 0;
  for (const segment of segments) {
    elapsed += segment.weight;
    frames.push([(elapsed / total) * duration, segment.power]);
  }
  frames[frames.length - 1] = [duration, 1];
  return { rhythm, duration, frames };
}

export function powerOnIntensity(sequence: PowerOnSequence, seconds: number): number {
  if (seconds <= 0) return 0;
  const { frames } = sequence;
  for (let i = 1; i < frames.length; i++) {
    const [end, high] = frames[i];
    if (seconds < end) {
      const [start, low] = frames[i - 1];
      const t = (seconds - start) / (end - start);
      return low + (high - low) * t * t * (3 - 2 * t);
    }
  }
  return 1;
}
