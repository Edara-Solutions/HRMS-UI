import { createFileRoute } from "@tanstack/react-router";

import { CompanyDepartmentsPage } from "@/pages/company/departments";

export const Route = createFileRoute("/company/departments/")({
  component: CompanyDepartmentsPage,
});
