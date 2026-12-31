import { useCompanyAccess } from "@/shared/api";
import { HomeAddress } from "@/widgets/home-address";

import { personAddressSource } from "../api/address";
import type { PersonRecord } from "../model/person";

/** Someone's home address, for those allowed to see addresses. */
export function PersonAddress({ person }: { person: PersonRecord }) {
  const access = useCompanyAccess();
  const actor = access.user?.publicId ?? "";
  const reads = access.availability("GET /api/v1/company/users/{userPublicId}/address");
  const writes = access.availability("PUT /api/v1/company/users/{userPublicId}/address");
  // Without the right there is no section, and nothing that hints at one.
  if (reads.state !== "enabled") return null;
  const self = actor === person.publicId;
  return (
    <HomeAddress
      key={person.publicId}
      source={personAddressSource(actor, person.publicId)}
      person={self ? undefined : person.firstName}
      // Nobody is told of their own change, and notices reach only these two statuses.
      told={!self && (person.status === "ACTIVE" || person.status === "PROBATION")}
      change={writes.state === "enabled" ? "open" : writes.state === "hidden" ? "none" : "paused"}
    />
  );
}
