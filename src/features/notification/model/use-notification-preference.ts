import { useCurrentAudience, useCurrentSession } from "@/shared/auth";
import {
  defaultPresentation,
  type NotificationListStyle,
  type NotificationSoundChoice,
  type PreferenceScope,
  usePreferencesStore,
} from "@/shared/config";

type Presentations = ReturnType<typeof usePreferencesStore.getState>["scopes"];

function presentationOf(scopes: Presentations, scope: PreferenceScope | null) {
  return (scope ? scopes[scope] : undefined) ?? defaultPresentation;
}

export function useNotificationPreference() {
  const audience = useCurrentAudience();
  const session = useCurrentSession();
  const scope: PreferenceScope | null =
    audience && session ? `${audience}:${session.user.publicId}` : null;
  const listStyle = usePreferencesStore(
    (state) => presentationOf(state.scopes, scope).notificationListStyle,
  );
  const sound = usePreferencesStore(
    (state) => presentationOf(state.scopes, scope).notificationSound,
  );
  const setPresentation = usePreferencesStore((state) => state.setPresentation);
  return {
    listStyle,
    sound,
    setStyle: (style: NotificationListStyle) => {
      if (scope) setPresentation(scope, { notificationListStyle: style });
    },
    setSound: (sound: NotificationSoundChoice) => {
      if (scope) setPresentation(scope, { notificationSound: sound });
    },
  };
}
