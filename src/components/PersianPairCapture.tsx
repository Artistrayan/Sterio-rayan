import { useEffect, useRef, useState } from 'react';
import { Download, Mic, Square, ShieldCheck } from 'lucide-react';
import { normalizePersianText } from '../lib/persianText';
import { clearPersistedPairCapture, loadPersistedPairCapture, savePersistedPairCapture } from '../audio/persianPairStorage';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { assessAudioQuality, AUDIO_QUALITY_ISSUE_LABELS, type AudioQualityMetrics, type AudioQualityReport } from '../lib/audioQuality';
import { deleteRvcTrainingPair, uploadRvcTrainingPair } from '../lib/rvcClient';

type TakeKind = 'speech' | 'singing';
type SavedTake = { blob: Blob; url: string; mimeType: string; durationMs: number };
type InspectedTake = AudioQualityMetrics & { report: AudioQualityReport };
const card = 'rounded-lg border border-white/10 bg-[#0E0F12] p-3 space-y-3';
const button = 'rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-40';
const MAX_RECORDING_MS = 240_000;
const UPLOADED_PAIRS_KEY = 'rayan_rvc_uploaded_pairs_v1';
const CURRENT_UPLOADED_PAIR_KEY = 'rayan_rvc_current_uploaded_pair_v1';
type UploadedPairRecord = { id: string; singingDurationMs: number; uploadedAt: string };
function loadUploadedPairs(): UploadedPairRecord[] {
  try {
    const value = JSON.parse(localStorage.getItem(UPLOADED_PAIRS_KEY) || '[]');
    return Array.isArray(value) ? value.filter((item): item is UploadedPairRecord => item && /^[a-f0-9]{32}$/.test(item.id) && Number.isFinite(item.singingDurationMs) && item.singingDurationMs > 0 && typeof item.uploadedAt === 'string') : [];
  } catch { return []; }
}

interface RayanDownloadBridge {
  saveFile(options: { filename: string; mimeType: string; dataBase64: string }): Promise<{ uri: string; location: string }>;
}
const RayanDownload = registerPlugin<RayanDownloadBridge>('RayanDownload');

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('خواندن فایل برای ذخیره‌سازی ناموفق بود.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      if (comma < 0) reject(new Error('ساخت داده فایل ناموفق بود.'));
      else resolve(result.slice(comma + 1));
    };
    reader.readAsDataURL(blob);
  });
}

async function convertAudioToWav(source: Blob): Promise<Blob> {
  const targetSampleRate = 24_000;
  const context = new AudioContext();
  try {
    const decoded = await context.decodeAudioData(await source.arrayBuffer());
    const targetFrames = Math.ceil(decoded.duration * targetSampleRate);
    if (!targetFrames || targetFrames > targetSampleRate * 240) {
      throw new Error('مدت فایل برای تبدیل آموزشی معتبر نیست.');
    }
    const offline = new OfflineAudioContext(1, targetFrames, targetSampleRate);
    const sourceNode = offline.createBufferSource();
    sourceNode.buffer = decoded;
    sourceNode.connect(offline.destination);
    sourceNode.start(0);
    const audio = await offline.startRendering();
    const samples = audio.getChannelData(0);
    const bytesPerSample = 2;
    const dataBytes = samples.length * bytesPerSample;
    const buffer = new ArrayBuffer(44 + dataBytes);
    const view = new DataView(buffer);
    const writeText = (offset: number, value: string) => {
      for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
    };
    writeText(0, 'RIFF');
    view.setUint32(4, 36 + dataBytes, true);
    writeText(8, 'WAVE');
    writeText(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, targetSampleRate, true);
    view.setUint32(28, targetSampleRate * bytesPerSample, true);
    view.setUint16(32, bytesPerSample, true);
    view.setUint16(34, 16, true);
    writeText(36, 'data');
    view.setUint32(40, dataBytes, true);
    let offset = 44;
    for (let frame = 0; frame < samples.length; frame++) {
      const sample = Math.max(-1, Math.min(1, samples[frame]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += bytesPerSample;
    }
    return new Blob([buffer], { type: 'audio/wav' });
  } finally {
    await context.close();
  }
}

async function saveOrShareAudioFile(blob: Blob, filename: string, title: string): Promise<string> {
  const isAudio = blob.type.startsWith('audio/');
  const exportBlob = isAudio ? await convertAudioToWav(blob) : blob;
  const exportName = isAudio ? filename.replace(/\\.(webm|m4a|mp4|ogg|opus|wav)$/i, '.wav') : filename;
  const mimeType = isAudio ? 'audio/wav' : (exportBlob.type || 'application/octet-stream');
  const file = new File([exportBlob], exportName, { type: mimeType });
  if (Capacitor.isNativePlatform()) {
    const dataBase64 = await blobToBase64(exportBlob);
    const saved = await RayanDownload.saveFile({ filename: exportName, mimeType, dataBase64 });
    return `فایل صوتی WAV در پوشه ${saved.location} ذخیره شد.`;
  }
  if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    await navigator.share({ title, files: [file] });
    return isAudio ? 'فایل صوتی WAV برای ذخیره یا اشتراک‌گذاری آماده شد.' : 'پنجره اشتراک‌گذاری فایل باز شد.';
  }
  const url = URL.createObjectURL(exportBlob);
  const link = document.createElement('a');
  link.href = url;
  link.download = exportName;
  link.target = '_blank';
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  return isAudio ? 'درخواست دریافت فایل صوتی WAV به مرورگر ارسال شد.' : 'درخواست دریافت فایل به مرورگر ارسال شد.';
}

function chooseMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  return ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(type => MediaRecorder.isTypeSupported(type)) || '';
}

