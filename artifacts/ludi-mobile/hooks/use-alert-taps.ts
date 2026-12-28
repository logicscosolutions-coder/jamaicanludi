import { useEffect } from "react";
import { Platform } from "react-native";
import { useRouter, type Href } from "expo-router";

/** Tapping a table alert opens that table. */
export function useAlertTaps() {
  const router = useRouter();
  useEffect(() => {
    if (Platform.OS === "web") return;
    let live = true, remove = () => {};
    void import("expo-notifications").then(Notifications => {
      const open = (response: { notification: { request: { content: { data?: Record<string, unknown> } } } } | null) => {
        const path = response?.notification.request.content.data?.path;
        if (typeof path === "string" && /^\/(room\/|draft\?room=)[A-Z0-9]{6}$/.test(path)) router.push(path as Href);
      };
      if (!live) return;
      open(Notifications.getLastNotificationResponse());
      Notifications.clearLastNotificationResponse();
      const sub = Notifications.addNotificationResponseReceivedListener(open);
      remove = () => sub.remove();
    }).catch(() => { /* Alerts are optional. */ });
    return () => { live = false; remove(); };
  }, [router]);
}
