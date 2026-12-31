interface Recorded {
  publicId: string;
  corrected?: { replacedByPublicId: string | null } | null;
}

/** The records corrections replaced to reach this one, the latest first. */
export function versionsBefore<T extends Recorded>(publicId: string, earlier: readonly T[]): T[] {
  const found = earlier.find((record) => record.corrected?.replacedByPublicId === publicId);
  return found ? [found, ...versionsBefore(found.publicId, earlier)] : [];
}

/**
 * Those whose history leads to nothing listed: removed, or replaced by a record that the year does
 * not list. What led to them is found under them.
 */
export function unlistedRecords<T extends Recorded>(
  current: readonly Recorded[],
  earlier: readonly T[],
) {
  const listed = new Set([...current, ...earlier].map((record) => record.publicId));
  return earlier.filter((record) => {
    const next = record.corrected?.replacedByPublicId;
    return record.corrected && (!next || !listed.has(next));
  });
}
