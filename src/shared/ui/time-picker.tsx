import {
  type CSSProperties,
  type KeyboardEvent,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal, flushSync } from "react-dom";

import type { ClockStyle } from "@/shared/config";
import { cn } from "@/shared/lib/cn";

import { Input } from "./input";

/** Every word the picker renders, so a caller can hand it copy already in the reader's locale. */
export interface TimePickerText {
  list: string;
  invalid: string;
  am: string;
  pm: string;
}

const defaultText: TimePickerText = {
  list: "Times",
  invalid: "Enter a time, for example 09:30.",
  am: "AM",
  pm: "PM",
};

const HIDDEN_LIST_STYLE: CSSProperties = { position: "fixed", visibility: "hidden" };
const LIST_HEIGHT = 240;

/** Arabic-Indic and extended Arabic-Indic digits, as an Arabic keyboard types them. */
const westernDigits = (value: string) =>
  value.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) & 0xf));

const toTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** "17:00" as "5:00 PM". */
export function toTwelveHour(time: string, am: string, pm: string) {
  const hour = Number(time.slice(0, 2));
  return `${hour % 12 || 12}${time.slice(2)} ${hour < 12 ? am : pm}`;
}

/** Arabic writes morning as ص and evening as م; both are read whatever the clock shows. */
const latinHalves = (value: string) => value.replace(/ص$/, "am").replace(/م$/, "pm");

/** Reads 9, 930, 9:30, 21:30, 9pm and 5:30 م as "HH:mm"; undefined when it is not a time. */
function parseTime(value: string): string | undefined {
  const match = /^(\d{1,2})(?::?(\d{2}))?\s*(?:([ap])\.?(?:m\.?)?)?$/i.exec(
    latinHalves(westernDigits(value).trim()),
  );
  if (!match) return undefined;
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? "0");
  const half = match[3]?.toLowerCase();
  if (half) {
    if (hour < 1 || hour > 12) return undefined;
    hour = (hour % 12) + (half === "p" ? 12 : 0);
  }
  return hour > 23 || minute > 59 ? undefined : toTime(hour * 60 + minute);
}

/** Minutes between the listed times. Any minute can still be typed. */
const STEP = 30;

/** The listed steps, plus the current value when it falls between two of them. */
function timeOptions(value: string | undefined) {
  const options = Array.from({ length: 1440 / STEP }, (_, index) => toTime(index * STEP));
  if (!value || options.includes(value)) return options;
  return [...options, value].sort();
}

interface TimePickerProps {
  "aria-label": string;
  /** "HH:mm" on a 24-hour clock. */
  value: string | undefined;
  /** Given undefined when the box is emptied or holds something that is not a time. */
  onChange: (nextValue: string | undefined) => void;
  invalid?: boolean;
  "aria-describedby"?: string;
  /** How times are shown. The value stays "HH:mm" on either clock. */
  clock?: ClockStyle;
  text?: Partial<TimePickerText>;
  /** A short note beside a listed time, such as that it falls on the next day. */
  describeOption?: (time: string) => string | undefined;
}

