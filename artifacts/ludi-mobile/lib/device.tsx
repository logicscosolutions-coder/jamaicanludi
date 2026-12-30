import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { useAuth } from "@clerk/expo";
import { useQueryClient } from "@tanstack/react-query";
import { createMobileGuest, setAuthTokenGetter, setGuestCredentialGetter } from "@workspace/api-client-react";
import { z } from "zod";

const KEY = "ludi.native.preferences.v1", CREDENTIAL = "ludi.native.guest.v1";
const schema = z.object({
  name: z.string().max(24), corner: z.string().max(24), color: z.string(),
  rooms: z.array(z.string().regex(/^[A-Z0-9]{6}$/)).max(32),
  pieceLabels: z.enum(["numbers", "letters", "none"]).default("numbers"),
});
type Preferences = z.infer<typeof schema>;
const defaults: Preferences = { name: "", corner: "", color: "", rooms: [], pieceLabels: "numbers" };
let guestBoot: Promise<string> | null = null;
async function initialiseGuest(): Promise<string> {
  const saved = await SecureStore.getItemAsync(CREDENTIAL);
  if (saved !== null) {
    if (!/^v1\.[a-f0-9]{64}\.[a-f0-9]{64}$/.test(saved)) throw new Error("The saved device credential is unreadable. It has not been replaced.");
    return saved;
  }
  const { credential } = await createMobileGuest();
  await SecureStore.setItemAsync(CREDENTIAL, credential, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  return credential;
}
interface Device {
  prefs: Preferences; loaded: boolean; onlineReady: boolean; active: boolean; error: string | null;
  retry: () => void; save: (update: Partial<Preferences>) => Promise<void>;
  remember: (code: string) => Promise<void>; forget: (code: string) => Promise<void>;
}
const Context = createContext<Device | null>(null);
export function DeviceProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Preferences>(defaults), current = useRef(prefs);
  const [loaded, setLoaded] = useState(false), [onlineReady, setReady] = useState(Platform.OS === "web");
  const [error, setError] = useState<string | null>(null), [retryCount, setRetry] = useState(0);
  const [active, setActive] = useState(AppState.currentState === "active");
  const { getToken, isLoaded, userId } = useAuth();
  const qc = useQueryClient(), previous = useRef<string | null | undefined>(undefined);
  const writes = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    if (Platform.OS !== "web") setAuthTokenGetter(() => isLoaded ? getToken() : null);
  }, [getToken, isLoaded]);
  useEffect(() => {
    if (!isLoaded) return;
    if (previous.current !== undefined && previous.current !== (userId ?? null)) qc.clear();
    previous.current = userId ?? null;
  }, [userId, isLoaded, qc]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", state => setActive(state === "active"));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(KEY).then(raw => {
      const next = raw === null ? defaults : schema.parse(JSON.parse(raw));
      if (live) { current.current = next; setPrefs(next); setLoaded(true); }
    }).catch(() => { if (live) setError("Device preferences could not be read. Existing data has not been replaced. Retry before saving shortcuts."); });
    if (Platform.OS !== "web") {
      if (!guestBoot) guestBoot = initialiseGuest().catch(err => { guestBoot = null; throw err; });
      guestBoot.then(token => {
        setGuestCredentialGetter(() => token);
        if (live) setReady(true);
      }).catch(() => { if (live) setError("Mobile connection could not be restored. Retry to keep your original seat identity. Solo practice is still available."); });
    }
    return () => { live = false; };
  }, [retryCount]);
  const save = (update: Partial<Preferences>) => {
    if (!loaded) return Promise.reject(new Error("Device storage is not ready. Existing preferences were not replaced."));
    const next = schema.parse({ ...current.current, ...update });
    current.current = next; setPrefs(next);
    const task = writes.current.catch(() => {}).then(() => AsyncStorage.setItem(KEY, JSON.stringify(next)));
    writes.current = task;
    return task.catch(() => { setError("The shortcut could not be saved on this device. Keep your room code; your online table remains on the server."); throw new Error("Device shortcut was not saved."); });
  };
  return <Context.Provider value={{
    prefs, loaded, onlineReady, active, error,
    retry: () => { setError(null); setRetry(n => n + 1); },
    save, remember: code => save({ rooms: [...new Set([code, ...current.current.rooms])].slice(0, 32) }),
    forget: code => save({ rooms: current.current.rooms.filter(c => c !== code) }),
  }}>{children}</Context.Provider>;
}
export function useDevice() {
  const value = useContext(Context);
  if (!value) throw new Error("DeviceProvider is required.");
  return value;
}
export function errorText(error: unknown): string {
  const e = error as { data?: { error?: string }; message?: string } | null;
  return e?.data?.error ?? e?.message ?? "That did not finish. Please try again.";
}
