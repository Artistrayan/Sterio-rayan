export type StudioTab = 'record' | 'lyrics' | 'music' | 'vocal' | 'singing' | 'master' | 'rvc';

export type MusicalKey =
  | 'C'
  | 'C#'
  | 'D'
  | 'D#'
  | 'E'
  | 'F'
  | 'F#'
  | 'G'
  | 'G#'
  | 'A'
  | 'A#'
  | 'B';

export type ScaleType = 'major' | 'minor' | 'phrygian_dominant' | 'shur' | 'pentatonic';

export type HarmonyMode =
  | 'off'
  | 'third'
  | 'fifth'
  | 'octave'
  | 'male_backing'
  | 'female_backing'
  | 'duet_mf'
  | 'choir';

export type ReverbType = 'room' | 'hall' | 'plate' | 'cathedral';

export type VoiceProfileId =
  | 'natural_studio'
  | 'pop_glow'
  | 'male_warm'
  | 'male_deep'
  | 'female_soft'
  | 'female_bright'
  | 'traditional_persian'
  | 'duet_harmony'
  | 'radio_rap';

export interface HarmonyVoiceConfig {
  femaleBacking: boolean;
  femaleLevel: number; // 0 - 100
  femalePan: number; // -1 to 1
  maleBacking: boolean;
  maleLevel: number; // 0 - 100
  malePan: number; // -1 to 1
  stereoSpread: number; // 0 - 100
  doubleTrack: boolean; // subtle studio ADT doubling
}

export interface VocalSettings {
  profileId: VoiceProfileId | 'custom';
  highPassHz: number; // 60 - 160
  noiseGate: number; // 0 - 100
  eqLow: number; // -8 to +8 dB (100Hz)
  eqMud: number; // -8 to +8 dB (280Hz)
  eqMid: number; // -8 to +8 dB (1000Hz)
  eqPresence: number; // -8 to +8 dB (3500Hz)
  eqAir: number; // -8 to +8 dB (10000Hz)
  compressor: number; // 0 - 100
  deEsser: number; // 0 - 100
  warmth: number; // 0 - 100
  autoTuneEnabled: boolean;
  autoTuneStrength: number; // 0 - 100
  autoTuneSpeed: number; // 0 - 100
  pitchShift: number; // -12 to +12 semitones
  formantShift: number; // -100 (darker/male) to +100 (brighter/female)
  harmonyMode: HarmonyMode;
  harmonyMix: number; // 0 - 100
  harmonyVoices: HarmonyVoiceConfig;
  reverbType: ReverbType;
  reverbMix: number; // 0 - 100
  reverbDecay: number; // 0.6 - 5.0 seconds
  delayMix: number; // 0 - 100
  delayFeedback: number; // 0 - 75
  delayDivision: '1/4' | '1/8' | '1/8d';
}

export interface MixerSettings {
  vocalGain: number; // 0 - 1.5
  vocalPan: number; // -1 to 1
  vocalMute: boolean;
  vocalSolo: boolean;
  harmonyGain: number; // 0 - 1.5
  harmonyPan: number; // -1 to 1
  harmonyMute: boolean;
  harmonySolo: boolean;
  musicGain: number; // 0 - 1.5
  musicPan: number; // -1 to 1
  musicMute: boolean;
  musicSolo: boolean;
  vocalPocketCarve: boolean;
}

export type MasteringTarget = 'streaming' | 'loud' | 'natural';

export interface MasteringSettings {
  enabled: boolean;
  target: MasteringTarget; // streaming (-14), loud (-10), natural (-16)
  stereoWidth: number; // 0 - 150 (%)
  tilt: 'warm' | 'balanced' | 'bright';
  limiterDrive: number; // 0 - 100
}

export interface DrumPattern {
  kick: number[]; // 16 elements of 0/1
  snare: number[]; // 16 elements of 0/1
  hihat: number[]; // 16 elements of 0/1
  perc: number[]; // 16 elements of 0/1
}

export interface EditableComposerNote {
  midi: number;
  startBeat: number;
  durationBeats: number;
  velocity: number;
}

