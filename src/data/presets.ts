import type {
  LyricPreset,
  MasteringSettings,
  MixerSettings,
  MusicArrangement,
  VocalSettings,
  VoiceProfilePreset,
} from '../types/studio';

export const DEFAULT_VOCAL_SETTINGS: VocalSettings = {
  profileId: 'pop_glow',
  highPassHz: 95,
  noiseGate: 28,
  eqLow: 1.5,
  eqMud: -3.0,
  eqMid: 0.5,
  eqPresence: 3.5,
  eqAir: 4.0,
  compressor: 58,
  deEsser: 42,
  warmth: 24,
  autoTuneEnabled: true,
  autoTuneStrength: 78,
  autoTuneSpeed: 65,
  pitchShift: 0,
  formantShift: 0,
  harmonyMode: 'off',
  harmonyMix: 38,
  harmonyVoices: {
    femaleBacking: false,
    femaleLevel: 52,
    femalePan: -0.45,
    maleBacking: false,
    maleLevel: 48,
    malePan: 0.45,
    stereoSpread: 70,
    doubleTrack: false,
  },
  reverbType: 'plate',
  reverbMix: 28,
  reverbDecay: 1.9,
  delayMix: 16,
  delayFeedback: 26,
  delayDivision: '1/8d',
};

export const DEFAULT_MIXER_SETTINGS: MixerSettings = {
  vocalGain: 1.05,
  vocalPan: 0,
  vocalMute: false,
  vocalSolo: false,
  harmonyGain: 0.72,
  harmonyPan: 0.12,
  harmonyMute: false,
  harmonySolo: false,
  musicGain: 0.78,
  musicPan: 0,
  musicMute: false,
  musicSolo: false,
  vocalPocketCarve: true,
};

export const DEFAULT_MASTERING_SETTINGS: MasteringSettings = {
  enabled: true,
  target: 'streaming',
  stereoWidth: 112,
  tilt: 'balanced',
  limiterDrive: 35,
};

