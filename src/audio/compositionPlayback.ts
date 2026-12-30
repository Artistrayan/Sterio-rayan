import { DrumMachine, renderOffline, Soundfont } from 'smplr';
import type { ComposerTrack, ProfessionalComposition } from './professionalComposer';

type NotePlayer = {
  ready: Promise<void>;
  start(options: {
    note: string | number;
    time?: number;
    duration?: number;
    velocity?: number;
  }): unknown;
  stop(when?: number): unknown;
  output: { volume: number };
  getGroupNames?: () => string[];
};

export interface CompositionPlayback {
  context: AudioContext;
  durationSeconds: number;
  stop: () => Promise<void>;
}

export interface PlaybackOptions {
  onLoadProgress?: (loaded: number, total: number, instrument: string) => void;
  soundfontKit?: 'FluidR3_GM' | 'MusyngKite';
}

const GM_INSTRUMENTS: Record<number, string> = {
  0: 'acoustic_grand_piano',
  25: 'acoustic_guitar_steel',
  33: 'electric_bass_finger',
  81: 'lead_2_sawtooth',
  89: 'pad_2_warm',
};

function getInstrumentName(track: ComposerTrack): string {
  const name = GM_INSTRUMENTS[track.gmProgram];
  if (!name) {
    throw new Error(`ساز ${track.name} با برنامه GM شماره ${track.gmProgram} هنوز در فهرست موتور نمونه‌برداری تعریف نشده است.`);
  }
  return name;
}

function resolveDrumGroup(groups: string[], midi: number): string | null {
  const normalized = groups.map((name) => ({ original: name, lower: name.toLowerCase() }));
  const patterns: Record<number, RegExp[]> = {
    36: [/^kick$/, /bass.?drum/, /kick/],
    38: [/^snare$/, /snare/],
    42: [/hi.?hat/, /^hat$/],
    54: [/tambourine/, /shaker/, /cowbell/, /ride/],
  };
  for (const pattern of patterns[midi] ?? []) {
    const match = normalized.find((item) => pattern.test(item.lower));
    if (match) return match.original;
  }
  return null;
}

async function waitForReady(
  player: NotePlayer,
  label: string,
  onLoadProgress: PlaybackOptions['onLoadProgress'],
  progress: { loaded: number; total: number },
): Promise<void> {
  await player.ready;
  progress.loaded += 1;
  onLoadProgress?.(progress.loaded, progress.total, label);
}

/**
 * Loads real sampled GM instruments on demand and schedules the arrangement
 * against one AudioContext clock. No oscillator-based placeholder instruments
 * are used in this playback path.
 */
export async function startCompositionPlayback(
  composition: ProfessionalComposition,
  options: PlaybackOptions = {},
): Promise<CompositionPlayback> {
  const AudioContextConstructor =
    window.AudioContext ||
    (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextConstructor) throw new Error('مرورگر این دستگاه از Web Audio پشتیبانی نمی‌کند.');

  const context = new AudioContextConstructor();

  const melodicTracks = composition.tracks.filter((track) => track.id !== 'drums' && !track.muted);
  const drumTrack = composition.tracks.find((track) => track.id === 'drums' && !track.muted);
  const total = melodicTracks.length + (drumTrack ? 1 : 0);
  const progress = { loaded: 0, total };
  const players: NotePlayer[] = [];

  try {
    await context.resume();
    const loadedMelodic = await Promise.all(melodicTracks.map(async (track) => {
      const instrument = Soundfont(context, {
        instrument: getInstrumentName(track),
        kit: options.soundfontKit ?? 'FluidR3_GM',
        pan: track.pan,
        notesToLoad: {
          notes: Array.from(new Set(track.notes.map((note) => note.midi))),
        },
      }) as unknown as NotePlayer;
      players.push(instrument);
      await waitForReady(instrument, track.name, options.onLoadProgress, progress);
      instrument.output.volume = Math.round(Math.max(0, Math.min(1.5, track.gain)) * 100);
      return { track, instrument };
    }));

    let drumPlayer: NotePlayer | null = null;
    let drumGroups: string[] = [];
    if (drumTrack) {
      drumPlayer = DrumMachine(context, {
        instrument: 'TR-808',
        pan: drumTrack.pan,
      }) as unknown as NotePlayer;
      players.push(drumPlayer);
      await waitForReady(drumPlayer, drumTrack.name, options.onLoadProgress, progress);
      drumPlayer.output.volume = Math.round(Math.max(0, Math.min(1.5, drumTrack.gain)) * 100);
      drumGroups = drumPlayer.getGroupNames?.() ?? [];
      if (!drumGroups.length) {
        throw new Error('مجموعه نمونه‌های درام بارگذاری شد، اما گروه‌های صدای آن در دسترس نیستند.');
      }
    }

    const startAt = context.currentTime + 0.12;
    for (const { track, instrument } of loadedMelodic) {
      for (const note of track.notes) {
        instrument.start({
          note: note.midi,
          time: startAt + (note.startBeat * 60) / composition.bpm,
          duration: (note.durationBeats * 60) / composition.bpm,
          velocity: Math.max(1, Math.min(127, Math.round(note.velocity * 127))),
        });
      }
    }

    if (drumTrack && drumPlayer) {
      for (const note of drumTrack.notes) {
        const group = resolveDrumGroup(drumGroups, note.midi);
        if (!group) continue;
        drumPlayer.start({
          note: group,
          time: startAt + (note.startBeat * 60) / composition.bpm,
          velocity: Math.max(1, Math.min(127, Math.round(note.velocity * 127))),
        });
      }
    }

    const durationSeconds = (composition.totalBeats * 60) / composition.bpm;
    let stopped = false;
    return {
      context,
      durationSeconds,
      stop: async () => {
        if (stopped) return;
        stopped = true;
        const now = context.currentTime;
        for (const player of players) {
          try { player.stop(now); } catch { /* Context closure remains the final voice stop. */ }
        }
        if (context.state !== 'closed') await context.close();
      },
    };
  } catch (error) {
    for (const player of players) {
      try { player.stop(context.currentTime); } catch { /* Continue releasing other players. */ }
    }
    if (context.state !== 'closed') await context.close();
    throw error;
  }
}

