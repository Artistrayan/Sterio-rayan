import { useState } from 'react';
import { Headphones, Loader2, Sparkles, Users } from 'lucide-react';
import type {
  AcousticStats,
  VoiceIdentityProfile,
  AiVocalCoachResult,
  HarmonyMode,
  ReverbType,
  VocalSettings,
  VoiceProfileId,
} from '../types/studio';
import { VOICE_PROFILE_PRESETS } from '../data/presets';
import { EqCurveCanvas } from './VisualizerCanvases';
import { loadVoiceIdentityProfile, saveVoiceIdentityProfile } from '../audio/storage';
import { analyzeVocalBuffer } from '../audio/dspEngine';

interface VocalMixViewProps {
  settings: VocalSettings;
  genre: string;
  acousticStats: AcousticStats | null;
  activeTakeBuffer: AudioBuffer | null;
  musicalKey: import('../types/studio').MusicalKey;
  scale: import('../types/studio').ScaleType;
  liveMonitorEnabled: boolean;
  onToggleLiveMonitor: () => void;
  onSelectProfile: (id: VoiceProfileId) => void;
  onUpdate: (patch: Partial<VocalSettings>) => void;
}

const HARMONY_MODES: { id: HarmonyMode; label: string; desc: string }[] = [
  { id: 'off', label: 'تک‌صدا', desc: 'بدون هارمونی' },
  { id: 'female_backing', label: 'هم‌خوان زن', desc: 'سوم و پنجم روشن در چپ و راست' },
  { id: 'male_backing', label: 'هم‌خوان مرد', desc: 'سوم پایین و اکتاو گرم مردانه' },
  { id: 'duet_mf', label: 'دوصدایی زن و مرد', desc: 'هم‌خوانی هم‌زمان صدای زن و مرد' },
  { id: 'choir', label: 'گروه کر کامل', desc: 'چهارصدایی استریو و پرحجم' },
  { id: 'third', label: 'هارمونی سوم', desc: 'دوصدایی کلاسیک پاپ' },
  { id: 'fifth', label: 'هارمونی پنجم', desc: 'فضای حماسی و باز' },
  { id: 'octave', label: 'اکتاو پایین', desc: 'قدرت‌دهی بم برای رپ و راک' },
];

const REVERB_TYPES: { id: ReverbType; label: string }[] = [
  { id: 'room', label: 'اتاق صمیمی' },
  { id: 'plate', label: 'پلیت استودیویی' },
  { id: 'hall', label: 'سالن کنسرت' },
  { id: 'cathedral', label: 'طنین عمیق' },
];

