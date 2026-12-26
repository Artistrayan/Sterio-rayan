import { useState } from 'react';
import { Download, Loader2, SlidersHorizontal } from 'lucide-react';
import type {
  MasteringSettings,
  MasteringTarget,
  MixerSettings,
} from '../types/studio';
import { SpectrumAnalyzer } from './VisualizerCanvases';

interface MasterExportViewProps {
  songTitle: string;
  mixer: MixerSettings;
  mastering: MasteringSettings;
  rawBypass: boolean;
  hasActiveTake: boolean;
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  onChangeMixer: (patch: Partial<MixerSettings>) => void;
  onChangeMastering: (patch: Partial<MasteringSettings>) => void;
  onToggleRawBypass: () => void;
  onExportWav: (opts: { vocalOnly?: boolean; raw?: boolean }) => Promise<void>;
}

const TARGETS: { id: MasteringTarget; label: string; lufs: string; desc: string }[] = [
  { id: 'streaming', label: 'استاندارد استریم', lufs: '-14 LUFS', desc: 'مناسب اسپاتیفای، یوتیوب و رادیو' },
  { id: 'loud', label: 'پرقدرت و کوبنده', lufs: '-10 LUFS', desc: 'بلند و پرانرژی برای پاپ و ۶/۸' },
  { id: 'natural', label: 'گرم و طبیعی', lufs: '-16 LUFS', desc: 'داینامیک باز برای سنتی و احساسی' },
];

