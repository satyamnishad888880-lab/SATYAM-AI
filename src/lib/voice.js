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

export function speakText(text, { language = "hi-IN", onEnd } = {}) {
  if (!("speechSynthesis" in globalThis) || !text) return false;
  globalThis.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = language;
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();
  globalThis.speechSynthesis.speak(utterance);
  return true;
}
