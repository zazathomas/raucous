import { useCallback, useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt: () => Promise<void>;
}

const DISMISS_KEY = "raucous:v1:pwa-install-dismissed";
const LEGACY_DISMISS_KEY = "gaggle:v1:pwa-install-dismissed";

function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const mq = window.matchMedia?.("(display-mode: standalone)");
    if (mq?.matches) return true;
  } catch {
    /* ignore */
  }
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true;
}

function detectIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent ?? "";
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (ua.includes("Macintosh") && (window.navigator.maxTouchPoints ?? 0) > 1);
  if (!isIos) return false;
  if (/CriOS|FxiOS|EdgiOS|OPiOS|GSA|DuckDuckGo/.test(ua)) return false;
  return /Safari\//.test(ua);
}

function readDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const current = window.localStorage.getItem(DISMISS_KEY);
    if (current !== null) return current === "1";
    const legacy = window.localStorage.getItem(LEGACY_DISMISS_KEY);
    if (legacy === null) return false;
    window.localStorage.setItem(DISMISS_KEY, legacy);
    window.localStorage.removeItem(LEGACY_DISMISS_KEY);
    return legacy === "1";
  } catch {
    return false;
  }
}

export function usePwaInstall(): {
  isStandalone: boolean;
  canNativeInstall: boolean;
  isIosSafari: boolean;
  dismissed: boolean;
  triggerInstall: () => Promise<void>;
  dismiss: () => void;
} {
  const [isStandalone, setIsStandalone] = useState<boolean>(() => detectStandalone());
  const [isIosSafari, setIsIosSafari] = useState<boolean>(() => detectIosSafari());
  const [deferredEvent, setDeferredEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState<boolean>(() => readDismissed());

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredEvent(event as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setDeferredEvent(null);
      setIsStandalone(true);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    let media: MediaQueryList | null = null;
    try {
      media = window.matchMedia?.("(display-mode: standalone)") ?? null;
    } catch {
      media = null;
    }
    const handleDisplayMode = (event: MediaQueryListEvent) => {
      setIsStandalone(event.matches || detectStandalone());
    };
    if (media) {
      if (media.matches) setIsStandalone(true);
      media.addEventListener?.("change", handleDisplayMode);
    }

    // Re-evaluate UA once on mount in case SSR hydrated with a placeholder.
    setIsIosSafari(detectIosSafari());

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
      media?.removeEventListener?.("change", handleDisplayMode);
    };
  }, []);

  const triggerInstall = useCallback(async () => {
    const event = deferredEvent;
    if (!event) return;
    try {
      await event.prompt();
      await event.userChoice;
    } catch {
      /* user dismissed or prompt unavailable */
    } finally {
      setDeferredEvent(null);
    }
  }, [deferredEvent]);

  const dismiss = useCallback(() => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* ignore */
    }
  }, []);

  return {
    isStandalone,
    canNativeInstall: deferredEvent !== null,
    isIosSafari,
    dismissed,
    triggerInstall,
    dismiss,
  };
}
