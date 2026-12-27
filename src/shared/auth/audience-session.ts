import { z } from "zod";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { SuccessResponse as LoginTokens } from "@/generated/company/post-api-v1-company-auth-login";
import type { SuccessResponse as PlatformLoginTokens } from "@/generated/platform/post-api-v1-platform-auth-login";

export type AudienceName = "company" | "platform";
export type AudienceTokens = LoginTokens | PlatformLoginTokens;
export type AudienceSession<User> = AudienceTokens & { user: User };
export type AudienceStatus =
  | "anonymous"
  | "hydrating"
  | "unavailable"
  | "authenticating"
  | "authenticated"
  | "must_change_password"
  | "refreshing"
  | "expired"
  | "forbidden";
export type SessionStatus = AudienceStatus;

interface RevalidationOptions {
  joinExisting?: boolean;
}

const persistedEnvelopeSchema = z.object({ version: z.literal(1), state: z.unknown() });
const persistedGenerationSchema = z.object({ audience: z.string(), generation: z.string() });

export interface AudienceSessionState<User extends { mustChangePassword: boolean }> {
  generation: string;
  eventKind: "replacement" | "rotation" | "logout";
  session: AudienceSession<User> | null;
  status: AudienceStatus;
  setSession: (session: AudienceSession<User>) => void;
  updateTokens: (tokens: AudienceTokens) => void;
  clearSession: () => void;
  setStatus: (status: AudienceStatus) => void;
  setAuthenticating: () => number;
  isCurrentAttempt: (attempt: number) => boolean;
  isCurrentGeneration: (generation: string) => boolean;
  /** Takes over the session last stored by any tab, when it differs from the one held here. */
  takeLatestSession: () => AudienceSession<User> | null;
  revalidate: (loadUser: () => Promise<User>, options?: RevalidationOptions) => Promise<void>;
  authenticate: (
    loadSession: () => Promise<AudienceSession<User>>,
  ) => Promise<AudienceSession<User>>;
  stopStorageSync: () => void;
}

/**
 * Whether storage holds a change that another tab made to this same sign-in, such as renewed
 * tokens. It is taken as it is: confirming the identity again would close every page and lose
 * what is typed there.
 */
function continuesSignIn(
  current: { session: unknown; status: AudienceStatus; generation: string },
  stored: { session: unknown; generation: string },
) {
  return (
    current.session !== null &&
    stored.session !== null &&
    current.generation === stored.generation &&
    (current.status === "authenticated" || current.status === "hydrating")
  );
}

