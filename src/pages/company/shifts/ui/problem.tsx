import { cn } from "@/shared/lib/cn";

interface ProblemProps {
  id?: string;
  className?: string;
  children: string;
}

/** What is wrong, said where it is. A save that finds it gives it focus. */
export function Problem({ id, className, children }: ProblemProps) {
  return (
    <p
      id={id}
      role="alert"
      data-problem
      tabIndex={-1}
      className={cn("text-xs text-[var(--color-danger)]", className)}
    >
      {children}
    </p>
  );
}
