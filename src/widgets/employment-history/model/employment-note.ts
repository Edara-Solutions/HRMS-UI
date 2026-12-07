import { companyPeopleOperations as operations } from "@/shared/api";

/** The longest leaving note the server accepts, read from the create contract. */
export const employmentNoteMaxLength =
  operations.createUser.requestSchema.shape.body.shape.terminationNote.unwrap().maxLength ?? 1000;
