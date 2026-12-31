import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";
import { CountrySelect } from "@/shared/ui/country-select";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { LeaveGuard } from "@/shared/ui/leave-guard";

import {
  type AddressDraft,
  type AddressField,
  addressFields,
  addressLimits,
  addressOf,
  draftOf,
  type HomeAddressValue,
  isSameAddress,
  missingFields,
} from "../model/address";

/** What the browser may fill on one's own form. */
const autofillNames: Record<AddressField, string> = {
  addressLine: "street-address",
  city: "address-level2",
  postalCode: "postal-code",
  country: "country-name",
};

interface AddressFormProps {
  /** The address as last read. */
  address: HomeAddressValue | null;
  autofill: boolean;
  /** Said above the actions. */
  notice: string | null;
  saving: boolean;
  /** Writing is restricted for now; what was typed is kept. */
  paused: boolean;
  /** The last save or removal did not happen, or may not have. */
  failure: string | null;
  /** When the failed attempt was sent; 0 while nothing has failed. */
  failedAt: number;
  /** Fields the server did not accept in what was last sent. */
  refused: readonly string[];
  onSave: (address: HomeAddressValue) => void;
  onRemove: () => void;
  onClose: () => void;
}

/** The address as a form, in the place where it is read. */
export function AddressForm(props: AddressFormProps) {
  const { address, autofill, notice, saving, paused, failure, refused, failedAt } = props;
  const { onSave, onRemove, onClose } = props;
  const { t } = useTranslation(["people", "organization"]);
  const [draft, setDraft] = useState<AddressDraft>(() => draftOf(address));
  const [asked, setAsked] = useState(false);
  const [asking, setAsking] = useState(false);
  /** Fields edited since the server refused them. */
  const [edited, setEdited] = useState<readonly AddressField[]>([]);
  const form = useRef<HTMLFormElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const removeRef = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);
  /** Whatever sends the form's current action: Save, or the removal once asked. */
  const sendRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    form.current?.querySelector<HTMLElement>("#address-addressLine")?.focus();
  }, []);
  useEffect(() => {
    if (asking) keepRef.current?.focus();
    else if (wasAsking.current) removeRef.current?.focus();
    wasAsking.current = asking;
  }, [asking]);
  // Saving disables what had focus, so a failure has to give it back.
  useEffect(() => {
    if (!failedAt) return;
    const first = addressFields.find((name) => refused.includes(name));
    // A paused workspace leaves nothing to send with.
    const field = first ?? (paused ? "addressLine" : null);
    if (field) form.current?.querySelector<HTMLElement>(`#address-${field}`)?.focus();
    else sendRef.current?.focus();
  }, [failedAt, paused, refused]);

  const missing = asked ? missingFields(draft) : [];
  const problem = (field: AddressField) =>
    missing.includes(field)
      ? t(`address.missing.${field}`)
      : refused.includes(field) && !edited.includes(field)
        ? t("address.refused")
        : null;

  function change(field: AddressField, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    setEdited((current) => (current.includes(field) ? current : [...current, field]));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || paused) return;
    setAsked(true);
    const first = missingFields(draft)[0];
    if (first) {
      form.current?.querySelector<HTMLElement>(`#address-${first}`)?.focus();
      return;
    }
    // Saying the same again would change nothing and tell nobody.
    if (isSameAddress(draft, address)) return onClose();
    setEdited([]);
    onSave(addressOf(draft));
  }

  function field(
    name: AddressField,
    control: (described: Described) => ReactNode,
    label: ReactNode,
  ) {
    const said = problem(name);
    const id = `address-${name}`;
    return (
      <div className="min-w-0 space-y-1.5">
        <Label htmlFor={id} className="block text-[12.5px]">
          {label}
        </Label>
        {control({
          id,
          "aria-invalid": said !== null,
          "aria-describedby": said ? `${id}-error` : undefined,
        })}
        {said && (
          <p id={`${id}-error`} className="text-[12.5px] text-[var(--color-danger)]">
            {said}
          </p>
        )}
      </div>
    );
  }

  const text = (name: Exclude<AddressField, "country">, described: Described, big = false) => (
    <Input
      {...described}
      value={draft[name]}
      onChange={(event) => change(name, event.target.value)}
      maxLength={addressLimits[name]}
      autoComplete={autofill ? autofillNames[name] : "off"}
      dir={draft[name] ? "auto" : undefined}
      placeholder={name === "addressLine" ? t("address.linePlaceholder") : undefined}
      // Starts where the form does, whichever way its own text runs.
      className={cn(
        big ? "h-[46px]" : "h-10",
        (name === "addressLine" || name === "postalCode") && "rtl:text-right",
      )}
    />
  );

  return (
    <form
      ref={form}
      noValidate
      onSubmit={submit}
      className="address-enter space-y-4"
      aria-busy={saving}
    >
      <fieldset disabled={saving} className="min-w-0 space-y-4">
        <div className="text-base">
          {field(
            "addressLine",
            (d) => text("addressLine", d, true),
            t("address.field.addressLine"),
          )}
        </div>
        <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-4 text-sm">
          {field("city", (d) => text("city", d), t("address.field.city"))}
          {field(
            "postalCode",
            (d) => text("postalCode", d),
            <>
              {t("address.field.postalCode")}{" "}
              <span className="font-normal text-[var(--color-text-muted)]">
                {t("address.optional")}
              </span>
            </>,
          )}
        </div>
        <div className="text-sm">
          {field(
            "country",
            (described) => (
              <CountrySelect
                {...described}
                className="h-10"
                value={draft.country}
                onValueChange={(value) => change("country", value)}
                placeholder={t("organization:branches.location.selectCountry")}
                loadingPlaceholder={t("organization:branches.location.loadingCountries")}
                unavailablePlaceholder={t("organization:branches.location.noCountries")}
                searchPlaceholder={t("organization:branches.location.searchCountries")}
                emptyMessage={t("organization:branches.location.noCountries")}
              />
            ),
            t("address.field.country"),
          )}
        </div>
      </fieldset>
      {notice && <p className="text-[12.5px] text-[var(--color-text-muted)]">{notice}</p>}
      {failure && (
        <p role="alert" className="text-[var(--color-danger)]">
          {failure}
        </p>
      )}
      {asking ? (
        <div
          role="group"
          aria-labelledby="address-remove-question"
          className="address-enter flex flex-wrap items-center gap-2"
        >
          <span id="address-remove-question" className="me-1.5 font-medium">
            {t("address.removeQuestion")}
          </span>
          <Button
            ref={sendRef}
            intent="destructive"
            isLoading={saving}
            disabled={saving || paused}
            onClick={onRemove}
          >
            {t("address.remove")}
          </Button>
          <Button
            ref={keepRef}
            intent="dismissive"
            disabled={saving}
            onClick={() => setAsking(false)}
          >
            {t("address.keep")}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            ref={sendRef}
            type="submit"
            intent="cta"
            isLoading={saving}
            disabled={saving || paused}
          >
            {t("address.save")}
          </Button>
          <Button intent="dismissive" disabled={saving} onClick={onClose}>
            {t("state.cancel")}
          </Button>
          {address && (
            <Button
              ref={removeRef}
              intent="dismissive"
              className="ms-auto"
              disabled={saving || paused}
              onClick={() => setAsking(true)}
            >
              {t("address.remove")}
            </Button>
          )}
        </div>
      )}
      <LeaveGuard
        unsaved={() => addressFields.some((name) => draft[name] !== draftOf(address)[name])}
        saving={saving}
        words={{
          title: t("address.leave.title"),
          description: t("address.leave.description"),
          confirm: t("address.leave.confirm"),
          stay: t("address.leave.stay"),
          savingTitle: t("address.leave.savingTitle"),
          savingDescription: t("address.leave.savingDescription"),
          savingStay: t("address.leave.savingStay"),
        }}
      />
    </form>
  );
}

interface Described {
  id: string;
  "aria-invalid": boolean;
  "aria-describedby": string | undefined;
}
