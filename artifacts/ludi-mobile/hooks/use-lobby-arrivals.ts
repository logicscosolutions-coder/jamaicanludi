import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import * as Haptics from "expo-haptics";
import type { Room } from "@workspace/api-client-react";

export interface MobileLobbyArrival {
  id: string;
  headline: string;
}

export interface MobileLobbyArrivals {
  banner: MobileLobbyArrival | null;
  recentIds: ReadonlySet<string>;
  dismiss: () => void;
}

const DISPLAY_MS = 6500;

function formatHeadline(names: string[]): string {
  if (names.length === 1) return `${names[0]} joined the table`;
  if (names.length === 2) return `${names[0]} and ${names[1]} joined the table`;
  return `${names[0]} and ${names.length - 1} others joined the table`;
}

export function useLobbyArrivals(room: Room | undefined, active: boolean): MobileLobbyArrivals {
  const [banner, setBanner] = useState<MobileLobbyArrival | null>(null);
  const [recentIds, setRecentIds] = useState<Set<string>>(() => new Set());
  const seenRef = useRef<{ code: string; ids: Set<string> } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const dismiss = useCallback(() => {
    clearTimer();
    setBanner(null);
  }, [clearTimer]);

  useEffect(() => () => clearTimer(), [clearTimer]);

  useEffect(() => {
    if (!room || room.mode === "quick" || room.status !== "lobby") {
      seenRef.current = null;
      clearTimer();
      setBanner(null);
      setRecentIds(new Set());
      return;
    }

    const currentIds = new Set(room.players.map((p) => p.id));
    if (!seenRef.current || seenRef.current.code !== room.code) {
      seenRef.current = { code: room.code, ids: currentIds };
      return;
    }

    const prevIds = seenRef.current.ids;
    const newcomers = room.players.filter(
      (p) => !prevIds.has(p.id) && p.id !== room.meId && !p.isCpu,
    );
    seenRef.current = { code: room.code, ids: currentIds };

    if (newcomers.length === 0) return;

    const headline = formatHeadline(newcomers.map((p) => p.name));
    setBanner({ id: `${newcomers.map((p) => p.id).join(",")}:${Date.now()}`, headline });
    setRecentIds((prev) => {
      const next = new Set(prev);
      for (const p of newcomers) next.add(p.id);
      return next;
    });

    if (active && Platform.OS !== "web") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }

    clearTimer();
    timerRef.current = setTimeout(() => {
      setBanner(null);
      setRecentIds(new Set());
      timerRef.current = null;
    }, DISPLAY_MS);
  }, [room, active, clearTimer]);

  return { banner, recentIds, dismiss };
}
