import { operationAuthorization, type OperationKey } from "@/generated/authorization";
import type { SuccessResponse as CompanyAccessPolicy } from "@/generated/company/get-api-v1-company-access-policy";

import type { AudienceName } from "./audience-session";

const selfOperations = {
  company: {
    profile: "GET /api/v1/company/me/profile",
    security: "POST /api/v1/company/me/password",
    sessions: "GET /api/v1/company/me/sessions",
  },
  platform: {
    profile: "GET /api/v1/platform/me/profile",
    security: "POST /api/v1/platform/me/password",
    sessions: "GET /api/v1/platform/me/sessions",
  },
} satisfies Record<AudienceName, Record<"profile" | "security" | "sessions", OperationKey>>;

export type AccessDecision =
  | "allow"
  | "authenticate"
  | "credential-completion"
  | "not-found"
  | "forbidden"
  | "company-blocked"
  | "access-session-inactive"
  | "no-work-access";
export type ActionRestriction =
  | "self-target"
  | "protected-root"
  | "final-root"
  | "system-role"
  | "self-held-role"
  | "owner-continuity"
  | "last-usable-owner"
  | "lifecycle"
  | "prerequisite"
  | "restricted-mode"
  | "access-unverified"
  | "access-session-inactive"
  | "access-session-read-only"
  | "company-blocked";
export type ActionAvailability =
  { state: "hidden" } | { state: "enabled" } | { state: "disabled"; reason: ActionRestriction };
export interface AccessFacts {
  audience?: AudienceName;
  authenticated?: boolean;
  mustChangePassword?: boolean;
  platformEnabled?: boolean;
  permissions?: readonly string[];
  root?: boolean;
  owner?: boolean;
  companyMode?: CompanyAccessPolicy["mode"];
  /** The identity may not read the mode, so one not known is left for the server to decide. */
  companyModeUnreadable?: boolean;
  accessSession?: "live" | "inactive" | "foreign" | "missing";
  delegatedScopeMatches?: boolean;
  delegatedGrant?: boolean;
  delegatedReadOnly?: boolean;
  supportDelegate?: boolean;
  restriction?: ActionRestriction;
  target?: {
    self?: boolean;
    protectedRoot?: boolean;
    finalRoot?: boolean;
    systemRole?: boolean;
    selfHeldRole?: boolean;
    ownerRoleUntouched?: boolean;
    usableOwnerRemains?: boolean;
    lifecycleAllowed?: boolean;
  };
  requiresRoot?: boolean;
  requiresOwner?: boolean;
}
export interface RouteDeclaration {
  path: string;
  audience: AudienceName;
  category: "public" | "credential" | "self" | "work";
  operation?: OperationKey;
  alternativeOperations?: readonly OperationKey[];
  label?: { en: string; ar: string };
}

/** Anyone signed in to a Company reads their own week, and their direct reports' week. */
const ownSchedules: RouteDeclaration[] = [
  {
    path: "/company/me/schedule",
    audience: "company",
    category: "self",
    operation: "GET /api/v1/company/me/schedule",
    label: { en: "My schedule", ar: "جدولي" },
  },
  {
    path: "/company/me/team-schedule",
    audience: "company",
    category: "self",
    operation: "GET /api/v1/company/me/team-schedule",
    label: { en: "My team's schedule", ar: "جدول فريقي" },
  },
];

function audienceRoutes(audience: AudienceName): RouteDeclaration[] {
  return [
    ...["login", "accept-invitation", "forgot-password", "reset-password"].map(
      (suffix): RouteDeclaration => ({
        path: `/${audience}/${suffix}`,
        audience,
        category: "public",
      }),
    ),
    { path: `/${audience}/change-password`, audience, category: "credential" },
    { path: `/${audience}`, audience, category: "work" },
    {
      path: `/${audience}/dashboard`,
      audience,
      category: "work",
      label: { en: "Dashboard", ar: "لوحة التحكم" },
    },
    ...(audience === "company" ? ownSchedules : []),
    {
      path: `/${audience}/me/profile`,
      audience,
      category: "self",
      operation: selfOperations[audience].profile,
      label: { en: "My profile", ar: "ملفي الشخصي" },
    },
    {
      path: `/${audience}/me/security`,
      audience,
      category: "self",
      operation: selfOperations[audience].security,
      label: { en: "Security", ar: "الأمان" },
    },
    {
      path: `/${audience}/me/sessions`,
      audience,
      category: "self",
      operation: selfOperations[audience].sessions,
      label: { en: "My sessions", ar: "جلساتي" },
    },
  ];
}

