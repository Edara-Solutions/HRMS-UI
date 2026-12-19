import { type ReactNode, type Ref, useEffect, useState } from "react";
import type { State } from "react-country-state-city/dist/cjs/types/index";

import { LocationSelectContent } from "@/shared/ui/location-select-content";
import { loadCountries, loadStates } from "@/shared/ui/location-select-data";
import { Select, SelectTrigger, SelectValue } from "@/shared/ui/select";

interface StateSelectProps {
  country: string;
  value: string;
  onValueChange: (value: string) => void;
  id?: string;
  placeholder?: string;
  loadingPlaceholder?: string;
  unavailablePlaceholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  fallback?: ReactNode;
  disabled?: boolean;
  onBlur?: () => void;
  ref?: Ref<HTMLButtonElement>;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}

export function StateSelect({
  country,
  value,
  onValueChange,
  id,
  placeholder = "Select state",
  loadingPlaceholder = "Loading states",
  unavailablePlaceholder = placeholder,
  searchPlaceholder = "Search states",
  emptyMessage = "No states found",
  fallback,
  disabled = false,
  onBlur,
  ref,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: StateSelectProps) {
  const [states, setStates] = useState<State[]>([]);
  const [isLoading, setIsLoading] = useState(Boolean(country));

  useEffect(() => {
    let isActive = true;

    if (!country) {
      setStates([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    loadCountries()
      .then((countries) => {
        const selectedCountry = countries.find((item) => item.name === country);
        if (!selectedCountry) return [];
        return loadStates(selectedCountry.id);
      })
      .then((nextStates) => {
        if (isActive) setStates(nextStates);
      })
      .finally(() => {
        if (isActive) setIsLoading(false);
      });

    return () => {
      isActive = false;
    };
  }, [country]);

  if (fallback && country && !isLoading && states.length === 0) return fallback;

  return (
    <Select
      value={value}
      onValueChange={onValueChange}
      disabled={disabled || !country || isLoading || states.length === 0}
    >
      <SelectTrigger
        id={id}
        ref={ref}
        onBlur={onBlur}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
      >
        <SelectValue
          placeholder={
            value ||
            (isLoading
              ? loadingPlaceholder
              : country && !states.length
                ? unavailablePlaceholder
                : placeholder)
          }
        />
      </SelectTrigger>
      <LocationSelectContent
        searchPlaceholder={searchPlaceholder}
        emptyMessage={emptyMessage}
        options={states.map((state) => ({
          value: state.name,
          searchText: state.name,
          label: state.name,
        }))}
      />
    </Select>
  );
}
