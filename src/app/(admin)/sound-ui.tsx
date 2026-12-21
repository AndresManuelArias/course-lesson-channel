"use client";

import { useSyncExternalStore } from "react";

const STORAGE_KEY = "hcb-sound-enabled";
const EVENT_NAME = "hcb-sound-change";

function readEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(STORAGE_KEY) === "true";
}

function subscribe(callback: () => void): () => void {
  window.addEventListener(EVENT_NAME, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT_NAME, callback);
    window.removeEventListener("storage", callback);
  };
}

function getSnapshot(): boolean {
  return readEnabled();
}

function getServerSnapshot(): boolean {
  return false;
}

export function playUiSound(kind: "success" | "error" | "tap" = "tap"): void {
  if (typeof window === "undefined") return;
  if (!readEnabled()) return;
  // Respect reduced motion as a proxy for "keep it calm" when possible.
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;

    const preset = {
      success: { freq: 660, endFreq: 880, duration: 0.13, volume: 0.035 },
      error: { freq: 220, endFreq: 180, duration: 0.16, volume: 0.03 },
      tap: { freq: 520, endFreq: 480, duration: 0.07, volume: 0.02 },
    }[kind];

    osc.type = "sine";
    osc.frequency.setValueAtTime(preset.freq, now);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, preset.endFreq),
      now + preset.duration,
    );

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(preset.volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + preset.duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + preset.duration + 0.02);
    osc.onended = () => {
      void ctx.close().catch(() => undefined);
    };
  } catch {
    // Sound is optional; ignore playback failures.
  }
}

export function SoundToggle() {
  const enabled = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const toggle = () => {
    const next = !readEnabled();
    window.localStorage.setItem(STORAGE_KEY, String(next));
    window.dispatchEvent(new Event(EVENT_NAME));
    if (next) {
      playUiSound("tap");
    }
  };

  return (
    <button
      type="button"
      className="sound-toggle"
      aria-pressed={enabled}
      onClick={toggle}
      title={enabled ? "Silenciar efectos de sonido" : "Activar efectos de sonido"}
    >
      <span className="sound-icon" aria-hidden="true">
        {enabled ? "♪" : "🔇"}
      </span>
      <span>{enabled ? "Sonido" : "Silencio"}</span>
    </button>
  );
}
