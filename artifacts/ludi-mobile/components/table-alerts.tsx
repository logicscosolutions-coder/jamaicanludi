import { useState } from "react";
import { Platform } from "react-native";
import Constants from "expo-constants";
import { useSetTableAlerts } from "@workspace/api-client-react";
import { Button, Notice } from "@/components/ui";

/** Opt-in phone alerts for the waiting table this phone is seated at. */
export function TableAlerts({ game, code }: { game: "ludi" | "draughts"; code: string }) {
  const save = useSetTableAlerts();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  if (Platform.OS === "web") return null;
  const enable = async () => {
    setBusy(true); setMessage(null);
    try {
      // Loaded on demand: some preview apps do not include push support.
      const Notifications = await import("expo-notifications");
      if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("tables", { name: "Game tables", importance: Notifications.AndroidImportance.HIGH });
      let permission = await Notifications.getPermissionsAsync();
      if (!permission.granted) permission = await Notifications.requestPermissionsAsync();
      if (!permission.granted) { setMessage("Notifications are off. Turn them on in your phone settings."); return; }
      const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
      const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
      await save.mutateAsync({ data: { game, code, token } });
      setDone(true);
    } catch {
      setMessage("Alerts could not be turned on for this phone.");
    } finally { setBusy(false); }
  };
  if (done) return <Notice>We’ll alert you when the table is ready or the game starts.</Notice>;
  return <>
    <Button secondary title="Notify me when players join" busy={busy} disabled={busy} onPress={() => void enable()} />
    {message && <Notice error>{message}</Notice>}
  </>;
}
