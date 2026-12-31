import { useEffect, useMemo, useState } from "react";
import { AudioLines, Download, Loader2, RefreshCw, ShieldCheck, Wand2 } from "lucide-react";
import { convertRvcVoice, getRvcCapabilities, getRvcGpuCheck, getRvcModels, type RvcCapabilities, type RvcGpuCheck, type RvcModel } from "../lib/rvcClient";
import { normalizeAudioUpload } from "../lib/audioFormats";

interface Props {
  getAccessToken: () => Promise<string>;
}
const panel = "rounded-xl border border-white/[0.08] bg-[#15171C] p-5 space-y-4";
const field = "w-full rounded-lg border border-white/[0.1] bg-[#0E0F12] px-3 py-2.5 text-sm text-[#F2F3F5] focus:border-[#E8A33D] focus:outline-none";

export function RvcVoiceConverter({ getAccessToken }: Props) {
  const [capabilities, setCapabilities] = useState<RvcCapabilities | null>(null);
  const [models, setModels] = useState<RvcModel[]>([]);
  const [gpu, setGpu] = useState<RvcGpuCheck | null>(null);
  const [gpuBusy, setGpuBusy] = useState(false);
  const [modelId, setModelId] = useState("");
  const [source, setSource] = useState<File | null>(null);
  const [pitch, setPitch] = useState(0);
  const [indexRate, setIndexRate] = useState(0.75);
  const [f0Method, setF0Method] = useState<"rmvpe" | "harvest" | "crepe">("rmvpe");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [audioUrl, setAudioUrl] = useState("");
  const auth = useMemo(() => ({ getPersonalToken: getAccessToken }), [getAccessToken]);

  const refresh = async () => {
    setLoading(true);
    setError("");
    try {
      const status = await getRvcCapabilities(auth);
      setCapabilities(status);
      if (status.providerConfigured) {
        const available = await getRvcModels(auth);
        setModels(available);
        setModelId(current => available.some(model => model.id === current) ? current : available.find(model => model.id === "RayanPersianSinging")?.id || available[0]?.id || "");
      } else {
        setModels([]);
        setModelId("");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "بررسی موتور RVC ناموفق بود.");
    } finally {
      setLoading(false);
    }
  };

  const handleGpuCheck = async () => {
    if (!capabilities?.providerConfigured) return;
    setGpuBusy(true);
    setError("");
    try {
      setGpu(await getRvcGpuCheck(auth));
    } catch (e) {
      setGpu(null);
      setError(e instanceof Error ? e.message : "آزمون GPU ناموفق بود.");
    } finally {
      setGpuBusy(false);
    }
  };

  useEffect(() => { void refresh(); }, [auth]);
  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl); }, [audioUrl]);

  const handleConvert = async () => {
    if (!source) return setError("ابتدا فایل آواز راهنما را انتخاب کن.");
    if (!modelId) return setError("یک مدل آماده RVC انتخاب کن.");
    if (!consent) return setError("تأیید مجوز استفاده از هر دو صدای مبدأ و مقصد الزامی است.");
    setBusy(true);
    setError("");
    try {
      const wav = await convertRvcVoice(auth, { audio: source, modelId, pitch, indexRate, f0Method });
      const nextUrl = URL.createObjectURL(wav);
      setAudioUrl(old => { if (old) URL.revokeObjectURL(old); return nextUrl; });
    } catch (e) {
      setError(e instanceof Error ? e.message : "تبدیل صدای آواز ناموفق بود.");
    } finally {
      setBusy(false);
    }
  };

  return <section className={panel} dir="rtl">
    <div className="flex items-center gap-2 text-[#E8A33D]">
      <AudioLines size={20}/>
      <h2 className="font-semibold text-[#F2F3F5]">تبدیل صدای آواز با RVC</h2>
    </div>
    <div className="rounded-lg border border-white/10 bg-[#0E0F12] p-3 text-xs leading-6">
      <div className="flex items-center justify-between gap-2">
        <strong className="text-[#D8DCE4]">وضعیت موتور RVC</strong>
        <span className={capabilities?.providerConfigured ? "text-[#34B87E]" : "text-[#E8A33D]"}>
          {loading ? "در حال بررسی" : capabilities?.providerConfigured ? (models.length ? "مدل در دسترس" : "مدل آماده موجود نیست") : "متصل نیست"}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => void refresh()} disabled={loading} className="inline-flex items-center gap-1 text-[#E8A33D] disabled:opacity-40">
          <RefreshCw size={13}/> بررسی دوباره
        </button>
        <button type="button" onClick={() => void handleGpuCheck()} disabled={gpuBusy || loading || !capabilities?.providerConfigured} className="inline-flex items-center gap-1 text-[#E8A33D] disabled:opacity-40">
          {gpuBusy ? <Loader2 size={13} className="animate-spin"/> : <ShieldCheck size={13}/>} آزمون GPU
        </button>
      </div>
      {capabilities?.providerConfigured && models.length === 0 && <p className="mt-2 text-[11px] leading-5 text-[#E8A33D]">تنظیمات اتصال سرویس GPU ثبت شده است، اما مدل استنتاج آماده در فهرست خصوصی وجود ندارد. تا انتشار وزن نهایی RVC با فایل .pth و شاخص سازگار .index، تبدیل صدا قابل اجرا نیست.</p>}
      {gpu && <div role="status" className="rounded-md border border-white/10 bg-[#15171C] p-2 text-[11px] text-[#A4AAB6]">
        <span className={gpu.available && gpu.cuda ? "text-[#34B87E]" : "text-[#E8A33D]"}>{gpu.available && gpu.cuda ? "GPU آماده است" : "GPU در دسترس نیست"}</span>
        {gpu.deviceName && <span> · {gpu.deviceName}</span>}
        {gpu.memoryBytes !== null && <span> · {(gpu.memoryBytes / 1024 ** 3).toFixed(1)} GB VRAM</span>}
      </div>}
    </div>
    <label className="block space-y-1.5">
      <span className="text-xs text-[#A4AAB6]">فایل آواز مبدأ (حداکثر ۳۰ مگابایت)</span>
      <input type="file" accept="audio/wav,audio/x-wav,audio/mpeg,audio/mp4,audio/ogg,audio/flac,.wav,.mp3,.m4a,.ogg,.flac" onChange={event => { const file=event.target.files?.[0]; if(!file){setSource(null);return;} try { if(file.size > 30 * 1024 * 1024) throw new Error("حجم فایل آواز نباید بیشتر از ۳۰ مگابایت باشد."); setSource(normalizeAudioUpload(file,["audio/wav","audio/mpeg","audio/mp4","audio/ogg","audio/flac"])); setError(""); setAudioUrl(old => { if (old) URL.revokeObjectURL(old); return ""; }); } catch(error) { setSource(null);setError(error instanceof Error ? error.message : "قالب فایل صوتی پشتیبانی نمی‌شود.");event.currentTarget.value=""; } }} className="block w-full text-xs text-[#A4AAB6] file:ml-3 file:rounded-lg file:border-0 file:bg-[#292D36] file:px-3 file:py-2 file:text-[#F2F3F5]"/>
      {source && <span className="text-[11px] text-[#D8DCE4]">{source.name} · {(source.size / 1024 / 1024).toFixed(2)} MB</span>}
    </label>
    <label className="block space-y-1.5">
      <span className="text-xs text-[#A4AAB6]">مدل صدای مقصد</span>
      <select value={modelId} onChange={event => setModelId(event.target.value)} disabled={!models.length} className={field}>
        <option value="">{models.length ? "انتخاب مدل" : "مدل آماده‌ای از سرویس دریافت نشد"}</option>
        {models.map(model => <option key={model.id} value={model.id}>{model.name} · {model.language}</option>)}
      </select>
    </label>
    <div className="grid grid-cols-2 gap-3">
      <label className="space-y-1.5 text-xs text-[#A4AAB6]">تغییر گام (نیم‌پرده)
        <input type="number" min={-12} max={12} step={1} value={pitch} onChange={event => setPitch(Math.max(-12, Math.min(12, Number(event.target.value) || 0)))} className={field}/>
      </label>
      <label className="space-y-1.5 text-xs text-[#A4AAB6]">روش تشخیص زیر و بمی
        <select value={f0Method} onChange={event => setF0Method(event.target.value as typeof f0Method)} className={field}>
          <option value="rmvpe">RMVPE (پیشنهادی)</option><option value="harvest">Harvest</option><option value="crepe">CREPE</option>
        </select>
      </label>
    </div>
    <label className="block space-y-1.5 text-xs text-[#A4AAB6]">شدت استفاده از شاخص مدل: {indexRate.toFixed(2)}
      <input type="range" min="0" max="1" step="0.05" value={indexRate} onChange={event => setIndexRate(Number(event.target.value))} className="w-full accent-[#E8A33D]"/>
    </label>
    <label className="flex items-start gap-2 text-xs leading-6 text-[#D8DCE4]">
      <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} className="mt-1 accent-[#E8A33D]"/>
      <span>تأیید می‌کنم اجازه استفاده از فایل صدای مبدأ و مدل صدای مقصد را دارم و استفاده از آن‌ها ناقض رضایت یا حقوق صاحب صدا نیست.</span>
    </label>
    <button type="button" onClick={handleConvert} disabled={busy || loading || !capabilities?.providerConfigured || !source || !modelId || !consent} className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#E8A33D] px-4 py-3 text-sm font-semibold text-[#0E0F12] disabled:opacity-40">
      {busy ? <Loader2 className="animate-spin" size={17}/> : <Wand2 size={17}/>} تبدیل صدای آواز
    </button>
    {audioUrl && <div className="space-y-3 rounded-lg border border-[#34B87E]/30 bg-[#0E0F12] p-3">
      <audio controls src={audioUrl} className="w-full"/>
      <a href={audioUrl} download="rayan-rvc-vocal.wav" className="flex items-center justify-center gap-2 rounded-lg border border-[#34B87E]/40 px-4 py-3 text-sm text-[#34B87E]"><Download size={16}/> دریافت وکال تبدیل‌شده WAV</a>
    </div>}
    {error && <div role="alert" className="rounded-lg border border-[#E05252]/40 bg-[#E05252]/10 p-3 text-xs leading-6 text-[#F4A6A6]">{error}</div>}
  </section>;
}
