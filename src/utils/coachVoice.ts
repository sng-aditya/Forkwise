export interface CoachVoiceOptions {
  muted?: boolean;
  speed?: number;
}

export interface CoachVoiceState {
  supported: boolean;
  muted: boolean;
  speed: number;
  activated: boolean;
}

export interface CoachVoiceController {
  isSupported: () => boolean;
  getState: () => CoachVoiceState;
  setMuted: (muted: boolean) => void;
  setSpeed: (speed: number) => void;
  activate: () => void;
  speak: (text: string, options?: { userInitiated?: boolean }) => boolean;
  stop: () => void;
  pause: () => void;
  resume: () => void;
}

export const MIN_VOICE_SPEED = 0.75;
export const MAX_VOICE_SPEED = 1.5;

export function clampVoiceSpeed(speed: number): number {
  if (!Number.isFinite(speed)) return 1.0;
  return Math.max(MIN_VOICE_SPEED, Math.min(MAX_VOICE_SPEED, speed));
}

function getSpeechSynthesis(): SpeechSynthesis | null {
  if (typeof window === 'undefined') return null;
  if (!('speechSynthesis' in window) || !window.speechSynthesis) return null;
  if (typeof SpeechSynthesisUtterance === 'undefined') return null;
  return window.speechSynthesis;
}

/**
 * Browser Web Speech API wrapper for Sage's optional voice commentary.
 * Starts speaking ONLY after explicit user action, respects mute and speed (0.75–1.5),
 * and gracefully no-ops when unsupported or running in SSR/Node.
 */
export function createCoachVoice(initialOptions: CoachVoiceOptions = {}): CoachVoiceController {
  let muted = Boolean(initialOptions.muted);
  let speed = clampVoiceSpeed(initialOptions.speed ?? 1.0);
  let activated = false;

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
      utterance.rate = speed;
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
    activated,
  });

  return {
    isSupported,
    getState,
    setMuted,
    setSpeed,
    activate,
    speak,
    stop,
    pause,
    resume,
  };
}
