import { useNavigate } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/shared/ui/button";

import type { ShiftAssignmentsSearch } from "../model/page-search";

/** A page that lost its last person gives way to the last one that has people. */
export function useLastPageWithPeople(
  search: ShiftAssignmentsSearch,
  emptied: boolean | undefined,
  lastPage: number,
) {
  const navigate = useNavigate();
  useEffect(() => {
    if (!emptied || !search.page || search.page <= lastPage) return;
    void navigate({
      to: "/company/shift-assignments",
      search: { ...search, page: lastPage > 1 ? lastPage : undefined },
      replace: true,
    });
  }, [emptied, lastPage, search, navigate]);
}

interface ListPagesProps {
  page: number;
  lastPage: number;
  onPage: (page: number | undefined) => void;
}

export function ListPages({ page, lastPage, onPage }: ListPagesProps) {
  const { t } = useTranslation("shift-assignments");
  return (
    <nav aria-label={t("pagination")} className="flex items-center justify-between gap-3">
      <Button
        intent="action"
        size="sm"
        leadingIcon={<ChevronLeft aria-hidden="true" size={15} className="rtl:rotate-180" />}
        disabled={page <= 1}
        onClick={() => onPage(page > 2 ? page - 1 : undefined)}
      >
        {t("previous")}
      </Button>
      <span className="text-sm tabular-nums">{t("pageOf", { page, total: lastPage })}</span>
      <Button
        intent="action"
        size="sm"
        trailingIcon={<ChevronRight aria-hidden="true" size={15} className="rtl:rotate-180" />}
        disabled={page >= lastPage}
        onClick={() => onPage(page + 1)}
      >
        {t("next")}
      </Button>
    </nav>
  );
}
