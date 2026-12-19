import { useMemo } from "react";

import { SearchableSelect, type SearchableSelectOption } from "@/shared/ui/searchable-select";

/** The option that stands for "no zone of my own": null on the wire. */
const INHERIT = "inherit";

interface TimeZoneSelectProps {
  id: string;
  value: string | null;
  onChange: (timeZone: string | null) => void;
  /** Offers a first option meaning "keep the zone above" (null), labelled with this text. */
  inheritLabel?: string;
  placeholder: string;
  searchPlaceholder: string;
  emptyText: string;
  disabled?: boolean;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}

function offsetOf(timeZone: string, at: Date): string {
  const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(at)
    .find((item) => item.type === "timeZoneName");
  return part?.value.replace("GMT", "UTC") ?? "UTC";
}

let cachedZoneOptions: SearchableSelectOption[] | undefined;

/**
 * Every IANA zone the browser knows, labelled with its offset when first listed, e.g.
 * "Asia/Dubai (UTC+04:00)". Built once per page load: it costs one formatter per zone.
 */
function zoneOptions(): SearchableSelectOption[] {
  cachedZoneOptions ??= Array.from(new Set([...Intl.supportedValuesOf("timeZone"), "UTC"]))
    .sort()
    .map((zone) => ({
      value: zone,
      label: `${zone.replaceAll("_", " ")} (${offsetOf(zone, new Date())})`,
    }));
  return cachedZoneOptions;
}

/** A searchable list of IANA timezones, optionally led by an "inherit" choice. */
export function TimeZoneSelect({
  id,
  value,
  onChange,
  inheritLabel,
  placeholder,
  searchPlaceholder,
  emptyText,
  disabled = false,
  ...aria
}: TimeZoneSelectProps) {
  const options = useMemo(() => {
    const zones = zoneOptions();
    return inheritLabel ? [{ value: INHERIT, label: inheritLabel }, ...zones] : zones;
  }, [inheritLabel]);

  return (
    <SearchableSelect
      id={id}
      value={value ?? (inheritLabel ? INHERIT : undefined)}
      options={options}
      placeholder={placeholder}
      searchPlaceholder={searchPlaceholder}
      emptyText={emptyText}
      disabled={disabled}
      {...aria}
      onValueChange={(next) => onChange(next === undefined || next === INHERIT ? null : next)}
    />
  );
}
