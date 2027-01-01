import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { SidePanel } from "@/shared/ui/side-panel";

interface PanelShellProps {
  title: string;
  saving: boolean;
  onClose: () => void;
  children: ReactNode;
}

export function PanelShell(props: PanelShellProps) {
  const { t } = useTranslation("shift-assignments");
  return <SidePanel {...props} closeLabel={t("panel.close")} />;
}
