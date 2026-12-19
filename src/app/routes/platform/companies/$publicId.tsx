import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { companySections, PlatformCompanyDetailPage } from "@/pages/platform/company-detail";
export const Route = createFileRoute("/platform/companies/$publicId")({
  validateSearch: z.object({ section: z.enum(companySections).optional().catch(undefined) }).parse,
  component: CompanyRoute,
});
function CompanyRoute() {
  const { publicId } = Route.useParams();
  const { section } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <PlatformCompanyDetailPage
      key={publicId}
      publicId={publicId}
      section={section ?? "profile"}
      onSectionChange={(next) =>
        void navigate({
          search: { section: next === "profile" ? undefined : next },
          replace: true,
          resetScroll: false,
        })
      }
    />
  );
}
