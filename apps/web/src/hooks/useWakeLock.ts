import { useEffect, useRef, useState } from "react";

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  onrelease: (() => void) | null;
}

interface WakeLockLike {
  request: (type: "screen") => Promise<WakeLockSentinelLike>;
}

function getWakeLockApi(): WakeLockLike | null {
  if (typeof navigator === "undefined") return null;
  const nav = navigator as Navigator & { wakeLock?: WakeLockLike };
  return nav.wakeLock ?? null;
}

/**
 * Keep the screen awake while enabled is true (e.g. stage view or an active
 * turn). Re-acquires after the tab returns from the background.
 */
export function useWakeLock(enabled: boolean): { active: boolean } {
  const [active, setActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  useEffect(() => {
    if (!enabled) {
      setActive(false);
      return;
    }

    let disposed = false;

    const releaseSentinel = () => {
      const sentinel = sentinelRef.current;
      sentinelRef.current = null;
      if (sentinel) {
        sentinel.onrelease = null;
        void sentinel.release().catch(() => {});
      }
      setActive(false);
    };

    const acquire = async () => {
      if (disposed) return;
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      const api = getWakeLockApi();
      if (!api) return;
      const current = sentinelRef.current;
      if (current && !current.released) return;
      try {
        const sentinel = await api.request("screen");
        if (disposed) {
          void sentinel.release().catch(() => {});
          return;
        }
        sentinelRef.current = sentinel;
        sentinel.onrelease = () => {
          if (sentinelRef.current === sentinel) {
            sentinelRef.current = null;
          }
          setActive(false);
        };
        setActive(true);
      } catch {
        setActive(false);
      }
    };

    void acquire();

    const handleVisibility = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void acquire();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      releaseSentinel();
    };
  }, [enabled]);

  return { active };
}