export function PersianPairCapture({ getAccessToken, canManagePrivateDataset }: { getAccessToken: () => Promise<string>; canManagePrivateDataset: boolean }) {
  const [text, setText] = useState('');
  const [consent, setConsent] = useState(false);
  const [consentAt, setConsentAt] = useState<string | null>(null);
  const [trainingUploadConsent, setTrainingUploadConsent] = useState(false);
  const [uploadingPair, setUploadingPair] = useState(false);
  const [uploadedPairs, setUploadedPairs] = useState<UploadedPairRecord[]>(loadUploadedPairs);
  const [currentPairUploadedId, setCurrentPairUploadedId] = useState(() => localStorage.getItem(CURRENT_UPLOADED_PAIR_KEY) || '');
  const [recording, setRecording] = useState<TakeKind | null>(null);
  const [speech, setSpeech] = useState<SavedTake | null>(null);
  const [singing, setSinging] = useState<SavedTake | null>(null);
  const [speechQuality, setSpeechQuality] = useState<InspectedTake | null>(null);
  const [singingQuality, setSingingQuality] = useState<InspectedTake | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [storageReady, setStorageReady] = useState(false);
  const [manifestUrl, setManifestUrl] = useState('');
  const [manifestBlob, setManifestBlob] = useState<Blob | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const startedAtRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const urlsRef = useRef<string[]>([]);

  useEffect(() => {
    let alive = true;
    loadPersistedPairCapture().then(async saved => {
      if (!alive || !saved) return;
      setText(saved.text || '');
      setConsentAt(saved.consentAt || null);
      setConsent(!!saved.consentAt);
      for (const kind of ['speech', 'singing'] as const) {
        const take = saved[kind];
        if (!take?.blob?.size) continue;
        const url = URL.createObjectURL(take.blob);
        urlsRef.current.push(url);
        const restored = { ...take, url };
        if (kind === 'speech') setSpeech(restored); else setSinging(restored);
        try {
          const quality = await inspectAudio(restored);
          if (!alive) return;
          if (kind === 'speech') setSpeechQuality(quality); else setSingingQuality(quality);
        } catch { /* Human review remains required if a browser cannot decode this format. */ }
      }
    }).catch(() => {
      if (alive) setError('ذخیره محلی در دسترس نیست؛ فضای ذخیره‌سازی مرورگر را بررسی کن.');
    }).finally(() => { if (alive) setStorageReady(true); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    try { localStorage.setItem(UPLOADED_PAIRS_KEY, JSON.stringify(uploadedPairs)); } catch { setError('ذخیره فهرست ارسال‌های خصوصی در حافظه محلی ناموفق بود.'); }
  }, [uploadedPairs]);

  useEffect(() => {
    try {
      if (currentPairUploadedId) localStorage.setItem(CURRENT_UPLOADED_PAIR_KEY, currentPairUploadedId);
      else localStorage.removeItem(CURRENT_UPLOADED_PAIR_KEY);
    } catch { setError('ذخیره وضعیت ارسال فعلی ناموفق بود.'); }
  }, [currentPairUploadedId]);

  useEffect(() => {
    if (!storageReady) return;
    void savePersistedPairCapture({
      text, consentAt,
      speech: speech ? { blob: speech.blob, mimeType: speech.mimeType, durationMs: speech.durationMs } : null,
      singing: singing ? { blob: singing.blob, mimeType: singing.mimeType, durationMs: singing.durationMs } : null,
    }).catch(() => setError('ذخیره دائمی ضبط‌ها ناموفق بود؛ فضای خالی گوشی را بررسی کن.'));
  }, [storageReady, text, consentAt, speech, singing]);

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
    streamRef.current?.getTracks().forEach(track => track.stop());
    urlsRef.current.forEach(url => URL.revokeObjectURL(url));
  }, []);

  const inspectAudio = async (take: SavedTake): Promise<InspectedTake> => {
    const context = new AudioContext();
    try {
      const decoded = await context.decodeAudioData(await take.blob.arrayBuffer());
      let peak = 0;
      let sumSquares = 0;
      let sampleCount = 0;
      let clippedSamples = 0;
      let silentSamples = 0;
      for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
        const samples = decoded.getChannelData(channel);
        sampleCount += samples.length;
        for (let index = 0; index < samples.length; index++) {
          const value = Math.abs(samples[index]);
          peak = Math.max(peak, value);
          sumSquares += value * value;
          if (value >= 0.999) clippedSamples++;
          if (value < 0.01) silentSamples++;
        }
      }
      const metrics: AudioQualityMetrics = {
        sampleRateHz: decoded.sampleRate,
        channels: decoded.numberOfChannels,
        durationMs: Math.round(decoded.duration * 1000),
        peak,
        rms: sampleCount ? Math.sqrt(sumSquares / sampleCount) : 0,
        clippedSampleRatio: sampleCount ? clippedSamples / sampleCount : 1,
        silenceRatio: sampleCount ? silentSamples / sampleCount : 1,
      };
      return { ...metrics, report: assessAudioQuality(metrics) };
    } finally {
      await context.close();
    }
  };

  const start = async (kind: TakeKind) => {
    setError('');
    if (!consent) return setError('برای ضبط و استفاده پژوهشی از صدای خودت، رضایت صریح را فعال کن.');
    if (normalizePersianText(text).length < 3) return setError('متن فارسی مشترک گفتار و آواز را وارد کن.');
    if (recording) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      return setError('ضبط امن مرورگر در این دستگاه یا مبدأ در دسترس نیست؛ سایت باید HTTPS باشد.');
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      });
      const mimeType = chooseMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType, audioBitsPerSecond: 128000 } : undefined);
      chunksRef.current = [];
      streamRef.current = stream;
      recorderRef.current = recorder;
      startedAtRef.current = Date.now();
      recorder.ondataavailable = event => { if (event.data.size) chunksRef.current.push(event.data); };
      recorder.onerror = () => setError('خطا در ضبط رخ داد؛ این برداشت را دوباره بگیر.');
      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const durationMs = Math.max(0, Date.now() - startedAtRef.current);
        if (!blob.size) setError('فایل ضبط‌شده خالی است؛ دوباره تلاش کن.');
        else {
          const url = URL.createObjectURL(blob);
          urlsRef.current.push(url);
          const saved = { blob, url, mimeType: blob.type, durationMs };
          setTrainingUploadConsent(false);
          setManifestBlob(null);
          if (kind === 'speech') {
            setSpeech(old => { if (old?.url) URL.revokeObjectURL(old.url); return saved; });
            setSpeechQuality(null);
          } else {
            setSinging(old => { if (old?.url) URL.revokeObjectURL(old.url); return saved; });
            setSingingQuality(null);
          }
          try {
            const quality = await inspectAudio(saved);
            if (kind === 'speech') setSpeechQuality(quality);
            else setSingingQuality(quality);
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'تحلیل کیفیت فایل صوتی انجام نشد.');
          }
        }
        stream.getTracks().forEach(track => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        setRecording(null);
        if (timerRef.current !== null) window.clearInterval(timerRef.current);
        timerRef.current = null;
      };
      recorder.start(500);
      setRecording(kind);
      setElapsed(0);
      timerRef.current = window.setInterval(() => {
        const seconds = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setElapsed(seconds);
        if (Date.now() - startedAtRef.current >= MAX_RECORDING_MS && recorder.state === 'recording') recorder.stop();
      }, 250);
    } catch (cause) {
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      setError(cause instanceof Error ? cause.message : 'دسترسی به میکروفون داده نشد.');
    }
  };

  const stop = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
  };

  const shareTake = async (take: SavedTake, kind: TakeKind) => {
    try {
      setError('');
      setNotice('');
      const result = await saveOrShareAudioFile(take.blob, 'rayan-fa-' + kind + '.wav', kind === 'speech' ? 'نمونه گفتار فارسی' : 'نمونه آواز فارسی');
      setNotice(result);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'ذخیره یا اشتراک‌گذاری فایل انجام نشد.'); }
  };

  const downloadManifest = async () => {
    if (!speech || !singing || !consentAt) return;
    try {
      setError('');
      setNotice('');
      const [speechInfo, singingInfo] = await Promise.all([
        speechQuality ? Promise.resolve(speechQuality) : inspectAudio(speech),
        singingQuality ? Promise.resolve(singingQuality) : inspectAudio(singing),
      ]);
      const manifest = {
        schema_version: '1.1.0',
        pair_id: crypto.randomUUID(),
        speaker_id: `local-${crypto.randomUUID()}`,
        language: 'fa-IR',
        text_original: text,
        text_normalized: normalizePersianText(text),
        recordings: {
          speech: {
            file: 'rayan-fa-speech.wav',
            mime_type: 'audio/wav',
            source_mime_type: speech.mimeType,
            sample_rate_hz: speechInfo.sampleRateHz,
            channels: speechInfo.channels,
            duration_ms: speechInfo.durationMs,
            peak: speechInfo.peak,
            rms: speechInfo.rms,
            clipped_sample_ratio: speechInfo.clippedSampleRatio,
            silence_ratio: speechInfo.silenceRatio,
            quality: speechInfo.report,
          },
          singing: {
            file: 'rayan-fa-singing.wav',
            mime_type: 'audio/wav',
            source_mime_type: singing.mimeType,
            sample_rate_hz: singingInfo.sampleRateHz,
            channels: singingInfo.channels,
            duration_ms: singingInfo.durationMs,
            peak: singingInfo.peak,
            rms: singingInfo.rms,
            clipped_sample_ratio: singingInfo.clippedSampleRatio,
            silence_ratio: singingInfo.silenceRatio,
            quality: singingInfo.report,
          },
        },
        pair_quality: {
          passed: speechInfo.report.passed && singingInfo.report.passed,
          prompt_text_same_for_both_takes: true,
          spoken_content_verified: false,
          status: speechInfo.report.passed && singingInfo.report.passed ? 'measurement_passed_pending_human_review' : 'rejected_measurement_checks',
        },
        consent: { confirmed: true, version: '1.0.0', purpose: 'personal-persian-speech-to-singing-research', confirmed_at: consentAt, rights_basis: 'self-recorded' },
        alignment: { status: 'pending', annotation_version: 'fa-phone-inventory-v1' },
        processing: { upload: 'not_performed', training: 'not_performed' },
      };
      const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
      setManifestBlob(blob);
      const url = URL.createObjectURL(blob);
      setManifestUrl(previous => {
        if (previous) URL.revokeObjectURL(previous);
        return url;
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'خواندن مشخصات صوتی انجام نشد.');
    }
  };

  const uploadTrainingPair = async () => {
    if (!speech || !singing || !manifestBlob || !trainingUploadConsent || !consentAt || !speechQuality?.report.passed || !singingQuality?.report.passed) {
      setError('ابتدا هر دو برداشت و فایل مشخصات را آماده کن و رضایت مستقل ارسال برای آموزش را فعال کن.');
      return;
    }
    if (currentPairUploadedId) {
      setNotice('این جفت صوتی قبلاً در مخزن خصوصی ثبت شده است.');
      return;
    }
    setUploadingPair(true);
    setError('');
    setNotice('');
    try {
      const [speechWav, singingWav] = await Promise.all([convertAudioToWav(speech.blob), convertAudioToWav(singing.blob)]);
      const originalManifest = JSON.parse(await manifestBlob.text()) as Record<string, unknown>;
      const uploadConsent = {
        confirmed: true,
        version: '1.0.0',
        purpose: 'private-rvc-model-training',
        confirmed_at: new Date().toISOString(),
        destination: 'Artistrayan/rayan-stereo-dataset',
        retention: 'private_dataset_active_revision; historical_revision_purge_not_guaranteed',
      };
      const sourceRecordings = originalManifest.recordings as Record<string, Record<string, unknown>>;
      const uploadRecordings = Object.fromEntries(['speech', 'singing'].map(kind => {
        const source = sourceRecordings[kind];
        return [kind, {
          ...source,
          source_sample_rate_hz: source.sample_rate_hz,
          source_channels: source.channels,
          sample_rate_hz: 24_000,
          channels: 1,
          encoding: 'pcm_s16le',
        }];
      }));
      const finalManifest = new Blob([JSON.stringify({
        ...originalManifest,
        recordings: uploadRecordings,
        upload_audio: {
          transformation: 'resampled_mono_pcm16',
          sample_rate_hz: 24_000,
          channels: 1,
          speech_bytes: speechWav.size,
          singing_bytes: singingWav.size,
        },
        upload_consent: uploadConsent,
      }, null, 2)], { type: 'application/json' });
      const transcriptText = String(originalManifest.text_original || "").trim();
      if (!transcriptText) throw new Error("متن اصلی برای ساخت فایل متنی خالی است.");
      const transcriptFile = new Blob([transcriptText + "\\n"], { type: "text/plain;charset=utf-8" });
      const result = await uploadRvcTrainingPair({ getPersonalToken: getAccessToken }, {
        speech: speechWav,
        singing: singingWav,
        transcript: transcriptFile,
        manifest: finalManifest,
      });
      setCurrentPairUploadedId(result.pairId);
      setUploadedPairs(previous => [...previous.filter(item => item.id !== result.pairId), { id: result.pairId, singingDurationMs: singing.durationMs, uploadedAt: new Date().toISOString() }]);
      setNotice('جفت صوتی در مخزن خصوصی ذخیره شد. آموزش هنوز اجرا نشده است.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'ارسال امن جفت صوتی ناموفق بود.');
    } finally {
      setUploadingPair(false);
    }
  };

  const deleteUploadedPair = async (pairId: string) => {
    if (!pairId) return;
    setUploadingPair(true);
    setError('');
    setNotice('');
    try {
      await deleteRvcTrainingPair({ getPersonalToken: getAccessToken }, pairId);
      setUploadedPairs(previous => previous.filter(item => item.id !== pairId));
      setCurrentPairUploadedId(current => current === pairId ? '' : current);
      setTrainingUploadConsent(false);
      setManifestBlob(null);
      setNotice('جفت صوتی از نسخه فعال مخزن خصوصی حذف شد؛ نسخه‌های تاریخی ممکن است باقی بمانند. نسخه محلی روی دستگاه باقی می‌ماند.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'حذف جفت صوتی از مخزن خصوصی ناموفق بود.');
    } finally {
      setUploadingPair(false);
    }
  };

  const renderQuality = (quality: InspectedTake | null) => {
    if (!quality) return <p className="text-[10px] text-[#A4AAB6]">در انتظار تحلیل کیفیت…</p>;
    return <div className="space-y-1">
      <p className={`text-[10px] font-semibold ${quality.report.passed ? 'text-[#34B87E]' : 'text-[#F4A6A6]'}`}>
        {quality.report.passed ? 'آزمون‌های عددی کیفیت: قبول' : 'نیازمند ضبط مجدد یا بررسی'}
      </p>
      {quality.report.issues.map(issue => <p key={issue} className="text-[10px] leading-4 text-[#F4A6A6]">{AUDIO_QUALITY_ISSUE_LABELS[issue] || issue}</p>)}
      <p className="text-[10px] text-[#A4AAB6]">نرخ {Math.round(quality.sampleRateHz / 1000)}kHz · {quality.channels} کانال · اوج {quality.peak.toFixed(3)} · سکوت {Math.round(quality.silenceRatio * 100)}٪</p>
    </div>;
  };

  const pairReady = !!speech && !!singing && !!speechQuality && !!singingQuality;
  return <section className={card} dir="rtl">
    <div className="flex items-center gap-2 text-[#E8A33D]"><Mic size={17}/><h3 className="text-sm font-semibold text-[#F2F3F5]">ضبط جفت گفتار و آواز فارسی</h3></div>
    <p className="text-xs leading-6 text-[#A4AAB6]">برای آموزش رفتار آواز فارسی، دو برداشت با دقیقاً یک متن لازم است: یک‌بار طبیعی صحبت کن و بار دوم همان متن را بخوان. ضبط‌ها فقط در همین مرورگر می‌مانند و هیچ فایلی آپلود نمی‌شود. هر برداشت حداکثر ۴ دقیقه است. هنگام ضبط، صفحه را باز نگه دار و از قفل‌شدن گوشی جلوگیری کن. فایل‌ها به‌صورت خودکار در حافظه محلی همین دستگاه ذخیره می‌شوند و با خروج از این بخش باقی می‌مانند.</p>
    <textarea disabled={!!recording} value={text} onChange={event => {
      const next = event.target.value;
      if (normalizePersianText(next) !== normalizePersianText(text)) {
        if (speech?.url) URL.revokeObjectURL(speech.url);
        if (singing?.url) URL.revokeObjectURL(singing.url);
        setSpeech(null); setSinging(null); setSpeechQuality(null); setSingingQuality(null); setManifestBlob(null); setTrainingUploadConsent(false); setCurrentPairUploadedId(''); setManifestUrl(previous => { if (previous) URL.revokeObjectURL(previous); return ''; });
        void clearPersistedPairCapture().catch(() => setError('پاک‌سازی برداشت‌های قبلی از حافظه محلی ناموفق بود.'));
      }
      setText(next);
    }} rows={3} maxLength={1200} className="w-full rounded-lg border border-white/10 bg-[#15171C] p-3 text-sm text-[#F2F3F5]" placeholder="متن کوتاه فارسی را وارد کن؛ همین متن را ابتدا بگو و سپس آواز بخوان…"/>
    <label className="flex items-start gap-2 text-xs leading-6 text-[#D8DCE4]"><input type="checkbox" disabled={!!recording} checked={consent} onChange={event => { const checked = event.target.checked; setConsent(checked); setConsentAt(checked ? new Date().toISOString() : null); if (!checked) { setTrainingUploadConsent(false); setManifestBlob(null); } }} className="mt-1 accent-[#E8A33D]"/><span className="flex gap-1"><ShieldCheck size={15} className="mt-0.5 shrink-0 text-[#34B87E]"/>تأیید می‌کنم صدا متعلق به خودم است و برای پژوهش شخصی تبدیل گفتار به آواز از آن استفاده می‌کنم.</span></label>
    <div className="grid grid-cols-2 gap-2">
      {(['speech', 'singing'] as const).map(kind => {
        const take = kind === 'speech' ? speech : singing;
        const quality = kind === 'speech' ? speechQuality : singingQuality;
        const label = kind === 'speech' ? 'گفتار طبیعی' : 'آواز همان متن';
        return <div key={kind} className="space-y-2 rounded-lg border border-white/10 bg-[#15171C] p-2">
          <p className="text-xs font-semibold">{label}</p>
          {recording === kind
            ? <button onClick={stop} className={`${button} flex w-full items-center justify-center gap-1 bg-[#E05252] text-white`}><Square size={13}/>توقف · {elapsed} ثانیه</button>
            : <button onClick={() => void start(kind)} disabled={!!recording || !consent || normalizePersianText(text).length < 3} className={`${button} flex w-full items-center justify-center gap-1 bg-[#E8A33D] text-[#0E0F12]`}><Mic size={13}/>شروع ضبط</button>}
          {take && <><audio controls src={take.url} className="w-full"/><p className="text-[10px] text-[#A4AAB6]">{Math.round(take.durationMs / 1000)} ثانیه · {take.mimeType}</p><button type="button" onClick={() => void shareTake(take, kind)} className="flex w-full items-center justify-center gap-1 rounded-lg border border-white/10 py-2 text-[11px]"><Download size={13}/>ذخیره فایل در گوشی</button>{renderQuality(quality)}</>}
        </div>;
      })}
    </div>
    {pairReady && <p className={`text-xs font-semibold ${speechQuality!.report.passed && singingQuality!.report.passed ? 'text-[#34B87E]' : 'text-[#E8A33D]'}`}>
      {speechQuality!.report.passed && singingQuality!.report.passed ? 'هر دو فایل از آزمون‌های عددی اولیه عبور کرده‌اند؛ بازبینی شنیداری هنوز لازم است.' : 'حداقل یکی از فایل‌ها از آزمون کیفیت عبور نکرده است؛ نتیجه در JSON ثبت می‌شود.'}
    </p>}
    <button onClick={() => void downloadManifest()} disabled={!speech || !singing || !!recording || !consentAt} className="w-full rounded-lg border border-[#34B87E]/40 px-3 py-2.5 text-xs font-semibold text-[#34B87E] disabled:opacity-40">آماده‌سازی فایل مشخصات جفت صوتی (JSON)</button>
    <label className="flex items-start gap-2 text-xs leading-6 text-[#D8DCE4]"><input type="checkbox" checked={trainingUploadConsent} disabled={uploadingPair || !!currentPairUploadedId} onChange={event => setTrainingUploadConsent(event.target.checked)} className="mt-1 accent-[#E8A33D]"/><span>اجازه می‌دهم این دو فایل برای آموزش مدل صدای شخصی به مخزن خصوصی رایان ارسال شوند. حذف، فایل را از نسخه فعال مخزن برمی‌دارد؛ پاک‌شدن فوری نسخه‌های تاریخی تضمین نمی‌شود. این اجازه جدا از رضایت ضبط است.</span></label>
    <p className="text-[10px] leading-5 text-[#A4AAB6]">ضبط و ساخت مشخصات روی دستگاه بدون ورود انجام می‌شود؛ برای ارسال یا حذف از مخزن خصوصی، ورود با حساب گوگل مجاز لازم است.</p>
    <button type="button" onClick={() => void uploadTrainingPair()} disabled={!canManagePrivateDataset || !speech || !singing || !speechQuality?.report.passed || !singingQuality?.report.passed || !manifestBlob || !trainingUploadConsent || uploadingPair || !!currentPairUploadedId || !!recording} className="w-full rounded-lg bg-[#E8A33D] px-3 py-3 text-xs font-semibold text-[#0E0F12] disabled:opacity-40">{uploadingPair ? 'در حال تبدیل و ارسال امن…' : currentPairUploadedId ? 'این جفت صوتی ارسال شده' : 'ارسال به مخزن خصوصی برای آموزش'}</button>
    {uploadedPairs.length > 0 && <div className="space-y-2 rounded-lg border border-white/10 bg-[#15171C] p-3"><p className="text-xs font-semibold text-[#D8DCE4]">نمونه‌های خصوصی · {uploadedPairs.length} جفت · {(uploadedPairs.reduce((sum, item) => sum + item.singingDurationMs, 0) / 60000).toFixed(1)} دقیقه آواز</p>{uploadedPairs.map(item => <div key={item.id} className="flex items-center justify-between gap-2 text-[11px] text-[#A4AAB6]"><span>{(item.singingDurationMs / 60000).toFixed(1)} دقیقه آواز · {item.id.slice(0, 8)}</span><button type="button" onClick={() => void deleteUploadedPair(item.id)} disabled={uploadingPair || !canManagePrivateDataset} className="rounded border border-[#E05252]/40 px-2 py-1 text-[#F4A6A6] disabled:opacity-40">حذف از نسخه فعال</button></div>)}</div>}
    {manifestUrl && <><button type="button" onClick={() => { if (!manifestBlob) return; setError(''); setNotice(''); void saveOrShareAudioFile(manifestBlob, 'rayan-persian-pair-manifest.json', 'مشخصات جفت صوتی رایان').then(setNotice).catch(cause => setError(cause instanceof Error ? cause.message : 'ذخیره فایل JSON انجام نشد.')); }} className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#34B87E]/10 px-3 py-3 text-xs font-semibold text-[#34B87E]"><Download size={15}/>ذخیره فایل JSON در گوشی</button><a href={manifestUrl} download="rayan-persian-pair-manifest.json" className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#34B87E]/30 px-3 py-2 text-xs font-semibold text-[#34B87E]">دریافت مستقیم JSON (مرورگر)</a></>}
    <p className="text-[10px] leading-5 text-[#A4AAB6]">آزمون‌ها شامل مدت، نرخ نمونه‌برداری، تک‌کاناله‌بودن، شدت سیگنال، کلیپ‌شدن و نسبت سکوت‌اند. عبور از آزمون عددی به‌تنهایی به معنی تأیید کیفیت شنیداری یا آماده‌بودن برای آموزش نیست.</p>
    {notice && <p role="status" className="text-xs leading-5 text-[#34B87E]">{notice}</p>}
    {error && <p role="alert" className="text-xs leading-5 text-[#F4A6A6]">{error}</p>}
  </section>;
}
