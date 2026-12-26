import { useState } from 'react';
import { aiRequest } from '../lib/aiClient';
import { BookOpen, Loader2, Sparkles, Wand2 } from 'lucide-react';
import type { MusicalKey, ScaleType } from '../types/studio';
import { LYRIC_PRESETS } from '../data/presets';
import { PERSIAN_NOTE_NAMES, SCALE_DEFINITIONS } from '../audio/musicTheory';

interface LyricsViewProps {
  songTitle: string;
  lyrics: string;
  onChangeTitle: (title: string) => void;
  onChangeLyrics: (lyrics: string) => void;
  onApplySongSuggestion: (meta: {
    title: string;
    bpm: number;
    key: MusicalKey;
    scale: ScaleType;
    lyrics: string;
  }) => void;
  onGoToRecord: () => void;
}

const GENRES = ['پاپ احساسی', '۶/۸ شاد', 'سنتی و عرفانی', 'رپ و هیپ‌هاپ', 'راک', 'آراندبی'];
const MOODS = ['عاشقانه', 'شاد و پرانرژی', 'غمگین و دلتنگ', 'امیدوار', 'آرام و شبانه', 'اعتراضی / حماسی'];

const EDIT_ACTIONS = [
  { label: 'بهبود وزن و قافیه', instruction: 'وزن، ریتم و قافیه شعر را روان‌تر و برای خوانندگی جذاب‌تر کن.' },
  { label: 'افزودن ترجیع‌بند قوی', instruction: 'یک ترجیع‌بند بسیار به‌یادماندنی و احساسی به این ترانه اضافه کن.' },
  { label: 'ساده‌تر و خودمونی‌تر', instruction: 'لحن شعر را محاوره‌ای‌تر، واقعی‌تر و امروزی‌تر کن.' },
  { label: 'شاعرانه‌تر و عمیق‌تر', instruction: 'تصویرسازی شاعرانه و بار احساسی شعر را تقویت کن.' },
];

