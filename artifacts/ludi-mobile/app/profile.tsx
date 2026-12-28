import { useEffect, useRef, useState } from "react";
import { Switch } from "react-native";
import { useAuth, useUser } from "@clerk/expo";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  useEnrollDraftLeaderboard, useEnrollLeaderboard, useGetMyProfile, useUpdateMyProfile, useDeleteMyProfile,
  getGetMyProfileQueryKey, type PlayerProfileInput, type PlayerProfile,
} from "@workspace/api-client-react";
import { Button, Card, Copy, Field, Notice, Page, Row } from "@/components/ui";
import { errorText } from "@/lib/device";

const bands = [
  ["18_24", "18–24"], ["25_34", "25–34"], ["35_44", "35–44"],
  ["45_54", "45–54"], ["55_64", "55–64"], ["65_plus", "65+"],
] as const;
const genderOptions = [
  ["woman", "Woman"], ["man", "Man"], ["non_binary", "Non-binary"],
  ["another_identity", "Another identity"], ["prefer_not_to_say", "Prefer not to say"],
] as const;

export default function OptionalProfile() {
  const { userId, isSignedIn } = useAuth(), router = useRouter();
  if (!isSignedIn || !userId) return <Page title="Optional profile" back>
    <Notice>Sign in to manage your optional profile. Guest play never needs one.</Notice>
    <Button title="Play as a guest" onPress={() => router.replace("/")} />
  </Page>;
  return <ProfileForm key={userId} userId={userId} />;
}
function ProfileForm({ userId }: { userId: string }) {
  const router = useRouter(), cache = useQueryClient(), initialized = useRef(false);
  const queryKey = [...getGetMyProfileQueryKey(), userId];
  const q = useGetMyProfile({ query: { queryKey, retry: 1, refetchOnWindowFocus: false } });
  const saveMutation = useUpdateMyProfile(), removeMutation = useDeleteMyProfile();
  const [adult, setAdult] = useState<"ask" | "adult" | "minor">("ask");
  const [ageBand, setAgeBand] = useState<PlayerProfileInput["ageBand"] | "">("");
  const [country, setCountry] = useState(""), [gender, setGender] = useState<PlayerProfileInput["gender"]>(null);
  const [consent, setConsent] = useState(false), [usage, setUsage] = useState(false);
  const [message, setMessage] = useState<string | null>(null), [error, setError] = useState<string | null>(null);
  const ludi = useEnrollLeaderboard(), draughts = useEnrollDraftLeaderboard(), { user } = useUser();
  const [typed, setTyped] = useState<string | null>(null);
  const publicName = typed ?? (user?.firstName || user?.username || "").slice(0, 20);
  // First set-up asks once for everything; later edits only change the answers.
  const joining = !!q.data && !q.data.profileConsent;
  const busy = saveMutation.isPending || removeMutation.isPending || ludi.isPending || draughts.isPending;
  useEffect(() => {
    if (!q.data || initialized.current) return;
    initialized.current = true;
    const saved = q.data;
    setAgeBand((saved.ageBand as PlayerProfileInput["ageBand"]) || "");
    setCountry(saved.country || "");
    setGender(saved.gender as PlayerProfileInput["gender"]);
    setUsage(saved.usageConsent);
    if (saved.profileConsent && saved.ageBand) setAdult("adult");
  }, [q.data]);
  const confirmed = async (profile: PlayerProfile) => {
    await cache.cancelQueries({ queryKey });
    cache.setQueryData(queryKey, profile);
  };
  const save = async () => {
    if (!ageBand || adult !== "adult" || !consent || busy || (joining && publicName.trim().length < 2)) return;
    setError(null); setMessage(null);
    try {
      if (joining) {
        const listing = { alias: publicName.trim(), adultConfirmed: true, publicSharingConsent: true } as const;
        await ludi.mutateAsync({ data: listing });
        await draughts.mutateAsync({ data: listing });
      }
      const profile = await saveMutation.mutateAsync({ data: {
        ageBand, country: country.trim().toUpperCase() || null, gender,
        profileConsent: true, usageConsent: joining || usage,
      } });
      await confirmed(profile);
      setConsent(false); setMessage("Saved. These answers are private to you and the game administrator.");
    } catch (e) { setError(errorText(e)); }
  };
  const remove = async () => {
    if (busy) return;
    setError(null); setMessage(null);
    try {
      await confirmed(await removeMutation.mutateAsync());
      setAgeBand(""); setCountry(""); setGender(null); setUsage(false); setConsent(false); setAdult("ask");
      setMessage("Your profile answers and optional usage history were removed. Game records are separate.");
    } catch (e) { setError(errorText(e)); }
  };
  return <Page title="Optional player profile" back>
    <Copy>Skip this entire step and keep playing. No full birth date, address or location permission is requested.</Copy>
    {q.isLoading && <Notice>Loading your last saved choices…</Notice>}
    {q.isError && <><Notice error>Your profile could not load. You can still remove saved answers below.</Notice>
      <Button secondary title="Retry profile" onPress={() => void q.refetch()} /></>}
    {adult === "ask" && <Card><Copy large>Before optional profile questions</Copy>
      <Copy>Select your age group. This answer stays on this screen unless you later choose to share an adult profile. It is a self-declaration, not verified age or parental consent.</Copy>
      <Button title="18 or older" onPress={() => setAdult("adult")} testID="native-profile-adult" />
      <Button secondary title="Under 18" onPress={() => setAdult("minor")} testID="native-profile-minor" />
    </Card>}
    {adult === "minor" && <Notice>No demographic or individual usage profile is collected here for under-18 players.
      You can keep playing as a guest. A parental-consent account flow is not available yet.</Notice>}
    {adult === "adult" && !q.isError && !q.isLoading && <Card>
      {joining&&<><Copy large>One tap and you’re in</Copy>
        <Field label="Name on the leaderboards" value={publicName} maxLength={20} autoCorrect={false} editable={!busy} onChangeText={setTyped} /></>}
      <Copy large>Your optional answers</Copy><Copy muted>Only share what you are comfortable providing. The administrator can see saved answers.</Copy>
      <Copy>Age range</Copy>
      {bands.map(([value, label]) => <Button key={value} secondary={ageBand !== value} title={label}
        disabled={busy} onPress={() => setAgeBand(value)} />)}
      <Field label="Country / region code (optional)" placeholder="Example: JM, US, GB"
        value={country} maxLength={2} autoCapitalize="characters" autoCorrect={false}
        editable={!busy} onChangeText={setCountry} />
      <Copy muted>Use your own country/region answer, not your current GPS location. Leave blank to skip.</Copy>
      <Copy>Gender (optional)</Copy>
      <Button secondary={gender !== null} title="Not provided" disabled={busy} onPress={() => setGender(null)} />
      {genderOptions.map(([value, label]) => <Button key={value} secondary={gender !== value}
        title={label} disabled={busy} onPress={() => setGender(value)} />)}
      {joining ? <Row><Switch accessibilityLabel="I agree to everything above" disabled={busy}
        value={consent} onValueChange={setConsent} /><Copy>I am 18 or older and I agree to all of this: my name and wins show on the Ludi and Draughts leaderboards, and the game owner can see my answers and play stats.</Copy></Row> : <>
      <Row><Switch accessibilityLabel="Allow administrator to see these profile answers" disabled={busy}
        value={consent} onValueChange={setConsent} /><Copy>I agree to share these answers privately with the game administrator.</Copy></Row>
      <Row><Switch accessibilityLabel="Optional individual gameplay analytics" disabled={busy}
        value={usage} onValueChange={setUsage} /><Copy>Also allow optional individual play-frequency and last-played statistics.</Copy></Row>
      <Copy muted>Usage statistics start only after you opt in and make an eligible signed-in online move. Practice and guest play are excluded. Turning this off removes that optional history.</Copy>
      </>}
      <Button title={joining ? "Agree and play" : "Save profile"} disabled={!ageBand || !consent || busy || (joining && publicName.trim().length < 2)} busy={saveMutation.isPending}
        onPress={() => void save()} testID="native-profile-save" />
    </Card>}
    <Button secondary title="Skip and keep playing" disabled={busy} onPress={() => router.replace("/")} />
    <Button secondary title="Remove my answers and optional usage history" busy={removeMutation.isPending}
      disabled={busy} onPress={() => void remove()} testID="native-profile-remove" />
    {message && <Notice>{message}</Notice>}{error && <Notice error>{error}</Notice>}
  </Page>;
}
