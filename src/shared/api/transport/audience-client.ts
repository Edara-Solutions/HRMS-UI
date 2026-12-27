import ky, { HTTPError, type KyInstance } from "ky";

import type { AudienceTokens as LoginTokens } from "../../auth/audience-session";
import { withTabLock } from "../../browser";
import { ContractViolation } from "../contracts/contract-runtime";
import { apiBaseUrl } from "./config";
import { OperationRefusal } from "./operation-request";
import { readOperationResponse, type ResponseContract } from "./operation-response";

export interface AudienceClientOptions {
  audience: "company" | "platform";
  getAccessToken: () => string | undefined;
  refresh: (refreshToken: string) => Promise<LoginTokens>;
  getRefreshToken: () => string | undefined;
  /** Takes over the tokens last stored by any tab. Null once a tab has signed out. */
  takeLatestTokens: () => LoginTokens | null;
  getSessionGeneration: () => string;
  updateTokens: (tokens: LoginTokens) => void;
  clearSession: () => void;
  markUnavailable?: () => void;
  validateRefreshedIdentity?: () => Promise<void>;
  canReplayProtectedRead?: () => boolean;
  endsOnUnauthorized?: () => boolean;
}

export interface AudienceClient extends KyInstance {
  readonly audience: AudienceClientOptions["audience"] | "delegated";
}

/** The session a request was sent with. */
interface SentSession {
  accessToken: string;
  refreshToken: string;
  generation: string;
}

const apiOrigin = apiBaseUrl.replace(/\/api\/v1\/?$/, "");
const retryHeader = "X-Edara-Audience-Retry";

