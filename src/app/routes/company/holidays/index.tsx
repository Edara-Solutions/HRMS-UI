import { createFileRoute } from "@tanstack/react-router";

import { HolidaysPage, holidaysSearchSchema } from "@/pages/company/holidays";

export const Route = createFileRoute("/company/holidays/")({
  validateSearch: holidaysSearchSchema.parse,
  component: HolidaysRoute,
});

function HolidaysRoute() {
  const { year } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <HolidaysPage
      year={year}
      onYearChange={(next, ignoreBlocker) => navigate({ search: { year: next }, ignoreBlocker })}
    />
  );
}
