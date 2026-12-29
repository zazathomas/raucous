import type { ReactionKind, SoundCue } from "@raucous/shared";

import { getSoundMuted } from "./storage";

/* -------------------------------------------------------------------------- */
/* Tiny WebAudio synth — zero audio assets, iOS-safe unlock                   */
/* -------------------------------------------------------------------------- */

type AudioContextCtor = typeof AudioContext;

interface ToneSpec {
  freq: number;
  durationMs: number;
  delayMs?: number;
  type?: OscillatorType;
  gain?: number;
  endFreq?: number;
}

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (audioCtx) return audioCtx;
  const w = window as Window & { webkitAudioContext?: AudioContextCtor };
  const Ctor: AudioContextCtor | undefined = window.AudioContext ?? w.webkitAudioContext;
  if (!Ctor) return null;
  try {
    audioCtx = new Ctor();
  } catch {
    audioCtx = null;
  }
  return audioCtx;
}

/** Call from a user gesture (tap/click) so mobile browsers allow audio later. */
export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(gain);
    gain.connect(ctx.destination);
    const now = ctx.currentTime;
    osc.start(now);
    osc.stop(now + 0.02);
  } catch {
    /* Audio is a nice-to-have — never break gameplay. */
  }
  preloadReactionSounds();
}

function scheduleTones(tones: ToneSpec[]): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    const startBase = ctx.currentTime + 0.012;
    const master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);

    let maxEndMs = 0;
    for (const tone of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = startBase + (tone.delayMs ?? 0) / 1000;
      const durationSec = Math.max(0.02, tone.durationMs / 1000);
      const end = start + durationSec;

      osc.type = tone.type ?? "sine";
      osc.frequency.setValueAtTime(Math.max(20, tone.freq), start);
      if (tone.endFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, tone.endFreq), end);
      }

      const peak = Math.max(0.0001, tone.gain ?? 0.35);
      const attack = Math.min(0.015, durationSec / 3);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);

      osc.connect(gain);
      gain.connect(master);
      osc.start(start);
      osc.stop(end + 0.03);

      maxEndMs = Math.max(maxEndMs, (tone.delayMs ?? 0) + tone.durationMs + 60);
    }

    if (typeof window !== "undefined") {
      window.setTimeout(() => {
        try {
          master.disconnect();
        } catch {
          /* ignore */
        }
      }, maxEndMs);
    }
  } catch {
    /* ignore */
  }
}

/* -------------------------------------------------------------------------- */
/* Cue definitions                                                            */
/* -------------------------------------------------------------------------- */

function tonesForCue(cue: SoundCue): ToneSpec[] {
  switch (cue) {
    case "tick":
      return [{ freq: 880, durationMs: 45, type: "triangle", gain: 0.25 }];
    case "countdown_urgent":
      return [
        { freq: 990, durationMs: 85, type: "square", gain: 0.22 },
        { freq: 990, durationMs: 85, type: "square", gain: 0.22, delayMs: 130 },
      ];
    case "correct":
      return [
        { freq: 523.25, durationMs: 110, type: "triangle", gain: 0.32 },
        { freq: 659.25, durationMs: 110, type: "triangle", gain: 0.32, delayMs: 95 },
        { freq: 783.99, durationMs: 190, type: "triangle", gain: 0.34, delayMs: 190 },
      ];
    case "wrong":
      return [
        { freq: 240, endFreq: 150, durationMs: 260, type: "sawtooth", gain: 0.26 },
        { freq: 180, endFreq: 110, durationMs: 230, type: "sawtooth", gain: 0.22, delayMs: 110 },
      ];
    case "buzz":
      return [{ freq: 170, durationMs: 190, type: "square", gain: 0.24 }];
    case "fanfare":
      return [
        { freq: 523.25, durationMs: 130, type: "triangle", gain: 0.3 },
        { freq: 659.25, durationMs: 130, type: "triangle", gain: 0.3, delayMs: 120 },
        { freq: 783.99, durationMs: 130, type: "triangle", gain: 0.32, delayMs: 240 },
        { freq: 1046.5, durationMs: 360, type: "triangle", gain: 0.36, delayMs: 360 },
        // Warm C-major harmonic triad blooming under the final note.
        { freq: 523.25, durationMs: 360, type: "sine", gain: 0.2, delayMs: 360 },
        { freq: 659.25, durationMs: 360, type: "sine", gain: 0.16, delayMs: 360 },
        { freq: 783.99, durationMs: 360, type: "sine", gain: 0.14, delayMs: 360 },
        { freq: 1318.5, durationMs: 300, type: "sine", gain: 0.12, delayMs: 400 },
      ];
    case "turn_start":
      return [
        { freq: 783.99, durationMs: 130, type: "sine", gain: 0.3 },
        { freq: 1046.5, durationMs: 200, type: "sine", gain: 0.3, delayMs: 125 },
      ];
    case "skip":
      return [{ freq: 560, endFreq: 360, durationMs: 130, type: "triangle", gain: 0.26 }];
    case "react_pop":
      return [
        { freq: 520, endFreq: 780, durationMs: 70, type: "sine", gain: 0.16 },
        { freq: 1040, durationMs: 30, type: "sine", gain: 0.05, delayMs: 6 },
      ];
    case "wheel_tick":
      return [
        { freq: 1150, endFreq: 420, durationMs: 28, type: "triangle", gain: 0.22 },
      ];
    case "shutter_reveal":
      return [
        { freq: 330, endFreq: 660, durationMs: 280, type: "triangle", gain: 0.24 },
        { freq: 880, durationMs: 220, type: "sine", gain: 0.26, delayMs: 240 },
        { freq: 660, durationMs: 300, type: "triangle", gain: 0.14, delayMs: 280 },
        { freq: 1318.5, durationMs: 340, type: "sine", gain: 0.2, delayMs: 280 },
      ];
    case "player_join":
      // Starlight Arpeggio: rising C5 -> E5 -> G5 -> C6 shimmer chime
      return [
        { freq: 523.25, durationMs: 280, type: "sine", gain: 0.24, delayMs: 0 },
        { freq: 1046.5, durationMs: 140, type: "triangle", gain: 0.07, delayMs: 0 },
        { freq: 659.25, durationMs: 280, type: "sine", gain: 0.24, delayMs: 65 },
        { freq: 1318.5, durationMs: 140, type: "triangle", gain: 0.07, delayMs: 65 },
        { freq: 783.99, durationMs: 280, type: "sine", gain: 0.24, delayMs: 130 },
        { freq: 1567.98, durationMs: 140, type: "triangle", gain: 0.07, delayMs: 130 },
        { freq: 1046.5, durationMs: 320, type: "sine", gain: 0.26, delayMs: 195 },
        { freq: 2093.0, durationMs: 160, type: "triangle", gain: 0.07, delayMs: 195 },
      ];
    default:
      return [{ freq: 660, durationMs: 80, type: "sine", gain: 0.25 }];
  }
}

