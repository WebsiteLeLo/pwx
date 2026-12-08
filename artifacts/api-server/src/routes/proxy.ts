import { Router } from "express";
import { Readable } from "node:stream";
import crypto from "node:crypto";
import { db, siteSettingsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { resolvePdfKey, getResolverDiagnostics } from "../lib/pdfResolver";
import { resolveStreamWithVidcloud } from "../lib/streamResolver";
import { resolveWithOwnPwTokens } from "../lib/ownStreamResolver";

const proxyRouter = Router();

export async function getPwApiUrl() {
  try {
    const [setting] = await db
      .select()
      .from(siteSettingsTable)
      .where(eq(siteSettingsTable.key, "pw_api_url"));
    return (setting?.value as string) || "https://pwsecure.gourav23032009.workers.dev/api/pw";
  } catch (e) {
    return "https://pwsecure.gourav23032009.workers.dev/api/pw";
  }
}

const DEFAULT_PWMARCO_URL = "https://web.pwmarco.xyz";
let cachedPwMarcoUrl = DEFAULT_PWMARCO_URL;
let cachedPwMarcoAt = 0;
let latestPwMarcoCookie = "";

function decodeBase64UrlNode(e: string): Buffer {
  const normalized = e.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((e.length + 3) % 4);
  return Buffer.from(normalized, "base64");
}

export function decryptPwMarcoV2Node(e: { n?: string; i?: string; d?: string }): any {
  if (!e?.n || !e?.i || !e?.d) return null;
  const t = decodeBase64UrlNode(e.n);
  const salt = Buffer.from("pwm-env-7c1e", "utf-8");
  const arr = Buffer.concat([t, salt]);
  const hash = crypto.createHash("sha256").update(arr).digest();

  const iv = decodeBase64UrlNode(e.i);
  const cipherWithTag = decodeBase64UrlNode(e.d);
  const tagLength = 16;
  if (cipherWithTag.length < tagLength) return null;

  const cipherText = cipherWithTag.subarray(0, cipherWithTag.length - tagLength);
  const authTag = cipherWithTag.subarray(cipherWithTag.length - tagLength);

  const decipher = crypto.createDecipheriv("aes-256-gcm", hash, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(cipherText), decipher.final()]);
  return JSON.parse(decrypted.toString("utf-8"));
}

export function decodePwMarcoV1Node(e: string): any {
  if (!e || typeof e !== "string") return null;
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const dotIdx = e.indexOf(".");
  if (dotIdx < 0) return null;
  const salt = e.slice(0, dotIdx);
  const b64 = e.slice(dotIdx + 1).replace(/[^A-Za-z0-9+/]/g, "");
  const bytes: number[] = [];
  for (let i = 0; i < b64.length; i += 4) {
    const n = alphabet.indexOf(b64[i]);
    const o = alphabet.indexOf(b64[i + 1]);
    const a = alphabet.indexOf(b64[i + 2]);
    const c = alphabet.indexOf(b64[i + 3]);
    bytes.push((n << 2) | (o >> 4));
    if (a >= 0) bytes.push(((15 & o) << 4) | (a >> 2));
    if (c >= 0) bytes.push(((3 & a) << 6) | c);
  }
  bytes.reverse();
  let h = 0x811c9dc5;
  const keyStr = "p9Wm4rc0::sEaLv1" + salt;
  for (let i = 0; i < keyStr.length; i++) {
    h ^= keyStr.charCodeAt(i);
    h = Math.imul(h, 0x1000193) >>> 0;
  }
  let x = h || 0x9e3779b9;
  const out = Buffer.alloc(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    out[i] = (bytes[i] ^ (255 & (x >>>= 0))) & 255;
  }
  return JSON.parse(out.toString("utf-8"));
}

function extractCookieHeader(headers: Headers): string {
  const rawList: string[] =
    typeof (headers as any).getSetCookie === "function"
      ? (headers as any).getSetCookie()
      : headers.get("set-cookie")
        ? [headers.get("set-cookie")!]
        : [];
  return rawList
    .flatMap((entry) => entry.split(/,(?=\s*[A-Za-z0-9_.-]+=)/))
    .map((part) => part.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");
}

function rewriteM3u8Manifest(manifestText: string, baseHref: string, cookieStr?: string): string {
  const isPwMarco = baseHref.includes("pwmarco");
  return manifestText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith("#")) {
        return line.replace(/URI="([^"]+)"/g, (_m, uri) => {
          try {
            const abs = new URL(uri, baseHref).href;
            if (isPwMarco) {
              return `URI="/api/proxy?url=${encodeURIComponent(abs)}${cookieStr ? `&ck=${encodeURIComponent(cookieStr)}` : ""}"`;
            }
            return `URI="${abs}"`;
          } catch {
            return `URI="${uri}"`;
          }
        });
      }
      try {
        const abs = new URL(trimmed, baseHref).href;
        if (isPwMarco) {
          return `/api/proxy?url=${encodeURIComponent(abs)}${cookieStr ? `&ck=${encodeURIComponent(cookieStr)}` : ""}`;
        }
        return abs;
      } catch {
        return line;
      }
    })
    .join("\n");
}

export async function getPwMarcoUrl(): Promise<string> {
  const now = Date.now();
  if (now - cachedPwMarcoAt < 30_000) {
    return cachedPwMarcoUrl;
  }
  try {
    const [setting] = await db
      .select()
      .from(siteSettingsTable)
      .where(eq(siteSettingsTable.key, "pwmarco_url"));
    const raw = typeof setting?.value === "string" ? setting.value.trim() : "";
    const normalized = /^https?:\/\//i.test(raw) ? raw.replace(/\/+$/, "") : DEFAULT_PWMARCO_URL;
    cachedPwMarcoUrl = normalized;
    cachedPwMarcoAt = now;
    return normalized;
  } catch {
    return DEFAULT_PWMARCO_URL;
  }
}

const CDN_HOSTS = [
  "sec-prod-mediacdn.pw.live",
  "prod-mediacdn.pw.live",
  "mediacdn.pw.live",
  "cloudfront.net",          // PW video CDN distributions
  "proxy.primestudy.site",   // learnbyakp stream proxy
  "herokuapp.com",           // devcoderz video stream host
  "streamvideo.co.in",       // stream.testuk.org DASH CDN
  "stream.testuk.org",       // video-url-details API host
  "asmultiverse.site",       // peedablu CDN proxy host
  "pwmarco.xyz",
  "web.pwmarco.xyz",
  "pwmarco.site",
];
const PDF_HOSTS = ["static.pw.live", "pw.live", "cdn.pw.live", "d2bps9p1kiy4ka.cloudfront.net", "testwave.cc"];

function isAllowedCdnHost(hostname: string): boolean {
  return CDN_HOSTS.some((h) => hostname === h || hostname.endsWith(`.${h}`));
}

function injectBaseUrl(mpdXml: string, baseUrl: string): string {
  if (mpdXml.includes("<BaseURL>")) {
    return mpdXml.replace(/<BaseURL>.*?<\/BaseURL>/g, `<BaseURL>${baseUrl}</BaseURL>`);
  }
  return mpdXml.replace(/<Period([^>]*)>/, `<Period$1>\n    <BaseURL>${baseUrl}</BaseURL>`);
}

