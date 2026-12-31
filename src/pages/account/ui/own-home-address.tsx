import { HomeAddress } from "@/widgets/home-address";

import type { SelfIdentity, SelfService } from "../api/self-service";

interface OwnHomeAddressProps {
  identity: SelfIdentity;
  service: SelfService;
}

/** A Company employee's own home address. Platform accounts have none. */
export function OwnHomeAddress({ identity, service }: OwnHomeAddressProps) {
  const own = service.address;
  return own ? (
    <HomeAddress
      source={{ queryKey: [identity.audience, identity.publicId, "self-address"], ...own }}
      change="open"
      autofill
    />
  ) : null;
}
