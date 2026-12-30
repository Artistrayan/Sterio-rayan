import type { VocalRhythmPlan } from '../types/studio';

export type VocalWordTimingPatch = {
  onsetBeat?: number;
  durationBeats?: number;
};

export function parseBeatInput(value: string): number | null {
  const normalized = value
    .trim()
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[٫،,]/g, '.')
    .replace(/٬/g, '');

  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function updateVocalWordTimingPlan(
  plan: VocalRhythmPlan,
  index: number,
  patch: VocalWordTimingPatch,
): VocalRhythmPlan {
  if (!Number.isInteger(index) || index < 0 || index >= plan.events.length) return plan;

  const events = plan.events.map((event, eventIndex) => {
    if (eventIndex !== index) return event;
    const onsetBeat = patch.onsetBeat === undefined || !Number.isFinite(patch.onsetBeat)
      ? event.onsetBeat
      : Math.max(0, Math.min(4096, patch.onsetBeat));
    const durationBeats = patch.durationBeats === undefined || !Number.isFinite(patch.durationBeats)
      ? event.durationBeats
      : Math.max(0.05, Math.min(16, patch.durationBeats));
    return { ...event, onsetBeat, durationBeats };
  });

  const totalBeats = events.reduce((end, event) => {
    const onset = Number.isFinite(event.onsetBeat) ? Math.max(0, event.onsetBeat) : 0;
    const duration = Number.isFinite(event.durationBeats) ? Math.max(0.05, event.durationBeats) : 0.05;
    const pause = Number.isFinite(event.pauseAfterBeats)
      ? Math.max(0, Math.min(4, event.pauseAfterBeats))
      : 0;
    return Math.max(end, onset + duration + pause);
  }, 0);

  return { ...plan, events, totalBeats: Number(totalBeats.toFixed(4)) };
}
