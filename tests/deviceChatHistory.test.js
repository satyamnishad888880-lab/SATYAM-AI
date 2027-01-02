import test from "node:test";
import assert from "node:assert/strict";
import { chatStorageKey, loadDeviceChats, saveDeviceChats, makeChatTitle } from "../src/lib/deviceChatHistory.js";

function installStorage() {
  const values = new Map();
  globalThis.window = { localStorage: {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  }};
  return values;
}

test("chat history is isolated per signed-in user on this device", () => {
  installStorage();
  const chats = [{ id: "c1", title: "Hello", pinned: true, updatedAt: 10, messages: [{ id: "m1", role: "user", content: "Hi" }] }];
  assert.equal(saveDeviceChats("user-a", chats), true);
  assert.deepEqual(loadDeviceChats("user-a"), chats);
  assert.deepEqual(loadDeviceChats("user-b"), []);
  assert.notEqual(chatStorageKey("user-a"), chatStorageKey("user-b"));
});

test("saved history strips transient request and attachment payloads", () => {
  installStorage();
  const chats = [{ id: "c2", title: "Photo", updatedAt: 1, messages: [{ id: "m2", role: "user", content: "Describe this", attachments: [{ data: "private-binary" }], request: { apiKey: "never-store" } }] }];
  saveDeviceChats("user-a", chats);
  const saved = window.localStorage.getItem(chatStorageKey("user-a"));
  assert.equal(saved.includes("private-binary"), false);
  assert.equal(saved.includes("never-store"), false);
  assert.deepEqual(loadDeviceChats("user-a")[0].messages, [{ id: "m2", role: "user", content: "Describe this" }]);
});

test("malformed stored data safely loads as an empty history", () => {
  const values = installStorage();
  values.set(chatStorageKey("user-a"), "{bad-json");
  assert.deepEqual(loadDeviceChats("user-a"), []);
});

test("chat title comes from the first non-empty user message", () => {
  assert.equal(makeChatTitle([{ role: "assistant", content: "Hello" }, { role: "user", content: "  Plan   my day  " }]), "Plan my day");
});
