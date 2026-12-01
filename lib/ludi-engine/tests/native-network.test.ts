import { test } from "node:test";
import assert from "node:assert/strict";
import { customFetch, setBaseUrl, setAuthTokenGetter, setGuestCredentialGetter } from "../../api-client-react/src/custom-fetch.ts";

test("native API credentials never attach to unrelated URLs; ordinary web requests stay cookie based",async()=>{
  const original=globalThis.fetch, seen:{url:string;headers:Headers}[]=[];
  globalThis.fetch=async(input,options)=>{
    seen.push({url:String(input),headers:new Headers(options?.headers)});
    return new Response('{"ok":true}',{headers:{"content-type":"application/json"}});
  };
  try{
    setBaseUrl("https://api.example");setAuthTokenGetter(()=>"test-account");setGuestCredentialGetter(()=>"test-device");
    await customFetch("/api/rooms/ABC123");
    assert.equal(seen[0]!.headers.get("authorization"),"Bearer test-account");
    assert.equal(seen[0]!.headers.get("x-ludi-guest"),"test-device");
    for(const url of ["https://unrelated.example/api/rooms","https://api.example.evil.example/api/rooms","https://api.example/not-api"]){
      await customFetch(url);const last=seen.at(-1)!;
      assert.equal(last.headers.has("authorization"),false);assert.equal(last.headers.has("x-ludi-guest"),false);
    }
    setAuthTokenGetter(null);setGuestCredentialGetter(null);setBaseUrl("");
    await customFetch("/api/me/record");
    assert.equal(seen.at(-1)!.headers.has("authorization"),false);
    assert.equal(seen.at(-1)!.headers.has("x-ludi-guest"),false);
  }finally{globalThis.fetch=original;setAuthTokenGetter(null);setGuestCredentialGetter(null);setBaseUrl("");}
});
