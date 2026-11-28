import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("table pagination configuration", () => {
  it("reads the configured options and default", async () => {
    vi.stubEnv("VITE_TABLE_PAGE_SIZES", "5, 15, 15, 30");
    vi.stubEnv("VITE_TABLE_DEFAULT_PAGE_SIZE", "15");

    const { tablePageSizes, defaultTablePageSize, tablePageSizeSchema } = await import(
      "./table-pagination"
    );
    expect(tablePageSizes).toEqual([5, 15, 30]);
    expect(defaultTablePageSize).toBe(15);
    expect(tablePageSizeSchema.parse("30")).toBe(30);
    expect(tablePageSizeSchema.safeParse("20").success).toBe(false);
  });

  it("uses the first configured size when the default is unavailable", async () => {
    vi.stubEnv("VITE_TABLE_PAGE_SIZES", "5,30");
    vi.stubEnv("VITE_TABLE_DEFAULT_PAGE_SIZE", "20");

    const { defaultTablePageSize } = await import("./table-pagination");
    expect(defaultTablePageSize).toBe(5);
  });

  it("falls back to supported sizes when the list is invalid", async () => {
    vi.stubEnv("VITE_TABLE_PAGE_SIZES", "5,101");
    vi.stubEnv("VITE_TABLE_DEFAULT_PAGE_SIZE", undefined);

    const { tablePageSizes, defaultTablePageSize } = await import("./table-pagination");
    expect(tablePageSizes).toEqual([10, 20, 50, 100]);
    expect(defaultTablePageSize).toBe(10);
  });
});
