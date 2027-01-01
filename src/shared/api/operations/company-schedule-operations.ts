import { operation as everyoneSchedules } from "@/generated/company/get-api-v1-company-employee-schedules";
import { operation as mySchedule } from "@/generated/company/get-api-v1-company-me-schedule";
import { operation as teamSchedule } from "@/generated/company/get-api-v1-company-me-team-schedule";
import { operation as saveDayChange } from "@/generated/company/post-api-v1-company-users-publicid-day-changes";
import { operation as cancelDayChange } from "@/generated/company/post-api-v1-company-users-publicid-day-changes-daychangepublicid-cancel";
import { operation as previewDayChange } from "@/generated/company/post-api-v1-company-users-publicid-day-changes-preview";

/** Generated Company schedule reads, and the changes of a single day. */
export const companyScheduleOperations = {
  mySchedule,
  teamSchedule,
  everyoneSchedules,
  previewDayChange,
  saveDayChange,
  cancelDayChange,
};
