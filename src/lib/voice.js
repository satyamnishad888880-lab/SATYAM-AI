export const VOICE_PROFILES = [
  { id: "auto", label: "1 · SATYAM Auto", lang: null },
  { id: "hindi", label: "2 · Hindi — India", lang: "hi-IN" },
  { id: "english-india", label: "3 · English — India", lang: "en-IN" },
  { id: "english-us", label: "4 · English — US", lang: "en-US" },
  { id: "english-uk", label: "5 · English — UK", lang: "en-GB" },
  { id: "gujarati", label: "6 · Gujarati", lang: "gu-IN" },
  { id: "bengali", label: "7 · Bengali", lang: "bn-IN" }
];

export function createSpeechRecognition({ onText, onState, onError, language = "hi-IN" }) {
  const SpeechRecognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    onError?.("Speech recognition is not supported in this browser.");
    return null;
  }
  const recognition = new SpeechRecognition();
  recognition.lang = language;
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.onstart = () => onState?.(true);
  recognition.onend = () => onState?.(false);
  recognition.onerror = (event) => {
    onState?.(false);
    onError?.(event.error === "not-allowed" ? "Microphone permission was denied." : "Voice input stopped. Please try again.");
  };
  recognition.onresult = (event) => {
    const result = event.results[event.results.length - 1];
    if (result?.isFinal) onText?.(result[0]?.transcript || "");
  };
  return recognition;
}

export function speakText(text, { language, voiceProfile = "auto", onEnd } = {}) {
  if (!("speechSynthesis" in globalThis) || !text) return false;
  globalThis.speechSynthesis.cancel();
  const profile = VOICE_PROFILES.find(item => item.id === voiceProfile) || VOICE_PROFILES[0];
  const targetLanguage = language || profile.lang || globalThis.navigator?.language || "en-US";
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = targetLanguage;
  const voices = globalThis.speechSynthesis.getVoices?.() || [];
  const matchingVoice = voices.find(item => item.lang?.toLowerCase() === targetLanguage.toLowerCase())
    || voices.find(item => item.lang?.toLowerCase().startsWith(targetLanguage.slice(0, 2).toLowerCase()));
  if (matchingVoice) utterance.voice = matchingVoice;
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();
  globalThis.speechSynthesis.speak(utterance);
  return true;
}
