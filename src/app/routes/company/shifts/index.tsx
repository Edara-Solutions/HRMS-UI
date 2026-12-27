import { createFileRoute } from "@tanstack/react-router";

import { ShiftsPage } from "@/pages/company/shifts";

export const Route = createFileRoute("/company/shifts/")({
  component: ShiftsPage,
});
