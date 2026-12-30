import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";
import { i18next } from "@/shared/i18n";

import { companySessionFixture } from "../../../../test/audience-fixtures";
import { clashProblem } from "../../../../test/clash-fixtures";
import { accessPolicyBody } from "../../../../test/company-organization-fixtures";
import {
  levelListBody,
  peopleIds,
  personBody,
  seniorLevel,
} from "../../../../test/company-people-fixtures";
import { problemBody } from "../../../../test/operation-fakes";
import { operationNetwork } from "../../../../test/operation-request-mock";
import { navigations } from "../../../../test/router-mock";
import { CreatePersonDialog } from "./create-person-dialog";

/** 21:30 UTC on 1 March: already 2 March in Dubai, still 1 March in New York. */
const lateEvening = new Date("2026-03-01T21:30:00Z");
const at = "2026-01-01T00:00:00.000Z";
const branch = (publicId: string, name: string, timeZone: string | null) => ({
  publicId,
  name,
  nameLanguage: "en" as const,
  secondName: null,
  streetAddress: null,
  city: name,
  country: "Egypt",
  timeZone,
  createdAt: at,
  updatedAt: at,
});
const dubai = branch("b1d67fb0-9562-4d94-a6d4-dce8e3ac17b6", "Dubai", "Asia/Dubai");
const cairo = branch("a0d67fb0-9562-4d94-a6d4-dce8e3ac17b6", "Cairo", null);

function renderDialog(extraPermissions: string[] = []) {
  const net = operationNetwork.install();
  net.on("GET /api/v1/company/access-policy", () => ({
    status: 200,
    body: accessPolicyBody("NORMAL"),
  }));
  net.on("GET /api/v1/company/users/generate-code", () => ({
    status: 200,
    body: { employeeCode: "EMP-9" },
  }));
  net.on("GET /api/v1/company/levels", () => ({
    status: 200,
    body: levelListBody(seniorLevel),
  }));
  net.on("GET /api/v1/company/branches", () => ({ status: 200, body: { items: [dubai, cairo] } }));
  useCompanySession.getState().setSession(
    companySessionFixture({
      permissions: [
        "users:create",
        "company-branches:read",
        "company-access-policies:read",
        ...extraPermissions,
      ],
      companyTimeZone: "America/New_York",
      displayTimeZone: "Asia/Tokyo",
    }),
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <CreatePersonDialog open onClose={() => undefined} />
    </QueryClientProvider>,
  );
  return within(screen.getByRole("dialog"));
}

async function pickBranch(dialog: ReturnType<typeof within>, option: RegExp | string) {
  const picker = dialog.getByRole("combobox", { name: "Branch" });
  await waitFor(() => expect(picker).toBeEnabled());
  fireEvent.click(picker);
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(lateEvening);
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  useCompanySession.getState().clearSession();
});

describe("Hire date default", () => {
  it("is today in the picked Branch's timezone, else the Company's", async () => {
    const dialog = renderDialog();
    const hireDate = dialog.getByLabelText("Hire date");
    expect(hireDate).toHaveValue("2026-03-01");

    await pickBranch(dialog, /^Dubai/);
    expect(hireDate).toHaveValue("2026-03-02");

    await pickBranch(dialog, /^Cairo/);
    expect(hireDate).toHaveValue("2026-03-01");
  });

  it("keeps a date the person typed when the Branch changes", async () => {
    const dialog = renderDialog();
    const hireDate = dialog.getByLabelText("Hire date");
    fireEvent.change(hireDate, { target: { value: "2026-02-15" } });

    await pickBranch(dialog, /^Dubai/);
    expect(hireDate).toHaveValue("2026-02-15");
  });
});

describe("Required hire date", () => {
  /**
   * @given A person whose hire date was cleared.
   * @when The form is saved.
   * @then The hire date field asks for it and nothing is sent.
   */
  it("asks for the hire date and sends nothing", async () => {
    const dialog = renderDialog();
    for (const [label, value] of [
      ["First name", "Omar"],
      ["Last name", "Nabil"],
      ["Work email", "omar@edara.test"],
    ] as const)
      fireEvent.change(dialog.getByLabelText(label), { target: { value } });
    const hireDate = dialog.getByLabelText("Hire date");
    fireEvent.change(hireDate, { target: { value: "" } });
    fireEvent.click(dialog.getByRole("button", { name: "Add person" }));

    await waitFor(() => expect(hireDate).toHaveAccessibleDescription("This field is required."));
    expect(operationNetwork.current.calls.some((call) => call.key.startsWith("POST"))).toBe(false);
  });
});