export function MasterExportView({
  songTitle,
  mixer,
  mastering,
  rawBypass,
  hasActiveTake,
  analyser,
  isPlaying,
  onChangeMixer,
  onChangeMastering,
  onToggleRawBypass,
  onExportWav,
}: MasterExportViewProps) {
  const [exportingKind, setExportingKind] = useState<'master' | 'stem' | 'raw' | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const runExport = async (kind: 'master' | 'stem' | 'raw') => {
    setExportMsg(null);
    setExportingKind(kind);
    try {
      await onExportWav({
        vocalOnly: kind === 'stem',
        raw: kind === 'raw',
      });
      setExportMsg(
        kind === 'master'
          ? 'فایل نهایی مسترشده (WAV استریو) آماده و دانلود شد.'
          : kind === 'stem'
            ? 'فایل مجزای صدای خواننده با افکت و هارمونی دانلود شد.'
            : 'فایل مقایسه صدای خام دانلود شد.'
      );
    } catch {
      setExportMsg('در هنگام رندر فایل صوتی خطایی رخ داد. دوباره تلاش کنید.');
    } finally {
      setExportingKind(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Multi-Track Mixer Console */}
      <section className="rounded-xl border border-white/[0.08] bg-[#15171C] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#E8A33D]" />
            <div>
              <h1 className="text-base font-semibold text-[#F2F3F5]">
                میکسر چندکاناله استودیو رایان استریو
              </h1>
              <p className="text-xs text-[#6F7685]">
                تنظیم دقیق تعادل صدای خواننده، هم‌خوانی و موسیقی پس‌زمینه
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleRawBypass}
            className={`rounded-lg border px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
              rawBypass
                ? 'border-white/25 bg-white/10 text-[#F2F3F5]'
                : 'border-[#E8A33D]/50 bg-[#E8A33D]/15 text-[#E8A33D]'
            }`}
          >
            {rawBypass ? 'در حال شنیدن: صدای خام (قبل)' : 'در حال شنیدن: میکس هوش مصنوعی (بعد)'}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <ChannelStrip
            title="صدای اصلی خواننده"
            subtitle="Lead Vocal"
            gain={mixer.vocalGain}
            pan={mixer.vocalPan}
            muted={mixer.vocalMute}
            solo={mixer.vocalSolo}
            onChangeGain={(v) => onChangeMixer({ vocalGain: v })}
            onChangePan={(v) => onChangeMixer({ vocalPan: v })}
            onToggleMute={() => onChangeMixer({ vocalMute: !mixer.vocalMute })}
            onToggleSolo={() => onChangeMixer({ vocalSolo: !mixer.vocalSolo })}
          />
          <ChannelStrip
            title="هم‌خوانی و هارمونی"
            subtitle="Male / Female Choir"
            gain={mixer.harmonyGain}
            pan={mixer.harmonyPan}
            muted={mixer.harmonyMute}
            solo={mixer.harmonySolo}
            onChangeGain={(v) => onChangeMixer({ harmonyGain: v })}
            onChangePan={(v) => onChangeMixer({ harmonyPan: v })}
            onToggleMute={() => onChangeMixer({ harmonyMute: !mixer.harmonyMute })}
            onToggleSolo={() => onChangeMixer({ harmonySolo: !mixer.harmonySolo })}
          />
          <ChannelStrip
            title="موسیقی و ریتم"
            subtitle="Backing Track"
            gain={mixer.musicGain}
            pan={mixer.musicPan}
            muted={mixer.musicMute}
            solo={mixer.musicSolo}
            onChangeGain={(v) => onChangeMixer({ musicGain: v })}
            onChangePan={(v) => onChangeMixer({ musicPan: v })}
            onToggleMute={() => onChangeMixer({ musicMute: !mixer.musicMute })}
            onToggleSolo={() => onChangeMixer({ musicSolo: !mixer.musicSolo })}
            extraToggle={{
              label: 'باز کردن جای خالی برای صدای خواننده (Pocket EQ)',
              checked: mixer.vocalPocketCarve,
              onToggle: () => onChangeMixer({ vocalPocketCarve: !mixer.vocalPocketCarve }),
            }}
          />
        </div>
      </section>

      {/* Mastering Bus & Spectrum Analyzer */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-white/[0.08] bg-[#15171C] p-5 space-y-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#F2F3F5]">
                مسترینگ نهایی و لیمیتر هوشمند
              </h2>
              <p className="text-xs text-[#6F7685]">
                بلندی استاندارد، درخشش متوازن و جلوگیری از دیستورشن
              </p>
            </div>
            <label className="flex items-center gap-2 text-xs text-[#F2F3F5] cursor-pointer">
              <input
                type="checkbox"
                checked={mastering.enabled}
                onChange={(e) => onChangeMastering({ enabled: e.target.checked })}
                className="accent-[#E8A33D]"
              />
              <span>فعال‌سازی مسترینگ</span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {TARGETS.map((t) => {
              const active = mastering.target === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onChangeMastering({ target: t.id })}
                  className={`rounded-lg border p-3 text-right transition-colors cursor-pointer ${
                    active
                      ? 'border-[#E8A33D] bg-[#E8A33D]/14 text-[#F2F3F5]'
                      : 'border-white/[0.08] bg-[#1C1F26] text-[#A4AAB6] hover:text-[#F2F3F5]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{t.label}</span>
                    <span dir="ltr" className="font-mono text-[11px] text-[#E8A33D]">
                      {t.lufs}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-[#6F7685]">{t.desc}</div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#A4AAB6]">فشرده‌سازی و حجم لیمیتر</span>
                <span dir="ltr" className="font-mono tabular-nums text-[#F2F3F5]">
                  {mastering.limiterDrive}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={mastering.limiterDrive}
                onChange={(e) =>
                  onChangeMastering({ limiterDrive: Number(e.target.value) })
                }
                className="studio-slider w-full"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#A4AAB6]">پهنای استریو نهایی</span>
                <span dir="ltr" className="font-mono tabular-nums text-[#F2F3F5]">
                  {mastering.stereoWidth}%
                </span>
              </div>
              <input
                type="range"
                min={50}
                max={150}
                value={mastering.stereoWidth}
                onChange={(e) =>
                  onChangeMastering({ stereoWidth: Number(e.target.value) })
                }
                className="studio-slider w-full"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[#A4AAB6]">رنگ نهایی مستر:</span>
            {([
              { id: 'warm', label: 'گرم و آنالوگ' },
              { id: 'balanced', label: 'متعادل استودیویی' },
              { id: 'bright', label: 'روشن و درخشان' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeMastering({ tilt: opt.id })}
                className={`rounded-lg border px-3 py-1.5 cursor-pointer ${
                  mastering.tilt === opt.id
                    ? 'border-[#E8A33D] bg-[#E8A33D]/15 text-[#E8A33D]'
                    : 'border-white/[0.08] bg-[#1C1F26] text-[#A4AAB6] hover:text-[#F2F3F5]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <div className="text-xs text-[#6F7685]">آنالایزر زنده طیف فرکانس</div>
            <SpectrumAnalyzer analyser={analyser} isActive={isPlaying} />
          </div>
        </section>

        {/* Export Panel */}
        <section className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#15171C] p-5 space-y-5 lg:col-span-5">
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-[#F2F3F5]">
              خروجی و دانلود نهایی ترانه
            </h2>
            <p className="text-xs leading-relaxed text-[#A4AAB6]">
              تمامی تنظیمات اصلاح کوک (Auto-Tune)، تغییر تن زن و مرد، هم‌خوانی چندصدایی، اکولایزر، کمپرسور، ریورب، موسیقی پس‌زمینه و مسترینگ در یک فایل صوتی باکیفیت{' '}
              <span dir="ltr" className="font-mono text-[#F2F3F5]">
                44.1 kHz / 16-bit WAV
              </span>{' '}
              رندر می‌شوند.
            </p>
            <div className="rounded-lg bg-[#0E0F12] border border-white/[0.06] p-3 text-xs space-y-1 text-[#A4AAB6]">
              <div>
                نام اثر: <strong className="text-[#F2F3F5]">{songTitle}</strong>
              </div>
              <div>
                وضعیت ضبط آواز:{' '}
                <strong className={hasActiveTake ? 'text-[#34B87E]' : 'text-[#E8A33D]'}>
                  {hasActiveTake ? 'آماده رندر با صدای خواننده' : 'فقط خروجی موسیقی (هنوز صدایی ضبط نشده)'}
                </strong>
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => runExport('master')}
              disabled={exportingKind !== null}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#E8A33D] px-4 py-3 text-sm font-semibold text-[#0E0F12] transition-colors hover:bg-[#F2B963] disabled:opacity-60 cursor-pointer"
            >
              {exportingKind === 'master' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>
                {exportingKind === 'master'
                  ? 'در حال رندر نسخه نهایی...'
                  : 'دانلود آهنگ کامل مسترشده (WAV)'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => runExport('stem')}
              disabled={!hasActiveTake || exportingKind !== null}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/[0.12] bg-[#1C1F26] px-4 py-2.5 text-xs font-medium text-[#F2F3F5] hover:border-white/25 disabled:opacity-40 cursor-pointer"
            >
              {exportingKind === 'stem' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>دانلود فقط صدای خواننده و هارمونی (Stem)</span>
            </button>

            <button
              type="button"
              onClick={() => runExport('raw')}
              disabled={!hasActiveTake || exportingKind !== null}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/[0.08] bg-transparent px-4 py-2 text-xs text-[#A4AAB6] hover:text-[#F2F3F5] disabled:opacity-40 cursor-pointer"
            >
              {exportingKind === 'raw' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>دانلود نسخه خام بدون افکت (برای مقایسه)</span>
            </button>

            {exportMsg && (
              <div className="rounded-lg border border-[#34B87E]/30 bg-[#34B87E]/10 p-3 text-xs text-[#34B87E]">
                {exportMsg}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

interface ChannelStripProps {
  title: string;
  subtitle: string;
  gain: number;
  pan: number;
  muted: boolean;
  solo: boolean;
  onChangeGain: (v: number) => void;
  onChangePan: (v: number) => void;
  onToggleMute: () => void;
  onToggleSolo: () => void;
  extraToggle?: { label: string; checked: boolean; onToggle: () => void };
}

function ChannelStrip({
  title,
  subtitle,
  gain,
  pan,
  muted,
  solo,
  onChangeGain,
  onChangePan,
  onToggleMute,
  onToggleSolo,
  extraToggle,
}: ChannelStripProps) {
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-white/[0.08] bg-[#0E0F12]/80 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-sm font-semibold text-[#F2F3F5]">{title}</div>
          <div dir="ltr" className="text-right font-mono text-[10px] text-[#6F7685]">
            {subtitle}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleMute}
            className={`h-7 w-7 rounded text-[11px] font-semibold cursor-pointer ${
              muted
                ? 'bg-[#E05252] text-white'
                : 'bg-[#1C1F26] text-[#A4AAB6] hover:text-[#F2F3F5]'
            }`}
            title="بی‌صدا"
          >
            M
          </button>
          <button
            type="button"
            onClick={onToggleSolo}
            className={`h-7 w-7 rounded text-[11px] font-semibold cursor-pointer ${
              solo
                ? 'bg-[#E8A33D] text-[#0E0F12]'
                : 'bg-[#1C1F26] text-[#A4AAB6] hover:text-[#F2F3F5]'
            }`}
            title="شنیدن تک‌کانال"
          >
            S
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#A4AAB6]">ولوم</span>
          <span dir="ltr" className="font-mono tabular-nums text-[#F2F3F5]">
            {Math.round(gain * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={1.4}
          step={0.02}
          value={gain}
          onChange={(e) => onChangeGain(Number(e.target.value))}
          className="studio-slider w-full"
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#A4AAB6]">پخش استریو (چپ / راست)</span>
          <span dir="ltr" className="font-mono tabular-nums text-[#F2F3F5]">
            {pan === 0 ? 'C' : pan < 0 ? `L${Math.round(-pan * 100)}` : `R${Math.round(pan * 100)}`}
          </span>
        </div>
        <input
          type="range"
          min={-1}
          max={1}
          step={0.05}
          value={pan}
          onChange={(e) => onChangePan(Number(e.target.value))}
          className="studio-slider w-full"
        />
      </div>

      {extraToggle && (
        <label className="mt-auto flex items-center gap-2 border-t border-white/[0.06] pt-3 text-[11px] text-[#A4AAB6] cursor-pointer">
          <input
            type="checkbox"
            checked={extraToggle.checked}
            onChange={extraToggle.onToggle}
            className="accent-[#E8A33D]"
          />
          <span>{extraToggle.label}</span>
        </label>
      )}
    </div>
  );
}
