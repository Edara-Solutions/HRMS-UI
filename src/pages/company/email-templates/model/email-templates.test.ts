import { describe, expect, it } from "bun:test";

import { companyCommunicationsOperations as operations } from "@/shared/api";

import { emailTypesBody, variantsBody } from "../../../../test/company-communications-fixtures";
import { companyEmailTypes, eligibleVariants, previewLocale } from "./email-templates";

const types = operations.emailTypes.responses["200"].parse(emailTypesBody()).items;
const variants = operations.emailVariants.responses["200"].parse(variantsBody()).items;

describe("Company email eligibility", () => {
  /**
   * @given The catalogue includes Edara owner and Company employee invitations.
   * @when The Company catalogue filters the response.
   * @then It includes only the Company employee invitation.
   */
  it("never offers Edara-context types to the Company", () => {
    expect(companyEmailTypes(types).map((type) => type.key)).toEqual(["employee-invitation"]);
  });

  /**
   * @given The catalogue includes the active custom invitation and incompatible variants.
   * @when The template options are derived.
   * @then Only the same-context variant with the current payload version is offered.
   */
  it("offers only Company variants rendering the type at its payload version", () => {
    const [invitation] = companyEmailTypes(types);
    expect(
      invitation && eligibleVariants(invitation, variants).map((variant) => variant.key),
    ).toEqual(["company-employee-invitation-custom-v1"]);
  });

  /**
   * @given An employee invitation supports both locales and a fixture supports English only.
   * @when The preferred locale is Arabic.
   * @then Arabic is used when supported and English is used as the fallback.
   */
  it("previews in a supported locale, falling back to the type's first", () => {
    const [invitation] = companyEmailTypes(types);
    expect(invitation && previewLocale(invitation, "ar")).toBe("ar");
    expect(invitation && previewLocale({ ...invitation, supportedLocales: ["en"] }, "ar")).toBe(
      "en",
    );
  });
});
