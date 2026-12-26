import { afterEach, describe, expect, it } from "bun:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { useCompanySession } from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";
import { i18next } from "@/shared/i18n";

import { companySessionFixture } from "../../../test/audience-fixtures";
import { accessPolicyBody } from "../../../test/company-organization-fixtures";
import { levelListBody } from "../../../test/company-people-fixtures";
import { operationNetwork } from "../../../test/operation-request-mock";
import { CompanyLevelPicker } from "./company-level-picker";

const level = (publicId: string, name: string, secondName: string) => ({
  publicId,
  name,
  nameLanguage: "en" as const,
  secondName,
});

afterEach(async () => {
  cleanup();
  useCompanySession.getState().clearSession();
  usePreferencesStore.setState({ locale: "en" });
  await i18next.changeLanguage("en");
});

describe("Company level picker", () => {
  /**
   * @given Levels whose seniority order is not alphabetical, and an Arabic reader.
   * @when The picker is opened.
   * @then They are offered in the company's order, in Arabic.
   */
  it("offers levels in list order in the reader's language", async () => {
    usePreferencesStore.setState({ locale: "ar" });
    await i18next.changeLanguage("ar");
    operationNetwork.install();
    operationNetwork.current.on("GET /api/v1/company/levels", () => ({
      status: 200,
      body: levelListBody(
        level("a0d67fb0-9562-4d94-a6d4-dce8e3ac17b6", "Trainee", "متدرب"),
        level("b1d67fb0-9562-4d94-a6d4-dce8e3ac17b6", "Senior", "خبير"),
      ),
    }));
    operationNetwork.current.on("GET /api/v1/company/access-policy", () => ({
      status: 200,
      body: accessPolicyBody("NORMAL"),
    }));
    const permissions = ["company-access-policies:read", "company-levels:read"];
    useCompanySession.getState().setSession(companySessionFixture({ permissions }));
    const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queries}>
        <CompanyLevelPicker id="level" value={null} onChange={() => {}} />
      </QueryClientProvider>,
    );

    const trigger = await screen.findByRole("combobox");
    await waitFor(() => expect(trigger).toBeEnabled());
    fireEvent.click(trigger);

    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "بدون مستوى",
      "متدرب",
      "خبير",
    ]);
  });
});
