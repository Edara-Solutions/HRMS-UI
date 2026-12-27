import { useTranslation } from "react-i18next";

import { NOTIFICATION_SOUND_CHOICES } from "@/shared/config";

import { playNotificationSound } from "../lib/notification-sound";
import { useNotificationPreference } from "../model/use-notification-preference";

/** The sound choice. Pressing a sound chooses it and plays it, so nobody has to guess by name. */
export function NotificationSoundPicker() {
  const { t } = useTranslation("notification", { useSuspense: false });
  const { sound, setSound } = useNotificationPreference();

  return (
    <fieldset
      aria-describedby="notification-sound-hint"
      className="mt-4 border-t border-[var(--color-border)] pt-3"
    >
      <legend className="sr-only">{t("sound.title")}</legend>
      <p aria-hidden="true" className="text-[13px] font-medium text-[var(--color-text)]">
        {t("sound.title")}
      </p>
      <p
        id="notification-sound-hint"
        className="mt-0.5 text-xs leading-snug text-[var(--color-text-muted)]"
      >
        {t("sound.hint")}
      </p>
      <div className="mt-2 flex flex-col">
        {NOTIFICATION_SOUND_CHOICES.map((choice) => (
          <label
            key={choice}
            className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-[var(--radius-sm)] px-1.5 text-[13px] text-[var(--color-text)] hover:bg-[var(--color-surface-2)]"
          >
            <input
              type="radio"
              name="notification-sound"
              checked={choice === sound}
              onChange={() => setSound(choice)}
              // A click also comes from the arrow keys, and from pressing the chosen sound again.
              onClick={() => {
                if (choice !== "off") playNotificationSound(choice);
              }}
              className="size-4 shrink-0 cursor-pointer accent-[var(--color-primary)]"
            />
            {t(`sound.${choice}`)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
