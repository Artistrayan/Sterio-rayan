import { useEffect, useRef } from 'react';
import type { MusicalKey, PitchReading, ScaleType, VocalSettings } from '../types/studio';
import { keyToSemitone, midiToNoteInfo, SCALE_DEFINITIONS } from '../audio/musicTheory';

interface LivePitchGuideProps {
  reading: PitchReading | null;
  history: { midi: number; inTune: boolean }[];
  musicalKey: MusicalKey;
  scale: ScaleType;
  isActive: boolean;
}

/**
 * Horizontal real-time pitch correction guide showing in-scale lanes
 * and the singer's live pitch trail so they can stay locked in tune while recording.
 */
export function LivePitchGuide({
  reading,
  history,
  musicalKey,
  scale,
  isActive,
}: LivePitchGuideProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background
    ctx.fillStyle = '#0E0F12';
    ctx.fillRect(0, 0, w, h);

    const minMidi = 45; // A2
    const maxMidi = 76; // E5
    const midiToY = (m: number) => {
      const clamped = Math.max(minMidi, Math.min(maxMidi, m));
      return h - 18 - ((clamped - minMidi) / (maxMidi - minMidi)) * (h - 36);
    };

    const rootSemi = keyToSemitone(musicalKey);
    const intervals = SCALE_DEFINITIONS[scale].intervals;

    // Draw scale lines
    for (let m = minMidi; m <= maxMidi; m++) {
      const pc = ((m - rootSemi) % 12 + 12) % 12;
      const inScale = intervals.includes(pc);
      const isRoot = pc === 0;
      const y = midiToY(m);
      if (isRoot) {
        ctx.strokeStyle = 'rgba(232, 163, 61, 0.38)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(42, y);
        ctx.lineTo(w - 8, y);
        ctx.stroke();

        const info = midiToNoteInfo(m);
        ctx.fillStyle = '#E8A33D';
        ctx.font = '500 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(info.noteName, 8, y + 3);
      } else if (inScale) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(42, y);
        ctx.lineTo(w - 8, y);
        ctx.stroke();
      }
    }

    // Draw pitch history trail
    if (history.length > 1) {
      const startX = 48;
      const span = w - 64;
      const stepX = span / Math.max(1, 59);
      const offset = Math.max(0, 60 - history.length);

      for (let i = 1; i < history.length; i++) {
        const prev = history[i - 1];
        const curr = history[i];
        if (Math.abs(curr.midi - prev.midi) > 6) continue;
        const x1 = startX + (offset + i - 1) * stepX;
        const y1 = midiToY(prev.midi);
        const x2 = startX + (offset + i) * stepX;
        const y2 = midiToY(curr.midi);
        ctx.strokeStyle = curr.inTune ? '#34B87E' : '#E8A33D';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    }

    // Active dot + target lock line
    if (reading) {
      const yCurr = midiToY(reading.midi);
      const yTarget = midiToY(reading.targetMidi);
      const dotX = w - 18;

      ctx.strokeStyle = 'rgba(52, 184, 126, 0.5)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(42, yTarget);
      ctx.lineTo(dotX, yTarget);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = reading.inTune ? '#34B87E' : '#E8A33D';
      ctx.beginPath();
      ctx.arc(dotX, yCurr, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0E0F12';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (!isActive) {
      ctx.fillStyle = '#6F7685';
      ctx.font = '400 12px "Vazirmatn", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('با شروع ضبط یا تست میکروفون، نمودار زنده کوک اینجا نمایش داده می‌شود', w / 2, h / 2 + 4);
    }
  }, [reading, history, musicalKey, scale, isActive]);

  return (
    <canvas
      ref={canvasRef}
      className="h-36 w-full rounded-lg border border-white/[0.08] bg-[#0E0F12]"
    />
  );
}

interface WaveformViewProps {
  buffer: AudioBuffer | null;
  progress: number; // 0..1
  color?: string;
  heightClass?: string;
  emptyLabel?: string;
  onSeek?: (ratio: number) => void;
}

export function WaveformView({
  buffer,
  progress,
  color = '#E8A33D',
  heightClass = 'h-24',
  emptyLabel = 'هنوز فایلی ضبط یا بارگذاری نشده است',
  onSeek,
}: WaveformViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#0E0F12';
    ctx.fillRect(0, 0, w, h);

    // Center line
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    if (!buffer) {
      ctx.fillStyle = '#6F7685';
      ctx.font = '400 12px "Vazirmatn", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(emptyLabel, w / 2, h / 2 + 4);
      return;
    }

    const data = buffer.getChannelData(0);
    const barWidth = 3;
    const gap = 1;
    const bars = Math.max(10, Math.floor(w / (barWidth + gap)));
    const blockSize = Math.floor(data.length / bars);
    const playheadX = Math.max(0, Math.min(w, progress * w));

    for (let i = 0; i < bars; i++) {
      let peak = 0;
      const start = i * blockSize;
      const end = Math.min(data.length, start + blockSize);
      const step = Math.max(1, Math.floor((end - start) / 64));
      for (let j = start; j < end; j += step) {
        const a = Math.abs(data[j]);
        if (a > peak) peak = a;
      }
      const x = i * (barWidth + gap);
      const barH = Math.max(2, peak * (h - 14));
      ctx.fillStyle = x <= playheadX ? color : 'rgba(242, 243, 245, 0.24)';
      ctx.fillRect(x, (h - barH) / 2, barWidth, barH);
    }

    if (progress > 0 && progress <= 1) {
      ctx.fillStyle = '#F2F3F5';
      ctx.fillRect(playheadX - 1, 0, 2, h);
    }
  }, [buffer, progress, color, emptyLabel]);

  return (
    <canvas
      ref={canvasRef}
      onClick={(e) => {
        if (!buffer || !onSeek) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        onSeek(ratio);
      }}
      className={`${heightClass} w-full rounded-lg border border-white/[0.08] bg-[#0E0F12] ${
        buffer && onSeek ? 'cursor-pointer' : ''
      }`}
    />
  );
}

