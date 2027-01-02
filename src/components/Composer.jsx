import {useEffect,useRef,useState} from "react";
import {Mic,Plus,Send,Square,X,Camera,Image,FileImage,ChevronDown,Volume2} from "lucide-react";
import {readAttachment} from "../lib/files.js";
import {startDeviceSpeech,stopDeviceSpeech} from "../lib/voice.js";

export default function Composer({onSend,onStop,busy,onNotice,initialDraft,onInitialDraftConsumed,language="en",responseStyle="adaptive",setResponseStyle,onSpeak}){
 const [draft,setDraft]=useState("");const [listening,setListening]=useState(false);const [attachment,setAttachment]=useState(null);const [menuOpen,setMenuOpen]=useState(false);
 const cameraRef=useRef(null),galleryRef=useRef(null),filesRef=useRef(null),recognitionRef=useRef(null),speechBaseRef=useRef("");
 useEffect(()=>{if(initialDraft){setDraft(initialDraft);onInitialDraftConsumed?.();}},[initialDraft]);
 const send=()=>{if(busy||(!draft.trim()&&!attachment))return;onSend(draft.trim(),attachment?[attachment]:[]);setDraft("");setAttachment(null);[cameraRef,galleryRef,filesRef].forEach(ref=>{if(ref.current)ref.current.value="";});};
 const voice=async()=>{if(listening){try{await stopDeviceSpeech(recognitionRef.current);}catch{}setListening(false);return;}
  try{speechBaseRef.current=draft.trim();recognitionRef.current=await startDeviceSpeech({language:({en:"en-IN",hi:"hi-IN",gu:"gu-IN",bn:"bn-IN"}[language]||"en-IN"),onText:text=>setDraft(speechBaseRef.current? speechBaseRef.current+" "+text : text),onState:setListening,onError:onNotice});}catch(error){setListening(false);onNotice?.(error.message||"Microphone could not start.");}
 };
 const chooseFile=async event=>{const file=event.target.files?.[0];if(!file)return;try{setAttachment(await readAttachment(file));}catch(error){onNotice?.(error.message);event.target.value="";}};
 return <div className="grok-composer-wrap">
  {attachment&&<div className="grok-attachment"><img className="grok-attachment-preview" src={`data:${attachment.mime_type};base64,${attachment.content_base64}`} alt="Selected photo preview"/><span>{attachment.name}</span><button onClick={()=>setAttachment(null)} aria-label="Remove attachment"><X size={14}/></button></div>}
  <div className="grok-composer">
   <div className="grok-composer-tools">
    <button className="grok-plus" onClick={()=>setMenuOpen(value=>!value)} aria-label="Add attachment"><Plus size={20}/></button>
    {menuOpen&&<div className="grok-attach-menu">
      <button onClick={()=>{setMenuOpen(false);cameraRef.current?.click();}}><Camera size={17}/> Camera</button>
      <button onClick={()=>{setMenuOpen(false);galleryRef.current?.click();}}><Image size={17}/> Gallery</button>
      <button onClick={()=>{setMenuOpen(false);filesRef.current?.click();}}><FileImage size={17}/> Files <small>images only</small></button>
    </div>}
    <select className="grok-mode" aria-label="Response mode" value={responseStyle} onChange={event=>setResponseStyle(event.target.value)}><option value="adaptive">Auto</option><option value="concise">Quick</option><option value="detailed">Detailed</option><option value="technical">Technical</option><option value="focused">Focused</option><option value="playful">Playful</option><option value="formal">Formal</option></select>
   </div>
   <textarea value={draft} onChange={event=>setDraft(event.target.value)} onKeyDown={event=>{if(event.key==="Enter"&&!event.shiftKey){event.preventDefault();send();}}} placeholder="Message SATYAM…" aria-label="Message SATYAM"/>
   <div className="grok-composer-bottom">
    <div className="grok-bottom-left"><button className={listening?"grok-tool active":"grok-tool"} onClick={voice} aria-label={listening?"Stop microphone":"Start microphone"}><Mic size={17}/><span>{listening?"Listening":"Mic"}</span></button></div>
    {busy?<button className="grok-send stop" onClick={onStop} aria-label="Stop generating"><Square size={14}/></button>:(draft.trim()||attachment)?<button className="grok-send" onClick={send} aria-label="Send message"><Send size={17}/></button>:null}
   </div>
  </div>
  <input ref={cameraRef} type="file" hidden accept="image/jpeg,image/png,image/webp" capture="environment" onChange={chooseFile}/>
  <input ref={galleryRef} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={chooseFile}/>
  <input ref={filesRef} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={chooseFile}/>
 </div>;
}
