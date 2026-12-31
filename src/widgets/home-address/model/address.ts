import type { QueryKey } from "@tanstack/react-query";

import type { companyPeopleOperations as operations, OperationResult } from "@/shared/api";

export type HomeAddressValue = NonNullable<
  OperationResult<typeof operations.userAddress>["address"]
>;

/** Where one person's address is read and written. */
export interface AddressSource {
  queryKey: QueryKey;
  read: (signal: AbortSignal) => Promise<{ address: HomeAddressValue | null }>;
  save: (address: HomeAddressValue) => Promise<{ address: HomeAddressValue | null }>;
  remove: () => Promise<unknown>;
}

export const addressFields = ["addressLine", "city", "postalCode", "country"] as const;
export type AddressField = (typeof addressFields)[number];
export type AddressDraft = Record<AddressField, string>;

/** The server's limits; a country comes from a list. */
export const addressLimits = { addressLine: 255, city: 120, postalCode: 20 } as const;

export const draftOf = (address: HomeAddressValue | null): AddressDraft => ({
  addressLine: address?.addressLine ?? "",
  city: address?.city ?? "",
  postalCode: address?.postalCode ?? "",
  country: address?.country ?? "",
});

/** What would be sent for what is typed. */
export function addressOf(draft: AddressDraft): HomeAddressValue {
  return {
    addressLine: draft.addressLine.trim(),
    city: draft.city.trim(),
    country: draft.country.trim(),
    postalCode: draft.postalCode.trim() || null,
  };
}

/** The required fields left empty, in the order they are shown. */
export const missingFields = (draft: AddressDraft): AddressField[] =>
  addressFields.filter((field) => field !== "postalCode" && !draft[field].trim());

export const isSameAddress = (draft: AddressDraft, address: HomeAddressValue | null) =>
  addressFields.every((field) => draft[field].trim() === draftOf(address)[field].trim());
