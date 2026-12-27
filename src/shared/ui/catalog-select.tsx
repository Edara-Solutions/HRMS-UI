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
  /** False when this person may not read the catalog: only a held entry is then shown. */
  readable: boolean;
  /** A translated line under the field saying what a choice here does. */
  hint?: string;
}

const NONE = "none";

/**
 * Picks an active catalog entry or none. A held deleted entry shows by name with a Deleted badge
 * and is never offered as an option; it stays the value until the user picks something else.
 * A held entry can always be cleared, whether or not the catalog can be read.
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
  readable,
  hint,
}: CatalogSelectProps) {
  if (!readable && !held) return null;
  const holdsDeleted = held?.deleted === true && value === held.publicId;
  const heldId = `${id}-held`;
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const listed = readable ? options : [];
  let placeholder = text.loading;
  if (failed) placeholder = text.unavailable;
  else if (listed && holdsDeleted) placeholder = error ? text.selectActive : text.change;
  // The held entry stays selectable while the list cannot name it.
  const kept =
    held && !held.deleted && !listed?.some((option) => option.value === held.publicId)
      ? [{ value: held.publicId, label: held.name }]
      : [];
  const known = listed !== undefined || Boolean(held);
  const describedBy = [holdsDeleted ? heldId : null, error ? errorId : null, hint ? hintId : null]
    .filter((part) => part !== null)
    .join(" ");

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{text.label}</Label>
      {holdsDeleted && (
        <p id={heldId} className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
          <span className="break-words">{held.name}</span>
          <Badge>{text.deleted}</Badge>
        </p>
      )}
      <EnumSelect
        id={id}
        value={known && !holdsDeleted ? (value ?? NONE) : undefined}
        placeholder={placeholder}
        options={[{ value: NONE, label: text.none }, ...kept, ...(listed ?? [])]}
        disabled={disabled || !known}
        aria-describedby={describedBy || undefined}
        onValueChange={(next) => onChange(next === NONE ? null : next)}
      />
      {failed && held && !holdsDeleted && (
        <p role="alert" className="text-xs text-[var(--color-danger)]">
          {text.unavailable}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-xs text-[var(--color-danger)]">
          {error}
        </p>
      )}
      {hint && (
        <p id={hintId} className="text-xs text-[var(--color-text-muted)]">
          {hint}
        </p>
      )}
    </div>
  );
}
