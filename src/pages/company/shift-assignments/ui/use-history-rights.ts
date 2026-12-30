import { useCompanyAccess } from "@/shared/api";

/** What the reader may do with someone's history. The server decides each request again. */
export function useHistoryRights() {
  const { availability } = useCompanyAccess();
  const assigns = availability("POST /api/v1/company/users/{publicId}/shift-assignments").state;
  const corrects = availability(
    "POST /api/v1/company/users/{publicId}/shift-assignments/corrections",
  ).state;
  return {
    reads:
      availability("GET /api/v1/company/users/{publicId}/shift-assignments").state === "enabled",
    /** Reasons go by the permission alone, whatever else restricts writing. */
    seesReasons: corrects !== "hidden",
    corrects: corrects === "enabled" && assigns === "enabled",
    cancels: assigns === "enabled",
  };
}
