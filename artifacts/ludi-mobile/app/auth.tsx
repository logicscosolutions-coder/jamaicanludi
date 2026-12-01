import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { useAuth, useSignIn, useSignUp, useSSO } from "@clerk/expo";
import * as WebBrowser from "expo-web-browser";
import * as AuthSession from "expo-auth-session";
import { useRouter } from "expo-router";
import { Button, Card, Copy, Field, Notice, Page, Row } from "@/components/ui";

WebBrowser.maybeCompleteAuthSession();
export default function AuthScreen() {
  const router=useRouter(),{isSignedIn}=useAuth(),{signIn,errors:inErrors,fetchStatus:inFetch}=useSignIn();
  const {signUp,errors:upErrors,fetchStatus:upFetch}=useSignUp(),{startSSOFlow}=useSSO();
  const [mode,setMode]=useState<"signin"|"signup">("signin"),[email,setEmail]=useState(""),[password,setPassword]=useState(""),[code,setCode]=useState("");
  const [verifying,setVerifying]=useState(false),[notice,setNotice]=useState<string|null>(null),[oauthBusy,setOauth]=useState(false);
  const busy=inFetch==="fetching"||upFetch==="fetching"||oauthBusy;
  useEffect(()=>{if(isSignedIn)router.replace("/");},[isSignedIn,router]);
  useEffect(()=>{if(Platform.OS!=="android")return;void WebBrowser.warmUpAsync();return()=>{void WebBrowser.coolDownAsync();};},[]);
  const finishIn=async()=>{
    if(signIn.status==="complete"){
      await signIn.finalize({navigate:({session})=>{if(session?.currentTask){setNotice("Your account requires another verification step. Complete it before signing in.");return;}router.replace("/");}});
    }else if(signIn.status==="needs_client_trust"&&signIn.supportedSecondFactors?.some(f=>f.strategy==="email_code")){
      await signIn.mfa.sendEmailCode();setVerifying(true);
    }else if(signIn.status==="needs_second_factor"){
      setNotice("Enter your authenticator code to finish signing in.");setVerifying(true);
    }else setNotice("Sign-in needs another verification step. Your guest game and seat have not changed.");
  };
  const submit=async()=>{
    if(busy)return;setNotice(null);
    try{
      if(mode==="signup"){
        if(verifying){const result=await signUp.verifications.verifyEmailCode({code});if(result.error)return;}
        else{const result=await signUp.password({emailAddress:email.trim(),password});if(result.error)return;
          await signUp.verifications.sendEmailCode();setVerifying(true);return;}
        if(signUp.status==="complete")await signUp.finalize({navigate:({session})=>{if(session?.currentTask){setNotice("Your new account needs another verification step.");return;}router.replace("/");}});
        else setNotice("Please complete the required account verification.");
      }else{
        if(verifying){
          if(signIn.status==="needs_client_trust")await signIn.mfa.verifyEmailCode({code});
          else await signIn.mfa.verifyTOTP({code});
        }else{const result=await signIn.password({emailAddress:email.trim(),password});if(result.error)return;}
        await finishIn();
      }
    }catch{setNotice("The account service could not finish that step. Please check your connection and try again.");}
  };
  const sso=async(strategy:"oauth_google"|"oauth_apple")=>{
    if(busy)return;setOauth(true);setNotice(null);
    try{const result=await startSSOFlow({strategy,redirectUrl:AuthSession.makeRedirectUri({scheme:"jamaicanludi",path:"auth"})});
      if(result.createdSessionId&&result.setActive)await result.setActive({session:result.createdSessionId,navigate:({session})=>{
        if(session?.currentTask){setNotice("This account requires an additional verification step.");return;}router.replace("/");
      }});
      else setNotice("Sign-in was cancelled or needs more verification. You can still use email and password.");
    }catch{setNotice("That provider could not complete sign-in. Use email/password, or check that this provider is enabled for the app.");}
    finally{setOauth(false);}
  };
  const errors=mode==="signup"?upErrors:inErrors;
  return <Page title={verifying?"Verify your account":mode==="signup"?"Make it your corner":"Welcome back"} back>
    <Copy muted>Optional accounts keep eligible online records across devices. Guest play and practice never need a sign-in.</Copy>
    <Card>
      {!verifying&&<><Row><Button title="Sign in" secondary={mode!=="signin"} disabled={busy} onPress={()=>{setMode("signin");setNotice(null);}}/>
        <Button title="Create account" secondary={mode!=="signup"} disabled={busy} onPress={()=>{setMode("signup");setNotice(null);}}/></Row>
        <Field label="Email" keyboardType="email-address" autoComplete="email" autoCapitalize="none" autoCorrect={false} value={email} onChangeText={setEmail}/>
        <Field label="Password" secureTextEntry autoCapitalize="none" value={password} onChangeText={setPassword}/></>}
      {verifying&&<Field label={mode==="signup"||signIn.status==="needs_client_trust"?"Email verification code":"Authenticator code"} keyboardType="number-pad" value={code} onChangeText={setCode} autoComplete="one-time-code"/>}
      {Object.values(errors.fields??{}).map((value,i)=>value?.message?<Notice key={i} error>{value.message}</Notice>:null)}
      {errors.global?.map((value,i)=><Notice key={i} error>{value.message}</Notice>)}
      {notice&&<Notice error>{notice}</Notice>}
      <Button title={verifying?"Verify and continue":mode==="signup"?"Create my account":"Sign in"} busy={busy}
        disabled={verifying?!code.trim():!email.trim()||!password} onPress={()=>void submit()}/>
      {verifying?<Row><Button secondary title="Start again" disabled={busy} onPress={()=>{void signIn.reset();void signUp.reset();setVerifying(false);setCode("");setNotice(null);}}/>
        {(mode==="signup"||signIn.status==="needs_client_trust")&&<Button secondary title="Send another email code" disabled={busy}
          onPress={()=>void(mode==="signup"?signUp.verifications.sendEmailCode():signIn.mfa.sendEmailCode()).catch(()=>setNotice("Could not resend the code. Try again."))}/>}</Row>:
        <><Button title="Continue with Google" secondary icon="logo-google" disabled={busy} onPress={()=>void sso("oauth_google")}/>
          <Button title="Continue with Apple" secondary icon="logo-apple" disabled={busy} onPress={()=>void sso("oauth_apple")}/></>}
      <View nativeID="clerk-captcha"/>
    </Card>
    <Copy muted>An account alone cannot recover a seat from another device. Keep playing an existing linked seat on its original device.</Copy>
  </Page>;
}
