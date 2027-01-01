import { createFileRoute } from "@tanstack/react-router";

import { MySchedulePage, myScheduleSearchSchema } from "@/pages/company/my-schedule";

export const Route = createFileRoute("/company/me/schedule/")({
  validateSearch: myScheduleSearchSchema.parse,
  component: MyScheduleRoute,
});

function MyScheduleRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return <MySchedulePage search={search} onSearch={(next) => void navigate({ search: next })} />;
}
