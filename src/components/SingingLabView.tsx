import { useEffect, useMemo, useRef, useState } from 'react';
import { Midi } from '@tonejs/midi';
import { CheckCircle2, CloudUpload, FileAudio, FileMusic, Loader2, Music2, ShieldCheck, Trash2, Wand2 } from 'lucide-react';
import { cancelSingingJob, createSingingJob, createSpeechToSingingJob, cancelSpeechToSingingJob, downloadSpeechToSingingVocal, getSpeechToSingingJob, deleteVoiceEnrollment, downloadSingingVocal, enrollVoice, getSingingCapabilities, getSingingJob, getVoiceEnrollment, phonemizePersianLyrics, type PersianPhonemization, type SingingAuth, type SingingCapabilities, type SingingJob, type SingingNote, type SpeechToSingingJob } from '../lib/singingClient';
import { loadTakeBlob } from '../audio/storage';
import { normalizePersianText, splitPersianWords } from '../lib/persianText';
import { parseSyllableSequence } from '../lib/syllableAlignment';
import { phonemizePersianLyricsLocal } from '../lib/persianPhonemizer';
import { PersianPairCapture } from './PersianPairCapture';
import { normalizeAudioUpload } from '../lib/audioFormats';

interface Props {
  activeTakeId: string | null;
  lyrics: string;
  bpm: number;
  getAccessToken: () => Promise<string>;
  canManagePrivateDataset: boolean;
}
type Enrollment = { enrollmentId: string; status: string };
const terminal = new Set(['succeeded', 'failed', 'cancelled', 'expired']);
const panel = 'rounded-xl border border-white/[0.08] bg-[#15171C] p-5 space-y-4';
const field = 'w-full rounded-lg border border-white/[0.1] bg-[#0E0F12] px-3 py-2.5 text-sm text-[#F2F3F5] focus:border-[#E8A33D] focus:outline-none';

