import { createFileRoute } from "@tanstack/react-router";

import {
  EmployeeSchedulesPage,
  employeeSchedulesSearchSchema,
} from "@/pages/company/team-schedules";

export const Route = createFileRoute("/company/employee-schedules/")({
  validateSearch: employeeSchedulesSearchSchema.parse,
  component: EmployeeSchedulesRoute,
});

function EmployeeSchedulesRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  // Moving about the week is not a step to go back through.
  return (
    <EmployeeSchedulesPage
      search={search}
      onSearch={(next) => void navigate({ search: next, replace: true })}
    />
  );
}
