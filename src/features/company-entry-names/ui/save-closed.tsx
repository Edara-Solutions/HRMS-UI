import { useTranslation } from "react-i18next";

import type { ActionAvailability } from "@/shared/auth";

/** Why an open form cannot be saved just now; nothing while it can. */
export function SaveClosed({ availability }: { availability: ActionAvailability }) {
  const { t } = useTranslation("people");
  if (availability.state !== "disabled") return null;
  return (
    <p role="status" className="mt-2 text-sm">
      {t(`restriction.${availability.reason}`)}
    </p>
  );
}
