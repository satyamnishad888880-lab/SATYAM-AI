import { useEffect, useRef, useState } from "react";
import { ArrowUp, Menu, Search, Settings2 } from "lucide-react";
import Message from "./Message.jsx";
import Composer from "./Composer.jsx";
import { streamChat } from "../lib/api.js";
import { speakText } from "../lib/voice.js";
import { toApiError } from "../lib/errors.js";

function makeId() { return globalThis.crypto?.randomUUID?.() || "chat-" + Date.now() + "-" + Math.random().toString(36).slice(2); }
const SUGGESTIONS = ["Help me plan my day","Explain a difficult topic simply","Write something creative","Help me debug my code"];

export default function Chat({ activeChat, onChatUpdate, onDeleteMessage, flirtyEnabled=false, byokKey, responseStyle, setResponseStyle, voiceProfile, initialDraft, onInitialDraftConsumed, haptics, language="en", onOpenMenu, onOpenSettings, onNeedKey, queuedMessage, onQueuedMessageConsumed, resetToken=0, searchQuery="" }) {
  const [conversationId,setConversationId]=useState(()=>activeChat?.id||makeId());
  const [messages,setMessages]=useState(()=>activeChat?.messages||[]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(null);
  const [notice,setNotice]=useState("");
  const [lastRequest,setLastRequest]=useState(null);\n  const [editDraft,setEditDraft]=useState("");\n  const [showScrollBottom,setShowScrollBottom]=useState(false);\n  const scrollRef=useRef(null);
  const abortRef=useRef(null);
  const bottomRef=useRef(null);
  const queuedSentRef=useRef("");
  const activeIdRef=useRef(activeChat?.id || null);

  useEffect(()=>{bottomRef.current?.scrollIntoView({behavior:"smooth"});},[messages]);
  useEffect(()=>{const nextId=activeChat?.id||null;if(nextId===activeIdRef.current)return;activeIdRef.current=nextId;if(nextId){setConversationId(nextId);setMessages(activeChat?.messages||[]);}else{setConversationId(makeId());setMessages([]);}setError(null);setNotice("");setLastRequest(null);},[activeChat?.id]);
  useEffect(()=>{if(messages.length)onChatUpdate?.(conversationId,messages);},[messages,conversationId,onChatUpdate]);
  useEffect(()=>{if(resetToken){setConversationId(makeId());setMessages([]);setError(null);setNotice("");setLastRequest(null);}},[resetToken]);

  const runRequest=async request=>{
    if(!byokKey){onNeedKey?.({message:request.message,attachments:request.attachments});return;}
    const controller=new AbortController();abortRef.current=controller;setBusy(true);setError(null);setNotice("");
    setMessages(current=>[...current,{id:request.assistantId,role:"assistant",content:"",streaming:true,request}]);
    try{
      for await(const event of streamChat({...request,apiKey:byokKey,signal:controller.signal})){
        if(["text_delta","delta","message"].includes(event.type)){const delta=event.delta??event.text??event.content??"";if(delta)setMessages(current=>current.map(item=>item.id===request.assistantId?{...item,content:item.content+delta,streaming:true}:item));}
        else if(event.type==="done"||event.type==="message_complete")setMessages(current=>current.map(item=>item.id===request.assistantId?{...item,streaming:false}:item));
        else if(event.type==="error")throw Object.assign(new Error(event.message||"Generation failed."),{code:event.code||"GENERATION_FAILED"});
      }
      setMessages(current=>current.map(item=>item.id===request.assistantId?{...item,streaming:false}:item));
      if(haptics&&navigator.vibrate)navigator.vibrate(18);
    }catch(caught){
      const normalized=toApiError(caught);
      setMessages(current=>current.map(item=>item.id===request.assistantId?{...item,streaming:false}:item));
      if(normalized.code==="ABORTED"||controller.signal.aborted)setNotice("Generation stopped.");
      else setError(normalized);
    }finally{if(abortRef.current===controller)abortRef.current=null;setBusy(false);}
  };

  const send=(message,attachments=[])=>{
    const clean=String(message||"").trim();if(busy||(!clean&&!attachments.length))return;
    const customInstructions=(()=>{try{return localStorage.getItem("satyam-ai-custom-instructions")||"";}catch{return "";}})();
    const customMode=(()=>{try{return localStorage.getItem("satyam-ai-custom-mode")||"custom";}catch{return "custom";}})();
    const request={conversationId,message:clean,attachments,responseStyle:flirtyEnabled?"flirty":customMode==="formal"?"formal":customMode==="concise"?"concise":responseStyle,customInstructions,assistantId:makeId()};
    setLastRequest(request);
    setMessages(current=>[...current,{id:makeId(),role:"user",content:clean||"Please inspect the attached image."}]);
    if(!byokKey){onNeedKey?.({message:clean,attachments});setNotice("");return;}
    runRequest(request);
  };

  useEffect(()=>{
    if(!byokKey||!queuedMessage)return;
    const marker=queuedMessage.id||queuedMessage.message+"-"+(queuedMessage.attachments?.length||0);
    if(queuedSentRef.current===marker)return;
    queuedSentRef.current=marker;
    const customInstructions=(()=>{try{return localStorage.getItem("satyam-ai-custom-instructions")||"";}catch{return "";}})();
    const request={conversationId,message:queuedMessage.message||"",attachments:queuedMessage.attachments||[],responseStyle:flirtyEnabled?"flirty":responseStyle,customInstructions,assistantId:makeId()};
    setMessages(current=>[...current,{id:makeId(),role:"user",content:request.message||"Please inspect the attached image."}]);
    setLastRequest(request);onQueuedMessageConsumed?.();runRequest(request);
  },[byokKey,queuedMessage]);

  useEffect(()=>{if(initialDraft){send(initialDraft,[]);onInitialDraftConsumed?.();}},[initialDraft]);
  const retryFor=assistantId=>{if(busy)return;const target=messages.find(item=>item.id===assistantId);const targetIndex=messages.findIndex(item=>item.id===assistantId);const previousUser=[...messages.slice(0,targetIndex)].reverse().find(item=>item.role==="user");const retryRequest=target?.request||lastRequest||(previousUser?{conversationId,message:previousUser.content,attachments:[],responseStyle:flirtyEnabled?"flirty":responseStyle}:null);if(!retryRequest)return;const replacementId=makeId();setMessages(current=>current.filter(item=>item.id!==assistantId));runRequest({...retryRequest,assistantId:replacementId});};
  const speakLatest=async()=>{const latest=[...messages].reverse().find(item=>item.role==="assistant"&&item.content);if(!latest)return;try{const ok=await speakText(latest.content,{voiceProfile});if(!ok)setNotice("Speech output is not available on this device.");}catch{setNotice("Could not start device speech output.");}};
  const stop=()=>abortRef.current?.abort();\n  const editMessage=message=>{if(busy)return;setMessages(current=>current.filter(item=>item.id!==message.id));setEditDraft(message.content||"");setNotice("Edit your message, then send it again.");};
  const deleteMessage=id=>{if(busy||!window.confirm("Delete this message from this device? This cannot be undone."))return;onDeleteMessage?.(id);setMessages(current=>current.filter(item=>item.id!==id));};
  const visibleMessages=searchQuery?messages.filter(item=>item.content?.toLowerCase().includes(searchQuery.toLowerCase())):messages;

  return <section className="grok-chat">
    <header className="grok-topbar">
      <div className="grok-topbar-left"><button className="grok-menu-btn" onClick={onOpenMenu} aria-label="Open navigation"><Menu size={19}/></button><div className="grok-brand"><span className="satyam-mark"><SatyamGlyph/></span><span>SATYAM <i>AI</i></span></div></div>
      <div className="grok-top-actions"><span className="private-pill">SAVED ON THIS DEVICE</span><button className="grok-icon-btn" onClick={onOpenSettings} aria-label="Settings"><Settings2 size={18}/></button></div>
    </header>
    <div className="grok-scroll" ref={scrollRef} onScroll={event=>{const el=event.currentTarget;setShowScrollBottom(el.scrollHeight-el.scrollTop-el.clientHeight>180);}}>
      {messages.length===0&&!searchQuery?<div className="grok-home">
        <div className="grok-home-logo"><div className="satyam-orb"><SatyamGlyph large/></div><span>SATYAM <i>AI</i></span></div>
        <h1>{byokKey?"What can I help with?":"Namaste, main SATYAM AI hoon."}</h1>
        <p>{byokKey?"Your private AI workspace is ready. Ask me anything.":"Chat shuru karne ke liye apni Gemini key daal do."}</p>
        {!byokKey&&<div className="grok-key-prompt"><p>Bhai, pehle apni Gemini API key daal do 🔑 Settings mein jaakar paste karo, phir baat karte hain!</p><button onClick={onOpenSettings}>Add key <ArrowUp size={15}/></button><a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Get a Gemini API key ↗</a></div>}
        <div className="grok-suggestions">{SUGGESTIONS.map(item=><button key={item} onClick={()=>send(item)}>{item}<ArrowUp size={14}/></button>)}</div>
      </div>:<div className="grok-messages" aria-live="polite">
        {searchQuery&&<div className="grok-search-note"><Search size={14}/> Matches in this chat · {visibleMessages.length}</div>}
        {visibleMessages.map(item=><Message key={item.id} message={item} onRetry={()=>retryFor(item.id)} onDelete={()=>deleteMessage(item.id)} onEdit={editMessage} onSpeak={text=>speakText(text,{voiceProfile})}/>)}
        <div ref={bottomRef}/>
      </div>}
    </div>
    {messages.length>0&&!byokKey&&<div className="grok-inline-key"><span>Bhai, pehle apni Gemini API key daal do 🔑 Settings mein jaakar paste karo, phir baat karte hain!</span><button onClick={onOpenSettings}>Add key</button><a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Get key ↗</a></div>}
    {error&&<div className="grok-error" role="alert"><span>{error.message}</span><button onClick={()=>lastRequest&&retryFor(lastRequest.assistantId)} disabled={!lastRequest||busy}>Retry</button></div>}
    {notice&&<div className="grok-notice">{notice}</div>}
    <Composer onSend={send} onStop={stop} busy={busy} onNotice={setNotice} initialDraft={editDraft||initialDraft} onInitialDraftConsumed={()=>{setEditDraft("");onInitialDraftConsumed?.();}} language={language} responseStyle={responseStyle} setResponseStyle={setResponseStyle} onSpeak={speakLatest}/>
    {showScrollBottom&&<button className="grok-scroll-bottom" onClick={()=>bottomRef.current?.scrollIntoView({behavior:"smooth"})} aria-label="Scroll to latest message">↓ Latest</button>}\n    <div className="grok-footer">Chat history is stored only on this device</div>
  </section>;
}

function SatyamGlyph({large=false}){
 return <svg className={large?"satyam-logo-glyph large":"satyam-logo-glyph"} viewBox="0 0 48 48" fill="none" aria-hidden="true">
  <path d="M35 9H20C14.5 9 11 12.8 11 18s3.8 9 9 9h8c5.2 0 9 3.8 9 9s-3.5 9-9 9H13" stroke="#54d6ef" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
  <circle cx="35" cy="9" r="3.5" fill="#6a8cff"/><circle cx="13" cy="45" r="3.5" fill="#54d6ef"/>
 </svg>;
}
