import { useEffect, useMemo, useRef, useState } from 'react';
import { aiRequest } from '../lib/aiClient';
import { Download, Loader2, Music2, Play, Square, Sparkles, Trash2, Upload, Volume2, VolumeX } from 'lucide-react';
import type {
  InstrumentMixSettings,
  MusicalKey,
  MusicArrangement,
  ScaleType,
} from '../types/studio';
import { MUSIC_PRESETS } from '../data/presets';
import { NOTE_NAMES, PERSIAN_NOTE_NAMES, SCALE_DEFINITIONS } from '../audio/musicTheory';
import { composeProfessionalArrangement, exportCompositionMidi } from '../audio/professionalComposer';
import { parseRayanCompositionProject } from '../audio/songProject';
import { proposeVocalRhythm } from '../audio/vocalRhythmEngine';
import { phonemizePersianLyricsLocal } from '../lib/persianPhonemizer';
import type { VocalDeliveryStyle, VocalWordEvent } from '../types/studio';
import { parseBeatInput, updateVocalWordTimingPlan } from '../audio/vocalRhythmTiming';
import type { CompositionPlayback } from '../audio/compositionPlayback';
import { WaveformView } from './VisualizerCanvases';

interface MusicViewProps {
  arrangement: MusicArrangement;
  lyrics: string;
  backingBuffer: AudioBuffer | null;
  currentStep: number;
  playbackProgress: number;
  onChangeArrangement: (next: MusicArrangement) => void;
  onUploadBacking: (file: File) => Promise<void>;
  onClearUpload: () => void;
  onSeek: (ratio: number) => void;
}

const DRUM_ROWS: { key: 'kick' | 'snare' | 'hihat' | 'perc'; label: string }[] = [
  { key: 'kick', label: 'کیک (بم)' },
  { key: 'snare', label: 'اسنیر' },
  { key: 'hihat', label: 'های‌هت' },
  { key: 'perc', label: 'پرکاشن / تمبک' },
];

