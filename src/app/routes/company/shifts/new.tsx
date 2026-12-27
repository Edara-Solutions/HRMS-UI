import { createFileRoute } from "@tanstack/react-router";

import { NewShiftPage } from "@/pages/company/shifts";

export const Route = createFileRoute("/company/shifts/new")({
  component: NewShiftPage,
});
