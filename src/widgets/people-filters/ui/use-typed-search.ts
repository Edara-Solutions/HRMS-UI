import { useEffect, useRef, useState } from "react";

/** How long typing rests before the address and the list follow it. */
const SEARCH_DELAY = 300;

/** What is typed, kept while the address catches up, and replaced when the address is changed. */
export function useTypedSearch(searched: string, commit: (q: string) => void) {
  const [draft, setDraft] = useState(searched);
  const sent = useRef(searched);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The delayed write builds on the address as it is by then, not as it was when typed.
  const latest = useRef(commit);
  useEffect(() => {
    latest.current = commit;
  });
  useEffect(() => {
    if (searched === sent.current) return;
    clearTimeout(timer.current);
    sent.current = searched;
    setDraft(searched);
  }, [searched]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return {
    draft,
    clear() {
      clearTimeout(timer.current);
      sent.current = "";
      setDraft("");
    },
    type(text: string) {
      setDraft(text);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        sent.current = text.trim();
        latest.current(sent.current);
      }, SEARCH_DELAY);
    },
  };
}
