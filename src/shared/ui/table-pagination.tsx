import { ChevronLeft, ChevronRight } from "lucide-react";

import { defaultTablePageSize, tablePageSizes } from "@/shared/config";

import { Button } from "./button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

interface TablePaginationProps {
  page: number;
  totalPages?: number;
  hasNextPage?: boolean;
  pageSize?: number;
  defaultPageSize?: number;
  pageSizes?: readonly number[];
  isFetching: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  text: {
    count: string;
    page: string;
    pageSize: string;
    navigation: string;
    previous: string;
    next: string;
  };
}

export function TablePagination({
  page,
  totalPages,
  hasNextPage,
  pageSize,
  defaultPageSize = defaultTablePageSize,
  pageSizes = tablePageSizes,
  isFetching,
  onPageChange,
  onPageSizeChange,
  text,
}: TablePaginationProps) {
  const initialPageSize = pageSizes.includes(defaultPageSize) ? defaultPageSize : pageSizes[0];
  const canAdvance = hasNextPage ?? (totalPages !== undefined && page < totalPages);

  return (
    <div className="flex flex-col gap-3 border-t border-[var(--color-border)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs tabular-nums text-[var(--color-text-muted)]">{text.count}</span>
        <div className="w-20">
          <Select
            value={pageSize?.toString()}
            defaultValue={initialPageSize?.toString()}
            onValueChange={(value) => onPageSizeChange(Number(value))}
          >
            <SelectTrigger aria-label={text.pageSize} className="h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {pageSizes.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <nav aria-label={text.navigation} className="flex items-center gap-1.5">
        <Button
          variant="nav"
          size="iconXs"
          className="btn-nav-prev"
          aria-label={text.previous}
          title={text.previous}
          disabled={isFetching || page <= 1}
          onClick={() => onPageChange(Math.min(page - 1, totalPages ?? page))}
        >
          <ChevronLeft size={14} aria-hidden="true" className="rtl:-scale-x-100" />
        </Button>
        <span className="select-none px-2 text-xs tabular-nums text-[var(--color-text-muted)]">
          {text.page}
        </span>
        <Button
          variant="nav"
          size="iconXs"
          className="btn-nav-next"
          aria-label={text.next}
          title={text.next}
          disabled={isFetching || !canAdvance}
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRight size={14} aria-hidden="true" className="rtl:-scale-x-100" />
        </Button>
      </nav>
    </div>
  );
}
