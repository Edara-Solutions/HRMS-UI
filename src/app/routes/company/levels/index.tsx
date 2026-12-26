import { createFileRoute } from "@tanstack/react-router";

import { CompanyLevelsPage } from "@/pages/company/levels";

export const Route = createFileRoute("/company/levels/")({
  component: CompanyLevelsPage,
});
