import { createFileRoute } from "@tanstack/react-router";

import {
  ShiftAssignmentsPage,
  shiftAssignmentsSearchSchema,
} from "@/pages/company/shift-assignments";

export const Route = createFileRoute("/company/shift-assignments/")({
  validateSearch: shiftAssignmentsSearchSchema.parse,
  component: ShiftAssignmentsRoute,
});

function ShiftAssignmentsRoute() {
  return <ShiftAssignmentsPage search={Route.useSearch()} />;
}
