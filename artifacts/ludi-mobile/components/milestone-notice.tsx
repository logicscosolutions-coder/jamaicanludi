import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { MilestoneAnnouncement } from "@workspace/api-client-react";
import { useColors } from "@/hooks/useColors";
import { Copy } from "./ui";

export function MilestoneNotice({ awards, dismiss }: { awards: MilestoneAnnouncement[]; dismiss: () => void }) {
  const c = useColors();
  if (!awards.length) return null;
  return <View testID="milestone-notice" style={[styles.notice, { backgroundColor: c.card, borderColor: c.border }]}>
    <Ionicons name="ribbon-outline" size={24} color={c.primary} />
    <View accessibilityLiveRegion="polite" style={styles.body}>
      <Copy>{awards.length === 1 ? "Milestone earned" : `${awards.length} milestones earned`}</Copy>
      <Copy muted>{awards.map(a => a.title).join(" · ")}</Copy>
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel="Dismiss milestone acknowledgement" testID="dismiss-milestone"
      onPress={dismiss} style={styles.close}><Ionicons name="close" size={22} color={c.foreground} /></Pressable>
  </View>;
}
const styles = StyleSheet.create({
  notice: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 12, padding: 10 },
  body: { flex: 1 },
  close: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
});
