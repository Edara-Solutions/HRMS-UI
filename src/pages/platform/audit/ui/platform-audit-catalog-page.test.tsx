import { afterEach, describe, expect, it, vi } from "bun:test";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";

import { auditEventCatalog } from "@/shared/audit-catalog";

import { PlatformAuditCatalogPage } from "./platform-audit-catalog-page";

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  const { createElement } = await import("react");
  return {
    ...actual,
    // The page renders outside a router here; an anchor is enough to assert the way back.
    Link: ({ to, children, ...props }: { to: string; children: ReactNode }) =>
      createElement("a", { href: to, ...props }, children),
    useSearch: () => ({}),
    useNavigate: () => vi.fn(),
  };
});

vi.mock("../api/audit-companies", () => ({
  useAuditCompanyOptions: () => ({ data: [], isPending: false, isError: false }),
}));

afterEach(cleanup);

describe("PlatformAuditCatalogPage", () => {
  it("lists every catalog event with the semantics an investigator came for", () => {
    render(<PlatformAuditCatalogPage />);

    expect(screen.getByText(`${auditEventCatalog.length} events`)).toBeInTheDocument();
    expect(
      screen.getByText("An authorized Platform Admin read the Platform Audit Trail."),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Personal data").length).toBe(auditEventCatalog.length);
    // Lifecycle is stated for every event, not only for the deprecated ones: a reader has to
    // be able to tell "still emitted" from "history only" without inferring it from silence.
    expect(screen.getAllByText("Lifecycle").length).toBe(auditEventCatalog.length);
    expect(screen.getAllByText("Active").length).toBe(
      auditEventCatalog.filter((event) => event.lifecycle === "ACTIVE").length,
    );
  });

  it("explains what an event type means to someone choosing it as a filter", () => {
    render(<PlatformAuditCatalogPage />);

    const denied = screen.getByText("company.access-policy.denied").closest("li");
    expect(denied).not.toBeNull();
    if (!denied) return;
    expect(
      within(denied).getByText(
        "A Company's access policy denied an operation for one of its users.",
      ),
    ).toBeInTheDocument();
    expect(within(denied).getByText("Success or failure")).toBeInTheDocument();
  });

  it("says so plainly when a search matches nothing", async () => {
    render(<PlatformAuditCatalogPage />);

    fireEvent.change(screen.getByLabelText("Search events"), {
      target: { value: "no-such-event" },
    });

    // The search debounces into the filter, so the empty state arrives a tick later.
    expect(await screen.findByText("No events match this search")).toBeInTheDocument();
  });
});
