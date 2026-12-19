import { createFileRoute } from "@tanstack/react-router";

import { CompanyBranchesPage } from "@/pages/company/branches";

export const Route = createFileRoute("/company/branches/")({ component: CompanyBranchesPage });
