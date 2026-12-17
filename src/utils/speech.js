/**
 * Progressive-enhancement Web Speech API helpers (voice input & read-aloud)
 * Critical workflows never depend on browser speech availability.
 */

export const SUPPORTED_SPEECH_LANGUAGES = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-IN', label: 'English (India)' },
  { code: 'hi-IN', label: 'Hindi (हिन्दी)' },
  { code: 'ta-IN', label: 'Tamil (தமிழ்)' },
  { code: 'te-IN', label: 'Telugu (తెలుగు)' },
  { code: 'bn-IN', label: 'Bengali (বাংলা)' },
  { code: 'es-ES', label: 'Spanish (Español)' },
  { code: 'fr-FR', label: 'French (Français)' }
];

export function isSpeechRecognitionSupported() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function isSpeechSynthesisSupported() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined');
}

export function startSpeechRecognition({
  lang = 'en-US',
  continuous = false,
  onTranscript,
  onError,
  onEnd
} = {}) {
  if (!isSpeechRecognitionSupported()) {
    onError?.('Voice input is not supported in this browser. Please type your text instead.');
    return null;
  }

  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const recognition = new Recognition();
  recognition.lang = lang;
  recognition.continuous = continuous;
  recognition.interimResults = true;

  let committed = '';

  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const piece = event.results[i][0]?.transcript || '';
      if (event.results[i].isFinal) {
        committed += (committed ? ' ' : '') + piece.trim();
      } else {
        interim += piece;
      }
    }
    const combined = [committed, interim.trim()].filter(Boolean).join(' ');
    onTranscript?.(combined, committed);
  };

  recognition.onerror = (event) => {
    const code = event?.error || 'speech_error';
    const message =
      code === 'not-allowed'
        ? 'Microphone permission denied. Please type your question or enable mic access.'
        : 'Voice recognition could not hear speech clearly. You can type instead.';
    onError?.(message);
  };

  recognition.onend = () => {
    onEnd?.();
  };

  recognition.start();
  return recognition;
}

export function speakText(text, { lang = 'en-US', onEnd } = {}) {
  if (!isSpeechSynthesisSupported() || !text) {
    onEnd?.();
    return false;
  }
  window.speechSynthesis.cancel();
  const clean = String(text)
    .replace(/\*\*/g, '')
    .replace(/[`#]/g, '')
    .replace(/\n+/g, '. ');
  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.lang = lang;
  utterance.rate = 0.95;
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();
  window.speechSynthesis.speak(utterance);
  return true;
}

export function stopSpeaking() {
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.cancel();
  }
}