export function VocalMixView({
  settings,
  genre,
  acousticStats,
  activeTakeBuffer,
  musicalKey,
  scale,
  liveMonitorEnabled,
  onToggleLiveMonitor,
  onSelectProfile,
  onUpdate,
}: VocalMixViewProps) {
  const [aiGoal, setAiGoal] = useState(
    'صدای معمولی من را صاف، کوک، گرم و شبیه یک خواننده حرفه‌ای پاپ کن'
  );
  const [desiredGender, setDesiredGender] = useState<'keep' | 'male' | 'female' | 'choir'>('keep');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [coachResult, setCoachResult] = useState<AiVocalCoachResult | null>(null);
  const [voiceIdentity, setVoiceIdentity] = useState<VoiceIdentityProfile | null>(() => loadVoiceIdentityProfile());
  const [identityMessage, setIdentityMessage] = useState<string | null>(null);

  const handleSaveVoiceIdentity = () => {
    setIdentityMessage(null);
    if (!activeTakeBuffer) {
      setIdentityMessage('برای به‌روزرسانی، ابتدا یک برداشت صوتی را در استودیو ضبط انتخاب کن.');
      return;
    }
    try {
      // Recalculate synchronously from the selected take; do not depend on
      // the asynchronous React effect having populated acousticStats yet.
      const measuredStats = acousticStats ?? analyzeVocalBuffer(activeTakeBuffer, musicalKey, scale);
      const profile: VoiceIdentityProfile = {
        version: 1,
        createdAt: Date.now(),
        sourceDuration: activeTakeBuffer.duration,
        sampleRate: activeTakeBuffer.sampleRate,
        stats: { ...measuredStats },
      };
      if (!saveVoiceIdentityProfile(profile)) {
        setIdentityMessage('ذخیره‌سازی مرورگر انجام نشد. فضای ذخیره‌سازی یا حالت خصوصی مرورگر را بررسی کن.');
        return;
      }
      setVoiceIdentity(profile);
      setIdentityMessage('پروفایل با نمونه انتخاب‌شده به‌روزرسانی شد.');
    } catch (saveError) {
      setIdentityMessage(saveError instanceof Error ? `خطا در تحلیل نمونه: ${saveError.message}` : 'تحلیل یا ذخیره نمونه ناموفق بود.');
    }
  };

  const handleAiCoach = () => {
    setError(null);
    setIsLoading(true);
    try {
      // Deterministic on-device vocal engineering: no API, account quota or network.
      const base = VOICE_PROFILE_PRESETS.find((profile) =>
        desiredGender === 'female' ? profile.id === 'female_soft' :
        desiredGender === 'male' ? profile.id === 'male_warm' :
        desiredGender === 'choir' ? profile.id === 'duet_harmony' :
        profile.id === 'natural_studio'
      ) ?? VOICE_PROFILE_PRESETS[0];
      const stats = acousticStats ?? voiceIdentity?.stats ?? null;
      const patch: Partial<VocalSettings> = { ...base.patch };
      if (stats) {
        if (stats.mudRatio > 0.34) patch.eqMud = Math.min(-1.5, (patch.eqMud ?? -2) - 1.2);
        if (stats.brightnessRatio < 0.035) patch.eqAir = Math.min(7, (patch.eqAir ?? 2) + 1.2);
        if (stats.peakDb > -1 || stats.clipCount > 0) patch.compressor = Math.min(72, (patch.compressor ?? 48) + 8);
        if (stats.rmsDb < -27) patch.compressor = Math.min(78, (patch.compressor ?? 48) + 10);
        if (stats.avgPitchErrorCents !== null && stats.avgPitchErrorCents > 35) {
          patch.autoTuneStrength = Math.max(patch.autoTuneStrength ?? 45, 72);
          patch.autoTuneSpeed = Math.max(patch.autoTuneSpeed ?? 40, 62);
        }
      }
      const result: AiVocalCoachResult = {
        presetLabel: 'تنظیم محلی استودیو رایان',
        summary: stats
          ? 'پروفایل پایه بر اساس انتخاب شما و اندازه‌گیری واقعی ضبط تنظیم شد. پردازش روی دستگاه انجام می‌شود.'
          : 'پروفایل انتخابی اعمال شد. برای تنظیم دقیق‌تر، ابتدا یک برداشت صوتی ضبط کنید.',
        settings: patch,
        coachingTips: [
          stats?.clipCount ? 'در ضبط بعدی فاصله میکروفون را بیشتر کن؛ نمونه دارای پیک‌های نزدیک به کلیپ است.' : 'فاصله میکروفون را حدود ۱۵ تا ۲۰ سانتی‌متر نگه دار.',
          stats && stats.mudRatio > 0.34 ? 'بخش پایین‌میانی صدا شلوغ است؛ برش ملایم Mud اعمال شد.' : 'برای وضوح بیشتر، محیط ضبط را تا حد امکان کم‌انعکاس نگه دار.',
          'برای شنیدن نتیجه، شنود زنده را با هدفون فعال کن و شدت افکت را به‌تدریج بالا ببر.',
        ],
      };
      setCoachResult(result);
      onUpdate({ ...patch, profileId: 'custom', autoTuneEnabled: true });
    } catch {
      setError('اعمال تنظیمات محلی صدا ناموفق بود.');
    } finally {
      setIsLoading(false);
    }
  };

  const hv = settings.harmonyVoices;
  const updateHarmony = (patch: Partial<VocalSettings['harmonyVoices']>) => {
    onUpdate({
      profileId: 'custom',
      harmonyVoices: { ...hv, ...patch },
    });
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#E8A33D]/25 bg-[#15171C] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#F2F3F5]">پروفایل آکوستیکی صدای من</h2>
            <p className="mt-1 text-xs leading-5 text-[#A4AAB6]">
              ویژگی‌های اندازه‌گیری‌شده از صدای ضبط‌شده برای تنظیم شخصی EQ، کمپرسور و کوک ذخیره می‌شود.
            </p>
          </div>
          <button type="button" onClick={handleSaveVoiceIdentity} disabled={!activeTakeBuffer}
            className="rounded-lg bg-[#E8A33D] px-4 py-2 text-xs font-semibold text-[#0E0F12] disabled:opacity-40">
            {voiceIdentity ? 'به‌روزرسانی پروفایل من' : 'ثبت صدای من'}
          </button>
        </div>
        {voiceIdentity ? (
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <div className="rounded-lg bg-[#0E0F12] p-3"><div className="text-[#6F7685]">نت غالب</div><div className="mt-1 text-[#F2F3F5]">{voiceIdentity.stats.detectedNote ?? 'نامشخص'}</div></div>
            <div className="rounded-lg bg-[#0E0F12] p-3"><div className="text-[#6F7685]">RMS</div><div className="mt-1 text-[#F2F3F5]" dir="ltr">{voiceIdentity.stats.rmsDb.toFixed(1)} dB</div></div>
            <div className="rounded-lg bg-[#0E0F12] p-3"><div className="text-[#6F7685]">دامنه بم/روشنایی</div><div className="mt-1 text-[#F2F3F5]">{Math.round(voiceIdentity.stats.mudRatio*100)}% / {Math.round(voiceIdentity.stats.brightnessRatio*100)}%</div></div>
            <div className="rounded-lg bg-[#0E0F12] p-3"><div className="text-[#6F7685]">مدت نمونه</div><div className="mt-1 text-[#F2F3F5]">{voiceIdentity.sourceDuration.toFixed(1)} ثانیه</div></div>
          </div>
        ) : (
          <p className="text-xs text-[#6F7685]">هنوز پروفایلی ثبت نشده است. یک نمونه واضح ضبط کن و اینجا ثبتش کن.</p>
        )}
        <p className="text-[11px] leading-5 text-[#6F7685]">
          شفاف‌سازی: فعلاً فقط مشخصات عددی صدا روی همین دستگاه ذخیره می‌شود؛ فایل صوتی آپلود نمی‌شود و این مرحله هنوز آموزش مدل تقلید صدا یا تولید آواز از متن نیست.
        </p>
        {voiceIdentity && <p className="text-[11px] text-[#858B98]">آخرین به‌روزرسانی: {new Date(voiceIdentity.createdAt).toLocaleString('fa-IR')}</p>}
        {!activeTakeBuffer && <p className="text-[11px] text-[#E8A33D]">برای فعال‌شدن به‌روزرسانی، یک برداشت را از بخش استودیو ضبط انتخاب کن.</p>}
        {identityMessage && <p role="status" aria-live="polite" className="text-xs text-[#E8A33D]">{identityMessage}</p>}
      </section>

      {/* Top Row: AI Vocal Engineer + Quick Live Preview Banner */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-white/[0.08] bg-[#15171C] p-5 space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#E8A33D]" />
              <h1 className="text-base font-semibold text-[#F2F3F5]">
                تنظیم خودکار صدا با هوش مصنوعی
              </h1>
            </div>
            <button
              type="button"
              onClick={onToggleLiveMonitor}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                liveMonitorEnabled
                  ? 'border-[#34B87E]/60 bg-[#34B87E]/15 text-[#34B87E]'
                  : 'border-white/[0.1] bg-[#1C1F26] text-[#A4AAB6] hover:text-[#F2F3F5]'
              }`}
            >
              <Headphones className="h-3.5 w-3.5" />
              <span>{liveMonitorEnabled ? 'شنود زنده فعال است' : 'شنود زنده در هدفون'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs text-[#A4AAB6]">
                چه صدایی می‌خواهید؟
              </label>
              <input
                type="text"
                value={aiGoal}
                onChange={(e) => setAiGoal(e.target.value)}
                className="w-full rounded-lg border border-white/[0.1] bg-[#0E0F12] px-3 py-2 text-sm text-[#F2F3F5] focus:border-[#E8A33D] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-[#A4AAB6]">جهت تغییر صدا</label>
              <select
                value={desiredGender}
                onChange={(e) =>
                  setDesiredGender(e.target.value as 'keep' | 'male' | 'female' | 'choir')
                }
                className="w-full rounded-lg border border-white/[0.1] bg-[#0E0F12] px-3 py-2 text-sm text-[#F2F3F5]"
              >
                <option value="keep">حفظ صدای خودم (بهبود حداکثری)</option>
                <option value="male">تبدیل به صدای مردانه</option>
                <option value="female">تبدیل به صدای زنانه</option>
                <option value="choir">هم‌خوانی و گروه کر پرحجم</option>
              </select>
            </div>
          </div>

          {acousticStats && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#A4AAB6] border-t border-white/[0.06] pt-3">
              <span>آنالیز واقعی ضبط فعال:</span>
              <span dir="ltr" className="font-mono tabular-nums text-[#F2F3F5]">
                Peak {acousticStats.peakDb.toFixed(1)} dB
              </span>
              <span dir="ltr" className="font-mono tabular-nums text-[#F2F3F5]">
                RMS {acousticStats.rmsDb.toFixed(1)} dB
              </span>
              {acousticStats.detectedNote && (
                <span>نت غالب: {acousticStats.detectedNote}</span>
              )}
              {acousticStats.avgPitchErrorCents !== null && (
                <span className="tabular-nums">
                  انحراف کوک: {Math.round(acousticStats.avgPitchErrorCents)} سنت
                </span>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-[#E05252]/40 bg-[#E05252]/10 p-3 text-xs text-[#F4A6A6]">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleAiCoach}
            disabled={isLoading}
            className="flex items-center justify-center gap-2 rounded-lg bg-[#E8A33D] px-5 py-2.5 text-sm font-semibold text-[#0E0F12] transition-colors hover:bg-[#F2B963] disabled:opacity-60 cursor-pointer"
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>
              {isLoading ? 'در حال آنالیز و تنظیم استودیو...' : 'بهینه‌سازی هوشمند صدای من'}
            </span>
          </button>

          {coachResult && (
            <div className="rounded-lg border border-[#34B87E]/30 bg-[#34B87E]/10 p-3.5 space-y-2 text-xs">
              <div className="font-semibold text-[#34B87E]">
                اعمال شد: {coachResult.presetLabel}
              </div>
              <p className="text-[#F2F3F5]/90 leading-relaxed">{coachResult.summary}</p>
              {coachResult.coachingTips?.length > 0 && (
                <ul className="list-disc pr-4 space-y-1 text-[#A4AAB6]">
                  {coachResult.coachingTips.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        {/* Voice Character Presets (Male / Female / Studio Styles) */}
        <section className="rounded-xl border border-white/[0.08] bg-[#15171C] p-5 space-y-3 lg:col-span-5">
          <h2 className="text-base font-semibold text-[#F2F3F5]">
            پروفایل‌های آماده صدا (زن، مرد و سبک‌ها)
          </h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 max-h-[280px] overflow-y-auto pl-1">
            {VOICE_PROFILE_PRESETS.map((p) => {
              const active = settings.profileId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectProfile(p.id)}
                  className={`rounded-lg border px-3 py-2 text-right transition-colors cursor-pointer ${
                    active
                      ? 'border-[#E8A33D] bg-[#E8A33D]/14 text-[#F2F3F5]'
                      : 'border-white/[0.08] bg-[#1C1F26] text-[#A4AAB6] hover:text-[#F2F3F5]'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">{p.title}</div>
                  <div className="mt-0.5 text-[11px] text-[#6F7685] truncate">{p.subtitle}</div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Dedicated Smart Harmony & Male/Female Backing Choir Section */}
      <section className="rounded-xl border border-white/[0.08] bg-[#15171C] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#E8A33D]" />
            <div>
              <h2 className="text-base font-semibold text-[#F2F3F5]">
                هارمونی و هم‌خوانی هوشمند (زن و مرد / چندصدایی)
              </h2>
              <p className="text-xs text-[#6F7685]">
                هماهنگ با گام فعال ترانه · قابل شنیدن به‌صورت زنده هنگام ضبط و اعمال روی خروجی نهایی
              </p>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-[#F2F3F5] cursor-pointer">
            <input
              type="checkbox"
              checked={hv.doubleTrack}
              onChange={(e) => updateHarmony({ doubleTrack: e.target.checked })}
              className="accent-[#E8A33D]"
            />
            <span>دوبل‌سازی استودیویی صدا (ADT)</span>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {HARMONY_MODES.map((m) => {
            const active = settings.harmonyMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() =>
                  onUpdate({
                    profileId: 'custom',
                    harmonyMode: m.id,
                    harmonyVoices: {
                      ...hv,
                      femaleBacking:
                        m.id === 'female_backing' || m.id === 'duet_mf' || m.id === 'choir',
                      maleBacking:
                        m.id === 'male_backing' || m.id === 'duet_mf' || m.id === 'choir',
                    },
                  })
                }
                className={`rounded-lg border px-3 py-2.5 text-right transition-colors cursor-pointer ${
                  active
                    ? 'border-[#E8A33D] bg-[#E8A33D]/14 text-[#F2F3F5]'
                    : 'border-white/[0.08] bg-[#1C1F26] text-[#A4AAB6] hover:text-[#F2F3F5]'
                }`}
              >
                <div className="text-xs font-semibold">{m.label}</div>
                <div className="mt-0.5 text-[11px] text-[#6F7685] truncate">{m.desc}</div>
              </button>
            );
          })}
        </div>

        {/* Independent Male / Female Backing Voice Controls */}
        <div className="grid grid-cols-1 gap-5 border-t border-white/[0.08] pt-4 md:grid-cols-3">
          {/* Female Backing Voice */}
          <div className="space-y-3 rounded-lg bg-[#0E0F12]/70 p-4 border border-white/[0.06]">
            <label className="flex items-center justify-between text-xs font-semibold text-[#F2F3F5] cursor-pointer">
              <span>لایه‌ی هم‌خوان زن (روشن و لطیف)</span>
              <input
                type="checkbox"
                checked={hv.femaleBacking}
                onChange={(e) => updateHarmony({ femaleBacking: e.target.checked })}
                className="accent-[#E8A33D]"
              />
            </label>
            <SliderRow
              label="شدت صدای زن"
              value={hv.femaleLevel}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => updateHarmony({ femaleLevel: v })}
            />
            <SliderRow
              label="پخش چپ / راست"
              value={Math.round(hv.femalePan * 100)}
              min={-100}
              max={100}
              unit=""
              onChange={(v) => updateHarmony({ femalePan: v / 100 })}
            />
          </div>

          {/* Male Backing Voice */}
          <div className="space-y-3 rounded-lg bg-[#0E0F12]/70 p-4 border border-white/[0.06]">
            <label className="flex items-center justify-between text-xs font-semibold text-[#F2F3F5] cursor-pointer">
              <span>لایه‌ی هم‌خوان مرد (گرم و بم)</span>
              <input
                type="checkbox"
                checked={hv.maleBacking}
                onChange={(e) => updateHarmony({ maleBacking: e.target.checked })}
                className="accent-[#E8A33D]"
              />
            </label>
            <SliderRow
              label="شدت صدای مرد"
              value={hv.maleLevel}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => updateHarmony({ maleLevel: v })}
            />
            <SliderRow
              label="پخش چپ / راست"
              value={Math.round(hv.malePan * 100)}
              min={-100}
              max={100}
              unit=""
              onChange={(v) => updateHarmony({ malePan: v / 100 })}
            />
          </div>

          {/* Global Harmony Blend & Width */}
          <div className="space-y-3 rounded-lg bg-[#0E0F12]/70 p-4 border border-white/[0.06]">
            <div className="text-xs font-semibold text-[#F2F3F5]">میزان کلی هارمونی و فضا</div>
            <SliderRow
              label="حجم کل هم‌خوانی"
              value={settings.harmonyMix}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => onUpdate({ profileId: 'custom', harmonyMix: v })}
            />
            <SliderRow
              label="پهنای استریو (Stereo)"
              value={hv.stereoSpread}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => updateHarmony({ stereoSpread: v })}
            />
          </div>
        </div>
      </section>

      {/* EQ Curve + Pitch Correction + Tone/Gender Shifter */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-white/[0.08] bg-[#15171C] p-5 space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#F2F3F5]">اکولایزر ۵ بانده صدا</h2>
            <span className="text-xs text-[#6F7685]">
              فیلتر حذف بم اضافه: <span dir="ltr" className="font-mono">{settings.highPassHz} Hz</span>
            </span>
          </div>

          <EqCurveCanvas settings={settings} />

          <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
            <SliderRow
              label="گرمای بم (110Hz)"
              value={settings.eqLow}
              min={-8}
              max={8}
              step={0.5}
              unit=" dB"
              onChange={(v) => onUpdate({ profileId: 'custom', eqLow: v })}
            />
            <SliderRow
              label="حذف کدری (280Hz)"
              value={settings.eqMud}
              min={-8}
              max={6}
              step={0.5}
              unit=" dB"
              onChange={(v) => onUpdate({ profileId: 'custom', eqMud: v })}
            />
            <SliderRow
              label="بدنه صدا (1kHz)"
              value={settings.eqMid}
              min={-6}
              max={6}
              step={0.5}
              unit=" dB"
              onChange={(v) => onUpdate({ profileId: 'custom', eqMid: v })}
            />
            <SliderRow
              label="وضوح خواننده (3.5kHz)"
              value={settings.eqPresence}
              min={-6}
              max={8}
              step={0.5}
              unit=" dB"
              onChange={(v) => onUpdate({ profileId: 'custom', eqPresence: v })}
            />
            <SliderRow
              label="هوای استودیویی (10kHz)"
              value={settings.eqAir}
              min={-6}
              max={8}
              step={0.5}
              unit=" dB"
              onChange={(v) => onUpdate({ profileId: 'custom', eqAir: v })}
            />
            <SliderRow
              label="کاهش صدای سین/شین"
              value={settings.deEsser}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => onUpdate({ profileId: 'custom', deEsser: v })}
            />
          </div>
        </section>

        {/* Pitch Correction, Tone Shift & Dynamics */}
        <section className="rounded-xl border border-white/[0.08] bg-[#15171C] p-5 space-y-5 lg:col-span-5">
          <div className="space-y-3">
            <label className="flex items-center justify-between text-sm font-semibold text-[#F2F3F5] cursor-pointer">
              <span>اصلاح خودکار کوک (Auto-Tune)</span>
              <input
                type="checkbox"
                checked={settings.autoTuneEnabled}
                onChange={(e) =>
                  onUpdate({ profileId: 'custom', autoTuneEnabled: e.target.checked })
                }
                className="accent-[#E8A33D]"
              />
            </label>
            <SliderRow
              label="قدرت اصلاح کوک"
              value={settings.autoTuneStrength}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => onUpdate({ profileId: 'custom', autoTuneStrength: v })}
            />
            <SliderRow
              label="سرعت بازگشت به نت"
              value={settings.autoTuneSpeed}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => onUpdate({ profileId: 'custom', autoTuneSpeed: v })}
            />
          </div>

          <div className="border-t border-white/[0.08] pt-4 space-y-3">
            <h3 className="text-sm font-semibold text-[#F2F3F5]">تغییر تن صدا (مرد ↔ زن)</h3>
            <SliderRow
              label="تغییر گام (نیم‌پرده)"
              value={settings.pitchShift}
              min={-12}
              max={12}
              step={1}
              unit=" st"
              onChange={(v) => onUpdate({ profileId: 'custom', pitchShift: v })}
            />
            <SliderRow
              label="رنگ صدا (بم / روشن)"
              value={settings.formantShift}
              min={-100}
              max={100}
              unit="%"
              onChange={(v) => onUpdate({ profileId: 'custom', formantShift: v })}
            />
          </div>

          <div className="border-t border-white/[0.08] pt-4 space-y-3">
            <h3 className="text-sm font-semibold text-[#F2F3F5]">داینامیک و رنگ گرم</h3>
            <SliderRow
              label="کمپرسور (یکدست‌سازی حجم)"
              value={settings.compressor}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => onUpdate({ profileId: 'custom', compressor: v })}
            />
            <SliderRow
              label="گرمای لامپی (Warmth)"
              value={settings.warmth}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => onUpdate({ profileId: 'custom', warmth: v })}
            />
            <SliderRow
              label="حذف نویز و نفس‌گیر"
              value={settings.noiseGate}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => onUpdate({ profileId: 'custom', noiseGate: v })}
            />
          </div>
        </section>
      </div>

      {/* Space Effects: Stereo Reverb & BPM-Synced Delay */}
      <section className="rounded-xl border border-white/[0.08] bg-[#15171C] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#F2F3F5]">فضاسازی: ریورب استریو و اکو</h2>
          <div className="flex flex-wrap items-center gap-1.5">
            {REVERB_TYPES.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onUpdate({ profileId: 'custom', reverbType: r.id })}
                className={`rounded-lg border px-3 py-1 text-xs cursor-pointer ${
                  settings.reverbType === r.id
                    ? 'border-[#E8A33D] bg-[#E8A33D]/15 text-[#E8A33D]'
                    : 'border-white/[0.08] bg-[#1C1F26] text-[#A4AAB6] hover:text-[#F2F3F5]'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <SliderRow
            label="میزان ریورب"
            value={settings.reverbMix}
            min={0}
            max={100}
            unit="%"
            onChange={(v) => onUpdate({ profileId: 'custom', reverbMix: v })}
          />
          <SliderRow
            label="طول طنین ریورب"
            value={settings.reverbDecay}
            min={0.6}
            max={4.8}
            step={0.1}
            unit="s"
            onChange={(v) => onUpdate({ profileId: 'custom', reverbDecay: v })}
          />
          <SliderRow
            label="میزان اکو (Delay)"
            value={settings.delayMix}
            min={0}
            max={100}
            unit="%"
            onChange={(v) => onUpdate({ profileId: 'custom', delayMix: v })}
          />
          <SliderRow
            label="تکرار اکو"
            value={settings.delayFeedback}
            min={0}
            max={72}
            unit="%"
            onChange={(v) => onUpdate({ profileId: 'custom', delayFeedback: v })}
          />
        </div>
      </section>
    </div>
  );
}

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  onChange: (v: number) => void;
}

function SliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
}: SliderRowProps) {
  const formatted =
    step < 1 ? value.toFixed(1) : `${value > 0 && min < 0 ? '+' : ''}${Math.round(value)}`;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-[#A4AAB6] truncate">{label}</span>
        <span dir="ltr" className="font-mono text-[11px] tabular-nums text-[#F2F3F5] shrink-0">
          {formatted}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-slider w-full"
      />
    </div>
  );
}
