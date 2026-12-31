import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  classifyMutationFailure,
  ContractViolation,
  OperationRefusal,
  useCompanyMutationRecovery,
} from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { Skeleton } from "@/shared/ui/skeleton";

import type { AddressSource, HomeAddressValue } from "../model/address";
import { AddressForm } from "./address-form";

interface HomeAddressProps {
  source: AddressSource;
  /** Whose it is, by first name; absent on one's own. */
  person?: string;
  /** They are told of a change made here. */
  told?: boolean;
  /** `none` offers no Edit; `paused` keeps it visible and unusable. */
  change: "open" | "paused" | "none";
  autofill?: boolean;
}

const isRefusedRead = (error: unknown) => error instanceof OperationRefusal && error.status === 403;

/** One person's home address: read where it stands, and changed there. */
export function HomeAddress(props: HomeAddressProps) {
  const { source, person, told = false, change, autofill = false } = props;
  const { t } = useTranslation("people");
  const queryClient = useQueryClient();
  const recover = useCompanyMutationRecovery();
  const heading = useId();
  const [editing, setEditing] = useState(false);
  const [done, setDone] = useState<"saved" | "removed" | null>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  /** Focus goes back to what opened the form once it has closed. */
  const closed = useRef(false);

  // Personal: nothing of it is kept once the section is gone.
  const address = useQuery({
    queryKey: source.queryKey,
    queryFn: async ({ signal }) => {
      try {
        return await source.read(signal);
      } catch (error) {
        // The right to see it is gone: the session is read again, without waiting to hide it.
        if (isRefusedRead(error)) void recover(error);
        throw error;
      }
    },
    gcTime: 0,
    retry: false,
  });

  const write = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async (next: HomeAddressValue | null) => {
      if (next) return source.save(next);
      await source.remove();
      return { address: null };
    },
    onSuccess: (result, next) => {
      // Left while saving: writing now would put the address back into memory.
      if (queryClient.getQueryState(source.queryKey))
        queryClient.setQueryData(source.queryKey, result);
      // The mutation still holds what was sent.
      write.reset();
      setDone(next ? "saved" : "removed");
      close();
    },
    onError: async (error) => {
      await recover(error);
      // It may have been written all the same.
      await queryClient.invalidateQueries({ queryKey: source.queryKey });
    },
  });

  const shown = change === "none" ? false : editing;
  useEffect(() => {
    if (!shown && closed.current) {
      closed.current = false;
      editRef.current?.focus();
    }
  }, [shown]);

  function open() {
    write.reset();
    setDone(null);
    setEditing(true);
  }

  function close() {
    closed.current = true;
    setEditing(false);
  }

  const outcome = write.error ? classifyMutationFailure(write.error) : null;
  // Kept between renders, so the form moves focus for a new answer only.
  const refused = useMemo(
    () =>
      write.error instanceof OperationRefusal &&
      classifyMutationFailure(write.error).kind === "invalid"
        ? write.error.invalidParams.map((path) => path.split("/").at(-1) ?? "")
        : [],
    [write.error],
  );
  const failure = !outcome
    ? null
    : outcome.kind === "uncertain"
      ? t("address.unconfirmed")
      : outcome.kind === "invalid" && refused.length > 0
        ? null
        : t(`outcome.${outcome.kind}`);

  function read(value: HomeAddressValue | null) {
    if (!value)
      return change === "none" ? (
        <p className="text-sm text-[var(--color-text-muted)]">{t("address.none")}</p>
      ) : (
        <button
          ref={editRef}
          type="button"
          disabled={change === "paused"}
          onClick={open}
          className="group block w-full cursor-pointer rounded-[var(--radius-md)] text-start disabled:cursor-not-allowed disabled:opacity-60"
        >
          {["mt-[22px] mb-[23px] w-3/4", "mb-[23px] w-[46%]", "mb-7 w-[28%]"].map((size) => (
            <span
              key={size}
              aria-hidden="true"
              className={`block h-px bg-[var(--color-border)] transition-colors group-enabled:group-hover:bg-[var(--color-text-faint)] ${size}`}
            />
          ))}
          <span className="block text-[13.5px] font-medium text-[var(--color-primary)] underline-offset-[3px] group-enabled:group-hover:underline">
            {t(person ? "address.addFor" : "address.add")}
          </span>
        </button>
      );
    return (
      <div className="flex items-start justify-between gap-5">
        <address className="min-w-0 break-words not-italic">
          <p className="text-[19px] font-medium leading-snug">
            <bdi>{value.addressLine}</bdi>
          </p>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">
            <bdi>{value.city}</bdi>
            {value.postalCode && (
              <>
                {" "}
                <bdi>{value.postalCode}</bdi>
              </>
            )}
            {t("address.separator")}
            <bdi>{value.country}</bdi>
          </p>
        </address>
        {change !== "none" && (
          <div className="text-[13px]">
            <Button
              ref={editRef}
              intent="action"
              disabled={change === "paused"}
              aria-label={t("address.editLabel")}
              onClick={open}
            >
              {t("address.edit")}
            </Button>
          </div>
        )}
      </div>
    );
  }

  function content() {
    if (address.isPending) return <Skeleton className="h-14 w-full" />;
    // A read that failed again leaves what was already read, and an open form.
    if (address.data === undefined || isRefusedRead(address.error))
      return (
        <div role="alert" className="space-y-2 text-sm">
          <p>
            {t(
              address.error instanceof ContractViolation
                ? "state.contractUnavailable"
                : "state.loadFailed",
            )}
          </p>
          {!(address.error instanceof ContractViolation) && (
            <Button intent="action" size="sm" onClick={() => void address.refetch()}>
              {t("state.retry")}
            </Button>
          )}
        </div>
      );
    const value = address.data.address;
    if (shown)
      return (
        <div className="text-[13px]">
          <AddressForm
            address={value}
            autofill={autofill}
            notice={told && person ? t("address.told", { name: person }) : null}
            saving={write.isPending}
            paused={change === "paused"}
            failure={failure}
            refused={refused}
            failedAt={write.isError ? write.submittedAt : 0}
            onSave={(next) => write.mutate(next)}
            onRemove={() => write.mutate(null)}
            onClose={close}
          />
        </div>
      );
    return (
      <>
        {read(value)}
        {/* The form was taken away mid-change; why is still owed. */}
        {editing && failure && (
          <p role="alert" className="mt-3 text-[13px] text-[var(--color-danger)]">
            {failure}
          </p>
        )}
        {done && (
          <p
            role="status"
            className="address-enter mt-3 flex items-center gap-2 text-[13px] font-medium text-[var(--color-success)]"
          >
            <Check aria-hidden="true" size={15} />
            {t(`address.${done}`)}
          </p>
        )}
      </>
    );
  }

  return (
    <section
      aria-labelledby={heading}
      className="@container max-w-[51.5rem] border-t border-[var(--color-border)] pt-6"
    >
      <div className="grid gap-x-11 gap-y-3 @[34rem]:grid-cols-[14.75rem_minmax(0,1fr)]">
        <div>
          <h2 id={heading} className="text-sm font-semibold">
            {t("address.title")}
          </h2>
          <p className="mt-1 text-[12.5px] text-[var(--color-text-muted)] @[34rem]:max-w-[32ch]">
            {person ? t("address.seenByOther", { name: person }) : t("address.seenBySelf")}
          </p>
        </div>
        <div className="min-w-0 max-w-[34rem]">{content()}</div>
      </div>
    </section>
  );
}
