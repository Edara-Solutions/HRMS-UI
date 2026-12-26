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
import { CompanyLevelsPage } from "./company-levels-page";

const at = "2026-04-01T00:00:00.000Z";

interface LevelRow {
  publicId: string;
  name: string;
  nameLanguage: "en" | "ar";
  secondName: string | null;
  position: number;
  heldBy: number;
  createdAt: string;
  updatedAt: string;
}

function level(digit: number, name: string, secondName: string | null, heldBy = 0): LevelRow {
  return {
    publicId: `a0d67fb0-9562-4d94-a6d4-dce8e3ac17b${digit}`,
    name,
    nameLanguage: "en",
    secondName,
    position: digit,
    heldBy,
    createdAt: at,
    updatedAt: at,
  };
}

const trainee = level(1, "Trainee", "متدرب");
const junior = level(2, "Junior", "مبتدئ", 6);
const mid = level(3, "Mid-level", null);
const all = ["company-levels:read", "company-levels:create", "company-levels:update"];

function renderLevels(
  items: LevelRow[] = [trainee, junior, mid],
  permissions = [...all, "company-levels:delete"],
) {
  operationNetwork.install();
  const network = operationNetwork.current;
  let saved = items;
  network.on("GET /api/v1/company/levels", () => ({ status: 200, body: { items: saved } }));
  network.on("GET /api/v1/company/levels/{levelPublicId}", () => ({ status: 200, body: saved[0] }));
  network.on("GET /api/v1/company/access-policy", () => ({
    status: 200,
    body: accessPolicyBody("NORMAL"),
  }));
  useCompanySession
    .getState()
    .setSession(
      companySessionFixture({ permissions: ["company-access-policies:read", ...permissions] }),
    );
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queries}>
      <CompanyLevelsPage />
    </QueryClientProvider>,
  );
  return {
    network,
    queries,
    save(next: LevelRow[]) {
      saved = next.map((row, index) => ({ ...row, position: index + 1 }));
      return { status: 200, body: { items: saved } };
    },
  };
}

/** The table's rows; the phone cards render the same Levels beside it. */
async function table() {
  return within(await screen.findByRole("table"));
}

async function shownNames() {
  const [, ...rows] = (await table()).getAllByRole("row");
  return rows.map((row) => row.querySelector("bdi")?.textContent);
}

async function press(name: string) {
  const button = (await table()).getByRole("button", { name });
  await waitFor(() => expect(button).toBeEnabled());
  button.focus();
  fireEvent.click(button);
  return button;
}

/** Holds every move until the test releases it. */
function holdMoves(page: ReturnType<typeof renderLevels>) {
  const sent: unknown[] = [];
  const releases: Array<(response: { status: number; body: unknown }) => void> = [];
  page.network.on("PUT /api/v1/company/levels/{levelPublicId}/position", (input) => {
    sent.push(input);
    return new Promise((resolve) => releases.push(resolve));
  });
  return { sent, releases };
}

const moveInput = (row: LevelRow, position: number) => ({
  params: { levelPublicId: row.publicId },
  body: { position },
});

afterEach(async () => {
  cleanup();
  useCompanySession.getState().clearSession();
  usePreferencesStore.setState({ locale: "en" });
  await i18next.changeLanguage("en");
});

