import type { ReactNode } from "react";
import { Badge } from "@/shared/ui/badge";
import { EnumSelect } from "@/shared/ui/enum-select";
import { Label } from "@/shared/ui/label";

/** A catalog entry as a user response embeds it; a deleted entry keeps its name to show. */
export interface HeldEntry {
  publicId: string;
  name: string;
  deleted: boolean;
}

/** Already-translated copy, so this primitive stays free of any one catalog's wording. */
export interface CatalogSelectText {
  label: string;
  none: string;
  loading: string;
  unavailable: string;
  deleted: string;
  /** Prompt beside a held deleted entry when nothing forces a choice. */
  change: string;
  /** Prompt beside a held deleted entry when the form needs a replacement. */
  selectActive: string;
}

interface CatalogSelectProps {
  id: string;
  value: string | null;
  onChange: (publicId: string | null) => void;
  /** Active entries; `undefined` while they load. */
  options: readonly { value: string; label: string }[] | undefined;
  failed: boolean;
  text: CatalogSelectText;
  /** The entry the employee holds now, so a deleted one still shows by name. */
  held?: HeldEntry | null;
  /** A translated message shown on the field when it needs the user's attention. */
  error?: string;
  disabled?: boolean;
  /** An explanation beside the label, such as an info tip. */
  labelHint?: ReactNode;
}

const NONE = "none";

/**
 * Picks an active catalog entry or none. A held deleted entry shows by name with a Deleted badge
 * and is never offered as an option; it stays the value until the user picks something else.
 */
export function CatalogSelect({
  id,
  value,
  onChange,
  options,
  failed,
  text,
  held,
  error,
  disabled,
  labelHint,
}: CatalogSelectProps) {
  const holdsDeleted = held?.deleted === true && value === held.publicId;
  const heldId = `${id}-held`;
  const errorId = `${id}-error`;
  let placeholder = text.loading;
  if (failed) placeholder = text.unavailable;
  else if (options && holdsDeleted) placeholder = error ? text.selectActive : text.change;
  const describedBy = [holdsDeleted ? heldId : null, error ? errorId : null]
    .filter((part) => part !== null)
    .join(" ");

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <Label htmlFor={id}>{text.label}</Label>
        {labelHint}
      </div>
      {holdsDeleted && (
        <p id={heldId} className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
          <span className="break-words">{held.name}</span>
          <Badge>{text.deleted}</Badge>
        </p>
      )}
      <EnumSelect
        id={id}
        value={options && !holdsDeleted ? (value ?? NONE) : undefined}
        placeholder={placeholder}
        options={[{ value: NONE, label: text.none }, ...(options ?? [])]}
        disabled={disabled || !options}
        aria-describedby={describedBy || undefined}
        onValueChange={(next) => onChange(next === NONE ? null : next)}
      />
      {error && (
        <p id={errorId} className="text-xs text-[var(--color-danger)]">
          {error}
        </p>
      )}
    </div>
  );
}
