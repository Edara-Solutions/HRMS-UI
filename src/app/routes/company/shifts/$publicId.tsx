import { createFileRoute } from "@tanstack/react-router";

import { ShiftPage } from "@/pages/company/shifts";

export const Route = createFileRoute("/company/shifts/$publicId")({
  component: CompanyShiftRoute,
});

function CompanyShiftRoute() {
  const { publicId } = Route.useParams();
  return <ShiftPage key={publicId} publicId={publicId} />;
}