export const VOICE_PROFILE_PRESETS: VoiceProfilePreset[] = [
  {
    id: 'pop_glow',
    title: 'خواننده پاپ استودیویی',
    subtitle: 'شفاف، کوک دقیق، گرم و آماده انتشار',
    category: 'polish',
    patch: {
      highPassHz: 95,
      noiseGate: 30,
      eqLow: 1.5,
      eqMud: -3.2,
      eqMid: 0.5,
      eqPresence: 3.8,
      eqAir: 4.5,
      compressor: 62,
      deEsser: 45,
      warmth: 26,
      autoTuneEnabled: true,
      autoTuneStrength: 82,
      autoTuneSpeed: 70,
      pitchShift: 0,
      formantShift: 0,
      harmonyMode: 'off',
      reverbType: 'plate',
      reverbMix: 28,
      reverbDecay: 1.9,
      delayMix: 18,
      delayFeedback: 26,
    },
  },
  {
    id: 'natural_studio',
    title: 'طبیعی و دلنشین',
    subtitle: 'اصلاح نرم و حفظ حس واقعی صدای شما',
    category: 'polish',
    patch: {
      highPassHz: 85,
      noiseGate: 20,
      eqLow: 1.0,
      eqMud: -2.0,
      eqMid: 0.2,
      eqPresence: 2.2,
      eqAir: 2.5,
      compressor: 42,
      deEsser: 30,
      warmth: 18,
      autoTuneEnabled: true,
      autoTuneStrength: 45,
      autoTuneSpeed: 40,
      pitchShift: 0,
      formantShift: 0,
      harmonyMode: 'off',
      reverbType: 'room',
      reverbMix: 18,
      reverbDecay: 1.3,
      delayMix: 8,
      delayFeedback: 18,
    },
  },
  {
    id: 'male_warm',
    title: 'صدای مردانه گرم',
    subtitle: 'حجم‌دهی بم و مخملی برای طنین مردانه',
    category: 'gender',
    patch: {
      highPassHz: 75,
      eqLow: 3.8,
      eqMud: -1.8,
      eqMid: 1.2,
      eqPresence: 2.0,
      eqAir: 1.2,
      compressor: 60,
      warmth: 44,
      pitchShift: -3,
      formantShift: -55,
      autoTuneEnabled: true,
      autoTuneStrength: 70,
      reverbType: 'hall',
      reverbMix: 26,
      delayMix: 14,
    },
  },
  {
    id: 'male_deep',
    title: 'مردانه بم و عمیق',
    subtitle: 'صدای سنگین و سینمایی (اکتاو پایین‌تر)',
    category: 'gender',
    patch: {
      highPassHz: 70,
      eqLow: 5.0,
      eqMud: -2.5,
      eqMid: 1.0,
      eqPresence: 2.4,
      eqAir: 0.5,
      compressor: 66,
      warmth: 52,
      pitchShift: -5,
      formantShift: -82,
      autoTuneEnabled: true,
      autoTuneStrength: 68,
      reverbType: 'hall',
      reverbMix: 30,
      delayMix: 16,
    },
  },
  {
    id: 'female_soft',
    title: 'صدای زنانه لطیف',
    subtitle: 'نرم، هوا‌دار و روشن با تن لطیف',
    category: 'gender',
    patch: {
      highPassHz: 125,
      eqLow: -2.5,
      eqMud: -4.0,
      eqMid: 0.8,
      eqPresence: 3.5,
      eqAir: 5.5,
      compressor: 54,
      deEsser: 48,
      warmth: 16,
      pitchShift: 4,
      formantShift: 62,
      autoTuneEnabled: true,
      autoTuneStrength: 74,
      reverbType: 'plate',
      reverbMix: 32,
      delayMix: 18,
    },
  },
  {
    id: 'female_bright',
    title: 'زنانه درخشان و پاپ',
    subtitle: 'درخشش بالا، شفافیت کریستالی و انرژی پاپ',
    category: 'gender',
    patch: {
      highPassHz: 135,
      eqLow: -3.2,
      eqMud: -4.5,
      eqMid: 1.0,
      eqPresence: 4.5,
      eqAir: 6.2,
      compressor: 64,
      deEsser: 52,
      warmth: 20,
      pitchShift: 6,
      formantShift: 84,
      autoTuneEnabled: true,
      autoTuneStrength: 80,
      reverbType: 'plate',
      reverbMix: 30,
      delayMix: 20,
    },
  },
  {
    id: 'duet_harmony',
    title: 'همخوانی و دوصدایی',
    subtitle: 'ساخت خودکار هارمونی سوم و پنجم همراه صدای شما',
    category: 'style',
    patch: {
      highPassHz: 95,
      eqLow: 1.2,
      eqMud: -2.8,
      eqMid: 0.4,
      eqPresence: 3.2,
      eqAir: 4.2,
      compressor: 62,
      warmth: 22,
      autoTuneEnabled: true,
      autoTuneStrength: 86,
      autoTuneSpeed: 76,
      pitchShift: 0,
      formantShift: 0,
      harmonyMode: 'choir',
      harmonyMix: 46,
      reverbType: 'hall',
      reverbMix: 36,
      delayMix: 20,
    },
  },
  {
    id: 'traditional_persian',
    title: 'سنتی و طنین‌دار',
    subtitle: 'ریورب سالنی عمیق و گرم برای تحریر و آواز',
    category: 'style',
    patch: {
      highPassHz: 85,
      eqLow: 2.0,
      eqMud: -2.2,
      eqMid: 1.8,
      eqPresence: 2.6,
      eqAir: 3.2,
      compressor: 48,
      warmth: 36,
      autoTuneEnabled: true,
      autoTuneStrength: 35,
      autoTuneSpeed: 28,
      pitchShift: 0,
      formantShift: 0,
      harmonyMode: 'off',
      reverbType: 'cathedral',
      reverbMix: 44,
      reverbDecay: 3.2,
      delayMix: 22,
      delayFeedback: 32,
    },
  },
  {
    id: 'radio_rap',
    title: 'رپ و ترپ مدرن',
    subtitle: 'اتوتیون پرقدرت، کوبنده و صدای نزدیک به میکروفون',
    category: 'style',
    patch: {
      highPassHz: 105,
      noiseGate: 38,
      eqLow: 1.8,
      eqMud: -4.2,
      eqMid: 1.0,
      eqPresence: 4.8,
      eqAir: 4.0,
      compressor: 78,
      deEsser: 56,
      warmth: 40,
      autoTuneEnabled: true,
      autoTuneStrength: 96,
      autoTuneSpeed: 92,
      pitchShift: 0,
      formantShift: 0,
      harmonyMode: 'octave',
      harmonyMix: 24,
      reverbType: 'room',
      reverbMix: 16,
      delayMix: 14,
    },
  },
];