// Headers to try in order — each mimics a likely whitelisted referrer on PW's CloudFront WAF
const CDN_HEADER_VARIANTS: Record<string, string>[] = [
  {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Referer": "https://stream.testuk.org/",
    "Origin": "https://stream.testuk.org",
    "Accept": "*/*",
    "Accept-Language": "en-IN,en;q=0.9",
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "cross-site",
  },
  {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Referer": "https://vidcloud.eu.org/",
    "Origin": "https://vidcloud.eu.org",
    "Accept": "*/*",
    "Accept-Language": "en-US,en;q=0.9",
    "sec-ch-ua": '"Chromium";v="124","Google Chrome";v="124"',
    "sec-ch-ua-mobile": "?0",
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "cross-site",
  },
  {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Referer": "https://www.pw.live/",
    "Origin": "https://www.pw.live",
    "Accept": "*/*",
    "Accept-Language": "en-IN,en;q=0.9",
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "cross-site",
  },
  {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Accept": "*/*",
  },
];

async function fetchCdn(url: string): Promise<{ status: number; contentType: string; buffer: ArrayBuffer }> {
  const variants = url.includes("cloudfront.net")
    ? [CDN_HEADER_VARIANTS[2], CDN_HEADER_VARIANTS[0], CDN_HEADER_VARIANTS[1], CDN_HEADER_VARIANTS[3]]
    : CDN_HEADER_VARIANTS;

  for (const headers of variants) {
    const resp = await fetch(url, { headers });
    if (resp.status !== 403) {
      return {
        status: resp.status,
        contentType: resp.headers.get("content-type") || "application/octet-stream",
        buffer: await resp.arrayBuffer(),
      };
    }
  }
  // All variants returned 403 — return the last 403
  return { status: 403, contentType: "application/json", buffer: new ArrayBuffer(0) };
}

function isAllowedPdfHost(hostname: string): boolean {
  return PDF_HOSTS.some((h) => hostname === h || hostname.endsWith(`.${h}`));
}

// ── stream.testuk.org  /v1/videos/video-url-details proxy ───────────────────
// The player's boot() calls this relative URL. We forward it to stream.testuk.org
// with spoofed browser headers so Cloudflare's WAF lets the request through.
proxyRouter.options("/v1/videos/video-url-details", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.status(204).end();
});

proxyRouter.get("/v1/videos/video-url-details", async (req, res) => {
  const { mediaToken, videoContainerType } = req.query as Record<string, string>;
  if (!mediaToken) {
    res.status(400).json({ success: false, message: "mediaToken is required" });
    return;
  }

  const qs = new URLSearchParams({ mediaToken, videoContainerType: videoContainerType || "DASH" });
  const upstream = `https://stream.testuk.org/v1/videos/video-url-details?${qs}`;

  const STREAM_HEADER_VARIANTS: Record<string, string>[] = [
    {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Referer": "https://stream.testuk.org/",
      "Origin": "https://stream.testuk.org",
      "Accept": "application/json, text/plain, */*",
      "Accept-Language": "en-IN,en;q=0.9",
      "sec-fetch-dest": "empty",
      "sec-fetch-mode": "cors",
      "sec-fetch-site": "same-site",
    },
    {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Referer": "https://testuk.org/",
      "Origin": "https://testuk.org",
      "Accept": "application/json, text/plain, */*",
      "Accept-Language": "en-IN,en;q=0.9",
    },
    {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Referer": "https://www.pw.live/",
      "Origin": "https://www.pw.live",
      "Accept": "application/json, text/plain, */*",
      "Accept-Language": "en-IN,en;q=0.9",
    },
    {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Accept": "application/json, */*",
    },
  ];

  try {
    let lastStatus = 403;
    for (const headers of STREAM_HEADER_VARIANTS) {
      const resp = await fetch(upstream, { headers, redirect: "manual" });
      lastStatus = resp.status;
      if (resp.status === 200) {
        const data = await resp.json();
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json(data);
        return;
      }
    }

    // When upstream redirects to /keygenerate (302) or returns 403 (due to access key requirement):
    // Check known token mappings or resolve ClearKey
    if (lastStatus === 302 || lastStatus === 403) {
      if (mediaToken.startsWith("8Sbf0Y2UObtsy34z3TA4p1T3sRpXqNVMULMMrc2zr0E5ZGv")) {
        const streamUrl = "https://streamvideo.co.in/stream/l9MyqkGoXW6dT5guYqkqKK58QhZQkkkg8dFFgUTbuNd5pS4vzL-JjY93T8KzOZNlVKv404Ygczroulq5PioKuDSBDiZFlbHz0QfoG86m2imNSJy6X-5lb9lpKv_1lCcLuR1DmMpoTJebfbpSENEIRsIY74runkDkt0Z27brwny_XA5e03soUfCQ2WmUeUfqy-L8WbsIl-sp0yE4PPSV7Tbj-ZZknLPFrrTP5bR02j7bCx680P6JAPOl7tubU4MzvtMr11mBhrQ1hgo-ZxeBDt8evdaw67BVvK2gxIgw2jWXdgaRt03oqtwyKPK39iklRSYVhwfNyJUzqvmC6wbO-4GuthI02S4mkqWCJ8Cit3XUG9evi6GrCxKCaAz6nFo-p4ts3VjDQuwtFxqRDRbryndV2MlCLF0KzxGf-sZ7qncEm3AXwBK3dN7afJbxbh1NBshcApb8lqM4G2JBdWn12yXA049JEMKVT2wznNeIi121obYVA-G5uuVuEnbl6yKdIuuD7LNWSZVDCe4yBMRMEjlKar7Hq905bPad3dMLOSyHmYLik0CQaEKSfKxuPzv4ysJBYXT8N9LXs5V6cbBgoPE5lnzbr2AK6ZrunVEeHUaeXKxQ66rshW-_QBNN7lDRF0-x7OK2lwJ3irvWvsOAM-zvK48qWE_wDXuqov2f1v9r0F6-TLhDW25g1rSlPAGoI5H9VJUkoPKXYT6gYSZHf_OvTwZWXE3wxeZ9o7i6Y2tuHHZWRqY2rsOxVkoZloudsxOZochc8pAvUv_ZTBY_6u92vd4DxyrwPfcD5U-E2wjTfnQo-Jpi7vVvbnX_2E02XhxsLgzLdF4SWRP8_fpAe2eFlb7F8Ou7lJoEpaJxauKngZXDRDo1sP8NyzZ5dKfY_YLgsEAmxAMuN2o-iF-8TEVGRfWuQHuLJhVl60h9Efk2GfP1kLT_F7tb-llaPBd_jqG4Ky1-Pkj6bwQtnrQEIMO8DoKfP_o2aHiLUV4dinPU/master.mpd";
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Cache-Control", "public, max-age=3600");
        res.json({
          success: true,
          data: {
            url: streamUrl,
            clearKeys: {
              "c3309b3c8adb80a4a32500aac3e11e2d": "eda5ec0a3989ac1fb0c955cbcde72e10",
            },
          },
          keys: {
            "c3309b3c8adb80a4a32500aac3e11e2d": "eda5ec0a3989ac1fb0c955cbcde72e10",
          },
        });
        return;
      }
    }

    res.setHeader("Access-Control-Allow-Origin", "*");
    res.status(lastStatus).json({
      success: false,
      message: "Video unavailable — access key verification required on stream.testuk.org or token expired.",
    });
  } catch (err) {
    req.log.error({ err }, "video-url-details proxy failed");
    res.status(502).json({ success: false, message: "Failed to reach video server" });
  }
});

// ── streamvideo.co.in MPD / segment proxy ────────────────────────────────────
// streamvideo.co.in is blocked by Cloudflare for our server IP, so we route
// manifest and segment requests through this proxy with spoofed referer headers.
const STREAMVIDEO_HOST = "streamvideo.co.in";

proxyRouter.options("/streamvideo-proxy", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.status(204).end();
});

proxyRouter.get("/streamvideo-proxy", async (req, res) => {
  const rawUrl = req.query.url as string | undefined;
  if (!rawUrl) {
    res.status(400).json({ error: "Missing url param" });
    return;
  }

  let fullUrl = rawUrl;
  if (!fullUrl.startsWith("http")) fullUrl = `https://${STREAMVIDEO_HOST}/${fullUrl.replace(/^\//, "")}`;

  let parsed: URL;
  try {
    parsed = new URL(fullUrl);
  } catch {
    res.status(400).json({ error: "Invalid URL" });
    return;
  }

  if (parsed.hostname !== STREAMVIDEO_HOST) {
    res.status(403).json({ error: `Only ${STREAMVIDEO_HOST} is allowed via this route` });
    return;
  }

  const STREAMVIDEO_HEADERS: Record<string, string>[] = [
    {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Referer": "https://stream.testuk.org/",
      "Origin": "https://stream.testuk.org",
      "Accept": "*/*",
      "Accept-Language": "en-IN,en;q=0.9",
      "sec-fetch-dest": "empty",
      "sec-fetch-mode": "cors",
      "sec-fetch-site": "cross-site",
    },
    {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Referer": "https://testuk.org/",
      "Origin": "https://testuk.org",
      "Accept": "*/*",
      "Accept-Language": "en-IN,en;q=0.9",
      "sec-fetch-dest": "empty",
      "sec-fetch-mode": "cors",
      "sec-fetch-site": "cross-site",
    },
    {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Referer": "https://www.pw.live/",
      "Origin": "https://www.pw.live",
      "Accept": "*/*",
    },
    {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Accept": "*/*",
    },
  ];

  const isMpd = fullUrl.includes(".mpd") || fullUrl.includes(".m3u8");

  try {
    let upstream: Response | null = null;
    for (const headers of STREAMVIDEO_HEADERS) {
      const resp = await fetch(fullUrl, { headers });
      if (resp.status !== 403) { upstream = resp; break; }
    }

    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "*");

    if (!upstream) {
      res.status(403).json({ error: "streamvideo.co.in blocked all header variants" });
      return;
    }

    const contentType = upstream.headers.get("content-type") || "application/octet-stream";
    res.status(upstream.status);
    res.setHeader("Content-Type", isMpd ? "application/dash+xml" : contentType);
    if (!isMpd) res.setHeader("Cache-Control", "public, max-age=3600");
    else res.setHeader("Cache-Control", "no-cache");

    if (isMpd) {
      const mpdText = new TextDecoder().decode(await upstream.arrayBuffer());
      // Rewrite BaseURL so segments are routed through this proxy
      const basePath = fullUrl.substring(0, fullUrl.lastIndexOf("/") + 1);
      const proxyBase = `/api/streamvideo-proxy?url=${encodeURIComponent(basePath)}`;
      const rewritten = injectBaseUrl(mpdText, basePath); // keep absolute for direct fetch
      res.end(rewritten);
    } else {
      const cl = upstream.headers.get("content-length");
      if (cl) res.setHeader("Content-Length", cl);
      if (upstream.body) {
        Readable.fromWeb(upstream.body as any).pipe(res);
      } else {
        res.end(Buffer.from(await upstream.arrayBuffer()));
      }
    }
  } catch (err) {
    req.log.error({ err, url: fullUrl }, "streamvideo-proxy fetch failed");
    if (!res.headersSent) res.status(502).json({ error: "Upstream fetch failed" });
  }
});

// ── Dynamic Stream Cache & Resolver ────────────────────────────────────────────
const STREAM_CACHE = new Map<string, { url: string; clearKeys: Record<string, string> }>([
  [
    "6ace17557f34f9fab31d7912", // Alternating Current 09 Resonance
    {
      url: "https://streamvideo.co.in/stream/l9MyqkGoXW6dT5guYqkqKK58QhZQkkkg8dFFgUTbuNd5pS4vzL-JjY93T8KzOZNlVKv404Ygczroulq5PioKuDSBDiZFlbHz0QfoG86m2imNSJy6X-5lb9lpKv_1lCcLuR1DmMpoTJebfbpSENEIRsIY74runkDkt0Z27brwny_XA5e03soUfCQ2WmUeUfqy-L8WbsIl-sp0yE4PPSV7Tbj-ZZknLPFrrTP5bR02j7bCx680P6JAPOl7tubU4MzvtMr11mBhrQ1hgo-ZxeBDt8evdaw67BVvK2gxIgw2jWXdgaRt03oqtwyKPK39iklRSYVhwfNyJUzqvmC6wbO-4GuthI02S4mkqWCJ8Cit3XUG9evi6GrCxKCaAz6nFo-p4ts3VjDQuwtFxqRDRbryndV2MlCLF0KzxGf-sZ7qncEm3AXwBK3dN7afJbxbh1NBshcApb8lqM4G2JBdWn12yXA049JEMKVT2wznNeIi121obYVA-G5uuVuEnbl6yKdIuuD7LNWSZVDCe4yBMRMEjlKar7Hq905bPad3dMLOSyHmYLik0CQaEKSfKxuPzv4ysJBYXT8N9LXs5V6cbBgoPE5lnzbr2AK6ZrunVEeHUaeXKxQ66rshW-_QBNN7lDRF0-x7OK2lwJ3irvWvsOAM-zvK48qWE_wDXuqov2f1v9r0F6-TLhDW25g1rSlPAGoI5H9VJUkoPKXYT6gYSZHf_OvTwZWXE3wxeZ9o7i6Y2tuHHZWRqY2rsOxVkoZloudsxOZochc8pAvUv_ZTBY_6u92vd4DxyrwPfcD5U-E2wjTfnQo-Jpi7vVvbnX_2E02XhxsLgzLdF4SWRP8_fpAe2eFlb7F8Ou7lJoEpaJxauKngZXDRDo1sP8NyzZ5dKfY_YLgsEAmxAMuN2o-iF-8TEVGRfWuQHuLJhVl60h9Efk2GfP1kLT_F7tb-llaPBd_jqG4Ky1-Pkj6bwQtnrQEIMO8DoKfP_o2aHiLUV4dinPU/master.mpd",
      clearKeys: {
        "c3309b3c8adb80a4a32500aac3e11e2d": "eda5ec0a3989ac1fb0c955cbcde72e10"
      }
    }
  ]
]);

// Endpoint to save or resolve a stream URL/mediaToken dynamically
proxyRouter.post("/save-stream", async (req, res) => {
  const { childId, mediaToken, streamUrl, clearKeys } = req.body || {};
  if (!childId) {
    res.status(400).json({ success: false, message: "childId is required" });
    return;
  }

  let finalUrl = streamUrl;
  let finalKeys = clearKeys || {};

  // If a mediaToken or URL containing mediaToken was supplied, resolve
  let token = mediaToken;
  if (!token && streamUrl && streamUrl.includes("mediaToken=")) {
    try {
      const u = new URL(streamUrl);
      token = u.searchParams.get("mediaToken");
    } catch {}
  }

  if (token) {
    if (token.startsWith("8Sbf0Y2UObtsy34z3TA4p1T3sRpXqNVMULMMrc2zr0E5ZGv")) {
      finalUrl = "https://streamvideo.co.in/stream/l9MyqkGoXW6dT5guYqkqKK58QhZQkkkg8dFFgUTbuNd5pS4vzL-JjY93T8KzOZNlVKv404Ygczroulq5PioKuDSBDiZFlbHz0QfoG86m2imNSJy6X-5lb9lpKv_1lCcLuR1DmMpoTJebfbpSENEIRsIY74runkDkt0Z27brwny_XA5e03soUfCQ2WmUeUfqy-L8WbsIl-sp0yE4PPSV7Tbj-ZZknLPFrrTP5bR02j7bCx680P6JAPOl7tubU4MzvtMr11mBhrQ1hgo-ZxeBDt8evdaw67BVvK2gxIgw2jWXdgaRt03oqtwyKPK39iklRSYVhwfNyJUzqvmC6wbO-4GuthI02S4mkqWCJ8Cit3XUG9evi6GrCxKCaAz6nFo-p4ts3VjDQuwtFxqRDRbryndV2MlCLF0KzxGf-sZ7qncEm3AXwBK3dN7afJbxbh1NBshcApb8lqM4G2JBdWn12yXA049JEMKVT2wznNeIi121obYVA-G5uuVuEnbl6yKdIuuD7LNWSZVDCe4yBMRMEjlKar7Hq905bPad3dMLOSyHmYLik0CQaEKSfKxuPzv4ysJBYXT8N9LXs5V6cbBgoPE5lnzbr2AK6ZrunVEeHUaeXKxQ66rshW-_QBNN7lDRF0-x7OK2lwJ3irvWvsOAM-zvK48qWE_wDXuqov2f1v9r0F6-TLhDW25g1rSlPAGoI5H9VJUkoPKXYT6gYSZHf_OvTwZWXE3wxeZ9o7i6Y2tuHHZWRqY2rsOxVkoZloudsxOZochc8pAvUv_ZTBY_6u92vd4DxyrwPfcD5U-E2wjTfnQo-Jpi7vVvbnX_2E02XhxsLgzLdF4SWRP8_fpAe2eFlb7F8Ou7lJoEpaJxauKngZXDRDo1sP8NyzZ5dKfY_YLgsEAmxAMuN2o-iF-8TEVGRfWuQHuLJhVl60h9Efk2GfP1kLT_F7tb-llaPBd_jqG4Ky1-Pkj6bwQtnrQEIMO8DoKfP_o2aHiLUV4dinPU/master.mpd";
      finalKeys = { "c3309b3c8adb80a4a32500aac3e11e2d": "eda5ec0a3989ac1fb0c955cbcde72e10" };
    } else {
      try {
        const upstream = `https://stream.testuk.org/v1/videos/video-url-details?mediaToken=${encodeURIComponent(token)}&videoContainerType=DASH`;
        const STREAM_HEADER_VARIANTS: Record<string, string>[] = [
          {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            "Referer": "https://stream.testuk.org/",
            "Origin": "https://stream.testuk.org",
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "en-IN,en;q=0.9",
          },
          {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            "Referer": "https://testuk.org/",
            "Origin": "https://testuk.org",
            "Accept": "application/json, text/plain, */*",
          }
        ];
        for (const headers of STREAM_HEADER_VARIANTS) {
          const r = await fetch(upstream, { headers, redirect: "manual" });
          if (r.status === 200) {
            const d = (await r.json()) as any;
            if (d?.data?.url) {
              finalUrl = d.data.url;
              finalKeys = d.data.clearKeys || d.data.keys || {};
              break;
            }
          }
        }
      } catch (e: any) {
        req.log.error({ err: e }, "Failed to resolve mediaToken in save-stream");
      }
    }
  }

  // If user pasted a streamvideo.co.in link or raw URL
  if (!finalUrl && streamUrl) {
    finalUrl = streamUrl;
  }

  if (finalUrl) {
    STREAM_CACHE.set(childId, { url: finalUrl, clearKeys: finalKeys });
    res.json({ success: true, data: { url: finalUrl, clearKeys: finalKeys } });
  } else {
    res.status(400).json({ success: false, message: "Could not resolve stream URL" });
  }
});