describe("New person's Level", () => {
  /**
   * @given Someone who may read Levels, adding a person.
   * @when A Level is chosen and the server refuses it as unavailable.
   * @then The Level is sent by public ID and the field says why it was refused.
   */
  it("sends the chosen Level and shows its refusal on the field", async () => {
    const dialog = renderDialog(["company-levels:read"]);
    const net = operationNetwork.current;
    net.on("POST /api/v1/company/users", () => ({
      status: 422,
      body: problemBody(422, { invalidParams: ["/levelPublicId"] }),
    }));
    for (const [label, value] of [
      ["First name", "Omar"],
      ["Last name", "Nabil"],
      ["Work email", "omar@edara.test"],
    ] as const)
      fireEvent.change(dialog.getByLabelText(label), { target: { value } });
    const level = await dialog.findByRole("combobox", { name: "Level" });
    await waitFor(() => expect(level).toBeEnabled());
    fireEvent.click(level);
    fireEvent.click(await screen.findByRole("option", { name: "Senior" }));
    fireEvent.click(dialog.getByRole("button", { name: "Add person" }));

    expect(
      await dialog.findByText("Select an active level. This one is no longer available."),
    ).toBeInTheDocument();
    expect(net.calls.find((call) => call.key.startsWith("POST"))?.input).toMatchObject({
      body: { levelPublicId: seniorLevel.publicId },
    });
  });
});

const shift = (index: number, name: string, secondName: string | null = null) => ({
  publicId: `c0d67fb0-9562-4d94-a6d4-dce8e3ac17${String(index).padStart(2, "0")}`,
  name,
  nameLanguage: "en" as const,
  secondName,
  repeats: "week" as const,
  days: Array.from({ length: 7 }, () => ({ kind: "off" as const })),
  worksOnHolidays: false,
  startsOn: "2026-01-01",
  nextChangeOn: null,
  createdAt: at,
  updatedAt: at,
});
const nights = shift(1, "Nights", "الليل");
const office = shift(2, "Office", "المكتب");
const shiftPermissions = ["company-shifts:read", "company-shifts:assign"];

function renderWithShifts(items = [office, nights], permissions = shiftPermissions) {
  const dialog = renderDialog(permissions);
  operationNetwork.current.on("GET /api/v1/company/shifts", () => ({
    status: 200,
    body: { items },
  }));
  return dialog;
}

const typed = [
  ["First name", "Omar"],
  ["Last name", "Nabil"],
  ["Work email", "omar@edara.test"],
] as const;

function typeThePerson(dialog: ReturnType<typeof within>) {
  for (const [label, value] of typed)
    fireEvent.change(dialog.getByLabelText(label), { target: { value } });
}

/** Saves and returns the body sent; the server refuses, so the dialog stays open. */
async function sentBody(dialog: ReturnType<typeof within>, status = 409) {
  const net = operationNetwork.current;
  net.on("POST /api/v1/company/users", () => ({ status, body: problemBody(status) }));
  fireEvent.click(dialog.getByRole("button", { name: /^(Add person|إضافة الفرد)$/ }));
  await waitFor(() => expect(net.calls.some((call) => call.key.startsWith("POST"))).toBe(true));
  return net.calls.find((call) => call.key.startsWith("POST"))?.input;
}

const shiftsRead = () =>
  operationNetwork.current.calls.filter((call) => call.key === "GET /api/v1/company/shifts");

async function shiftPicker(dialog: ReturnType<typeof within>, name = "Shift") {
  // Queried again on every try: a long list replaces the control shown while loading.
  await waitFor(() => expect(dialog.getByRole("combobox", { name })).toBeEnabled());
  return dialog.getByRole("combobox", { name });
}

