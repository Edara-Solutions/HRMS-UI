import { createFileRoute } from "@tanstack/react-router";

import { MySchedulePage, myScheduleSearchSchema } from "@/pages/company/my-schedule";

export const Route = createFileRoute("/company/me/schedule/")({
  validateSearch: myScheduleSearchSchema.parse,
  component: MyScheduleRoute,
});

function MyScheduleRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  // Moving about the week is not a step to go back through.
  return (
    <MySchedulePage
      search={search}
      onSearch={(next) => void navigate({ search: next, replace: true })}
    />
  );
}
