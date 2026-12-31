interface Recorded {
  publicId: string;
  corrected?: { replacedByPublicId: string | null } | null;
}

/** The records corrections replaced to reach this one, the latest first. */
export function versionsBefore<T extends Recorded>(publicId: string, earlier: readonly T[]): T[] {
  const found = earlier.find((record) => record.corrected?.replacedByPublicId === publicId);
  return found ? [found, ...versionsBefore(found.publicId, earlier)] : [];
}

/** Those a correction took out and put nothing in place of. */
export const removedRecords = <T extends Recorded>(earlier: readonly T[]) =>
  earlier.filter((record) => record.corrected && record.corrected.replacedByPublicId === null);
