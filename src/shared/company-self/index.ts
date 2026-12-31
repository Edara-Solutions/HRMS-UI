import { operation as clearAddress } from "@/generated/company/delete-api-v1-company-me-address";
import { operation as revoke } from "@/generated/company/delete-api-v1-company-me-sessions-sessionid";
import { operation as address } from "@/generated/company/get-api-v1-company-me-address";
import { operation as assignments } from "@/generated/company/get-api-v1-company-me-assignments";
import { operation as employmentPeriods } from "@/generated/company/get-api-v1-company-me-employment-periods";
import { operation as profile } from "@/generated/company/get-api-v1-company-me-profile";
import { operation as sessions } from "@/generated/company/get-api-v1-company-me-sessions";
import { operation as updateProfile } from "@/generated/company/patch-api-v1-company-me-profile";
import { operation as email } from "@/generated/company/post-api-v1-company-me-email";
import { operation as setAddress } from "@/generated/company/put-api-v1-company-me-address";

import { loadCompanyIdentity } from "../api/transport/company-api";
import { companyApiClient } from "../api/transport/company-client";
import { executeOperationRequest, type RequestContract } from "../api/transport/operation-request";
import { useCompanySession } from "../auth/company-session";

export const companySelfSchemas = {
  profile: updateProfile.requestSchema.shape.body,
  email: email.requestSchema.shape.body,
};

async function request(operation: RequestContract, input: unknown, signal?: AbortSignal) {
  const state = useCompanySession.getState();
  const { generation, session, status } = state;
  if (!session || status !== "authenticated" || !state.isCurrentGeneration(generation))
    throw new Error("Session unavailable");
  const result = await executeOperationRequest(companyApiClient, operation, input, { signal });
  if (!useCompanySession.getState().isCurrentGeneration(generation))
    throw new Error("Session changed");
  return result;
}

export async function readCompanyProfile(signal?: AbortSignal) {
  return profile.responses["200"].parse(await request(profile, {}, signal));
}

export async function updateCompanyProfile(input: unknown) {
  const result = updateProfile.responses["200"].parse(
    await request(updateProfile, { body: input }),
  );
  await useCompanySession.getState().revalidate(loadCompanyIdentity);
  return result;
}

export async function changeCompanyEmail(input: unknown) {
  const generation = useCompanySession.getState().generation;
  try {
    await request(email, { body: input });
  } finally {
    if (useCompanySession.getState().isCurrentGeneration(generation))
      await useCompanySession.getState().revalidate(loadCompanyIdentity);
  }
}

export async function readCompanySessions(page: number, signal?: AbortSignal) {
  return sessions.responses["200"].parse(
    await request(sessions, { query: { page, pageSize: 20 } }, signal),
  );
}

export async function revokeCompanySession(sessionId: string) {
  await request(revoke, { params: { sessionId } });
  if (useCompanySession.getState().session?.sessionId === sessionId)
    useCompanySession.getState().clearSession();
}

/** The caller's own Employment Periods, newest first. The leaving notes are not theirs to read. */
export async function readCompanyEmploymentHistory(signal?: AbortSignal) {
  return employmentPeriods.responses["200"].parse(await request(employmentPeriods, {}, signal));
}

/** The caller's own Organization Assignments, newest first, with their Manager and HR by name. */
export async function readCompanyAssignmentHistory(signal?: AbortSignal) {
  return assignments.responses["200"].parse(await request(assignments, {}, signal));
}

export async function readCompanyAddress(signal?: AbortSignal) {
  return address.responses["200"].parse(await request(address, {}, signal));
}

export async function saveCompanyAddress(value: unknown) {
  return setAddress.responses["200"].parse(await request(setAddress, { body: { address: value } }));
}

export async function removeCompanyAddress() {
  await request(clearAddress, {});
}