export function LyricsView({
  songTitle,
  lyrics,
  onChangeTitle,
  onChangeLyrics,
  onApplySongSuggestion,
  onGoToRecord,
}: LyricsViewProps) {
  const [topic, setTopic] = useState('');
  const [genre, setGenre] = useState(GENRES[0]);
  const [mood, setMood] = useState(MOODS[0]);
  const [language, setLanguage] = useState<'fa' | 'en'>('fa');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tips, setTips] = useState<string[]>([]);
  const [lastMeta, setLastMeta] = useState<{
    bpm: number;
    key: MusicalKey;
    scale: ScaleType;
  } | null>(null);

  const callLyricsApi = async (mode: 'generate' | 'edit', instruction?: string) => {
    setError(null);
    setIsLoading(true);
    try {
      const res = await aiRequest('/api/ai/lyrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          topic: topic.trim() || 'عشق، آرامش و شب‌های بارانی',
          genre,
          mood,
          language,
          existingLyrics: mode === 'edit' ? lyrics : '',
          instruction: instruction || '',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'خطا در تولید شعر با هوش مصنوعی.');
      if (data.title) onChangeTitle(data.title);
      if (data.lyrics) onChangeLyrics(data.lyrics);
      if (Array.isArray(data.singingTips)) setTips(data.singingTips);
      if (data.suggestedBpm && data.suggestedKey && data.suggestedScale) {
        const key = (data.suggestedKey as MusicalKey) || 'A';
        const scale = (SCALE_DEFINITIONS[data.suggestedScale as ScaleType]
          ? data.suggestedScale
          : 'minor') as ScaleType;
        setLastMeta({ bpm: Number(data.suggestedBpm), key, scale });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'مشکلی در ارتباط با سرور پیش آمد.');
    } finally {
      setIsLoading(false);
    }
  };

  const insertTag = (tag: string) => {
    const next = `${lyrics.trimEnd()}\n\n[${tag}]\n`;
    onChangeLyrics(next);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* AI Lyrics Generator & Curated Starters */}
      <div className="space-y-6 lg:col-span-5">
        <section className="rounded-xl border border-white/[0.08] bg-[#15171C] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#E8A33D]" />
            <h1 className="text-base font-semibold text-[#F2F3F5]">
              تولید خودکار شعر با هوش مصنوعی
            </h1>
          </div>

          <div className="space-y-3">
            <div>
              <label className="mb-1.5 block text-xs text-[#A4AAB6]">
                موضوع یا ایده اصلی ترانه
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="مثلاً: دلتنگی زیر باران، شروع دوباره، جشن کنار دوستان..."
                className="w-full rounded-lg border border-white/[0.1] bg-[#0E0F12] px-3.5 py-2.5 text-sm text-[#F2F3F5] placeholder:text-[#6F7685] focus:border-[#E8A33D] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs text-[#A4AAB6]">سبک موسیقی</label>
                <select
                  value={genre}
                  onChange={(e) => setGenre(e.target.value)}
                  className="w-full rounded-lg border border-white/[0.1] bg-[#0E0F12] px-3 py-2 text-sm text-[#F2F3F5] focus:border-[#E8A33D] focus:outline-none"
                >
                  {GENRES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-[#A4AAB6]">حال و هوا</label>
                <select
                  value={mood}
                  onChange={(e) => setMood(e.target.value)}
                  className="w-full rounded-lg border border-white/[0.1] bg-[#0E0F12] px-3 py-2 text-sm text-[#F2F3F5] focus:border-[#E8A33D] focus:outline-none"
                >
                  {MOODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-[#A4AAB6]">زبان شعر:</span>
              <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#0E0F12] p-0.5">
                <button
                  type="button"
                  onClick={() => setLanguage('fa')}
                  className={`rounded-md px-3 py-1 font-medium cursor-pointer ${
                    language === 'fa' ? 'bg-[#1C1F26] text-[#E8A33D]' : 'text-[#6F7685]'
                  }`}
                >
                  فارسی
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage('en')}
                  className={`rounded-md px-3 py-1 font-medium cursor-pointer ${
                    language === 'en' ? 'bg-[#1C1F26] text-[#E8A33D]' : 'text-[#6F7685]'
                  }`}
                >
                  انگلیسی
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-[#E05252]/40 bg-[#E05252]/10 p-3 text-xs text-[#F4A6A6]">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={() => callLyricsApi('generate')}
              disabled={isLoading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#E8A33D] px-4 py-2.5 text-sm font-semibold text-[#0E0F12] transition-colors hover:bg-[#F2B963] disabled:opacity-60 cursor-pointer"
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Wand2 className="h-4 w-4" />
              )}
              <span>{isLoading ? 'در حال سرایش ترانه...' : 'ساخت شعر کامل با هوش مصنوعی'}</span>
            </button>

            {lastMeta && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#34B87E]/30 bg-[#34B87E]/10 p-3 text-xs">
                <span className="text-[#F2F3F5]">
                  پیشنهاد هماهنگ: <strong dir="ltr" className="font-mono">{lastMeta.bpm} BPM</strong> · گام{' '}
                  {PERSIAN_NOTE_NAMES[lastMeta.key]} {SCALE_DEFINITIONS[lastMeta.scale].label}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onApplySongSuggestion({
                      title: songTitle,
                      bpm: lastMeta.bpm,
                      key: lastMeta.key,
                      scale: lastMeta.scale,
                      lyrics,
                    })
                  }
                  className="font-semibold text-[#34B87E] hover:underline cursor-pointer"
                >
                  اعمال روی موسیقی
                </button>
              </div>
            )}

            {tips.length > 0 && (
              <div className="border-t border-white/[0.08] pt-3 space-y-1.5">
                <div className="text-xs font-medium text-[#E8A33D]">نکات اجرای این ترانه:</div>
                <ul className="space-y-1 text-xs text-[#A4AAB6] list-disc pr-4">
                  {tips.map((tip, i) => (
                    <li key={i}>{tip}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>

        {/* Ready-to-Sing Curated Library */}
        <section className="rounded-xl border border-white/[0.08] bg-[#15171C] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#E8A33D]" />
            <h2 className="text-base font-semibold text-[#F2F3F5]">
              انتخاب سریع از کتابخانه شعرهای آماده
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {LYRIC_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  onApplySongSuggestion({
                    title: preset.title,
                    bpm: preset.bpm,
                    key: preset.key,
                    scale: preset.scale,
                    lyrics: preset.lyrics,
                  })
                }
                className="rounded-lg border border-white/[0.08] bg-[#1C1F26] p-3 text-right transition-colors hover:border-[#E8A33D]/50 cursor-pointer"
              >
                <div className="text-sm font-semibold text-[#F2F3F5]">{preset.title}</div>
                <div className="mt-1 text-[11px] text-[#6F7685]">
                  {preset.genre} · {preset.mood} ·{' '}
                  <span dir="ltr" className="font-mono">
                    {preset.bpm} BPM
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Rich Editor & AI Refiners */}
      <section className="flex flex-col rounded-xl border border-white/[0.08] bg-[#15171C] p-5 lg:col-span-7 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            type="text"
            value={songTitle}
            onChange={(e) => onChangeTitle(e.target.value)}
            placeholder="نام ترانه"
            className="min-w-[180px] flex-1 bg-transparent text-lg font-bold text-[#F2F3F5] placeholder:text-[#6F7685] focus:outline-none"
          />
          <button
            type="button"
            onClick={onGoToRecord}
            className="rounded-lg border border-[#E8A33D]/60 bg-[#E8A33D]/15 px-3.5 py-1.5 text-xs font-semibold text-[#E8A33D] hover:bg-[#E8A33D]/25 whitespace-nowrap shrink-0 cursor-pointer"
          >
            رفتن به استودیو ضبط
          </button>
        </div>

        {/* Section tag quick inserts */}
        <div className="flex flex-wrap items-center gap-1.5 border-y border-white/[0.06] py-2.5 text-[11px]">
          <span className="text-[#6F7685] ml-1">افزودن بخش:</span>
          {['مقدمه', 'بند اول', 'ترجیع‌بند', 'بند دوم', 'پل', 'پایان'].map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => insertTag(tag)}
              className="rounded border border-white/[0.08] bg-[#1C1F26] px-2.5 py-1 text-[#A4AAB6] hover:border-white/20 hover:text-[#F2F3F5] cursor-pointer"
            >
              [{tag}]
            </button>
          ))}
        </div>

        <textarea
          value={lyrics}
          onChange={(e) => onChangeLyrics(e.target.value)}
          dir={language === 'en' ? 'ltr' : 'rtl'}
          placeholder="متن شعر خود را اینجا بنویسید یا از سمت راست با هوش مصنوعی بسازید..."
          className="min-h-[380px] flex-1 resize-none rounded-lg border border-white/[0.08] bg-[#0E0F12] p-4 text-base leading-[2.1] text-[#F2F3F5] placeholder:text-[#6F7685] focus:border-[#E8A33D] focus:outline-none"
        />

        {/* One-click AI Polish Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[#6F7685]">ویرایش هوشمند روی متن فعلی:</span>
          {EDIT_ACTIONS.map((act) => (
            <button
              key={act.label}
              type="button"
              disabled={isLoading || !lyrics.trim()}
              onClick={() => callLyricsApi('edit', act.instruction)}
              className="rounded-lg border border-white/[0.08] bg-[#1C1F26] px-3 py-1.5 text-xs text-[#A4AAB6] transition-colors hover:border-[#E8A33D]/50 hover:text-[#F2F3F5] disabled:opacity-40 cursor-pointer"
            >
              {act.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
