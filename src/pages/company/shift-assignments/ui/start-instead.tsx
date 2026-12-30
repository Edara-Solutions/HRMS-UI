import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { useClashWords } from "@/features/company-shifts";
import { useCompanyAccess } from "@/shared/api";
import { Button } from "@/shared/ui/button";

import { assignmentPreviewQuery } from "../api/assign-shift";
import { type AssignmentBody, dayAfter } from "../model/assignment";

interface StartInsteadProps {
  publicId: string;
  body: AssignmentBody;
  onChoose: (from: string) => void;
}

/**
 * The day after a refused first day, offered only once the server's preview of it has passed. One
 * request; a last day before it leaves nothing to ask.
 */
export function StartInstead({ publicId, body, onChoose }: StartInsteadProps) {
  const { t } = useTranslation("organization");
  const { day } = useClashWords();
  const identity = useCompanyAccess().user?.publicId ?? "";
  const next = dayAfter(body.startsOn);
  const asked = !body.endsOn || next <= body.endsOn ? { ...body, startsOn: next } : null;
  const preview = useQuery({
    ...assignmentPreviewQuery(identity, publicId, asked),
    enabled: asked !== null,
  });
  if (!preview.isSuccess) return null;
  return (
    <Button intent="action" size="sm" onClick={() => onChoose(next)}>
      {t("shifts.clash.startInstead", { day: day(next) })}
    </Button>
  );
}