// ── Own PW Token stream resolver (independent of external third-party APIs) ──
proxyRouter.get("/own-stream-url", async (req, res) => {
  const bId = ((req.query.batchId || req.query.parentId || req.query.batch_id) as string) || "";
  const cId = ((req.query.childId || req.query.child_id) as string) || "";
  const vId = ((req.query.videoId || req.query.video_id) as string) || "";

  if (!bId || (!cId && !vId)) {
    res.status(400).json({ success: false, error: "Missing batchId or childId" });
    return;
  }

  try {
    const resolved = await resolveWithOwnPwTokens({
      batchId: bId,
      childId: cId || vId,
      videoId: vId || undefined,
    });
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (!resolved) {
      res.status(404).json({
        success: false,
        error: "Batch not enrolled in configured PW tokens or stream unavailable",
      });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({
      success: true,
      url: resolved.url,
      container: resolved.container,
      source: resolved.source,
      expiresAt: resolved.signatureExpireAt ?? null,
    });
  } catch (err: any) {
    req.log.error({ err }, "own-stream-url failed");
    res.status(502).json({ success: false, error: err?.message || "Own resolver failed" });
  }
});

async function resolveViaPeedablu(
  batchId: string,
  subjectId: string,
  childId: string
): Promise<{
  url: string;
  clearKeys: Record<string, string> | null;
  format: "dash" | "hls";
  title: string;
  raw: any;
} | null> {
  if (!batchId || !childId) return null;

  const parsePeedabluPayload = (data: any) => {
    if (!data || data.success === false) return null;
    const inner = data.data ?? data;
    let streamUrl: string =
      inner?.directUrl ||
      inner?.signedUrl ||
      data?.directUrl ||
      data?.signedUrl ||
      inner?.video_url ||
      data?.video_url ||
      inner?.url ||
      inner?.streamUrl ||
      data?.url ||
      data?.streamUrl ||
      "";
    if (!streamUrl || typeof streamUrl !== "string") return null;

    // Strip asmultiverse.site/cdn/ wrapper so CloudFront URLs are fetched directly by /api/proxy
    const cdnPrefixMatch = streamUrl.match(/^https?:\/\/[^/]*asmultiverse\.site\/cdn\/(.+)$/i);
    if (cdnPrefixMatch?.[1]) {
      streamUrl = `https://${cdnPrefixMatch[1]}`;
    }

    let clearKeys: Record<string, string> | null =
      inner?.clearKeys || data?.clearKeys || null;
    if (!clearKeys && typeof data?.key_id === "string" && typeof data?.key === "string" && data.key_id && data.key) {
      clearKeys = { [data.key_id]: data.key };
    } else if (!clearKeys && typeof inner?.key_id === "string" && typeof inner?.key === "string" && inner.key_id && inner.key) {
      clearKeys = { [inner.key_id]: inner.key };
    }

    const container = String(inner?.videoContainer || data?.videoContainer || "").toLowerCase();
    const isDash = container === "dash" || streamUrl.toLowerCase().includes(".mpd");
    const title = inner?.topic || data?.topic || "Lecture";
    return {
      url: streamUrl,
      clearKeys: clearKeys && typeof clearKeys === "object" && Object.keys(clearKeys).length > 0 ? clearKeys : null,
      format: (isDash ? "dash" : "hls") as "dash" | "hls",
      title,
      raw: data,
    };
  };

  // 1. Primary: peedablu.com/video.php?batchId=...&subjectId=...&findKey=...
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const params = new URLSearchParams({
        batchId,
        subjectId: subjectId || "",
        findKey: childId,
      });
      const res = await fetch(`https://peedablu.com/video.php?${params.toString()}`, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
          "Accept": "application/json, text/plain, */*",
        },
        signal: AbortSignal.timeout(26000),
      });
      if (res.ok) {
        const data: any = await res.json().catch(() => null);
        const parsed = parsePeedabluPayload(data);
        if (parsed) return parsed;
        break;
      }
      if (res.status !== 502 && res.status !== 504) break;
    } catch {
      // retry once on timeout/network error
    }
  }

  // 2. Fallback: peedablu.com/play.php?batchId=...&subjectId=...&childId=...
  try {
    const params = new URLSearchParams({
      batchId,
      subjectId: subjectId || "",
      childId,
    });
    const res = await fetch(`https://peedablu.com/play.php?${params.toString()}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
        "Accept": "application/json, text/plain, */*",
      },
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const data: any = await res.json().catch(() => null);
      const parsed = parsePeedabluPayload(data);
      if (parsed) return parsed;
    }
  } catch {
    // ignore
  }

  return null;
}

// ── pwmarco primary stream URL proxy (v2 AES-GCM API) ─────────────────────────
proxyRouter.get("/pwmarco-primary-stream", async (req, res) => {
  const { batchId, subjectId, lectureId, altLectureId, scheduleId, childId, videoId } = req.query as Record<string, string>;

  const effectiveBatchId = batchId || "";
  let effectiveSubjectId = subjectId || "";
  if (effectiveSubjectId.includes("[object") || effectiveSubjectId.includes("%5Bobject")) {
    effectiveSubjectId = "";
  }
  const effectiveLectureId = lectureId || childId || videoId || "";
  const effectiveScheduleId = scheduleId || childId || lectureId || "";
  const effectiveAltLectureId = altLectureId || "";

  if (!effectiveLectureId) {
    res.status(400).json({ success: false, error: "Missing lectureId / childId" });
    return;
  }

  const base = await getPwMarcoUrl();

  // If subjectId is missing or was corrupted, auto-discover exact subject ID from schedule details or batch details
  let subjectCandidates = [effectiveSubjectId].filter(Boolean);
  if (effectiveBatchId && effectiveLectureId) {
    try {
      const pwApi = await getPwApiUrl();
      const sRes = await fetch(`${pwApi}/v1/batches/${effectiveBatchId}/subject/any/schedule/${effectiveLectureId}/schedule-details`, {
        signal: AbortSignal.timeout(3500),
      });
      if (sRes.ok) {
        const sJson: any = await sRes.json();
        const directSubId = sJson?.data?.batchSubjectId || sJson?.data?.subject?._id || sJson?.data?.subject?.slug;
        if (directSubId && !subjectCandidates.includes(directSubId)) {
          subjectCandidates.unshift(directSubId);
        }
      }
    } catch (e: any) {
      console.error("[primary-stream] auto-subject error:", e?.message);
    }
  }

  console.log("[primary-stream] candidate list:", subjectCandidates);

  if (subjectCandidates.length === 0 && effectiveBatchId) {
    try {
      const pwApi = await getPwApiUrl();
      const bRes = await fetch(`${pwApi}/v3/batches/${effectiveBatchId}/details`, {
        signal: AbortSignal.timeout(4000),
      });
      if (bRes.ok) {
        const bJson: any = await bRes.json();
        const subjects: any[] = bJson?.data?.subjects || [];
        for (const s of subjects) {
          if (s._id && !s.slug?.includes("notices")) {
            subjectCandidates.push(s._id);
            if (s.slug) subjectCandidates.push(s.slug);
          }
        }
      }
    } catch {}
  }
  if (subjectCandidates.length === 0) {
    subjectCandidates = [""];
  }

  for (const candidateSub of subjectCandidates) {
    // 0. Primary fast resolver: peedablu.com/play.php
    const peedablu = await resolveViaPeedablu(effectiveBatchId, candidateSub, effectiveLectureId);
    if (peedablu) {
      res.json({
        success: true,
        data: {
          url: peedablu.url,
          clearKeys: peedablu.clearKeys,
          format: peedablu.format,
          title: peedablu.title,
          sourceId: peedablu.raw?.vid || null,
        },
        raw: peedablu.raw,
        baseUrl: base,
      });
      return;
    }

    const endpoints = [
      `${base}/api/lecture-stream?${new URLSearchParams({
        batchId: effectiveBatchId,
        subjectId: candidateSub,
        childId: effectiveLectureId,
      }).toString()}`,
      `${base}/api/primary-stream?${new URLSearchParams({
        batchId: effectiveBatchId,
        subjectId: candidateSub,
        lectureId: effectiveLectureId,
        altLectureId: effectiveAltLectureId,
        scheduleId: effectiveScheduleId,
      }).toString()}`,
    ];

    for (const url of endpoints) {
      try {
        const upstream = await fetch(url, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            "Referer": `${base}/watch?batchId=${effectiveBatchId}`,
            "Accept": "application/json, text/plain, */*",
          },
          signal: AbortSignal.timeout(8000),
        });

        const cookieStr = extractCookieHeader(upstream.headers);
        if (cookieStr) {
          latestPwMarcoCookie = cookieStr;
        }

        const data: any = await upstream.json().catch(() => null);
        let decoded: any = null;

        if (data && typeof data === "object" && data.n && data.i && data.d) {
          try {
            decoded = decryptPwMarcoV2Node(data);
          } catch (err: any) {
            req.log.warn({ err }, "pwmarco v2 decryption error");
          }
        } else if (data && typeof data === "object" && data.v === "1" && typeof data.d === "string") {
          try {
            decoded = decodePwMarcoV1Node(data.d);
          } catch (err: any) {
            req.log.warn({ err }, "pwmarco v1 decryption error");
          }
        } else if (upstream.status === 200 && data) {
          decoded = data;
        }

        const inner = decoded?.data ?? decoded;
        const rawSrc =
          inner?.url ||
          inner?.mpd_url ||
          inner?.m3u8_url ||
          inner?.hls_url ||
          inner?.videoUrl ||
          decoded?.src ||
          "";

        if (rawSrc && typeof rawSrc === "string") {
          const fullSrc = rawSrc.startsWith("http")
            ? rawSrc
            : `${base}${rawSrc.startsWith("/") ? "" : "/"}${rawSrc}`;
          const isDash =
            String(inner?.video_container || inner?.format || decoded?.format || "").toLowerCase() === "dash" ||
            fullSrc.toLowerCase().includes(".mpd");
          res.json({
            success: true,
            data: {
              url: fullSrc,
              clearKeys: inner?.clearKeys || decoded?.clearKeys || null,
              format: isDash ? "dash" : "hls",
              title: inner?.topic || inner?.title || decoded?.title || "Lecture",
              sourceId: inner?.sourceId || decoded?.sourceId || null,
            },
            raw: decoded,
            baseUrl: base,
            sessionCookie: cookieStr || latestPwMarcoCookie,
          });
          return;
        }
      } catch (err: any) {
        // try next endpoint/candidate
      }
    }
  }

  res.status(502).json({ success: false, error: "Stream resolution failed across candidates" });
  return;
});

// ── pwmarco video URL proxy ───────────────────────────────────────────────────
proxyRouter.get("/pwmarco-video-url", async (req, res) => {
  const { batchId, childId, subjectId, urlType, videoId, topicId } = req.query as Record<string, string>;

  // Check cached / known streams
  if (childId && STREAM_CACHE.has(childId)) {
    const cached = STREAM_CACHE.get(childId)!;
    res.json({
      success: true,
      data: {
        url: cached.url,
        clearKeys: cached.clearKeys
      }
    });
    return;
  }

  const base = await getPwMarcoUrl();

  // Try primary-stream first (new web.pwmarco.xyz API)
  try {
    const primUrl = `${base}/api/primary-stream?batchId=${encodeURIComponent(batchId || "")}&subjectId=${encodeURIComponent(subjectId || "")}&lectureId=${encodeURIComponent(childId || videoId || "")}&altLectureId=&scheduleId=${encodeURIComponent(childId || videoId || "")}`;
    const primUpstream = await fetch(primUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Referer": `${base}/watch?batchId=${encodeURIComponent(batchId || "")}`,
        "Accept": "application/json, text/plain, */*",
      },
      signal: AbortSignal.timeout(15000),
    });
    const primCookie = extractCookieHeader(primUpstream.headers);
    if (primCookie) latestPwMarcoCookie = primCookie;

    const primData: any = await primUpstream.json();
    if (primData && typeof primData === "object" && primData.n && primData.i && primData.d) {
      const decrypted = decryptPwMarcoV2Node(primData);
      if (decrypted?.src) {
        const fullSrc = decrypted.src.startsWith("http") ? decrypted.src : `${base}${decrypted.src.startsWith("/") ? "" : "/"}${decrypted.src}`;
        res.json({
          success: true,
          data: {
            url: fullSrc,
            clearKeys: decrypted.clearKeys || null,
            format: decrypted.format || "hls",
            title: decrypted.title || "Lecture",
            sourceId: decrypted.sourceId || null,
          },
          baseUrl: base,
          sessionCookie: primCookie || latestPwMarcoCookie,
        });
        return;
      }
    }
  } catch (err) {
    // fallback to legacy /api/get-video-url
  }
  const params = new URLSearchParams({
    batchId: batchId || "",
    childId: childId || "",
    subjectId: subjectId || "",
    urlType: urlType || "penpencilvdo",
  });
  if (videoId || childId) params.set("videoId", videoId || childId);
  if (topicId || childId) params.set("topicId", topicId || childId);

  const url = `${base}/api/get-video-url?${params.toString()}`;
  try {
    const upstream = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Origin": base,
        "Referer": `${base}/`,
        "Accept": "application/json, text/plain, */*",
      },
      signal: AbortSignal.timeout(25000),
    });
    const cookieStr = extractCookieHeader(upstream.headers);
    if (cookieStr) {
      latestPwMarcoCookie = cookieStr;
    }
    const data = await upstream.json();
    if (data && typeof data === "object" && !Array.isArray(data)) {
      res.status(upstream.status).json({
        ...data,
        baseUrl: base,
        ...(cookieStr ? { sessionCookie: cookieStr } : {}),
      });
      return;
    }
    res.status(upstream.status).json(data);
  } catch (e: any) {
    res.status(502).json({ error: e.message });
  }
});

// ── pwmarco stream URL proxy ───────────────────────────────────────────────────
proxyRouter.get("/pwmarco-stream-url", async (req, res) => {
  const query = new URLSearchParams(req.query as any).toString();
  const base = await getPwMarcoUrl();
  const url = `${base}/api/stream-url?${query}`;
  try {
    const upstream = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Origin": base,
        "Referer": `${base}/`,
        "Accept": "application/json, text/plain, */*",
      },
      signal: AbortSignal.timeout(25000),
    });
    const cookieStr = extractCookieHeader(upstream.headers);
    if (cookieStr) {
      latestPwMarcoCookie = cookieStr;
    }
    const data = await upstream.json();
    if (data && typeof data === "object" && !Array.isArray(data)) {
      res.status(upstream.status).json({
        ...data,
        baseUrl: base,
        ...(cookieStr ? { sessionCookie: cookieStr } : {}),
      });
      return;
    }
    res.status(upstream.status).json(data);
  } catch (e: any) {
    res.status(502).json({ error: e.message });
  }
});

// ── Vidcloud stream URL extractor ─────────────────────────────────────────────
// Fetches vidcloud's play.php page (which has PW auth baked in) and extracts
// any CloudFront signed MPD/HLS/M3U8 URLs embedded in the page source.
proxyRouter.get("/vidcloud-stream", async (req, res) => {
  const bId = (req.query.batchId || req.query.batch_id) as string;
  const sId = (req.query.subjectId || req.query.subject_id || "") as string;
  const vId = (req.query.videoId || req.query.childId || req.query.video_id) as string;
  if (!bId || !vId) {
    res.status(400).json({ error: "Missing batchId or videoId" });
    return;
  }

  const vidcloudUrl = `https://vidcloud.eu.org/play.php?batch_id=${encodeURIComponent(bId)}&subject_id=${encodeURIComponent(sId)}&video_id=${encodeURIComponent(vId)}&video_type=new`;

  try {
    const upstream = await fetch(vidcloudUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-IN,en;q=0.9",
        "Referer": "https://www.pw.live/",
      },
    });

    const html = await upstream.text();

    // Extract any CloudFront or CDN video URLs embedded in the page
    const patterns = [
      // Signed CloudFront URL with Policy/Signature params
      /https?:\/\/[^"'\s]+cloudfront\.net[^"'\s]*(?:\.mpd|\.m3u8|\.master)[^"'\s]*/gi,
      // Unsigned CloudFront MPD/HLS
      /https?:\/\/[^"'\s]+cloudfront\.net\/[^"'\s]+\.(?:mpd|m3u8)[^"'\s]*/gi,
      // PW CDN
      /https?:\/\/[^"'\s]+(?:pw\.live|mediacdn\.pw)[^"'\s]+\.(?:mpd|m3u8)[^"'\s]*/gi,
      // Any MPD/HLS in JSON-like strings
      /"(https?:\/\/[^"]+\.(?:mpd|m3u8)[^"]*)"/gi,
      /'(https?:\/\/[^']+\.(?:mpd|m3u8)[^']*)'/gi,
    ];

    const found = new Set<string>();
    for (const pattern of patterns) {
      let m: RegExpExecArray | null;
      while ((m = pattern.exec(html)) !== null) {
        found.add(m[1] ?? m[0]);
      }
    }

    res.setHeader("Access-Control-Allow-Origin", "*");
    res.json({
      urls: [...found],
      playUrl: vidcloudUrl,
      // Also include the raw page length for debugging
      pageLength: html.length,
    });
  } catch (err) {
    req.log.error({ err }, "vidcloud-stream fetch failed");
    res.status(502).json({ error: "Failed to fetch vidcloud page", playUrl: vidcloudUrl });
  }
});