describe("Company Levels", () => {
  /**
   * @given Levels whose order is not alphabetical.
   * @when The page is shown.
   * @then They are numbered in the company's order, with who holds them and fixed ends.
   */
  it("lists levels in the company's order", async () => {
    renderLevels();

    expect(await shownNames()).toEqual(["Trainee", "Junior", "Mid-level"]);
    const [, ...rows] = (await table()).getAllByRole("row");
    expect(rows.map((row) => row.querySelector("td")?.textContent)).toEqual(["1", "2", "3"]);
    expect((await table()).getByText("6 employees")).toBeInTheDocument();
    expect((await table()).getAllByText("No one")).toHaveLength(2);
    expect((await table()).getByRole("button", { name: "Move Trainee up" })).toBeDisabled();
    expect((await table()).getByRole("button", { name: "Move Mid-level down" })).toBeDisabled();
    expect(
      screen.getByText("1 is the most junior. New levels are added at the senior end."),
    ).toBeVisible();
  });

  /**
   * @given The add dialog.
   * @when Both names are saved.
   * @then The request carries both and the list is read again.
   */
  it("adds a level with a second name", async () => {
    const page = renderLevels([]);
    page.network.on("POST /api/v1/company/levels", (input) => {
      expect(input).toEqual({ body: { name: "Senior", secondName: "خبير" } });
      const senior = level(1, "Senior", "خبير");
      page.save([senior]);
      return { status: 201, body: senior };
    });

    const add = await screen.findByRole("button", { name: "Add level" });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Level name"), { target: { value: "Senior" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add Arabic name" }));
    fireEvent.change(within(dialog).getByLabelText("Arabic name (optional)"), {
      target: { value: "خبير" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save level" }));

    expect(await screen.findByText("Level saved.")).toBeVisible();
    expect(await shownNames()).toEqual(["Senior"]);
  });

  /**
   * @given A level.
   * @when It is renamed.
   * @then Only the corrected name is sent.
   */
  it("renames a level", async () => {
    const page = renderLevels();
    page.network.on("PATCH /api/v1/company/levels/{levelPublicId}", (input) => {
      expect(input).toEqual({
        params: { levelPublicId: trainee.publicId },
        body: { name: "Intern" },
      });
      return { status: 200, body: { ...trainee, name: "Intern" } };
    });

    await press("Edit Trainee");
    const dialog = screen.getByRole("dialog");
    fireEvent.change(await within(dialog).findByLabelText("Level name"), {
      target: { value: "Intern" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save level" }));

    expect(await screen.findByText("Level saved.")).toBeVisible();
  });

  /**
   * @given A move the server has not answered yet.
   * @when A level is moved by its button.
   * @then The new order shows at once, is announced, and the server's list then stands.
   */
  it("moves a level by button at once and announces the position", async () => {
    const page = renderLevels();
    const moves = holdMoves(page);

    await press("Move Junior down");

    expect(await shownNames()).toEqual(["Trainee", "Mid-level", "Junior"]);
    expect(screen.getByText("Junior moved to position 3 of 3.")).toBeInTheDocument();
    expect(moves.sent).toEqual([moveInput(junior, 3)]);
    // Down is now at the end, so focus stays on the row's other button.
    await waitFor(() => expect(document.activeElement).toHaveAccessibleName("Move Junior up"));
    moves.releases[0]?.(page.save([junior, mid, trainee]));
    await waitFor(async () =>
      expect(await shownNames()).toEqual(["Junior", "Mid-level", "Trainee"]),
    );
  });

  /**
   * @given A level's handle.
   * @when The arrow keys are pressed on it.
   * @then The level moves one place and the handle keeps focus.
   */
  it("moves a level with the arrow keys on its handle", async () => {
    const page = renderLevels();
    const moves = holdMoves(page);
    const handle = (await table()).getByRole("button", { name: "Reorder Mid-level" });
    await waitFor(() => expect(handle).toBeEnabled());
    handle.focus();

    fireEvent.keyDown(handle, { key: "ArrowUp" });

    expect(await shownNames()).toEqual(["Trainee", "Mid-level", "Junior"]);
    expect(moves.sent).toEqual([moveInput(mid, 2)]);
    await waitFor(() => expect(document.activeElement).toHaveAccessibleName("Reorder Mid-level"));
  });

  /**
   * @given Two moves made before the first is answered.
   * @when The server answers them.
   * @then They are sent one at a time, in order, and neither is lost on screen.
   */
  it("queues quick moves", async () => {
    const page = renderLevels();
    const moves = holdMoves(page);

    await press("Move Trainee down");
    await press("Move Trainee down");

    expect(await shownNames()).toEqual(["Junior", "Mid-level", "Trainee"]);
    expect(moves.sent).toEqual([moveInput(trainee, 2)]);
    moves.releases[0]?.(page.save([junior, trainee, mid]));
    await waitFor(() => expect(moves.sent).toHaveLength(2));
    expect(moves.sent[1]).toEqual(moveInput(trainee, 3));
    expect(await shownNames()).toEqual(["Junior", "Mid-level", "Trainee"]);
    // Someone else reordered too: only the second reply can show this.
    moves.releases[1]?.(page.save([mid, junior, trainee]));
    await waitFor(async () =>
      expect(await shownNames()).toEqual(["Mid-level", "Junior", "Trainee"]),
    );
  });

  /**
   * @given Two queued moves.
   * @when The server refuses the first.
   * @then The saved order returns with a message and the second is not sent.
   */
  it("rolls back a refused move", async () => {
    const page = renderLevels();
    const moves = holdMoves(page);
    await press("Move Trainee down");
    await press("Move Trainee down");

    moves.releases[0]?.({ status: 409, body: problemBody(409) });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The new order was not saved. The list shows the saved order.",
    );
    expect(await shownNames()).toEqual(["Trainee", "Junior", "Mid-level"]);
    expect(moves.sent).toHaveLength(1);
  });

  // jsdom has no PointerEvent, and without one the pointer fields are dropped.
  function pointer(
    target: Element | Window,
    type: string,
    clientY: number,
    { pointerId = 1, buttons = 1 } = {},
  ) {
    const init = { button: 0, buttons, clientY, bubbles: true, cancelable: true };
    const event = new MouseEvent(type, init);
    Object.defineProperty(event, "pointerId", { value: pointerId });
    fireEvent(target, event);
  }

  /**
   * @given A refused move still being reconciled.
   * @when Two more moves are made before it is over, and after.
   * @then Each is sent once, one request at a time.
   */
  it("sends moves made during reconciliation once, one at a time", async () => {
    const page = renderLevels();
    const moves = holdMoves(page);
    await press("Move Trainee down");
    let reread = () => {};
    page.network.on(
      "GET /api/v1/company/levels",
      () =>
        new Promise((resolve) => {
          reread = () => resolve({ status: 200, body: { items: [trainee, junior, mid] } });
        }),
    );
    moves.releases[0]?.({ status: 409, body: problemBody(409) });
    await waitFor(async () =>
      expect(await shownNames()).toEqual(["Trainee", "Junior", "Mid-level"]),
    );

    await press("Move Mid-level up");
    expect(moves.sent).toHaveLength(1);
    reread();
    await waitFor(() => expect(moves.sent).toHaveLength(2));
    await press("Move Mid-level up");

    expect(moves.sent).toEqual([moveInput(trainee, 2), moveInput(mid, 2)]);
    moves.releases[1]?.(page.save([trainee, mid, junior]));
    await waitFor(() => expect(moves.sent).toHaveLength(3));
    expect(moves.sent[2]).toEqual(moveInput(mid, 1));
  });

  /**
   * @given A move whose reply is lost, or is refused, with the list readable or not afterwards.
   * @when The page reports it.
   * @then It claims only what is known.
   */
  it.each([
    [
      true,
      true,
      "We could not confirm that the new order was saved. The list shows what is saved now.",
    ],
    [
      true,
      false,
      "We could not confirm that the new order was saved. Load the list again to check.",
    ],
    [false, false, "The new order was not saved."],
  ])("words a failed move (lost %p, list read %p)", async (lost, readable, message) => {
    const page = renderLevels();
    const moves = holdMoves(page);
    if (lost)
      page.network.on("PUT /api/v1/company/levels/{levelPublicId}/position", () => {
        throw new Error("connection lost");
      });
    await (await table()).findByRole("button", { name: "Move Trainee down" });
    if (!readable)
      page.network.on("GET /api/v1/company/levels", () => ({
        status: 500,
        body: problemBody(500),
      }));

    await press("Move Trainee down");
    moves.releases[0]?.({ status: 409, body: problemBody(409) });

    await waitFor(() =>
      expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toContain(message),
    );
  });

  /** Rows 40px tall, so a pointer's height says which rows it has passed. */
  async function grab(name: string) {
    const handle = (await table()).getByRole("button", { name: `Reorder ${name}` });
    await waitFor(() => expect(handle).toBeEnabled());
    const [, ...rows] = (await table()).getAllByRole("row");
    for (const row of rows) {
      row.getBoundingClientRect = () => {
        const index = [...(row.parentElement?.children ?? [])].indexOf(row);
        return new DOMRect(0, index * 40, 600, 40);
      };
    }
    pointer(handle, "pointerdown", 20);
  }

  /**
   * @given A level picked up by its handle.
   * @when It is carried past the others and dropped.
   * @then The list previews the order and one request is sent on the drop.
   */
  it("moves a level by dragging", async () => {
    const page = renderLevels();
    const moves = holdMoves(page);
    await grab("Trainee");

    pointer(window, "pointermove", 70);
    pointer(window, "pointermove", 110);
    expect(await shownNames()).toEqual(["Junior", "Mid-level", "Trainee"]);
    expect(moves.sent).toEqual([]);
    pointer(window, "pointerup", 110);

    expect(moves.sent).toEqual([moveInput(trainee, 3)]);
    expect(screen.getByText("Trainee moved to position 3 of 3.")).toBeInTheDocument();
  });

  /**
   * @given A level being dragged.
   * @when Escape is pressed.
   * @then It returns to its place and nothing is sent.
   */
  it("cancels a drag with Escape", async () => {
    const page = renderLevels();
    const moves = holdMoves(page);
    await grab("Trainee");
    pointer(window, "pointermove", 110);

    fireEvent.keyDown(window, { key: "Escape" });
    pointer(window, "pointerup", 110);

    expect(await shownNames()).toEqual(["Trainee", "Junior", "Mid-level"]);
    expect(moves.sent).toEqual([]);
  });

  /**
   * @given A level being dragged.
   * @when The release is lost, or the window loses focus.
   * @then The drag is abandoned and nothing is sent.
   */
  it.each(["a move with no button held", "window blur"])("abandons a drag on %s", async (loss) => {
    const page = renderLevels();
    const moves = holdMoves(page);
    await grab("Trainee");
    pointer(window, "pointermove", 110);

    if (loss === "window blur") fireEvent.blur(window);
    else pointer(window, "pointermove", 110, { buttons: 0 });

    expect(await shownNames()).toEqual(["Trainee", "Junior", "Mid-level"]);
    pointer(window, "pointerup", 110);
    expect(moves.sent).toEqual([]);
  });

  /**
   * @given A level being dragged.
   * @when Another pointer is cancelled.
   * @then The drag carries on.
   */
  it("ignores the cancel of another pointer", async () => {
    const page = renderLevels();
    const moves = holdMoves(page);
    await grab("Trainee");
    pointer(window, "pointermove", 110);

    pointer(window, "pointercancel", 0, { pointerId: 2 });
    pointer(window, "pointerup", 110);

    expect(moves.sent).toEqual([moveInput(trainee, 3)]);
  });

  /**
   * @given A level being dragged.
   * @when The list is read again and fails, or no longer has that level.
   * @then The drag is abandoned and nothing is sent.
   */
  it.each([
    ["the read fails", { status: 500, body: problemBody(500) }],
    ["the level is gone", { status: 200, body: { items: [{ ...junior, position: 1 }] } }],
  ])("abandons a drag when %s", async (_, reply) => {
    const page = renderLevels();
    const moves = holdMoves(page);
    await grab("Trainee");
    page.network.on("GET /api/v1/company/levels", () => reply);
    await page.queries.refetchQueries();
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Reorder Trainee" })).not.toBeInTheDocument(),
    );

    pointer(window, "pointermove", 10);
    pointer(window, "pointerup", 10);

    expect(moves.sent).toEqual([]);
  });

  /**
   * @given A move that has been answered.
   * @when A later read reorders the list after focus has left.
   * @then Focus is not pulled back.
   */
  it("forgets the used control once the move settles", async () => {
    const page = renderLevels();
    const moves = holdMoves(page);
    await press("Move Junior down");
    moves.releases[0]?.(page.save([trainee, mid, junior]));
    await waitFor(() =>
      expect(page.network.count("PUT /api/v1/company/levels/{levelPublicId}/position")).toBe(1),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    (document.activeElement as HTMLElement).blur();

    page.save([junior, trainee, mid]);
    await page.queries.refetchQueries();

    await waitFor(async () =>
      expect(await shownNames()).toEqual(["Junior", "Trainee", "Mid-level"]),
    );
    expect(document.body).toHaveFocus();
  });

  /**
   * @given A level just renamed, whose refetch has not ended.
   * @when It is opened again.
   * @then The form has the new name.
   */
  it("reopens a renamed level with its new name before the refetch ends", async () => {
    const page = renderLevels();
    page.network.on("PATCH /api/v1/company/levels/{levelPublicId}", () => ({
      status: 200,
      body: { ...trainee, name: "Intern" },
    }));
    await press("Edit Trainee");
    const first = screen.getByRole("dialog");
    fireEvent.change(await within(first).findByLabelText("Level name"), {
      target: { value: "Intern" },
    });
    page.network.on("GET /api/v1/company/levels/{levelPublicId}", () => new Promise(() => {}));
    page.network.on("GET /api/v1/company/levels", () => new Promise(() => {}));
    fireEvent.click(within(first).getByRole("button", { name: "Save level" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await press("Edit Trainee");

    expect(within(screen.getByRole("dialog")).getByLabelText("Level name")).toHaveValue("Intern");
  });

  /**
   * @given A level someone else has deleted.
   * @when Its delete is confirmed.
   * @then The page says so after the dialog closes.
   */
  it("says when the level was already deleted", async () => {
    const page = renderLevels();
    page.network.on("DELETE /api/v1/company/levels/{levelPublicId}", () => {
      page.save([junior, mid]);
      return { status: 404, body: problemBody(404) };
    });
    await press("Delete Trainee");

    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("This level was already deleted.");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  /**
   * @given A level nobody holds.
   * @when Its delete fails for another reason.
   * @then The dialog announces the failure.
   */
  it("announces a failed delete", async () => {
    const page = renderLevels();
    page.network.on("DELETE /api/v1/company/levels/{levelPublicId}", () => ({
      status: 500,
      body: problemBody(500),
    }));
    await press("Delete Trainee");
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await within(dialog).findByRole("alert")).toBeInTheDocument();
  });

  /**
   * @given Levels, one of which is deleted here or was already gone.
   * @when The delete ends.
   * @then Focus is on a neighbouring level, or on the heading when none is left.
   */
  it.each([
    [204, "Trainee", [trainee, junior, mid], "Edit Junior"],
    [204, "Mid-level", [trainee, junior, mid], "Edit Junior"],
    [404, "Trainee", [trainee, junior, mid], "Edit Junior"],
    [204, "Trainee", [trainee], "Levels"],
  ])("keeps focus in the list after a %i delete of %s", async (status, name, rows, target) => {
    const page = renderLevels(rows);
    page.network.on("DELETE /api/v1/company/levels/{levelPublicId}", () => {
      page.save(rows.filter((row) => row.name !== name));
      return status === 204 ? { status, body: undefined } : { status, body: problemBody(404) };
    });
    await press(`Delete ${name}`);

    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() =>
      expect(
        document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent,
      ).toBe(target),
    );
  });

  /**
   * @given A move in flight and another queued for a different level.
   * @when That second level is deleted.
   * @then Its queued move is never sent.
   */
  it("drops the queued moves of a deleted level", async () => {
    const page = renderLevels();
    const moves = holdMoves(page);
    page.network.on("DELETE /api/v1/company/levels/{levelPublicId}", () => {
      page.save([junior, trainee]);
      return { status: 204, body: undefined };
    });
    await press("Move Trainee down");
    await press("Move Mid-level up");
    await press("Delete Mid-level");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Level deleted.")).toBeVisible();

    moves.releases[0]?.(page.save([junior, trainee]));

    await waitFor(async () => expect(await shownNames()).toEqual(["Junior", "Trainee"]));
    expect(moves.sent).toEqual([moveInput(trainee, 2)]);
  });

  /**
   * @given A level held by employees.
   * @when Delete is chosen.
   * @then The page says how many hold it and offers no confirmation.
   */
  it("explains why a held level cannot be deleted", async () => {
    renderLevels();
    await press("Delete Junior");

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(
      "6 employees hold Junior. Reassign them before deleting this level.",
    );
    expect(within(dialog).queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });

  /**
   * @given A level nobody held when the list was read.
   * @when Its delete is refused because someone has been assigned it since.
   * @then The dialog gives the refreshed count instead of the confirmation.
   */
  it("shows the refreshed count after a refused delete", async () => {
    const page = renderLevels();
    page.network.on("DELETE /api/v1/company/levels/{levelPublicId}", (input) => {
      expect(input).toEqual({ params: { levelPublicId: trainee.publicId } });
      page.save([{ ...trainee, heldBy: 1 }, junior, mid]);
      return { status: 409, body: problemBody(409) };
    });
    await press("Delete Trainee");
    const dialog = screen.getByRole("dialog");

    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(
      await within(dialog).findByText(
        "1 employee holds Trainee. Reassign them before deleting this level.",
      ),
    ).toBeVisible();
    expect(within(dialog).queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("alert")).toHaveTextContent("1 employee holds Trainee.");
    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "Close" })).toHaveFocus(),
    );
  });

  /**
   * @given A level nobody holds.
   * @when Its delete is confirmed.
   * @then It leaves the list.
   */
  it("deletes a level after one confirmation", async () => {
    const page = renderLevels();
    page.network.on("DELETE /api/v1/company/levels/{levelPublicId}", () => {
      page.save([junior, mid]);
      return { status: 204, body: undefined };
    });
    await press("Delete Trainee");

    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("Level deleted.")).toBeVisible();
    await waitFor(async () => expect(await shownNames()).toEqual(["Junior", "Mid-level"]));
  });

  /**
   * @given A reader who may only view levels.
   * @when The list is shown.
   * @then Adding, reordering, editing and deleting are not offered.
   */
  it("offers only viewing without permission to change", async () => {
    renderLevels(undefined, ["company-levels:read"]);

    expect((await table()).getByRole("button", { name: "View Trainee" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^(Add|Move|Reorder|Edit|Delete)/ }),
    ).not.toBeInTheDocument();
  });

  /**
   * @given An Arabic reader.
   * @when The list is shown.
   * @then The Arabic column comes before the English one and holders are counted in Arabic.
   */
  it("puts the reader's language first", async () => {
    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    renderLevels([trainee, { ...junior, heldBy: 2 }, { ...mid, heldBy: 6 }]);

    const headers = (await table()).getAllByRole("columnheader").map((cell) => cell.textContent);
    expect(headers).toEqual(["الترتيب", "العربية", "الإنجليزية", "يشغله", "الإجراءات"]);
    for (const text of ["لا أحد", "موظفان", "6 موظفين"])
      expect((await table()).getByText(text)).toBeInTheDocument();
  });
});
