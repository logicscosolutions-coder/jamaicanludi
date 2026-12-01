import * as Crypto from "expo-crypto";
import clone from "@ungap/structured-clone";

if (typeof globalThis.structuredClone !== "function") globalThis.structuredClone = clone;
if (typeof globalThis.crypto?.getRandomValues !== "function") {
  Object.defineProperty(globalThis, "crypto", {
    configurable: true,
    value: { getRandomValues: Crypto.getRandomValues, randomUUID: Crypto.randomUUID },
  });
}
if (typeof globalThis.crypto.randomUUID !== "function") {
  Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: Crypto.randomUUID });
}
