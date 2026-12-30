import { afterEach, describe, expect, it } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";
import { i18next } from "@/shared/i18n";

import { companySessionFixture } from "../../../../test/audience-fixtures";
import { accessPolicyBody } from "../../../../test/company-organization-fixtures";
import { problemBody } from "../../../../test/operation-fakes";
import { operationNetwork } from "../../../../test/operation-request-mock";
import { CompanyJobsPage } from "./company-jobs-page";

const at = "2026-04-01T00:00:00.000Z";
const accountant = {
  publicId: "a0d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
  name: "Accountant",
  nameLanguage: "en" as const,
  secondName: null,
  createdAt: at,
  updatedAt: at,
};

type JobRow = Omit<typeof accountant, "nameLanguage" | "secondName"> & {
  nameLanguage: "en" | "ar";
  secondName: string | null;
};

function renderJobs(items: JobRow[], mayEdit = true) {
  operationNetwork.install();
  const network = operationNetwork.current;
  network.on("GET /api/v1/company/jobs", () => ({ status: 200, body: { items } }));
  network.on("GET /api/v1/company/jobs/{jobPublicId}", () => ({ status: 200, body: items[0] }));
  network.on("GET /api/v1/company/access-policy", () => ({
    status: 200,
    body: accessPolicyBody("NORMAL"),
  }));
  useCompanySession.getState().setSession(
    companySessionFixture({
      permissions: [
        "company-access-policies:read",
        "company-jobs:read",
        "company-jobs:create",
        ...(mayEdit ? ["company-jobs:update"] : []),
        "company-jobs:delete",
      ],
    }),
  );
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queries}>
      <CompanyJobsPage />
    </QueryClientProvider>,
  );
  return network;
}

afterEach(async () => {
  cleanup();
  useCompanySession.getState().clearSession();
  usePreferencesStore.setState({ locale: "en" });
  await i18next.changeLanguage("en");
});

