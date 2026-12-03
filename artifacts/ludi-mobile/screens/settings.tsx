import { useRef, useState } from "react";
import { Linking, Platform, Switch } from "react-native";
import { useAuth, useClerk } from "@clerk/expo";
import { useRouter } from "expo-router";
import * as StoreReview from "expo-store-review";
import { useQueryClient } from "@tanstack/react-query";
import { useGetRelease, useDeleteMyAccount } from "@workspace/api-client-react";
import { Button, Card, Copy, Field, Notice, Page, Row } from "@/components/ui";
import { errorText } from "@/lib/device";
import { AccountSettings } from "@/components/account-settings";

function DeleteAccount() {
  const [typed,setTyped]=useState(""),[ack,setAck]=useState(false),[error,setError]=useState<string|null>(null);
  const [deleted,setDeleted]=useState(false);
  const mutation=useDeleteMyAccount(),{signOut}=useClerk(),qc=useQueryClient(),router=useRouter(),lock=useRef(false);
  const remove=async()=>{
    if(lock.current||typed!=="DELETE MY ACCOUNT"||!ack)return;lock.current=true;setError(null);
    try{const result=await mutation.mutateAsync({data:{confirm:"DELETE MY ACCOUNT"}});
      if(result.deleted!==true)throw new Error("Deletion did not finish. Please retry.");
      setDeleted(true);qc.clear();
      await signOut().then(()=>router.replace("/")).catch(()=>setError("Your account was deleted. Automatic sign-out could not finish; close the app or use Sign out above."));
    }catch(err){setError(errorText(err));}finally{lock.current=false;}
  };
  if(deleted)return <Card><Notice>Your account deletion was confirmed.</Notice>{error&&<Notice>{error}</Notice>}</Card>;
  return <Card><Copy large>Permanently delete account</Copy>
    <Copy>This removes your sign-in account, unlinks/anonymizes your records and forfeits linked seats. Earlier messages at affected tables are cleared. Anonymous results stay so other players’ records remain correct. Local practice is separate. This cannot be undone.</Copy>
    <Row><Switch accessibilityLabel="I understand account deletion is permanent" value={ack} onValueChange={setAck}/><Copy>I understand the consequences</Copy></Row>
    <Field label="Type DELETE MY ACCOUNT" value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false}/>
    {error&&<Notice error>{error}</Notice>}
    <Button title="Delete my account permanently" danger busy={mutation.isPending} disabled={!ack||typed!=="DELETE MY ACCOUNT"} onPress={()=>void remove()}/>
    <Copy muted>If asked to verify again, sign out, sign in freshly, then return here.</Copy>
  </Card>;
}
export default function SettingsScreen() {
  const {isSignedIn,userId}=useAuth(),{signOut}=useClerk(),router=useRouter(),release=useGetRelease();
  const [error,setError]=useState<string|null>(null),[deleting,setDeleting]=useState(false);
  const listing=Platform.OS==="ios"?release.data?.iosUrl:Platform.OS==="android"?release.data?.androidUrl:null;
  const open=async(url:string)=>{try{await Linking.openURL(url);}catch{setError("That link could not open. Please try again.");}};
  const review=async()=>{
    if(!listing)return;setError(null);
    try{if(Platform.OS!=="web"&&await StoreReview.isAvailableAsync())await StoreReview.requestReview();else await open(listing);}
    catch{setError("The rating prompt could not open. You can still use the store link below.");}
  };
  return <Page title="Your corner">
    <Card><Copy large>{isSignedIn?"Your account":"Guest, and always welcome"}</Copy>
      <Copy>Accounts keep eligible online results across devices, but do not move a seat from another browser or phone.</Copy>
      {isSignedIn?<Button secondary title="Sign out" icon="log-out-outline" onPress={()=>void signOut().then(()=>{setDeleting(false);router.replace("/");}).catch(err=>setError(errorText(err)))}/>:
        <Button title="Sign in / Create account" icon="person-outline" onPress={()=>router.push("/auth")}/>}
    </Card>
    {isSignedIn && userId && <AccountSettings key={userId} userId={userId} />}
    {isSignedIn && <Card><Copy large>Optional player profile</Copy>
      <Copy>Adults can choose to share country/region, age range and gender privately with the administrator, or remove those answers. No profile is needed to play.</Copy>
      <Button secondary title="Manage optional profile" onPress={()=>router.push("/profile")}/></Card>}
    <Card><Copy large>Public leaderboard</Copy>
      <Copy>View live all-time rankings. Adults can choose to appear with a picked alias, change it, or withdraw any time. Separate from your profile.</Copy>
      <Button secondary title="Open leaderboard" icon="trophy-outline" testID="settings-leaderboard" onPress={()=>router.push("/leaderboard")}/></Card>
    <Card><Copy large>Rate Jamaican Ludi</Copy><Copy>Optional public app-store review. Everyone is welcome to share an honest opinion. No rewards or automatic prompts.</Copy>
      {listing?<><Button title="Rate Jamaican Ludi" icon="star-outline" onPress={()=>void review()}/>
        <Button title="Open store to write a review" secondary onPress={()=>{const url=new URL(listing);if(Platform.OS==="ios")url.searchParams.set("action","write-review");void open(url.href);}}/>
        <Copy muted>Your phone controls whether the in-app rating prompt appears. Opening it does not confirm that a review was posted.</Copy></>:
        <Notice>Store reviews become available when your platform’s real listing is published.</Notice>}
      {Platform.OS==="web"&&<Row>{release.data?.iosUrl&&<Button secondary title="Review on App Store" onPress={()=>void open(release.data!.iosUrl!)}/>}
        {release.data?.androidUrl&&<Button secondary title="Review on Google Play" onPress={()=>void open(release.data!.androidUrl!)}/>}</Row>}
    </Card>
    <Card><Copy large>Private feedback</Copy><Copy>Different from a public store review: only the creator sees your note.</Copy>
      <Button secondary title="Send private feedback" icon="chatbubble-outline" onPress={()=>router.push("/feedback")}/></Card>
    <Card><Copy large>Support & privacy</Copy><Copy>Practice stays on this device. Online rooms store nicknames and game state. Optional accounts use Clerk authentication and can link your online results. Adult profile answers are optional and private to the administrator, with a separate choice for individual play-frequency statistics. Short-lived table presence supports aggregate online counts. Private feedback is separate from accounts. Hosting and authentication providers process service data.</Copy>
      <Copy muted>The release privacy notice is a preparation draft. Security revocation hashes and anonymous results can remain after account deletion. Don’t put sensitive information in private feedback.</Copy>
      {release.data?.supportEmail?<Button secondary title={`Email ${release.data.supportEmail}`} icon="mail-outline" onPress={()=>void open(`mailto:${release.data!.supportEmail}`)}/>:<Copy muted>Loading public support information…</Copy>}
      {!!release.data?.downloadUrl&&<Row><Button secondary title="Privacy notice" onPress={()=>void open(`${new URL(release.data!.downloadUrl!).origin}/privacy`)}/>
        <Button secondary title="Download page" onPress={()=>void open(release.data!.downloadUrl!)}/></Row>}
      {release.isError&&<Button secondary title="Retry support details" onPress={()=>void release.refetch()}/>}
    </Card>
    {error&&<Notice error>{error}</Notice>}
    {isSignedIn&&<Button title={deleting?"Hide account deletion":"Delete my account"} secondary onPress={()=>setDeleting(v=>!v)}/>}
    {isSignedIn&&deleting&&<DeleteAccount key={userId}/>}
  </Page>;
}