describe("New person's Shift", () => {
  afterEach(async () => {
    usePreferencesStore.setState({ locale: "en" });
    await i18next.changeLanguage("en");
  });

  /**
   * @given Someone adding a person who may only read Shifts, or only assign them.
   * @when The form opens.
   * @then No Shift is offered and the Shifts are not read.
   */
  it.each([["company-shifts:read"], ["company-shifts:assign"]])(
    "offers no Shift with %s alone",
    async (permission) => {
      const dialog = renderWithShifts([office], [permission]);
      await pickBranch(dialog, /^Dubai/);
      expect(dialog.queryByRole("combobox", { name: "Shift" })).not.toBeInTheDocument();
      expect(shiftsRead()).toHaveLength(0);
    },
  );

  /**
   * @given Someone who may read and assign Shifts.
   * @when They add a person without touching the Shift.
   * @then The form says from which day a Shift would apply, and none is sent.
   */
  it("starts with no Shift and sends none", async () => {
    const dialog = renderWithShifts();
    const picker = await shiftPicker(dialog);
    expect(picker).toHaveTextContent("No Shift yet");
    expect(picker).toHaveAccessibleDescription(
      "Starts on the hire date, or today if that is later.",
    );
    typeThePerson(dialog);
    expect(await sentBody(dialog)).toHaveProperty("body.shiftPublicId", undefined);
  });

  /**
   * @given A Company with two Shifts.
   * @when One is chosen.
   * @then The Shifts are listed by name and the chosen one is sent by public ID.
   */
  it("sends the chosen Shift", async () => {
    const dialog = renderWithShifts();
    fireEvent.click(await shiftPicker(dialog));
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "No Shift yet",
      "Nights",
      "Office",
    ]);
    fireEvent.click(screen.getByRole("option", { name: "Office" }));
    typeThePerson(dialog);
    expect(await sentBody(dialog)).toMatchObject({ body: { shiftPublicId: office.publicId } });
  });

  /**
   * @given An Arabic reader and Shifts with two names.
   * @when The Shifts are opened.
   * @then The field, its hint and the names are Arabic, ordered by the Arabic names.
   */
  it("offers the Shifts in Arabic", async () => {
    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    const dialog = renderWithShifts();
    const picker = await shiftPicker(dialog, "الوردية");
    expect(picker).toHaveAccessibleDescription("تبدأ من تاريخ التعيين، أو من اليوم إن كان لاحقًا.");
    fireEvent.click(picker);
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "لا توجد وردية بعد",
      "الليل",
      "المكتب",
    ]);
  });

  /**
   * @given A chosen Shift that was deleted meanwhile.
   * @when The person is saved, refused as not found, and saved again.
   * @then The field says so and reads no Shift, everything typed stays, and the second save
   *       sends no Shift and succeeds.
   */
  it("marks a refused Shift on its field and takes the choice back", async () => {
    const dialog = renderWithShifts();
    const picker = await shiftPicker(dialog);
    fireEvent.click(picker);
    fireEvent.click(screen.getByRole("option", { name: "Office" }));
    typeThePerson(dialog);
    const net = operationNetwork.current;
    net.on("GET /api/v1/company/shifts", () => ({ status: 200, body: { items: [nights] } }));
    await sentBody(dialog, 404);

    const refusal = "Select another Shift. This one is no longer available.";
    expect(await dialog.findByText(refusal)).toBeInTheDocument();
    expect(picker).toHaveAttribute("aria-invalid", "true");
    for (const [label, value] of typed) expect(dialog.getByLabelText(label)).toHaveValue(value);
    await waitFor(() => expect(shiftsRead()).toHaveLength(2));
    expect(picker).toHaveTextContent("No Shift yet");

    net.on("POST /api/v1/company/users", () => ({
      status: 201,
      body: personBody(peopleIds.colleague),
    }));
    navigations.length = 0;
    fireEvent.click(dialog.getByRole("button", { name: "Add person" }));
    await waitFor(() => expect(navigations).toHaveLength(1));
    const saves = net.calls.filter((call) => call.key.startsWith("POST"));
    expect(saves).toHaveLength(2);
    expect(saves[1]?.input).toHaveProperty("body.shiftPublicId", undefined);
  });

  /**
   * @given A Shift that would give the new person overlapping work.
   * @when The person is saved and refused.
   * @then The overlap is explained with their name, and the Shift and everything typed stay.
   */
  it("explains a Shift that would overlap and keeps what was entered", async () => {
    const dialog = renderWithShifts();
    const picker = await shiftPicker(dialog);
    fireEvent.click(picker);
    fireEvent.click(screen.getByRole("option", { name: "Office" }));
    typeThePerson(dialog);
    operationNetwork.current.on("POST /api/v1/company/users", () => ({
      status: 422,
      body: problemBody(422, clashProblem(["shiftPublicId"])),
    }));
    fireEvent.click(dialog.getByRole("button", { name: "Add person" }));

    const alert = await dialog.findByRole("alert");
    expect(alert).toHaveTextContent("Omar Nabil can't start at 05:00 on Tuesday 5 Jan 2027.");
    expect(alert).toHaveTextContent("Choose another Shift or another hire date, or cancel.");
    expect(picker).toHaveTextContent("Office");
    for (const [label, value] of typed) expect(dialog.getByLabelText(label)).toHaveValue(value);
    expect(dialog.queryByText("Server English")).not.toBeInTheDocument();
  });

  /**
   * @given A refusal for overlapping work on screen.
   * @when The Shift or the hire date is changed.
   * @then The explanation goes, as it was about what was sent.
   */
  it.each(["Shift", "hire date"])("drops the explanation when the %s changes", async (changed) => {
    const dialog = renderWithShifts();
    const picker = await shiftPicker(dialog);
    fireEvent.click(picker);
    fireEvent.click(screen.getByRole("option", { name: "Office" }));
    typeThePerson(dialog);
    operationNetwork.current.on("POST /api/v1/company/users", () => ({
      status: 422,
      body: problemBody(422, clashProblem(["shiftPublicId"])),
    }));
    fireEvent.click(dialog.getByRole("button", { name: "Add person" }));
    await dialog.findByRole("alert");

    if (changed === "Shift") {
      await waitFor(() => expect(picker).toBeEnabled());
      fireEvent.click(picker);
      fireEvent.click(screen.getByRole("option", { name: "Nights" }));
    } else {
      fireEvent.change(dialog.getByLabelText("Hire date"), { target: { value: "2026-03-09" } });
    }

    await waitFor(() => expect(dialog.queryByRole("alert")).not.toBeInTheDocument());
  });

  /**
   * @given Shifts that are still being read.
   * @when The form opens.
   * @then The Shift field already holds its place, disabled.
   */
  it("shows the field disabled while the Shifts load", async () => {
    const dialog = renderDialog(shiftPermissions);
    operationNetwork.current.on("GET /api/v1/company/shifts", () => new Promise<never>(() => {}));
    expect(await dialog.findByRole("combobox", { name: "Shift" })).toBeDisabled();
  });

  /**
   * @given Shifts that cannot be loaded.
   * @when A person is added.
   * @then The form says why no Shift is offered and the person is sent without one.
   */
  it("lets the person be added when the Shifts cannot be loaded", async () => {
    const dialog = renderDialog(shiftPermissions);
    operationNetwork.current.on("GET /api/v1/company/shifts", () => ({
      status: 500,
      body: problemBody(500),
    }));
    expect(
      await dialog.findByText(
        "Shifts could not be loaded, so none is offered. You can still add the person without one.",
      ),
    ).toBeInTheDocument();
    expect(dialog.queryByRole("combobox", { name: "Shift" })).not.toBeInTheDocument();
    typeThePerson(dialog);
    expect(await sentBody(dialog)).toHaveProperty("body.shiftPublicId", undefined);
  });

  /**
   * @given More Shifts than a short list holds.
   * @when The list is opened.
   * @then It is scrolled into view, only as far as needed.
   */
  it("brings the opened list into view", async () => {
    const scrolled: [string | null, unknown][] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (options) {
      scrolled.push([this.getAttribute("role"), options]);
    };
    try {
      const many = ["A", "B", "C", "D", "E", "F", "G"].map((letter, index) =>
        shift(index + 10, `Crew ${letter}`),
      );
      const dialog = renderWithShifts(many);
      fireEvent.click(await shiftPicker(dialog));
      expect(scrolled).toContainEqual(["listbox", { block: "nearest" }]);
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  /**
   * @given A Company without any Shift.
   * @when The form opens.
   * @then No empty Shift control is shown.
   */
  it("shows no control when the Company has no Shifts", async () => {
    const client = renderWithShifts([]);
    await waitFor(() => expect(shiftsRead()).toHaveLength(1));
    await pickBranch(client, /^Dubai/);
    await waitFor(() =>
      expect(client.queryByRole("combobox", { name: "Shift" })).not.toBeInTheDocument(),
    );
    expect(client.queryByText("Shift")).not.toBeInTheDocument();
  });

  /**
   * @given More Shifts than a short list holds.
   * @when Someone uses the keyboard to search and choose.
   * @then Enter in the search saves nothing, Escape closes only the list, and choosing returns
   *       to the field.
   */
  it("searches many Shifts from the keyboard", async () => {
    const many = ["A", "B", "C", "D", "E", "F", "G"].map((letter, index) =>
      shift(index + 10, `Crew ${letter}`),
    );
    const dialog = renderWithShifts(many);
    const picker = await shiftPicker(dialog);
    typeThePerson(dialog);
    fireEvent.click(picker);
    const search = screen.getByPlaceholderText("Search Shifts");
    fireEvent.change(search, { target: { value: "crew e" } });
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Crew E"]);
    // `fireEvent` answers false when the default, here saving the form, was prevented.
    expect(fireEvent.keyDown(search, { key: "Enter" })).toBe(false);

    fireEvent.keyDown(search, { key: "Escape" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(picker).toHaveFocus();

    fireEvent.click(picker);
    fireEvent.click(screen.getByRole("option", { name: "Crew E" }));
    expect(picker).toHaveTextContent("Crew E");
    expect(picker).toHaveFocus();
    expect(await sentBody(dialog)).toMatchObject({ body: { shiftPublicId: many[4]?.publicId } });
  });
});
