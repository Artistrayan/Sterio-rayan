import express, { type Request, type Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = process.env.GEMINI_MODEL || 'gemini-3.8-flash';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

function extractApiError(err: unknown): { status: number; message: string } {
  const e = err as { status?: number; message?: string; code?: number };
  const status = typeof e?.status === 'number' ? e.status : 500;
  const raw = e?.message || 'خطا در ارتباط با سرویس هوش مصنوعی.';
  if (raw.includes('API_KEY') || status === 401 || status === 403) {
    return {
      status: 403,
      message: 'کلید API معتبر نیست یا تنظیم نشده است. لطفاً بخش Settings > Secrets را بررسی کنید.',
    };
  }
  if (status === 429 || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'محدودیت تعداد درخواست موقتاً پر شده است. چند لحظه صبر کنید و دوباره امتحان کنید.',
    };
  }
  return { status, message: raw };
}

function safeParseJson<T>(text: string | undefined, fallbackMsg: string): T {
  if (!text) throw new Error(fallbackMsg);
  const cleaned = text.trim().replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
  return JSON.parse(cleaned) as T;
}

const app = express();
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, hasKey: Boolean(process.env.GEMINI_API_KEY) });
});

// 1. AI Lyrics Generator & Editor Helper
app.post('/api/ai/lyrics', async (req: Request, res: Response) => {
  try {
    const {
      mode = 'generate',
      topic = 'عشق و دلتنگی شبانه',
      genre = 'پاپ',
      mood = 'احساسی',
      language = 'fa',
      existingLyrics = '',
      instruction = '',
    } = req.body ?? {};

    const langLabel = language === 'en' ? 'English' : 'Persian (فارسی روان و خوش‌آهنگ)';
    const systemInstruction =
      'You are an award-winning Persian and international songwriter, vocal producer, and lyricist. ' +
      'Write singable, rhythmic lyrics with clear syllable flow, natural rhymes, emotional imagery, and zero clichés. ' +
      'Always reply strictly in the requested JSON schema. All descriptive labels and tips must be in Persian.';

    const prompt =
      mode === 'edit' && existingLyrics
        ? `Refine or transform the following song lyrics based on the user instruction.\n` +
          `Language: ${langLabel}\nGenre: ${genre}\nMood: ${mood}\n` +
          `Instruction: ${instruction || 'بهبود وزن، قافیه و خوش‌آهنگی برای خوانندگی'}\n\n` +
          `Existing Lyrics:\n${String(existingLyrics).slice(0, 4000)}`
        : `Write a complete, singable original song.\n` +
          `Language: ${langLabel}\nGenre: ${genre}\nMood: ${mood}\nTopic: ${topic}\n` +
          `Include sections: مقدمه کوتاه or بند اول, ترجیع‌بند (کورس جذاب و به‌یادماندنی), بند دوم, پل (بریج), and ترجیع‌بند پایانی.`;

    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      input: prompt,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Short poetic song title' },
            genre: { type: 'string' },
            mood: { type: 'string' },
            suggestedBpm: { type: 'integer', description: 'BPM between 65 and 165' },
            suggestedKey: {
              type: 'string',
              description: 'Musical root note from C, C#, D, D#, E, F, F#, G, G#, A, A#, B',
            },
            suggestedScale: {
              type: 'string',
              description: 'One of major, minor, phrygian_dominant, shur, pentatonic',
            },
            lyrics: {
              type: 'string',
              description: 'Complete formatted song lyrics with bracketed Persian section headers like [بند اول]',
            },
            singingTips: {
              type: 'array',
              items: { type: 'string' },
              description: '2-3 concise Persian phrasing and breath tips for singing this song',
            },
          },
          required: ['title', 'suggestedBpm', 'suggestedKey', 'suggestedScale', 'lyrics', 'singingTips'],
        },
      },
    });

    const parsed = safeParseJson(interaction.output_text, 'پاسخ معتبری از هوش مصنوعی دریافت نشد.');
    res.json(parsed);
  } catch (err) {
    const info = extractApiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 2. AI Music Arrangement & Beat Generator
app.post('/api/ai/music', async (req: Request, res: Response) => {
  try {
    const {
      genre = 'پاپ مدرن',
      mood = 'احساسی',
      lyrics = '',
      energy = 65,
      preferPersianFeel = false,
      variationSeed = 1,
    } = req.body ?? {};

    const systemInstruction =
      'You are a professional composer, melodic songwriter and Persian vocal arranger. ' +
      'Compose a genuinely original, singable lead melody from the supplied lyrics, not a fixed motif or a tempo variation. ' +
      'Respect melodic phrasing, Persian prosody, breath points, chord tones, tension and resolution, and section contrast. ' +
      'All explanations must be in clear Persian. Respond strictly with valid JSON matching the schema.';

    const prompt = [
      'Compose a complete original song arrangement and its actual lead melody.',
      'Genre: ' + genre + '\nMood: ' + mood + '\nEnergy (0-100): ' + energy
        + '\nPersian rhythmic flavor: ' + (preferPersianFeel ? 'Yes (consider 6/8, Persian accent and percussion)' : 'Choose what best serves the lyric'),
      'Variation seed: ' + (Number.isInteger(variationSeed) ? variationSeed : 1)
        + '. Produce a distinct melodic idea, not just a changed tempo.',
      lyrics
        ? 'Complete lyrics, preserve line/section order and use their syllabic stress and natural Persian pronunciation:\n' + String(lyrics).slice(0, 4000)
        : 'No lyrics supplied: write a coherent instrumental lead theme with a clear memorable hook.',
      'Return a complete lead melody across the full song form: intro, verse 1, pre-chorus, chorus, verse 2, chorus 2, bridge, final chorus, outro.',
      'Use beat positions from zero across the complete song (56 bars; 4 beats per 4/4 bar or 3 beats per 6/8 bar).',
      'Create 80-180 musically meaningful notes, not a repeated 4-note loop. Use rests between phrases, varied note lengths, stepwise motion with occasional purposeful leaps, chord-aware phrase endings, a distinct chorus hook, and a contrasting bridge.',
      'Every note must fit the selected key and scale; MIDI pitch 48-84; duration 0.2-3.5 beats; velocity 0.35-0.95. Sort notes by startBeat and avoid overlapping monophonic lead notes.',
      'Also provide exact 16-element 0/1 arrays for kick, snare, hihat and perc, plus exactly 4 chord degrees 0-6. Keep percussion supportive of the lead.',
    ].join('\n');

    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      input: prompt,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Short Persian name for this arrangement' },
            bpm: { type: 'integer', description: 'BPM between 65 and 165' },
            key: {
              type: 'string',
              description: 'One of C, C#, D, D#, E, F, F#, G, G#, A, A#, B',
            },
            scale: {
              type: 'string',
              description: 'One of major, minor, phrygian_dominant, shur, pentatonic',
            },
            meter: {
              type: 'string',
              description: 'One of 4/4 or 6/8',
            },
            chordDegrees: {
              type: 'array',
              items: { type: 'integer' },
              description: 'Exactly 4 scale degree indices from 0 to 6 (e.g. [0, 5, 3, 4])',
            },
            kick: { type: 'array', items: { type: 'integer' }, description: '16 values of 0 or 1' },
            snare: { type: 'array', items: { type: 'integer' }, description: '16 values of 0 or 1' },
            hihat: { type: 'array', items: { type: 'integer' }, description: '16 values of 0 or 1' },
            perc: { type: 'array', items: { type: 'integer' }, description: '16 values of 0 or 1' },
            melodyNotes: {
              type: 'array',
              minItems: 64,
              maxItems: 512,
              items: {
                type: 'object',
                properties: {
                  midi: { type: 'integer', description: 'MIDI pitch 48..84 in the selected scale' },
                  startBeat: { type: 'number', description: 'Absolute beat position from song start' },
                  durationBeats: { type: 'number', description: 'Note duration in beats' },
                  velocity: { type: 'number', description: 'Normalized velocity 0.01..1' },
                },
                required: ['midi', 'startBeat', 'durationBeats', 'velocity'],
              },
            },

            arrangementNotes: {
              type: 'string',
              description: '2 concise Persian sentences explaining why this groove and key suit the song',
            },
            vocalStyleHint: {
              type: 'string',
              description: 'One short Persian tip for how the singer should ride this beat',
            },
          },
          required: ['name', 'bpm', 'key', 'scale', 'meter', 'chordDegrees', 'kick', 'snare', 'hihat', 'perc', 'melodyNotes', 'arrangementNotes'],
        },
      },
    });

    const parsed = safeParseJson(interaction.output_text, 'پاسخ معتبری از هوش مصنوعی برای موسیقی دریافت نشد.');
    res.json(parsed);
  } catch (err) {
    const info = extractApiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 3. AI Vocal Producer & Sound Transformation Engineer
app.post('/api/ai/vocal-coach', async (req: Request, res: Response) => {
  try {
    const {
      goal = 'صدای معمولی من رو شبیه خواننده‌های پاپ استودیویی و شفاف کن',
      desiredGender = 'keep',
      genre = 'پاپ',
      acousticStats = null,
    } = req.body ?? {};

    const systemInstruction =
      'You are a world-class vocal mixing & mastering engineer and singing coach. ' +
      'Analyze the real acoustic measurements (if supplied) plus the user goal, and output exact studio DSP settings ' +
      'that genuinely elevate an ordinary voice into a rich, polished, commercial-sounding vocal. ' +
      'Keep EQ moves musical (-8 to +8 dB), compression balanced (0-100), and explain every choice warmly in Persian.';

    const statsText = acousticStats
      ? `Measured Audio Stats from User Recording:\n` +
        `- Peak: ${acousticStats.peakDb?.toFixed?.(1)} dB\n` +
        `- Average Loudness (RMS): ${acousticStats.rmsDb?.toFixed?.(1)} dB\n` +
        `- Dynamic Range (Crest): ${acousticStats.crestDb?.toFixed?.(1)} dB\n` +
        `- Median Pitch: ${acousticStats.medianPitchHz?.toFixed?.(0)} Hz (${acousticStats.detectedNote || 'unknown'})\n` +
        `- Low-End Mud Ratio: ${(acousticStats.mudRatio * 100)?.toFixed?.(1)}%\n` +
        `- Brightness Ratio: ${(acousticStats.brightnessRatio * 100)?.toFixed?.(1)}%\n` +
        `- Pitch Stability (Avg error from nearest note): ${acousticStats.avgPitchErrorCents?.toFixed?.(1)} cents\n` +
        `- Clipping Samples: ${acousticStats.clipCount}\n`
      : 'No recording analyzed yet; provide optimal general starting studio settings based on the goal.';

    const prompt =
      `User Goal: ${goal}\nDesired Voice Direction: ${desiredGender} (keep, male, female, choir)\nGenre: ${genre}\n\n${statsText}\n\n` +
      `Return concrete studio settings and 3 practical Persian coaching tips.`;

    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      input: prompt,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            presetLabel: { type: 'string', description: 'Short Persian name for this custom vocal chain' },
            summary: { type: 'string', description: 'Concise Persian summary of what was improved' },
            settings: {
              type: 'object',
              properties: {
                highPassHz: { type: 'integer', description: '60 to 140' },
                eqLow: { type: 'number', description: '-6 to 6 dB (100Hz warmth)' },
                eqMud: { type: 'number', description: '-8 to 4 dB (280Hz mud cut)' },
                eqMid: { type: 'number', description: '-5 to 5 dB (1kHz body)' },
                eqPresence: { type: 'number', description: '-4 to 7 dB (3.5kHz clarity)' },
                eqAir: { type: 'number', description: '-4 to 8 dB (10kHz air/sheen)' },
                compressor: { type: 'number', description: '0 to 100' },
                warmth: { type: 'number', description: '0 to 100' },
                deEsser: { type: 'number', description: '0 to 100' },
                noiseGate: { type: 'number', description: '0 to 100' },
                autoTuneStrength: { type: 'number', description: '0 to 100' },
                autoTuneSpeed: { type: 'number', description: '0 to 100' },
                pitchShift: { type: 'integer', description: '-12 to 12 semitones' },
                formantShift: { type: 'number', description: '-100 to 100' },
                harmonyMode: {
                  type: 'string',
                  description:
                    'One of off, third, fifth, octave, male_backing, female_backing, duet_mf, choir',
                },
                harmonyMix: { type: 'number', description: '0 to 100' },
                reverbType: {
                  type: 'string',
                  description: 'One of room, hall, plate, cathedral',
                },
                reverbMix: { type: 'number', description: '0 to 100' },
                delayMix: { type: 'number', description: '0 to 100' },
              },
              required: [
                'eqLow',
                'eqMud',
                'eqPresence',
                'eqAir',
                'compressor',
                'autoTuneStrength',
                'reverbMix',
                'delayMix',
              ],
            },
            coachingTips: {
              type: 'array',
              items: { type: 'string' },
              description: '3 actionable Persian singing tips tailored to the stats/goal',
            },
          },
          required: ['presetLabel', 'summary', 'settings', 'coachingTips'],
        },
      },
    });

    const parsed = safeParseJson(interaction.output_text, 'پاسخ معتبری از هوش مصنوعی برای تنظیم صدا دریافت نشد.');
    res.json(parsed);
  } catch (err) {
    const info = extractApiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Rayan Stereo studio server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
