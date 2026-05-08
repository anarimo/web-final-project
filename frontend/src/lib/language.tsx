"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";

export type AppLanguage = "en" | "ru";

type LanguageContextValue = {
  language: AppLanguage;
  locale: string;
  isRu: boolean;
  setLanguage: (language: AppLanguage) => void;
  toggleLanguage: () => void;
  tr: (en: string, ru: string) => string;
};

const STORAGE_KEY = "app-language";

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>("en");

  useEffect(() => {
    const saved = typeof window !== "undefined" ? (window.localStorage.getItem(STORAGE_KEY) as AppLanguage | null) : null;
    if (saved === "en" || saved === "ru") {
      setLanguageState(saved);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_KEY, language);
    document.documentElement.lang = language === "ru" ? "ru" : "en";
  }, [language]);

  const value = useMemo<LanguageContextValue>(() => {
    const isRu = language === "ru";
    return {
      language,
      locale: isRu ? "ru-RU" : "en-US",
      isRu,
      setLanguage: setLanguageState,
      toggleLanguage: () => setLanguageState((prev) => (prev === "en" ? "ru" : "en")),
      tr: (en, ru) => (isRu ? ru : en)
    };
  }, [language]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const value = useContext(LanguageContext);
  if (!value) {
    throw new Error("useLanguage must be used within LanguageProvider");
  }
  return value;
}
