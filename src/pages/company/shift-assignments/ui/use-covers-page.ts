import { useMedia } from "@/shared/ui/side-panel";

export { COVERS_PAGE, useCoversPage } from "@/shared/ui/side-panel";

export const usePhone = () => useMedia("(max-width: 767px)");
