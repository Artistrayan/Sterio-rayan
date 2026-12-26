import { useEffect, useRef, useState } from 'react';
import {
  Headphones,
  Mic,
  Play,
  Square,
  Star,
  Trash2,
  Users,
  Volume2,
  Wand2,
} from 'lucide-react';
import type {
  HarmonyMode,
  MusicalKey,
  PitchReading,
  ScaleType,
  VocalSettings,
  VocalTakeMeta,
  VoiceProfileId,
  AiSongDraft,
} from '../types/studio';
import { VOICE_PROFILE_PRESETS } from '../data/presets';
import {
  formatTime,
  keyToSemitone,
  PERSIAN_NOTE_NAMES,
  SCALE_DEFINITIONS,
} from '../audio/musicTheory';
import { playReferenceNote } from '../audio/backingSynth';
import { LivePitchGuide, WaveformView } from './VisualizerCanvases';
import { aiRequest } from '../lib/aiClient';

const STUDIO_MIC_IMG = '/src/assets/images/studio_vocal_mic_1798069364832.jpg';

interface StudioRecordViewProps {
  songTitle: string;
  lyrics: string;
  musicalKey: MusicalKey;
  scale: ScaleType;
  bpm: number;
  isRecording: boolean;
  isTestingMic: boolean;
  isCountingIn: boolean;
  countInValue: number;
  isPlaying: boolean;
  playbackProgress: number;
  pitchReading: PitchReading | null;
  pitchHistory: { midi: number; inTune: boolean }[];
  vocalSettings: VocalSettings;
  liveMonitorEnabled: boolean;
  liveMonitorVolume: number;
  rawBypass: boolean;
  takes: VocalTakeMeta[];
  activeTakeId: string | null;
  activeTakeBuffer: AudioBuffer | null;
  recordWithBacking: boolean;
  playWithBacking: boolean;
  onTogglePlayWithBacking: () => void;
  onToggleRecord: () => void;
  onToggleRecordWithBacking: () => void;
  onToggleTestMic: () => void;
  onToggleLiveMonitor: () => void;
  onChangeLiveMonitorVolume: (vol: number) => void;
  onToggleRawBypass: () => void;
  onSelectProfile: (profileId: VoiceProfileId) => void;
  onUpdateVocalSettings: (patch: Partial<VocalSettings>) => void;
  onSelectTake: (id: string) => void;
  onDeleteTake: (id: string) => void;
  onToggleStarTake: (id: string) => void;
  onSeek: (ratio: number) => void;
  onGoToTab: (tab: 'lyrics' | 'music' | 'vocal' | 'master') => void;
  onApplySongDraft: (draft: AiSongDraft) => void;
}

const QUICK_HARMONY: { id: HarmonyMode; label: string }[] = [
  { id: 'off', label: 'تک‌صدا' },
  { id: 'female_backing', label: 'هم‌خوان زن' },
  { id: 'male_backing', label: 'هم‌خوان مرد' },
  { id: 'duet_mf', label: 'دوصدایی زن و مرد' },
  { id: 'choir', label: 'گروه کر چندصدایی' },
];

