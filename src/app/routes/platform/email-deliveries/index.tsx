import { createFileRoute } from "@tanstack/react-router";

import {
  platformDeliveriesSearchSchema,
  PlatformEmailDeliveriesPage,
} from "@/pages/platform/email-deliveries";

export const Route = createFileRoute("/platform/email-deliveries/")({
  validateSearch: platformDeliveriesSearchSchema.parse,
  component: PlatformEmailDeliveriesPage,
});
