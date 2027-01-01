import { useMedia } from "@/shared/lib/use-media";

export { COVERS_PAGE, useCoversPage } from "@/shared/ui/side-panel";

export const usePhone = () => useMedia("(max-width: 767px)");