const companyWorkRoutes: RouteDeclaration[] = [
  {
    path: "/company/branches",
    audience: "company",
    category: "work",
    operation: "GET /api/v1/company/branches",
    label: { en: "Branches", ar: "الفروع" },
  },
  {
    path: "/company/departments",
    audience: "company",
    category: "work",
    operation: "GET /api/v1/company/departments",
    label: { en: "Departments", ar: "الأقسام" },
  },
  {
    path: "/company/jobs",
    audience: "company",
    category: "work",
    operation: "GET /api/v1/company/jobs",
    label: { en: "Jobs", ar: "الوظائف" },
  },
  {
    path: "/company/levels",
    audience: "company",
    category: "work",
    operation: "GET /api/v1/company/levels",
    label: { en: "Levels", ar: "المستويات" },
  },
  {
    path: "/company/shifts",
    audience: "company",
    category: "work",
    operation: "GET /api/v1/company/shifts",
    label: { en: "Shifts", ar: "الورديات" },
  },
  {
    path: "/company/shifts/new",
    audience: "company",
    category: "work",
    operation: "POST /api/v1/company/shifts",
  },
  {
    path: "/company/shifts/$publicId",
    audience: "company",
    category: "work",
    operation: "GET /api/v1/company/shifts/{shiftPublicId}",
  },
  {
    path: "/company/holidays",
    audience: "company",
    category: "work",
    operation: "GET /api/v1/company/holidays",
    label: { en: "Holidays", ar: "العطلات" },
  },
  {
    path: "/company/profile",
    audience: "company",
    category: "work",
    operation: "GET /api/v1/company/profile",
    label: { en: "Company profile", ar: "ملف الشركة" },
  },
  {
    path: "/company/setup",
    audience: "company",
    category: "work",
    operation: "GET /api/v1/company/setup",
    label: { en: "Setup checklist", ar: "قائمة الإعداد" },
  },
  {
    path: "/company/people",
    audience: "company",
    category: "work",
    operation: "GET /api/v1/company/users",
    label: { en: "People", ar: "الأفراد" },
  },
  {
    path: "/company/people/$publicId",
    audience: "company",
    category: "work",
    operation: "GET /api/v1/company/users/{publicId}",
  },
  {
    path: "/company/shift-assignments",
    audience: "company",
    category: "work",
    operation: "GET /api/v1/company/shift-assignments/people",
    label: { en: "Shift assignments", ar: "توزيع الورديات" },
  },
  {
    path: "/company/employee-schedules",
    audience: "company",
    category: "work",
    operation: "GET /api/v1/company/employee-schedules",
    label: { en: "Employee schedules", ar: "جداول الموظفين" },
  },
  {
    path: "/company/roles",
    audience: "company",
    category: "work",
    operation: "GET /api/v1/company/roles",
    label: { en: "Roles", ar: "الأدوار" },
  },
  {
    path: "/company/roles/$publicId",
    audience: "company",
    category: "work",
    operation: "GET /api/v1/company/roles/{publicId}",
  },
  {
    path: "/company/email",
    audience: "company",
    category: "work",
    operation: "GET /api/v1/company/email-settings",
    label: { en: "Email settings", ar: "إعدادات البريد" },
  },
  {
    path: "/company/email/templates",
    audience: "company",
    category: "work",
    operation: "GET /api/v1/company/email-types",
  },
  {
    path: "/company/notifications",
    audience: "company",
    category: "work",
    operation: "GET /api/v1/company/notification-settings",
    label: { en: "Notification routing", ar: "توجيه الإشعارات" },
  },
  {
    path: "/company/audit",
    audience: "company",
    category: "work",
    operation: "GET /api/v1/company/audit-trail",
    label: { en: "Audit Log", ar: "سجل التدقيق" },
  },
];

