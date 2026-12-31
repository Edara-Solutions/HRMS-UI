import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useSendOnce } from "@/features/company-shifts";
import {
  companyOrganizationOperations,
  companyQueryKey,
  useCompanyMutationRecovery,
} from "@/shared/api";

import {
  cancelHoliday,
  changeHoliday,
  correctHoliday,
  createHoliday,
  type HolidayBody,
  type HolidayCorrection,
} from "../api/holidays";

export type HolidayCommand =
  | { kind: "add"; body: HolidayBody }
  | { kind: "change"; publicId: string; body: HolidayBody }
  | { kind: "cancel"; publicId: string }
  | { kind: "correct"; body: HolidayCorrection };

/**
 * Sends one command. `check` reads the holiday again first and says whether to go on, as someone
 * else may have changed it since it was shown.
 */
export function useHolidaySave({
  identity,
  check,
  onSaved,
}: {
  identity: string;
  check: () => Promise<boolean>;
  onSaved: (command: HolidayCommand) => void;
}) {
  const queryClient = useQueryClient();
  const recover = useCompanyMutationRecovery();
  const mutation = useMutation({
    mutationFn: async (command: HolidayCommand) => {
      const changes =
        command.kind === "correct" ? command.body.replacesPublicId : command.kind !== "add";
      if (changes && !(await check())) return "stopped";
      if (command.kind === "add") await createHoliday(command.body);
      else if (command.kind === "change") await changeHoliday(command.publicId, command.body);
      else if (command.kind === "correct") await correctHoliday(command.body);
      else await cancelHoliday(command.publicId);
      return "saved";
    },
    onSuccess: (result, command) => {
      if (result === "saved") onSaved(command);
    },
    onError: (error) => recover(error),
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: companyQueryKey(identity, companyOrganizationOperations.holidays),
      }),
  });
  return { mutation, ...useSendOnce(mutation.mutateAsync) };
}
