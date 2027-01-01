import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { z } from "zod";

import { AudienceSessionProvider, useCompanySession } from "@/shared/auth";

import { companySessionFixture } from "./audience-fixtures";

interface HarnessProps<Search> {
  start: Search;
  page: (search: Search, onSearch: (next: Search) => void) => ReactNode;
  addresses: Search[];
}

/** Keeps the address in state, as the route would. */
function Addressed<Search>({ start, page, addresses }: HarnessProps<Search>) {
  const [search, setSearch] = useState(start);
  return page(search, (next) => {
    addresses.push(next);
    setSearch(next);
  });
}

export function renderSchedule<Search extends object>(
  start: Search,
  page: HarnessProps<Search>["page"],
) {
  useCompanySession.getState().setSession(companySessionFixture());
  const addresses: Search[] = [];
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <AudienceSessionProvider audience="company">
        <Addressed start={start} page={page} addresses={addresses} />
      </AudienceSessionProvider>
    </QueryClientProvider>,
  );
  return { ...view, client, addresses };
}

const dates = z.object({
  query: z.object({ from: z.string(), to: z.string(), page: z.number().optional() }),
});

/** What a schedule read asked for. */
export const queryOf = (input: unknown) => dates.parse(input).query;
