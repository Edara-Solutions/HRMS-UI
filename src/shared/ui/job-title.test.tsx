import { afterEach, describe, expect, it } from "bun:test";

import { cleanup, render } from "@testing-library/react";

import { usePreferencesStore } from "@/shared/config";
import type { EntryNames } from "@/shared/i18n";

import { JobTitle } from "./job-title";

const names = (name: string, secondName: string | null = null): EntryNames => ({
  name,
  nameLanguage: "en",
  secondName,
});

const senior = names("Senior", "خبير");
const accountant = names("Accountant", "محاسب");
const recruiter = names("Recruiter", "مسؤول توظيف");
const trainee = names("Trainee", "متدرب");
const midLevel = names("Mid-level");

afterEach(() => {
  cleanup();
  usePreferencesStore.setState({ locale: "en" });
});

describe("Job Titles", () => {
  /**
   * @given A Level and a Job, either of which may be missing or lack Arabic.
   * @when The title is shown in each language.
   * @then The word order is the reader's and a missing translation shows the name that exists.
   */
  it.each([
    [senior, accountant, "Senior Accountant", "محاسب خبير"],
    [null, recruiter, "Recruiter", "مسؤول توظيف"],
    [trainee, null, "Trainee", "متدرب"],
    [midLevel, accountant, "Mid-level Accountant", "محاسب Mid-level"],
    [null, null, "", ""],
  ])("reads %o with %o", (level, job, english, arabic) => {
    for (const [locale, expected] of [
      ["en", english],
      ["ar", arabic],
    ] as const) {
      usePreferencesStore.setState({ locale });
      const { container, unmount } = render(<JobTitle level={level} job={job} />);
      expect(container.textContent).toBe(expected);
      unmount();
    }
  });

  /**
   * @given An Arabic reader and a Level with only an English name.
   * @when The title is shown.
   * @then Each part is isolated and marked with its own language.
   */
  it("isolates each part in its language", () => {
    usePreferencesStore.setState({ locale: "ar" });
    const { container } = render(<JobTitle level={midLevel} job={accountant} />);

    const parts = [...container.querySelectorAll("bdi")];
    expect(parts.map((part) => [part.lang, part.textContent])).toEqual([
      ["ar", "محاسب"],
      ["en", "Mid-level"],
    ]);
  });
});
