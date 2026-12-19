import { Info } from "lucide-react";
import type { ReactNode } from "react";

import { Tooltip } from "@/shared/ui/tooltip";

interface InfoTipProps {
  /** Names the icon for screen readers, e.g. "About the Company timezone". */
  label: string;
  /** What the control does and how to use it. */
  children: ReactNode;
}

/** An info icon beside a control whose effect is not obvious; its tooltip says what and how. */
export function InfoTip({ label, children }: InfoTipProps) {
  return (
    <Tooltip content={children} focusable className="inline-flex align-middle">
      <Info
        role="img"
        aria-label={label}
        size={14}
        className="text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
      />
    </Tooltip>
  );
}
