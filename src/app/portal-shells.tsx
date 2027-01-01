import { useQuery } from "@tanstack/react-query";
import { Shield } from "lucide-react";
import { Fragment, type ReactNode, useLayoutEffect, useMemo } from "react";

import { accessRequestQueries } from "@/features/access-request";
import { CommandPalette, HelpMenu, type PaletteIdentity } from "@/features/command-palette";
import { NotificationBell, NotificationToaster } from "@/features/notification";
import { companyOverviewQuery, platformOverviewQuery } from "@/shared/api";
import { useCompanyDelegation, useCompanySession, usePlatformSession } from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";
import { todayCalendarDate } from "@/shared/lib/format-date";
import {
  AppShell,
  buildNavGroups,
  Header,
  isUpcomingModulesEnabled,
  type NavGroup,
  SessionFooter,
  SupportAccessBanner,
} from "@/widgets/app-shell";
import { hasTeamQuery } from "@/widgets/schedule-day";

const showUpcoming = isUpcomingModulesEnabled();
const platformBadgeReads = ["companies:read", "leads:read", "lead-conversion-requests:read"];
const notifications = <NotificationBell />;
const help = <HelpMenu />;

/**
 * Publishes the signed-in person's display timezone for the instant formatters, before paint, and
 * clears it on sign-out. Keying the content by zone re-renders every visible time when it changes.
 */
function useDisplayTimeZone(timeZone: string | undefined): string {
  const publish = usePreferencesStore((state) => state.setDisplayTimeZone);
  useLayoutEffect(() => {
    publish(timeZone);
    return () => publish(undefined);
  }, [publish, timeZone]);
  return timeZone ?? "";
}

function palettePages(groups: readonly NavGroup[]) {
  return groups.flatMap((group) =>
    group.items.flatMap((item) => (item.upcoming ? [] : [{ label: item.label, href: item.href }])),
  );
}

interface ShellHeaderProps {
  identity: PaletteIdentity;
  groups: NavGroup[];
  personal?: boolean;
}

function ShellHeader({ identity, groups, personal = true }: ShellHeaderProps) {
  const search = useMemo(
    () => <CommandPalette identity={identity} pages={palettePages(groups)} />,
    [identity, groups],
  );
  return <Header search={search} help={help} notifications={personal ? notifications : null} />;
}

export function CompanyShell({ children }: { children: ReactNode }) {
  const session = useCompanySession((state) => state.session);
  const delegation = useCompanyDelegation();
  const locale = usePreferencesStore((state) => state.locale);
  const readsPeople =
    session?.user.isOwner === true || session?.user.permissions.includes("users:read") === true;
  const { data: overview } = useQuery({
    ...companyOverviewQuery(session?.user.publicId ?? ""),
    enabled: session !== null && readsPeople,
  });
  const identity = useMemo<PaletteIdentity | null>(
    () =>
      session && {
        audience: "company",
        userPublicId: session.user.publicId,
        permissions: session.user.permissions,
        owner: session.user.isOwner,
      },
    [session],
  );
  const people = overview?.people?.total;
  const zoneKey = useDisplayTimeZone(session?.user.displayTimeZone);
  const personal = delegation === null;
  // A refused read leaves this unknown, which keeps the entry away.
  const { data: hasTeam } = useQuery({
    ...hasTeamQuery(session?.user.publicId ?? "", todayCalendarDate(session?.user.displayTimeZone)),
    enabled: session !== null && personal,
  });
  const groups = useMemo(
    () =>
      identity
        ? buildNavGroups({ ...identity, authenticated: true }, locale, {
            showUpcoming,
            personal,
            hasTeam,
            counts: { people },
          })
        : [],
    [identity, locale, people, personal, hasTeam],
  );
  if (!session || !identity) return null;
  return (
    <AppShell
      branding={{
        label: "Edara",
        subtitle: locale === "ar" ? "إدارة الأفراد" : "People Operations",
        icon: <span>E</span>,
      }}
      groups={groups}
      preferenceScope={`company:${session.user.publicId}`}
      header={<ShellHeader identity={identity} groups={groups} personal={delegation === null} />}
      identity={(collapsed) => <SessionFooter collapsed={collapsed} />}
    >
      {delegation && <SupportAccessBanner delegation={delegation} />}
      <Fragment key={zoneKey}>{children}</Fragment>
      {delegation === null && <NotificationToaster />}
    </AppShell>
  );
}
export function PlatformShell({ children }: { children: ReactNode }) {
  const session = usePlatformSession((state) => state.session);
  const locale = usePreferencesStore((state) => state.locale);
  const readsBadges = platformBadgeReads.some((action) =>
    session?.user.permissions.includes(action),
  );
  const { data: overview } = useQuery({
    ...platformOverviewQuery(session?.user.publicId ?? ""),
    enabled: session !== null && readsBadges,
  });
  const { data: accessReview } = useQuery({
    ...accessRequestQueries(session?.user.publicId ?? "").review("review"),
    enabled: session?.user.permissions.includes("delegation:approve") === true,
  });
  const identity = useMemo<PaletteIdentity | null>(
    () =>
      session && {
        audience: "platform",
        userPublicId: session.user.publicId,
        permissions: session.user.permissions,
      },
    [session],
  );
  const companies = overview?.companies?.total;
  const leads = overview?.leads?.open;
  const pending = overview?.conversionRequests?.pending;
  const zoneKey = useDisplayTimeZone(session?.user.timezone);
  const awaitingDecision = accessReview?.items.filter(
    (request) => request.requester.publicId !== session?.user.publicId,
  ).length;
  const groups = useMemo(
    () =>
      identity
        ? buildNavGroups({ ...identity, authenticated: true }, locale, {
            showUpcoming,
            counts: {
              companies,
              leads,
              "conversion-requests": pending,
              "access-requests": awaitingDecision,
            },
          })
        : [],
    [identity, locale, companies, leads, pending, awaitingDecision],
  );
  if (!session || !identity) return null;
  return (
    <AppShell
      branding={{
        label: "Edara Platform",
        subtitle: locale === "ar" ? "وحدة العمليات" : "Operations Console",
        icon: <Shield size={14} />,
      }}
      groups={groups}
      preferenceScope={`platform:${session.user.publicId}`}
      header={<ShellHeader identity={identity} groups={groups} />}
      identity={(collapsed) => <SessionFooter collapsed={collapsed} />}
    >
      <Fragment key={zoneKey}>{children}</Fragment>
      <NotificationToaster />
    </AppShell>
  );
}