/** A time of day without a date: typed into one box, or chosen from the list under it. */
export function TimePicker({
  "aria-label": ariaLabel,
  value,
  onChange,
  invalid = false,
  "aria-describedby": describedBy,
  clock = "24h",
  text,
  describeOption,
}: TimePickerProps) {
  const copy = { ...defaultText, ...text };
  const inputId = useId();
  const listId = `${inputId}-list`;
  const errorId = `${inputId}-error`;
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  /** What the person has typed and not yet had read; null shows the value. */
  const [typed, setTyped] = useState<string | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [style, setStyle] = useState<CSSProperties>(HIDDEN_LIST_STYLE);
  const options = timeOptions(value);
  const twelve = clock === "12h";
  const shown = (time: string) => (twelve ? toTwelveHour(time, copy.am, copy.pm) : time);
  // Arabic words for the half of the day read after the digits only from right to left.
  const direction = twelve && /[\u0600-\u06FF]/.test(copy.am) ? "rtl" : "ltr";

  // A new value from outside replaces whatever was left in the box.
  const [previousValue, setPreviousValue] = useState(value);
  if (value !== previousValue) {
    setPreviousValue(value);
    if (value !== undefined) {
      setTyped(null);
      setUnreadable(false);
    }
  }

  function commit() {
    if (typed === null) return;
    const time = parseTime(typed);
    if (time || !typed.trim()) {
      setTyped(null);
      setUnreadable(false);
    } else setUnreadable(true);
    if (time !== value) onChange(time);
  }

  function show() {
    if (open) return;
    const current = (typed === null ? value : parseTime(typed)) ?? "09:00";
    setHighlighted(options.find((option) => option >= current) ?? options[0]);
    setOpen(true);
  }

  function pick(time: string) {
    setTyped(null);
    setUnreadable(false);
    setOpen(false);
    if (time !== value) onChange(time);
  }

  function move(amount: number) {
    const index = highlighted ? options.indexOf(highlighted) : -1;
    const from = index >= 0 ? index : Math.max(0, options.indexOf(value ?? "09:00"));
    setHighlighted(options[(from + amount + options.length) % options.length]);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) show();
      else move(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter") {
      if (open) {
        event.preventDefault();
        if (highlighted) pick(highlighted);
        else {
          commit();
          setOpen(false);
        }
      } else {
        // The form submits after this handler, so it must already hold the typed time.
        flushSync(commit);
      }
    } else if (event.key === "Escape" && open) {
      // Marked as handled so that a dialog around the picker stays open.
      event.preventDefault();
      setOpen(false);
    } else if (event.key === "Tab") setOpen(false);
  }

  useLayoutEffect(() => {
    const input = inputRef.current;
    const list = listRef.current;
    if (!open || !input || !list) {
      setStyle(HIDDEN_LIST_STYLE);
      return;
    }
    const rect = input.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 8;
    const above = rect.top - 8;
    const flip = Math.min(list.scrollHeight, LIST_HEIGHT) > below && above > below;
    setStyle({
      position: "fixed",
      ...(flip ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
      ...(document.documentElement.dir === "rtl"
        ? { right: window.innerWidth - rect.right }
        : { left: rect.left }),
      minWidth: Math.max(rect.width, 112),
      maxHeight: Math.min(LIST_HEIGHT, flip ? above : below),
    });
  }, [open]);

  // Scrolls the list alone: scrollIntoView would move the page or a dialog around it.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!open || !list || style.visibility === "hidden") return;
    const target = highlighted ?? parseTime(typed ?? "") ?? value;
    const index = options.findIndex((option) => target !== undefined && option >= target);
    const option = list.children[index];
    if (!(option instanceof HTMLElement)) return;
    const top = option.offsetTop - list.clientHeight / 2 + option.offsetHeight / 2;
    list.scrollTop = top;
  }, [open, style, highlighted, typed]);

  const closeOnOutside = useEffectEvent((event: Event) => {
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (listRef.current?.contains(target) || inputRef.current === target) return;
    setOpen(false);
  });

  useEffect(() => {
    if (!open) return;
    document.addEventListener("mousedown", closeOnOutside);
    window.addEventListener("scroll", closeOnOutside, true);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      window.removeEventListener("scroll", closeOnOutside, true);
    };
  }, [open]);

  const optionId = (time: string) => `${listId}-${time.replace(":", "")}`;

  return (
    <div className={twelve ? "w-[6.25rem]" : "w-[4.75rem]"}>
      <Input
        ref={inputRef}
        id={inputId}
        dir={direction}
        role="combobox"
        autoComplete="off"
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && highlighted ? optionId(highlighted) : undefined}
        aria-invalid={invalid || unreadable || undefined}
        aria-describedby={cn(unreadable && errorId, invalid && describedBy) || undefined}
        placeholder="--:--"
        value={typed ?? (value ? shown(value) : "")}
        className="px-2 text-center tabular-nums disabled:cursor-not-allowed disabled:opacity-60"
        onFocus={(event) => event.target.select()}
        onClick={show}
        onChange={(event) => {
          setTyped(event.target.value);
          setUnreadable(false);
          // Enter now takes what was typed rather than a listed time.
          setHighlighted(null);
        }}
        onBlur={() => {
          commit();
          setOpen(false);
        }}
        onKeyDown={handleKeyDown}
      />
      {unreadable && (
        <p id={errorId} role="alert" className="mt-1 text-xs text-[var(--color-danger)]">
          {copy.invalid}
        </p>
      )}
      {open &&
        createPortal(
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={copy.list}
            style={style}
            className="scrollbar-calm z-[70] overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-1 shadow-[var(--shadow-md)]"
          >
            {options.map((time) => (
              <div
                key={time}
                id={optionId(time)}
                role="option"
                tabIndex={-1}
                aria-selected={time === value}
                // Keeps focus in the box, so that choosing does not count as leaving it.
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setHighlighted(time)}
                onClick={() => pick(time)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") pick(time);
                }}
                className={cn(
                  "cursor-pointer whitespace-nowrap rounded-[var(--radius-md)] px-2.5 py-1.5 text-[13px] tabular-nums text-[var(--color-text)]",
                  time === highlighted && "bg-[var(--color-surface-2)]",
                  time === value && "bg-[var(--color-primary-soft)] text-[var(--color-primary)]",
                )}
              >
                <bdi dir={direction}>{shown(time)}</bdi>
                {describeOption?.(time) && (
                  <span className="ms-2 text-[11px] text-[var(--color-text-muted)]">
                    {" "}
                    {describeOption(time)}
                  </span>
                )}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
