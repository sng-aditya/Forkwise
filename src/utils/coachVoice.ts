export type VoiceGender = 'female' | 'male';

export interface VoicePair {
  female: SpeechSynthesisVoice | null;
  male: SpeechSynthesisVoice | null;
}

export interface CoachVoiceOptions {
  muted?: boolean;
  speed?: number;
  pitch?: number;
  voiceURI?: string | null;
  gender?: VoiceGender;
}

export interface CoachVoiceState {
  supported: boolean;
  muted: boolean;
  speed: number;
  pitch: number;
  voiceURI: string | null;
  gender: VoiceGender;
  activated: boolean;
}

export interface CoachVoiceController {
  isSupported: () => boolean;
  getState: () => CoachVoiceState;
  setMuted: (muted: boolean) => void;
  setSpeed: (speed: number) => void;
  setVoiceURI: (uri: string | null) => void;
  setGender: (gender: VoiceGender) => void;
  activate: () => void;
  speak: (text: string, options?: { userInitiated?: boolean }) => boolean;
  stop: () => void;
  pause: () => void;
  resume: () => void;
  dispose: () => void;
}

export const MIN_VOICE_SPEED = 0.75;
export const MAX_VOICE_SPEED = 1.5;
export const DEFAULT_VOICE_SPEED = 0.94;
export const DEFAULT_VOICE_PITCH = 0.98;
export const DEFAULT_VOICE_GENDER: VoiceGender = 'female';

const PREFERRED_FEMALE_VOICE_NAMES: readonly string[] = [
  'Microsoft Aria Online (Natural)',
  'Microsoft Ava Online (Natural)',
  'Microsoft Emma Online (Natural)',
  'Microsoft Jenny Online (Natural)',
  'Microsoft Libby Online (Natural)',
  'Microsoft Sonia Online (Natural)',
  'Microsoft Neerja Online (Natural)',
  'Google UK English Female',
  'Samantha',
  'Karen',
  'Moira',
  'Serena',
  'Victoria',
  'Google US English',
  'Zira',
];

const PREFERRED_MALE_VOICE_NAMES: readonly string[] = [
  'Microsoft Andrew Online (Natural)',
  'Microsoft Brian Online (Natural)',
  'Microsoft Guy Online (Natural)',
  'Microsoft Ryan Online (Natural)',
  'Microsoft Davis Online (Natural)',
  'Microsoft Christopher Online (Natural)',
  'Microsoft Eric Online (Natural)',
  'Microsoft Steffan Online (Natural)',
  'Microsoft Prabhat Online (Natural)',
  'Google UK English Male',
  'Daniel',
  'Alex',
  'Oliver',
  'Arthur',
  'George',
  'David',
  'Mark',
  'Ravi',
];

const PREFERRED_VOICE_NAMES: readonly string[] = [
  ...PREFERRED_FEMALE_VOICE_NAMES.slice(0, 10),
  ...PREFERRED_MALE_VOICE_NAMES.slice(0, 1),
  'Daniel',
];

const FEMALE_NAME_HINTS: readonly string[] = [
  'aria',
  'jenny',
  'libby',
  'sonia',
  'samantha',
  'karen',
  'moira',
  'serena',
  'victoria',
  'zira',
  'emma',
  'ava',
  'hazel',
  'susan',
  'fiona',
  'tessa',
  'kate',
  'allison',
  'clara',
  'female',
  'woman',
];

const MALE_NAME_HINTS: readonly string[] = [
  'guy',
  'ryan',
  'davis',
  'brian',
  'daniel',
  'alex',
  'oliver',
  'arthur',
  'david',
  'mark',
  'andrew',
  'christopher',
  'eric',
  'roger',
  'steffan',
  'george',
  'james',
  'tom',
  'aaron',
  'fred',
  'william',
  'liam',
  'connor',
  'nathan',
  'sean',
  'ravi',
  'prabhat',
  'male',
  'man',
];

const AVOID_VOICE_KEYWORDS = ['espeak', 'robot', 'novelty', 'whisper', 'zarvox', 'trinoids', 'bells', 'boing'];

