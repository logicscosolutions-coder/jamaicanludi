import { createHash, createPrivateKey, sign } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { realReportDay } from "./analytics-model";

export const APPLE_REPORT_ZONE = "America/Los_Angeles";
const MAX_REPORT_BYTES = 16 * 1024 * 1024;
export type AppleReportConfig = {
  issuerId: string; keyId: string; privateKey: string; vendorNumber: string; appId: string;
};
export class StoreReportError extends Error {
  constructor(
    public readonly code: "authorization" | "unavailable" | "invalid" | "network" | "request" | "app_identifier" | "vendor_identifier" | "private_key" | "private_key_format" | "private_key_type",
    public readonly httpStatus?: number,
  ) {
    super(code);
  }
}

export function appleConfiguration(env: NodeJS.ProcessEnv = process.env) {
  const config: AppleReportConfig = {
    issuerId: env.APPLE_ISSUER_ID?.trim() ?? "",
    keyId: env.APPLE_KEY_ID?.trim() ?? "",
    privateKey: env.APPLE_PRIVATE_KEY ?? "",
    vendorNumber: env.APPLE_VENDOR_NUMBER?.trim() ?? "",
    appId: env.APPLE_APP_ID?.trim() ?? "",
  };
  const configured = Object.values(config).every(Boolean);
  return { config, configured, enabled: env.STORE_IMPORTS_ENABLED === "true" };
}