export function createAudienceClient(options: AudienceClientOptions): AudienceClient {
  const getGeneration = options.getSessionGeneration;
  const requestSessions = new WeakMap<object, SentSession>();
  let rotation:
    { refreshToken: string; generation: string; promise: Promise<LoginTokens | null> } | undefined;

  /**
   * Trades the refresh token for new tokens. The server ends the whole sign-in when a refresh
   * token comes back a second time, so one tab renews at a time and the others take its result.
   * Resolves to null when another tab signed out meanwhile.
   */
  function renew({
    accessToken,
    refreshToken,
    generation,
  }: SentSession): Promise<LoginTokens | null> {
    return withTabLock(`hrms-${options.audience}-session-renewal`, async () => {
      const latest = options.takeLatestTokens();
      if (latest?.refreshToken !== refreshToken || latest.accessToken !== accessToken)
        return latest;

      const tokens = await options.refresh(refreshToken);
      if (getGeneration() !== generation || options.getRefreshToken() !== refreshToken)
        return tokens;

      options.updateTokens(tokens);
      // Confirmed before the next tab's turn, so that tab is sure to find these tokens stored.
      if (getGeneration() === generation && options.getAccessToken() === tokens.accessToken)
        await options.validateRefreshedIdentity?.();
      return tokens;
    });
  }

  const client = ky.create({
    prefixUrl: apiOrigin,
    credentials: "omit",
    redirect: "error",
    retry: 0,
    hooks: {
      beforeRequest: [
        (request, requestOptions) => {
          const pathname = new URL(request.url).pathname;
          if (!pathname.startsWith(`/api/v1/${options.audience}/`)) {
            throw new Error("Request audience mismatch");
          }
          if (isAuthPath(request.url)) return;
          if (!request.headers.has("Authorization")) {
            const token = options.getAccessToken();
            if (token) request.headers.set("Authorization", `Bearer ${token}`);
          }
          const accessToken = options.getAccessToken();
          const refreshToken = options.getRefreshToken();
          if (
            accessToken &&
            refreshToken &&
            request.headers.get("Authorization") === `Bearer ${accessToken}`
          ) {
            requestSessions.set(requestOptions.context, {
              accessToken,
              refreshToken,
              generation: getGeneration(),
            });
          }
        },
      ],
      afterResponse: [
        async (request, requestOptions, response) => {
          const snapshot = requestSessions.get(requestOptions.context);
          const contract = responseContract(requestOptions.context.operation);
          if (response.status === 401 && contract) {
            await readOperationResponse(contract, response.clone());
          }
          if (
            response.status === 401 &&
            !isAuthPath(request.url) &&
            options.endsOnUnauthorized?.() === true
          ) {
            options.clearSession();
            return response;
          }
          if (
            response.status === 401 &&
            contract &&
            snapshot &&
            (!["GET", "HEAD"].includes(request.method) ||
              requestOptions.context.skipRefresh === true) &&
            getGeneration() === snapshot.generation &&
            options.getAccessToken() === snapshot.accessToken
          ) {
            options.clearSession();
            return response;
          }
          if (
            response.status !== 401 ||
            requestOptions.context.skipRefresh === true ||
            request.headers.has(retryHeader) ||
            isAuthPath(request.url) ||
            !["GET", "HEAD"].includes(request.method)
          ) {
            return response;
          }

          if (!snapshot) return response;
          if (getGeneration() !== snapshot.generation) return response;
          const { refreshToken } = snapshot;

          try {
            if (
              rotation?.refreshToken !== refreshToken ||
              rotation.generation !== snapshot.generation
            ) {
              rotation = {
                refreshToken,
                generation: snapshot.generation,
                promise: renew(snapshot),
              };
            }
            const tokens = await rotation.promise;
            if (
              !tokens ||
              getGeneration() !== snapshot.generation ||
              options.getRefreshToken() !== tokens.refreshToken ||
              options.getAccessToken() !== tokens.accessToken
            )
              return response;
            if (
              (tokens.mustChangePassword || options.canReplayProtectedRead?.() === false) &&
              !new URL(request.url).pathname.endsWith(`/${options.audience}/me`)
            )
              return response;
            const retryRequest = request.clone();
            retryRequest.headers.set("Authorization", `Bearer ${tokens.accessToken}`);
            retryRequest.headers.set(retryHeader, "true");
            const replay = await ky(retryRequest, { ...requestOptions, throwHttpErrors: false });
            if (replay.status === 401 && contract)
              await readOperationResponse(contract, replay.clone());
            if (
              replay.status === 401 &&
              getGeneration() === snapshot.generation &&
              options.getAccessToken() === tokens.accessToken
            ) {
              options.clearSession();
            }
            return replay;
          } catch (error) {
            if (rotation?.refreshToken === refreshToken) rotation = undefined;
            if (
              ((error instanceof HTTPError && error.response.status === 401) ||
                (error instanceof OperationRefusal && error.status === 401)) &&
              getGeneration() === snapshot.generation &&
              options.getRefreshToken() === refreshToken
            ) {
              options.clearSession();
              return response;
            }
            if (!(error instanceof ContractViolation) && getGeneration() === snapshot.generation)
              options.markUnavailable?.();
            throw error;
          }
        },
      ],
    },
  });

  return Object.assign(client, { audience: options.audience });
}

function isAuthPath(url: string): boolean {
  return /^\/api\/v1\/(company|platform)\/auth\/(login|refresh|accept-invitation|password-reset\/(request|confirm))$/.test(
    new URL(url).pathname,
  );
}

function responseContract(candidate: unknown): ResponseContract | undefined {
  if (
    typeof candidate !== "object" ||
    candidate === null ||
    !("audience" in candidate) ||
    !("key" in candidate) ||
    !("parseResponse" in candidate)
  )
    return;
  const { audience, key, parseResponse } = candidate;
  if (
    typeof key !== "string" ||
    typeof parseResponse !== "function" ||
    (audience !== "company" && audience !== "platform" && audience !== "delegated")
  )
    return;
  return {
    audience,
    key,
    parseResponse: (status, body, hasBody) => parseResponse(status, body, hasBody),
  };
}
