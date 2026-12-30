import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useCompanyAccess, type WorkClash } from "@/shared/api";

import { useClashWords } from "./use-clash-words";

const box =
  "space-y-1.5 rounded-[var(--radius-md)] border border-[var(--color-danger)] bg-[var(--color-surface)] p-3 text-[13px] break-words";

/** How many names are read before the rest are folded away. */
const NAMES_SHOWN = 5;

interface ClashExplanationProps {
  name: string;
  clashes: { listed: WorkClash[]; total: number };
  /** What the reader can do about it here. */
  wayOn: string;
  /** A button that is known to solve it. */
  action?: ReactNode;
}

/** Why one person cannot work what was asked: the first clash, and how many more there are. */
export function ClashExplanation({ name, clashes, wayOn, action }: ClashExplanationProps) {
  const { t } = useTranslation("organization");
  const words = useClashWords();
  const [first] = clashes.listed;
  if (!first) return null;
  return (
    <div role="alert" data-problem tabIndex={-1} className={box}>
      <p className="font-semibold">{words.sentence(name, first)}</p>
      {clashes.total > 1 && <p>{t("shifts.clash.more", { count: clashes.total - 1 })}</p>}
      <p className="text-[var(--color-text-muted)]">{wayOn}</p>
      {action}
    </div>
  );
}

interface Named {
  publicId: string;
  name: string;
  clash?: WorkClash;
}

function Names({ people }: { people: readonly Named[] }) {
  const words = useClashWords();
  return (
    <ul className="space-y-0.5">
      {people.map(({ publicId, name, clash }) => (
        <li key={publicId}>
          <bdi className="font-medium">{name}</bdi>
          {clash && `: ${words.short(clash)}`}
        </li>
      ))}
    </ul>
  );
}

/** Each name with a short reason, a long list folded. */
export function ClashingNames({ people }: { people: readonly Named[] }) {
  const { t } = useTranslation("organization");
  const rest = people.slice(NAMES_SHOWN);
  return (
    <>
      <Names people={people.slice(0, NAMES_SHOWN)} />
      {rest.length > 0 && (
        <details>
          <summary className="cursor-pointer font-semibold">
            {t("shifts.clash.fold", { count: rest.length })}
          </summary>
          <Names people={rest} />
        </details>
      )}
    </>
  );
}

interface AffectedPeopleProps {
  people: { listed: Named[]; total: number };
  wayOn: string;
}

/** Who a change of a Shift's hours would give overlapping work. */
export function AffectedPeople({ people, wayOn }: AffectedPeopleProps) {
  const { t } = useTranslation("organization");
  const access = useCompanyAccess();
  const readsAssignments =
    access.availability("GET /api/v1/company/shift-assignments/people").state === "enabled";
  return (
    <div role="alert" data-problem tabIndex={-1} className={box}>
      <p className="font-semibold">{t("shifts.clash.people", { count: people.total })}</p>
      <div className="max-h-48 overflow-y-auto">
        <ClashingNames people={people.listed} />
      </div>
      {people.total > people.listed.length && (
        <p>{t("shifts.clash.shown", { count: people.listed.length })}</p>
      )}
      <p className="text-[var(--color-text-muted)]">{wayOn}</p>
      {readsAssignments && (
        <Link
          to="/company/shift-assignments"
          className="font-semibold underline underline-offset-4"
        >
          {t("shifts.clash.assignmentsLink")}
        </Link>
      )}
    </div>
  );
}
