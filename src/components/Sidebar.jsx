import { Search, MessageSquare, Settings2, Plus, UserRound, Clock3, X } from "lucide-react";
import {useState} from "react";

export default function Sidebar({page,setPage,mobileNav,setMobileNav,language="en",onNewChat,onSearch,user}){
 const [query,setQuery]=useState("");
 const go=target=>{setPage(target);setMobileNav(false);};
 return <aside className={`sidebar grok-sidebar ${mobileNav?"open":""}`}>
  <div className="grok-sidebar-brand"><span className="satyam-mark"><SatyamGlyph/></span><b>SATYAM <i>AI</i></b><button className="icon-btn close-nav" onClick={()=>setMobileNav(false)} aria-label="Close menu"><X/></button></div>
  <button className="grok-new-chat" onClick={()=>{onNewChat?.();go("Chat");}}><Plus size={17}/> New chat</button>
  <label className="grok-search"><Search size={16}/><input value={query} onChange={event=>{setQuery(event.target.value);onSearch?.(event.target.value);}} placeholder="Search this chat"/></label>
  <div className="grok-side-label">WORKSPACE</div>
  <button className={page==="Chat"?"grok-side-item active":"grok-side-item"} onClick={()=>go("Chat")}><MessageSquare size={17}/> Chat</button>
  <div className="grok-side-label">HISTORY</div>
  <div className="grok-history-empty"><Clock3 size={16}/><span>No saved chats<br/><small>Private sessions are not stored.</small></span></div>
  <div className="grok-sidebar-bottom">
   <button className="grok-profile" onClick={()=>go("Settings")}><span className="grok-avatar"><UserRound size={17}/></span><span><b>{user?.email||"Your profile"}</b><small>Account & preferences</small></span><Settings2 size={16}/></button>
  </div>
 </aside>;
}

function SatyamGlyph(){
 return <svg className="satyam-logo-glyph" viewBox="0 0 48 48" fill="none" aria-hidden="true">
  <path d="M35 9H20C14.5 9 11 12.8 11 18s3.8 9 9 9h8c5.2 0 9 3.8 9 9s-3.5 9-9 9H13" stroke="#54d6ef" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
  <circle cx="35" cy="9" r="3.5" fill="#6a8cff"/><circle cx="13" cy="45" r="3.5" fill="#54d6ef"/>
 </svg>;
}
