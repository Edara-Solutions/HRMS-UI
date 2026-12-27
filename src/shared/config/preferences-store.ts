import { z } from "zod";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { SupportedLocale } from "@/shared/i18n";

export type ThemeMode = "light" | "dark";
export type NotificationListStyle = "panel" | "sheet" | "flat";
export const NOTIFICATION_SOUNDS = ["handover", "marimba", "bubbles", "glass"] as const;
export type NotificationSound = (typeof NOTIFICATION_SOUNDS)[number];
export const NOTIFICATION_SOUND_CHOICES = [...NOTIFICATION_SOUNDS, "off"] as const;
export type NotificationSoundChoice = (typeof NOTIFICATION_SOUND_CHOICES)[number];
const DEFAULT_SOUND: NotificationSoundChoice = "handover";
export type ClockStyle = "24h" | "12h";
export type PreferenceScope = `${"company" | "platform"}:${string}`;
const presentationSchema = z
  .object({
    sidebarCollapsed: z.boolean(),
    notificationListStyle: z.enum(["panel", "sheet", "flat"]),
    // Fills in choices stored before sounds existed, and any sound removed since.
    notificationSound: z
      .enum(NOTIFICATION_SOUND_CHOICES)
      .default(DEFAULT_SOUND)
      .catch(DEFAULT_SOUND),
  })
  .strict();
const globalSchema = z.object({
  locale: z.enum(["en", "ar"]),
  theme: z.enum(["light", "dark"]),
  // Fills in choices stored before the clock existed.
  clock: z.enum(["24h", "12h"]).default("24h").catch("24h"),
});
const preferencesSchema = globalSchema
  .extend({
    scopes: z.record(z.string().regex(/^(company|platform):[0-9a-f-]{36}$/i), presentationSchema),
  })
  .strict();
export const defaultPresentation = {
  sidebarCollapsed: false,
  notificationListStyle: "panel",
  notificationSound: DEFAULT_SOUND,
} as const;
const defaults = { locale: "en", theme: "light", clock: "24h", scopes: {} } as const;

interface PreferencesState {
  locale: SupportedLocale;
  theme: ThemeMode;
  /** How times of day are shown. */
  clock: ClockStyle;
  scopes: Record<string, z.infer<typeof presentationSchema>>;
  /**
   * The zone the signed-in person sees instants in, published by the portal shell from their
   * identity. Not persisted: it belongs to the identity, not the device.
   */
  displayTimeZone: string | undefined;
  setDisplayTimeZone: (timeZone: string | undefined) => void;
  setLocale: (locale: SupportedLocale) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setClock: (clock: ClockStyle) => void;
  setPresentation: (
    scope: PreferenceScope,
    patch: Partial<z.infer<typeof presentationSchema>>,
  ) => void;
}

const STORAGE_KEY = "hrms-preferences:v2";

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      ...defaults,
      displayTimeZone: undefined,
      setDisplayTimeZone: (displayTimeZone) => set({ displayTimeZone }),
      setLocale: (locale) => set({ locale }),
      setTheme: (theme) => set({ theme }),
      setClock: (clock) => set({ clock }),
      toggleTheme: () => set((state) => ({ theme: state.theme === "light" ? "dark" : "light" })),
      setPresentation: (scope, patch) =>
        set((state) => {
          const candidate = preferencesSchema.safeParse({
            locale: state.locale,
            theme: state.theme,
            clock: state.clock,
            scopes: {
              ...state.scopes,
              [scope]: { ...(state.scopes[scope] ?? defaultPresentation), ...patch },
            },
          });
          return candidate.success ? { scopes: candidate.data.scopes } : {};
        }),
    }),
    {
      name: STORAGE_KEY,
      version: 2,
      storage: createJSONStorage(() => ({
        getItem: (name) => {
          const current = localStorage.getItem(name);
          if (current !== null) {
            try {
              const envelope = z
                .object({ version: z.literal(2), state: preferencesSchema })
                .parse(JSON.parse(current));
              return JSON.stringify(envelope);
            } catch {
              return JSON.stringify({ version: 2, state: defaults });
            }
          }
          return JSON.stringify({
            version: 2,
            state: defaults,
          });
        },
        setItem: (name, value) => localStorage.setItem(name, value),
        removeItem: (name) => localStorage.removeItem(name),
      })),
      partialize: ({ locale, theme, clock, scopes }) => ({ locale, theme, clock, scopes }),
    },
  ),
);

// Every tab follows a choice made in another one. Otherwise its next change would store its own
// older copy and undo that choice.
if (typeof window !== "undefined")
  window.addEventListener("storage", (event) => {
    if (event.storageArea === localStorage && (event.key === STORAGE_KEY || event.key === null))
      void usePreferencesStore.persist.rehydrate();
  });
