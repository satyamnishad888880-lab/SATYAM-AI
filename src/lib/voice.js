import { Capacitor } from "@capacitor/core";
import { SpeechRecognition } from "@capacitor-community/speech-recognition";
import { TextToSpeech } from "@capacitor-community/text-to-speech";

export const VOICE_PROFILES=[
 {id:"auto",label:"SATYAM Auto",lang:"hi-IN",vibe:"Friendly installed voice for your language"},
 {id:"hindi",label:"Hindi — India",lang:"hi-IN",vibe:"Natural Hindi for everyday conversations"},
 {id:"hinglish",label:"Hinglish — India",lang:"en-IN",vibe:"Indian English for mixed Hindi and English"},
 {id:"english-india",label:"English — India",lang:"en-IN",vibe:"Friendly Indian English"},
 {id:"english-us",label:"English — US",lang:"en-US",vibe:"Clear American English"},
 {id:"english-uk",label:"English — UK",lang:"en-GB",vibe:"British English pronunciation"},
 {id:"gujarati",label:"Gujarati",lang:"gu-IN",vibe:"Gujarati language voice, if installed"},
 {id:"bengali",label:"Bengali",lang:"bn-IN",vibe:"Bengali language voice, if installed"}
];

export async function getDeviceVoices(){
 try{
  if(Capacitor.isNativePlatform()){const result=await TextToSpeech.getSupportedVoices();return (result.voices||[]).map((voice,index)=>({id:"device:"+index,label:voice.name||voice.lang,lang:voice.lang||"en-US",index,vibe:voice.localService?"On-device voice":"System voice"}));}
  const voices=globalThis.speechSynthesis?.getVoices?.()||[];
  return voices.map((voice,index)=>({id:"device:"+index,label:voice.name||voice.lang,lang:voice.lang||"en-US",index,vibe:voice.localService?"On-device voice":"System voice"}));
 }catch{return [];}
}

export async function speakText(text,{language,voiceProfile="auto",onEnd}={}){
 if(!text)return false;
 const profile=VOICE_PROFILES.find(item=>item.id===voiceProfile);
 const selectedIndex=voiceProfile.startsWith?.("device:")?Number(voiceProfile.split(":")[1]):undefined;
 const targetLanguage=language||profile?.lang||globalThis.navigator?.language||"en-US";
 if(Capacitor.isNativePlatform()){
  const options={text,lang:targetLanguage,rate:1,pitch:1,volume:1,queueStrategy:0};
  if(Number.isInteger(selectedIndex))options.voice=selectedIndex;
  await TextToSpeech.speak(options);onEnd?.();return true;
 }
 if(!("speechSynthesis" in globalThis)||typeof SpeechSynthesisUtterance==="undefined")return false;
 globalThis.speechSynthesis.cancel();
 const utterance=new SpeechSynthesisUtterance(text);utterance.lang=targetLanguage;
 const voices=globalThis.speechSynthesis.getVoices?.()||[];
 const selected=Number.isInteger(selectedIndex)?voices[selectedIndex]:null;
 const match=selected||voices.find(item=>item.lang?.toLowerCase()===targetLanguage.toLowerCase())||voices.find(item=>item.lang?.toLowerCase().startsWith(targetLanguage.slice(0,2).toLowerCase()));
 if(match)utterance.voice=match;utterance.onend=()=>onEnd?.();utterance.onerror=()=>onEnd?.();globalThis.speechSynthesis.speak(utterance);return true;
}

export async function startDeviceSpeech({language="hi-IN",onText,onState,onError}={}){
 if(Capacitor.isNativePlatform()){
  const permission=await SpeechRecognition.requestPermissions();
  if(permission.speechRecognition!=="granted")throw new Error("Microphone permission was not granted.");
  const {available}=await SpeechRecognition.available();if(!available)throw new Error("Speech recognition is unavailable on this device.");
  const listener=await SpeechRecognition.addListener("partialResults",event=>{const text=event.matches?.[0];if(text)onText?.(text);});
  try{await SpeechRecognition.start({language,maxResults:1,partialResults:true,popup:false});onState?.(true);return {native:true,listener};}
  catch(error){await listener.remove();throw error;}
 }
 const Recognition=globalThis.SpeechRecognition||globalThis.webkitSpeechRecognition;
 if(!Recognition)throw new Error("Speech recognition is not supported in this browser.");
 const recognition=new Recognition();recognition.lang=language;recognition.interimResults=true;recognition.continuous=false;
 recognition.onstart=()=>onState?.(true);recognition.onend=()=>onState?.(false);recognition.onerror=event=>{onState?.(false);onError?.(event.error==="not-allowed"?"Microphone permission was denied.":"Voice input stopped. Please try again.");};
 recognition.onresult=event=>{const result=event.results[event.results.length-1];if(result?.[0]?.transcript)onText?.(result[0].transcript);};
 recognition.start();return {native:false,recognition};
}
export async function stopDeviceSpeech(handle){
 if(!handle)return;
 if(handle.native){try{await SpeechRecognition.stop();}finally{await handle.listener?.remove();}}
 else handle.recognition?.stop();
}