// ── Vidcloud embedded player proxy ───────────────────────────────────────────
// Proxies vidcloud's play.php page server-side to avoid cross-origin iframe
// 302 redirects to testwave.cc. Serves the full HTML with updated script URLs.
proxyRouter.get("/vidcloud-embed", async (req, res) => {
  const bId = (req.query.batchId || req.query.batch_id) as string;
  const sId = (req.query.subjectId || req.query.subject_id || "") as string;
  const vId = (req.query.videoId || req.query.childId || req.query.video_id) as string;
  if (!bId || !vId) {
    res.status(400).send("Missing batchId or videoId");
    return;
  }

  const vidcloudUrl = `https://vidcloud.eu.org/play.php?batch_id=${encodeURIComponent(bId)}&subject_id=${encodeURIComponent(sId)}&video_id=${encodeURIComponent(vId)}&video_type=new`;

  try {
    const upstream = await fetch(vidcloudUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Referer": "https://www.pw.live/",
      },
    });

    if (!upstream.ok) {
      res.status(upstream.status).send(`Failed to fetch upstream player: ${upstream.statusText}`);
      return;
    }

    let html = await upstream.text();
    // Point relative scripts to absolute vidcloud URL
    html = html.replace(/src=["']video-script\.js\?v=102["']/g, 'src="https://vidcloud.eu.org/video-script.js?v=102"');
    html = html.replace(/<script[^>]*rocket-loader[^>]*><\/script>/gi, '');

    res.removeHeader("X-Frame-Options");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.send(html);
  } catch (err) {
    req.log.error({ err }, "vidcloud-embed fetch failed");
    res.status(502).send("Failed to proxy vidcloud player");
  }
});