export function SingingLabView({ activeTakeId, lyrics: initialLyrics, bpm, getAccessToken, canManagePrivateDataset }: Props) {
  const [lyrics, setLyrics] = useState(initialLyrics);
  const [personalToken, setPersonalToken] = useState(() => { const saved = localStorage.getItem('rayan_singing_personal_token_v1') || sessionStorage.getItem('rayan_singing_personal_token_v1') || ''; if (saved) { localStorage.setItem('rayan_singing_personal_token_v1', saved); sessionStorage.removeItem('rayan_singing_personal_token_v1'); } return saved; });
  const [tokenDraft, setTokenDraft] = useState(() => localStorage.getItem('rayan_singing_personal_token_v1') || sessionStorage.getItem('rayan_singing_personal_token_v1') || '');
  const [capabilities, setCapabilities] = useState<SingingCapabilities | null>(null);
  const [capabilitiesBusy, setCapabilitiesBusy] = useState(false);
  const [sample, setSample] = useState<Blob | null>(null);
  const [sampleName, setSampleName] = useState('');
  const [consent, setConsent] = useState(false);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [enrollmentBusy, setEnrollmentBusy] = useState(false);
  const [tempo, setTempo] = useState(Math.max(40, Math.min(220, Math.round(bpm))));
  const [meter, setMeter] = useState<'4/4' | '6/8' | '3/4'>('4/4');
  const [notes, setNotes] = useState<SingingNote[]>([]);
  const [syllableSequence, setSyllableSequence] = useState('');
  const [phonemization, setPhonemization] = useState<PersianPhonemization | null>(null);
  const [phonemizationBusy, setPhonemizationBusy] = useState(false);
  const [midiName, setMidiName] = useState('');
  const [job, setJob] = useState<SingingJob | null>(null);
  const [jobBusy, setJobBusy] = useState(false);
  const [error, setError] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [spokenSample, setSpokenSample] = useState<Blob | null>(null);
  const [spokenSampleName, setSpokenSampleName] = useState('');
  const [spokenConsent, setSpokenConsent] = useState(false);
  const [speechJob, setSpeechJob] = useState<SpeechToSingingJob | null>(null);
  const [speechBusy, setSpeechBusy] = useState(false);
  const [speechAudioUrl, setSpeechAudioUrl] = useState('');
  const [loadingTake, setLoadingTake] = useState(false);
  const pollLock = useRef(false);

  const auth: SingingAuth = useMemo(() => ({ getPersonalToken: () => personalToken }), [personalToken]);
  const personalStorageKey = 'rayan_singing_enrollment_v1_personal';

  useEffect(() => { setLyrics(initialLyrics); setPhonemization(null); setSyllableSequence(''); setNotes(current => current.map(note => ({ ...note, lyric: '' }))); }, [initialLyrics]);
  useEffect(() => {
    if (!personalToken) { setCapabilities(null); return; }
    let active = true;
    setCapabilitiesBusy(true);
    getSingingCapabilities(auth).then(value => {
      if (active) setCapabilities(value);
    }).catch(e => {
      if (active) setError(e instanceof Error ? e.message : 'بررسی وضعیت موتور آواز ناموفق بود.');
    }).finally(() => { if (active) setCapabilitiesBusy(false); });
    return () => { active = false; };
  }, [auth, personalToken]);

  useEffect(() => {
    if (!personalToken) { setEnrollment(null); return; }
    let active = true;
    const storedId = localStorage.getItem(personalStorageKey);
    if (!storedId) { setEnrollment(null); return; }
    getVoiceEnrollment(auth, storedId).then(value => {
      if (active) setEnrollment(value);
    }).catch(() => {
      if (active) localStorage.removeItem(personalStorageKey);
    });
    return () => { active = false; };
  }, [auth, personalToken]);
  useEffect(() => {
    let alive = true;
    if (!activeTakeId) return;
    setLoadingTake(true);
    loadTakeBlob(activeTakeId).then(blob => {
      if (alive && blob) { setSample(blob); setSampleName('برداشت انتخاب‌شده از استودیو'); }
    }).catch(() => {}).finally(() => { if (alive) setLoadingTake(false); });
    return () => { alive = false; };
  }, [activeTakeId]);

  useEffect(() => {
    if (!enrollment?.enrollmentId || enrollment.status === 'ready' || enrollment.status === 'failed') return;
    let active = true;
    const timer = window.setInterval(async () => {
      try {
        const next = await getVoiceEnrollment(auth, enrollment.enrollmentId);
        if (active) setEnrollment(next);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'بررسی وضعیت پروفایل صدا ناموفق بود.');
      }
    }, 4000);
    return () => { active = false; window.clearInterval(timer); };
  }, [auth, enrollment?.enrollmentId, enrollment?.status]);

  useEffect(() => {
    if (!job?.jobId || terminal.has(job.status)) return;
    const timer = window.setInterval(async () => {
      if (pollLock.current) return;
      pollLock.current = true;
      try {
        const next = await getSingingJob(auth, job.jobId);
        setJob(next);
        if (next.status === 'succeeded') {
          const wav = await downloadSingingVocal(auth, next.jobId);
          const url = URL.createObjectURL(wav);
          setAudioUrl(old => { if (old) URL.revokeObjectURL(old); return url; });
        } else if (next.status === 'failed') setError(next.error || next.message || 'پردازش آواز ناموفق بود.');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'ارتباط با وضعیت پردازش قطع شد.');
      } finally { pollLock.current = false; }
    }, 3500);
    return () => window.clearInterval(timer);
  }, [auth, job?.jobId, job?.status]);

  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl); }, [audioUrl]);
  useEffect(() => {
    if (!speechJob?.jobId || terminal.has(speechJob.status)) return;
    let active = true;
    const timer = window.setInterval(async () => {
      if (pollLock.current) return;
      pollLock.current = true;
      try {
        const next = await getSpeechToSingingJob(auth, speechJob.jobId);
        if (!active) return;
        setSpeechJob(next);
        if (next.status === 'succeeded') {
          const wav = await downloadSpeechToSingingVocal(auth, next.jobId);
          if (!active) return;
          const url = URL.createObjectURL(wav);
          setSpeechAudioUrl(old => { if (old) URL.revokeObjectURL(old); return url; });
        } else if (next.status === 'failed') {
          setError(next.error || next.message || 'تبدیل گفتار به آواز ناموفق بود.');
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'ارتباط با موتور گفتار به آواز قطع شد.');
      } finally { pollLock.current = false; }
    }, 3500);
    return () => { active = false; window.clearInterval(timer); };
  }, [auth, speechJob?.jobId, speechJob?.status]);
  useEffect(() => () => { if (speechAudioUrl) URL.revokeObjectURL(speechAudioUrl); }, [speechAudioUrl]);

  const setErrorSafe = (message: string) => setError(message);
  const handleMidi = async (file: File) => {
    setError('');
    try {
      const midi = new Midi(await file.arrayBuffer());
      const ppq = midi.header.ppq;
      const melodicTracks = midi.tracks.filter(track => !track.instrument.percussion && track.notes.length > 0);
      const sourceTrack = [...melodicTracks].sort((a,b) => b.notes.length - a.notes.length)[0];
      const all = sourceTrack?.notes || [];
      if (!all.length) throw new Error('فایل MIDI ترک ملودیکِ دارای نت ندارد.');
      if (all.length > 1200) throw new Error('تعداد نت‌های ترک ملودی از سقف ۱۲۰۰ بیشتر است.');
      const sorted = [...all].sort((a,b) => a.ticks - b.ticks);
      const parsed = sorted.map(note => {
        if (note.midi < 36 || note.midi > 96) throw new Error('محدوده نت MIDI باید بین C2 و C7 باشد؛ فایل به‌صورت خودکار تغییر داده نشد.');
        const durationBeats = note.durationTicks / ppq;
        if (!Number.isFinite(durationBeats) || durationBeats <= 0 || durationBeats > 16) throw new Error('مدت یکی از نت‌های MIDI خارج از محدوده مجاز است.');
        return { midi: note.midi, durationBeats, lyric: '' };
      });
      if (parsed.length < 2) throw new Error('برای ساخت ملودی حداقل دو نت لازم است.');
      setNotes(parsed);
      setSyllableSequence('');
      setMidiName(file.name);
      const signature = midi.header.timeSignatures[0]?.timeSignature;
      if (signature?.[0] === 6 && signature?.[1] === 8) setMeter('6/8');
      else if (signature?.[0] === 3 && signature?.[1] === 4) setMeter('3/4');
      else setMeter('4/4');
      const detectedTempo = midi.header.tempos[0]?.bpm;
      if (detectedTempo && Number.isFinite(detectedTempo)) setTempo(Math.round(Math.max(40, Math.min(220, detectedTempo))));
    } catch (e) { setErrorSafe(e instanceof Error ? e.message : 'خواندن فایل MIDI انجام نشد.'); }
  };

  const handlePhonemize = async () => {
    if (!lyrics.trim()) return setError('ابتدا متن شعر فارسی را وارد کن.');
    setPhonemizationBusy(true); setPhonemization(null); setError('');
    try {
      const normalizedLyrics = normalizePersianText(lyrics);
      const result = capabilities?.phonemizerConfigured
        ? await phonemizePersianLyrics(auth, normalizedLyrics)
        : await phonemizePersianLyricsLocal(normalizedLyrics);
      setPhonemization(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تحلیل آوایی متن فارسی انجام نشد.');
    } finally { setPhonemizationBusy(false); }
  };

  const updatePhoneme = (index: number, ipa: string) => setPhonemization(current => current
    ? { ...current, tokens: current.tokens.map(token => token.index === index ? { ...token, ipa } : token) }
    : current);
  const applySyllableSequence = () => {
    try {
      const units = parseSyllableSequence(syllableSequence, notes.length);
      setNotes(current => current.map((note, index) => ({ ...note, lyric: units[index] })));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تطبیق هجاها با نت‌ها ناموفق بود.');
    }
  };
  const updateNoteLyric = (index: number, lyric: string) => setNotes(current => current.map((note, i) => i === index ? { ...note, lyric } : note));

  const handleEnroll = async () => {
    if (!sample) return setError('ابتدا یک نمونه صوتی انتخاب کن.');
    if (!consent) return setError('تأیید رضایت صاحب صدا الزامی است.');
    setEnrollmentBusy(true); setError('');
    try {
      const result = await enrollVoice(auth, sample, consent);
      setEnrollment(result);
      localStorage.setItem(personalStorageKey, result.enrollmentId);
      if (result.status === 'queued' || result.status === 'processing') {
        const updated = await getVoiceEnrollment(auth, result.enrollmentId);
        setEnrollment(updated);
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'ثبت نمونه صدا انجام نشد.'); }
    finally { setEnrollmentBusy(false); }
  };

  const handleDeleteEnrollment = async () => {
    if (!enrollment) return;
    setEnrollmentBusy(true); setError('');
    try { await deleteVoiceEnrollment(auth, enrollment.enrollmentId); localStorage.removeItem(personalStorageKey); setEnrollment(null); setJob(null); setAudioUrl(old => { if (old) URL.revokeObjectURL(old); return ''; }); }
    catch (e) { setError(e instanceof Error ? e.message : 'حذف پروفایل صدا انجام نشد.'); }
    finally { setEnrollmentBusy(false); }
  };

  const handleCreateSpeech = async () => {
    if (!spokenSample) return setError('ابتدا فایل صدای معمولی خودت را انتخاب کن.');
    if (!spokenConsent) return setError('رضایت برای پردازش صدای گفتاری الزامی است.');
    if (!lyrics.trim()) return setError('متن شعر را وارد کن تا مدل واژه‌ها را دقیق حفظ کند.');
    if (!capabilities?.speechToSingingReady) return setError('موتور فارسی گفتار به آواز هنوز از سمت سرویس تأیید نشده است.');
    setSpeechBusy(true); setError('');
    try {
      const created = await createSpeechToSingingJob(auth, spokenSample, normalizePersianText(lyrics), spokenConsent);
      setSpeechJob(created);
      setSpeechAudioUrl(old => { if (old) URL.revokeObjectURL(old); return ''; });
    } catch (e) { setError(e instanceof Error ? e.message : 'ارسال گفتار برای تبدیل به آواز انجام نشد.'); }
    finally { setSpeechBusy(false); }
  };

  const handleCancelSpeech = async () => {
    if (!speechJob) return;
    setSpeechBusy(true);
    try { await cancelSpeechToSingingJob(auth, speechJob.jobId); setSpeechJob({ ...speechJob, status: 'cancelled' }); }
    catch (e) { setError(e instanceof Error ? e.message : 'لغو تبدیل گفتار به آواز ناموفق بود.'); }
    finally { setSpeechBusy(false); }
  };

  const handleCreate = async () => {
    if (!enrollment || enrollment.status !== 'ready') return setError('ابتدا ثبت و آماده‌شدن پروفایل صدا را کامل کن.');
    if (!lyrics.trim()) return setError('متن شعر خالی است.');
    if (notes.length < 2 || notes.some(note => !note.lyric.trim())) return setError('برای هر نت، هجا یا واژه متناظر وارد کن.');
    setJobBusy(true); setError('');
    try {
      const created = await createSingingJob(auth, { enrollmentId: enrollment.enrollmentId, lyrics: normalizePersianText(lyrics), melody: { notes, tempo, meter } });
      setJob(created);
      setAudioUrl(old => { if (old) URL.revokeObjectURL(old); return ''; });
    } catch (e) { setError(e instanceof Error ? e.message : 'ساخت درخواست آواز انجام نشد.'); }
    finally { setJobBusy(false); }
  };

  const handleCancel = async () => {
    if (!job) return;
    setJobBusy(true);
    try { await cancelSingingJob(auth, job.jobId); setJob({ ...job, status: 'cancelled' }); }
    catch (e) { setError(e instanceof Error ? e.message : 'لغو پردازش انجام نشد.'); }
    finally { setJobBusy(false); }
  };

  return <div className="space-y-5" dir="rtl">
    <header className="space-y-2">
      <div className="flex items-center gap-2 text-[#E8A33D]"><Music2 size={22}/><h1 className="text-lg font-bold text-[#F2F3F5]">آزمایشگاه آواز با صدای خودم</h1></div>
      <div className="rounded-lg border border-white/10 bg-[#0E0F12] p-3 text-xs leading-6">
        <div className="flex items-center justify-between gap-2"><span className="font-semibold text-[#D8DCE4]">وضعیت زیرساخت آواز</span><span className={capabilities?.inferenceReady ? 'text-[#34B87E]' : 'text-[#E8A33D]'}>{capabilitiesBusy ? 'در حال بررسی' : capabilities?.inferenceReady ? 'آماده' : capabilities?.providerConfigured ? 'مدل نیازمند آزمون' : personalToken ? 'موتور ابری متصل نیست' : 'ابزارهای محلی فعال'}</span></div>
        <p className="text-[#A4AAB6]">پشتیبانی فارسی: {capabilities?.language.status === 'verified' ? 'تأییدشده' : 'هنوز تأیید نشده'} · مدل: {capabilities?.model.id || 'متصل نشده'}</p>
      </div>
    </header>

    <section className={panel}>
      <div className="flex items-center gap-2 text-[#E8A33D]"><ShieldCheck size={20}/><h2 className="font-semibold text-[#F2F3F5]">اتصال قابلیت‌های ابری (اختیاری برای ابزارهای محلی)</h2></div>
      {personalToken ? (
        <div className="space-y-2 text-xs leading-6">
          <p className="text-[#34B87E]">کلید دسترسی شخصی ثبت شده است.</p>
          <p className="text-[#A4AAB6]">{capabilitiesBusy ? "در حال بررسی سرویس ابری…" : capabilities?.message || "وضعیت سرویس ابری هنوز دریافت نشده است."}</p>
          <button type="button" onClick={() => { localStorage.removeItem("rayan_singing_personal_token_v1"); sessionStorage.removeItem("rayan_singing_personal_token_v1"); setPersonalToken(""); setTokenDraft(""); setCapabilities(null); setEnrollment(null); setJob(null); setAudioUrl(old => { if (old) URL.revokeObjectURL(old); return ""; }); }} className="text-[#F4A6A6] underline">قطع اتصال کلید ابری از این دستگاه</button>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs leading-6 text-[#A4AAB6]">برای ثبت پروفایل صدا و پردازش ابری، کلید دسترسی شخصی لازم است. تحلیل تلفظ فارسی، ورود MIDI و تطبیق هجاها بدون این کلید هم در همین دستگاه در دسترس‌اند.</p>
          <input type="password" autoComplete="off" value={tokenDraft} onChange={e=>setTokenDraft(e.target.value)} placeholder="کلید دسترسی شخصی" className={field} dir="ltr"/>
          <button type="button" onClick={()=>{const value=tokenDraft.trim();if(value.length<32){setError("کلید دسترسی باید معتبر باشد.");return;}localStorage.setItem("rayan_singing_personal_token_v1",value);sessionStorage.removeItem("rayan_singing_personal_token_v1");setPersonalToken(value);setError("");}} className="w-full rounded-lg bg-[#E8A33D] px-4 py-3 text-sm font-semibold text-[#0E0F12]">اتصال قابلیت‌های ابری</button>
        </div>
      )}
    </section>

    <PersianPairCapture getAccessToken={getAccessToken} canManagePrivateDataset={canManagePrivateDataset} />

    <section className={panel}>
      <div className="flex items-center gap-2"><Wand2 className="text-[#E8A33D]" size={19}/><h2 className="font-semibold">تبدیل صدای معمولی به آواز فارسی (بدون MIDI)</h2></div>
      <p className="text-xs leading-6 text-[#A4AAB6]">شعر را با صدای عادی و بدون آواز خواندن ضبط کن. مدل باید خودش ملودی، ریتم و کشش هجاها را بسازد؛ نیازی به فایل MIDI یا تطبیق دستی نت‌ها نیست.</p>
      <label className="block space-y-1.5 text-xs text-[#A4AAB6]"><span>فایل ضبط‌شدهٔ گفتار فارسی</span><input type="file" accept="audio/wav,audio/x-wav,audio/mpeg,audio/mp4,audio/webm,audio/ogg,.wav,.mp3,.m4a,.webm,.ogg" onChange={e=>{const file=e.target.files?.[0];if(file){try{if(file.size>20*1024*1024)throw new Error('حجم فایل گفتار نباید بیشتر از ۲۰ مگابایت باشد.');const normalized=normalizeAudioUpload(file,['audio/wav','audio/mpeg','audio/mp4','audio/webm','audio/ogg']);setSpokenSample(normalized);setSpokenSampleName(file.name);setSpeechJob(null);setSpeechAudioUrl(old=>{if(old)URL.revokeObjectURL(old);return '';});setError('');}catch(error){setError(error instanceof Error?error.message:'قالب فایل گفتار پشتیبانی نمی‌شود.');e.currentTarget.value='';}}}} className="block w-full text-xs text-[#A4AAB6] file:ml-3 file:rounded-lg file:border-0 file:bg-[#292D36] file:px-3 file:py-2 file:text-[#F2F3F5]"/></label>
      {spokenSampleName && <p className="text-xs text-[#D8DCE4]">فایل انتخاب‌شده: {spokenSampleName}</p>}
      <label className="flex items-start gap-2 text-xs leading-6 text-[#D8DCE4]"><input type="checkbox" checked={spokenConsent} onChange={e=>setSpokenConsent(e.target.checked)} className="mt-1 accent-[#E8A33D]"/><span>این صدا متعلق به من است یا اجازهٔ صاحب صدا را دارم و با ارسال آن به سرویس ابری برای تبدیل گفتار به آواز موافقم.</span></label>
      <div className="rounded-lg border border-white/10 bg-[#0E0F12] p-3 text-xs leading-6">
        <span className="font-semibold text-[#D8DCE4]">وضعیت موتور: </span>
        <span className={capabilities?.speechToSingingReady?'text-[#34B87E]':'text-[#E8A33D]'}>{capabilitiesBusy?'در حال بررسی…':capabilities?.speechToSingingReady?'مدل فارسی تأیید شده':'مدل گفتار به آواز فارسی هنوز آماده/تأیید نشده'}</span>
        {capabilities?.speechToSingingModel && <p className="text-[#A4AAB6]" dir="ltr">{capabilities.speechToSingingModel}</p>}
      </div>
      <button type="button" onClick={handleCreateSpeech} disabled={speechBusy||!spokenSample||!spokenConsent||!lyrics.trim()||!capabilities?.speechToSingingReady} className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#E8A33D] px-4 py-3 text-sm font-semibold text-[#0E0F12] disabled:opacity-40">{speechBusy?<Loader2 className="animate-spin" size={17}/>:<Wand2 size={17}/>}تبدیل گفتار من به آواز</button>
      {speechJob && <div className="space-y-3 rounded-lg border border-white/10 bg-[#0E0F12] p-3">
        <div className="flex items-center justify-between gap-2 text-xs"><span>وضعیت: {speechJob.status}</span><span>{speechJob.progress!==undefined?Math.round(speechJob.progress)+'%':''}</span></div>
        {speechJob.message && <p className="text-xs text-[#A4AAB6]">{speechJob.message}</p>}
        {speechJob.progress!==undefined && <div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-[#E8A33D]" style={{width:Math.max(0,Math.min(100,speechJob.progress))+'%'}}/></div>}
        {speechAudioUrl && <div className="space-y-2"><audio controls src={speechAudioUrl} className="w-full"/><a href={speechAudioUrl} download="rayan-persian-speech-to-singing.wav" className="block rounded-lg border border-[#34B87E]/40 px-4 py-3 text-center text-sm text-[#34B87E]">دریافت آواز فارسی WAV</a></div>}
        {!terminal.has(speechJob.status) && <button type="button" onClick={handleCancelSpeech} disabled={speechBusy} className="w-full rounded-lg border border-white/10 px-4 py-2 text-xs text-[#F4A6A6]">لغو پردازش</button>}
      </div>}
    </section>

    <section className={panel}>
      <div className="flex items-center gap-2"><FileAudio className="text-[#E8A33D]" size={19}/><h2 className="font-semibold">۱. نمونه صدای صاحب پروفایل</h2></div>
      <input type="file" accept="audio/wav,audio/x-wav,audio/mpeg,audio/mp4,audio/webm,audio/ogg,.wav,.mp3,.m4a,.webm,.ogg" onChange={e => { const file=e.target.files?.[0]; if(file){ try { if(file.size > 15 * 1024 * 1024) throw new Error("حجم نمونه صدا نباید بیشتر از ۱۵ مگابایت باشد."); const normalized=normalizeAudioUpload(file,["audio/wav","audio/mpeg","audio/mp4","audio/webm","audio/ogg"]); setSample(normalized);setSampleName(file.name);setEnrollment(null);setError(""); } catch(error) { setError(error instanceof Error ? error.message : "قالب نمونه صوتی پشتیبانی نمی‌شود.");e.currentTarget.value=""; } } }} className="block w-full text-xs text-[#A4AAB6] file:ml-3 file:rounded-lg file:border-0 file:bg-[#292D36] file:px-3 file:py-2 file:text-[#F2F3F5]"/>
      {sampleName && <p className="text-xs text-[#D8DCE4]">نمونه انتخاب‌شده: {sampleName} {loadingTake ? '· در حال بارگذاری…' : ''}</p>}
      <label className="flex items-start gap-2 text-xs leading-6 text-[#D8DCE4]"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} className="mt-1 accent-[#E8A33D]"/><span>تأیید می‌کنم این نمونه صدای خودم است یا اجازه صریح صاحب صدا را دارم و با پردازش ابری آن برای ساخت صدای آواز موافقم.</span></label>
      <button onClick={handleEnroll} disabled={enrollmentBusy || !sample || !consent || !capabilities?.providerConfigured} className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#E8A33D] px-4 py-3 text-sm font-semibold text-[#0E0F12] disabled:opacity-40">{enrollmentBusy ? <Loader2 className="animate-spin" size={17}/> : <CloudUpload size={17}/>}ثبت پروفایل صوتی</button>
      {enrollment && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0E0F12] p-3 text-xs">
        <span className="flex items-center gap-2">{enrollment.status === 'ready' ? <CheckCircle2 className="text-[#34B87E]" size={16}/> : <Loader2 className="animate-spin text-[#E8A33D]" size={16}/>}وضعیت پروفایل: {enrollment.status}</span>
        <button onClick={handleDeleteEnrollment} disabled={enrollmentBusy} className="flex items-center gap-1 text-[#F4A6A6]"><Trash2 size={14}/>حذف پروفایل</button>
      </div>}
    </section>

    <section className={panel}>
      <div className="flex items-center gap-2"><FileMusic className="text-[#E8A33D]" size={19}/><h2 className="font-semibold">۲. شعر و ملودی</h2></div>
      <label className="block space-y-1.5"><span className="text-xs text-[#A4AAB6]">متن کامل شعر فارسی</span><textarea value={lyrics} onChange={e=>{setLyrics(e.target.value);setPhonemization(null);setSyllableSequence('');setNotes(current=>current.map(note=>({...note,lyric:''})));}} rows={6} maxLength={6000} className={field} placeholder="متن شعر را وارد کن…"/></label>
            <div className="space-y-2">
        <button type="button" onClick={handlePhonemize} disabled={phonemizationBusy || !lyrics.trim()} className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#E8A33D]/40 px-4 py-3 text-sm text-[#E8A33D] disabled:opacity-40">
          {phonemizationBusy ? <Loader2 className="animate-spin" size={17}/> : <Wand2 size={17}/>}
          تحلیل تلفظ فارسی (IPA)
        </button>
        {phonemization && <div className="space-y-2 rounded-lg border border-white/10 bg-[#0E0F12] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#D8DCE4]">پیش‌نویس آوانویسی IPA</span>
            <span className="text-[#E8A33D]">{phonemization.engine} · {phonemization.engineVersion}</span>
          </div>
          <div className="max-h-52 space-y-1 overflow-y-auto">
            {phonemization.tokens.filter(token => token.kind === 'word').map(token => <div key={token.index} className="grid grid-cols-[1fr_1.2fr] gap-3 border-b border-white/5 py-1.5 text-xs">
              <span className="text-[#D8DCE4]">{token.text}</span>
              <input aria-label={"آوانویسی IPA واژه " + token.text} value={token.ipa} onChange={e=>updatePhoneme(token.index,e.target.value)} placeholder="IPA" className="min-w-0 rounded-md border border-white/10 bg-[#15171C] px-2 py-1 text-left font-mono text-xs text-[#A4AAB6]" dir="ltr"/>
            </div>)}
          </div>
          <span className="text-[10px] text-[#E8A33D]">وضعیت: نیازمند بازبینی انسانی</span>
        </div>}
      </div>
      <label className="block space-y-1.5"><span className="text-xs text-[#A4AAB6]">فایل ملودی MIDI</span><input type="file" accept=".mid,.midi,audio/midi" onChange={e=>{const f=e.target.files?.[0];if(f)void handleMidi(f);e.currentTarget.value='';}} className="block w-full text-xs text-[#A4AAB6] file:ml-3 file:rounded-lg file:border-0 file:bg-[#292D36] file:px-3 file:py-2 file:text-[#F2F3F5]"/></label>
      {midiName && <p className="text-xs text-[#A4AAB6]">ترک ملودیک انتخاب‌شده از فایل: {midiName} · {notes.length} نت</p>}
      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1.5 text-xs text-[#A4AAB6]">سرعت (BPM)<input type="number" min={40} max={220} value={tempo} onChange={e=>setTempo(Math.max(40,Math.min(220,Number(e.target.value)||40)))} className={field}/></label>
        <label className="space-y-1.5 text-xs text-[#A4AAB6]">میزان<select value={meter} onChange={e=>setMeter(e.target.value as typeof meter)} className={field}><option>4/4</option><option>6/8</option><option>3/4</option></select></label>
      </div>
      {notes.length > 0 && <div className="space-y-3 rounded-lg border border-white/10 bg-[#0E0F12] p-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[#D8DCE4]">تطبیق دستی هجا با نت‌ها</span>
          <span className="text-[#E8A33D]">{notes.length} نت</span>
        </div>
        <textarea value={syllableSequence} onChange={e=>setSyllableSequence(e.target.value)} rows={3} className={field} placeholder="مثال: سا لا م ..."/>
        <button type="button" onClick={applySyllableSequence} disabled={!syllableSequence.trim() || notes.length === 0} className="w-full rounded-lg border border-[#E8A33D]/40 px-3 py-2 text-xs text-[#E8A33D] disabled:opacity-40">اعمال هجاها به ترتیب روی نت‌ها</button>
      </div>}
      {notes.length > 0 && <div className="space-y-2">
        <div className="max-h-72 space-y-2 overflow-y-auto">
          {notes.map((note,index)=><div key={index} className="grid grid-cols-[52px_1fr_64px] items-center gap-2 rounded-lg bg-[#0E0F12] p-2 text-xs">
            <span className="font-mono text-[#E8A33D]" dir="ltr">MIDI {note.midi}</span>
            <input value={note.lyric} onChange={e=>updateNoteLyric(index,e.target.value)} placeholder="هجا / واژه" className="min-w-0 rounded-md border border-white/10 bg-[#15171C] px-2 py-2 text-sm"/>
            <span className="text-left font-mono text-[#A4AAB6]" dir="ltr">{note.durationBeats.toFixed(2)} beat</span>
          </div>)}
        </div>
      </div>}
      <button onClick={handleCreate} disabled={jobBusy || !capabilities?.inferenceReady || !enrollment || enrollment.status !== 'ready' || notes.length < 2} className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#E8A33D] px-4 py-3 text-sm font-semibold text-[#0E0F12] disabled:opacity-40">{jobBusy ? <Loader2 className="animate-spin" size={17}/> : <Wand2 size={17}/>}ساخت آواز با صدای من</button>
    </section>

    {job && <section className={panel}>
      <h2 className="font-semibold">۳. پردازش و خروجی</h2>
      <div className="flex items-center justify-between text-xs"><span>وضعیت: {job.status}</span><span>{Number.isFinite(job.progress) ? Math.round(job.progress || 0)+'%' : ''}</span></div>
      {job.message && <p className="text-xs text-[#A4AAB6]">{job.message}</p>}
      {job.progress !== undefined && <div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-[#E8A33D] transition-all" style={{width:Math.max(0,Math.min(100,job.progress))+'%'}}/></div>}
      {audioUrl && <div className="space-y-3"><audio controls src={audioUrl} className="w-full"/><a href={audioUrl} download="rayan-vocal-only.wav" className="block rounded-lg border border-[#34B87E]/40 px-4 py-3 text-center text-sm text-[#34B87E]">دریافت فایل WAV صدای خواننده</a></div>}
      {!terminal.has(job.status) && <button onClick={handleCancel} disabled={jobBusy} className="w-full rounded-lg border border-white/10 px-4 py-2 text-xs text-[#F4A6A6]">لغو پردازش</button>}
    </section>}
    {error && <div role="alert" className="rounded-lg border border-[#E05252]/40 bg-[#E05252]/10 p-3 text-xs leading-6 text-[#F4A6A6]">{error}</div>}
  </div>;
}
