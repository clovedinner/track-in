import { NextResponse } from "next/server";

import { buildMetaBridgeScript } from "@/lib/setup/meta-bridge-script";

const loader = `(() => {
  const key = "trackin_cid";
  const params = new URLSearchParams(window.location.search);
  const cid = params.get("cid");
  if (cid) {
    window.localStorage.setItem(key, cid);
    document.cookie = key + "=" + encodeURIComponent(cid) + "; Max-Age=2592000; Path=/; SameSite=Lax" + (window.location.protocol === "https:" ? "; Secure" : "");
  }
  const stored = window.localStorage.getItem(key);
  window.trackIn = window.trackIn || {};
  window.trackIn.cid = cid || stored || null;
})();`;

export function GET(request: Request, context: { params: Promise<{ asset: string }> }) {
  return context.params.then(({ asset }) => {
    if (asset === ".js") {
      return new NextResponse(loader, {
        headers: {
          "cache-control": "public, max-age=300",
          "content-type": "application/javascript; charset=utf-8",
        },
      });
    }
    if (asset === "meta.js") {
      const baseUrl =
        process.env.NEXT_PUBLIC_TRACKER_URL?.trim() ||
        process.env.NEXT_PUBLIC_APP_URL?.trim() ||
        new URL(request.url).origin;
      return new NextResponse(buildMetaBridgeScript(baseUrl), {
        headers: {
          "cache-control": "public, max-age=300",
          "content-type": "application/javascript; charset=utf-8",
        },
      });
    }
    return new NextResponse("Not found.", { status: 404 });
  });
}