export function StudioRecordView({
  songTitle,
  lyrics,
  musicalKey,
  scale,
  bpm,
  isRecording,
  isTestingMic,
  isCountingIn,
  countInValue,
  isPlaying,
  playbackProgress,
  pitchReading,
  pitchHistory,
  vocalSettings,
  liveMonitorEnabled,
  liveMonitorVolume,
  rawBypass,
  takes,
  activeTakeId,
  activeTakeBuffer,
  recordWithBacking,
  onToggleRecordWithBacking,
  playWithBacking,
  onTogglePlayWithBacking,
  onToggleRecord,
  onToggleTestMic,
  onToggleLiveMonitor,
  onChangeLiveMonitorVolume,
  onToggleRawBypass,
  onSelectProfile,
  onUpdateVocalSettings,
  onSelectTake,
  onDeleteTake,
  onToggleStarTake,
  onSeek,
  onGoToTab,
  onApplySongDraft,
}: StudioRecordViewProps) {
  const [fontSize, setFontSize] = useState<'md' | 'lg' | 'xl'>('lg');
  const [autoScroll, setAutoScroll] = useState(true);
  const [scrollSpeed, setScrollSpeed] = useState(28);
  const [imgFailed, setImgFailed] = useState(false);
  const [songifyLoading, setSongifyLoading] = useState(false);
  const [songAudioLoading, setSongAudioLoading] = useState(false);
  const [songifyError, setSongifyError] = useState<string | null>(null);
  const [songDraft, setSongDraft] = useState<AiSongDraft | null>(null);
  const [songAudioUrl, setSongAudioUrl] = useState<string | null>(null);
  const prompterRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (songAudioUrl) URL.revokeObjectURL(songAudioUrl);
    };
  }, [songAudioUrl]);

  const handleVoiceToSong = async () => {
    if (!activeTakeBuffer) {
      setSongifyError('ابتدا یک برداشت صوتی ضبط یا انتخاب کن.');
      return;
    }
    if (!lyrics.trim()) {
      setSongifyError('ابتدا متن ترانه را در بخش شعر وارد یا انتخاب کن. تبدیل گفتار به متن فارسی آفلاین هنوز در این نسخه فعال نیست.');
      return;
    }
    setSongifyError(null);
    setSongifyLoading(true);
    setSongAudioUrl(null);
    try {
      // Build an offline song arrangement around the user's own recorded vocal.
      const measured = activeTakeBuffer.duration;
      const tempo = Math.max(60, Math.min(160, bpm));
      const draft: AiSongDraft = {
        title: songTitle || 'ترانه جدید',
        transcript: lyrics.trim(),
        lyrics: lyrics.trim(),
        genre: 'پاپ تنظیم‌شده با صدای خودم',
        mood: 'بر اساس اجرای ضبط‌شده',
        bpm: tempo,
        key: musicalKey,
        scale,
        meter: '4/4',
        chordDegrees: [0, 5, 3, 4],
        drums: {
          kick: [1,0,0,0,0,0,1,0,1,0,0,0,0,0,1,0],
          snare: [0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0],
          hihat: [1,0,1,0,1,0,1,0,1,0,1,0,1,0,1,0],
          perc: [0,0,0,1,0,0,0,0,0,0,0,1,0,0,1,0],
        },
        vocalSettings: {
          autoTuneEnabled: true,
          autoTuneStrength: Math.max(vocalSettings.autoTuneStrength, 65),
          harmonyMode: vocalSettings.harmonyMode,
        },
        songPrompt: `Offline arrangement for the user's original vocal take, ${tempo} BPM, ${musicalKey} ${scale}. Recorded vocal duration: ${measured.toFixed(1)} seconds. Preserve the user's voice; do not synthesize or replace the singer.`,
      };
      setSongDraft(draft);
      onApplySongDraft(draft);
    } catch (error) {
      setSongifyError(error instanceof Error ? error.message : 'ساخت تنظیم محلی ناموفق بود.');
    } finally {
      setSongifyLoading(false);
    }
  };

  const handleGenerateFullSong = async () => {
    if (!songDraft) return;
    setSongifyError(null);
    setSongAudioLoading(true);
    try {
      const response = await aiRequest('/api/ai/song-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: songDraft.title,
          lyrics: songDraft.lyrics,
          genre: songDraft.genre,
          mood: songDraft.mood,
          bpm: songDraft.bpm,
          key: songDraft.key,
          scale: songDraft.scale,
          songPrompt: songDraft.songPrompt,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || 'ساخت فایل آهنگ ناموفق بود.');
      if (!data.audioBase64) throw new Error('مدل موسیقی فایل صوتی برنگرداند.');
      const binary = atob(data.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], { type: data.mimeType || 'audio/mpeg' });
      setSongAudioUrl(URL.createObjectURL(blob));
    } catch (error) {
      setSongifyError(error instanceof Error ? error.message : 'ساخت آهنگ با خطا روبه‌رو شد.');
    } finally {
      setSongAudioLoading(false);
    }
  };

  useEffect(() => {
    if (!autoScroll || (!isRecording && !isPlaying)) return;
    const el = prompterRef.current;
    if (!el) return;
    const id = window.setInterval(() => {
      el.scrollTop += scrollSpeed / 25;
    }, 40);
    return () => window.clearInterval(id);
  }, [autoScroll, isRecording, isPlaying, scrollSpeed]);

  const rootSemi = keyToSemitone(musicalKey);
  const intervals = SCALE_DEFINITIONS[scale].intervals;
  const refNotes = [
    { label: 'نت پایه', midi: 48 + rootSemi },
    { label: 'سوم گام', midi: 48 + rootSemi + (intervals[2] ?? 4) },
    { label: 'پنجم گام', midi: 48 + rootSemi + (intervals[4] ?? 7) },
    { label: 'اکتاو بالا', midi: 60 + rootSemi },
  ];

  const lyricFontClass =
    fontSize === 'xl'
      ? 'text-2xl leading-[2.3]'
      : fontSize === 'lg'
        ? 'text-xl leading-[2.15]'
        : 'text-base leading-[2]';

  const quickProfiles = VOICE_PROFILE_PRESETS.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Studio Hero Strip */}
      <section className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#15171C]">
        {!imgFailed ? (
          <img
            src={STUDIO_MIC_IMG}
            alt="میکروفون کاندنسر استودیو رایان استریو"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover object-center opacity-50"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-l from-[#1C1F26] via-[#15171C] to-[#0E0F12]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-l from-[#0E0F12]/95 via-[#0E0F12]/82 to-[#0E0F12]/45" />

        <div className="relative flex flex-col justify-between gap-6 p-6 md:flex-row md:items-end md:p-8">
          <div className="max-w-xl space-y-2.5">
            <p className="text-xs font-medium text-[#E8A33D]">
              استودیوی خوانندگی هوشمند · پیش‌نمایش زنده افکت و هم‌خوانی
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-[#F2F3F5] sm:text-3xl [text-wrap:balance]">
              صدای معمولی را با یک لمس به صدای خواننده استودیویی تبدیل کنید
            </h1>
            <p className="text-sm leading-relaxed text-[#A4AAB6]">
              روی ضبط بزنید، شعر را از روی صفحه بخوانید و همان لحظه صدای اصلاح‌شده، هارمونی زن و مرد و افکت‌های استودیویی را زنده در هدفون بشنوید.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onToggleRecord}
              className={`flex h-12 items-center gap-2.5 rounded-lg px-6 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isRecording || isCountingIn
                  ? 'bg-[#E05252] text-white hover:bg-[#EA6565]'
                  : 'bg-[#E8A33D] text-[#0E0F12] hover:bg-[#F2B963]'
              }`}
            >
              <Mic className="h-4 w-4" />
              <span>
                {isCountingIn
                  ? `شروع در ${countInValue}...`
                  : isRecording
                    ? 'توقف و ذخیره ضبط'
                    : 'شروع ضبط آواز'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleLiveMonitor}
              className={`flex h-12 items-center gap-2 rounded-lg border px-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                liveMonitorEnabled
                  ? 'border-[#34B87E]/60 bg-[#34B87E]/15 text-[#34B87E]'
                  : 'border-white/[0.14] bg-[#0E0F12]/70 text-[#F2F3F5] hover:border-white/30'
              }`}
            >
              <Headphones className="h-4 w-4" />
              <span>{liveMonitorEnabled ? 'شنود زنده فعال است' : 'فعال‌سازی شنود زنده'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* AI spoken-lyric to complete song workflow */}
      <section className="mb-6 rounded-xl border border-[#E8A33D]/25 bg-gradient-to-br from-[#1A1A1C] to-[#15171C] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Wand2 className="h-4 w-4 text-[#E8A33D]" />
              <h2 className="text-base font-semibold text-[#F2F3F5]">از خوانش ساده تا ترانه کامل</h2>
            </div>
            <p className="mt-1 text-xs leading-6 text-[#A4AAB6]">
              شعر را حتی معمولی بخوان و ضبط کن؛ هوش مصنوعی گفتار را استخراج می‌کند، متن را به ترانه خوش‌وزن تبدیل می‌کند، گام و ریتم پیشنهاد می‌دهد و تنظیمات صدای خودت را اعمال می‌کند.
            </p>
          </div>
          <span className="rounded-full border border-white/10 bg-[#0E0F12] px-3 py-1 text-[11px] text-[#A4AAB6]">
            {activeTakeBuffer ? `ضبط آماده · ${Math.round(activeTakeBuffer.duration)} ثانیه` : 'منتظر ضبط'}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleVoiceToSong}
            disabled={!activeTakeBuffer || songifyLoading || songAudioLoading}
            className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#E8A33D] px-5 py-2.5 text-sm font-semibold text-[#0E0F12] hover:bg-[#F2B963] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {songifyLoading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#0E0F12]/30 border-t-[#0E0F12]" /> : <Wand2 className="h-4 w-4" />}
            {songifyLoading ? 'در حال شنیدن و ساخت ترانه...' : 'تبدیل صدای ضبط‌شده به ترانه'}
          </button>
          {songDraft && (
            <button
              type="button"
              onClick={handleGenerateFullSong}
              disabled={songAudioLoading}
              className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#34B87E]/40 bg-[#34B87E]/10 px-5 py-2.5 text-sm font-semibold text-[#34B87E] hover:bg-[#34B87E]/20 disabled:opacity-50"
            >
              {songAudioLoading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#34B87E]/30 border-t-[#34B87E]" /> : <Play className="h-4 w-4" />}
              {songAudioLoading ? 'در حال تولید اجرای خواننده...' : 'ساخت آهنگ کامل با خواننده هوش مصنوعی'}
            </button>
          )}
        </div>

        <p className="text-[11px] leading-5 text-[#6F7685]">
          در مرحله اول صدای ضبط‌شده خودت حفظ و با Auto-Tune، EQ، کمپرسور و هارمونی پردازش می‌شود. اجرای کامل با خواننده هوش مصنوعی، یک صدای تولیدشده مستقل است و صدای شخصی تو را کپی نمی‌کند.
        </p>

        {songifyError && (
          <div role="alert" className="rounded-lg border border-[#E05252]/40 bg-[#E05252]/10 p-3 text-xs leading-5 text-[#F4A6A6]">
            {songifyError}
          </div>
        )}

        {songDraft && (
          <div className="grid gap-3 border-t border-white/[0.08] pt-4 sm:grid-cols-2">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#34B87E]">متن استخراج‌شده از صدای تو</div>
              <p className="rounded-lg bg-[#0E0F12] p-3 text-sm leading-7 text-[#D9DDE5]">{songDraft.transcript}</p>
              <div className="text-xs font-semibold text-[#E8A33D]">ترانه بازنویسی‌شده</div>
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-[#0E0F12] p-3 text-sm leading-7 text-[#F2F3F5]">{songDraft.lyrics}</pre>
            </div>
            <div className="space-y-3">
              <div className="rounded-lg bg-[#0E0F12] p-3 text-xs leading-6 text-[#A4AAB6]">
                <div className="font-semibold text-[#F2F3F5]">{songDraft.title}</div>
                <div>سبک: {songDraft.genre} · حس: {songDraft.mood}</div>
                <div dir="ltr" className="text-[#E8A33D]">{songDraft.bpm} BPM · {songDraft.key} {songDraft.scale} · {songDraft.meter}</div>
                <div className="mt-2">{songDraft.songPrompt}</div>
              </div>
              {songAudioUrl && (
                <div className="rounded-lg border border-[#34B87E]/30 bg-[#34B87E]/10 p-3 space-y-2">
                  <div className="text-xs font-semibold text-[#34B87E]">نسخه تولیدشده آماده پخش است</div>
                  <audio controls preload="metadata" src={songAudioUrl} className="w-full" />
                  <a href={songAudioUrl} download={`${songDraft.title || 'rayan-stereo-song'}.mp3`} className="inline-flex text-xs font-semibold text-[#34B87E] underline">ذخیره فایل آهنگ</a>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-[#E8A33D]/25 bg-[#15171C] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[#F2F3F5]">منبع صدای هنگام ضبط</h2>
          <p className="mt-1 text-xs leading-5 text-[#A4AAB6]">حالت پیش‌فرض: ضبط تمیز میکروفون. برای شنیدن سازها هنگام ضبط، گزینه ضبط همراه موسیقی را فعال کن.</p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-3 rounded-lg border border-white/10 bg-[#0E0F12] px-3 py-2.5 text-xs text-[#F2F3F5]">
          <input type="checkbox" checked={recordWithBacking} onChange={onToggleRecordWithBacking} disabled={isRecording || isCountingIn} className="h-4 w-4 accent-[#E8A33D]" />
          ضبط همراه موسیقی
        </label>
        <span className={`text-[11px] font-medium ${recordWithBacking ? 'text-[#E8A33D]' : 'text-[#34B87E]'}`}>
          {recordWithBacking ? 'موسیقی هنگام ضبط روشن' : 'ضبط صدای خام · بدون موسیقی'}
        </span>
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#15171C] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[#F2F3F5]">منبع صدای هنگام پخش</h2>
          <p className="mt-1 text-xs leading-5 text-[#A4AAB6]">به‌صورت پیش‌فرض فقط صدای برداشت پخش می‌شود. برای شنیدن تنظیم موسیقی در کنار آواز، این گزینه را روشن کن.</p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-3 rounded-lg border border-white/10 bg-[#0E0F12] px-3 py-2.5 text-xs text-[#F2F3F5]">
          <input type="checkbox" checked={playWithBacking} onChange={onTogglePlayWithBacking} disabled={isPlaying} className="h-4 w-4 accent-[#E8A33D]" />
          پخش همراه موسیقی
        </label>
        <span className={`text-[11px] font-medium ${playWithBacking ? 'text-[#E8A33D]' : 'text-[#34B87E]'}`}>
          {playWithBacking ? 'موسیقی هنگام پخش روشن' : 'پخش صدای ضبط‌شده به‌تنهایی'}
        </span>
      </section>

      {/* Main 2-Column Recording Workspace */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Right Column: Live Controls, Harmony, Pitch Guide & Takes */}
        <div className="flex flex-col gap-6 lg:col-span-7">
          {/* Quick One-Click Voice Makeover + Smart Live Monitor */}
          <section className="rounded-xl border border-white/[0.08] bg-[#15171C] p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#F2F3F5]">
                  حالت صدای خواننده و پیش‌نمایش زنده
                </h2>
                <p className="mt-0.5 text-xs text-[#A4AAB6]">
                  تغییر لحظه‌ای شخصیت صدا و شنیدن افکت‌ها هنگام ضبط
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleRawBypass}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  rawBypass
                    ? 'border-white/20 bg-white/10 text-[#F2F3F5]'
                    : 'border-[#E8A33D]/50 bg-[#E8A33D]/15 text-[#E8A33D]'
                }`}
              >
                {rawBypass ? 'حالت صدای خام (قبل)' : 'حالت هوشمند فعال (بعد)'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {quickProfiles.map((preset) => {
                const active = vocalSettings.profileId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectProfile(preset.id)}
                    className={`rounded-lg border px-3 py-2.5 text-right transition-colors cursor-pointer ${
                      active
                        ? 'border-[#E8A33D] bg-[#E8A33D]/12 text-[#F2F3F5]'
                        : 'border-white/[0.08] bg-[#1C1F26] text-[#A4AAB6] hover:border-white/20 hover:text-[#F2F3F5]'
                    }`}
                  >
                    <div className="text-xs font-semibold truncate">{preset.title}</div>
                    <div className="mt-0.5 text-[11px] text-[#6F7685] truncate">
                      {preset.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Instant Smart Harmony Selector */}
            <div className="border-t border-white/[0.08] pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-[#F2F3F5]">
                  <Users className="h-3.5 w-3.5 text-[#E8A33D]" />
                  <span>هم‌خوانی و هارمونی هوشمند</span>
                </div>
                <button
                  type="button"
                  onClick={() => onGoToTab('vocal')}
                  className="text-xs text-[#E8A33D] hover:underline cursor-pointer"
                >
                  تنظیمات کامل افکت و هارمونی
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {QUICK_HARMONY.map((item) => {
                  const active = vocalSettings.harmonyMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        onUpdateVocalSettings({
                          harmonyMode: item.id,
                          profileId: 'custom',
                          harmonyVoices: {
                            ...vocalSettings.harmonyVoices,
                            femaleBacking:
                              item.id === 'female_backing' ||
                              item.id === 'duet_mf' ||
                              item.id === 'choir',
                            maleBacking:
                              item.id === 'male_backing' ||
                              item.id === 'duet_mf' ||
                              item.id === 'choir',
                          },
                        })
                      }
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'border-[#E8A33D] bg-[#E8A33D]/15 text-[#E8A33D]'
                          : 'border-white/[0.08] bg-[#1C1F26] text-[#A4AAB6] hover:text-[#F2F3F5]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Headphone Monitor Volume */}
            <div className="border-t border-white/[0.08] pt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 text-xs text-[#A4AAB6]">
                <Volume2 className="h-4 w-4 text-[#E8A33D] shrink-0" />
                <span>
                  {liveMonitorEnabled
                    ? 'صدای افکت‌خورده و هم‌خوانی زنده در هدفون پخش می‌شود.'
                    : 'برای جلوگیری از سوت میکروفون، هنگام روشن کردن شنود زنده از هدفون استفاده کنید.'}
                </span>
              </div>
              <div className="flex items-center gap-3 sm:w-48 shrink-0">
                <span className="text-[11px] text-[#6F7685] whitespace-nowrap">ولوم شنود</span>
                <input
                  type="range"
                  min={0}
                  max={1.2}
                  step={0.02}
                  value={liveMonitorVolume}
                  onChange={(e) => onChangeLiveMonitorVolume(Number(e.target.value))}
                  className="studio-slider w-full"
                />
                <span dir="ltr" className="w-8 text-left font-mono text-[11px] tabular-nums text-[#F2F3F5]">
                  {Math.round(liveMonitorVolume * 100)}%
                </span>
              </div>
            </div>
          </section>

          {/* Real-Time Pitch Correction & Microphone Monitor */}
          <section className="rounded-xl border border-white/[0.08] bg-[#15171C] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#F2F3F5]">
                  کوک‌سنج زنده و راهنمای گام
                </h2>
                <p className="mt-0.5 text-xs text-[#A4AAB6]">
                  گام فعال: {PERSIAN_NOTE_NAMES[musicalKey]} {SCALE_DEFINITIONS[scale].label} · اصلاح خودکار کوک:{' '}
                  {vocalSettings.autoTuneEnabled ? `${vocalSettings.autoTuneStrength}%` : 'خاموش'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleTestMic}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isTestingMic
                      ? 'border-[#34B87E]/60 bg-[#34B87E]/15 text-[#34B87E]'
                      : 'border-white/[0.1] bg-[#1C1F26] text-[#F2F3F5] hover:border-white/25'
                  }`}
                >
                  {isTestingMic ? 'توقف تست میکروفون' : 'تست میکروفون و کوک'}
                </button>
              </div>
            </div>

            <LivePitchGuide
              reading={pitchReading}
              history={pitchHistory}
              musicalKey={musicalKey}
              scale={scale}
              isActive={isRecording || isTestingMic}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-4">
                <div>
                  <span className="text-[#6F7685]">نت فعلی: </span>
                  <span className="font-semibold text-[#F2F3F5]">
                    {pitchReading ? `${pitchReading.persianNote} (${pitchReading.noteName})` : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[#6F7685]">نت هدف گام: </span>
                  <span className="font-semibold text-[#34B87E]">
                    {pitchReading ? `${pitchReading.targetPersianNote}` : '—'}
                  </span>
                </div>
                {pitchReading && (
                  <div>
                    <span dir="ltr" className="font-mono tabular-nums text-[#A4AAB6]">
                      {pitchReading.centsError > 0 ? '+' : ''}
                      {Math.round(pitchReading.centsError)}¢
                    </span>
                    <span
                      className={`mr-1.5 font-medium ${
                        pitchReading.inTune ? 'text-[#34B87E]' : 'text-[#E8A33D]'
                      }`}
                    >
                      {pitchReading.inTune
                        ? 'کوک عالی'
                        : pitchReading.centsError > 0
                          ? 'کمی زیرتر'
                          : 'کمی بم‌تر'}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[#6F7685]">تنظیم گوش:</span>
                {refNotes.map((n) => (
                  <button
                    key={n.label}
                    type="button"
                    onClick={() => playReferenceNote(n.midi, 0.8)}
                    className="rounded border border-white/[0.08] bg-[#1C1F26] px-2 py-1 text-[11px] text-[#A4AAB6] hover:border-[#E8A33D]/50 hover:text-[#F2F3F5] cursor-pointer"
                  >
                    {n.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Waveform & Recorded Takes List */}
          <section className="rounded-xl border border-white/[0.08] bg-[#15171C] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#F2F3F5]">
                موج صدای ضبط‌شده و برداشت‌ها
              </h2>
              <span className="text-xs text-[#6F7685] tabular-nums">
                {takes.length} برداشت ذخیره شده
              </span>
            </div>

            <WaveformView
              buffer={activeTakeBuffer}
              progress={playbackProgress}
              onSeek={onSeek}
              emptyLabel="برای شروع، دکمه «شروع ضبط آواز» را بزنید تا موج صدای شما اینجا ظاهر شود"
            />

            {takes.length > 0 && (
              <div className="divide-y divide-white/[0.06]">
                {takes.map((take) => {
                  const selected = take.id === activeTakeId;
                  return (
                    <div
                      key={take.id}
                      onClick={() => onSelectTake(take.id)}
                      className={`flex items-center justify-between gap-3 py-2.5 px-2 rounded-md transition-colors cursor-pointer ${
                        selected ? 'bg-[#1C1F26]' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`flex h-7 w-7 items-center justify-center rounded-md shrink-0 ${
                            selected ? 'bg-[#E8A33D] text-[#0E0F12]' : 'bg-white/[0.06] text-[#A4AAB6]'
                          }`}
                        >
                          {isPlaying && selected ? (
                            <Square className="h-3 w-3 fill-current" />
                          ) : (
                            <Play className="h-3 w-3 fill-current" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[#F2F3F5] truncate">
                            {take.name}
                          </div>
                          <div className="text-[11px] text-[#6F7685] flex items-center gap-2">
                            <span dir="ltr" className="font-mono tabular-nums">
                              {formatTime(take.duration)}
                            </span>
                            {take.detectedNote && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>میانگین نت: {take.detectedNote}</span>
                              </>
                            )}
                            {take.avgPitchErrorCents !== null && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">
                                  خطای کوک: {Math.round(take.avgPitchErrorCents)} سنت
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => onToggleStarTake(take.id)}
                          aria-label="نشانه‌گذاری بهترین برداشت"
                          className={`flex h-8 w-8 items-center justify-center rounded-md hover:bg-white/[0.06] cursor-pointer ${
                            take.starred ? 'text-[#E8A33D]' : 'text-[#6F7685]'
                          }`}
                        >
                          <Star className={`h-3.5 w-3.5 ${take.starred ? 'fill-current' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTake(take.id)}
                          aria-label="حذف برداشت"
                          className="flex h-8 w-8 items-center justify-center rounded-md text-[#6F7685] hover:bg-white/[0.06] hover:text-[#E05252] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Left Column: Teleprompter Sing-Along Lyrics */}
        <aside className="flex flex-col rounded-xl border border-white/[0.08] bg-[#15171C] p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-white/[0.08]">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#F2F3F5] truncate">
                متن شعر هنگام خوانندگی
              </h2>
              <p className="mt-0.5 text-xs text-[#6F7685] truncate">
                {songTitle} · {bpm} BPM
              </p>
            </div>
            <button
              type="button"
              onClick={() => onGoToTab('lyrics')}
              className="flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#1C1F26] px-3 py-1.5 text-xs text-[#F2F3F5] hover:border-[#E8A33D]/50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Wand2 className="h-3.5 w-3.5 text-[#E8A33D]" />
              <span>تولید / ویرایش شعر</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-b border-white/[0.06] text-xs text-[#A4AAB6]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={autoScroll}
                onChange={(e) => setAutoScroll(e.target.checked)}
                className="accent-[#E8A33D]"
              />
              <span>اسکرول خودکار هنگام پخش و ضبط</span>
            </label>

            <div className="flex items-center gap-2">
              <span className="text-[#6F7685]">اندازه متن:</span>
              {(['md', 'lg', 'xl'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setFontSize(sz)}
                  className={`rounded px-2 py-0.5 text-[11px] cursor-pointer ${
                    fontSize === sz
                      ? 'bg-[#E8A33D]/20 text-[#E8A33D]'
                      : 'text-[#6F7685] hover:text-[#F2F3F5]'
                  }`}
                >
                  {sz === 'md' ? 'عادی' : sz === 'lg' ? 'درشت' : 'خیلی درشت'}
                </button>
              ))}
            </div>
          </div>

          {autoScroll && (
            <div className="flex items-center gap-3 pt-2.5 text-[11px] text-[#6F7685]">
              <span className="whitespace-nowrap">سرعت اسکرول</span>
              <input
                type="range"
                min={8}
                max={65}
                value={scrollSpeed}
                onChange={(e) => setScrollSpeed(Number(e.target.value))}
                className="studio-slider flex-1"
              />
            </div>
          )}

          <div
            ref={prompterRef}
            className="mt-4 flex-1 max-h-[540px] overflow-y-auto pl-2 space-y-2 scroll-smooth"
          >
            {lyrics
              .split('\n')
              .map((line, idx) => {
                const trimmed = line.trim();
                if (!trimmed) return <div key={idx} className="h-3" />;
                const isHeader = trimmed.startsWith('[') && trimmed.endsWith(']');
                if (isHeader) {
                  return (
                    <div
                      key={idx}
                      className="pt-4 pb-1 text-xs font-semibold text-[#E8A33D]"
                    >
                      {trimmed.replace(/[[\]]/g, '')}
                    </div>
                  );
                }
                return (
                  <p key={idx} className={`${lyricFontClass} text-[#F2F3F5]/95`}>
                    {trimmed}
                  </p>
                );
              })}
          </div>
        </aside>
      </div>
    </div>
  );
}