interface EqCurveCanvasProps {
  settings: VocalSettings;
}

/**
 * Renders an approximate smooth 5-band vocal EQ curve (80Hz - 16kHz).
 */
export function EqCurveCanvas({ settings }: EqCurveCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#0E0F12';
    ctx.fillRect(0, 0, w, h);

    // Grid lines
    const freqs = [60, 120, 250, 500, 1000, 2000, 4000, 8000, 16000];
    const logMin = Math.log10(35);
    const logMax = Math.log10(20000);
    const freqToX = (f: number) => ((Math.log10(f) - logMin) / (logMax - logMin)) * w;
    const dbToY = (db: number) => h / 2 - (db / 11) * (h / 2 - 14);

    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    freqs.forEach((f) => {
      const x = freqToX(f);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h - 18);
      ctx.stroke();

      ctx.fillStyle = '#6F7685';
      ctx.font = '400 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(f >= 1000 ? `${f / 1000}k` : `${f}`, x, h - 5);
    });

    // 0dB line
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.moveTo(0, dbToY(0));
    ctx.lineTo(w, dbToY(0));
    ctx.stroke();

    const bandResponse = (f: number) => {
      const logF = Math.log10(f);
      let db = 0;
      // HPF roll-off
      if (f < settings.highPassHz * 1.4) {
        const r = Math.max(0.05, f / settings.highPassHz);
        db += Math.max(-11, Math.log10(r) * 14);
      }
      // Low shelf (110Hz)
      db += settings.eqLow * (1 / (1 + Math.exp((logF - Math.log10(150)) * 5)));
      // Mud bell (280Hz)
      db += settings.eqMud * Math.exp(-Math.pow((logF - Math.log10(280)) / 0.22, 2));
      // Mid bell (1050Hz)
      db += settings.eqMid * Math.exp(-Math.pow((logF - Math.log10(1050)) / 0.26, 2));
      // Presence bell (3500Hz)
      db += settings.eqPresence * Math.exp(-Math.pow((logF - Math.log10(3500)) / 0.25, 2));
      // Air shelf (9500Hz)
      db += settings.eqAir * (1 / (1 + Math.exp((Math.log10(7500) - logF) * 5)));
      // De-Esser notch (6600Hz)
      db += -(settings.deEsser / 100) * 5.2 * Math.exp(-Math.pow((logF - Math.log10(6600)) / 0.08, 2));
      return Math.max(-11, Math.min(10, db));
    };

    // Filled curve
    ctx.beginPath();
    ctx.moveTo(0, dbToY(0));
    for (let x = 0; x <= w; x += 2) {
      const f = Math.pow(10, logMin + (x / w) * (logMax - logMin));
      ctx.lineTo(x, dbToY(bandResponse(f)));
    }
    ctx.lineTo(w, dbToY(0));
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(232, 163, 61, 0.30)');
    grad.addColorStop(1, 'rgba(232, 163, 61, 0.02)');
    ctx.fillStyle = grad;
    ctx.fill();

    // Stroke curve
    ctx.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const f = Math.pow(10, logMin + (x / w) * (logMax - logMin));
      const y = dbToY(bandResponse(f));
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#E8A33D';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Key points
    const pts = [
      { f: 110, g: settings.eqLow },
      { f: 280, g: settings.eqMud },
      { f: 1050, g: settings.eqMid },
      { f: 3500, g: settings.eqPresence },
      { f: 9500, g: settings.eqAir },
    ];
    pts.forEach((p) => {
      const x = freqToX(p.f);
      const y = dbToY(bandResponse(p.f));
      ctx.fillStyle = '#E8A33D';
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0E0F12';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });
  }, [settings]);

  return (
    <canvas
      ref={canvasRef}
      className="h-44 w-full rounded-lg border border-white/[0.08] bg-[#0E0F12]"
    />
  );
}

interface SpectrumAnalyzerProps {
  analyser: AnalyserNode | null;
  isActive: boolean;
}

export function SpectrumAnalyzer({ analyser, isActive }: SpectrumAnalyzerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const data = analyser ? new Uint8Array(analyser.frequencyBinCount) : new Uint8Array(64);

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      ctx.fillStyle = '#0E0F12';
      ctx.fillRect(0, 0, w, h);

      if (analyser && isActive) {
        analyser.getByteFrequencyData(data);
      }

      const barCount = 48;
      const gap = 3;
      const bw = Math.max(2, (w - gap * (barCount - 1)) / barCount);

      for (let i = 0; i < barCount; i++) {
        // Log-ish bin mapping for musical spectrum
        const bin = Math.min(
          data.length - 1,
          Math.floor(Math.pow(i / barCount, 1.65) * (data.length * 0.65))
        );
        const val = isActive && analyser ? data[bin] / 255 : 0.04;
        const barH = Math.max(3, val * (h - 14));
        const x = i * (bw + gap);
        ctx.fillStyle = val > 0.78 ? '#E05252' : val > 0.52 ? '#E8A33D' : 'rgba(232,163,61,0.55)';
        ctx.fillRect(x, h - barH - 4, bw, barH);
      }

      if (isActive) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => cancelAnimationFrame(rafId);
  }, [analyser, isActive]);

  return (
    <canvas
      ref={canvasRef}
      className="h-32 w-full rounded-lg border border-white/[0.08] bg-[#0E0F12]"
    />
  );
}