const platformWorkRoutes: RouteDeclaration[] = [
  {
    path: "/platform/plans",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/plans",
    label: { en: "Plans", ar: "الخطط" },
  },
  {
    path: "/platform/plans/$publicId",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/plans/{publicId}",
  },
  {
    path: "/platform/leads",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/leads",
    label: { en: "Leads", ar: "العملاء المحتملون" },
  },
  {
    path: "/platform/leads/$publicId",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/leads/{publicId}",
  },
  {
    path: "/platform/conversion-requests",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/lead-conversion-requests",
    label: { en: "Conversion requests", ar: "طلبات التحويل" },
  },
  {
    path: "/platform/conversion-requests/$publicId",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/lead-conversion-requests/{publicId}",
  },
  {
    path: "/platform/access-requests",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/access-requests/mine",
    alternativeOperations: ["GET /api/v1/platform/access-requests"],
    label: { en: "Access requests", ar: "طلبات الوصول" },
  },
  {
    path: "/platform/companies",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/companies",
    label: { en: "Companies", ar: "الشركات" },
  },
  {
    path: "/platform/companies/$publicId",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/companies/{publicId}",
  },
  {
    path: "/platform/access-sessions/$publicId",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/access-sessions/{sessionPublicId}",
  },
  {
    path: "/platform/subscriptions",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/companies/{publicId}/subscription",
    alternativeOperations: ["POST /api/v1/platform/company-subscriptions/expire-trials"],
    label: { en: "Subscriptions", ar: "الاشتراكات" },
  },
  {
    path: "/platform/people",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/users",
    label: { en: "Platform people", ar: "فريق المنصة" },
  },
  {
    path: "/platform/people/$publicId",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/users/{publicId}",
  },
  {
    path: "/platform/roles",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/roles",
    label: { en: "Platform roles", ar: "أدوار المنصة" },
  },
  {
    path: "/platform/roles/$publicId",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/roles",
  },
  {
    path: "/platform/announcements",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/announcements",
    label: { en: "Announcements", ar: "الإعلانات" },
  },
  {
    path: "/platform/notifications",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/notification-settings",
    label: { en: "Notifications", ar: "الإشعارات" },
  },
  {
    path: "/platform/audit",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/audit-trail",
    label: { en: "Audit Log", ar: "سجل التدقيق" },
  },
  {
    path: "/platform/audit/catalog",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/audit-trail",
  },
  {
    path: "/platform/emails",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/email-types",
    label: { en: "Email templates", ar: "قوالب البريد" },
  },
  {
    path: "/platform/email-deliveries",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/emails/deliveries",
    label: { en: "Email deliveries", ar: "تسليمات البريد" },
  },
  {
    path: "/platform/email-sending",
    audience: "platform",
    category: "work",
    operation: "GET /api/v1/platform/emails/sending",
    label: { en: "Sending controls", ar: "ضوابط الإرسال" },
  },
];

const publicIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A `$publicId` segment matches only a well-formed public ID; anything else stays unknown. */
function matchesDeclaredPath(declared: string, path: string) {
  const expected = declared.split("/");
  const actual = path.split("/");
  return (
    expected.length === actual.length &&
    expected.every((segment, index) =>
      segment === "$publicId"
        ? publicIdPattern.test(actual[index] ?? "")
        : segment === actual[index],
    )
  );
}

function withWorkRoutes(routes: RouteDeclaration[], work: RouteDeclaration[]) {
  const dashboard = routes.findIndex((route) => route.path.endsWith("/dashboard"));
  return [...routes.slice(0, dashboard + 1), ...work, ...routes.slice(dashboard + 1)];
}

/** Only already-owned workflows are reachable. Future slices extend this registry when migrated. */
export const routeDeclarations = [
  ...withWorkRoutes(audienceRoutes("company"), companyWorkRoutes),
  ...withWorkRoutes(audienceRoutes("platform"), platformWorkRoutes),
];

/** A known route the current identity may not open; the route error boundary renders it. */
export class RouteAccessRefusal extends Error {
  readonly audience: AudienceName;
  readonly decision: "forbidden";

  constructor(audience: AudienceName) {
    super("The route is not available to the current identity.");
    this.name = "RouteAccessRefusal";
    this.audience = audience;
    this.decision = "forbidden";
  }
}