describe("Company Jobs", () => {
  it("creates a job and refreshes the list", async () => {
    const items: (typeof accountant)[] = [];
    const network = renderJobs(items);
    network.on("POST /api/v1/company/jobs", (input) => {
      expect(input).toEqual({ body: { name: "Accountant" } });
      items.push(accountant);
      return { status: 201, body: accountant };
    });

    await screen.findByText("No jobs yet");
    const add = screen.getByRole("button", { name: "Add job" });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Job name"), {
      target: { value: " Accountant " },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save job" }));

    expect(await screen.findByText("Job saved.")).toBeVisible();
    expect(await screen.findAllByText("Accountant")).not.toHaveLength(0);
  });

  it("shows a duplicate name on the name field and keeps the dialog open", async () => {
    const network = renderJobs([accountant]);
    network.on("POST /api/v1/company/jobs", () => ({ status: 409, body: problemBody(409) }));

    const add = await screen.findByRole("button", { name: "Add job" });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    const dialog = screen.getByRole("dialog");
    const name = within(dialog).getByLabelText("Job name");
    fireEvent.change(name, { target: { value: "accountant" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save job" }));

    expect(await within(dialog).findByText("A job with this name already exists.")).toBeVisible();
    await waitFor(() => expect(name).toHaveAttribute("aria-invalid", "true"));
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it("renames a job by sending only the corrected name", async () => {
    const network = renderJobs([accountant]);
    network.on("PATCH /api/v1/company/jobs/{jobPublicId}", (input) => {
      expect(input).toEqual({
        params: { jobPublicId: accountant.publicId },
        body: { name: "Senior Accountant" },
      });
      return { status: 200, body: { ...accountant, name: "Senior Accountant" } };
    });

    const [edit] = await screen.findAllByRole("button", { name: "Edit" });
    await waitFor(() => expect(edit).toBeEnabled());
    fireEvent.click(edit);
    const dialog = screen.getByRole("dialog");
    const name = await within(dialog).findByLabelText("Job name");
    fireEvent.change(name, { target: { value: "Senior Accountant" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save job" }));

    expect(await screen.findByText("Job saved.")).toBeVisible();
  });

  /**
   * @given A job just renamed, whose refetch has not ended.
   * @when It is opened again.
   * @then The form has the new name.
   */
  it("reopens a renamed job with its new name before the refetch ends", async () => {
    const network = renderJobs([accountant]);
    network.on("PATCH /api/v1/company/jobs/{jobPublicId}", () => {
      network.on("GET /api/v1/company/jobs/{jobPublicId}", () => new Promise(() => {}));
      return { status: 200, body: { ...accountant, name: "Renamed" } };
    });

    const [edit] = await screen.findAllByRole("button", { name: "Edit" });
    await waitFor(() => expect(edit).toBeEnabled());
    fireEvent.click(edit);
    const name = await screen.findByLabelText("Job name");
    fireEvent.change(name, { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save job" }));
    await screen.findByText("Job saved.");
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]);

    expect(await screen.findByLabelText("Job name")).toHaveValue("Renamed");
  });

  /**
   * @given A job a colleague renames after this reader last opened it.
   * @when It is opened again, and the name is typed over before the fresh record arrives.
   * @then The untouched second name follows the record and the typed name stays.
   */
  it("follows a colleague's rename when job Edit is reopened", async () => {
    const network = renderJobs([accountant]);
    const [edit] = await screen.findAllByRole("button", { name: "Edit" });
    await waitFor(() => expect(edit).toBeEnabled());
    fireEvent.click(edit);
    await screen.findByLabelText("Job name");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const reply = Promise.withResolvers<{ status: number; body: unknown }>();
    network.on("GET /api/v1/company/jobs/{jobPublicId}", () => reply.promise);

    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0] as HTMLElement);
    const name = await screen.findByLabelText("Job name");
    fireEvent.change(name, { target: { value: "Typed" } });
    reply.resolve({ status: 200, body: { ...accountant, name: "Renamed", secondName: "محاسب" } });

    expect(await screen.findByLabelText("Arabic name (optional)")).toHaveValue("محاسب");
    expect(name).toHaveValue("Typed");
  });

  it("explains that current employees block deletion", async () => {
    const network = renderJobs([accountant]);
    network.on("DELETE /api/v1/company/jobs/{jobPublicId}", (input) => {
      expect(input).toEqual({ params: { jobPublicId: accountant.publicId } });
      return { status: 409, body: problemBody(409) };
    });

    const [remove] = await screen.findAllByRole("button", { name: "Delete" });
    await waitFor(() => expect(remove).toBeEnabled());
    fireEvent.click(remove);
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText(
        "Delete Accountant from the job catalog? Former employees keep it on their records.",
      ),
    ).toBeVisible();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(
      await within(dialog).findByText("Reassign current employees before deleting this job."),
    ).toBeVisible();
  });
});

describe("Company Jobs in two languages", () => {
  const bilingual = { ...accountant, secondName: "محاسب" };
  const recruiter = {
    ...accountant,
    publicId: "b1d67fb0-9562-4d94-a6d4-dce8e3ac17b6",
    name: "مسؤول توظيف",
    nameLanguage: "ar" as const,
  };

  async function openAdd() {
    const add = await screen.findByRole("button", { name: "Add job" });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    return screen.getByRole("dialog");
  }

  function fill(dialog: HTMLElement, name: string, secondName: string) {
    fireEvent.change(within(dialog).getByLabelText("Job name"), { target: { value: name } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add Arabic name" }));
    fireEvent.change(within(dialog).getByLabelText("Arabic name (optional)"), {
      target: { value: secondName },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save job" }));
  }

  /**
   * @given The add dialog.
   * @when Both names are typed and saved.
   * @then The request carries both, trimmed.
   */
  it("creates a job with a second name", async () => {
    const network = renderJobs([]);
    network.on("POST /api/v1/company/jobs", (input) => {
      expect(input).toEqual({ body: { name: "Accountant", secondName: "محاسب" } });
      return { status: 201, body: bilingual };
    });

    fill(await openAdd(), "Accountant", " محاسب ");

    expect(await screen.findByText("Job saved.")).toBeVisible();
  });

  /**
   * @given A job with both names.
   * @when The Arabic name is cleared and saved.
   * @then Only the second name is sent, as null.
   */
  it("clears a second name", async () => {
    const network = renderJobs([bilingual]);
    network.on("PATCH /api/v1/company/jobs/{jobPublicId}", (input) => {
      expect(input).toEqual({
        params: { jobPublicId: accountant.publicId },
        body: { secondName: null },
      });
      return { status: 200, body: accountant };
    });

    const [edit] = await screen.findAllByRole("button", { name: "Edit" });
    await waitFor(() => expect(edit).toBeEnabled());
    fireEvent.click(edit as HTMLElement);
    const dialog = screen.getByRole("dialog");
    fireEvent.change(await within(dialog).findByLabelText("Arabic name (optional)"), {
      target: { value: "" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save job" }));

    expect(await screen.findByText("Job saved.")).toBeVisible();
  });

  /**
   * @given A job without an Arabic name.
   * @when "Add Arabic" is chosen in the list.
   * @then The edit dialog opens with focus in the Arabic name.
   */
  it("opens the missing name from the list", async () => {
    renderJobs([accountant]);
    const [add] = await screen.findAllByRole("button", {
      name: "Add Arabic name for Accountant",
    });
    fireEvent.click(add as HTMLElement);

    const second = await screen.findByLabelText("Arabic name (optional)");
    await waitFor(() => expect(second).toHaveFocus());
  });

  /**
   * @given Another job holds a name in each language.
   * @when A new job is refused for repeating one of them.
   * @then The duplicate message is on the field that repeats it, which takes focus.
   */
  it.each([
    ["Bookkeeper", "محاسب", "Arabic name (optional)"],
    ["Accountant", "ماسك دفاتر", "Job name"],
  ])("marks the clashing name of %s", async (name, secondName, label) => {
    const network = renderJobs([bilingual]);
    network.on("POST /api/v1/company/jobs", () => ({ status: 409, body: problemBody(409) }));

    const dialog = await openAdd();
    fill(dialog, name, secondName);

    const field = within(dialog).getByLabelText(label);
    await waitFor(() => expect(field).toHaveFocus());
    expect(field).toHaveAccessibleDescription("A job with this name already exists.");
    expect(within(dialog).getAllByRole("alert")).toHaveLength(1);
  });

  /**
   * @given Names the form accepts.
   * @when The server refuses the save with 422.
   * @then The page shows its usual outcome, and neither name is marked.
   */
  it("shows the page's outcome for a 422", async () => {
    const network = renderJobs([]);
    network.on("POST /api/v1/company/jobs", () => ({ status: 422, body: problemBody(422) }));

    const dialog = await openAdd();
    fill(dialog, "Accountant", "محاسب");

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "The job changed. Refresh the list before trying again.",
    );
    expect(within(dialog).getByLabelText("Job name")).toHaveAttribute("aria-invalid", "false");
    expect(within(dialog).getByLabelText("Arabic name (optional)")).toHaveAttribute(
      "aria-invalid",
      "false",
    );
  });

  /**
   * @given A job without an Arabic name.
   * @when It is added through "Add Arabic", which the save removes, or through Edit.
   * @then Focus ends on that job's Edit button.
   */
  it.each(["Add Arabic name for Accountant", "Edit"])(
    "returns focus to Edit after saving from %s",
    async (trigger) => {
      const items: JobRow[] = [accountant];
      const network = renderJobs(items);
      network.on("PATCH /api/v1/company/jobs/{jobPublicId}", () => {
        items[0] = bilingual;
        return { status: 200, body: bilingual };
      });

      const [open] = await screen.findAllByRole("button", { name: trigger });
      await waitFor(() => expect(open).toBeEnabled());
      (open as HTMLElement).focus();
      fireEvent.click(open as HTMLElement);
      const dialog = screen.getByRole("dialog");
      if (trigger === "Edit")
        fireEvent.click(await within(dialog).findByRole("button", { name: "Add Arabic name" }));
      fireEvent.change(await within(dialog).findByLabelText("Arabic name (optional)"), {
        target: { value: "محاسب" },
      });
      fireEvent.click(within(dialog).getByRole("button", { name: "Save job" }));

      await waitFor(() =>
        expect(screen.queryByRole("button", { name: /name for/ })).not.toBeInTheDocument(),
      );
      await waitFor(() =>
        expect(screen.getAllByRole("button", { name: "Edit" })).toContain(
          document.activeElement as HTMLElement,
        ),
      );
    },
  );

  /**
   * @given An Arabic reader, one job with both names and one with only an Arabic name.
   * @when The list is shown.
   * @then Arabic comes first, and the missing English name can be added.
   */
  it("puts the reader's language first", async () => {
    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    renderJobs([bilingual, recruiter]);

    const [, ...rows] = await screen.findAllByRole("row");
    const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
    expect(headers.slice(0, 2)).toEqual(["العربية", "الإنجليزية"]);
    expect(rows.map((row) => within(row).getAllByRole("cell")[0]?.textContent)).toEqual([
      "محاسب",
      "مسؤول توظيف",
    ]);
    expect(
      within(rows[1] as HTMLElement).getByRole("button", {
        name: "إضافة الاسم الإنجليزي لـ مسؤول توظيف",
      }),
    ).toBeInTheDocument();
  });

  /**
   * @given A reader who may not edit jobs.
   * @when The list shows a job without an Arabic name and one is viewed.
   * @then The gap reads "Not added" with no way to add, and the view shows the names that exist.
   */
  it("offers no way to add a name without edit permission", async () => {
    renderJobs([bilingual, recruiter], false);
    const [view] = await screen.findAllByRole("button", { name: "View" });

    expect(screen.queryByRole("button", { name: /name for/ })).not.toBeInTheDocument();
    expect(screen.getByText("Not added")).toBeInTheDocument();
    fireEvent.click(view as HTMLElement);
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByText("محاسب")).toBeInTheDocument();
  });
});

describe("A Job form whose save is refused as read-only", () => {
  /**
   * @given A form with something typed.
   * @when The save is refused because the Company no longer takes changes.
   * @then The form stays with what was typed, saving closed and the reason said.
   */
  it("keeps what was typed", async () => {
    const network = renderJobs([]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Add job" })).toBeEnabled());
    fireEvent.click(await screen.findByRole("button", { name: "Add job" }));
    const dialog = screen.getByRole("dialog");
    await waitFor(() =>
      expect(within(dialog).getByRole("textbox", { name: /name/i })).toBeEnabled(),
    );
    fireEvent.change(within(dialog).getByLabelText("Job name"), { target: { value: "Auditor" } });
    network.on("GET /api/v1/company/access-policy", () => ({
      status: 200,
      body: accessPolicyBody("READ_ONLY"),
    }));
    network.on("POST /api/v1/company/jobs", () => ({
      status: 403,
      body: problemBody(403, { code: "COMPANY_ACCESS_DENIED", mode: "READ_ONLY" }),
    }));

    fireEvent.click(within(dialog).getByRole("button", { name: "Save job" }));

    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "Save job" })).toBeDisabled(),
    );
    await waitFor(() => expect(network.count("GET /api/v1/company/access-policy")).toBe(2));
    expect(within(dialog).getByLabelText("Job name")).toHaveValue("Auditor");
    expect(within(dialog).getByLabelText("Job name")).toBeEnabled();
    expect(
      within(dialog).getAllByText("Changes are paused for your company workspace.").length,
    ).toBeGreaterThan(0);
  });
});
