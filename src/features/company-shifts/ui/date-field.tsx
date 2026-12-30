import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { DatePicker } from "@/shared/ui/date-picker";

interface DateFieldProps {
  id: string;
  label: string;
  /** What the picker says it is for. */
  description: string;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
  today: string;
  min?: string;
  max?: string;
  /** What an empty field says, when that is an answer and not a question. */
  placeholder?: string;
}

/** A date of a Shift change, in the reader's language, the week beginning on Sunday. */
export function DateField({ description, placeholder, ...field }: DateFieldProps) {
  const { t } = useTranslation(["organization", "common"]);
  const locale = usePreferencesStore((state) => state.locale);
  return (
    <div className="w-48">
      <DatePicker
        {...field}
        locale={locale}
        numberingSystem="latn"
        weekStartsOn={0}
        messageSpace={false}
        text={{
          description,
          placeholder: placeholder ?? t("shifts.when.choose"),
          previousMonth: t("common:datePicker.previousMonth"),
          nextMonth: t("common:datePicker.nextMonth"),
          clear: t("common:datePicker.clear"),
          cancel: t("common:datePicker.cancel"),
          apply: t("common:datePicker.apply"),
        }}
      />
    </div>
  );
}