export function projectActionAvailability(
  operation: OperationKey,
  facts: AccessFacts,
): ActionAvailability {
  const policy = operationAuthorization[operation];
  if (!policy) return { state: "hidden" };
  if (policy.authorization === "PUBLIC") return { state: "enabled" };
  const delegated = policy.audience === "delegated";
  const audience = delegated ? "platform" : policy.audience;
  if (!facts.authenticated || facts.audience !== audience) return { state: "hidden" };
  const companyOwner = policy.audience === "company" && facts.owner === true;
  if (policy.permission && !facts.permissions?.includes(policy.permission) && !companyOwner)
    return { state: "hidden" };
  if (delegated) {
    if (!facts.delegatedScopeMatches || !facts.delegatedGrant) return { state: "hidden" };
    if (facts.accessSession === "inactive")
      return { state: "disabled", reason: "access-session-inactive" };
    if (facts.accessSession !== "live" || !facts.delegatedScopeMatches || !facts.delegatedGrant)
      return { state: "hidden" };
    if (facts.delegatedReadOnly && !operation.startsWith("GET "))
      return { state: "disabled", reason: "access-session-read-only" };
  }
  if (policy.authorization !== "SELF" && facts.audience === "company") {
    if (facts.companyMode === "BLOCKED" && !facts.supportDelegate)
      return { state: "disabled", reason: "company-blocked" };
    const write = !operation.startsWith("GET ") && !operation.startsWith("HEAD ");
    if (write && facts.companyMode === undefined) {
      // An unknown mode fails closed, but says so instead of claiming the workspace is restricted.
      if (!facts.companyModeUnreadable) return { state: "disabled", reason: "access-unverified" };
    } else if (write && facts.companyMode !== "NORMAL")
      return { state: "disabled", reason: "restricted-mode" };
  }
  if (facts.mustChangePassword && policy.authorization !== "SELF")
    return { state: "disabled", reason: "prerequisite" };
  if ((facts.requiresRoot && !facts.root) || (facts.requiresOwner && !facts.owner))
    return { state: "disabled", reason: "prerequisite" };
  if (facts.target?.self) return { state: "disabled", reason: "self-target" };
  if (facts.target?.protectedRoot) return { state: "disabled", reason: "protected-root" };
  if (facts.target?.finalRoot) return { state: "disabled", reason: "final-root" };
  if (facts.target?.systemRole) return { state: "disabled", reason: "system-role" };
  if (facts.target?.selfHeldRole) return { state: "disabled", reason: "self-held-role" };
  if (facts.target?.ownerRoleUntouched === false)
    return { state: "disabled", reason: "owner-continuity" };
  if (facts.target?.usableOwnerRemains === false)
    return { state: "disabled", reason: "last-usable-owner" };
  if (facts.target?.lifecycleAllowed === false) return { state: "disabled", reason: "lifecycle" };
  if (facts.restriction) return { state: "disabled", reason: facts.restriction };
  return { state: "enabled" };
}

export function projectRouteAccess(pathname: string, facts: AccessFacts): AccessDecision {
  const path = pathname.replace(/\/$/, "");
  const route = routeDeclarations.find((candidate) => matchesDeclaredPath(candidate.path, path));
  if (!route || (route.audience === "platform" && facts.platformEnabled === false))
    return "not-found";
  if (facts.audience && route.audience !== facts.audience) return "not-found";
  if (route.category === "public") return "allow";
  if (!facts.authenticated) return "authenticate";
  if (facts.mustChangePassword && route.category !== "credential") return "credential-completion";
  if (route.category === "self" || route.category === "credential") return "allow";
  if (route.audience === "company" && facts.companyMode === "BLOCKED" && !facts.supportDelegate)
    return "company-blocked";
  if (route.operation) {
    const available = projectActionAvailability(route.operation, facts);
    if (
      available.state === "hidden" &&
      !route.alternativeOperations?.some(
        (operation) => projectActionAvailability(operation, facts).state !== "hidden",
      )
    )
      return "forbidden";
    if (available.state === "disabled" && available.reason === "access-session-inactive")
      return "access-session-inactive";
  }
  if (!facts.permissions?.length && !(route.audience === "company" && facts.owner))
    return "no-work-access";
  return "allow";
}

export function projectNavigation(facts: AccessFacts) {
  return routeDeclarations.filter(
    (route) =>
      route.label &&
      route.audience === facts.audience &&
      ["allow", "no-work-access"].includes(projectRouteAccess(route.path, facts)),
  );
}

export function projectConfirmation(
  availability: ActionAvailability,
  tier: "none" | "standard" | "typed-target",
) {
  return availability.state === "enabled" ? tier : "none";
}

export function projectDenialResponse(
  status: number,
  code?: string,
  mode?: CompanyAccessPolicy["mode"],
  ownedInactiveSession = false,
): AccessDecision {
  if (status === 404) return "not-found";
  if ((status === 401 || status === 403) && code === "COMPANY_ACCESS_DENIED" && mode === "BLOCKED")
    return "company-blocked";
  if (status === 401) return "authenticate";
  if (status === 403 && ownedInactiveSession) return "access-session-inactive";
  return "forbidden";
}

export function confirmationMatches(
  availability: ActionAvailability,
  tier: "none" | "standard" | "typed-target",
  target: string,
  input: string,
  acknowledged: boolean,
): boolean {
  if (availability.state !== "enabled") return false;
  if (tier === "none") return true;
  if (tier === "standard") return acknowledged;
  return target.length > 0 && input === target;
}
