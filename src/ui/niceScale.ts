// "Nice" axis ticks (1, 2, 2.5, 5 × 10^n), so a chart shows €2,000 / €2,500 / €3,000
// instead of €2,733 / €3,674 / €4,616.

export interface NiceScale {
  min: number;
  max: number;
  step: number;
  ticks: number[];
}

function niceStep(rawStep: number): number {
  if (!isFinite(rawStep) || rawStep <= 0) return 1;
  const exp = Math.floor(Math.log10(rawStep));
  const base = Math.pow(10, exp);
  const f = rawStep / base;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * base;
}

/**
 * Round [lo, hi] outward to nice tick boundaries. Tries several step sizes and
 * keeps the one that wastes the least vertical space (3–6 ticks).
 */
export function niceScale(lo: number, hi: number, target = 4): NiceScale {
  if (!isFinite(lo) || !isFinite(hi)) return { min: 0, max: 1, step: 1, ticks: [0, 1] };
  if (hi < lo) [lo, hi] = [hi, lo];
  if (hi === lo) {
    const pad = Math.abs(hi) * 0.1 || 1;
    lo -= pad; hi += pad;
  }
  const build = (step: number): NiceScale => {
    const min = Math.floor(lo / step) * step;
    const max = Math.ceil(hi / step) * step;
    const ticks: number[] = [];
    for (let v = min; v <= max + step / 2; v += step) ticks.push(Math.round(v / step) * step);
    return { min, max, step, ticks };
  };
  const candidates = new Set<number>();
  for (let t = Math.max(2, target - 1); t <= target + 3; t++) candidates.add(niceStep((hi - lo) / t));
  let best: NiceScale | null = null;
  let bestFill = -1;
  for (const step of candidates) {
    const sc = build(step);
    if (sc.ticks.length < 3 || sc.ticks.length > 6) continue;
    const fill = (hi - lo) / (sc.max - sc.min);
    if (fill > bestFill + 1e-9 || (Math.abs(fill - bestFill) < 1e-9 && best && sc.ticks.length < best.ticks.length)) {
      best = sc; bestFill = fill;
    }
  }
  return best ?? build(niceStep((hi - lo) / target));
}

/** Compact currency-free label: 2,500 → "2.5k", 1,200,000 → "1.2M". */
export function compactNumber(v: number): string {
  const a = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  const trim = (n: number) => String(Number(n.toFixed(n < 10 ? 1 : 0)));
  if (a >= 1_000_000) return `${sign}${trim(a / 1_000_000)}M`;
  if (a >= 10_000) return `${sign}${trim(a / 1_000)}k`;
  return `${sign}${Math.round(a).toLocaleString("en-US")}`;
}