export function clampVoiceSpeed(speed: number): number {
  if (!Number.isFinite(speed)) return 1.0;
  return Math.max(MIN_VOICE_SPEED, Math.min(MAX_VOICE_SPEED, speed));
}

function clampVoicePitch(pitch: number): number {
  if (!Number.isFinite(pitch)) return DEFAULT_VOICE_PITCH;
  return Math.max(0.5, Math.min(1.5, pitch));
}

function getSpeechSynthesis(): SpeechSynthesis | null {
  if (typeof window === 'undefined') return null;
  if (!('speechSynthesis' in window) || !window.speechSynthesis) return null;
  if (typeof SpeechSynthesisUtterance === 'undefined') return null;
  return window.speechSynthesis;
}

function isEnglishVoice(voice: SpeechSynthesisVoice): boolean {
  const lang = (voice.lang || '').toLowerCase();
  return lang === 'en' || lang.startsWith('en-') || lang.startsWith('en_');
}

function scorePreferredList(lowerName: string, preferredList: readonly string[]): number {
  let score = 0;
  for (let i = 0; i < preferredList.length; i += 1) {
    const preferred = preferredList[i].toLowerCase();
    if (lowerName === preferred) {
      score = Math.max(score, 1000 - i * 15);
      break;
    }
    if (lowerName.includes(preferred)) {
      score = Math.max(score, 900 - i * 15);
      break;
    }
  }
  return score;
}

function matchesAnyWord(lowerName: string, words: readonly string[]): boolean {
  const tokens = lowerName.split(/[^a-z]+/).filter(Boolean);
  for (const word of words) {
    if (tokens.includes(word)) return true;
  }
  return false;
}

function detectVoiceGender(voice: SpeechSynthesisVoice): VoiceGender | null {
  const lowerName = (voice.name || '').trim().toLowerCase();
  if (!lowerName) return null;

  // Check explicit labels first ('female' must be checked before 'male').
  if (matchesAnyWord(lowerName, ['female', 'woman'])) return 'female';
  if (matchesAnyWord(lowerName, ['male', 'man'])) return 'male';

  if (lowerName.includes('google us english')) return 'female';

  const femaleHit = matchesAnyWord(lowerName, FEMALE_NAME_HINTS);
  const maleHit = matchesAnyWord(lowerName, MALE_NAME_HINTS);
  if (femaleHit && !maleHit) return 'female';
  if (maleHit && !femaleHit) return 'male';

  return null;
}

function scoreVoice(voice: SpeechSynthesisVoice, preferredList: readonly string[] = PREFERRED_VOICE_NAMES): number {
  const name = (voice.name || '').trim();
  const lowerName = name.toLowerCase();
  const lang = (voice.lang || '').toLowerCase();

  if (!isEnglishVoice(voice)) {
    return -1000;
  }

  let score = scorePreferredList(lowerName, preferredList);

  // Bonus for neural / natural / online voices not explicitly listed
  if (lowerName.includes('online') && lowerName.includes('natural')) {
    score = Math.max(score, 760);
  } else if (lowerName.includes('natural') || lowerName.includes('neural')) {
    score = Math.max(score, 700);
  } else if (lowerName.includes('enhanced') || lowerName.includes('premium')) {
    score = Math.max(score, 620);
  } else if (lowerName.includes('google') && isEnglishVoice(voice)) {
    score = Math.max(score, 580);
  } else if (score === 0) {
    score = 100;
  }

  // Mild preference for standard US/UK English accents
  if (lang === 'en-us' || lang === 'en-gb' || lang.startsWith('en-us') || lang.startsWith('en-gb')) {
    score += 10;
  }

  // Penalize robotic/novelty voices
  if (AVOID_VOICE_KEYWORDS.some((kw) => lowerName.includes(kw))) {
    score -= 250;
  }

  return score;
}

function pickBestMatching(
  voices: SpeechSynthesisVoice[],
  preferredList: readonly string[],
  predicate?: (voice: SpeechSynthesisVoice) => boolean,
): SpeechSynthesisVoice | null {
  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -Infinity;

  for (const voice of voices) {
    if (!voice || !isEnglishVoice(voice)) continue;
    if (predicate && !predicate(voice)) continue;
    const s = scoreVoice(voice, preferredList);
    if (s > bestScore) {
      bestScore = s;
      best = voice;
    }
  }

  return best;
}

