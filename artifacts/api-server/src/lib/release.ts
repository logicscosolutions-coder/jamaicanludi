export function storeUrl(value: string | undefined, platform: "ios" | "android"): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    if (platform === "ios") {
      if (url.hostname !== "apps.apple.com" || !/^\/(?:[a-z]{2}\/)?app\/(?:[^/]+\/)?id\d+\/?$/.test(url.pathname)) return null;
      url.search = "";
    } else {
      const id = url.searchParams.get("id");
      if (url.hostname !== "play.google.com" || url.pathname !== "/store/apps/details" ||
        !id || !/^[a-zA-Z]\w*(?:\.[a-zA-Z]\w*)+$/.test(id)) return null;
      url.search = "";
      url.searchParams.set("id", id);
    }
    url.hash = "";
    return url.href;
  } catch { return null; }
}
export function publicDownloadUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash ||
      url.hostname.endsWith(".replit.dev") || !url.hostname.includes(".") || url.hostname === "localhost" ||
      /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname) || url.hostname.includes(":") ||
      !/^\/download\/?$/.test(url.pathname)) return null;
    return url.href;
  } catch { return null; }
}
export function releaseConfig(env: NodeJS.ProcessEnv = process.env) {
  const email = env.PUBLIC_SUPPORT_EMAIL?.trim();
  return {
    iosUrl: storeUrl(env.APP_STORE_URL, "ios"),
    androidUrl: storeUrl(env.GOOGLE_PLAY_URL, "android"),
    downloadUrl: publicDownloadUrl(env.PUBLIC_DOWNLOAD_URL),
    supportEmail: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
  };
}
