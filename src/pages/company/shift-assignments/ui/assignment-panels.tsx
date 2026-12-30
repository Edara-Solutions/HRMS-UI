import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

import { AssignManyPanel } from "./assign-many-panel";
import { AssignPanel } from "./assign-panel";
import { LeavePageGuard } from "./assignment-guards";
import { BulkResultPanel } from "./bulk-result-panel";
import type { useAssignment } from "./use-assignment";

/** The open form or its result, and the questions asked before a changed one is left. */
export function AssignmentPanels({ assignment }: { assignment: ReturnType<typeof useAssignment> }) {
  const { t } = useTranslation("shift-assignments");
  const { person, many, ticked, draft, setDraft, result, saves, close } = assignment;
  const { one, many: bulk, saving } = saves;

  return (
    <>
      {person && (
        <AssignPanel
          key={person.publicId}
          person={person}
          draft={draft}
          onChange={setDraft}
          saving={saving}
          failed={
            one.isError && one.variables.publicId === person.publicId
              ? { body: one.variables.body, error: one.error }
              : null
          }
          onSave={(body, shift) =>
            saves.send({ publicId: person.publicId, name: person.name, shift, body })
          }
          onClose={draft.placed ? assignment.putBack : close}
        />
      )}

      {many && !result && (
        <AssignManyPanel
          people={ticked}
          companyToday={assignment.companyToday}
          draft={draft}
          onChange={setDraft}
          onLeaveOut={assignment.leaveOut}
          onSave={saves.sendMany}
          onClose={close}
          saving={saving}
          failed={bulk.isError ? { body: bulk.variables.body, error: bulk.error } : null}
        />
      )}
      {many && result && <BulkResultPanel result={result} onFix={assignment.fix} onClose={close} />}

      <ConfirmDialog
        open={assignment.asking}
        tone="consequential"
        title={t("discard.title")}
        description={
          many ? t("discard.many") : t("discard.description", { name: person?.name ?? "" })
        }
        confirmLabel={t("discard.confirm")}
        cancelLabel={t("discard.stay")}
        onClose={assignment.stay}
        onConfirm={assignment.discard}
      />
      <LeavePageGuard unsaved={assignment.dirty || saving} saving={saving} />
    </>
  );
}
