const PREFIX = "satyam-ai-device-chats:";

export function chatStorageKey(userId) {
  return PREFIX + String(userId || "local");
}

export function loadDeviceChats(userId) {
  try {
    const value = JSON.parse(window.localStorage.getItem(chatStorageKey(userId)) || "[]");
    if (!Array.isArray(value)) return [];
    return value.filter(chat => chat && typeof chat.id === "string" && Array.isArray(chat.messages))
      .map(chat => ({ id: chat.id, title: String(chat.title || "New chat").slice(0, 120), pinned: Boolean(chat.pinned), updatedAt: Number(chat.updatedAt) || 0, messages: chat.messages.filter(message => message && typeof message.id === "string" && ["user", "assistant"].includes(message.role) && typeof message.content === "string").map(({ id, role, content }) => ({ id, role, content })) }))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  } catch { return []; }
}

export function saveDeviceChats(userId, chats) {
  try {
    window.localStorage.setItem(chatStorageKey(userId), JSON.stringify(chats.map(chat => ({
      id: chat.id, title: chat.title, pinned: Boolean(chat.pinned), updatedAt: chat.updatedAt,
      messages: chat.messages.map(({ id, role, content }) => ({ id, role, content }))
    }))));
    return true;
  } catch { return false; }
}

export function makeChatTitle(messages) {
  const first = messages.find(message => message.role === "user" && message.content.trim());
  return (first?.content || "New chat").replace(/\s+/g, " ").trim().slice(0, 54);
}
