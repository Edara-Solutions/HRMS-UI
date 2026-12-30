import type { MouseEvent, ReactNode } from "react";

import { cn } from "@/shared/lib/cn";

export interface DataTableColumn<TItem> {
  id: string;
  header: ReactNode;
  cell: (item: TItem) => ReactNode;
  align?: "start" | "center" | "end";
  className?: string;
  headerClassName?: string;
}

interface DataTableProps<TItem> {
  items: Array<TItem>;
  columns: Array<DataTableColumn<TItem>>;
  getRowKey: (item: TItem) => string;
  minWidth?: string;
  mobileBreakpoint?: "sm" | "md" | "lg" | "xl";
  renderMobileItem?: (item: TItem) => ReactNode;
  /**
   * For a pointer, anywhere on the row. The keyboard goes through a button in the row, whose own
   * click arrives here too, so that the row adds no second tab stop.
   */
  onRowClick?: (item: TItem) => void;
  className?: string;
}

const alignClassName: Record<NonNullable<DataTableColumn<unknown>["align"]>, string> = {
  start: "text-start",
  center: "text-center",
  end: "text-end",
};

const desktopDisplayClassName = {
  sm: "sm:block",
  md: "md:block",
  lg: "lg:block",
  xl: "xl:block",
};

const mobileDisplayClassName = {
  sm: "sm:hidden",
  md: "md:hidden",
  lg: "lg:hidden",
  xl: "xl:hidden",
};

/** A drag over a name or a code to copy it ends in a click, which is not a choice of the row. */
const isCopying = ({ target }: MouseEvent) =>
  window.getSelection()?.type === "Range" &&
  !(target instanceof Element && target.closest("button"));

/** A field on the row, such as its tick, is its own choice. */
const onField = ({ target }: MouseEvent) =>
  target instanceof Element && target.closest("input, label") !== null;

export function DataTable<TItem>({
  items,
  columns,
  getRowKey,
  minWidth = "800px",
  mobileBreakpoint = "lg",
  renderMobileItem,
  onRowClick,
  className,
}: DataTableProps<TItem>) {
  const rowClick = (item: TItem) =>
    onRowClick &&
    ((event: MouseEvent) => {
      if (!isCopying(event) && !onField(event)) onRowClick(item);
    });

  const table = (
    <div
      className={cn(
        "scrollbar-calm overflow-x-auto",
        renderMobileItem && "hidden",
        renderMobileItem && desktopDisplayClassName[mobileBreakpoint],
      )}
    >
      <table className={cn("w-full border-collapse", className)} style={{ minWidth }}>
        <thead>
          <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-2)]">
            {columns.map((column) => (
              <th
                key={column.id}
                className={cn(
                  "px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]",
                  alignClassName[column.align ?? "start"],
                  column.headerClassName,
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr
              key={getRowKey(item)}
              onClick={rowClick(item)}
              className={cn(
                "border-b border-[var(--color-border)] transition-colors last:border-b-0 hover:bg-[var(--color-surface-2)]",
                onRowClick && "cursor-pointer",
              )}
            >
              {columns.map((column) => (
                <td
                  key={column.id}
                  className={cn(
                    "px-4 py-3 align-middle text-[13px] text-[var(--color-text-muted)]",
                    alignClassName[column.align ?? "start"],
                    column.className,
                  )}
                >
                  {column.cell(item)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  if (!renderMobileItem) return table;

  return (
    <>
      <div
        className={cn(
          "divide-y divide-[var(--color-border)]",
          mobileDisplayClassName[mobileBreakpoint],
        )}
      >
        {items.map((item) => (
          <div
            key={getRowKey(item)}
            onClick={rowClick(item)}
            className={cn(onRowClick && "cursor-pointer")}
          >
            {renderMobileItem(item)}
          </div>
        ))}
      </div>
      {table}
    </>
  );
}
