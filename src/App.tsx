import { useCallback, useEffect, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { TransportBar } from './components/TransportBar';
import { OfflineBanner } from './components/OfflineBanner';
import { StudioRecordView } from './components/StudioRecordView';
import { LyricsView } from './components/LyricsView';
import { MusicView } from './components/MusicView';
import { VocalMixView } from './components/VocalMixView';
import { MasterExportView } from './components/MasterExportView';
import { SingingLabView } from './components/SingingLabView';
import { RvcVoiceConverter } from './components/RvcVoiceConverter';
import { getFirebaseIdToken, observeFirebaseUser, signInWithGoogle, signOutFirebase } from './lib/firebaseAuth';
import type { User } from 'firebase/auth';
import type {
  AcousticStats,
  AiSongDraft,
  MasteringSettings,
  MixerSettings,
  MusicalKey,
  MusicArrangement,
  PitchReading,
  ScaleType,
  StudioTab,
  VocalSettings,
  VocalTakeMeta,
  VoiceProfileId,
} from './types/studio';
import {
  DEFAULT_MASTERING_SETTINGS,
  DEFAULT_MIXER_SETTINGS,
  DEFAULT_VOCAL_SETTINGS,
  LYRIC_PRESETS,
  MUSIC_PRESETS,
  VOICE_PROFILE_PRESETS,
} from './data/presets';
import {
  analyzeVocalBuffer,
  createLimiterCurve,
  createVocalChain,
  dbToGain,
  renderMasterWav,
  renderVocalPitchAndHarmony,
  type LiveVocalChainNodes,
} from './audio/dspEngine';
import {
  playMetronomeClick,
} from './audio/backingSynth';
import {
  createLiveMonitorEngine,
  type LiveMonitorEngine,
} from './audio/liveMonitor';
import { buildPitchReading } from './audio/pitchDetector';
import {
  deleteTakeBlob,
  loadBackingFile,
  loadJson,
  loadTakeBlob,
  listTakeBlobs,
  loadTakesMeta,
  saveBackingFile,
  saveJson,
  saveTakeBlob,
} from './audio/storage';

function getAudioContext(): AudioContext {
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  return new Ctx();
}

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>(() => {
    try {
      const t = new URLSearchParams(window.location.search).get('tab');
      if (t === 'record' || t === 'lyrics' || t === 'music' || t === 'vocal' || t === 'singing' || t === 'master' || t === 'rvc') {
        return t;
      }
    } catch {
      // ignore
    }
    return 'record';
  });
  const [songTitle, setSongTitle] = useState<string>(() => {
    try {
      return localStorage.getItem('avazsaz_title_v1') || LYRIC_PRESETS[0].title;
    } catch {
      return LYRIC_PRESETS[0].title;
    }
  });
  const [lyrics, setLyrics] = useState<string>(() => {
    try {
      return localStorage.getItem('avazsaz_lyrics_v1') || LYRIC_PRESETS[0].lyrics;
    } catch {
      return LYRIC_PRESETS[0].lyrics;
    }
  });
  const [arrangement, setArrangement] = useState<MusicArrangement>(() =>
    loadJson('music', MUSIC_PRESETS[0])
  );
  const [vocalSettings, setVocalSettings] = useState<VocalSettings>(() => {
    const loaded = loadJson('vocal', DEFAULT_VOCAL_SETTINGS);
    return {
      ...DEFAULT_VOCAL_SETTINGS,
      ...loaded,
      harmonyVoices: {
        ...DEFAULT_VOCAL_SETTINGS.harmonyVoices,
        ...(loaded.harmonyVoices || {}),
      },
    };
  });
  const [mixer, setMixer] = useState<MixerSettings>(() =>
    loadJson('mixer', DEFAULT_MIXER_SETTINGS)
  );
  const [mastering, setMastering] = useState<MasteringSettings>(() =>
    loadJson('mastering', DEFAULT_MASTERING_SETTINGS)
  );

  // Takes & Buffers
  const [takes, setTakes] = useState<VocalTakeMeta[]>(() => loadTakesMeta());
  const [activeTakeId, setActiveTakeId] = useState<string | null>(() => {
    const initial = loadTakesMeta();
    return initial[0]?.id ?? null;
  });
  const [activeTakeBuffer, setActiveTakeBuffer] = useState<AudioBuffer | null>(null);
  const [backingBuffer, setBackingBuffer] = useState<AudioBuffer | null>(null);
  const [acousticStats, setAcousticStats] = useState<AcousticStats | null>(null);

  // Transport & Live Audio States
  const [isRecording, setIsRecording] = useState(false);
  const [isTestingMic, setIsTestingMic] = useState(false);
  const [isCountingIn, setIsCountingIn] = useState(false);
  const [countInValue, setCountInValue] = useState(3);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [countInEnabled, setCountInEnabled] = useState(true);
  const [rawBypass, setRawBypass] = useState(false);
  const [liveMonitorEnabled, setLiveMonitorEnabled] = useState(false);
  const [liveMonitorVolume, setLiveMonitorVolume] = useState(0.82);

  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(16);
  const [currentStep, setCurrentStep] = useState(-1);
  const [meterLevel, setMeterLevel] = useState(0);
  const [pitchReading, setPitchReading] = useState<PitchReading | null>(null);
  const [pitchHistory, setPitchHistory] = useState<{ midi: number; inTune: boolean }[]>([]);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);

  useEffect(() => observeFirebaseUser(setFirebaseUser, (error) => setStatusError(error.message)), []);

  const getRvcAccessToken = useCallback(() => getFirebaseIdToken(), []);

  const handleGoogleSignIn = useCallback(async () => {
    try {
      await signInWithGoogle();
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : 'ورود با گوگل انجام نشد.');
    }
  }, []);

  const handleGoogleSignOut = useCallback(async () => {
    try {
      await signOutFirebase();
      setFirebaseUser(null);
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : 'خروج از حساب انجام نشد.');
    }
  }, []);

  // Refs for real-time audio graph
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const vocalChainRef = useRef<LiveVocalChainNodes | null>(null);
  const liveMonitorRef = useRef<LiveMonitorEngine | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const micSourceForPitchRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const pitchRafRef = useRef<number>(0);
  const meterRafRef = useRef<number>(0);
  const playNodesRef = useRef<{
    leadSrc?: AudioBufferSourceNode;
    harmonySrc?: AudioBufferSourceNode;
    backingSrc?: AudioBufferSourceNode;
    vocalGain?: GainNode;
    vocalPan?: StereoPannerNode;
    harmonyGain?: GainNode;
    harmonyPan?: StereoPannerNode;
    musicGain?: GainNode;
    musicPan?: StereoPannerNode;
    pocketFilter?: BiquadFilterNode;
    masterGain?: GainNode;
    tiltLow?: BiquadFilterNode;
    tiltHigh?: BiquadFilterNode;
    limiter?: DynamicsCompressorNode;
    softClip?: WaveShaperNode;
  }>({});
  const seqTimerRef = useRef<number>(0);
  const playStartCtxTimeRef = useRef<number>(0);
  const playOffsetRef = useRef<number>(0);
  const playEndTimerRef = useRef<number>(0);
  const countInTimersRef = useRef<number[]>([]);

  // Cached processed pitch-corrected lead & harmony buffers for fast playback
  const processedCacheRef = useRef<{
    key: string;
    leadBuffer: AudioBuffer;
    harmonyBuffer: AudioBuffer | null;
  } | null>(null);

  const ensureCtx = useCallback(async (): Promise<AudioContext> => {
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = getAudioContext();
    }
    if (audioCtxRef.current.state === 'suspended') {
      await audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, []);

  // Persist workspace settings cleanly
  useEffect(() => {
    try {
      localStorage.setItem('avazsaz_title_v1', songTitle);
    } catch {}
  }, [songTitle]);
  useEffect(() => {
    try {
      localStorage.setItem('avazsaz_lyrics_v1', lyrics);
    } catch {}
  }, [lyrics]);
  useEffect(() => saveJson('music', arrangement), [arrangement]);
  useEffect(() => saveJson('vocal', vocalSettings), [vocalSettings]);
  useEffect(() => saveJson('mixer', mixer), [mixer]);
  useEffect(() => saveJson('mastering', mastering), [mastering]);
  useEffect(() => saveJson('takes', takes), [takes]);

  // Recover audio blobs whose localStorage metadata was lost.
  useEffect(() => {
    if (takes.length > 0) return;
    let cancelled = false;
    (async () => {
      const stored = await listTakeBlobs();
      if (cancelled || stored.length === 0) return;
      const ctx = getAudioContext();
      const recovered: VocalTakeMeta[] = [];
      for (const item of stored) {
        try {
          const decoded = await ctx.decodeAudioData(await item.blob.arrayBuffer());
          const stats = analyzeVocalBuffer(decoded, arrangement.key, arrangement.scale);
          const timestampMatch = item.id.match(/take-(\d+)/);
          const createdAt = timestampMatch ? Number(timestampMatch[1]) : Date.now();
          recovered.push({
            id: item.id,
            name: `برداشت بازیابی‌شده ${recovered.length + 1}`,
            createdAt,
            duration: decoded.duration,
            starred: false,
            peakDb: stats.peakDb,
            avgPitchErrorCents: stats.avgPitchErrorCents,
            detectedNote: stats.detectedNote,
          });
        } catch {
          // Keep scanning other stored takes if one blob is damaged.
        }
      }
      if (!cancelled && recovered.length > 0) {
        recovered.sort((left, right) => right.createdAt - left.createdAt);
        setTakes(recovered);
        setActiveTakeId(recovered[0].id);
        const first = stored.find((item) => item.id === recovered[0].id);
        if (first) {
          try {
            const decoded = await ctx.decodeAudioData(await first.blob.arrayBuffer());
            if (!cancelled) setActiveTakeBuffer(decoded);
          } catch {}
        }
        setStatusError(`${recovered.length} برداشت صوتی از حافظه بازیابی شد. نام و نشان‌های قبلی ممکن است قابل بازیابی نباشند.`);
      }
      ctx.close().catch(() => {});
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []); // Scan only once on mount.

  // Restore saved active take & uploaded backing track from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (activeTakeId) {
          const blob = await loadTakeBlob(activeTakeId);
          if (blob && !cancelled) {
            const ctx = getAudioContext();
            const arr = await blob.arrayBuffer();
            const decoded = await ctx.decodeAudioData(arr);
            if (!cancelled) {
              setActiveTakeBuffer(decoded);
              processedCacheRef.current = null;
            }
            ctx.close().catch(() => {});
          }
        }
        const savedBack = await loadBackingFile();
        if (savedBack && !cancelled) {
          const ctx = getAudioContext();
          const arr = await savedBack.blob.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arr);
          if (!cancelled) setBackingBuffer(decoded);
          ctx.close().catch(() => {});
        }
      } catch {
        // Ignore broken cache
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Recompute real acoustic metrics whenever active buffer or key/scale changes
  useEffect(() => {
    if (!activeTakeBuffer) {
      setAcousticStats(null);
      return;
    }
    const stats = analyzeVocalBuffer(activeTakeBuffer, arrangement.key, arrangement.scale);
    setAcousticStats(stats);
  }, [activeTakeBuffer, arrangement.key, arrangement.scale]);

  // Compute total playback duration
  useEffect(() => {
    const barSec = (60 / arrangement.bpm) * 4;
    const synthLoop = barSec * 4;
    const takeDur = activeTakeBuffer ? activeTakeBuffer.duration : 0;
    const backDur =
      arrangement.sourceMode === 'upload' && backingBuffer
        ? Math.max(0, backingBuffer.duration - arrangement.uploadStartOffset)
        : 0;
    setTotalDuration(Math.max(takeDur, backDur, synthLoop));
  }, [activeTakeBuffer, backingBuffer, arrangement.bpm, arrangement.sourceMode, arrangement.uploadStartOffset]);

  // Real-time update of live monitor engine when vocal settings change
  useEffect(() => {
    if (liveMonitorRef.current) {
      liveMonitorRef.current.update(
        vocalSettings,
        liveMonitorEnabled,
        liveMonitorVolume,
        rawBypass,
        arrangement.bpm
      );
    }
  }, [vocalSettings, liveMonitorEnabled, liveMonitorVolume, rawBypass, arrangement.bpm]);

  // Real-time update of playback vocal chain & mixer when sliders change
  useEffect(() => {
    if (vocalChainRef.current) {
      vocalChainRef.current.update(vocalSettings, rawBypass, arrangement.bpm);
    }
    const nodes = playNodesRef.current;
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    const now = ctx.currentTime;
    const anySolo = mixer.vocalSolo || mixer.harmonySolo || mixer.musicSolo;

    if (nodes.vocalGain) {
      const show = !mixer.vocalMute && (!anySolo || mixer.vocalSolo);
      nodes.vocalGain.gain.setTargetAtTime(show ? mixer.vocalGain : 0, now, 0.02);
    }
    if (nodes.vocalPan) nodes.vocalPan.pan.setTargetAtTime(mixer.vocalPan, now, 0.02);
    if (nodes.harmonyGain) {
      const show = !rawBypass && !mixer.harmonyMute && (!anySolo || mixer.harmonySolo);
      const hvScale =
        vocalSettings.harmonyMode !== 'off' ||
        vocalSettings.harmonyVoices.femaleBacking ||
        vocalSettings.harmonyVoices.maleBacking
          ? Math.max(0.25, vocalSettings.harmonyMix / 100)
          : vocalSettings.harmonyVoices.doubleTrack
            ? 0.8
            : 0;
      nodes.harmonyGain.gain.setTargetAtTime(
        show ? mixer.harmonyGain * hvScale * 0.9 : 0,
        now,
        0.02
      );
    }
    if (nodes.harmonyPan) nodes.harmonyPan.pan.setTargetAtTime(mixer.harmonyPan, now, 0.02);
    if (nodes.musicGain) {
      const show = !mixer.musicMute && (!anySolo || mixer.musicSolo);
      nodes.musicGain.gain.setTargetAtTime(show ? mixer.musicGain * 0.82 : 0, now, 0.02);
    }
    if (nodes.musicPan) nodes.musicPan.pan.setTargetAtTime(mixer.musicPan, now, 0.02);
    if (nodes.pocketFilter) {
      nodes.pocketFilter.gain.setTargetAtTime(mixer.vocalPocketCarve ? -3.8 : 0, now, 0.03);
    }
    if (nodes.masterGain) {
      const targetDb =
        mastering.target === 'loud' ? 2.5 : mastering.target === 'streaming' ? 1.0 : -0.5;
      nodes.masterGain.gain.setTargetAtTime(
        mastering.enabled ? dbToGain(targetDb) : 1.0,
        now,
        0.03
      );
    }
    if (nodes.tiltLow) {
      nodes.tiltLow.gain.setTargetAtTime(
        mastering.enabled ? (mastering.tilt === 'warm' ? 2.0 : mastering.tilt === 'bright' ? -1.2 : 0) : 0,
        now,
        0.03
      );
    }
    if (nodes.tiltHigh) {
      nodes.tiltHigh.gain.setTargetAtTime(
        mastering.enabled ? (mastering.tilt === 'bright' ? 2.4 : mastering.tilt === 'warm' ? -0.8 : 0.5) : 0,
        now,
        0.03
      );
    }
    if (nodes.softClip) {
      nodes.softClip.curve = createLimiterCurve(mastering.enabled ? mastering.limiterDrive * 0.45 : 0);
    }
  }, [vocalSettings, mixer, mastering, rawBypass, arrangement.bpm]);

  const stopPlayback = useCallback(() => {
    window.clearInterval(seqTimerRef.current);
    window.clearTimeout(playEndTimerRef.current);
    cancelAnimationFrame(meterRafRef.current);
    const n = playNodesRef.current;
    try { n.leadSrc?.stop(); } catch {}
    try { n.harmonySrc?.stop(); } catch {}
    try { n.backingSrc?.stop(); } catch {}
    vocalChainRef.current?.dispose();
    vocalChainRef.current = null;
    playNodesRef.current = {};
    setIsPlaying(false);
    setCurrentStep(-1);
    setMeterLevel(0);
  }, []);

  const getProcessedKey = useCallback(
    () =>
      JSON.stringify({
        take: activeTakeId,
        k: arrangement.key,
        sc: arrangement.scale,
        at: vocalSettings.autoTuneEnabled,
        ats: vocalSettings.autoTuneStrength,
        atsp: vocalSettings.autoTuneSpeed,
        ps: vocalSettings.pitchShift,
        ng: vocalSettings.noiseGate,
        hm: vocalSettings.harmonyMode,
        hv: vocalSettings.harmonyVoices,
      }),
    [activeTakeId, arrangement.key, arrangement.scale, vocalSettings]
  );

  const startPlayback = useCallback(
    async (offsetSec = 0) => {
      stopPlayback();
      const ctx = await ensureCtx();

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;
      analyserRef.current = analyser;

      // Master bus
      const masterGain = ctx.createGain();
      const targetDb =
        mastering.target === 'loud' ? 2.5 : mastering.target === 'streaming' ? 1.0 : -0.5;
      masterGain.gain.value = mastering.enabled ? dbToGain(targetDb) : 1.0;

      const tiltLow = ctx.createBiquadFilter();
      tiltLow.type = 'lowshelf';
      tiltLow.frequency.value = 180;
      tiltLow.gain.value = mastering.enabled
        ? mastering.tilt === 'warm' ? 2.0 : mastering.tilt === 'bright' ? -1.2 : 0
        : 0;

      const tiltHigh = ctx.createBiquadFilter();
      tiltHigh.type = 'highshelf';
      tiltHigh.frequency.value = 6500;
      tiltHigh.gain.value = mastering.enabled
        ? mastering.tilt === 'bright' ? 2.4 : mastering.tilt === 'warm' ? -0.8 : 0.5
        : 0;

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = mastering.enabled ? -3 - (mastering.limiterDrive / 100) * 5 : -1;
      limiter.ratio.value = mastering.enabled ? 12 : 4;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.08;

      const softClip = ctx.createWaveShaper();
      softClip.curve = createLimiterCurve(mastering.enabled ? mastering.limiterDrive * 0.45 : 0);

      masterGain.connect(tiltLow);
      tiltLow.connect(tiltHigh);
      tiltHigh.connect(limiter);
      limiter.connect(softClip);
      softClip.connect(analyser);
      analyser.connect(ctx.destination);

      const anySolo = mixer.vocalSolo || mixer.harmonySolo || mixer.musicSolo;
      const startTime = ctx.currentTime + 0.04;
      playStartCtxTimeRef.current = startTime;
      playOffsetRef.current = offsetSec;

      const nodes: typeof playNodesRef.current = {
        masterGain,
        tiltLow,
        tiltHigh,
        limiter,
        softClip,
      };

      // Vocal & Harmony playback
      if (activeTakeBuffer && offsetSec < activeTakeBuffer.duration) {
        const cacheKey = getProcessedKey();
        let leadBuf = activeTakeBuffer;
        let harmBuf: AudioBuffer | null = null;

        if (!rawBypass) {
          if (processedCacheRef.current?.key === cacheKey) {
            leadBuf = processedCacheRef.current.leadBuffer;
            harmBuf = processedCacheRef.current.harmonyBuffer;
          } else {
            const rendered = renderVocalPitchAndHarmony(
              ctx,
              activeTakeBuffer,
              vocalSettings,
              arrangement.key,
              arrangement.scale
            );
            processedCacheRef.current = { key: cacheKey, ...rendered };
            leadBuf = rendered.leadBuffer;
            harmBuf = rendered.harmonyBuffer;
          }
        }

        const chain = createVocalChain(ctx, vocalSettings, arrangement.bpm);
        chain.update(vocalSettings, rawBypass, arrangement.bpm);
        vocalChainRef.current = chain;

        const leadSrc = ctx.createBufferSource();
        leadSrc.buffer = leadBuf;
        const vGain = ctx.createGain();
        vGain.gain.value = !mixer.vocalMute && (!anySolo || mixer.vocalSolo) ? mixer.vocalGain : 0;
        const vPan = ctx.createStereoPanner();
        vPan.pan.value = mixer.vocalPan;

        leadSrc.connect(chain.input);
        chain.output.connect(vGain);
        vGain.connect(vPan);
        vPan.connect(masterGain);
        leadSrc.start(startTime, offsetSec);

        nodes.leadSrc = leadSrc;
        nodes.vocalGain = vGain;
        nodes.vocalPan = vPan;

        if (harmBuf && !rawBypass) {
          const hSrc = ctx.createBufferSource();
          hSrc.buffer = harmBuf;
          const hFilter = ctx.createBiquadFilter();
          hFilter.type = 'lowpass';
          hFilter.frequency.value = 7200;
          const hGain = ctx.createGain();
          const hvScale =
            vocalSettings.harmonyMode !== 'off' ||
            vocalSettings.harmonyVoices.femaleBacking ||
            vocalSettings.harmonyVoices.maleBacking
              ? Math.max(0.25, vocalSettings.harmonyMix / 100)
              : vocalSettings.harmonyVoices.doubleTrack
                ? 0.8
                : 0;
          hGain.gain.value =
            !mixer.harmonyMute && (!anySolo || mixer.harmonySolo)
              ? mixer.harmonyGain * hvScale * 0.9
              : 0;
          const hPan = ctx.createStereoPanner();
          hPan.pan.value = mixer.harmonyPan;

          hSrc.connect(hFilter);
          hFilter.connect(hGain);
          hGain.connect(hPan);
          hPan.connect(masterGain);
          hSrc.start(startTime, offsetSec);

          nodes.harmonySrc = hSrc;
          nodes.harmonyGain = hGain;
          nodes.harmonyPan = hPan;
        }
      }

      // Backing Track (Upload or Live Synth Sequencer)
      const musicGain = ctx.createGain();
      musicGain.gain.value =
        !mixer.musicMute && (!anySolo || mixer.musicSolo) ? mixer.musicGain * 0.82 : 0;
      const pocketFilter = ctx.createBiquadFilter();
      pocketFilter.type = 'peaking';
      pocketFilter.frequency.value = 2100;
      pocketFilter.Q.value = 0.85;
      pocketFilter.gain.value = mixer.vocalPocketCarve ? -3.8 : 0;
      const musicPan = ctx.createStereoPanner();
      musicPan.pan.value = mixer.musicPan;

      musicGain.connect(pocketFilter);
      pocketFilter.connect(musicPan);
      musicPan.connect(masterGain);

      nodes.musicGain = musicGain;
      nodes.musicPan = musicPan;
      nodes.pocketFilter = pocketFilter;

      // Playback is intentionally vocal-only. Arrangement playback is handled separately
      // in the recording workflow; never inject a persisted or unrelated backing source here.
      musicGain.gain.value = 0;

      playNodesRef.current = nodes;
      setIsPlaying(true);

      // Meter + Playhead RAF
      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        const c = audioCtxRef.current;
        if (!c) return;
        const elapsed = c.currentTime - playStartCtxTimeRef.current;
        const pos = Math.max(0, playOffsetRef.current + elapsed);
        setCurrentTime(Math.min(totalDuration, pos));

        analyser.getByteTimeDomainData(freqData);
        let peak = 0;
        for (let i = 0; i < freqData.length; i++) {
          const v = Math.abs((freqData[i] - 128) / 128);
          if (v > peak) peak = v;
        }
        setMeterLevel(Math.min(1, peak * 1.65));

        if (pos >= totalDuration) {
          if (loopEnabled) {
            startPlayback(0);
            return;
          } else {
            stopPlayback();
            setCurrentTime(0);
            return;
          }
        }
        meterRafRef.current = requestAnimationFrame(tick);
      };
      meterRafRef.current = requestAnimationFrame(tick);
    },
    [
      activeTakeBuffer,
      arrangement,
      backingBuffer,
      ensureCtx,
      getProcessedKey,
      loopEnabled,
      mastering,
      mixer,
      rawBypass,
      stopPlayback,
      totalDuration,
      vocalSettings,
    ]
  );

  // Stop live microphone stream & live FX monitor safely
  const stopMicPipeline = useCallback(() => {
    cancelAnimationFrame(pitchRafRef.current);
    try { liveMonitorRef.current?.dispose(); } catch {}
    liveMonitorRef.current = null;
    try { micSourceForPitchRef.current?.disconnect(); } catch {}
    micSourceForPitchRef.current = null;
    micAnalyserRef.current = null;
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    setPitchReading(null);
    setMeterLevel(0);
  }, []);

  // Open microphone stream with real-time pitch tracker AND optional live FX headphone monitor
  const startMicPipeline = useCallback(
    async (enableMonitor: boolean) => {
      setStatusError(null);
      const ctx = await ensureCtx();
      if (!micStreamRef.current) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            // Always request acoustic echo cancellation: live monitor is output-only and
            // must not be re-captured by the microphone on phone speakers.
            echoCancellation: true,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
        micStreamRef.current = stream;
      }
      const stream = micStreamRef.current;

      // Pitch detection analyser
      if (!micSourceForPitchRef.current) {
        const src = ctx.createMediaStreamSource(stream);
        const an = ctx.createAnalyser();
        an.fftSize = 2048;
        src.connect(an);
        micSourceForPitchRef.current = src;
        micAnalyserRef.current = an;
      }

      // Live headphone studio effects + male/female harmony monitor
      if (!liveMonitorRef.current) {
        liveMonitorRef.current = await createLiveMonitorEngine(
          ctx,
          stream,
          vocalSettings,
          arrangement.bpm
        );
      }
      liveMonitorRef.current.update(
        vocalSettings,
        enableMonitor,
        liveMonitorVolume,
        rawBypass,
        arrangement.bpm
      );

      // Pitch polling loop
      const buf = new Float32Array(2048);
      let lastHistoryAt = 0;
      const poll = (ts: number) => {
        const an = micAnalyserRef.current;
        if (!an) return;
        an.getFloatTimeDomainData(buf);
        let peak = 0;
        for (let i = 0; i < buf.length; i++) {
          const a = Math.abs(buf[i]);
          if (a > peak) peak = a;
        }
        setMeterLevel(Math.min(1, peak * 1.9));

        const reading = buildPitchReading(buf, ctx.sampleRate, arrangement.key, arrangement.scale);
        setPitchReading(reading);
        if (reading && ts - lastHistoryAt > 75) {
          lastHistoryAt = ts;
          setPitchHistory((prev) => [
            ...prev.slice(-59),
            { midi: reading.midi, inTune: reading.inTune },
          ]);
        }
        pitchRafRef.current = requestAnimationFrame(poll);
      };
      cancelAnimationFrame(pitchRafRef.current);
      pitchRafRef.current = requestAnimationFrame(poll);
    },
    [arrangement.bpm, arrangement.key, arrangement.scale, ensureCtx, liveMonitorVolume, rawBypass, vocalSettings]
  );

  const handleToggleLiveMonitor = useCallback(async () => {
    const next = !liveMonitorEnabled;
    setLiveMonitorEnabled(next);
    if (next) {
      try {
        await startMicPipeline(true);
      } catch {
        setLiveMonitorEnabled(false);
        setStatusError('دسترسی به میکروفون داده نشد. لطفاً اجازه میکروفون را در مرورگر فعال کنید.');
      }
    } else if (liveMonitorRef.current) {
      liveMonitorRef.current.update(vocalSettings, false, liveMonitorVolume, rawBypass, arrangement.bpm);
      if (!isRecording && !isTestingMic) {
        stopMicPipeline();
      }
    }
  }, [
    arrangement.bpm,
    isRecording,
    isTestingMic,
    liveMonitorEnabled,
    liveMonitorVolume,
    rawBypass,
    startMicPipeline,
    stopMicPipeline,
    vocalSettings,
  ]);

  const handleToggleTestMic = useCallback(async () => {
    if (isTestingMic) {
      setIsTestingMic(false);
      if (!isRecording && !liveMonitorEnabled) stopMicPipeline();
      return;
    }
    try {
      setPitchHistory([]);
      setIsTestingMic(true);
      await startMicPipeline(liveMonitorEnabled);
    } catch {
      setIsTestingMic(false);
      setStatusError('برای تست کوک و میکروفون، دسترسی به میکروفون را تأیید کنید.');
    }
  }, [isRecording, isTestingMic, liveMonitorEnabled, startMicPipeline, stopMicPipeline]);

  const beginActualRecording = useCallback(async () => {
    const ctx = await ensureCtx();
    await startMicPipeline(liveMonitorEnabled);
    const stream = micStreamRef.current;
    if (!stream) return;

    // Vocal takes are microphone-only. The 16-step sequencer and uploaded backing
    // are never started by the recording path; they remain available in Music Studio.

    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : '';
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    recordedChunksRef.current = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) recordedChunksRef.current.push(e.data);
    };
    recorder.onstop = async () => {
      const blob = new Blob(recordedChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
      try {
        const decodeCtx = await ensureCtx();
        const decoded = await decodeCtx.decodeAudioData(await blob.arrayBuffer());
        const stats = analyzeVocalBuffer(decoded, arrangement.key, arrangement.scale);
        const takeId = `take-${Date.now()}`;
        await saveTakeBlob(takeId, blob);

        const nextMeta: VocalTakeMeta = {
          id: takeId,
          name: `برداشت ${takes.length + 1} (${songTitle || 'آواز'})`,
          createdAt: Date.now(),
          duration: decoded.duration,
          starred: false,
          peakDb: stats.peakDb,
          avgPitchErrorCents: stats.avgPitchErrorCents,
          detectedNote: stats.detectedNote,
        };
        setTakes((prev) => [nextMeta, ...prev]);
        setActiveTakeId(takeId);
        setActiveTakeBuffer(decoded);
        processedCacheRef.current = null;
        setCurrentTime(0);
      } catch {
        setStatusError('ذخیره یا رمزگشایی صدای ضبط‌شده با مشکل مواجه شد.');
      }
      if (!isTestingMic && !liveMonitorEnabled) {
        stopMicPipeline();
      }
    };

    mediaRecorderRef.current = recorder;
    recorder.start();
    setIsRecording(true);
    setPitchHistory([]);
  }, [
    arrangement,
    ensureCtx,
    isTestingMic,
    liveMonitorEnabled,
    songTitle,
    startMicPipeline,
    stopMicPipeline,
    takes.length,
  ]);

  const handleToggleRecord = useCallback(async () => {
    setStatusError(null);
    // Cancel count-in if active
    if (isCountingIn) {
      countInTimersRef.current.forEach((id) => window.clearTimeout(id));
      countInTimersRef.current = [];
      setIsCountingIn(false);
      return;
    }

    if (isRecording) {
      setIsRecording(false);
      mediaRecorderRef.current?.stop();
      return;
    }

    stopPlayback();

    try {
      // Request mic early so permission modal doesn't break count-in rhythm
      await startMicPipeline(liveMonitorEnabled);
    } catch {
      setStatusError('دسترسی به میکروفون رد شد. لطفاً در تنظیمات مرورگر اجازه ضبط صدا را فعال کنید.');
      return;
    }

    if (countInEnabled) {
      const ctx = await ensureCtx();
      const beatMs = (60 / Math.max(50, arrangement.bpm)) * 1000;
      setIsCountingIn(true);
      setCountInValue(3);
      playMetronomeClick(ctx, true);

      const t1 = window.setTimeout(() => {
        setCountInValue(2);
        playMetronomeClick(ctx, false);
      }, beatMs);
      const t2 = window.setTimeout(() => {
        setCountInValue(1);
        playMetronomeClick(ctx, false);
      }, beatMs * 2);
      const t3 = window.setTimeout(() => {
        setIsCountingIn(false);
        beginActualRecording().catch(() => {
          setStatusError('خطا در شروع ضبط.');
        });
      }, beatMs * 3);
      countInTimersRef.current = [t1, t2, t3];
    } else {
      await beginActualRecording();
    }
  }, [
    arrangement.bpm,
    beginActualRecording,
    countInEnabled,
    ensureCtx,
    isCountingIn,
    isRecording,
    liveMonitorEnabled,
    startMicPipeline,
    stopPlayback,
  ]);

  const handleTogglePlay = useCallback(() => {
    if (isPlaying) {
      stopPlayback();
    } else {
      startPlayback(currentTime >= totalDuration - 0.2 ? 0 : currentTime);
    }
  }, [currentTime, isPlaying, startPlayback, stopPlayback, totalDuration]);

  const handleStop = useCallback(() => {
    if (isRecording) {
      setIsRecording(false);
      mediaRecorderRef.current?.stop();
    }
    stopPlayback();
    setCurrentTime(0);
  }, [isRecording, stopPlayback]);

  const handleSeek = useCallback(
    (ratio: number) => {
      const next = Math.max(0, Math.min(totalDuration, ratio * totalDuration));
      setCurrentTime(next);
      if (isPlaying) startPlayback(next);
    },
    [isPlaying, startPlayback, totalDuration]
  );

  const handleSelectProfile = useCallback((id: VoiceProfileId) => {
    const found = VOICE_PROFILE_PRESETS.find((p) => p.id === id);
    if (!found) return;
    setRawBypass(false);
    setVocalSettings((prev) => ({
      ...prev,
      ...found.patch,
      profileId: id,
      harmonyVoices: {
        ...prev.harmonyVoices,
        ...(found.patch.harmonyMode === 'choir'
          ? { femaleBacking: true, maleBacking: true }
          : found.patch.harmonyMode === 'female_backing'
            ? { femaleBacking: true, maleBacking: false }
            : found.patch.harmonyMode === 'male_backing'
              ? { femaleBacking: false, maleBacking: true }
              : found.patch.harmonyMode === 'duet_mf'
                ? { femaleBacking: true, maleBacking: true }
                : {}),
      },
    }));
  }, []);

  const handleUpdateVocalSettings = useCallback((patch: Partial<VocalSettings>) => {
    setRawBypass(false);
    setVocalSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSelectTake = useCallback(
    async (id: string) => {
      if (id === activeTakeId && activeTakeBuffer) {
        if (isPlaying) stopPlayback();
        else startPlayback(0);
        return;
      }
      stopPlayback();
      setActiveTakeId(id);
      const blob = await loadTakeBlob(id);
      if (blob) {
        const ctx = await ensureCtx();
        const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
        setActiveTakeBuffer(decoded);
        processedCacheRef.current = null;
        setCurrentTime(0);
      }
    },
    [activeTakeBuffer, activeTakeId, ensureCtx, isPlaying, startPlayback, stopPlayback]
  );

  const handleDeleteTake = useCallback(
    async (id: string) => {
      await deleteTakeBlob(id);
      setTakes((prev) => {
        const next = prev.filter((t) => t.id !== id);
        if (activeTakeId === id) {
          setActiveTakeId(next[0]?.id ?? null);
          if (!next[0]) setActiveTakeBuffer(null);
          processedCacheRef.current = null;
        }
        return next;
      });
    },
    [activeTakeId]
  );

  const handleToggleStarTake = useCallback((id: string) => {
    setTakes((prev) => prev.map((t) => (t.id === id ? { ...t, starred: !t.starred } : t)));
  }, []);

  const handleUploadBacking = useCallback(
    async (file: File) => {
      const ctx = await ensureCtx();
      const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
      await saveBackingFile(file.name, file);
      setBackingBuffer(decoded);
      setArrangement((prev) => ({
        ...prev,
        sourceMode: 'upload',
        uploadedFileName: file.name,
        uploadStartOffset: 0,
      }));
    },
    [ensureCtx]
  );

  const handleClearUpload = useCallback(() => {
    setBackingBuffer(null);
    setArrangement((prev) => ({
      ...prev,
      sourceMode: 'synth',
      uploadedFileName: null,
      uploadStartOffset: 0,
    }));
  }, []);

  const handleApplySongSuggestion = useCallback(
    (meta: {
      title: string;
      bpm: number;
      key: MusicalKey;
      scale: ScaleType;
      lyrics: string;
    }) => {
      setSongTitle(meta.title);
      setLyrics(meta.lyrics);
      setArrangement((prev) => ({
        ...prev,
        bpm: meta.bpm,
        key: meta.key,
        scale: meta.scale,
      }));
    },
    []
  );

  const handleApplyAiSongDraft = useCallback((draft: AiSongDraft) => {
    setSongTitle(draft.title);
    setLyrics(draft.lyrics);
    setArrangement((prev) => ({
      ...prev,
      id: `ai-${Date.now()}`,
      name: draft.title,
      genre: draft.genre,
      mood: draft.mood,
      bpm: Math.max(60, Math.min(180, Math.round(draft.bpm))),
      key: draft.key,
      scale: draft.scale,
      meter: draft.meter,
      chordDegrees: draft.chordDegrees,
      drums: draft.drums,
      sourceMode: 'synth',
      uploadedFileName: null,
      uploadStartOffset: 0,
      notes: 'تنظیم و ریتم توسط هوش مصنوعی از روی خوانش صوتی ساخته شده است.',
    }));
    setVocalSettings((prev) => ({
      ...prev,
      ...draft.vocalSettings,
      profileId: 'custom',
      autoTuneEnabled: true,
      harmonyVoices: {
        ...prev.harmonyVoices,
        ...(draft.vocalSettings.harmonyVoices || {}),
      },
    }));
    setRawBypass(false);
  }, []);

  const handleExportWav = useCallback(
    async (opts: { vocalOnly?: boolean; raw?: boolean }) => {
      let exportBackingBuffer = backingBuffer;
      let exportArrangement = arrangement;

      // Use the same sampled multi-instrument composition for the final vocal master.
      // Uploaded backing audio remains untouched and follows the existing import path.
      const anySolo = mixer.vocalSolo || mixer.harmonySolo || mixer.musicSolo;
      const shouldRenderSampledBacking =
        !opts.vocalOnly && arrangement.sourceMode === 'synth' &&
        !mixer.musicMute && (!anySolo || mixer.musicSolo);
      if (shouldRenderSampledBacking) {
        const { composeProfessionalArrangement } = await import('./audio/professionalComposer');
        const { renderCompositionAudioBuffer } = await import('./audio/compositionPlayback');
        const composition = composeProfessionalArrangement(arrangement, { title: songTitle });
        exportBackingBuffer = await renderCompositionAudioBuffer(composition);
        exportArrangement = {
          ...arrangement,
          sourceMode: 'upload',
          uploadStartOffset: 0,
        };
      }

      const blob = await renderMasterWav({
        vocalBuffer: activeTakeBuffer,
        backingBuffer: exportBackingBuffer,
        arrangement: exportArrangement,
        vocalSettings,
        mixer,
        mastering,
        vocalOnly: opts.vocalOnly,
        includeRaw: opts.raw,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeTitle = (songTitle || 'rayan-stereo').replace(/[^\u0600-\u06FFa-zA-Z0-9_-]+/g, '-');
      const suffix = opts.raw ? 'raw' : opts.vocalOnly ? 'vocal-stem' : 'master';
      a.href = url;
      a.download = `${safeTitle}-${suffix}.wav`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    },
    [activeTakeBuffer, arrangement, backingBuffer, mastering, mixer, songTitle, vocalSettings]
  );

  const playbackProgress = totalDuration > 0 ? Math.min(1, currentTime / totalDuration) : 0;

  return (
    <div className="min-h-screen bg-[#0E0F12] text-[#F2F3F5] pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))]">
      <TopBar
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        onOpenExport={() => setActiveTab('master')}
        userEmail={firebaseUser?.email || null}
        onSignIn={handleGoogleSignIn}
        onSignOut={handleGoogleSignOut}
      />

      <main className="app-main-scroll mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
        {statusError && (
          <div className="mb-5 flex items-center justify-between gap-4 rounded-lg border border-[#E05252]/40 bg-[#E05252]/10 px-4 py-3 text-xs text-[#F4A6A6]">
            <span>{statusError}</span>
            <button
              type="button"
              onClick={() => setStatusError(null)}
              className="text-white/80 hover:text-white cursor-pointer whitespace-nowrap"
            >
              بستن
            </button>
          </div>
        )}

        {activeTab === 'record' && (
          <StudioRecordView
            songTitle={songTitle}
            lyrics={lyrics}
            musicalKey={arrangement.key}
            scale={arrangement.scale}
            bpm={arrangement.bpm}
            isRecording={isRecording}
            isTestingMic={isTestingMic}
            isCountingIn={isCountingIn}
            countInValue={countInValue}
            isPlaying={isPlaying}
            playbackProgress={playbackProgress}
            pitchReading={pitchReading}
            pitchHistory={pitchHistory}
            vocalSettings={vocalSettings}
            liveMonitorEnabled={liveMonitorEnabled}
            liveMonitorVolume={liveMonitorVolume}
            rawBypass={rawBypass}
            takes={takes}
            activeTakeId={activeTakeId}
            activeTakeBuffer={activeTakeBuffer}
            onToggleRecord={handleToggleRecord}
            onToggleTestMic={handleToggleTestMic}
            onToggleLiveMonitor={handleToggleLiveMonitor}
            onChangeLiveMonitorVolume={setLiveMonitorVolume}
            onToggleRawBypass={() => setRawBypass((v) => !v)}
            onSelectProfile={handleSelectProfile}
            onUpdateVocalSettings={handleUpdateVocalSettings}
            onSelectTake={handleSelectTake}
            onDeleteTake={handleDeleteTake}
            onToggleStarTake={handleToggleStarTake}
            onSeek={handleSeek}
            onGoToTab={(tab) => setActiveTab(tab)}
            onApplySongDraft={handleApplyAiSongDraft}
          />
        )}

        {activeTab === 'lyrics' && (
          <LyricsView
            songTitle={songTitle}
            lyrics={lyrics}
            onChangeTitle={setSongTitle}
            onChangeLyrics={setLyrics}
            onApplySongSuggestion={handleApplySongSuggestion}
            onGoToRecord={() => setActiveTab('record')}
          />
        )}

        {activeTab === 'music' && (
          <MusicView
            arrangement={arrangement}
            lyrics={lyrics}
            backingBuffer={backingBuffer}
            currentStep={currentStep}
            playbackProgress={playbackProgress}
            onChangeArrangement={setArrangement}
            onUploadBacking={handleUploadBacking}
            onClearUpload={handleClearUpload}
            onSeek={handleSeek}
          />
        )}

        {activeTab === 'vocal' && (
          <VocalMixView
            settings={vocalSettings}
            genre={arrangement.genre}
            acousticStats={acousticStats}
            activeTakeBuffer={activeTakeBuffer}
            liveMonitorEnabled={liveMonitorEnabled}
            onToggleLiveMonitor={handleToggleLiveMonitor}
            onSelectProfile={handleSelectProfile}
            onUpdate={handleUpdateVocalSettings}
          
            musicalKey={arrangement.key}
            scale={arrangement.scale}/>
        )}

        {activeTab === 'singing' && (
          <SingingLabView
            activeTakeId={activeTakeId}
            lyrics={lyrics}
            bpm={arrangement.bpm}
            getAccessToken={getRvcAccessToken}
            canManagePrivateDataset={firebaseUser?.email?.toLowerCase() === "tattoo.rayan2015@gmail.com"}
          />
        )}

        {activeTab === 'rvc' && (
          firebaseUser?.email?.toLowerCase() === 'tattoo.rayan2015@gmail.com' ? (
            <RvcVoiceConverter getAccessToken={getRvcAccessToken} />
          ) : (
            <section dir="rtl" className="mx-auto max-w-2xl rounded-xl border border-white/10 bg-[#15171C] p-6 text-center">
              <h2 className="text-lg font-semibold text-[#F2F3F5]">دسترسی خصوصی موتور RVC</h2>
              <p className="mt-3 text-sm leading-7 text-[#A4AAB6]">برای استفاده از این بخش، با حساب گوگل مجاز وارد شو.</p>
              {!firebaseUser && <button type="button" onClick={handleGoogleSignIn} className="mt-4 rounded-lg bg-[#E8A33D] px-4 py-2 text-sm font-semibold text-[#0E0F12]">ورود با گوگل</button>}
            </section>
          )
        )}

        {activeTab === 'master' && (
          <MasterExportView
            songTitle={songTitle}
            mixer={mixer}
            mastering={mastering}
            rawBypass={rawBypass}
            hasActiveTake={Boolean(activeTakeBuffer)}
            analyser={analyserRef.current}
            isPlaying={isPlaying}
            onChangeMixer={(p) => setMixer((prev) => ({ ...prev, ...p }))}
            onChangeMastering={(p) => setMastering((prev) => ({ ...prev, ...p }))}
            onToggleRawBypass={() => setRawBypass((v) => !v)}
            onExportWav={handleExportWav}
          />
        )}
      </main>

      <OfflineBanner />

      <TransportBar
        isRecording={isRecording}
        isPlaying={isPlaying}
        isCountingIn={isCountingIn}
        countInValue={countInValue}
        currentTime={currentTime}
        duration={totalDuration}
        loopEnabled={loopEnabled}
        countInEnabled={countInEnabled}
        rawBypass={rawBypass}
        liveMonitorEnabled={liveMonitorEnabled}
        hasActiveTake={Boolean(activeTakeBuffer)}
        bpm={arrangement.bpm}
        musicalKey={arrangement.key}
        scale={arrangement.scale}
        meterLevel={meterLevel}
        onToggleRecord={handleToggleRecord}
        onTogglePlay={handleTogglePlay}
        onStop={handleStop}
        onToggleLoop={() => setLoopEnabled((v) => !v)}
        onToggleCountIn={() => setCountInEnabled((v) => !v)}
        onToggleRawBypass={() => setRawBypass((v) => !v)}
        onToggleLiveMonitor={handleToggleLiveMonitor}
      />
    </div>
  );
}
