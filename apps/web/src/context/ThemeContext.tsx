import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";

import {
  getSavedTheme,
  parseRaucousTheme,
  saveTheme,
  THEME_STORAGE_KEY,
} from "../lib/storage";
import type { RaucousThemeId } from "../lib/storage";

export interface RaucousThemeMeta {
  id: RaucousThemeId;
  name: string;
  shortName: string;
  subtitle: string;
  themeColor: string;
  swatches: readonly [string, string, string, string];
}

export const RAUCOUS_THEMES: Record<RaucousThemeId, RaucousThemeMeta> = {
  clubhouse: {
    id: "clubhouse",
    name: "Sunlit Clubhouse",
    shortName: "Clubhouse",
    subtitle: "Warm linen cardstock, letterpress serifs & 3D board-game bevels.",
    themeColor: "#FBF7EE",
    swatches: ["#FBF7EE", "#DF5435", "#287458", "#D79A19"],
  },
  riso: {
    id: "riso",
    name: "Riso Party Zine",
    shortName: "Riso Zine",
    subtitle: "Newsprint halftone, thick ink outlines, hard shadows & fluorescent pop.",
    themeColor: "#F6F1E3",
    swatches: ["#F6F1E3", "#FF5C2B", "#8AE62E", "#234DF2"],
  },
};

export const RAUCOUS_THEME_LIST: readonly RaucousThemeMeta[] = [
  RAUCOUS_THEMES.riso,
  RAUCOUS_THEMES.clubhouse,
];

export interface ThemeContextValue {
  theme: RaucousThemeId;
  meta: RaucousThemeMeta;
  setTheme: (next: RaucousThemeId) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function applyThemeToDocument(theme: RaucousThemeId): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = theme;
  const metaTag = document.querySelector('meta[name="theme-color"]');
  if (metaTag) {
    metaTag.setAttribute("content", RAUCOUS_THEMES[theme].themeColor);
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<RaucousThemeId>(() => getSavedTheme());

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  // Sync theme live across tabs on the same device (e.g. Phone + Big Screen TV tab).
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY) {
        const synced = parseRaucousTheme(event.newValue);
        setThemeState(synced);
        applyThemeToDocument(synced);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setTheme = useCallback((next: RaucousThemeId) => {
    setThemeState(next);
    saveTheme(next);
    applyThemeToDocument(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: RaucousThemeId = prev === "clubhouse" ? "riso" : "clubhouse";
      saveTheme(next);
      applyThemeToDocument(next);
      return next;
    });
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      meta: RAUCOUS_THEMES[theme],
      setTheme,
      toggleTheme,
    }),
    [theme, setTheme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used inside <ThemeProvider>");
  }
  return context;
}
