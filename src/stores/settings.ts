import { create } from "zustand";
import { persist } from "zustand/middleware";

export type AppLanguage = "ko" | "ja" | "en";

type AppSettings = {
  language: AppLanguage;
  isMobileMenuOpen: boolean;
  setLanguage: (value: AppLanguage) => void;
  toggleMobileMenu: () => void;
};

export const useSettingsStore = create<AppSettings>()(
  persist(
    (set) => ({
      language: "ko",
      isMobileMenuOpen: false,
      setLanguage: (value) => set({ language: value }),
      toggleMobileMenu: () =>
        set((state) => ({
          isMobileMenuOpen: !state.isMobileMenuOpen,
        })),
    }),
    {
      name: "sketchfy-atlas-settings",
      partialize: (state) => ({ language: state.language }),
    },
  ),
);