/**
 * Picks the #1 most natural English female voice and #1 most natural English male voice.
 * Gracefully falls back to the best available English voice if only one gender is installed.
 */
export function pickVoicePair(voices?: SpeechSynthesisVoice[]): VoicePair {
  const source = Array.isArray(voices) ? voices : listAvailableVoices();
  if (source.length === 0) {
    return { female: null, male: null };
  }

  const englishVoices = source.filter((v) => v && isEnglishVoice(v));
  if (englishVoices.length === 0) {
    return { female: null, male: null };
  }

  const directFemale = pickBestMatching(
    englishVoices,
    PREFERRED_FEMALE_VOICE_NAMES,
    (v) => detectVoiceGender(v) === 'female',
  );
  const directMale = pickBestMatching(
    englishVoices,
    PREFERRED_MALE_VOICE_NAMES,
    (v) => detectVoiceGender(v) === 'male',
  );

  const fallbackAny = pickBestVoice(englishVoices);

  const female =
    directFemale ??
    pickBestMatching(englishVoices, PREFERRED_FEMALE_VOICE_NAMES, (v) => v !== directMale) ??
    fallbackAny;

  const male =
    directMale ??
    pickBestMatching(englishVoices, PREFERRED_MALE_VOICE_NAMES, (v) => v !== female) ??
    fallbackAny;

  return { female, male };
}

/**
 * Returns available Web Speech API voices (English prioritized and sorted best-first),
 * or an empty array when running in SSR/Node or unsupported browsers.
 */
export function listAvailableVoices(): SpeechSynthesisVoice[] {
  const synth = getSpeechSynthesis();
  if (!synth || typeof synth.getVoices !== 'function') return [];

  let voices: SpeechSynthesisVoice[] = [];
  try {
    voices = synth.getVoices() || [];
  } catch {
    return [];
  }

  if (voices.length === 0) return [];

  const englishVoices = voices.filter(isEnglishVoice);
  const pool = englishVoices.length > 0 ? englishVoices : voices;

  return [...pool].sort((a, b) => scoreVoice(b) - scoreVoice(a));
}

/**
 * Picks the smoothest, most natural-sounding English voice from the supplied list.
 * Returns null if no English voice is available.
 */
export function pickBestVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!Array.isArray(voices) || voices.length === 0) return null;

  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -Infinity;

  for (const voice of voices) {
    if (!voice || !isEnglishVoice(voice)) continue;
    const s = scoreVoice(voice);
    if (s > bestScore) {
      bestScore = s;
      best = voice;
    }
  }

  return best;
}

/**
 * Browser Web Speech API wrapper for Sage's optional voice commentary.
 * Starts speaking ONLY after explicit user action, respects mute, voiceURI,
 * and speed (0.75–1.5), and gracefully no-ops when unsupported or running in SSR/Node.
 */
