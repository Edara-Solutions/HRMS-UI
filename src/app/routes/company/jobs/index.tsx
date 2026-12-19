import { createFileRoute } from "@tanstack/react-router";

import { CompanyJobsPage } from "@/pages/company/jobs";

export const Route = createFileRoute("/company/jobs/")({
  component: CompanyJobsPage,
});