export function playSoundCue(cue: SoundCue): void {
  if (getSoundMuted()) return;
  if (typeof window === "undefined") return;
  scheduleTones(tonesForCue(cue));
}

/* -------------------------------------------------------------------------- */
/* Real per-reaction MP3 clips (cached in WebAudio for zero-latency playback) */
/* -------------------------------------------------------------------------- */

const REACTION_SOUND_URLS: Record<ReactionKind, string> = {
  fire: "/sounds/reaction-fire.mp3",
  laugh: "/sounds/reaction-laugh.mp3",
  cap: "/sounds/reaction-cap.mp3",
  clap: "/sounds/reaction-clap.mp3",
  shock: "/sounds/reaction-shock.mp3",
  crown: "/sounds/reaction-crown.mp3",
};

const reactionBufferCache = new Map<ReactionKind, AudioBuffer>();
const reactionPendingFetches = new Map<ReactionKind, Promise<AudioBuffer | null>>();
const activeReactionSources = new Map<ReactionKind, AudioBufferSourceNode>();
const activeHtmlAudio = new Map<ReactionKind, HTMLAudioElement>();
let reactionsPreloaded = false;

async function loadReactionBuffer(kind: ReactionKind): Promise<AudioBuffer | null> {
  const cached = reactionBufferCache.get(kind);
  if (cached) return cached;
  const inflight = reactionPendingFetches.get(kind);
  if (inflight) return inflight;

  const ctx = getAudioContext();
  if (!ctx || typeof fetch !== "function") return null;

  const url = REACTION_SOUND_URLS[kind];
  const promise = fetch(url, { cache: "default" })
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const contentType = res.headers.get("content-type") ?? "";
      if (contentType.includes("text/html")) {
        throw new Error("Unexpected HTML response for audio clip");
      }
      return res.arrayBuffer();
    })
    .then((ab) => ctx.decodeAudioData(ab.slice(0)))
    .then((buffer) => {
      reactionBufferCache.set(kind, buffer);
      return buffer;
    })
    .catch(() => null)
    .finally(() => {
      reactionPendingFetches.delete(kind);
    });

  reactionPendingFetches.set(kind, promise);
  return promise;
}

function playReactionHtmlAudio(kind: ReactionKind): void {
  if (typeof Audio === "undefined") {
    playSoundCue("react_pop");
    return;
  }
  try {
    const prev = activeHtmlAudio.get(kind);
    if (prev) {
      prev.pause();
      prev.currentTime = 0;
    }
    const audio = new Audio(REACTION_SOUND_URLS[kind]);
    audio.volume = 0.72;
    activeHtmlAudio.set(kind, audio);
    audio.onended = () => {
      if (activeHtmlAudio.get(kind) === audio) {
        activeHtmlAudio.delete(kind);
      }
    };
    void audio.play().catch(() => {
      playSoundCue("react_pop");
    });
  } catch {
    playSoundCue("react_pop");
  }
}

export function preloadReactionSounds(): void {
  if (reactionsPreloaded || typeof window === "undefined") return;
  reactionsPreloaded = true;
  for (const kind of Object.keys(REACTION_SOUND_URLS) as ReactionKind[]) {
    void loadReactionBuffer(kind);
  }
}

export function playReactionSound(kind: ReactionKind): void {
  if (getSoundMuted()) return;
  if (typeof window === "undefined") return;
  const ctx = getAudioContext();
  if (!ctx) {
    playReactionHtmlAudio(kind);
    return;
  }

  void loadReactionBuffer(kind).then((buffer) => {
    if (getSoundMuted()) return;
    if (!buffer) {
      playReactionHtmlAudio(kind);
      return;
    }
    try {
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }
      // Stop any previous overlapping playback of the same reaction so bursts stay crisp.
      const prev = activeReactionSources.get(kind);
      if (prev) {
        try {
          prev.stop();
          prev.disconnect();
        } catch {
          /* ignore */
        }
      }
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = 0.72;
      source.buffer = buffer;
      source.connect(gain);
      gain.connect(ctx.destination);
      activeReactionSources.set(kind, source);
      source.onended = () => {
        if (activeReactionSources.get(kind) === source) {
          activeReactionSources.delete(kind);
        }
        try {
          gain.disconnect();
        } catch {
          /* ignore */
        }
      };
      source.start(0);
    } catch {
      playReactionHtmlAudio(kind);
    }
  });
}
