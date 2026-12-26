/**
 * Lightweight Web Speech API wrapper with a cooldown timer so coaching cues
 * stay calm and never spam the user.
 */

export interface SpeakOptions {
  muted?: boolean;
  /** Minimum delay (ms) between automatic cues (default: 4000ms). */
  cooldownMs?: number;
  /** Set true for phase transitions / rep completions that should override the cooldown. */
  priority?: boolean;
  rate?: number;
  pitch?: number;
}

const DEFAULT_COOLDOWN_MS = 4000;

let lastSpokenAt = 0;
let lastSpokenText = "";

export function isSpeechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function cancelSpeech(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore browser speech synthesis cancellation errors.
  }
}

export function speakCue(text: string, options: SpeakOptions = {}): boolean {
  const {
    muted = false,
    cooldownMs = DEFAULT_COOLDOWN_MS,
    priority = false,
    rate = 0.95,
    pitch = 1.0,
  } = options;

  if (muted || !isSpeechSupported() || !text.trim()) {
    return false;
  }

  const now = Date.now();
  const isDuplicateWithinWindow =
    text === lastSpokenText && now - lastSpokenAt < cooldownMs * 1.5;

  if (!priority && (now - lastSpokenAt < cooldownMs || isDuplicateWithinWindow)) {
    return false;
  }

  try {
    if (priority) {
      window.speechSynthesis.cancel();
    } else if (window.speechSynthesis.speaking) {
      return false;
    }

    const utterance = new SpeechSynthesisUtterance(text.trim());
    utterance.rate = rate;
    utterance.pitch = pitch;
    utterance.lang = "en-US";
    window.speechSynthesis.speak(utterance);

    lastSpokenAt = now;
    lastSpokenText = text;
    return true;
  } catch {
    return false;
  }
}

export function resetSpeechCooldown(): void {
  lastSpokenAt = 0;
  lastSpokenText = "";
}
