import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { nameLanguageOf, otherLanguage } from "@/shared/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

import type { NameRefusal } from "../model/duplicate-name";
import type { EntryNameValues } from "../model/entry-names-form";

interface EntryNameFieldsProps {
  idPrefix: string;
  label: string;
  /** Translated; shown when the main name is missing. */
  requiredMessage: string;
  busy: boolean;
  disabled?: boolean;
  refusal?: NameRefusal | null;
  focusSecondName?: boolean;
}

/** The name and its optional other-language name, inside a react-hook-form `FormProvider`. */
export function EntryNameFields({
  idPrefix,
  label,
  requiredMessage,
  busy,
  disabled = busy,
  refusal,
  focusSecondName = false,
}: EntryNameFieldsProps) {
  const { t } = useTranslation("organization");
  const locale = usePreferencesStore((state) => state.locale);
  const { control, register, getValues, setFocus, formState } = useFormContext<EntryNameValues>();
  const [name, secondName] = useWatch({ control, name: ["name", "secondName"] });
  const [open, setOpen] = useState(() => focusSecondName || getValues("secondName") !== "");
  const [focusRequested, setFocusRequested] = useState(focusSecondName);
  const focusFrame = useRef(0);
  const language = otherLanguage(name.trim() ? nameLanguageOf(name) : locale);
  // A second name can arrive after opening, when the record is read again; once shown it stays.
  if (!open && secondName !== "") setOpen(true);
  const refusedField = refusal?.field;
  const showSecond = open || refusedField === "secondName";

  // A frame later, so a dialog opening in the same commit has recorded its trigger first.
  useEffect(() => {
    if (!focusRequested) return;
    focusFrame.current = requestAnimationFrame(() => setFocus("secondName"));
    return () => cancelAnimationFrame(focusFrame.current);
  }, [focusRequested, setFocus]);

  // Inputs are disabled while saving and cannot take focus until it is over.
  useEffect(() => {
    if (busy || !refusedField) return;
    cancelAnimationFrame(focusFrame.current);
    setFocus(refusedField);
  }, [busy, refusedField, setFocus]);

  function errorFor(field: keyof EntryNameValues) {
    const code = formState.errors[field]?.message;
    if (code === "required") return requiredMessage;
    if (code === "tooLong") return t("names.error.tooLong");
    if (code === "language") return t(`names.error.language.${language}`);
    return refusedField === field ? refusal?.message : undefined;
  }

  function field(key: keyof EntryNameValues, id: string, text: string, value: string) {
    const error = errorFor(key);
    return (
      <div className="space-y-1.5">
        <Label htmlFor={id}>{text}</Label>
        <Input
          id={id}
          disabled={disabled}
          maxLength={120}
          required={key === "name"}
          dir={value ? "auto" : undefined}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          // Correcting the main name re-checks the second name's language.
          {...register(key, key === "name" ? { deps: "secondName" } : undefined)}
        />
        {error && (
          <p id={`${id}-error`} role="alert" className="text-xs text-[var(--color-danger)]">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {field("name", `${idPrefix}-name`, label, name)}
      {showSecond ? (
        <div className="pt-2.5">
          {field("secondName", `${idPrefix}-second-name`, t(`names.field.${language}`), secondName)}
        </div>
      ) : (
        <Button
          variant="link"
          size="xs"
          leadingIcon={<Plus aria-hidden="true" size={13} />}
          disabled={disabled}
          onClick={() => {
            setOpen(true);
            setFocusRequested(true);
          }}
        >
          {t(`names.addName.${language}`)}
        </Button>
      )}
    </div>
  );
}