export type ComposerTrackId = 'drums' | 'bass' | 'harmony' | 'guitar' | 'pad' | 'lead';

export type VocalDeliveryStyle = 'conversational' | 'legato' | 'rhythmic';

export interface VocalWordEvent {
  tokenIndex: number;
  text: string;
  ipa: string;
  onsetBeat: number;
  durationBeats: number;
  pauseAfterBeats: number;
  phraseIndex: number;
  confidence: 'heuristic';
}

export interface GeneratedMelody {
  version: 1;
  engine: 'rayan-ai-melody';
  bpm: number;
  meter: '4/4' | '6/8';
  key: MusicalKey;
  scale: ScaleType;
  variationSeed: number;
  notes: EditableComposerNote[];
}

export interface VocalRhythmPlan {
  version: 1;
  engine: 'rayan-vocal-rhythm';
  sourceEngine: string;
  sourceEngineVersion: string;
  bpm: number;
  meter: '4/4' | '6/8';
  style: VocalDeliveryStyle;
  events: VocalWordEvent[];
  totalBeats: number;
  warnings: string[];
}


export interface InstrumentMixSettings {
  gain: number;
  pan: number;
  muted: boolean;
}

export interface MusicArrangement {
  id: string;
  name: string;
  genre: string;
  mood: string;
  bpm: number;
  key: MusicalKey;
  scale: ScaleType;
  meter: '4/4' | '6/8';
  chordDegrees: number[]; // 4 scale degree ints 0..6
  drums: DrumPattern;
  chordsMuted: boolean;
  bassMuted: boolean;
  arpMuted: boolean;
  drumsMuted: boolean;
  sourceMode: 'synth' | 'upload';
  uploadedFileName: string | null;
  uploadStartOffset: number; // seconds
  notes?: string;
  trackMix?: Partial<Record<ComposerTrackId, InstrumentMixSettings>>;
  noteEdits?: Partial<Record<ComposerTrackId, EditableComposerNote[]>>;
  vocalRhythmPlan?: VocalRhythmPlan;
  generatedMelody?: GeneratedMelody;
}

export interface LyricPreset {
  id: string;
  title: string;
  genre: string;
  mood: string;
  bpm: number;
  key: MusicalKey;
  scale: ScaleType;
  lyrics: string;
}

export interface VocalTakeMeta {
  id: string;
  name: string;
  createdAt: number;
  duration: number;
  starred: boolean;
  peakDb: number;
  avgPitchErrorCents: number | null;
  detectedNote: string | null;
  isPitchCorrected?: boolean;
}

export interface AcousticStats {
  peakDb: number;
  rmsDb: number;
  crestDb: number;
  medianPitchHz: number | null;
  detectedNote: string | null;
  mudRatio: number; // 0..1
  brightnessRatio: number; // 0..1
  avgPitchErrorCents: number | null;
  clipCount: number;
  duration: number;
}

export interface PitchReading {
  frequency: number;
  midi: number;
  noteName: string;
  persianNote: string;
  targetMidi: number;
  targetNoteName: string;
  targetPersianNote: string;
  centsError: number;
  clarity: number;
  inTune: boolean;
}

export interface VoiceIdentityProfile {
  version: 1;
  createdAt: number;
  sourceDuration: number;
  sampleRate: number;
  stats: AcousticStats;
}

export interface AiVocalCoachResult {
  presetLabel: string;
  summary: string;
  settings: Partial<VocalSettings>;
  coachingTips: string[];
}

export interface VoiceProfilePreset {
  id: VoiceProfileId;
  title: string;
  subtitle: string;
  category: 'polish' | 'gender' | 'style';
  patch: Partial<VocalSettings>;
}


export interface AiSongDraft {
  title: string;
  transcript: string;
  lyrics: string;
  genre: string;
  mood: string;
  bpm: number;
  key: MusicalKey;
  scale: ScaleType;
  meter: '4/4' | '6/8';
  chordDegrees: number[];
  drums: DrumPattern;
  vocalSettings: Partial<VocalSettings>;
  songPrompt: string;
}
