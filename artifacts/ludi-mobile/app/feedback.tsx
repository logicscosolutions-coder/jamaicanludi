import { useRef, useState } from "react";
import { useAuth } from "@clerk/expo";
import * as Crypto from "expo-crypto";
import { useSubmitFeedback, useGetFeedbackAccess, useGetFeedbackInbox, getGetFeedbackAccessQueryKey, getGetFeedbackInboxQueryKey } from "@workspace/api-client-react";
import { Button, Card, Copy, Field, Notice, Page, Row } from "@/components/ui";
import { useDevice, errorText } from "@/lib/device";

function Inbox({account}:{account:string}) {
  const [cursor,setCursor]=useState<string|undefined>(undefined);
  const inbox=useGetFeedbackInbox(cursor?{before:cursor}:undefined,{query:{queryKey:[...getGetFeedbackInboxQueryKey(cursor?{before:cursor}:undefined),account],gcTime:0,staleTime:0,retry:false}});
  return <Card><Copy large>Private creator inbox</Copy>
    {inbox.isLoading?<Copy>Loading private notes…</Copy>:inbox.isError?<Notice error>{errorText(inbox.error)}</Notice>:
      inbox.data?.items.length===0?<Copy>No feedback yet.</Copy>:inbox.data?.items.map(item=><Card key={item.id}><Copy>{item.rating==="up"?"Enjoying it":"Not quite"}</Copy><Copy>{item.comment||"No comment added."}</Copy><Copy muted>{new Date(item.submittedAt).toLocaleString()}</Copy></Card>)}
    <Row><Button secondary title="Newest notes" onPress={()=>{setCursor(undefined);void inbox.refetch();}}/>
      {inbox.data?.nextCursor&&<Button secondary title="Older notes" onPress={()=>setCursor(inbox.data!.nextCursor!)}/>}</Row>
  </Card>;
}
export default function FeedbackScreen() {
  const {userId}=useAuth(),d=useDevice(),[rating,setRating]=useState<"up"|"down"|null>(null);
  const [comment,setComment]=useState(""),[error,setError]=useState<string|null>(null),[saved,setSaved]=useState(false),[inboxOpen,setInbox]=useState(false);
  const nonce=useRef<string|null>(null),lock=useRef(false),submit=useSubmitFeedback();
  const access=useGetFeedbackAccess({query:{queryKey:[...getGetFeedbackAccessQueryKey(),userId??null],enabled:!!userId,gcTime:0,staleTime:0,retry:false}});
  const send=async()=>{
    if(!rating||lock.current||saved||comment.length>1000)return;lock.current=true;
    nonce.current??=Crypto.randomUUID();setError(null);
    try{const result=await submit.mutateAsync({data:{submissionId:nonce.current,rating,comment:comment.trim()||undefined}});
      if(result.saved===true)setSaved(true);else setError("Could not confirm the note was saved. Retry without sending twice.");
    }catch(err){setError(errorText(err));}finally{lock.current=false;}
  };
  return <Page title="Tell the creator" back>
    <Copy muted>Optional and private, not a public store review. Games and turn timers keep going. Please leave out passwords, contact details or other sensitive information.</Copy>
    <Card>{saved?<><Copy large>Your note was saved. Thank you.</Copy><Button secondary title="Write another note" onPress={()=>{setSaved(false);setComment("");setRating(null);nonce.current=null;}}/></>:
      <><Row>{(["up","down"] as const).map(value=><Button key={value} title={value==="up"?"Enjoying it":"Not quite"}
        icon={value==="up"?"thumbs-up-outline":"thumbs-down-outline"} secondary={rating!==value} disabled={submit.isPending}
        onPress={()=>{setRating(value);nonce.current=null;}}/>)}</Row>
        <Field label={`Anything to add? · optional · ${comment.length}/1000`} multiline maxLength={1000} value={comment} editable={!submit.isPending}
          onChangeText={value=>{setComment(value);nonce.current=null;}} style={{minHeight:120,textAlignVertical:"top"}}/>
        <Button title={error?"Retry same note":"Send privately"} disabled={!rating||!d.onlineReady} busy={submit.isPending} onPress={()=>void send()}/>
      </>}{error&&<Notice error>{error}</Notice>}</Card>
    {!!userId&&access.data?.canRead&&<Button title={inboxOpen?"Close creator inbox":"Open creator inbox"} secondary onPress={()=>setInbox(v=>!v)}/>}
    {!!userId&&access.data?.canRead&&inboxOpen&&<Inbox key={userId} account={userId}/>}
  </Page>;
}
