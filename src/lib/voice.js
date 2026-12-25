export const VOICE_PROFILES = [
  { id: "auto", label: "SATYAM Auto", lang: null, vibe: "Natural · follows device language" },
  { id: "hindi", label: "Hindi — India", lang: "hi-IN", vibe: "Warm · familiar" },
  { id: "english-india", label: "English — India", lang: "en-IN", vibe: "Clear · conversational" },
  { id: "english-us", label: "English — US", lang: "en-US", vibe: "Bright · neutral" },
  { id: "english-uk", label: "English — UK", lang: "en-GB", vibe: "Measured · polished" },
  { id: "gujarati", label: "Gujarati", lang: "gu-IN", vibe: "Regional · friendly" },
  { id: "bengali", label: "Bengali", lang: "bn-IN", vibe: "Expressive · soft" }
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
