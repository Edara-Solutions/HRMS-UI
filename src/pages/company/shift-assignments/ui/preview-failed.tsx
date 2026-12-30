import { useTranslation } from "react-i18next";

import { ContractViolation } from "@/shared/api";
import { Button } from "@/shared/ui/button";

/**
 * A page older than the server cannot read its answer however often it asks. A status outside the
 * contract, and a server error whatever it answers, may still pass when asked again.
 */
export function PreviewFailed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation("shift-assignments");
  if (error instanceof ContractViolation && error.phase === "response" && (error.status ?? 0) < 500)
    return <p>{t("panel.checkOutdated")}</p>;
  return (
    <>
      <p>{t("panel.checkFailed")}</p>
      <Button intent="action" size="sm" onClick={onRetry}>
        {t("list.retry")}
      </Button>
    </>
  );
}
