import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useTranslation } from "react-i18next";

export function BackToShifts() {
  const { t } = useTranslation("organization");
  return (
    <Link
      to="/company/shifts"
      className="inline-flex items-center gap-1.5 text-[13px] text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
    >
      <ArrowLeft aria-hidden="true" size={15} className="rtl:rotate-180" />
      {t("shifts.all")}
    </Link>
  );
}
