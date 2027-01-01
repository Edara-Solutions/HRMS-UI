import { createFileRoute } from "@tanstack/react-router";

import { TeamSchedulePage, teamScheduleSearchSchema } from "@/pages/company/team-schedules";

export const Route = createFileRoute("/company/me/team-schedule/")({
  validateSearch: teamScheduleSearchSchema.parse,
  component: TeamScheduleRoute,
});

function TeamScheduleRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  // Moving about the week is not a step to go back through.
  return (
    <TeamSchedulePage
      search={search}
      onSearch={(next) => void navigate({ search: next, replace: true })}
    />
  );
}
