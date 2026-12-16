"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { MotionConfig } from "motion/react";
import type { Appearance } from "@/types/demo";
import { appearanceKey, parseAppearance } from "@/lib/security/preferences";

const AppearanceContext = createContext<{
  appearance: Appearance;
  change: (value: Appearance) => void;
}>({ appearance: "system", change: () => {} });

export function AppearanceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [appearance, setAppearance] = useState<Appearance>("system");
  const apply = useCallback((value: Appearance) => {
    document.documentElement.dataset.appearance = value;
    setAppearance(value);
  }, []);
  useEffect(() => {
    function sync() {
      try {
        apply(parseAppearance(window.localStorage.getItem(appearanceKey)));
      } catch {
        apply("system");
      }
    }
    sync();
    function onStorage(event: StorageEvent) {
      if (event.key === appearanceKey || event.key === null) sync();
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [apply]);
  function change(value: Appearance) {
    apply(value);
    try {
      window.localStorage.setItem(appearanceKey, value);
    } catch {
      /* The preference still applies to this session. */
    }
  }
  return (
    <AppearanceContext.Provider value={{ appearance, change }}>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </AppearanceContext.Provider>
  );
}

export function useAppearance() {
  return useContext(AppearanceContext);
}
