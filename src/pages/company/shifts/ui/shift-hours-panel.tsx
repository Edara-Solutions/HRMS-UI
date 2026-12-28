import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";

import { useCompanyAccess } from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { Button } from "@/shared/ui/button";

import type { Shift } from "../api/company-shifts";
import { shiftHoursQuery } from "../api/shift-hours";
import type { HoursList, HoursSet } from "../model/hours-over-time";
import { About } from "./about";
import { CancelHoursDialog } from "./cancel-hours-dialog";
import { ChangeHoursForm } from "./change-hours-form";
import { HoursOverTime, useHoursChoices } from "./hours-over-time";
import { RestNotice } from "./rest-notice";
import { RotationPreview } from "./rotation-preview";
import { ShiftDays } from "./shift-days";
import { useCompanyToday } from "./use-company-today";
import { useShiftWords } from "./use-shift-words";

/** A Shift's hours over time, the week of the chosen period, and the changing of them. */
export function ShiftHoursPanel({ shift }: { shift: Shift }) {
  const { t } = useTranslation("organization");
  const words = useShiftWords();
  const locale = usePreferencesStore((state) => state.locale);
  const access = useCompanyAccess();
  const identity = access.user?.publicId ?? "";
  const { publicId, repeats } = shift;
  const hours = useQuery({
    ...shiftHoursQuery(identity, publicId),
    enabled: Boolean(identity),
  });
  const { today, refresh: readToday } = useCompanyToday(access.user?.companyTimeZone);
  const choices = useHoursChoices(hours.data, today);
  const { current, past } = choices;
  const [chosen, setChosen] = useState<string>();
  const [changing, setChanging] = useState(false);
  const [cancelling, setCancelling] = useState<{ set: HoursSet; list: HoursList } | null>(null);
  const [done, setDone] = useState<"saved" | "cancelled" | "someoneElse">();
  const [previewFrom, setPreviewFrom] = useState<string>();
  const changeButton = useRef<HTMLButtonElement>(null);
  const doneRef = useRef<HTMLParagraphElement>(null);
  const change = access.availability("POST /api/v1/company/shifts/{shiftPublicId}/hours");
  const cancel = access.availability(
    "POST /api/v1/company/shifts/{shiftPublicId}/hours/{hoursPublicId}/cancel",
  );
  const mayChange = change.state !== "hidden";

  const selected = [...current, ...past].find((choice) => choice.key === chosen) ?? current[0];
  // Until the hours over time are read, today's are those of the Shift itself.
  const shown = selected?.hours ?? shift;
  const planned = selected?.hours.state === "SCHEDULED" ? selected.hours : undefined;

  function finish(what: NonNullable<typeof done>) {
    setChanging(false);
    setChosen(undefined);
    setDone(what);
  }
  // What was done takes focus, as the control that had it is gone.
  useEffect(() => {
    if (done) {
      doneRef.current?.focus();
    }
  }, [done]);

  function leaveForm() {
    flushSync(() => setChanging(false));
    changeButton.current?.focus();
  }

  return (
    <>
      <section aria-labelledby="hours-over-time" className="space-y-3">
        <h2 id="hours-over-time" className="text-sm font-semibold">
          {t("shifts.hours.title")}
        </h2>
        {hours.isError && !hours.data && (
          <div role="alert" className="space-y-2 text-sm">
            <p>{t("shifts.hours.loadFailed")}</p>
            <Button intent="action" size="sm" onClick={() => void hours.refetch()}>
              {t("state.retry")}
            </Button>
          </div>
        )}
        {hours.data && (
          <HoursOverTime
            choices={choices}
            repeats={repeats}
            shown={selected?.key}
            onShow={(choice) => setChosen(choice.key)}
          />
        )}
        {hours.data && !changing && mayChange && (
          <div className="flex flex-wrap gap-2">
            <Button
              ref={changeButton}
              intent="cta"
              disabled={change.state !== "enabled"}
              onClick={() => {
                setDone(undefined);
                setChanging(true);
              }}
            >
              {t("shifts.hours.change")}
            </Button>
            {planned?.insteadPublicId && cancel.state !== "hidden" && (
              <Button
                intent="destructive-trigger"
                disabled={cancel.state !== "enabled"}
                onClick={() => {
                  setDone(undefined);
                  setCancelling({ set: planned, list: hours.data });
                }}
              >
                {t("shifts.hours.cancelSet")}
              </Button>
            )}
          </div>
        )}
        {done && (
          <p ref={doneRef} role="status" tabIndex={-1} className="text-sm">
            {t(`shifts.hours.${done}`)}
          </p>
        )}
      </section>

      {changing && hours.data && mayChange ? (
        <ChangeHoursForm
          shift={shift}
          list={hours.data}
          listReadAt={hours.dataUpdatedAt}
          today={today}
          readToday={readToday}
          onSaved={() => finish("saved")}
          onCancel={leaveForm}
        />
      ) : (
        <>
          {selected && <h2 className="text-sm font-semibold">{selected.dates}</h2>}
          <ShiftDays
            adviseRest={mayChange}
            days={shown.days}
            repeats={repeats}
            label={t(repeats === "week" ? "shifts.weekOf" : "shifts.daysOf", {
              name: entryName(shift, locale),
            })}
          />
          {mayChange && <RestNotice days={shown.days} repeats={repeats} />}
          <p className="text-sm">{words.summary(shown.days, repeats)}</p>
          {repeats === "rotation" && (
            <RotationPreview days={shown.days} chosen={previewFrom} onChoose={setPreviewFrom} />
          )}
          <dl className="text-sm">
            <dt className="flex items-center gap-1.5 font-semibold">
              {t("shifts.worksOnHolidays")}
              <About topic="holidays" name={t("shifts.worksOnHolidays")} />
            </dt>
            <dd>{t(shown.worksOnHolidays ? "shifts.yes" : "shifts.no")}</dd>
          </dl>
        </>
      )}

      <CancelHoursDialog
        shiftPublicId={publicId}
        repeats={repeats}
        today={today}
        change={cancelling}
        onClose={() => setCancelling(null)}
        onCancelled={() => finish("cancelled")}
        onOutdated={() => finish("someoneElse")}
      />
    </>
  );
}