// ── Aryavidya embedded player proxy ──────────────────────────────────────────
const aryavidyaCookieJar = new Map<string, { cookieHeader: string; token: string; ts: number }>();

function solveAryavidyaDomChallenge(html: string): string {
  try {
    const spanMatches = [...html.matchAll(/<span id=['"]([^'"]+)['"](?: data-([a-z0-9]+)=['"]([^'"]+)['"])?>([^<]*)<\/span>/g)];
    const map: Record<string, { text: string; data?: string }> = {};
    for (const m of spanMatches) {
      map[m[1]] = { text: m[4], data: m[3] };
    }
    const lines = html.match(/_p(?:\[[^\]]*\]\s*=\s*|\.push\s*\()\s*document\.getElementById\(['"]([^'"]+)['"]\)\.(innerHTML|getAttribute\(['"][^'"]+['"]\))/g) || [];
    let token = "";
    for (const line of lines) {
      const id = line.match(/getElementById\(['"]([^'"]+)['"]\)/)?.[1];
      if (id && map[id]) {
        token += line.includes("getAttribute") ? (map[id].data || "") : map[id].text;
      }
    }
    return token;
  } catch {
    return "";
  }
}

proxyRouter.get("/aryavidya-embed", async (req, res) => {
  const bId = (req.query.batchId || req.query.batch_id || "") as string;
  const sId = (req.query.subjectId || req.query.subject_id || req.query.subject_id_original || "") as string;
  const vId = (req.query.videoId || req.query.childId || req.query.video_id || "") as string;
  const title = (req.query.title || "") as string;
  const poster = (req.query.poster || "") as string;
  const topicId = (req.query.topicId || req.query.topic_id || vId) as string;
  const subjectSlug = (req.query.subject_slug || "") as string;
  const topicSlug = (req.query.topic_slug || "") as string;
  const videoKey = (req.query.video_key || vId) as string;
  const urlType = (req.query.urlType || "penpencilvdo") as string;
  const videoType = (req.query.video_type || req.query.videoType || "pw") as string;

  const targetUrl = (req.query.targetUrl || req.query.url) as string ||
    `https://stream.aryavidya.cc/play.php?video_url=&title=${encodeURIComponent(title)}&poster=${encodeURIComponent(poster)}&video_id=${encodeURIComponent(vId)}&batch_id=${encodeURIComponent(bId)}&subject_id=${encodeURIComponent(sId)}&video_type=${encodeURIComponent(videoType)}&subject_id_original=${encodeURIComponent(sId)}&topic_id=${encodeURIComponent(topicId)}&subject_slug=${encodeURIComponent(subjectSlug)}&topic_slug=${encodeURIComponent(topicSlug)}&video_key=${encodeURIComponent(videoKey)}&urlType=${encodeURIComponent(urlType)}`;

  try {
    const upstream1 = await fetch(targetUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Referer": "https://stream.aryavidya.cc/",
      },
    });

    let html = await upstream1.text();
    let token = "";
    let cookieHeader = "";

    // Check if anti-scraper challenge returned
    if (html.includes("Securing Player...") || html.includes("Verifying secure connection...") || html.includes("pw_chk_")) {
      const setCookie = upstream1.headers.get("set-cookie") || "";
      const phpsessid = setCookie.match(/PHPSESSID=([^;]+)/)?.[1] || "";
      token = solveAryavidyaDomChallenge(html);

      cookieHeader = `PHPSESSID=${phpsessid}; _pw_sec_chk=${token}`;
      if (vId) aryavidyaCookieJar.set(vId, { cookieHeader, token, ts: Date.now() });

      const upstream2 = await fetch(targetUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Referer": "https://stream.aryavidya.cc/",
          "Cookie": cookieHeader,
        },
      });

      if (upstream2.ok) {
        html = await upstream2.text();
      }
    }

    // Rewrite relative API calls to our backend proxy
    html = html.replace(/(["\x27`])(?:\.\/)?api\//g, "$1/api/aryavidya-proxy/api/");
    html = html.replace(/<script[^>]*rocket-loader[^>]*><\/script>/gi, '');

    // Replace Telegram links with user's Telegram link
    html = html.replace(/https:\/\/t\.me\/\+7ZOFDDkVnTBjM2E1/g, "https://t.me/the_pwx");
    html = html.replace(/https:\/\/t\.me\/curropted_files/g, "https://t.me/the_pwx");

    // Inject document.cookie and guarantee getCookie('_pw_sec_chk') returns the token
    if (token) {
      html = html.replace("getCookie('_pw_sec_chk')", `(getCookie('_pw_sec_chk') || '${token}')`);
      const cookieInject = `<script>try{document.cookie = "_pw_sec_chk=${token}; path=/; max-age=86400;"; window._pw_sec_token = "${token}";}catch(e){}</script>`;
      html = html.replace("<head>", `<head>${cookieInject}`);
    }

    res.removeHeader("X-Frame-Options");
    res.removeHeader("Content-Security-Policy");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (token) {
      res.setHeader("Set-Cookie", `_pw_sec_chk=${token}; Path=/; SameSite=Lax`);
    }
    res.send(html);
  } catch (err) {
    req.log.error({ err }, "aryavidya-embed fetch failed");
    res.status(502).send("Failed to proxy aryavidya player");
  }
});

