import type { ReactNode } from "react";

interface FieldProps {
  label: ReactNode;
  value: ReactNode;
}
export function Field({ label, value }: FieldProps) {
  return (
    <div>
      <dt className="text-xs font-medium text-[var(--color-text-muted)]">{label}</dt>
      <dd className="mt-1 font-medium [overflow-wrap:anywhere]">{value}</dd>
    </div>
  );
}
