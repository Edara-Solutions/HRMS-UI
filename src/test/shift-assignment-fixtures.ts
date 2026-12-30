import type { companyPeopleOperations, OperationResult } from "@/shared/api";

type PeopleSchedules = OperationResult<typeof companyPeopleOperations.peopleSchedules>;
export type ScheduledPerson = PeopleSchedules["items"][number];
export type SchedulePeriod = ScheduledPerson["periods"][number];
type Preview = OperationResult<typeof companyPeopleOperations.previewShiftAssignment>;

export const shiftIds = {
  office: "a0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
  night: "b1d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
  early: "c2d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
} as const;

export const scheduledIds = {
  omar: "0a111111-1111-4111-8111-111111111111",
  mona: "0b222222-2222-4222-8222-222222222222",
} as const;

export const branchId = "0c333333-3333-4333-8333-333333333333";
export const departmentId = "0d444444-4444-4444-8444-444444444444";

const shiftNames = {
  office: {
    name: "Office",
    secondName: "المكتب",
    assignment: "0e555555-5555-4555-8555-555555555551",
  },
  night: { name: "Night", secondName: "ليلية", assignment: "0e555555-5555-4555-8555-555555555552" },
  early: { name: "Early", secondName: "مبكرة", assignment: "0e555555-5555-4555-8555-555555555553" },
} as const;

/** A period of a Shift, or of no schedule. `null` as the assignment marks the one being made. */
export function period(
  shift: keyof typeof shiftNames | null,
  startsOn: string,
  endsOn: string | null = null,
  assignmentPublicId: string | null = shift && shiftNames[shift].assignment,
): SchedulePeriod {
  return {
    startsOn,
    endsOn,
    assignmentPublicId,
    shiftPublicId: shift && shiftIds[shift],
    shiftName: shift && shiftNames[shift].name,
    shiftNameLanguage: shift && "en",
    shiftSecondName: shift && shiftNames[shift].secondName,
  };
}

const catalogEntry = (publicId: string, name: string) => ({
  publicId,
  name,
  nameLanguage: "en" as const,
  secondName: null,
  deleted: false,
});

export function scheduledPerson(patch: Partial<ScheduledPerson> = {}): ScheduledPerson {
  return {
    publicId: scheduledIds.omar,
    name: "Omar Nabil",
    employeeCode: "EMP-7",
    hireDate: "2025-01-05",
    today: "2026-12-29",
    branch: catalogEntry(branchId, "Cairo"),
    department: catalogEntry(departmentId, "Finance"),
    noSchedule: false,
    endsSoon: false,
    current: period("office", "2026-12-29"),
    next: null,
    periods: [period("office", "2026-12-29", "2026-12-29")],
    assignments: [],
    dayChanges: [],
    ...patch,
  };
}

/** Someone with nothing assigned. */
export const unscheduledPerson = () =>
  scheduledPerson({
    publicId: scheduledIds.mona,
    name: "Mona Hassan",
    employeeCode: "EMP-9",
    noSchedule: true,
    current: period(null, "2025-01-05"),
    periods: [period(null, "2026-12-29", "2026-12-29")],
  });

export function peopleSchedulesBody(
  items: ScheduledPerson[],
  meta: Partial<PeopleSchedules["meta"]> = {},
): PeopleSchedules {
  return {
    from: "2026-12-29",
    to: "2026-12-29",
    counts: {
      noSchedule: items.filter((person) => person.noSchedule).length,
      endsSoon: items.filter((person) => person.endsSoon).length,
    },
    items,
    meta: {
      mode: "page",
      page: 1,
      pageSize: 25,
      totalItems: items.length,
      totalPages: items.length ? 1 : 0,
      ...meta,
    },
  };
}

export function assignmentPreviewBody(patch: Partial<Preview> = {}): Preview {
  return {
    periods: [period("night", "2026-12-29", null, null)],
    currentPeriods: [],
    replacedPublicIds: [],
    notified: { employee: true, manager: true },
    ...patch,
  };
}

export function assignedShiftBody(startsOn = "2026-12-29", endsOn: string | null = null) {
  return {
    publicId: "0f666666-6666-4666-8666-666666666666",
    shiftPublicId: shiftIds.night,
    shiftName: "Night",
    shiftNameLanguage: "en" as const,
    shiftSecondName: "ليلية",
    startsOn,
    endsOn,
    cycleStartsOn: null,
    state: "ACTIVE" as const,
    cancelledAt: null,
  };
}