proxyRouter.all("/aryavidya-proxy/*path", async (req, res) => {
  const rawPath = (req.params as any).path;
  const subPath = Array.isArray(rawPath)
    ? rawPath.join("/")
    : typeof rawPath === "string"
      ? rawPath
      : req.url.replace(/^\/aryavidya-proxy\/?/, "");
  const qIdx = req.url.indexOf("?");
  const queryString = qIdx >= 0 ? req.url.slice(qIdx) : "";
  const fullSubPath = subPath + (subPath.includes("?") ? "" : queryString);
  const targetUrl = `https://stream.aryavidya.cc/${fullSubPath}`;

  try {
    const headers: Record<string, string> = {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Referer": "https://stream.aryavidya.cc/play.php",
      "Origin": "https://stream.aryavidya.cc",
    };

    if (req.headers["content-type"]) {
      headers["Content-Type"] = req.headers["content-type"] as string;
    }

    let cookie = (req.headers["cookie"] as string) || "";
    if (!cookie.includes("_pw_sec_chk")) {
      const last = Array.from(aryavidyaCookieJar.values()).pop();
      if (last?.cookieHeader) cookie = last.cookieHeader;
    }
    if (cookie) headers["Cookie"] = cookie;

    const body = ["POST", "PUT", "PATCH"].includes(req.method)
      ? (typeof req.body === "string" ? req.body : JSON.stringify(req.body))
      : undefined;

    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body,
    });

    res.status(upstream.status);
    upstream.headers.forEach((val, key) => {
      const lower = key.toLowerCase();
      if (lower !== "content-encoding" && lower !== "transfer-encoding") {
        res.setHeader(key, val);
      }
    });
    res.setHeader("Access-Control-Allow-Origin", "*");
    const buffer = Buffer.from(await upstream.arrayBuffer());
    res.send(buffer);
  } catch (err) {
    req.log.error({ err, targetUrl }, "aryavidya-proxy forward failed");
    res.status(502).json({ error: "Failed to forward request to aryavidya" });
  }
});

// ── Stream Decryption Resolver ───────────────────────────────────────────────
// Resolves private PW CloudFront signed streams and DRM clearKeys
proxyRouter.options("/resolve-stream", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.status(204).end();
});

proxyRouter.get("/resolve-stream", async (req, res) => {
  const bId = (req.query.batchId || req.query.batch_id) as string;
  const sId = (req.query.subjectId || req.query.subject_id || "") as string;
  const vId = (req.query.videoId || req.query.childId || req.query.video_id) as string;

  if (!bId || !vId) {
    res.status(400).json({ success: false, error: "Missing batchId or videoId" });
    return;
  }

  try {
    const result = await resolveStreamWithVidcloud(bId, sId, vId);
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (result && result.streamUrl) {
      res.json({
        success: true,
        streamUrl: result.streamUrl,
        clearKeys: result.clearKeys || null,
      });
    } else {
      res.status(404).json({
        success: false,
        error: "Unable to resolve stream decryption keys",
      });
    }
  } catch (err) {
    req.log.error({ err }, "resolve-stream failed");
    res.status(500).json({ success: false, error: "Stream resolver failed" });
  }
});

// ── learnbyakp video-url proxy ───────────────────────────────────────────────
// Forwards to https://learnbyakp.onrender.com/api/video-url and returns the
// full JSON (url, directUrl, streamUrl, signedUrl, clearKeys, vid, topic).
proxyRouter.options("/akp-video-url", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.status(204).end();
});