export const LYRIC_PRESETS: LyricPreset[] = [
  {
    id: 'night-light',
    title: 'چراغ‌های شب',
    genre: 'پاپ احساسی',
    mood: 'عاشقانه',
    bpm: 96,
    key: 'A',
    scale: 'minor',
    lyrics: `[بند اول]
توی خیابونای خیسِ این شهرِ خاموش
هنوز عطرِ خنده‌هات میاد توی گوش
سایه‌ها بلند می‌شن رو دیوارِ سرد
دلم باز بهونهٔ تو رو کرده مرد

[ترجیع‌بند]
بیا امشب ستاره‌ها رو بشماریم باز
با همین صدای خسته، با همین آواز
اگه دنیا دور باشه از خونهٔ ما
نورِ چشمات برام می‌سازه فردا

[بند دوم]
پنجره بازه و باد می‌وزه آروم
یه آهنگِ قدیمی می‌مونه تموم
نه من از تو می‌گذرم، نه شب از ماه
بیا دستامو بگیر تو این نیمه‌راه

[ترجیع‌بند]
بیا امشب ستاره‌ها رو بشماریم باز
با همین صدای خسته، با همین آواز
اگه دنیا دور باشه از خونهٔ ما
نورِ چشمات برام می‌سازه فردا`,
  },
  {
    id: 'shadi-68',
    title: 'بهار و خنده',
    genre: '۶/۸ شاد',
    mood: 'پرانرژی',
    bpm: 128,
    key: 'G',
    scale: 'major',
    lyrics: `[بند اول]
امشب هوا چه خوبه، دل‌ها همه جوونه
هر گوشهٔ خیابون، ساز و دف و ترونه
غم‌ها رو دور بریزیم، تا صبح بزنیم لبخند
بذار تموم دنیا، از شادی‌مون بگن چند

[ترجیع‌بند]
بیا وسط که امشب، شبِ رقص و آوازیه
دلِ من با تو بودن، قشنگ‌ترین بازیه
دست بزن و بخون با من، نذار تموم شه این شب
بهار اومده خونه، لبخند نشست رو هر لب

[بند دوم]
ستاره‌ها می‌رقصن، بالا سرِ خیابون
هیچ ابری نیست تو آسمون، تموم شده زمستون
با یه نفسِ تازه، شروع کن این صدا رو
بذار همه بشنون، این حسِ بی‌ریا رو

[ترجیع‌بند]
بیا وسط که امشب، شبِ رقص و آوازیه
دلِ من با تو بودن، قشنگ‌ترین بازیه`,
  },
  {
    id: 'homayun-echo',
    title: 'پژواکِ باران',
    genre: 'سنتی تلفیقی',
    mood: 'عارفانه و آرام',
    bpm: 78,
    key: 'D',
    scale: 'phrygian_dominant',
    lyrics: `[مقدمه]
باز باران می‌چکد آرام بر ایوانِ دل
می‌شود روشن چراغِ یاد در پایانِ دل

[بند اول]
در سکوتِ شب صدایی نرم و دورم می‌کند
عطرِ یاسِ خاطراتت بی‌حضورم می‌کند
ای رفیقِ لحظه‌های بی‌قرار و بی‌صدا
تاکه باشی می‌تپد جان در غرورم بارها

[ترجیع‌بند]
ای جانِ جان، آوایِ من، همراهِ راهِ دورِ من
با تو شکوفا می‌شود، این باغِ بی‌صبورِ من
سر می‌کشم از جامِ عشق، آوازِ بی‌پایانِ تو
تا زنده باشد نامِ من، در سایهٔ پیمانِ تو`,
  },
  {
    id: 'new-dawn',
    title: 'شروعِ دوباره',
    genre: 'انگیزشی پاپ-راک',
    mood: 'امیدوار',
    bpm: 112,
    key: 'C',
    scale: 'major',
    lyrics: `[بند اول]
یه روزایی هست که راه، تاریک و سخته
اما ریشهٔ امید، تو خاکِ این درخته
اگه افتادی زمین، دوباره پاشو بخون
فردا مالِ توئه، بزن به دلِ آسمون

[ترجیع‌بند]
بلند شو، بخون با من، نترس از باد و بارون
صدای قلبِ تو، می‌ارزه به هزار قانون
یه شروعِ تازه اینجاست، درست همین ثانیه
این قصهٔ توئه، هنوز اولِ بازیه`,
  },
];

