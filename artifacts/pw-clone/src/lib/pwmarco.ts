export function decodeBase64Url(e: string): Uint8Array {
  const normalized = e.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((e.length + 3) % 4);
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Decrypts web.pwmarco.xyz v2 primary-stream encrypted responses: { n: string, i: string, d: string }
 * Algorithm:
 * - Key: SHA-256(decodeBase64Url(n) + "pwm-env-7c1e")
 * - Cipher: AES-GCM-128 with IV = decodeBase64Url(i)
 * - Decrypts decodeBase64Url(d) -> UTF-8 JSON
 */
export async function decryptPwMarcoV2(e: { n?: string; i?: string; d?: string }): Promise<any> {
  try {
    if (!e?.n || !e?.i || !e?.d) return null;
    const t = decodeBase64Url(e.n);
    const salt = new TextEncoder().encode("pwm-env-7c1e");
    const arr = new Uint8Array(t.length + salt.length);
    arr.set(t, 0);
    arr.set(salt, t.length);

    const keyHash = await crypto.subtle.digest("SHA-256", arr as any);
    const cryptoKey = await crypto.subtle.importKey("raw", keyHash, "AES-GCM", false, ["decrypt"]);
    const iv = decodeBase64Url(e.i);
    const cipherText = decodeBase64Url(e.d);

    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as any },
      cryptoKey,
      cipherText as any
    );
    return JSON.parse(new TextDecoder().decode(decrypted));
  } catch (err) {
    console.error("decryptPwMarcoV2 failed:", err);
    return null;
  }
}

export function decodePwMarco(e: string | any) {
  if (!e) return null;
  if (typeof e === "object" && e.n && e.i && e.d) {
    return null; // Must use async decryptPwMarcoV2 for v2 payload
  }
  if (typeof e !== "string") return null;

  try {
    const i = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const t = e.indexOf(".");
    if (t < 0) return null;
    const r = e.slice(0, t);
    const n = (function(e) {
      const t = e.replace(/[^A-Za-z0-9+/]/g, "");
      const r: number[] = [];
      for (let e = 0; e < t.length; e += 4) {
        const n = i.indexOf(t[e]), o = i.indexOf(t[e + 1]), a = i.indexOf(t[e + 2]), c = i.indexOf(t[e + 3]);
        r.push(n << 2 | o >> 4);
        if (a >= 0) r.push((15 & o) << 4 | a >> 2);
        if (c >= 0) r.push((3 & a) << 6 | c);
      }
      return r;
    })(e.slice(t + 1));
    n.reverse();
    const o = (function(e, t) {
      let r = 0x811c9dc5;
      for (let t = 0; t < e.length; t++) {
        r ^= e.charCodeAt(t);
        r = Math.imul(r, 0x1000193) >>> 0;
      }
      let n = r || 0x9e3779b9;
      const o: number[] = [];
      for (let e = 0; e < t; e++) {
        n ^= n << 13; n >>>= 0; n ^= n >>> 17; n ^= n << 5;
        o.push(255 & (n >>>= 0));
      }
      return o;
    })("p9Wm4rc0::sEaLv1" + r, n.length);

    return JSON.parse((function(e) {
      let t = "";
      for (const r of e) t += String.fromCharCode(r);
      return decodeURIComponent(t.replace(/[\s\S]/g, e => {
        const t = e.charCodeAt(0).toString(16).padStart(2, "0");
        return "%".concat(t);
      }));
    })(n.map((e, t) => (e ^ o[t]) & 255)));
  } catch (err) {
    console.error("decodePwMarco v1 error:", err);
    return null;
  }
}
