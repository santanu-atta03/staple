import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "./AuthContext";
import { fetchSettings, updateSettings as apiUpdateSettings } from "../modules/settings/settings.api";
import { translations } from "../i18n/translations";

const STORAGE_KEY = "staple_theme_prefs";

const DEFAULT_PREFS = {
  theme: "light",
  accentColor: "coral",
  fontSize: "standard",
  density: "comfortable",
  highContrast: false,
  reducedMotion: false,
  largerText: false,
  screenReaderHints: true,
  alwaysShowCaptions: true,
  keyboardShortcuts: true,
  language: "en",
  dateFormat: "auto",
  timeFormat: "12h",
};

function readStoredPrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

function applyDomPreferences(prefs) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  const prefersDark =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;

  const resolvedTheme =
    prefs.theme === "system"
      ? prefersDark
        ? "dark"
        : "light"
      : prefs.theme === "dark"
      ? "dark"
      : "light";

  root.setAttribute("data-theme", resolvedTheme);
  if (resolvedTheme === "dark") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }

  root.setAttribute("data-accent", prefs.accentColor || "coral");
  root.setAttribute("data-density", prefs.density || "comfortable");
  root.setAttribute("lang", prefs.language || "en");

  if (prefs.highContrast) {
    root.setAttribute("data-contrast", "high");
  } else {
    root.removeAttribute("data-contrast");
  }

  if (prefs.reducedMotion) {
    root.setAttribute("data-motion", "reduced");
  } else {
    root.removeAttribute("data-motion");
  }

  if (prefs.largerText || prefs.fontSize === "large" || prefs.fontSize === "xl") {
    root.setAttribute("data-text-scale", prefs.fontSize === "xl" ? "xl" : "large");
  } else if (prefs.fontSize === "compact") {
    root.setAttribute("data-text-scale", "compact");
  } else {
    root.removeAttribute("data-text-scale");
  }
}

const PreferencesContext = createContext(null);

export function PreferencesProvider({ children }) {
  const { user } = useAuth();
  const [prefs, setPrefs] = useState(readStoredPrefs);

  // Apply DOM attributes immediately on mount and whenever prefs change
  useEffect(() => {
    applyDomPreferences(prefs);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage quota errors
    }
  }, [prefs]);

  // Listen to OS color-scheme changes when theme === "system"
  useEffect(() => {
    if (prefs.theme !== "system" || typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => applyDomPreferences(prefs);
    mq.addEventListener?.("change", handler);
    return () => mq.removeEventListener?.("change", handler);
  }, [prefs]);

  // Hydrate preferences from backend when authenticated
  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    fetchSettings()
      .then((res) => {
        if (!active || !res?.settings) return;
        const { appearance = {}, accessibility = {}, language = {} } = res.settings;
        setPrefs((prev) => ({
          ...prev,
          theme: appearance.theme || prev.theme,
          accentColor: appearance.accentColor || prev.accentColor,
          fontSize: appearance.fontSize || prev.fontSize,
          density: appearance.density || prev.density,
          highContrast: Boolean(accessibility.highContrast || appearance.highContrastBorders),
          reducedMotion: Boolean(accessibility.reducedMotion || appearance.reduceAnimations),
          largerText: Boolean(accessibility.largerText),
          screenReaderHints: accessibility.screenReaderHints !== false,
          alwaysShowCaptions: accessibility.alwaysShowCaptions !== false,
          keyboardShortcuts: accessibility.keyboardShortcuts !== false,
          language: language.language || prev.language,
          dateFormat: language.dateFormat || prev.dateFormat,
          timeFormat: language.timeFormat || prev.timeFormat,
        }));
      })
      .catch(() => {
        // Keep local prefs if offline
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const updatePreferences = useCallback(async (patch, persistToServer = true) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
    if (!persistToServer) return;

    const payload = {};
    if (
      patch.theme !== undefined ||
      patch.accentColor !== undefined ||
      patch.fontSize !== undefined ||
      patch.density !== undefined
    ) {
      payload.appearance = {
        ...(patch.theme !== undefined ? { theme: patch.theme } : {}),
        ...(patch.accentColor !== undefined ? { accentColor: patch.accentColor } : {}),
        ...(patch.fontSize !== undefined ? { fontSize: patch.fontSize } : {}),
        ...(patch.density !== undefined ? { density: patch.density } : {}),
      };
    }
    if (
      patch.largerText !== undefined ||
      patch.reducedMotion !== undefined ||
      patch.highContrast !== undefined ||
      patch.screenReaderHints !== undefined ||
      patch.alwaysShowCaptions !== undefined ||
      patch.keyboardShortcuts !== undefined
    ) {
      payload.accessibility = {
        ...(patch.largerText !== undefined ? { largerText: patch.largerText } : {}),
        ...(patch.reducedMotion !== undefined ? { reducedMotion: patch.reducedMotion } : {}),
        ...(patch.highContrast !== undefined ? { highContrast: patch.highContrast } : {}),
        ...(patch.screenReaderHints !== undefined ? { screenReaderHints: patch.screenReaderHints } : {}),
        ...(patch.alwaysShowCaptions !== undefined ? { alwaysShowCaptions: patch.alwaysShowCaptions } : {}),
        ...(patch.keyboardShortcuts !== undefined ? { keyboardShortcuts: patch.keyboardShortcuts } : {}),
      };
    }
    if (
      patch.language !== undefined ||
      patch.dateFormat !== undefined ||
      patch.timeFormat !== undefined
    ) {
      payload.language = {
        ...(patch.language !== undefined ? { language: patch.language } : {}),
        ...(patch.dateFormat !== undefined ? { dateFormat: patch.dateFormat } : {}),
        ...(patch.timeFormat !== undefined ? { timeFormat: patch.timeFormat } : {}),
      };
    }

    if (Object.keys(payload).length > 0) {
      await apiUpdateSettings(payload);
    }
  }, []);

  const t = useCallback(
    (key, fallback) => {
      const dict = translations[prefs.language] || translations.en;
      return dict[key] || translations.en[key] || fallback || key;
    },
    [prefs.language]
  );

  const formatDate = useCallback(
    (value) => {
      if (!value) return "";
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return "";
      const locale = prefs.language || "en";
      if (prefs.dateFormat === "YYYY-MM-DD") {
        return date.toISOString().slice(0, 10);
      }
      return new Intl.DateTimeFormat(locale, {
        year: "numeric",
        month: "short",
        day: "numeric",
      }).format(date);
    },
    [prefs.language, prefs.dateFormat]
  );

  const formatTime = useCallback(
    (value) => {
      if (!value) return "";
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return "";
      return new Intl.DateTimeFormat(prefs.language || "en", {
        hour: "numeric",
        minute: "2-digit",
        hour12: prefs.timeFormat !== "24h",
      }).format(date);
    },
    [prefs.language, prefs.timeFormat]
  );

  const value = useMemo(
    () => ({
      prefs,
      setPrefs,
      updatePreferences,
      t,
      formatDate,
      formatTime,
    }),
    [prefs, updatePreferences, t, formatDate, formatTime]
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences() {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    return {
      prefs: DEFAULT_PREFS,
      setPrefs: () => {},
      updatePreferences: async () => {},
      t: (key, fallback) => translations.en[key] || fallback || key,
      formatDate: (v) => (v ? new Date(v).toLocaleDateString() : ""),
      formatTime: (v) => (v ? new Date(v).toLocaleTimeString() : ""),
    };
  }
  return ctx;
}
