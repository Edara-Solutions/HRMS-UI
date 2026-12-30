import { Check, ChevronDown, Search, X } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";

import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

export interface SearchableSelectOption {
  value: string;
  label: string;
}

interface SearchableSelectProps {
  id: string;
  value?: string;
  options: SearchableSelectOption[];
  placeholder: string;
  searchPlaceholder: string;
  emptyText: string;
  onValueChange: (value: string | undefined) => void;
  allowClear?: boolean;
  disabled?: boolean;
  /**
   * Searches on the server instead: each keystroke is reported and `options` are shown as given,
   * already matched. Used when the full list is too large to load.
   */
  onQueryChange?: (query: string) => void;
  /** The chosen value's label when `options` (one page of matches) may not contain it. */
  selectedLabel?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}

export function SearchableSelect({
  id,
  value,
  options,
  placeholder,
  searchPlaceholder,
  emptyText,
  onValueChange,
  allowClear = false,
  disabled = false,
  onQueryChange,
  selectedLabel,
  "aria-invalid": invalid,
  "aria-describedby": describedBy,
}: SearchableSelectProps) {
  const listboxId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selectedOption = options.find((option) => option.value === value);
  const normalizedQuery = query.trim().toLowerCase();
  const visibleOptions =
    normalizedQuery && !onQueryChange
      ? options.filter(
          (option) =>
            option.value.toLowerCase().includes(normalizedQuery) ||
            option.label.toLowerCase().includes(normalizedQuery),
        )
      : options;
  const shownLabel = selectedOption?.label ?? selectedLabel;

  function changeQuery(next: string) {
    setQuery(next);
    onQueryChange?.(next);
  }

  useEffect(() => {
    if (!open) return;

    // Inside a scrolling dialog the list can open below what is visible.
    listRef.current?.scrollIntoView?.({ block: "nearest" });

    function handlePointerDown(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (rootRef.current?.contains(target)) return;
      setOpen(false);
    }

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [open]);

  /** Closes from inside the list, where the focused element is about to go away. */
  function close() {
    changeQuery("");
    setOpen(false);
    triggerRef.current?.focus();
  }

  /** Only the list closes: a dialog around it stays open. */
  function closeOnEscape(event: KeyboardEvent) {
    if (!open || event.key !== "Escape") return;
    event.preventDefault();
    close();
  }

  function selectOption(nextValue: string) {
    onValueChange(nextValue);
    close();
  }

  function clearValue() {
    onValueChange(undefined);
    close();
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        disabled={disabled}
        onClick={() => setOpen((previous) => !previous)}
        onKeyDown={closeOnEscape}
        className={cn(
          "flex h-[34px] w-full items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] ps-3 pe-2.5 text-[13px] text-[var(--color-text)] outline-none transition-colors focus-visible:outline-none focus-visible:border-[color-mix(in_srgb,var(--color-primary)_50%,var(--color-border))] focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--color-primary)_20%,transparent)] disabled:cursor-not-allowed disabled:opacity-60",
          open && "border-[var(--color-primary)]",
        )}
      >
        <span
          className={cn(
            "min-w-0 flex-1 truncate text-start",
            !shownLabel && "text-[var(--color-text-faint)]",
          )}
        >
          {shownLabel ?? placeholder}
        </span>
        <ChevronDown
          size={14}
          className={cn(
            "shrink-0 text-[var(--color-text-muted)] transition-transform duration-[var(--motion-fast)]",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          ref={listRef}
          id={listboxId}
          role="listbox"
          tabIndex={-1}
          aria-labelledby={id}
          onKeyDown={closeOnEscape}
          className="absolute z-[70] mt-1 w-full rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-2 shadow-[var(--shadow-md)]"
        >
          <div className="relative">
            <Search
              size={13}
              className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]"
              aria-hidden="true"
            />
            <Input
              value={query}
              placeholder={searchPlaceholder}
              autoFocus
              className="ps-7"
              onChange={(event) => changeQuery(event.target.value)}
              // Enter must not submit a form around the picker.
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
            />
          </div>

          <div className="scrollbar-calm mt-2 max-h-52 overflow-y-auto">
            {allowClear && value && (
              <Button
                intent="utility"
                type="button"
                size="sm"
                leadingIcon={<X size={13} />}
                className="mb-1 w-full justify-start"
                onClick={clearValue}
              >
                Clear selection
              </Button>
            )}
            {visibleOptions.length > 0 ? (
              visibleOptions.map((option) => {
                const isSelected = option.value === value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => selectOption(option.value)}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-[var(--radius-md)] px-2.5 py-1.5 text-start text-[13px] text-[var(--color-text)] transition-colors hover:bg-[var(--color-surface-2)]",
                      isSelected && "bg-[var(--color-primary-soft)] text-[var(--color-primary)]",
                    )}
                  >
                    <span className="truncate">{option.label}</span>
                    {isSelected && <Check size={14} className="shrink-0" aria-hidden="true" />}
                  </button>
                );
              })
            ) : (
              <p className="px-2.5 py-3 text-center text-xs text-[var(--color-text-faint)]">
                {emptyText}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
