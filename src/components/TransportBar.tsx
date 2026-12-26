import {
  Headphones,
  Mic,
  Pause,
  Play,
  Repeat,
  Square,
  Timer,
} from 'lucide-react';
import { formatTime } from '../audio/musicTheory';
import type { MusicalKey, ScaleType } from '../types/studio';
import { PERSIAN_NOTE_NAMES } from '../audio/musicTheory';

interface TransportBarProps {
  isRecording: boolean;
  isPlaying: boolean;
  isCountingIn: boolean;
  countInValue: number;
  currentTime: number;
  duration: number;
  loopEnabled: boolean;
  countInEnabled: boolean;
  rawBypass: boolean;
  liveMonitorEnabled: boolean;
  hasActiveTake: boolean;
  bpm: number;
  musicalKey: MusicalKey;
  scale: ScaleType;
  meterLevel: number; // 0..1
  onToggleRecord: () => void;
  onTogglePlay: () => void;
  onStop: () => void;
  onToggleLoop: () => void;
  onToggleCountIn: () => void;
  onToggleRawBypass: () => void;
  onToggleLiveMonitor: () => void;
}

export function TransportBar({
  isRecording,
  isPlaying,
  isCountingIn,
  countInValue,
  currentTime,
  duration,
  loopEnabled,
  countInEnabled,
  rawBypass,
  liveMonitorEnabled,
  hasActiveTake,
  bpm,
  musicalKey,
  scale,
  meterLevel,
  onToggleRecord,
  onTogglePlay,
  onStop,
  onToggleLoop,
  onToggleCountIn,
  onToggleRawBypass,
  onToggleLiveMonitor,
}: TransportBarProps) {
  const meterPct = Math.min(100, Math.round(meterLevel * 100));
  const meterColor =
    meterPct > 90 ? 'bg-[#E05252]' : meterPct > 70 ? 'bg-[#E8A33D]' : 'bg-[#34B87E]';

  const scaleShort: Record<ScaleType, string> = {
    major: 'ماژور',
    minor: 'مینور',
    phrygian_dominant: 'همایون',
    shur: 'شور',
    pentatonic: 'پنتاتونیک',
  };

  return (
    <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-white/[0.08] bg-[#15171C]/95 backdrop-blur-md pb-safe">
      <div className="mx-auto flex h-[60px] max-w-[1440px] items-center justify-between gap-2 px-3 sm:h-16 sm:gap-6 sm:px-6">
        {/* Transport Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleRecord}
            aria-label={isRecording ? 'توقف ضبط' : 'شروع ضبط'}
            className={`flex h-10 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isRecording || isCountingIn
                ? 'bg-[#E05252] text-white'
                : 'bg-[#1C1F26] text-[#F2F3F5] border border-white/[0.1] hover:border-[#E05252]/70 hover:text-[#E05252]'
            }`}
          >
            <Mic className="h-4 w-4" />
            <span className="hidden sm:inline">
              {isCountingIn
                ? `شمارش: ${countInValue}`
                : isRecording
                  ? 'در حال ضبط'
                  : 'ضبط'}
            </span>
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'مکث' : 'پخش'}
            className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#E8A33D] text-[#0E0F12] transition-colors hover:bg-[#F2B963] shrink-0 cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={onStop}
            aria-label="توقف"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.08] bg-[#1C1F26] text-[#A4AAB6] transition-colors hover:text-[#F2F3F5] shrink-0 cursor-pointer"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
          </button>

          <button
            type="button"
            onClick={onToggleLoop}
            title="پخش تکرارشونده"
            className={`hidden h-9 w-9 items-center justify-center rounded-lg border transition-colors sm:flex cursor-pointer ${
              loopEnabled
                ? 'border-[#E8A33D]/60 bg-[#E8A33D]/15 text-[#E8A33D]'
                : 'border-white/[0.08] bg-[#1C1F26] text-[#6F7685] hover:text-[#F2F3F5]'
            }`}
          >
            <Repeat className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleCountIn}
            title="شمارش معکوس مترونوم قبل از ضبط"
            className={`hidden h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors lg:flex cursor-pointer whitespace-nowrap shrink-0 ${
              countInEnabled
                ? 'border-[#E8A33D]/60 bg-[#E8A33D]/15 text-[#E8A33D]'
                : 'border-white/[0.08] bg-[#1C1F26] text-[#6F7685] hover:text-[#F2F3F5]'
            }`}
          >
            <Timer className="h-3.5 w-3.5" />
            <span>شمارش</span>
          </button>
        </div>

        {/* Time & Musical Info */}
        <div className="flex items-center gap-4 min-w-0">
          <div
            dir="ltr"
            className="font-mono text-sm font-medium text-[#F2F3F5] tabular-nums whitespace-nowrap shrink-0"
          >
            {formatTime(currentTime)}
            <span className="mx-1 text-[#6F7685]">/</span>
            <span className="text-[#A4AAB6]">{formatTime(duration)}</span>
          </div>

          <div className="hidden items-center gap-2 text-xs text-[#A4AAB6] lg:flex whitespace-nowrap shrink-0">
            <span dir="ltr" className="font-mono tabular-nums text-[#F2F3F5]">
              {bpm} BPM
            </span>
            <span aria-hidden="true" className="text-[#6F7685]">
              ·
            </span>
            <span>
              گام {PERSIAN_NOTE_NAMES[musicalKey]} {scaleShort[scale]}
            </span>
          </div>
        </div>

        {/* Monitor, A/B Comparison & Output Level Meter */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleLiveMonitor}
            title="پیش‌نمایش زنده صدای افکت‌خورده در هدفون هنگام ضبط"
            className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              liveMonitorEnabled
                ? 'border-[#34B87E]/60 bg-[#34B87E]/15 text-[#34B87E]'
                : 'border-white/[0.08] bg-[#1C1F26] text-[#A4AAB6] hover:text-[#F2F3F5]'
            }`}
          >
            <Headphones className="h-3.5 w-3.5" />
            <span className="hidden md:inline">
              {liveMonitorEnabled ? 'شنود زنده فعال' : 'شنود زنده'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleRawBypass}
            disabled={!hasActiveTake && !liveMonitorEnabled}
            title="مقایسه صدای خام و صدای تنظیم‌شده استودیویی"
            className={`hidden h-9 items-center rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:flex cursor-pointer disabled:opacity-40 ${
              rawBypass
                ? 'border-white/25 bg-white/10 text-[#F2F3F5]'
                : 'border-[#E8A33D]/50 bg-[#E8A33D]/15 text-[#E8A33D]'
            }`}
          >
            {rawBypass ? 'صدای خام (قبل)' : 'هوش مصنوعی (بعد)'}
          </button>

          <div className="hidden w-24 items-center gap-2 xl:flex">
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className={`h-full transition-all duration-75 ${meterColor}`}
                style={{ width: `${meterPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