export function appleToken(config: AppleReportConfig, now = new Date()) {
  try {
    // Secret entry fields can flatten or escape PEM line breaks. Restore only a
    // complete, unambiguous PKCS#8 PEM block; never discard surrounding content.
    const pem = config.privateKey.replaceAll("\\r\\n", "\n").replaceAll("\\n", "\n").trim();
    const block = /^-----BEGIN PRIVATE KEY-----\s*([A-Za-z0-9+/=\s]+)\s*-----END PRIVATE KEY-----$/.exec(pem);
    if (!block) throw new StoreReportError("private_key_format");
    const encoded = block[1]!.replace(/\s/g, "");
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) {
      throw new StoreReportError("private_key");
    }
    const lines = encoded.match(/.{1,64}/g)?.join("\n") ?? "";
    const key = createPrivateKey(`-----BEGIN PRIVATE KEY-----\n${lines}\n-----END PRIVATE KEY-----\n`);
    if (key.asymmetricKeyType !== "ec" || key.asymmetricKeyDetails?.namedCurve !== "prime256v1") {
      throw new StoreReportError("private_key_type");
    }
    const iat = Math.floor(now.getTime() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: "ES256", kid: config.keyId, typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({ iss: config.issuerId, iat, exp: iat + 600, aud: "appstoreconnect-v1" })).toString("base64url");
    const data = `${header}.${payload}`;
    return `${data}.${sign("sha256", Buffer.from(data), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  } catch (error) {
    // Never expose crypto error details, which can contain key material.
    if (error instanceof StoreReportError) throw error;
    throw new StoreReportError("private_key");
  }
}

// Sales reports are TSV (not normalized owner-uploaded CSV).
function tsv(text: string): Record<string, string>[] {
  // Preserve trailing empty TSV columns (for example a blank Order Type).
  const lines = text.replace(/^\uFEFF/, "").replace(/(?:\r?\n)+$/, "").split(/\r?\n/);
  const headers = lines.shift()?.split("\t") ?? [];
  const required = ["Provider", "Apple Identifier", "Product Type Identifier", "Units", "Begin Date", "End Date"];
  if (new Set(headers).size !== headers.length || !required.every(h => headers.includes(h))) {
    throw new StoreReportError("invalid");
  }
  return lines.map(line => {
    const cells = line.split("\t");
    if (cells.length !== headers.length) throw new StoreReportError("invalid");
    return Object.fromEntries(headers.map((header, i) => [header, cells[i]!]));
  });
}

export function parseAppleSalesReport(text: string, appId: string, day: string) {
  if (!/^\d+$/.test(appId) || !realReportDay(day)) throw new StoreReportError("invalid");
  const [year, month, date] = day.split("-");
  const appleDate = `${month}/${date}/${year}`;
  const firstTypes = new Set(["1", "1F", "1T"]);
  const repeatTypes = new Set(["3", "3F"]);
  let firstTimeDownloads = 0, redownloads = 0, matchedDownload = false;
  for (const row of tsv(text)) {
    if (row.Provider !== "APPLE" || row["Begin Date"] !== appleDate || row["End Date"] !== appleDate) {
      throw new StoreReportError("invalid");
    }
    if (row["Apple Identifier"] !== appId) continue;
    const type = row["Product Type Identifier"]!;
    // Updates (7/7F/7T), in-app purchases and other apps are not downloads.
    if (!firstTypes.has(type) && !repeatTypes.has(type)) continue;
    const value = row.Units!;
    if (!/^-?\d+(?:\.0+)?$/.test(value)) throw new StoreReportError("invalid");
    const units = Number(value);
    if (!Number.isSafeInteger(units) || Math.abs(units) > 100_000_000) throw new StoreReportError("invalid");
    // Negative Sales units are refunds/credits, not negative downloads.
    if (units < 0) continue;
    matchedDownload = true;
    if (firstTypes.has(type)) firstTimeDownloads += units;
    else redownloads += units;
  }
  // An empty report / wrong app is not evidence of zero for the configured app.
  if (!matchedDownload) throw new StoreReportError("unavailable");
  if (firstTimeDownloads > 100_000_000 || redownloads > 100_000_000) throw new StoreReportError("invalid");
  return { date: day, firstTimeDownloads, redownloads };
}

export async function fetchAppleSalesReport(config: AppleReportConfig, day: string, request: typeof fetch = fetch) {
  if (!/^\d+$/.test(config.appId)) throw new StoreReportError("app_identifier");
  if (!/^\d+$/.test(config.vendorNumber)) throw new StoreReportError("vendor_identifier");
  if (!realReportDay(day)) throw new StoreReportError("invalid");
  const url = new URL("https://api.appstoreconnect.apple.com/v1/salesReports");
  for (const [key, value] of Object.entries({
    frequency: "DAILY", reportDate: day, reportSubType: "SUMMARY",
    reportType: "SALES", vendorNumber: config.vendorNumber, version: "1_0",
  })) url.searchParams.set(`filter[${key}]`, value);
  let response: Response;
  try {
    response = await request(url, {
      method: "GET", headers: { Authorization: `Bearer ${appleToken(config)}`, Accept: "application/a-gzip" },
      redirect: "error", signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    if (error instanceof StoreReportError) throw error;
    throw new StoreReportError("network");
  }
  if (response.status === 401 || response.status === 403) throw new StoreReportError("authorization", response.status);
  if (response.status === 404) throw new StoreReportError("unavailable", response.status);
  if (response.status === 400) throw new StoreReportError("request", response.status);
  if (!response.ok) throw new StoreReportError("network", response.status);
  // Bound both compressed bytes and decompressed output. Do not persist raw reports.
  const chunks: Buffer[] = [];
  let bytes = 0;
  try {
    if (!response.body) throw new Error("Missing body");
    const reader = response.body.getReader();
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.length;
        if (bytes > MAX_REPORT_BYTES) throw new Error("Report too large");
        chunks.push(Buffer.from(chunk.value));
      }
    } finally { await reader.cancel(); }
    const compressed = Buffer.concat(chunks);
    // Fetch may already decode an HTTP Content-Encoding: gzip response.
    const body = compressed[0] === 0x1f && compressed[1] === 0x8b
      ? gunzipSync(compressed, { maxOutputLength: MAX_REPORT_BYTES }) : compressed;
    return {
      row: parseAppleSalesReport(body.toString("utf8"), config.appId, day),
      sourceReportId: `apple:sales:summary:1_0:${config.vendorNumber}:${config.appId}:${day}`,
      reportDigest: createHash("sha256").update(body).digest("hex"),
    };
  } catch (error) {
    if (error instanceof StoreReportError) throw error;
    throw new StoreReportError("invalid");
  }
}

export function appleReportDays(now: Date, lastSuccess: Date | null) {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: APPLE_REPORT_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
  const age = lastSuccess ? Math.ceil((now.getTime() - lastSuccess.getTime()) / 86400_000) : 0;
  const count = Math.min(90, Math.max(7, age + 7));
  const midnight = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) => new Date(midnight - (i + 1) * 86400_000).toISOString().slice(0, 10));
}
