/**
 * Runs work that only one of this browser's tabs may do at a time; the others wait their turn.
 * Browsers without the Web Locks API run it straight away.
 */
export async function withTabLock<Result>(
  name: string,
  work: () => Promise<Result>,
): Promise<Result> {
  // Missing in older browsers, and on pages served without HTTPS.
  const locks: LockManager | undefined = navigator.locks;
  return locks ? await locks.request(name, work) : await work();
}
