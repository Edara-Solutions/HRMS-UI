import { expect } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";

import { companySessionFixture } from "../../../../test/audience-fixtures";
import { accessPolicyBody } from "../../../../test/company-organization-fixtures";
import { operationNetwork } from "../../../../test/operation-request-mock";
import {
  assignedShiftBody,
  assignmentPreviewBody,
  branchId,
  departmentId,
  peopleSchedulesBody,
  type ScheduledPerson,
  scheduledPerson,
  shiftIds,
  unscheduledPerson,
} from "../../../../test/shift-assignment-fixtures";
import { shiftAssignmentsSearchSchema } from "../model/page-search";
import { ShiftAssignmentsPage } from "./shift-assignments-page";

window.scrollTo = () => {};

export const PEOPLE = "GET /api/v1/company/shift-assignments/people";
export const PREVIEW = "POST /api/v1/company/users/{publicId}/shift-assignments/preview";
export const ASSIGN = "POST /api/v1/company/users/{publicId}/shift-assignments";
export const later = { timeout: 3000 };

export const all = [
  "company-access-policies:read",
  "company-shifts:assign",
  "company-shifts:read",
  "company-shifts:create",
  "company-branches:read",
  "company-departments:read",
];

/** A Shift Planner: may assign, and may not read the access policy. */
export const planner = [
  "users:read",
  "companies:read",
  "company-branches:read",
  "company-departments:read",
  "company-jobs:read",
  "company-levels:read",
  "company-shifts:read",
  "company-shifts:assign",
];

const at = "2026-04-01T00:00:00.000Z";
const normal = { kind: "onsite", periods: [{ start: "09:00", end: "17:00" }] };
const off = { kind: "off" };
export const shift = (publicId: string, name: string, secondName: string) => ({
  publicId,
  name,
  nameLanguage: "en",
  secondName,
  repeats: "week",
  days: [normal, normal, normal, normal, normal, off, off],
  worksOnHolidays: false,
  startsOn: "2026-04-01",
  nextChangeOn: null,
  createdAt: at,
  updatedAt: at,
});
export const twoShifts = [
  shift(shiftIds.office, "Office", "المكتب"),
  shift(shiftIds.night, "Night", "ليلية"),
];
export const named = (publicId: string, name: string) => ({
  publicId,
  name,
  nameLanguage: "en",
  secondName: null,
  createdAt: at,
  updatedAt: at,
});
const cairo = {
  ...named(branchId, "Cairo"),
  city: "Cairo",
  country: "Egypt",
  streetAddress: null,
  timeZone: null,
};

interface Setup {
  search?: string;
  people?: ScheduledPerson[];
  shifts?: typeof twoShifts;
  permissions?: string[];
  mode?: string;
}

export function renderPage({
  search = "",
  people = [scheduledPerson(), unscheduledPerson()],
  shifts = twoShifts,
  permissions = all,
  mode = "NORMAL",
}: Setup = {}) {
  operationNetwork.install();
  const network = operationNetwork.current;
  network.on(PEOPLE, () => ({ status: 200, body: peopleSchedulesBody(people) }));
  network.on("GET /api/v1/company/shifts", () => ({ status: 200, body: { items: shifts } }));
  network.on("GET /api/v1/company/branches", () => ({
    status: 200,
    body: { items: [cairo] },
  }));
  network.on("GET /api/v1/company/departments", () => ({
    status: 200,
    body: { items: [named(departmentId, "Finance")] },
  }));
  network.on("GET /api/v1/company/access-policy", () => ({
    status: 200,
    body: accessPolicyBody(mode),
  }));
  network.on(PREVIEW, () => ({ status: 200, body: assignmentPreviewBody() }));
  network.on(ASSIGN, () => ({ status: 201, body: assignedShiftBody() }));
  useCompanySession.getState().setSession(companySessionFixture({ permissions }));

  const root = createRootRoute({ component: Outlet });
  const page = createRoute({
    getParentRoute: () => root,
    path: "/company/shift-assignments",
    validateSearch: shiftAssignmentsSearchSchema.parse,
    component: function Page() {
      return <ShiftAssignmentsPage search={page.useSearch()} />;
    },
  });
  const elsewhere = createRoute({
    getParentRoute: () => root,
    path: "/company/dashboard",
    component: () => <h1>Elsewhere</h1>,
  });
  const router = createRouter({
    routeTree: root.addChildren([page, elsewhere]),
    history: createMemoryHistory({ initialEntries: [`/company/shift-assignments${search}`] }),
  });
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queries}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  return { network, router, queries };
}

/** Access is read again and finds changes turned off, with everything else still cached. */
export async function turnChangesOff({ network, queries }: ReturnType<typeof renderPage>) {
  network.on("GET /api/v1/company/access-policy", () => ({
    status: 200,
    body: accessPolicyBody("READ_ONLY"),
  }));
  await act(() =>
    queries.invalidateQueries({
      predicate: ({ queryKey }) => JSON.stringify(queryKey).includes("access-policy"),
    }),
  );
}

export const askedPeople = (network: typeof operationNetwork.current) =>
  network.calls.filter((call) => call.key === PEOPLE).at(-1)?.input;
export const sent = (network: typeof operationNetwork.current, key: string) =>
  network.calls.filter((call) => call.key === key).at(-1)?.input;

/** The list is drawn twice, as cards and as a table; one is hidden by the screen's width. */
export async function choose(name: string) {
  const [button] = await screen.findAllByRole("button", { name: `Assign Shift to ${name}` });
  fireEvent.click(button as HTMLElement);
  return screen.getByRole("complementary");
}

export async function chooseShift(panel: HTMLElement, name: RegExp) {
  fireEvent.click(await within(panel).findByRole("radio", { name }));
}

export const happens = () => screen.getByRole("region", { name: "What will happen" });
export const says = (text: string) =>
  waitFor(() => expect(happens()).toHaveTextContent(text), later);
export const saveButton = () => screen.getByRole("button", { name: "Assign Shift" });
export const press = (name: string, scope: HTMLElement = document.body) =>
  fireEvent.click(within(scope).getByRole("button", { name }));

export async function pickDate(label: string, months: number, day: RegExp) {
  press(label);
  const dialog = screen.getByRole("dialog");
  for (let month = 0; month < months; month += 1) press("Next month", dialog);
  fireEvent.click(within(dialog).getByRole("button", { name: day }));
  press("Apply date", dialog);
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
}
