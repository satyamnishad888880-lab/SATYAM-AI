import { Search, MessageSquare, Settings2, Plus, UserRound, Clock3, X, MoreHorizontal, Pin, Pencil, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";

export default function Sidebar({page,setPage,mobileNav,setMobileNav,language="en",onNewChat,onSearch,user,chats=[],activeChatId,onSelectChat,onRenameChat,onDeleteChat,onTogglePin}){
 const [query,setQuery]=useState("");
 const [menuId,setMenuId]=useState(null);
 const filtered=useMemo(()=>chats.filter(chat=>!query.trim() || chat.title.toLowerCase().includes(query.trim().toLowerCase()) || chat.messages.some(message=>message.content.toLowerCase().includes(query.trim().toLowerCase()))).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.updatedAt-a.updatedAt),[chats,query]);
 const go=target=>{setPage(target);setMobileNav(false);setMenuId(null);};
 const search=value=>{setQuery(value);onSearch?.(value);};
 return <aside className={`sidebar grok-sidebar ${mobileNav?"open":""}`}>
  <div className="grok-sidebar-brand"><span className="satyam-mark"><SatyamGlyph/></span><b>SATYAM <i>AI</i></b><button className="icon-btn close-nav" onClick={()=>setMobileNav(false)} aria-label="Close menu"><X/></button></div>
  <button className="grok-new-chat" onClick={()=>{setQuery("");onSearch?.("");onNewChat?.();go("Chat");}}><Plus size={17}/> New chat</button>
  <label className="grok-search"><Search size={16}/><input value={query} onChange={event=>search(event.target.value)} placeholder="Search chats"/></label>
  <div className="grok-side-label">WORKSPACE</div>
  <button className={page==="Chat"?"grok-side-item active":"grok-side-item"} onClick={()=>go("Chat")}><MessageSquare size={17}/> Chat</button>
  <div className="grok-side-label grok-history-heading"><span>HISTORY</span><small>{filtered.length}</small></div>
  <div className="grok-history-list">
   {filtered.length===0?<div className="grok-history-empty"><Clock3 size={16}/><span>{query?"No matching chats":"No saved chats yet"}<br/><small>{query?"Try another title":"Your chats stay on this device."}</small></span></div>:filtered.map(chat=><div className={`grok-history-item ${activeChatId===chat.id?"active":""}`} key={chat.id} onContextMenu={event=>{event.preventDefault();setMenuId(chat.id);}}>
    <button className="grok-history-open" onClick={()=>{onSelectChat?.(chat.id);setMenuId(null);}} title={chat.title}><MessageSquare size={14}/><span>{chat.pinned&&<Pin size={11}/>} {chat.title}</span></button>
    <button className="grok-history-menu-btn" aria-label={`Chat options for ${chat.title}`} onClick={()=>setMenuId(menuId===chat.id?null:chat.id)}><MoreHorizontal size={17}/></button>
    {menuId===chat.id&&<div className="grok-history-menu">
      <button onClick={()=>{onRenameChat?.(chat.id);setMenuId(null);}}><Pencil size={14}/> Rename</button>
      <button onClick={()=>{onTogglePin?.(chat.id);setMenuId(null);}}><Pin size={14}/> {chat.pinned?"Unpin":"Pin"}</button>
      <button className="danger" onClick={()=>{onDeleteChat?.(chat.id);setMenuId(null);}}><Trash2 size={14}/> Delete</button>
    </div>}
   </div>)}
  </div>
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