/**
 * Offline 48 kHz stereo rendering for a full backing mix or one isolated stem.
 * The browser renders sample-based instruments into a real AudioBuffer; no
 * microphone capture or real-time recording is involved.
 */
export async function renderCompositionAudioBuffer(
  composition: ProfessionalComposition,
  trackId?: string,
): Promise<AudioBuffer> {
  const selectedTracks = trackId
    ? composition.tracks.filter((track) => track.id === trackId)
    : composition.tracks;
  if (!selectedTracks.length) throw new Error('ترک انتخاب‌شده در پروژه وجود ندارد.');

  const durationSeconds = (composition.totalBeats * 60) / composition.bpm + 2;
  const result = await renderOffline(async (context) => {
    const melodicTracks = selectedTracks.filter((track) => track.id !== 'drums' && !track.muted);
    const drumTrack = selectedTracks.find((track) => track.id === 'drums' && !track.muted);

    const loaded = await Promise.all(melodicTracks.map(async (track) => {
      const instrument = Soundfont(context, {
        instrument: getInstrumentName(track),
        kit: 'FluidR3_GM',
        pan: track.pan,
        notesToLoad: { notes: Array.from(new Set(track.notes.map((note) => note.midi))) },
      }) as unknown as NotePlayer;
      await instrument.ready;
      instrument.output.volume = Math.round(Math.max(0, Math.min(1.5, track.gain)) * 100);
      return { track, instrument };
    }));

    let drums: NotePlayer | null = null;
    let drumGroups: string[] = [];
    if (drumTrack) {
      drums = DrumMachine(context, { instrument: 'TR-808', pan: drumTrack.pan }) as unknown as NotePlayer;
      await drums.ready;
      drums.output.volume = Math.round(Math.max(0, Math.min(1.5, drumTrack.gain)) * 100);
      drumGroups = drums.getGroupNames?.() ?? [];
      if (!drumGroups.length) throw new Error('گروه‌های نمونه درام در دسترس نیستند.');
    }

    for (const { track, instrument } of loaded) {
      for (const note of track.notes) {
        instrument.start({
          note: note.midi,
          time: (note.startBeat * 60) / composition.bpm,
          duration: (note.durationBeats * 60) / composition.bpm,
          velocity: Math.max(1, Math.min(127, Math.round(note.velocity * 127))),
        });
      }
    }

    if (drumTrack && drums) {
      for (const note of drumTrack.notes) {
        const group = resolveDrumGroup(drumGroups, note.midi);
        if (group) {
          drums.start({
            note: group,
            time: (note.startBeat * 60) / composition.bpm,
            velocity: Math.max(1, Math.min(127, Math.round(note.velocity * 127))),
          });
        }
      }
    }
  }, {
    duration: durationSeconds,
    sampleRate: 48_000,
    channels: 2,
  });

  return result.audioBuffer;
}

export async function renderCompositionWav(
  composition: ProfessionalComposition,
  trackId?: string,
): Promise<Blob> {
  const buffer = await renderCompositionAudioBuffer(composition, trackId);
  const { audioBufferToWavBlob } = await import('./dspEngine');
  return audioBufferToWavBlob(buffer);
}
