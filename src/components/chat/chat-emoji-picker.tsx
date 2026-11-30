"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const emoji = [
  "😀",
  "😃",
  "😄",
  "😁",
  "😆",
  "😅",
  "😂",
  "🤣",
  "😊",
  "😍",
  "😘",
  "😎",
  "😇",
  "🙂",
  "🙃",
  "😉",
  "🤔",
  "😮",
  "🤯",
  "😢",
  "😭",
  "😔",
  "😡",
  "😬",
  "🫡",
  "🤝",
  "👏",
  "👍",
  "👎",
  "🙌",
  "🙏",
  "💪",
  "👀",
  "❤️",
  "🩷",
  "💙",
  "💚",
  "💛",
  "💜",
  "🖤",
  "💯",
  "🔥",
  "✨",
  "🎉",
  "🎊",
  "🥳",
  "🎁",
  "✅",
  "❌",
  "⚠️",
  "🔗",
  "📝",
  "📎",
  "📄",
  "📌",
  "📍",
  "📚",
  "💡",
  "🚀",
  "⭐",
  "🌟",
  "🌈",
  "☀️",
  "🌙",
  "☕",
  "🍕",
  "🍰",
  "🎯",
  "🏆",
  "💻",
  "📱",
  "⌛",
  "⏱️",
  "🫶",
  "🤩",
  "😴",
];

export default function ChatEmojiPicker({
  onPick,
}: {
  onPick: (value: string) => void;
}) {
  const [custom, setCustom] = useState("");
  return (
    <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--card)] p-2">
      <div className="grid max-h-40 grid-cols-8 overflow-auto">
        {emoji.map((value) => (
          <button
            key={value}
            type="button"
            className="rounded p-1 hover:bg-[var(--canvas)]"
            aria-label={`Pick ${value}`}
            onClick={() => onPick(value)}
          >
            {value}
          </button>
        ))}
      </div>
      <div className="flex gap-1">
        <Input
          aria-label="Paste or type another emoji"
          placeholder="Another emoji"
          value={custom}
          maxLength={16}
          onChange={(event) => setCustom(event.target.value)}
        />
        <Button
          type="button"
          size="sm"
          disabled={!custom.trim()}
          onClick={() => onPick(custom.trim())}
        >
          Add
        </Button>
      </div>
    </div>
  );
}
