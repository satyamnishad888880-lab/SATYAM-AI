// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Settings from "../src/components/Settings.jsx";

vi.mock("../src/lib/voice.js", () => ({ speakText: vi.fn(async () => true), getDeviceVoices: vi.fn(async () => []) }));
afterEach(cleanup);
const props = { user:{email:"test@example.com"}, byokKey:"", setByokKey:vi.fn(), responseStyle:"adaptive", setResponseStyle:vi.fn(), voiceProfile:"auto", setVoiceProfile:vi.fn(), theme:"system", setTheme:vi.fn(), textScale:1, setTextScale:vi.fn(), haptics:false, setHaptics:vi.fn(), appLanguage:"en", setAppLanguage:vi.fn(), onClearAllChats:vi.fn(), chatCount:0, onUseSkill:vi.fn(), onHaptic:vi.fn(), onLogout:vi.fn(), onKeySaved:vi.fn() };
const pages = ["Appearance","Haptics","App language","Advanced","Gemini API key","Customize","Skills","Mood","Voice library","Data controls","Clear all chats","Privacy","Terms","About SATYAM AI","Check for update"];

describe("Settings navigation", () => {
  it("opens every Settings page from the hub and returns with Back", async () => {
    render(<Settings {...props} />);
    for (const title of pages) {
      fireEvent.click(screen.getByRole("button", { name: new RegExp(title) }));
      expect((await screen.findAllByRole("heading", { name: title })).length).toBeGreaterThan(0);
      fireEvent.click(screen.getByRole("button", { name: "Back to Settings" }));
      expect(screen.getByText("APP")).toBeTruthy();
    }
  });
});