export function createAudienceSessionStore<User extends { mustChangePassword: boolean }>(
  audience: AudienceName,
  storageKey: string,
  sessionSchema?: z.ZodType<AudienceSession<User>>,
  clearIdentityCache: () => void = () => {},
  onStorageAdopted: (
    previous: AudienceSession<User> | null,
    next: AudienceSession<User> | null,
  ) => void = () => {},
) {
  const persistedSessionSchema = sessionSchema
    ? z
        .object({
          audience: z.literal(audience),
          generation: z.string().min(1),
          eventKind: z.enum(["replacement", "rotation", "logout"]),
          session: sessionSchema.nullable(),
        })
        .strict()
    : undefined;
  let attempt = 0;
  let validation: { attempt: number; promise: Promise<void> } | undefined;
  const readStoredState = (): unknown => {
    try {
      const envelope: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "null");
      return persistedEnvelopeSchema.safeParse(envelope).data?.state;
    } catch {
      return undefined;
    }
  };
  const hasCurrentGeneration = () => {
    const stored = persistedGenerationSchema.safeParse(readStoredState()).data;
    return stored?.audience === audience && stored.generation === store.getState().generation;
  };
  const readStoredSession = () => persistedSessionSchema?.safeParse(readStoredState()).data;
  const adoptStorage = () => {
    const previous = store.getState();
    const stored = readStoredSession();
    if (!stored || !continuesSignIn(previous, stored)) {
      attempt += 1;
      clearIdentityCache();
    }
    void store.persist?.rehydrate();
    onStorageAdopted(previous.session, store.getState().session);
  };
  const synchronizeStorage = (event: StorageEvent) => {
    if (event.storageArea !== localStorage || (event.key !== storageKey && event.key !== null))
      return;
    adoptStorage();
  };
  const store = create<AudienceSessionState<User>>()(
    persist(
      (set, get): AudienceSessionState<User> => ({
        session: null,
        status: "anonymous",
        generation: crypto.randomUUID(),
        eventKind: "logout",
        setSession: (session) => {
          attempt += 1;
          clearIdentityCache();
          set({
            session,
            generation: crypto.randomUUID(),
            eventKind: "replacement",
            status:
              session.mustChangePassword || session.user.mustChangePassword
                ? "must_change_password"
                : "authenticated",
          });
        },
        updateTokens: (tokens) => {
          if (!hasCurrentGeneration()) {
            adoptStorage();
            return;
          }
          set((state) =>
            state.session
              ? {
                  session: { ...state.session, ...tokens },
                  eventKind: "rotation",
                  status: tokens.mustChangePassword ? "must_change_password" : state.status,
                }
              : state,
          );
        },
        clearSession: () => {
          if (get().session && !hasCurrentGeneration()) {
            adoptStorage();
            return;
          }
          attempt += 1;
          clearIdentityCache();
          set({
            session: null,
            status: "anonymous",
            generation: crypto.randomUUID(),
            eventKind: "logout",
          });
        },
        setStatus: (status) => {
          const { generation } = get();
          // Storing this tab's own tokens again must not undo a renewal made by another one.
          get().takeLatestSession();
          if (get().generation === generation) set({ status });
        },
        setAuthenticating: () => {
          if (!hasCurrentGeneration()) adoptStorage();
          if (get().session) throw new Error("Audience session already exists");
          attempt += 1;
          set({ status: "authenticating" });
          return attempt;
        },
        isCurrentAttempt: (candidate) => candidate === attempt && hasCurrentGeneration(),
        isCurrentGeneration: (candidate) =>
          candidate === get().generation && hasCurrentGeneration(),
        takeLatestSession: () => {
          const stored = readStoredSession();
          const hasOtherTokens =
            stored && stored.session?.refreshToken !== get().session?.refreshToken;
          if (hasOtherTokens || !hasCurrentGeneration()) adoptStorage();
          return get().session;
        },
        authenticate: async (loadSession) => {
          const currentAttempt = get().setAuthenticating();
          try {
            const session = await loadSession();
            if (!get().isCurrentAttempt(currentAttempt))
              throw new Error("Stale authentication attempt");
            get().setSession(session);
            return session;
          } catch (error) {
            if (get().isCurrentAttempt(currentAttempt) && !get().session) get().clearSession();
            throw error;
          }
        },
        stopStorageSync: () => window.removeEventListener("storage", synchronizeStorage),
        revalidate: (loadUser, options = {}) => {
          if (!hasCurrentGeneration()) adoptStorage();
          if (!get().session) return Promise.resolve();
          if (options.joinExisting !== false && validation?.attempt === attempt)
            return validation.promise;
          const currentAttempt = attempt;
          if (get().status !== "authenticated" && get().status !== "must_change_password")
            set({ status: "hydrating" });
          const promise = loadUser()
            .then((user) => {
              if (attempt !== currentAttempt) return;
              const session = get().takeLatestSession();
              if (attempt !== currentAttempt || !session) return;
              set({
                session: { ...session, user, mustChangePassword: user.mustChangePassword },
                status: user.mustChangePassword ? "must_change_password" : "authenticated",
              });
            })
            .catch((error: unknown) => {
              if (attempt === currentAttempt && get().session) {
                get().takeLatestSession();
                if (attempt === currentAttempt) set({ status: "unavailable" });
              }
              throw error;
            })
            .finally(() => {
              if (validation?.attempt === currentAttempt) validation = undefined;
            });
          validation = { attempt: currentAttempt, promise };
          return promise;
        },
      }),
      {
        name: storageKey,
        storage: createJSONStorage(() => localStorage),
        version: 1,
        partialize: (state) => ({
          audience,
          session: state.session,
          generation: state.generation,
          eventKind: state.eventKind,
        }),
        merge: (persisted, current) => {
          const anonymous = { ...current, session: null, status: "anonymous" as const };
          if (!persistedSessionSchema) return anonymous;
          const parsed = persistedSessionSchema.safeParse(persisted);
          if (!parsed.success) return anonymous;
          const { session, generation, eventKind } = parsed.data;
          const needsNewPassword = session?.mustChangePassword || session?.user.mustChangePassword;
          let status: AudienceStatus = session ? "hydrating" : "anonymous";
          if (continuesSignIn(current, parsed.data))
            status = needsNewPassword ? "must_change_password" : current.status;
          return { ...current, session, generation, eventKind, status };
        },
      },
    ),
  );
  if (typeof window !== "undefined") window.addEventListener("storage", synchronizeStorage);
  return store;
}
