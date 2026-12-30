import {
  companyPeopleOperations as operations,
  companyQueryKey,
  requestCompanyOperation,
  sendCompanyCommand,
} from "@/shared/api";
import type { AddressSource } from "@/widgets/home-address";

/** Where someone else's home address is read and written. */
export function personAddressSource(actor: string, publicId: string): AddressSource {
  const params = { userPublicId: publicId };
  return {
    queryKey: companyQueryKey(actor, operations.userAddress, publicId),
    read: (signal) => requestCompanyOperation(operations.userAddress, { params }, signal),
    save: (address) =>
      requestCompanyOperation(operations.setUserAddress, { params, body: { address } }),
    remove: () => sendCompanyCommand(operations.clearUserAddress, { params }),
  };
}
