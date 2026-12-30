import { useTranslation } from "react-i18next";

/** Who the server says would be notified of a change, in words. */
export function useToldWords() {
  const { t } = useTranslation("shift-assignments");
  return ({ employees, managers }: { employees: number; managers: number }) => {
    const values = {
      people: t("many.people", { count: employees }),
      managers: t("many.managers", { count: managers }),
    };
    if (employees && managers) return t("many.told.both", values);
    if (employees) return t("many.told.employees", values);
    return managers ? t("many.told.managers", values) : t("told.none");
  };
}