export function MusicView({
  arrangement,
  lyrics,
  backingBuffer,
  currentStep,
  playbackProgress,
  onChangeArrangement,
  onUploadBacking,
  onClearUpload,
  onSeek,
}: MusicViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const projectFileRef = useRef<HTMLInputElement | null>(null);
  const playbackRef = useRef<CompositionPlayback | null>(null);
  const playbackTimerRef = useRef<number | null>(null);
  const [aiGenre, setAiGenre] = useState(arrangement.genre);
  const [aiMood, setAiMood] = useState(arrangement.mood);
  const [energy, setEnergy] = useState(65);
  const [persianFeel, setPersianFeel] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiNotes, setAiNotes] = useState<string | null>(arrangement.notes || null);
  const [isUploading, setIsUploading] = useState(false);
  const [compositionReport, setCompositionReport] = useState<{ bars: number; tracks: number; bytes: number; warnings: string[] } | null>(null);
  const [playbackState, setPlaybackState] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [sampleProgress, setSampleProgress] = useState({ loaded: 0, total: 0, instrument: '' });
  const [renderState, setRenderState] = useState<'idle' | 'rendering'>('idle');
  const [selectedStem, setSelectedStem] = useState('lead');
  const [selectedEditTrack, setSelectedEditTrack] = useState<'lead' | 'harmony' | 'guitar' | 'bass' | 'pad' | 'drums'>('lead');
  const [rhythmStyle, setRhythmStyle] = useState<VocalDeliveryStyle>(arrangement.vocalRhythmPlan?.style ?? 'conversational');
  const [rhythmLoading, setRhythmLoading] = useState(false);
  const [rhythmError, setRhythmError] = useState<string | null>(null);
  const compositionPreview = useMemo(
    () => composeProfessionalArrangement(arrangement, { title: arrangement.name }),
    [arrangement],
  );

  const toggleDrumStep = (row: 'kick' | 'snare' | 'hihat' | 'perc', step: number) => {
    const nextRow = [...arrangement.drums[row]];
    nextRow[step] = nextRow[step] ? 0 : 1;
    onChangeArrangement({
      ...arrangement,
      sourceMode: 'synth',
      drums: { ...arrangement.drums, [row]: nextRow },
    });
  };

  const handleAiMusic = async () => {
    setError(null);
    setIsLoading(true);
    const variationSeed = Date.now();
    try {
      const res = await aiRequest('/api/ai/music', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          genre: aiGenre,
          mood: aiMood,
          lyrics,
          energy,
          preferPersianFeel: persianFeel,
          variationSeed,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'خطا در پیشنهاد ریتم و موسیقی.');
      const normalize16 = (arr: unknown, fallback: number[]) =>
        Array.isArray(arr) && arr.length === 16 ? arr.map((v) => (v ? 1 : 0)) : fallback;
      const validKey = NOTE_NAMES.includes(data.key) ? (data.key as MusicalKey) : arrangement.key;
      const validScale = SCALE_DEFINITIONS[data.scale as ScaleType]
        ? (data.scale as ScaleType)
        : arrangement.scale;
      const validBpm = Math.max(60, Math.min(170, Number(data.bpm) || arrangement.bpm));
      const validMeter = data.meter === '6/8' ? '6/8' : '4/4';
      const totalBeats = validMeter === '6/8' ? 168 : 224;
      const melodyNotes = Array.isArray(data.melodyNotes)
        ? data.melodyNotes
            .filter((note: any) => note && Number.isInteger(note.midi) && note.midi >= 48 && note.midi <= 84
              && Number.isFinite(note.startBeat) && note.startBeat >= 0 && note.startBeat < totalBeats
              && Number.isFinite(note.durationBeats) && note.durationBeats >= 0.2 && note.durationBeats <= 3.5
              && Number.isFinite(note.velocity))
            .map((note: any) => ({
              midi: note.midi,
              startBeat: note.startBeat,
              durationBeats: Math.min(note.durationBeats, totalBeats - note.startBeat),
              velocity: Math.max(0.01, Math.min(1, note.velocity)),
            }))
            .filter((note: { durationBeats: number }) => note.durationBeats >= 0.2)
            .sort((left: { startBeat: number }, right: { startBeat: number }) => left.startBeat - right.startBeat)
        : [];
      if (melodyNotes.length < 24) {
        throw new Error('هوش مصنوعی ملودی کامل و قابل‌استفاده تولید نکرد. دوباره تلاش کن؛ تنظیم قبلی حفظ شد.');
      }
      const noteEdits = { ...arrangement.noteEdits };
      delete noteEdits.lead;

      onChangeArrangement({
        ...arrangement,
        id: 'ai-' + variationSeed,
        name: data.name || 'تنظیم پیشنهادی هوش مصنوعی',
        genre: aiGenre,
        mood: aiMood,
        bpm: validBpm,
        key: validKey,
        scale: validScale,
        meter: validMeter,
        chordDegrees:
          Array.isArray(data.chordDegrees) && data.chordDegrees.length === 4
            ? data.chordDegrees.map((n: number) => Math.max(0, Math.min(6, Math.round(n))))
            : arrangement.chordDegrees,
        drums: {
          kick: normalize16(data.kick, arrangement.drums.kick),
          snare: normalize16(data.snare, arrangement.drums.snare),
          hihat: normalize16(data.hihat, arrangement.drums.hihat),
          perc: normalize16(data.perc, arrangement.drums.perc),
        },
        sourceMode: 'synth',
        noteEdits,
        generatedMelody: {
          version: 1,
          engine: 'rayan-ai-melody',
          bpm: validBpm,
          meter: validMeter,
          key: validKey,
          scale: validScale,
          variationSeed,
          notes: melodyNotes,
        },
        notes: data.arrangementNotes || '',
      });
      setAiNotes(
        [data.arrangementNotes, data.vocalStyleHint, 'ملودی مستقل: ' + melodyNotes.length + ' نت'].filter(Boolean).join(' — ')
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'مشکلی در ارتباط با سرور پیش آمد.');
    } finally {
      setIsLoading(false);
    }
  };


  const handleProposeVocalRhythm = async () => {
    if (!lyrics.trim()) {
      setRhythmError('ابتدا متن ترانه را وارد کن.');
      return;
    }
    setRhythmLoading(true);
    setRhythmError(null);
    try {
      const phonemization = await phonemizePersianLyricsLocal(lyrics);
      const plan = proposeVocalRhythm(phonemization, {
        bpm: arrangement.bpm,
        meter: arrangement.meter,
        style: rhythmStyle,
      });
      const nextArrangement = { ...arrangement, vocalRhythmPlan: plan };
      delete nextArrangement.generatedMelody;
      onChangeArrangement(nextArrangement);
    } catch (cause) {
      setRhythmError(cause instanceof Error ? cause.message : 'ساخت پیشنهاد ریتم خواندن ناموفق بود.');
    } finally {
      setRhythmLoading(false);
    }
  };

  const updateVocalWordTiming = (index: number, patch: { onsetBeat?: number; durationBeats?: number }) => {
    const plan = arrangement.vocalRhythmPlan;
    if (!plan) return;
    onChangeArrangement({
      ...arrangement,
      vocalRhythmPlan: updateVocalWordTimingPlan(plan, index, patch),
    });
  };

  const stopProfessionalPlayback = async () => {
    if (playbackTimerRef.current !== null) {
      window.clearTimeout(playbackTimerRef.current);
      playbackTimerRef.current = null;
    }
    const active = playbackRef.current;
    playbackRef.current = null;
    if (active) await active.stop();
    setPlaybackState('idle');
  };

  useEffect(() => () => {
    if (playbackTimerRef.current !== null) window.clearTimeout(playbackTimerRef.current);
    const active = playbackRef.current;
    playbackRef.current = null;
    if (active) void active.stop();
  }, []);

  const handleProfessionalPlayback = async () => {
    if (playbackState === 'loading' || playbackState === 'playing') {
      await stopProfessionalPlayback();
      return;
    }
    setError(null);
    setPlaybackState('loading');
    setSampleProgress({ loaded: 0, total: 0, instrument: '' });
    try {
      const composition = compositionPreview;
      const { startCompositionPlayback } = await import('../audio/compositionPlayback');
      const player = await startCompositionPlayback(composition, {
        soundfontKit: 'FluidR3_GM',
        onLoadProgress: (loaded, total, instrument) => {
          setSampleProgress({ loaded, total, instrument });
        },
      });
      playbackRef.current = player;
      setCompositionReport((previous) => previous ?? {
        bars: composition.totalBars,
        tracks: composition.tracks.length,
        bytes: 0,
        warnings: composition.warnings,
      });
      setPlaybackState('playing');
      playbackTimerRef.current = window.setTimeout(() => {
        void stopProfessionalPlayback();
      }, (player.durationSeconds + 0.8) * 1000);
    } catch (e) {
      setPlaybackState('idle');
      setError(e instanceof Error ? e.message : 'بارگذاری سازها یا پخش آهنگ ناموفق بود.');
    }
  };

  const handleRenderCompositionWav = async (trackId?: string) => {
    if (renderState === 'rendering') return;
    setError(null);
    setRenderState('rendering');
    try {
      const composition = compositionPreview;
      const { renderCompositionWav } = await import('../audio/compositionPlayback');
      const wav = await renderCompositionWav(composition, trackId);
      const url = URL.createObjectURL(wav);
      const link = document.createElement('a');
      const safeName = (arrangement.name || 'rayan-composition').replace(/[^\\u0600-\\u06FFa-zA-Z0-9_-]+/g, '-');
      link.href = url;
      link.download = `${safeName}-${trackId || 'full-mix'}-48k.wav`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'رندر WAV ناموفق بود.');
    } finally {
      setRenderState('idle');
    }
  };

  const updateTrackMix = (
    trackId: 'drums' | 'bass' | 'harmony' | 'guitar' | 'pad' | 'lead',
    patch: Partial<InstrumentMixSettings>,
  ) => {
    const source = compositionPreview.tracks.find((track) => track.id === trackId);
    if (!source) return;
    const current = arrangement.trackMix?.[trackId] ?? {
      gain: source.gain,
      pan: source.pan,
      muted: false,
    };
    onChangeArrangement({
      ...arrangement,
      trackMix: {
        ...arrangement.trackMix,
        [trackId]: { ...current, ...patch },
      },
    });
  };

  const updateEditedNotes = (
    trackId: 'drums' | 'bass' | 'harmony' | 'guitar' | 'pad' | 'lead',
    notes: Array<{ midi: number; startBeat: number; durationBeats: number; velocity: number }>,
  ) => {
    onChangeArrangement({
      ...arrangement,
      sourceMode: 'synth',
      noteEdits: { ...arrangement.noteEdits, [trackId]: notes },
    });
  };

  const addEditedNote = () => {
    const track = compositionPreview.tracks.find((item) => item.id === selectedEditTrack);
    if (!track) return;
    const current = track.notes;
    const nextStart = current.length
      ? Math.min(compositionPreview.totalBeats - 0.25, Math.max(...current.map((note) => note.startBeat)) + 0.5)
      : 0;
    updateEditedNotes(selectedEditTrack, [...current, {
      midi: selectedEditTrack === 'drums' ? 36 : 60,
      startBeat: Math.max(0, nextStart),
      durationBeats: selectedEditTrack === 'drums' ? 0.25 : 1,
      velocity: 0.8,
    }]);
  };

  const updateEditedNote = (
    index: number,
    patch: Partial<{ midi: number; startBeat: number; durationBeats: number; velocity: number }>,
  ) => {
    const track = compositionPreview.tracks.find((item) => item.id === selectedEditTrack);
    if (!track) return;
    updateEditedNotes(selectedEditTrack, track.notes.map((note, i) => i === index ? { ...note, ...patch } : note));
  };

  const handleImportCompositionProject = async (file?: File) => {
    if (!file) return;
    try {
      const restored = parseRayanCompositionProject(await file.text());
      onChangeArrangement(restored);
      setAiGenre(restored.genre);
      setAiMood(restored.mood);
      setAiNotes(restored.notes || null);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'بارگذاری پروژه ناموفق بود.');
    }
  };

  const handleResetTrackMix = () => {
    const next = { ...arrangement };
    delete next.trackMix;
    onChangeArrangement(next);
  };

  const handleExportCompositionProject = () => {
    const project = {
      format: 'rayan-studio-composition',
      version: 1,
      exportedAt: new Date().toISOString(),
      arrangement,
      composition: compositionPreview,
    };
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = (arrangement.name || 'rayan-composition').replace(/[^\\u0600-\\u06FFa-zA-Z0-9_-]+/g, '-');
    link.href = url;
    link.download = `${safeName}.rayan-project.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleProfessionalCompose = () => {
    setError(null);
    try {
      const composition = composeProfessionalArrangement(arrangement, { title: arrangement.name });
      const midiBytes = exportCompositionMidi(composition);
      const midiBlob = new Blob([Uint8Array.from(midiBytes)], { type: 'audio/midi' });
      const url = URL.createObjectURL(midiBlob);
      const link = document.createElement('a');
      const safeName = (arrangement.name || 'rayan-composition').replace(/[^\\u0600-\\u06FFa-zA-Z0-9_-]+/g, '-');
      link.href = url;
      link.download = `${safeName}-multitrack.mid`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      setCompositionReport({
        bars: composition.totalBars,
        tracks: composition.tracks.length,
        bytes: midiBytes.byteLength,
        warnings: composition.warnings,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ساخت خروجی چندترکی ناموفق بود.');
    }
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setIsUploading(true);
    setError(null);
    try {
      await onUploadBacking(file);
    } catch {
      setError('قالب فایل صوتی پشتیبانی نشد یا فایل خراب است. لطفاً MP3 یا WAV امتحان کنید.');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="space-y-6">

      <section className="rounded-xl border border-[#E8A33D]/25 bg-[#15171C] p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-[#F2F3F5]">پیشنهاد مستقل ریتم خواندن ترانه</h2>
          <p className="mt-1 text-xs leading-5 text-[#A4AAB6]">زمان‌بندی واژه‌ها با آوانویسی فارسی واقعی؛ این پیشنهاد جدا از ساخت سازبندی است و در فایل پروژه ذخیره می‌شود.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <select value={rhythmStyle} onChange={(event) => setRhythmStyle(event.target.value as VocalDeliveryStyle)} className="min-h-10 rounded-lg border border-white/10 bg-[#0E0F12] px-3 text-xs text-white" aria-label="سبک اجرای آوازی">
            <option value="conversational">محاوره‌ای و طبیعی</option>
            <option value="legato">کشیده و پیوسته</option>
            <option value="rhythmic">ریتمیک و ضربی</option>
          </select>
          <button type="button" onClick={() => void handleProposeVocalRhythm()} disabled={rhythmLoading} className="flex min-h-10 items-center gap-2 rounded-lg bg-[#E8A33D] px-4 py-2 text-xs font-bold text-[#0E0F12] disabled:opacity-60">
            {rhythmLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Music2 className="h-4 w-4" />}
            {rhythmLoading ? 'تحلیل آوایی و زمان‌بندی…' : 'پیشنهاد ریتم خواندن'}
          </button>
          {arrangement.vocalRhythmPlan && <span className="text-[11px] text-[#A4AAB6]">ذخیره‌شده: {arrangement.vocalRhythmPlan.events.length} واژه · {arrangement.vocalRhythmPlan.bpm} BPM</span>}
        </div>
        {rhythmError && <p role="alert" className="text-xs text-[#F4A6A6]">{rhythmError}</p>}
        {arrangement.vocalRhythmPlan && (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2 text-[11px] text-[#A4AAB6]">
              <span>میزان {arrangement.vocalRhythmPlan.meter}</span>
              <span>·</span><span>مدت {arrangement.vocalRhythmPlan.totalBeats.toFixed(1)} ضرب</span>
              <span>·</span><span>موتور {arrangement.vocalRhythmPlan.sourceEngine}</span>
            </div>
            <div className="max-h-40 overflow-y-auto rounded-lg border border-white/[0.08] bg-[#0E0F12] p-3">
              <div className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2 xl:grid-cols-3">
                {arrangement.vocalRhythmPlan.events.map((event, index) => (
                  <VocalWordTimingFields
                    key={event.tokenIndex + '-' + index}
                    event={event}
                    onCommit={(patch) => updateVocalWordTiming(index, patch)}
                  />
                ))}
              </div>
            </div>
            {arrangement.vocalRhythmPlan.warnings.map((warning, index) => <p key={index} className="text-[10px] leading-5 text-[#C6A875]">{warning}</p>)}
          </div>
        )}
      </section>
      {/* Mode Switch + Quick Presets */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* AI Arrangement Generator */}
        <section className="rounded-xl border border-white/[0.08] bg-[#15171C] p-5 space-y-4 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#E8A33D]" />
            <h1 className="text-base font-semibold text-[#F2F3F5]">
              ساخت ملودی اختصاصی و تنظیم با هوش مصنوعی
            </h1>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs text-[#A4AAB6]">سبک</label>
              <select
                value={aiGenre}
                onChange={(e) => setAiGenre(e.target.value)}
                className="w-full rounded-lg border border-white/[0.1] bg-[#0E0F12] px-3 py-2 text-sm text-[#F2F3F5] focus:border-[#E8A33D] focus:outline-none"
              >
                {['پاپ مدرن', '۶/۸ شاد', 'آراندبی', 'سنتی تلفیقی', 'هیپ‌هاپ', 'راک', 'لو-فای'].map(
                  (g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  )
                )}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-[#A4AAB6]">حس و حال</label>
              <select
                value={aiMood}
                onChange={(e) => setAiMood(e.target.value)}
                className="w-full rounded-lg border border-white/[0.1] bg-[#0E0F12] px-3 py-2 text-sm text-[#F2F3F5] focus:border-[#E8A33D] focus:outline-none"
              >
                {['احساسی', 'شاد و پرانرژی', 'آرام و عاشقانه', 'کوبنده', 'عارفانه', 'امیدوار'].map(
                  (m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[#A4AAB6]">
              <span>انرژی و ضرباهنگ</span>
              <span dir="ltr" className="font-mono tabular-nums text-[#F2F3F5]">
                {energy}%
              </span>
            </div>
            <input
              type="range"
              min={20}
              max={100}
              value={energy}
              onChange={(e) => setEnergy(Number(e.target.value))}
              className="studio-slider w-full"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[#A4AAB6] cursor-pointer">
            <input
              type="checkbox"
              checked={persianFeel}
              onChange={(e) => setPersianFeel(e.target.checked)}
              className="accent-[#E8A33D]"
            />
            <span>الهام از ریتم و حس ایرانی (۶/۸، پرکاشن یا گام شرقی)</span>
          </label>

          {error && (
            <div className="rounded-lg border border-[#E05252]/40 bg-[#E05252]/10 p-3 text-xs text-[#F4A6A6]">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleAiMusic}
            disabled={isLoading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#E8A33D] px-4 py-2.5 text-sm font-semibold text-[#0E0F12] transition-colors hover:bg-[#F2B963] disabled:opacity-60 cursor-pointer"
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Music2 className="h-4 w-4" />
            )}
            <span>
              {isLoading ? 'در حال آهنگ‌سازی و ساخت ملودی اختصاصی...' : 'ساخت ملودی تازه از روی شعر من'}
            </span>
          </button>

          {aiNotes && (
            <p className="rounded-lg border border-white/[0.08] bg-[#0E0F12] p-3 text-[11px] leading-5 text-[#C8CED8]">{aiNotes}</p>
          )}

          <div className="rounded-lg border border-[#E8A33D]/25 bg-[#E8A33D]/[0.06] p-3 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-[#F2F3F5]">آهنگ‌سازی چندترکی حرفه‌ای</div>
                <p className="mt-1 text-[11px] leading-5 text-[#A4AAB6]">
                  ساختار کامل آهنگ با درام، بیس، آکورد، گیتار، پد و ملودی مستقل؛ خروجی استاندارد MIDI قابل ویرایش.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleProfessionalPlayback()}
                disabled={playbackState === 'loading'}
                className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-white/15 bg-[#20242D] px-3 py-2 text-xs font-bold text-[#F2F3F5] hover:bg-[#2A303B] disabled:opacity-60 cursor-pointer"
              >
                {playbackState === 'playing' ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {playbackState === 'loading' ? 'بارگذاری سازها…' : playbackState === 'playing' ? 'توقف پخش' : 'پخش با ساز واقعی'}
              </button>
              <button
                type="button"
                onClick={() => void handleRenderCompositionWav()}
                disabled={renderState === 'rendering' || playbackState === 'loading'}
                className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-[#E8A33D]/35 bg-[#20242D] px-3 py-2 text-xs font-bold text-[#F2F3F5] hover:bg-[#2A303B] disabled:opacity-50 cursor-pointer"
              >
                {renderState === 'rendering' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                خروجی WAV میکس
              </button>
              <button
                type="button"
                onClick={() => void handleRenderCompositionWav(selectedStem)}
                disabled={renderState === 'rendering' || playbackState === 'loading'}
                className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-white/15 bg-[#20242D] px-3 py-2 text-xs font-bold text-[#F2F3F5] hover:bg-[#2A303B] disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                خروجی Stem
              </button>
              <select
                value={selectedStem}
                onChange={(event) => setSelectedStem(event.target.value)}
                aria-label="انتخاب ترک برای خروجی مستقل"
                className="min-h-11 rounded-lg border border-white/15 bg-[#0E0F12] px-2 text-xs text-[#F2F3F5]"
              >
                <option value="drums">درام</option>
                <option value="bass">بیس</option>
                <option value="harmony">پیانو و آکورد</option>
                <option value="guitar">گیتار</option>
                <option value="pad">پد</option>
                <option value="lead">ملودی</option>
              </select>
              <input
                ref={projectFileRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(event) => {
                  void handleImportCompositionProject(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => projectFileRef.current?.click()}
                className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-white/15 bg-[#20242D] px-3 py-2 text-xs font-bold text-[#F2F3F5] hover:bg-[#2A303B] cursor-pointer"
              >
                <Upload className="h-4 w-4" />
                بازکردن پروژه
              </button>
              <button
                type="button"
                onClick={handleExportCompositionProject}
                className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-white/15 bg-[#20242D] px-3 py-2 text-xs font-bold text-[#F2F3F5] hover:bg-[#2A303B] cursor-pointer"
              >
                <Download className="h-4 w-4" />
                ذخیره پروژه
              </button>
              <button
                type="button"
                onClick={handleProfessionalCompose}
                className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-[#E8A33D]/50 bg-[#E8A33D] px-3 py-2 text-xs font-bold text-[#0E0F12] hover:bg-[#F2B963] cursor-pointer"
              >
                <Download className="h-4 w-4" />
                ساخت MIDI
              </button>
            </div>
            <div className="rounded-md border border-[#E8A33D]/25 bg-[#0E0F12] p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-[#F2F3F5]">ویرایشگر نت (Piano Roll)</div>
                  <p className="mt-1 text-[10px] text-[#9AA1AE]">نت‌ها مستقیماً در پخش نمونه‌ای، MIDI و WAV استفاده می‌شوند و داخل فایل پروژه ذخیره می‌شوند.</p>
                </div>
                <button type="button" onClick={addEditedNote} className="rounded-md bg-[#E8A33D] px-3 py-2 text-[10px] font-bold text-[#0E0F12]">افزودن نت</button>
              </div>
              <select value={selectedEditTrack} onChange={(event) => setSelectedEditTrack(event.target.value as typeof selectedEditTrack)} className="w-full rounded-md border border-white/10 bg-[#171A20] px-3 py-2 text-xs text-white">
                {compositionPreview.tracks.map((track) => <option key={track.id} value={track.id}>{track.name}</option>)}
              </select>
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {(compositionPreview.tracks.find((track) => track.id === selectedEditTrack)?.notes ?? []).slice(0, 160).map((note, index) => (
                  <div key={index} className="grid grid-cols-2 gap-2 rounded-md border border-white/[0.07] bg-[#171A20] p-2 sm:grid-cols-5">
                    <label className="text-[9px] text-[#9AA1AE]">شماره MIDI<input aria-label="شماره MIDI" type="number" min="0" max="127" value={note.midi} onChange={(event) => updateEditedNote(index, { midi: Math.max(0, Math.min(127, Number(event.target.value) || 0)) })} className="mt-1 w-full rounded bg-[#0E0F12] px-2 py-1.5 text-xs text-white" /></label>
                    <label className="text-[9px] text-[#9AA1AE]">شروع (ضرب)<input aria-label="شروع نت بر حسب ضرب" type="number" min="0" max={compositionPreview.totalBeats} step="0.25" value={Number(note.startBeat.toFixed(3))} onChange={(event) => updateEditedNote(index, { startBeat: Math.max(0, Math.min(compositionPreview.totalBeats - 0.01, Number(event.target.value) || 0)) })} className="mt-1 w-full rounded bg-[#0E0F12] px-2 py-1.5 text-xs text-white" /></label>
                    <label className="text-[9px] text-[#9AA1AE]">طول (ضرب)<input aria-label="طول نت بر حسب ضرب" type="number" min="0.04" max="32" step="0.25" value={Number(note.durationBeats.toFixed(3))} onChange={(event) => updateEditedNote(index, { durationBeats: Math.max(0.04, Math.min(32, Number(event.target.value) || 0.04)) })} className="mt-1 w-full rounded bg-[#0E0F12] px-2 py-1.5 text-xs text-white" /></label>
                    <label className="text-[9px] text-[#9AA1AE]">ولوسیتی<input aria-label="ولوسیتی نت" type="number" min="0.01" max="1" step="0.05" value={Number(note.velocity.toFixed(2))} onChange={(event) => updateEditedNote(index, { velocity: Math.max(0.01, Math.min(1, Number(event.target.value) || 0.01)) })} className="mt-1 w-full rounded bg-[#0E0F12] px-2 py-1.5 text-xs text-white" /></label>
                    <button type="button" onClick={() => updateEditedNotes(selectedEditTrack, (compositionPreview.tracks.find((track) => track.id === selectedEditTrack)?.notes ?? []).filter((_, noteIndex) => noteIndex !== index))} className="self-end rounded bg-red-500/10 px-2 py-2 text-[10px] text-red-300">حذف نت</button>
                  </div>
                ))}
                {(compositionPreview.tracks.find((track) => track.id === selectedEditTrack)?.notes.length ?? 0) > 160 && <p className="text-[10px] text-[#D8B477]">برای جلوگیری از کندی گوشی، فقط ۱۶۰ نت اول نمایش داده می‌شود؛ تمام نت‌ها در خروجی حفظ می‌شوند.</p>}
              </div>
            </div>
            <div className="rounded-md border border-white/[0.08] bg-[#0E0F12] p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#F2F3F5]">میکسر ترک‌های ساز</div>
                <button type="button" onClick={handleResetTrackMix} className="text-[10px] text-[#E8A33D] hover:text-[#F2B963]">بازنشانی میکسر</button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {compositionPreview.tracks.map((track) => (
                  <div key={track.id} className="rounded-lg border border-white/[0.07] bg-[#171A20] p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#E5E8EE]">{track.name}</span>
                      <button
                        type="button"
                        onClick={() => updateTrackMix(track.id as 'drums' | 'bass' | 'harmony' | 'guitar' | 'pad' | 'lead', { muted: !track.muted })}
                        className={`rounded-md px-2 py-1 text-[10px] font-semibold ${track.muted ? 'bg-white/10 text-[#9299A6]' : 'bg-[#E8A33D]/15 text-[#E8A33D]'}`}
                      >
                        {track.muted ? 'بی‌صدا' : 'فعال'}
                      </button>
                    </div>
                    <label className="flex items-center gap-2 text-[10px] text-[#9AA1AE]">
                      <span className="w-10">بلندی</span>
                      <input
                        type="range" min="0" max="1.5" step="0.01" value={track.gain}
                        onChange={(event) => updateTrackMix(track.id as 'drums' | 'bass' | 'harmony' | 'guitar' | 'pad' | 'lead', { gain: Number(event.target.value) })}
                        className="min-w-0 flex-1 accent-[#E8A33D]"
                      />
                      <span className="w-8 text-left tabular-nums">{track.gain.toFixed(2)}</span>
                    </label>
                    <label className="flex items-center gap-2 text-[10px] text-[#9AA1AE]">
                      <span className="w-10">پن</span>
                      <input
                        type="range" min="-1" max="1" step="0.01" value={track.pan}
                        onChange={(event) => updateTrackMix(track.id as 'drums' | 'bass' | 'harmony' | 'guitar' | 'pad' | 'lead', { pan: Number(event.target.value) })}
                        className="min-w-0 flex-1 accent-[#E8A33D]"
                      />
                      <span className="w-8 text-left tabular-nums">{track.pan.toFixed(2)}</span>
                    </label>
                  </div>
                ))}
              </div>
            </div>
            {renderState === 'rendering' && (
              <div className="rounded-md border border-[#E8A33D]/25 bg-[#0E0F12] p-3 text-[11px] text-[#E8A33D]">
                رندر WAV با موتور نمونه‌برداری‌شده در حال انجام است؛ برای آهنگ کامل ممکن است روی گوشی چند دقیقه زمان ببرد.
              </div>
            )}
            {playbackState === 'loading' && (
              <div className="rounded-md bg-[#0E0F12] p-3 text-[11px] text-[#A4AAB6]">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span>بارگذاری نمونه‌های واقعی سازها{sampleProgress.instrument ? ` · ${sampleProgress.instrument}` : ''}</span>
                  <span>{sampleProgress.loaded}/{sampleProgress.total || '…'}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-[#E8A33D] transition-all" style={{ width: sampleProgress.total ? `${(sampleProgress.loaded / sampleProgress.total) * 100}%` : '8%' }} />
                </div>
              </div>
            )}
            {playbackState === 'playing' && (
              <div className="rounded-md border border-[#E8A33D]/25 bg-[#0E0F12] p-2 text-[11px] text-[#E8A33D]">
                پخش چندترکی با نمونه‌های صوتی واقعی فعال است. برای توقف، دکمه توقف پخش را بزن.
              </div>
            )}
            {compositionReport && (
              <div className="rounded-md bg-[#0E0F12] p-3 text-[11px] text-[#A4AAB6] space-y-1">
                <div className="font-semibold text-[#E8A33D]">خروجی چندترکی ساخته شد</div>
                <div dir="rtl">{compositionReport.tracks} ترک مستقل · {compositionReport.bars} میزان · {(compositionReport.bytes / 1024).toFixed(1)} کیلوبایت</div>
                <div>MIDI چندترکی، WAV میکس استریو ۴۸ کیلوهرتز و خروجی WAV مستقل هر ساز در دسترس‌اند.</div>
                {compositionReport.warnings.map((warning) => (
                  <p key={warning} className="text-[#D8B477]">{warning}</p>
                ))}
              </div>
            )}
          </div>

        </section>

        {/* Source Selector + Key / BPM / Scale + Presets */}
        <section className="rounded-xl border border-white/[0.08] bg-[#15171C] p-5 space-y-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#F2F3F5]">منبع موسیقی پس‌زمینه</h2>
              </div>
            <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#0E0F12] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => onChangeArrangement({ ...arrangement, sourceMode: 'synth' })}
                className={`rounded-md px-3 py-1.5 font-medium cursor-pointer ${
                  arrangement.sourceMode === 'synth'
                    ? 'bg-[#1C1F26] text-[#E8A33D]'
                    : 'text-[#6F7685]'
                }`}
              >
                ریتم‌ساز داخلی
              </button>
              <button
                type="button"
                onClick={() => onChangeArrangement({ ...arrangement, sourceMode: 'upload' })}
                className={`rounded-md px-3 py-1.5 font-medium cursor-pointer ${
                  arrangement.sourceMode === 'upload'
                    ? 'bg-[#1C1F26] text-[#E8A33D]'
                    : 'text-[#6F7685]'
                }`}
              >
                فایل آپلودشده
              </button>
            </div>
          </div>

          {/* Key / Scale / BPM Global Row */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-[#A4AAB6]">گام موسیقی (Key)</label>
              <select
                value={arrangement.key}
                onChange={(e) =>
                  onChangeArrangement({ ...arrangement, key: e.target.value as MusicalKey })
                }
                className="w-full rounded-lg border border-white/[0.1] bg-[#0E0F12] px-3 py-2 text-sm text-[#F2F3F5]"
              >
                {NOTE_NAMES.map((k) => (
                  <option key={k} value={k}>
                    {PERSIAN_NOTE_NAMES[k]} ({k})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#A4AAB6]">مقیاس / دستگاه</label>
              <select
                value={arrangement.scale}
                onChange={(e) =>
                  onChangeArrangement({ ...arrangement, scale: e.target.value as ScaleType })
                }
                className="w-full rounded-lg border border-white/[0.1] bg-[#0E0F12] px-3 py-2 text-sm text-[#F2F3F5]"
              >
                {Object.entries(SCALE_DEFINITIONS).map(([id, def]) => (
                  <option key={id} value={id}>
                    {def.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-xs text-[#A4AAB6]">
                <span>سرعت (BPM)</span>
                <span dir="ltr" className="font-mono tabular-nums text-[#F2F3F5]">
                  {arrangement.bpm}
                </span>
              </div>
              <input
                type="range"
                min={60}
                max={170}
                value={arrangement.bpm}
                onChange={(e) =>
                  onChangeArrangement({ ...arrangement, bpm: Number(e.target.value) })
                }
                className="studio-slider mt-2.5 w-full"
              />
            </div>
          </div>

          {arrangement.sourceMode === 'synth' ? (
            <div className="space-y-2">
              <div className="text-xs text-[#6F7685]">قالب‌های آماده ریتم و آکورد:</div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {MUSIC_PRESETS.map((p) => {
                  const active = arrangement.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        onChangeArrangement({ ...p, sourceMode: 'synth' });
                        setAiNotes(p.notes || null);
                      }}
                      className={`rounded-lg border p-2.5 text-right transition-colors cursor-pointer ${
                        active
                          ? 'border-[#E8A33D] bg-[#E8A33D]/12 text-[#F2F3F5]'
                          : 'border-white/[0.08] bg-[#1C1F26] text-[#A4AAB6] hover:text-[#F2F3F5]'
                      }`}
                    >
                      <div className="text-xs font-semibold truncate">{p.name}</div>
                      <div className="mt-0.5 text-[11px] text-[#6F7685]">
                        {p.meter} ·{' '}
                        <span dir="ltr" className="font-mono">
                          {p.bpm} BPM
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-lg border border-dashed border-white/[0.16] bg-[#0E0F12] p-4">
              <input
                ref={fileRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm text-[#F2F3F5] truncate">
                  {arrangement.uploadedFileName
                    ? `فایل فعال: ${arrangement.uploadedFileName}`
                    : 'یک فایل بی‌کلام یا کارائوکه (MP3, WAV, M4A) انتخاب کنید'}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    disabled={isUploading}
                    className="flex items-center gap-1.5 rounded-lg bg-[#E8A33D] px-3.5 py-2 text-xs font-semibold text-[#0E0F12] hover:bg-[#F2B963] cursor-pointer"
                  >
                    {isUploading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    <span>آپلود فایل صوتی</span>
                  </button>
                  {backingBuffer && (
                    <button
                      type="button"
                      onClick={onClearUpload}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.1] text-[#6F7685] hover:text-[#E05252] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <WaveformView
                buffer={backingBuffer}
                progress={playbackProgress}
                color="#34B87E"
                heightClass="h-20"
                emptyLabel="پس از آپلود، موج صوتی موزیک اینجا نمایش داده می‌شود"
                onSeek={onSeek}
              />
            </div>
          )}
        </section>
      </div>

      {/* Interactive 16-Step Drum Sequencer */}
      {arrangement.sourceMode === 'synth' && (
        <section className="rounded-xl border border-white/[0.08] bg-[#15171C] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#F2F3F5]">
                صفحه ریتم‌سازی ۱۶ ضربه‌ای ({arrangement.name})
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {[
                { key: 'drumsMuted' as const, label: 'درامز' },
                { key: 'chordsMuted' as const, label: 'کورد پد' },
                { key: 'bassMuted' as const, label: 'بیس' },
                { key: 'arpMuted' as const, label: 'آرپژ' },
              ].map((st) => {
                const muted = arrangement[st.key];
                return (
                  <button
                    key={st.key}
                    type="button"
                    onClick={() =>
                      onChangeArrangement({ ...arrangement, [st.key]: !muted })
                    }
                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 cursor-pointer ${
                      muted
                        ? 'border-white/[0.08] bg-[#0E0F12] text-[#6F7685] line-through'
                        : 'border-[#E8A33D]/40 bg-[#E8A33D]/12 text-[#F2F3F5]'
                    }`}
                  >
                    {muted ? (
                      <VolumeX className="h-3.5 w-3.5 text-[#6F7685]" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-[#E8A33D]" />
                    )}
                    <span>{st.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="min-w-[680px] space-y-2" dir="ltr">
              {DRUM_ROWS.map((row) => (
                <div key={row.key} className="grid grid-cols-[120px_1fr] items-center gap-3">
                  <div className="text-right text-xs font-medium text-[#A4AAB6]" dir="rtl">
                    {row.label}
                  </div>
                  <div className="grid grid-cols-16 gap-1.5">
                    {arrangement.drums[row.key].map((active, step) => {
                      const isPlayhead = currentStep === step;
                      const isBeatStart = step % 4 === 0;
                      return (
                        <button
                          key={step}
                          type="button"
                          onClick={() => toggleDrumStep(row.key, step)}
                          aria-label={`${row.label} step ${step + 1}`}
                          className={`h-8 rounded transition-colors cursor-pointer ${
                            active
                              ? isPlayhead
                                ? 'bg-[#F2B963] ring-1 ring-white'
                                : 'bg-[#E8A33D]'
                              : isPlayhead
                                ? 'bg-white/20'
                                : isBeatStart
                                  ? 'bg-[#22262F] hover:bg-[#2C313C]'
                                  : 'bg-[#1A1D24] hover:bg-[#252A34]'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

interface VocalWordTimingFieldsProps {
  event: VocalWordEvent;
  onCommit: (patch: { onsetBeat?: number; durationBeats?: number }) => void;
}

function VocalWordTimingFields({ event, onCommit }: VocalWordTimingFieldsProps) {
  const [onsetDraft, setOnsetDraft] = useState(String(event.onsetBeat));
  const [durationDraft, setDurationDraft] = useState(String(event.durationBeats));

  useEffect(() => {
    setOnsetDraft(String(event.onsetBeat));
    setDurationDraft(String(event.durationBeats));
  }, [event.onsetBeat, event.durationBeats]);

  const commit = (field: 'onsetBeat' | 'durationBeats', value: string) => {
    const parsed = parseBeatInput(value);
    if (parsed === null) {
      setOnsetDraft(String(event.onsetBeat));
      setDurationDraft(String(event.durationBeats));
      return;
    }
    onCommit(field === 'onsetBeat' ? { onsetBeat: parsed } : { durationBeats: parsed });
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_5.5rem_5.5rem] items-center gap-2 rounded-md bg-white/[0.03] px-2 py-1.5 text-xs">
      <span className="min-w-0 truncate text-[#F2F3F5]" title={event.text}>{event.text}</span>
      <label className="text-[9px] text-[#9AA1AE]">شروع
        <input
          aria-label={`شروع واژه ${event.text} بر حسب ضرب`}
          type="text"
          inputMode="decimal"
          dir="ltr"
          value={onsetDraft}
          onChange={(change) => setOnsetDraft(change.target.value)}
          onBlur={() => commit('onsetBeat', onsetDraft)}
          onKeyDown={(key) => { if (key.key === 'Enter') key.currentTarget.blur(); }}
          className="mt-1 w-full rounded bg-[#171A20] px-1.5 py-1 text-[11px] text-white"
        />
      </label>
      <label className="text-[9px] text-[#9AA1AE]">کشش
        <input
          aria-label={`کشش واژه ${event.text} بر حسب ضرب`}
          type="text"
          inputMode="decimal"
          dir="ltr"
          value={durationDraft}
          onChange={(change) => setDurationDraft(change.target.value)}
          onBlur={() => commit('durationBeats', durationDraft)}
          onKeyDown={(key) => { if (key.key === 'Enter') key.currentTarget.blur(); }}
          className="mt-1 w-full rounded bg-[#171A20] px-1.5 py-1 text-[11px] text-white"
        />
      </label>
    </div>
  );
}