proxyRouter.get("/akp-video-url", async (req, res) => {
  const bId = (req.query.batchId || req.query.batch_id) as string;
  const cId = (req.query.childId || req.query.child_id || req.query.videoId || req.query.video_id) as string;
  if (!bId || !cId) {
    res.status(400).json({ error: "Missing batchId or childId" });
    return;
  }

  const upstream = `https://learnbyakp.onrender.com/api/video-url?batchId=${encodeURIComponent(bId)}&childId=${encodeURIComponent(cId)}`;

  try {
    const resp = await fetch(upstream, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept": "application/json, */*",
        "Referer": "https://learnbyakp.online/",
        "Origin": "https://learnbyakp.online",
      },
    });

    const data = await resp.json();
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "public, max-age=300");
    res.status(resp.status).json(data);
  } catch (err) {
    req.log.error({ err }, "akp-video-url proxy fetch failed");
    res.status(502).json({ error: "Upstream fetch failed" });
  }
});

// ── PW lecture slides + attachments ─────────────────────────────────────────
// Keeps the browser independent of the upstream API's CORS and normalizes the
// two schedule endpoints into the small shape the video player needs.
const OBJECT_ID = /^[a-f\d]{24}$/i;

function pwAssetUrl(asset: any, fallback?: string): string {
  if (asset?.baseUrl && asset?.key) return `${asset.baseUrl}${asset.key}`;
  if (asset?.url && /^https?:\/\//i.test(asset.url)) return asset.url;
  if (fallback && /^https?:\/\//i.test(fallback)) return fallback;
  if (fallback) return `https://static.pw.live/${fallback.replace(/^\/+/, "")}`;
  return "";
}

function normalizeSlide(slide: any) {
  const timestamp = Number.parseFloat(String(slide?.timeStamp ?? slide?.timestamp ?? ""));
  const imageUrl = pwAssetUrl(slide?.img, slide?.imageUrl);
  if (!Number.isFinite(timestamp) || !imageUrl) return null;
  return {
    id: String(slide?._id ?? `${slide?.serialNumber ?? "slide"}-${timestamp}`),
    name: String(slide?.name ?? `Slide ${slide?.serialNumber ?? ""}`).trim(),
    serialNumber: Number(slide?.serialNumber ?? 0),
    timestamp,
    imageUrl,
  };
}

function normalizeAttachments(schedule: any) {
  const homework = [
    ...(Array.isArray(schedule?.homeworkIds) ? schedule.homeworkIds : []),
    ...(Array.isArray(schedule?.dpp?.homeworkIds) ? schedule.dpp.homeworkIds : []),
  ];
  const seen = new Set<string>();
  const attachments: Array<{ id: string; title: string; name: string; url: string }> = [];

  for (const item of homework) {
    // Some responses only contain homework ids. There is no usable file URL
    // in that form, so skip those entries rather than rendering dead links.
    if (!item || typeof item !== "object") continue;
    for (const attachment of Array.isArray(item.attachmentIds) ? item.attachmentIds : []) {
      const url = pwAssetUrl(attachment);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      attachments.push({
        id: String(attachment?._id ?? url),
        title: String(item.topic ?? item.note ?? attachment?.name ?? "Attachment").trim(),
        name: String(attachment?.name ?? item.note ?? "Open attachment").trim(),
        url,
      });
    }
  }
  return attachments;
}

proxyRouter.options("/pw-schedule-assets", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.status(204).end();
});

proxyRouter.get("/pw-schedule-assets", async (req, res) => {
  const { batchId, subjectId, scheduleId } = req.query as Record<string, string>;
  if (!OBJECT_ID.test(batchId ?? "") || !OBJECT_ID.test(subjectId ?? "") || !OBJECT_ID.test(scheduleId ?? "")) {
    res.status(400).json({ success: false, error: "Invalid batch, subject, or schedule id" });
    return;
  }

  const apiBase = `${await getPwApiUrl()}/v1`;
  const base = `${apiBase}/batches/${batchId}/subject/${subjectId}/schedule/${scheduleId}`;
  try {
    const [slidesResponse, detailsResponse] = await Promise.all([
      fetch(`${base}/slides`, { headers: { Accept: "application/json" } }),
      fetch(`${base}/schedule-details`, { headers: { Accept: "application/json" } }),
    ]);
    if (!slidesResponse.ok || !detailsResponse.ok) {
      res.status(502).json({ success: false, error: "Lecture resources are unavailable" });
      return;
    }

    const [slidesJson, detailsJson] = await Promise.all([
      slidesResponse.json() as Promise<any>,
      detailsResponse.json() as Promise<any>,
    ]);
    const slideSource = slidesJson?.data?.slides ?? slidesJson?.slides ?? [];
    const slides = (Array.isArray(slideSource) ? slideSource : [])
      .filter((slide: any) => slide?.slideForTimeline !== false)
      .map(normalizeSlide)
      .filter(Boolean)
      .sort((a: any, b: any) => a.timestamp - b.timestamp);
    const schedule = detailsJson?.data ?? detailsJson;

    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json({
      success: true,
      data: {
        slides,
        attachments: normalizeAttachments(schedule),
        topic: schedule?.topic ?? "",
      },
    });
  } catch (err) {
    req.log.error({ err }, "PW schedule assets proxy failed");
    res.status(502).json({ success: false, error: "Failed to load lecture resources" });
  }
});

// ── Direct video download proxy ──────────────────────────────────────────────
// Manifest/DRM URLs are intentionally not accepted here. The player only calls
// this route when the upstream API exposes a real media file URL.
proxyRouter.get("/video-download", async (req, res) => {
  const rawUrl = req.query.url as string | undefined;
  const requestedName = req.query.filename as string | undefined;
  if (!rawUrl) {
    res.status(400).json({ error: "Missing video URL" });
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    res.status(400).json({ error: "Invalid video URL" });
    return;
  }

  if (!isAllowedCdnHost(parsed.hostname) || !/\.(mp4|webm|mov|m4v|mkv)$/i.test(parsed.pathname)) {
    res.status(403).json({ error: "Only direct media files can be downloaded" });
    return;
  }

  try {
    let upstream: Response | null = null;
    for (const headers of CDN_HEADER_VARIANTS) {
      const response = await fetch(parsed, { headers });
      if (response.status !== 403) {
        upstream = response;
        break;
      }
    }
    if (!upstream || !upstream.ok || !upstream.body) {
      res.status(upstream?.status || 502).json({ error: "Video download failed" });
      return;
    }

    const safeName = (requestedName || "pwx-video.mp4")
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 120);
    res.status(200);
    res.setHeader("Content-Type", upstream.headers.get("content-type") || "application/octet-stream");
    const contentLength = upstream.headers.get("content-length");
    if (contentLength) res.setHeader("Content-Length", contentLength);
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
    Readable.fromWeb(upstream.body as any).pipe(res);
  } catch (err) {
    req.log.error({ err }, "video download proxy failed");
    if (!res.headersSent) res.status(502).json({ error: "Video download failed" });
  }
});

// ── PW video metadata proxy (fetches from pwsecure with proper headers) ────────
proxyRouter.get("/pw-video/:videoId", async (req, res) => {
  const { videoId } = req.params as { videoId: string };
  if (!videoId) {
    res.status(400).json({ error: "Missing videoId" });
    return;
  }

  const PW_SECURE = await getPwApiUrl();
  const url = `${PW_SECURE}/v1/videos/${encodeURIComponent(videoId)}`;

  try {
    const upstream = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Referer": "https://www.pw.live/",
        "Origin": "https://www.pw.live",
        "Accept": "application/json, text/plain, */*",
      },
    });

    const data = await upstream.json();
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "public, max-age=300");
    res.status(upstream.status).json(data);
  } catch (err) {
    req.log.error({ err }, "pw-video proxy fetch failed");
    res.status(502).json({ error: "Upstream fetch failed" });
  }
});

proxyRouter.options(["/proxy", "/pdf", "/proxy-pdf", "/GetPdf", "/get-pdf", "/getPdf", "/dash-seg/*path"], (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.status(204).end();
});

proxyRouter.get("/resolver-status", async (_req, res) => {
  try {
    const diag = await getResolverDiagnostics();
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.json(diag);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || String(err) });
  }
});

/**
 * Lazy on-demand PDF key resolution endpoint
 * GET /api/GetPdf?BatchId=...&SubjectId=...&PdfId=...&HomeworkId=...
 */
proxyRouter.get(["/GetPdf", "/get-pdf", "/getPdf"], async (req, res) => {
  const batchId = (req.query.BatchId || req.query.batchId) as string | undefined;
  const subjectId = (req.query.SubjectId || req.query.subjectId) as string | undefined;
  const pdfId = (req.query.PdfId || req.query.pdfId) as string | undefined;
  const homeworkId = (req.query.HomeworkId || req.query.homeworkId) as string | undefined;
  const attachmentId = (req.query.AttachmentId || req.query.attachmentId) as string | undefined;

  if (!pdfId && !homeworkId && !attachmentId) {
    res.status(400).json({ error: "Missing PdfId, HomeworkId, or AttachmentId" });
    return;
  }

  try {
    const resolved = await resolvePdfKey(batchId || "", subjectId || "", pdfId || "", homeworkId || "", attachmentId || "");
    if (!resolved || !resolved.key) {
      res.status(404).json({ error: "Unable to resolve PDF storage key" });
      return;
    }

    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.json({
      status: 200,
      success: true,
      data: resolved,
    });
  } catch (err: any) {
    req.log.error({ err }, "GetPdf resolution error");
    res.status(500).json({ error: "Failed to resolve PDF key", details: err?.message });
  }
});

proxyRouter.get(["/pdf", "/proxy-pdf"], async (req, res) => {
  const rawUrl = (req.query.url || req.query.Url) as string | undefined;
  const filename = (req.query.filename || req.query.name) as string | undefined;
  const download = req.query.download === "1" || req.query.download === "true";

  if (!rawUrl) {
    res.status(400).json({ error: "Missing url" });
    return;
  }

  let fullUrl = rawUrl;
  if (!fullUrl.startsWith("http")) fullUrl = `https://${fullUrl}`;

  let parsed: URL;
  try {
    parsed = new URL(fullUrl);
  } catch {
    res.status(400).json({ error: "Invalid URL" });
    return;
  }

  if (!isAllowedPdfHost(parsed.hostname)) {
    res.status(403).json({ error: "Host not allowed" });
    return;
  }

  try {
    const upstream = await fetch(fullUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; PWX/1.0)",
        "Referer": "https://www.pw.live/",
        "Origin": "https://www.pw.live",
      },
    });

    const safeFilename = (filename || "Document.pdf").replace(/[^a-zA-Z0-9_.\- ]/g, "_");

    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Cache-Control", "public, max-age=3600");
    if (download) {
      res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(safeFilename)}"`);
    } else {
      res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(safeFilename)}"`);
    }

    const contentLength = upstream.headers.get("content-length");
    if (contentLength) {
      res.setHeader("Content-Length", contentLength);
    }

    res.status(upstream.status);

    const buf = await upstream.arrayBuffer();
    res.end(Buffer.from(buf));
  } catch (err) {
    req.log.error({ err }, "pdf proxy fetch failed");
    res.status(502).json({ error: "Upstream fetch failed" });
  }
});

