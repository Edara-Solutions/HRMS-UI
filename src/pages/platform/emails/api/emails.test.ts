import { describe, expect, it } from "bun:test";

import { ContractViolation, platformCommunicationsOperations as operations } from "@/shared/api";

import { problemBody } from "../../../../test/operation-fakes";
import {
  platformCommunicationsIds,
  platformEmailTypesBody,
  platformPreviewBody,
  testSendResultBody,
} from "../../../../test/platform-communications-fixtures";
import { emailQueries } from "./emails";

describe("catalogue contract ownership", () => {
  const cases = [
    [operations.emailTypes, 200, {}, platformEmailTypesBody()],
    [
      operations.emailType,
      200,
      { params: { key: platformCommunicationsIds.emailTypeKey } },
      platformEmailTypesBody().items[0],
    ],
    [
      operations.emailPreview,
      200,
      { params: { key: platformCommunicationsIds.emailTypeKey }, query: { locale: "en" } },
      platformPreviewBody("en"),
    ],
    [
      operations.testSend,
      202,
      {
        body: {
          emailTypeKey: platformCommunicationsIds.emailTypeKey,
          recipientEmail: "test@example.com",
          locale: "en",
        },
      },
      testSendResultBody(),
    ],
  ] as const;
  for (const [operation, status, input, body] of cases)
    it(`pins ${operation.key} to its declared contracts`, () => {
      expect(operation.audience).toBe("platform");
      expect(operation.parseRequest(input)).toEqual(input);
      expect(operation.parseResponse(status, body)).toEqual(body);
      // Email operations use 4XX/5XX wildcards, so declared 4xx/5xx statuses parse successfully
      for (const failure of [400, 401, 403, 404])
        expect(operation.parseResponse(failure, problemBody(failure))).toMatchObject({
          status: failure,
        });
      // Undeclared exact status (429) still matches 4XX wildcard and parses
      expect(operation.parseResponse(429, problemBody(429))).toMatchObject({ status: 429 });
      // Malformed body throws ContractViolation
      expect(() => operation.parseResponse(status, { secret: "response-canary" })).toThrow(
        ContractViolation,
      );
    });
  /**
   * @given An operator reads the preview of one email type in one locale.
   * @when The query keys for that preview and for other operators, type keys and locales are compared.
   * @then The key is rooted at the platform audience, operator, operation, key and locale, differs for each variation and holds no credentials.
   */
  it("keys identity, resource and locale without credentials", () => {
    const userPublicId = "operator-a";
    const key = platformCommunicationsIds.emailTypeKey;
    const locale = "en";
    const first = emailQueries(userPublicId).preview(key, locale).queryKey;
    expect(first).toEqual<unknown>([
      "platform",
      userPublicId,
      operations.emailPreview.key,
      key,
      locale,
    ]);
    expect(first).not.toEqual(emailQueries("operator-b").preview(key, locale).queryKey);
    expect(first).not.toEqual(emailQueries(userPublicId).preview("other-key", locale).queryKey);
    expect(first).not.toEqual(emailQueries(userPublicId).preview(key, "ar").queryKey);
  });
});
