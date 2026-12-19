import { afterEach, describe, expect, it, vi } from "bun:test";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";

import { TablePagination } from "./table-pagination";

vi.mock("@/shared/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/config")>()),
  defaultTablePageSize: 15,
  tablePageSizes: [5, 15, 30],
}));

afterEach(cleanup);

function renderPagination(overrides: Partial<ComponentProps<typeof TablePagination>> = {}) {
  const onPageSizeChange = vi.fn();
  render(
    <TablePagination
      page={1}
      totalPages={3}
      isFetching={false}
      onPageChange={vi.fn()}
      onPageSizeChange={onPageSizeChange}
      text={{
        count: "15 of 40 records",
        page: "Page 1 of 3",
        pageSize: "Records per page",
        navigation: "Pages",
        previous: "Previous",
        next: "Next",
      }}
      {...overrides}
    />,
  );
  return { onPageSizeChange, trigger: screen.getByRole("combobox", { name: "Records per page" }) };
}

describe("TablePagination page sizes", () => {
  it("uses the environment options and default when neither is supplied", () => {
    const { onPageSizeChange, trigger } = renderPagination();
    expect(trigger).toHaveTextContent("15");
    fireEvent.click(trigger);
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "5",
      "15",
      "30",
    ]);
    fireEvent.click(screen.getByRole("option", { name: "30" }));
    expect(onPageSizeChange).toHaveBeenCalledWith(30);
    expect(trigger).toHaveTextContent("30");
  });

  it("uses the supplied default with environment options", () => {
    const { trigger } = renderPagination({ defaultPageSize: 30 });
    expect(trigger).toHaveTextContent("30");
    fireEvent.click(trigger);
    expect(screen.getByRole("option", { name: "5" })).toBeInTheDocument();
  });

  it("uses the environment default with custom options when available", () => {
    const { trigger } = renderPagination({ pageSizes: [10, 15, 20] });
    expect(trigger).toHaveTextContent("15");
    fireEvent.click(trigger);
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "10",
      "15",
      "20",
    ]);
  });

  it("uses the first custom option when the environment default is unavailable", () => {
    const { trigger } = renderPagination({ pageSizes: [10, 20] });
    expect(trigger).toHaveTextContent("10");
  });

  it("honors the controlled selection when a page size is supplied", () => {
    const { onPageSizeChange, trigger } = renderPagination({
      pageSizes: [10, 20, 50],
      defaultPageSize: 10,
      pageSize: 50,
    });
    expect(trigger).toHaveTextContent("50");
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("option", { name: "20" }));
    expect(onPageSizeChange).toHaveBeenCalledWith(20);
    expect(trigger).toHaveTextContent("50");
  });
});
