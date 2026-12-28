export interface AudioQualityMetrics {
  sampleRateHz: number;
  channels: number;
  durationMs: number;
  peak: number;
  rms: number;
  clippedSampleRatio: number;
  silenceRatio: number;
}
export interface AudioQualityReport {
  passed: boolean;
  issues: string[];
}
export function assessAudioQuality(metrics: AudioQualityMetrics): AudioQualityReport {
  const issues: string[] = [];
  if (!Number.isFinite(metrics.durationMs) || metrics.durationMs < 1000 || metrics.durationMs > 240000) issues.push('duration_out_of_range');
  if (!Number.isInteger(metrics.sampleRateHz) || metrics.sampleRateHz < 16000 || metrics.sampleRateHz > 96000) issues.push('unsupported_sample_rate');
  if (metrics.channels !== 1) issues.push('not_mono');
  if (!Number.isFinite(metrics.peak) || metrics.peak < 0.0001) issues.push('signal_missing');
  if (!Number.isFinite(metrics.rms) || metrics.rms < 0.003) issues.push('signal_too_quiet');
  if (!Number.isFinite(metrics.clippedSampleRatio) || metrics.clippedSampleRatio > 0.001) issues.push('clipping_detected');
  if (!Number.isFinite(metrics.silenceRatio) || metrics.silenceRatio > 0.65) issues.push('excessive_silence');
  return { passed: issues.length === 0, issues };
}
export const AUDIO_QUALITY_ISSUE_LABELS: Record<string, string> = {
  duration_out_of_range: 'مدت هر برداشت باید بین ۱ ثانیه تا ۴ دقیقه باشد.',
  unsupported_sample_rate: 'نرخ نمونه‌برداری باید بین ۱۶ تا ۹۶ کیلوهرتز باشد.',
  not_mono: 'فایل باید تک‌کاناله باشد.',
  signal_missing: 'سیگنال صوتی معتبر شناسایی نشد.',
  signal_too_quiet: 'صدای ضبط‌شده بیش از حد ضعیف است.',
  clipping_detected: 'اعوجاج یا کلیپ‌شدن صدا تشخیص داده شد.',
  excessive_silence: 'سکوت فایل بیش از حد مجاز است.',
};