export const MUSIC_PRESETS: MusicArrangement[] = [
  {
    id: 'pop-modern',
    name: 'پاپ مدرن احساسی',
    genre: 'پاپ مدرن',
    mood: 'احساسی',
    bpm: 96,
    key: 'A',
    scale: 'minor',
    meter: '4/4',
    chordDegrees: [0, 5, 2, 6],
    drums: {
      kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hihat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1],
      perc: [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0],
    },
    chordsMuted: false,
    bassMuted: false,
    arpMuted: false,
    drumsMuted: false,
    sourceMode: 'synth',
    uploadedFileName: null,
    uploadStartOffset: 0,
    notes: 'کوردهای باز و ریتم ملایم، فضای ایده‌آل برای خوانندگی پاپ احساسی.',
  },
  {
    id: 'persian-68',
    name: '۶/۸ شاد ایرانی',
    genre: '۶/۸ شاد',
    mood: 'پرانرژی',
    bpm: 128,
    key: 'G',
    scale: 'major',
    meter: '6/8',
    chordDegrees: [0, 3, 4, 0],
    drums: {
      kick: [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0],
      snare: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
      hihat: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      perc: [0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0],
    },
    chordsMuted: false,
    bassMuted: false,
    arpMuted: false,
    drumsMuted: false,
    sourceMode: 'synth',
    uploadedFileName: null,
    uploadStartOffset: 0,
    notes: 'ریتم شاد و ضربی با حس تمبک و پرکاشن، آماده برای آهنگ‌های جشن و مهمانی.',
  },
  {
    id: 'rnb-velvet',
    name: 'آراندبی مخملی',
    genre: 'آراندبی',
    mood: 'آرام و عاشقانه',
    bpm: 84,
    key: 'F',
    scale: 'minor',
    meter: '4/4',
    chordDegrees: [0, 3, 5, 4],
    drums: {
      kick: [1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hihat: [1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0],
      perc: [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0],
    },
    chordsMuted: false,
    bassMuted: false,
    arpMuted: false,
    drumsMuted: false,
    sourceMode: 'synth',
    uploadedFileName: null,
    uploadStartOffset: 0,
    notes: 'فضای گرم و نیمه‌شب با بیس عمیق برای صداهای احساسی و نرم.',
  },
  {
    id: 'persian-fusion',
    name: 'همایون الکترونیک',
    genre: 'سنتی تلفیقی',
    mood: 'عارفانه',
    bpm: 78,
    key: 'D',
    scale: 'phrygian_dominant',
    meter: '4/4',
    chordDegrees: [0, 1, 0, 6],
    drums: {
      kick: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      snare: [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
      hihat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
      perc: [1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0],
    },
    chordsMuted: false,
    bassMuted: false,
    arpMuted: false,
    drumsMuted: false,
    sourceMode: 'synth',
    uploadedFileName: null,
    uploadStartOffset: 0,
    notes: 'پدهای طولانی و پرکاشن ظریف در گام همایون، فوق‌العاده برای آواز و تحریر.',
  },
  {
    id: 'trap-hiphop',
    name: 'رپ / ترپ مدرن',
    genre: 'هیپ‌هاپ',
    mood: 'کوبنده',
    bpm: 132,
    key: 'C#',
    scale: 'minor',
    meter: '4/4',
    chordDegrees: [0, 5, 4, 0],
    drums: {
      kick: [1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0],
      snare: [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
      hihat: [1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 1],
      perc: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    },
    chordsMuted: false,
    bassMuted: false,
    arpMuted: true,
    drumsMuted: false,
    sourceMode: 'synth',
    uploadedFileName: null,
    uploadStartOffset: 0,
    notes: 'های‌هت‌های سریع و کیک کوبنده با بیس تاریک برای رپ و وکال اتوتیون.',
  },
  {
    id: 'pop-rock',
    name: 'پاپ راک انگیزشی',
    genre: 'راک',
    mood: 'امیدوار',
    bpm: 112,
    key: 'C',
    scale: 'major',
    meter: '4/4',
    chordDegrees: [0, 4, 5, 3],
    drums: {
      kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hihat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
      perc: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0],
    },
    chordsMuted: false,
    bassMuted: false,
    arpMuted: false,
    drumsMuted: false,
    sourceMode: 'synth',
    uploadedFileName: null,
    uploadStartOffset: 0,
    notes: 'آکوردهای درخشان و ریتم پیش‌رونده برای ترانه‌های حماسی و امیدوارانه.',
  },
];
