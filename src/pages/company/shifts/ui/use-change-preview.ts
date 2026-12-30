import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { useCompanyAccess, useRecordRefusal } from "@/shared/api";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";

import { hoursPreviewQuery, readShiftHours, shiftHoursQuery } from "../api/shift-hours";
import type { HoursChange } from "../model/hours-change";
import type { HoursList } from "../model/hours-over-time";

/** How long after the last edit the server is asked what the change does. */
const PREVIEW_DELAY = 500;

/** The stored hours as they were set, to notice that someone else changed them. */
const storedText = ({ items }: HoursList) =>
  JSON.stringify(
    items.map((set) => [
      set.publicId,
      set.startsOn,
      set.endsOn,
      set.cancelledAt,
      set.days,
      set.worksOnHolidays,
    ]),
  );

/** What the server says the change being typed would do, and whether others changed the hours. */
export function useChangePreview(
  shiftPublicId: string,
  list: HoursList,
  listReadAt: number,
  change: HoursChange | null,
  ready: boolean,
) {
  const queryClient = useQueryClient();
  const identity = useCompanyAccess().user?.publicId ?? "";
  const [storedAtOpen] = useState(() => storedText(list));
  const [retried, setRetried] = useState<string>();
  const settled = useDebouncedValue(change, PREVIEW_DELAY);
  const asked = `${listReadAt}${JSON.stringify(settled)}`;

  /** Puts another person's change on the page, without asking for the same preview again. */
  function keepRead(read: HoursList) {
    const { queryKey } = shiftHoursQuery(identity, shiftPublicId);
    const state = queryClient.getQueryState(queryKey);
    if (state && storedText(read) !== storedAtOpen) {
      queryClient.setQueryData(queryKey, read, { updatedAt: state.dataUpdatedAt });
    }
  }
  const preview = useQuery(
    hoursPreviewQuery(identity, shiftPublicId, listReadAt, ready ? settled : null, keepRead),
  );

  useRecordRefusal(preview.error);

  /** Reads the hours before a save: whether they are still those the preview was about. */
  async function readChange() {
    const read = await readShiftHours(shiftPublicId);
    if (storedText(read) === storedText(list)) {
      return false;
    }
    queryClient.setQueryData(shiftHoursQuery(identity, shiftPublicId).queryKey, read);
    return true;
  }

  return {
    preview,
    readChange,
    /** The preview is of the draft as it is now. */
    answered: ready && settled === change,
    retrying: preview.isFetching && retried === asked,
    retry() {
      setRetried(asked);
      void preview.refetch();
    },
    changedElsewhere: storedText(list) !== storedAtOpen,
  };
}