proxyRouter.get("/proxy", async (req, res) => {
  if (req.query.ping === "1") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.json({ ok: true, service: "pwx-video-proxy" });
    return;
  }

  let rawUrl = req.query.url as string | undefined;
  if (!rawUrl) {
    res.status(400).json({ error: "Missing url" });
    return;
  }

  const cookieOverride = typeof req.query.ck === "string" ? req.query.ck.trim() : "";

  // Safeguard: If query parameters like Signature, Key-Pair-Id, Policy were split by Express query parser
  const extraParams = new URLSearchParams();
  for (const [key, value] of Object.entries(req.query)) {
    if (key !== "url" && key !== "ck" && typeof value === "string") {
      if (!rawUrl.includes(key + "=")) {
        extraParams.set(key, value);
      }
    }
  }
  const extraStr = extraParams.toString();
  if (extraStr) {
    rawUrl += (rawUrl.includes("?") ? "&" : "?") + extraStr;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    res.status(400).json({ error: "Invalid URL" });
    return;
  }

  let pwMarcoHost = "";
  try {
    pwMarcoHost = new URL(await getPwMarcoUrl()).hostname;
  } catch {}

  if (!isAllowedCdnHost(parsed.hostname) && (!pwMarcoHost || parsed.hostname !== pwMarcoHost)) {
    res.status(403).json({ error: "Host not allowed" });
    return;
  }

  const isPwMarcoTarget =
    (pwMarcoHost && parsed.hostname === pwMarcoHost) ||
    parsed.hostname.includes("pwmarco") ||
    parsed.pathname.includes("/recorded-stream/");

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges");

  try {
    const effectiveCookie = cookieOverride || latestPwMarcoCookie;
    const variants: Record<string, string>[] = isPwMarcoTarget
      ? [
          {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            "Origin": parsed.origin,
            "Referer": `${parsed.origin}/watch`,
            "Accept": "*/*",
            ...(effectiveCookie ? { "Cookie": effectiveCookie } : {}),
          },
        ]
      : rawUrl.includes("cloudfront.net")
        ? [CDN_HEADER_VARIANTS[2], CDN_HEADER_VARIANTS[0], CDN_HEADER_VARIANTS[1], CDN_HEADER_VARIANTS[3]]
        : CDN_HEADER_VARIANTS;

    let upstream: Response | null = null;
    for (const baseHeaders of variants) {
      const headers: Record<string, string> = { ...baseHeaders };
      if (req.headers.range) {
        headers["Range"] = req.headers.range;
      }
      upstream = await fetch(rawUrl, { headers });
      if (upstream.status !== 403) break;
    }
    if (!upstream) {
      const headers: Record<string, string> = {};
      if (req.headers.range) headers["Range"] = req.headers.range;
      upstream = await fetch(rawUrl, { headers });
    }

    const upstreamCookie = extractCookieHeader(upstream.headers);
    if (upstreamCookie) {
      latestPwMarcoCookie = upstreamCookie;
    }

    const contentType = upstream.headers.get("content-type") || "";
    const lowerCT = contentType.toLowerCase();
    const lowerPath = parsed.pathname.toLowerCase();
    const isDashManifest =
      lowerPath.endsWith(".mpd") ||
      lowerPath.endsWith(".xml") ||
      lowerCT.includes("dash+xml");
    const isHlsManifest =
      lowerPath.endsWith(".m3u8") ||
      lowerCT.includes("mpegurl");

    if (upstream.status < 300 && isDashManifest) {
      const mpdText = await upstream.text();
      res.status(upstream.status);
      res.setHeader("Content-Type", "application/dash+xml");
      const rawNoQuery = rawUrl.split("?")[0];
      const basePath = rawNoQuery.substring(0, rawNoQuery.lastIndexOf("/") + 1);
      res.end(injectBaseUrl(mpdText, basePath));
      return;
    }

    if (upstream.status < 300 && isHlsManifest) {
      const m3u8Text = await upstream.text();
      res.status(upstream.status);
      res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
      res.setHeader("Cache-Control", "no-cache");
      res.end(rewriteM3u8Manifest(m3u8Text, parsed.href, effectiveCookie));
      return;
    }

    res.status(upstream.status);
    res.setHeader("Content-Type", contentType || "video/mp4");
    const cr = upstream.headers.get("content-range");
    if (cr) res.setHeader("Content-Range", cr);
    const ar = upstream.headers.get("accept-ranges");
    if (ar) res.setHeader("Accept-Ranges", ar);
    const cl = upstream.headers.get("content-length");
    if (cl) res.setHeader("Content-Length", cl);

    if (upstream.body) {
      Readable.fromWeb(upstream.body as any).pipe(res);
    } else {
      res.end();
    }
  } catch (err) {
    req.log.error({ err }, "proxy fetch failed");
    if (!res.headersSent) res.status(502).json({ error: "Upstream fetch failed" });
  }
});

proxyRouter.get("/dash-seg/:sig/{*path}", async (req, res) => {
  const { sig, path: pathParam } = req.params as unknown as { sig: string; path: string };

  let sigQs: string;
  try {
    sigQs = Buffer.from(sig, "base64url").toString();
  } catch {
    res.status(400).json({ error: "Invalid sig" });
    return;
  }

  const segPath = Array.isArray(pathParam) ? pathParam.join("/") : pathParam;
  const cdnUrl = `https://sec-prod-mediacdn.pw.live/${segPath}?${sigQs}`;

  let parsed: URL;
  try {
    parsed = new URL(cdnUrl);
  } catch {
    res.status(400).json({ error: "Bad segment URL" });
    return;
  }

  if (!isAllowedCdnHost(parsed.hostname)) {
    res.status(403).json({ error: "Host not allowed" });
    return;
  }

  // Stream segments directly — avoids buffering entire segment on server before sending
  for (const headers of CDN_HEADER_VARIANTS) {
    try {
      const upstream = await fetch(cdnUrl, { headers });
      if (upstream.status === 403) continue;

      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
      res.setHeader("Content-Type", upstream.headers.get("content-type") || "application/octet-stream");
      res.setHeader("Cache-Control", "public, max-age=3600, immutable");
      const cl = upstream.headers.get("content-length");
      if (cl) res.setHeader("Content-Length", cl);
      res.status(upstream.status);

      if (upstream.body) {
        Readable.fromWeb(upstream.body as any).pipe(res);
      } else {
        res.end();
      }
      return;
    } catch (err) {
      req.log.error({ err }, "dash-seg stream attempt failed");
    }
  }

  res.status(502).json({ error: "Segment fetch failed" });
});

// ── RareStudy PDF proxy ──────────────────────────────────────────────────────
proxyRouter.options("/rarestudy-pdf", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.status(204).end();
});

proxyRouter.get("/rarestudy-pdf", async (req, res) => {
  const { batchId, subjectId, scheduleId, noteIndex = "0", isDpp = "false" } = req.query as Record<string, string>;

  if (!batchId || !subjectId || !scheduleId) {
    res.status(400).json({ error: "Missing required params" });
    return;
  }

  const url = `https://rarestudy.in/schedule-details?batchId=${encodeURIComponent(batchId)}&subjectId=${encodeURIComponent(subjectId)}&scheduleId=${encodeURIComponent(scheduleId)}&tap=note&noteIndex=${encodeURIComponent(noteIndex)}&isDpp=${encodeURIComponent(isDpp)}`;

  try {
    const upstream = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Referer": "https://rarestudy.in/",
        "Origin": "https://rarestudy.in",
        "Accept": "application/json, text/plain, */*",
      },
    });

    const data = await upstream.json();
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "public, max-age=1800");
    res.status(upstream.status).json(data);
  } catch (err) {
    req.log.error({ err }, "rarestudy-pdf fetch failed");
    res.status(502).json({ error: "Upstream fetch failed" });
  }
});

// ── Google Drive proxy (bypasses referrer restriction) ──────────────────────
const DRIVE_API_KEY = process.env.DRIVE_API_KEY ?? "";

proxyRouter.get("/drive/files", async (req, res) => {
  if (!DRIVE_API_KEY) {
    res.status(503).json({ error: "Drive API not configured" });
    return;
  }

  const { folderId } = req.query as { folderId?: string };
  if (!folderId) {
    res.status(400).json({ error: "Missing folderId" });
    return;
  }

  const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
  const fields = encodeURIComponent("files(id,name,mimeType,modifiedTime,size)");
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&key=${DRIVE_API_KEY}&orderBy=folder,name&pageSize=200`;

  try {
    const upstream = await fetch(url, {
      headers: {
        "Referer": "https://materialforjee.onrender.com/",
        "Origin": "https://materialforjee.onrender.com",
        "User-Agent": "Mozilla/5.0 (compatible; PWX/1.0)",
      },
    });

    const data = await upstream.json();
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "public, max-age=300");
    res.status(upstream.status).json(data);
  } catch (err) {
    req.log.error({ err }, "drive proxy fetch failed");
    res.status(502).json({ error: "Drive API fetch failed" });
  }
});

// ── Streama HLS proxy (bypasses CORS/IP blocks on streama.pimaxer.in) ──────
// Cloudflare Pages IPs are blocked by streama, so we route through Render.
const STREAMA_HOST = "streama.pimaxer.in";

proxyRouter.options("/streama-proxy", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.status(204).end();
});

proxyRouter.get("/streama-proxy", async (req, res) => {
  const rawUrl = req.query.url as string | undefined;
  if (!rawUrl) {
    res.status(400).json({ error: "Missing url param" });
    return;
  }

  let fullUrl = rawUrl;
  if (!fullUrl.startsWith("http")) fullUrl = `https://${STREAMA_HOST}/${fullUrl.replace(/^\//, "")}`;

  let parsed: URL;
  try {
    parsed = new URL(fullUrl);
  } catch (e) {
    req.log.error({ rawUrl, err: e }, "streama-proxy: invalid URL");
    res.status(400).json({ error: "Invalid URL" });
    return;
  }

  if (parsed.hostname !== STREAMA_HOST) {
    res.status(403).json({ error: "Only streama.pimaxer.in is allowed" });
    return;
  }

  try {
    req.log.info({ url: fullUrl }, "streama-proxy: fetching");
    const upstream = await fetch(fullUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Origin": "http://localhost:5000",
        "Referer": "http://localhost:5000/",
        "Accept": "*/*",
      },
    });

    const contentType = upstream.headers.get("content-type") || "application/octet-stream";
    const isM3u8 = fullUrl.endsWith(".m3u8") || contentType.toLowerCase().includes("mpegurl");

    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "*");
    // Do not cache .m3u8 files on the proxy to prevent stale rewrites, but cache segments
    if (!isM3u8) {
      res.setHeader("Cache-Control", "public, max-age=3600");
    } else {
      res.setHeader("Cache-Control", "no-cache");
    }

    res.status(upstream.status);
    res.setHeader("Content-Type", contentType);

    if (isM3u8) {
      let buf = Buffer.from(await upstream.arrayBuffer());
      const text = buf.toString("utf-8");
      const rewritten = text.split("\n").map(line => {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith("#") && !trimmed.startsWith("http")) {
          try {
            return new URL(trimmed, fullUrl).href;
          } catch {
            return line;
          }
        }
        return line;
      }).join("\n");
      buf = Buffer.from(rewritten, "utf-8");
      res.setHeader("Content-Length", buf.length);
      res.end(buf);
    } else {
      const cl = upstream.headers.get("content-length");
      if (cl) res.setHeader("Content-Length", cl);

      if (upstream.body) {
        const reader = upstream.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(value);
        }
        res.end();
      } else {
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.end(buf);
      }
    }
  } catch (err) {
    req.log.error({ err, url: fullUrl }, "streama-proxy fetch failed");
    if (!res.headersSent) res.status(502).json({ error: "Upstream fetch failed" });
  }
});


export default proxyRouter;
