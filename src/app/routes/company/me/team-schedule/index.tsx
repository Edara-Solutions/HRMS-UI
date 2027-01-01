import { createFileRoute } from "@tanstack/react-router";

import { TeamSchedulePage, teamScheduleSearchSchema } from "@/pages/company/team-schedule";

export const Route = createFileRoute("/company/me/team-schedule/")({
  validateSearch: teamScheduleSearchSchema.parse,
  component: TeamScheduleRoute,
});

function TeamScheduleRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return <TeamSchedulePage search={search} onSearch={(next) => void navigate({ search: next })} />;
}