export function createCoachVoice(initialOptions: CoachVoiceOptions = {}): CoachVoiceController {
  let muted = Boolean(initialOptions.muted);
  let speed = clampVoiceSpeed(initialOptions.speed ?? DEFAULT_VOICE_SPEED);
  const pitch = clampVoicePitch(initialOptions.pitch ?? DEFAULT_VOICE_PITCH);
  let voiceURI: string | null = initialOptions.voiceURI ?? null;
  let gender: VoiceGender = initialOptions.gender === 'male' ? 'male' : DEFAULT_VOICE_GENDER;
  let activated = false;
  let cachedVoices: SpeechSynthesisVoice[] = [];

  const refreshVoices = (): SpeechSynthesisVoice[] => {
    const next = listAvailableVoices();
    if (next.length > 0) {
      cachedVoices = next;
    }
    return cachedVoices;
  };

  // Subscribe to async voice loading (Chrome/Edge/Safari populate getVoices asynchronously).
  const synthAtInit = getSpeechSynthesis();
  let cleanupVoicesListener = () => {};
  if (synthAtInit) {
    refreshVoices();
    const handleVoicesChanged = () => {
      refreshVoices();
    };
    try {
      if (typeof synthAtInit.addEventListener === 'function') {
        synthAtInit.addEventListener('voiceschanged', handleVoicesChanged);
        cleanupVoicesListener = () => {
          try {
            synthAtInit.removeEventListener('voiceschanged', handleVoicesChanged);
          } catch {
            // Ignore listener cleanup errors in restricted browser contexts.
          }
        };
      } else {
        const previousHandler = synthAtInit.onvoiceschanged;
        const chainedHandler = function (this: SpeechSynthesis, event: Event) {
          handleVoicesChanged();
          if (typeof previousHandler === 'function') {
            previousHandler.call(this, event);
          }
        };
        synthAtInit.onvoiceschanged = chainedHandler;
        cleanupVoicesListener = () => {
          if (synthAtInit.onvoiceschanged === chainedHandler) {
            synthAtInit.onvoiceschanged = previousHandler;
          }
        };
      }
    } catch {
      // Ignore listener errors in restricted browser contexts.
    }
  }

  const resolveVoice = (): SpeechSynthesisVoice | null => {
    const voices = cachedVoices.length > 0 ? cachedVoices : refreshVoices();
    if (voices.length === 0) return null;
    if (voiceURI) {
      const exact = voices.find((v) => v.voiceURI === voiceURI);
      if (exact) return exact;
    }
    const pair = pickVoicePair(voices);
    return pair[gender] ?? pickBestVoice(voices);
  };

  const isSupported = () => getSpeechSynthesis() !== null;

  const stop = () => {
    const synth = getSpeechSynthesis();
    if (!synth) return;
    try {
      synth.cancel();
    } catch {
      // Ignore synthesis cancel errors in restricted browser contexts.
    }
  };

  const pause = () => {
    const synth = getSpeechSynthesis();
    if (!synth) return;
    try {
      synth.pause();
    } catch {
      // No-op when unsupported.
    }
  };

  const resume = () => {
    const synth = getSpeechSynthesis();
    if (!synth || muted || !activated) return;
    try {
      synth.resume();
    } catch {
      // No-op when unsupported.
    }
  };

  const setMuted = (nextMuted: boolean) => {
    muted = Boolean(nextMuted);
    if (muted) stop();
  };

  const setSpeed = (nextSpeed: number) => {
    speed = clampVoiceSpeed(nextSpeed);
  };

  const setVoiceURI = (uri: string | null) => {
    voiceURI = uri && uri.trim() ? uri : null;
  };

  const setGender = (nextGender: VoiceGender) => {
    gender = nextGender === 'male' ? 'male' : 'female';
    voiceURI = null;
  };

  const activate = () => {
    activated = true;
  };

  const speak = (text: string, options?: { userInitiated?: boolean }): boolean => {
    if (options?.userInitiated) {
      activated = true;
    }
    if (!activated || muted) return false;

    const trimmed = text.trim();
    if (!trimmed) return false;

    const synth = getSpeechSynthesis();
    if (!synth) return false;

    try {
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(trimmed);
      const selectedVoice = resolveVoice();
      if (selectedVoice) {
        utterance.voice = selectedVoice;
        utterance.lang = selectedVoice.lang || 'en-US';
      } else {
        utterance.lang = 'en-US';
      }
      utterance.rate = speed;
      utterance.pitch =
        options?.userInitiated || pitch === DEFAULT_VOICE_PITCH
          ? gender === 'male'
            ? 0.92
            : 1.01
          : pitch;
      synth.speak(utterance);
      return true;
    } catch {
      return false;
    }
  };

  const getState = (): CoachVoiceState => ({
    supported: isSupported(),
    muted,
    speed,
    pitch,
    voiceURI,
    gender,
    activated,
  });

  const dispose = () => {
    stop();
    cleanupVoicesListener();
  };

  return {
    isSupported,
    getState,
    setMuted,
    setSpeed,
    setVoiceURI,
    setGender,
    activate,
    speak,
    stop,
    pause,
    resume,
    dispose,
  };
}
