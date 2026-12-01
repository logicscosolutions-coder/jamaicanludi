import type { ReactNode, ComponentProps } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, RefreshControl } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { KeyboardAwareScrollViewCompat } from "./KeyboardAwareScrollViewCompat";

export function Copy({ children, muted = false, large = false }: { children: ReactNode; muted?: boolean; large?: boolean }) {
  const c = useColors();
  return <Text style={{ color: muted ? c.mutedForeground : c.foreground, fontFamily: large ? "BricolageGrotesque_700Bold" : "BricolageGrotesque_500Medium", fontSize: large ? 22 : 15, lineHeight: large ? 28 : 22 }}>{children}</Text>;
}
export function Card({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  const c = useColors();
  return <View style={{ padding: 18, borderRadius: 20, borderWidth: 1, borderColor: dark ? c.primary : c.border, backgroundColor: dark ? c.primary : c.card, gap: 12 }}>{children}</View>;
}
export function Row({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>{children}</View>;
}
export function Button({ title, onPress, disabled = false, busy = false, secondary = false, danger = false, icon, testID }: {
  title: string; onPress: () => void; disabled?: boolean; busy?: boolean; secondary?: boolean; danger?: boolean;
  icon?: ComponentProps<typeof Ionicons>["name"]; testID?: string;
}) {
  const c = useColors();
  const foreground = secondary ? c.primary : c.primaryForeground;
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: disabled || busy, busy }} testID={testID}
    disabled={disabled || busy} onPress={onPress}
    style={({ pressed }) => [styles.button, { backgroundColor: danger ? c.destructive : secondary ? c.secondary : c.primary, opacity: disabled || busy ? .48 : pressed ? .75 : 1, transform: [{ translateY: pressed ? 1 : 0 }] }]}>
    {busy ? <ActivityIndicator color={foreground} /> : icon ? <Ionicons name={icon} size={19} color={foreground} /> : null}
    <Text style={{ fontFamily: "BricolageGrotesque_700Bold", color: foreground, fontSize: 15 }}>{title}</Text>
  </Pressable>;
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const c = useColors();
  return <View style={{ gap: 6 }}>
    <Text style={{ color: c.mutedForeground, fontFamily: "BricolageGrotesque_600SemiBold", fontSize: 13 }}>{label}</Text>
    <TextInput accessibilityLabel={label} placeholderTextColor={c.mutedForeground} {...props}
      style={[styles.input, { backgroundColor: c.card, borderColor: c.border, color: c.foreground }, props.style]} />
  </View>;
}
export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  const c = useColors();
  return <View accessibilityRole={error ? "alert" : undefined} style={{ padding: 13, borderRadius: 12, backgroundColor: error ? c.errorSurface : c.secondary }}>
    <Text style={{ color: error ? c.destructive : c.primary, fontFamily: "BricolageGrotesque_500Medium", fontSize: 14, lineHeight: 20 }}>{children}</Text>
  </View>;
}
export function Page({ children, title, back = false, refreshing = false, onRefresh }: {
  children: ReactNode; title: string; back?: boolean; refreshing?: boolean; onRefresh?: () => void;
}) {
  const c = useColors(), insets = useSafeAreaInsets(), router = useRouter();
  return <View style={{ flex: 1, backgroundColor: c.background }}>
    <KeyboardAwareScrollViewCompat bottomOffset={60} keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} /> : undefined}
      contentContainerStyle={{ paddingHorizontal: 18, paddingTop: (Platform.OS === "web" ? Math.max(67, insets.top) : insets.top) + 14, paddingBottom: Math.max(Platform.OS === "web" ? 118 : 96, insets.bottom + 24), gap: 18, width: "100%", maxWidth: 650, alignSelf: "center" }}>
      <View style={styles.heading}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: "BricolageGrotesque_600SemiBold", color: c.primary, letterSpacing: 1.5, fontSize: 11 }}>JAMAICAN LUDI</Text>
          <Text style={{ fontFamily: "BricolageGrotesque_800ExtraBold", color: c.foreground, fontSize: 28, marginTop: 5 }}>{title}</Text>
        </View>
        {back && <Pressable accessibilityRole="button" accessibilityLabel="Back to the table" testID="back-home" hitSlop={10} style={{ minWidth: 44, minHeight: 44, justifyContent: "center", alignItems: "center" }} onPress={() => router.canGoBack() ? router.back() : router.replace("/")}>
          <Ionicons name="close-outline" size={28} color={c.primary} />
        </Pressable>}
      </View>
      {children}
    </KeyboardAwareScrollViewCompat>
  </View>;
}
const styles = StyleSheet.create({
  button: { minHeight: 48, paddingHorizontal: 17, paddingVertical: 12, borderRadius: 13, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8 },
  input: { minHeight: 49, borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 12, fontFamily: "BricolageGrotesque_500Medium", fontSize: 16 },
  heading: { flexDirection: "row", alignItems: "center", gap: 10 },
});
