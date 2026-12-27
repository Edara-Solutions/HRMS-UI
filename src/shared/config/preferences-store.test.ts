import { afterEach, describe, expect, it } from "bun:test";

import { defaultPresentation, usePreferencesStore } from "./preferences-store";

const id = "11111111-1111-4111-8111-111111111111";
afterEach(() => {
  usePreferencesStore.setState({ locale: "en", theme: "light", clock: "24h", scopes: {} });
  localStorage.clear();
});
describe("identity-scoped presentation", () => {
  /**
   * @given One person sets presentation choices in the Company portal.
   * @when The choices are stored and read again.
   * @then They apply to that person and portal only, and are saved with a version.
   */
  it("isolates audience and identity and persists a versioned envelope", async () => {
    usePreferencesStore
      .getState()
      .setPresentation(`company:${id}`, { sidebarCollapsed: true, notificationListStyle: "flat" });
    await usePreferencesStore.persist.rehydrate();
    const state = usePreferencesStore.getState();
    expect(state.scopes[`company:${id}`]).toEqual({
      sidebarCollapsed: true,
      notificationListStyle: "flat",
      notificationSound: "handover",
    });
    expect(state.scopes[`platform:${id}`] ?? defaultPresentation).toEqual(defaultPresentation);
    expect(
      state.scopes["company:22222222-2222-4222-8222-222222222222"] ?? defaultPresentation,
    ).toEqual(defaultPresentation);
    expect(JSON.parse(localStorage.getItem("hrms-preferences:v2") ?? "{}").version).toBe(2);
  });
  /**
   * @given Stored choices have no notification sound.
   * @when They are read.
   * @then The other choices are kept and the sound is the default.
   */
  it("keeps choices stored before the notification sound existed", async () => {
    localStorage.setItem(
      "hrms-preferences:v2",
      JSON.stringify({
        version: 2,
        state: {
          locale: "ar",
          theme: "dark",
          scopes: { [`company:${id}`]: { sidebarCollapsed: true, notificationListStyle: "sheet" } },
        },
      }),
    );
    await usePreferencesStore.persist.rehydrate();
    expect(usePreferencesStore.getState().scopes[`company:${id}`]).toEqual({
      sidebarCollapsed: true,
      notificationListStyle: "sheet",
      notificationSound: "handover",
    });
  });
  /**
   * @given Stored choices have no clock.
   * @when They are read, the 12-hour clock is chosen and they are read again.
   * @then The clock starts at 24-hour and the choice is remembered.
   */
  it("remembers the chosen clock, starting at 24-hour", async () => {
    localStorage.setItem(
      "hrms-preferences:v2",
      JSON.stringify({ version: 2, state: { locale: "ar", theme: "dark", scopes: {} } }),
    );
    await usePreferencesStore.persist.rehydrate();
    expect(usePreferencesStore.getState()).toMatchObject({ locale: "ar", clock: "24h" });

    usePreferencesStore.getState().setClock("12h");
    await usePreferencesStore.persist.rehydrate();
    expect(usePreferencesStore.getState().clock).toBe("12h");
  });
  /**
   * @given The stored sound has since been removed.
   * @when The choices are read.
   * @then The other choices are kept and the sound is the default.
   */
  it("falls back to the default when the stored sound no longer exists", async () => {
    localStorage.setItem(
      "hrms-preferences:v2",
      JSON.stringify({
        version: 2,
        state: {
          locale: "ar",
          theme: "dark",
          scopes: {
            [`company:${id}`]: {
              sidebarCollapsed: true,
              notificationListStyle: "sheet",
              notificationSound: "retired-sound",
            },
          },
        },
      }),
    );
    await usePreferencesStore.persist.rehydrate();
    expect(usePreferencesStore.getState().locale).toBe("ar");
    expect(usePreferencesStore.getState().scopes[`company:${id}`]).toEqual({
      sidebarCollapsed: true,
      notificationListStyle: "sheet",
      notificationSound: "handover",
    });
  });
  /**
   * @given Another tab turned the sound off.
   * @when This tab then stores a change of its own.
   * @then The sound stays off.
   */
  it("follows a choice made in another tab, and does not undo it later", () => {
    const { setPresentation } = usePreferencesStore.getState();
    setPresentation(`company:${id}`, { notificationSound: "glass" });
    const other = (localStorage.getItem("hrms-preferences:v2") ?? "").replace("glass", "off");
    localStorage.setItem("hrms-preferences:v2", other);

    window.dispatchEvent(
      new StorageEvent("storage", { key: "hrms-preferences:v2", storageArea: localStorage }),
    );
    setPresentation(`company:${id}`, { sidebarCollapsed: true });

    expect(usePreferencesStore.getState().scopes[`company:${id}`]).toMatchObject({
      notificationSound: "off",
      sidebarCollapsed: true,
    });
  });
  /**
   * @given Stored presentation settings have an invalid format, version or identity scope.
   * @when Preferences are rehydrated.
   * @then Scopes remain empty and the default locale is preserved.
   */
  it.each([
    ["malformed JSON", "garbage"],
    [
      "an old version",
      JSON.stringify({ version: 1, state: { locale: "ar", theme: "dark", scopes: {} } }),
    ],
    [
      "an invalid scope",
      JSON.stringify({
        version: 2,
        state: { locale: "en", theme: "light", scopes: { other: { sidebarCollapsed: true } } },
      }),
    ],
  ])("rejects stored preferences with %s", async (_reason, raw) => {
    localStorage.setItem("hrms-preferences:v2", raw);
    await usePreferencesStore.persist.rehydrate();
    expect(usePreferencesStore.getState().scopes).toEqual({});
    expect(usePreferencesStore.getState().locale).toBe("en");
  });
});
