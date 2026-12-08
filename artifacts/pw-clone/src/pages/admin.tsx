import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Bell, Settings, Shield, LogOut, Plus, Trash2, Eye, EyeOff,
  Wrench, AlertTriangle, CheckCircle, Info, AlertCircle, Loader2,
  Send, ToggleLeft, ToggleRight, X, Save, RefreshCw,
  KeyRound, Copy, Ban, Clock3, Globe, Server, RotateCcw, Code2,
  ChevronDown, ChevronUp, Activity, Zap, ArrowUp, ArrowDown, Play, FileText
} from "lucide-react";
import {
  DEFAULT_VIDEO_PROXY_URL,
  normalizeVideoProxyUrl,
  buildVideoProxyTestUrl,
  setVideoProxyUrlCache,
} from "@/lib/videoProxyStore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  useAdminNotifications,
  useCreateNotification,
  useToggleNotification,
  useDeleteNotification,
  useAdminSettings,
  useUpdateSetting,
  useCheckPwTokensStatus,
  type PwTokenStatusInfo,
  useResolverDefaults,
  useTestResolver,
  useStreamCacheStats,
  useClearStreamCache,
  type VideoResolverConfig,
  verifyAdminKey,
  useAdminAuth,
  useAdminAccessKeys,
  useCreateAccessKey,
  useToggleAccessKey,
  useDeleteAccessKey,
} from "@/hooks/useAdmin";
import { useToast } from "@/hooks/use-toast";

// ─── Login ───────────────────────────────────────────────────────

function AdminLogin({ onLogin }: { onLogin: () => void }) {
  const [key, setKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { toast } = useToast();

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const ok = await verifyAdminKey(key);
    setLoading(false);
    if (ok) {
      localStorage.setItem("admin_key", key);
      onLogin();
      toast({ title: "Welcome back, Admin!" });
    } else {
      setError("Invalid admin key. Please try again.");
    }
  }

  return (
    <div className="min-h-screen bg-[#0a0a0f] flex items-center justify-center px-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-sm"
      >
        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 flex items-center justify-center mx-auto mb-4 shadow-2xl">
            <Shield className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white">Admin Panel</h1>
          <p className="text-zinc-400 mt-1 text-sm">Enter your admin key to continue</p>
        </div>
        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <Input
              type="password"
              placeholder="Admin key"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              className="bg-zinc-900 border-zinc-700 text-white placeholder:text-zinc-500 h-11"
              autoFocus
            />
            {error && (
              <p className="text-red-400 text-sm mt-2 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5" /> {error}
              </p>
            )}
          </div>
          <Button
            type="submit"
            disabled={loading || !key}
            className="w-full h-11 bg-violet-600 hover:bg-violet-700 text-white font-semibold"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Login"}
          </Button>
        </form>
      </motion.div>
    </div>
  );
}

// ─── Notification type badge ──────────────────────────────────────

const TYPE_META = {
  info:    { label: "Info",    Icon: Info,          cls: "bg-blue-600/20 text-blue-400 border-blue-600/30" },
  warning: { label: "Warning", Icon: AlertTriangle,  cls: "bg-amber-500/20 text-amber-400 border-amber-500/30" },
  success: { label: "Success", Icon: CheckCircle,    cls: "bg-green-600/20 text-green-400 border-green-600/30" },
  error:   { label: "Error",   Icon: AlertCircle,    cls: "bg-red-600/20 text-red-400 border-red-600/30" },
};

// ─── Notifications Tab ───────────────────────────────────────────

function NotificationsTab() {
  const { data: notifications = [], isLoading, error, refetch } = useAdminNotifications();
  const create = useCreateNotification();
  const toggle = useToggleNotification();
  const del = useDeleteNotification();
  const { toast } = useToast();

  const [form, setForm] = useState({
    title: "",
    message: "",
    type: "info",
    link: "",
    linkLabel: "",
    expiresAt: "",
  });
  const [showForm, setShowForm] = useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await create.mutateAsync({ ...form, link: form.link || undefined, linkLabel: form.linkLabel || undefined, expiresAt: form.expiresAt || undefined });
      toast({ title: "Notification sent!" });
      setForm({ title: "", message: "", type: "info", link: "", linkLabel: "", expiresAt: "" });
      setShowForm(false);
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    }
  }

  if (error) return <div className="text-red-400 text-center py-10">Failed to load. Check your admin key.</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Notifications</h2>
          <p className="text-zinc-400 text-sm mt-0.5">Send announcements to all users</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()} className="border-zinc-700 text-zinc-300 hover:bg-zinc-800">
            <RefreshCw className="w-3.5 h-3.5" />
          </Button>
          <Button size="sm" onClick={() => setShowForm((v) => !v)} className="bg-violet-600 hover:bg-violet-700">
            {showForm ? <X className="w-4 h-4 mr-1.5" /> : <Plus className="w-4 h-4 mr-1.5" />}
            {showForm ? "Cancel" : "New Notification"}
          </Button>
        </div>
      </div>

      {/* Create form */}
      <AnimatePresence>
        {showForm && (
          <motion.form
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            onSubmit={handleCreate}
            className="overflow-hidden"
          >
            <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-5 space-y-4">
              <h3 className="font-semibold text-white flex items-center gap-2">
                <Send className="w-4 h-4 text-violet-400" /> New Notification
              </h3>

              {/* Type selector */}
              <div className="flex gap-2 flex-wrap">
                {Object.entries(TYPE_META).map(([t, m]) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, type: t }))}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 ${m.cls} ${form.type === t ? "ring-2 ring-white/20" : "opacity-60 hover:opacity-100"}`}
                  >
                    <m.Icon className="w-3.5 h-3.5" /> {m.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <Label className="text-zinc-300 text-xs mb-1.5 block">Title *</Label>
                  <Input
                    required
                    value={form.title}
                    onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder="Notification title"
                    className="bg-zinc-800 border-zinc-600 text-white placeholder:text-zinc-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label className="text-zinc-300 text-xs mb-1.5 block">Message *</Label>
                  <Textarea
                    required
                    value={form.message}
                    onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                    placeholder="Notification message"
                    rows={2}
                    className="bg-zinc-800 border-zinc-600 text-white placeholder:text-zinc-500 resize-none"
                  />
                </div>
                <div>
                  <Label className="text-zinc-300 text-xs mb-1.5 block">Link URL (optional)</Label>
                  <Input
                    value={form.link}
                    onChange={(e) => setForm((f) => ({ ...f, link: e.target.value }))}
                    placeholder="https://..."
                    className="bg-zinc-800 border-zinc-600 text-white placeholder:text-zinc-500"
                  />
                </div>
                <div>
                  <Label className="text-zinc-300 text-xs mb-1.5 block">Link Label (optional)</Label>
                  <Input
                    value={form.linkLabel}
                    onChange={(e) => setForm((f) => ({ ...f, linkLabel: e.target.value }))}
                    placeholder="Learn more"
                    className="bg-zinc-800 border-zinc-600 text-white placeholder:text-zinc-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label className="text-zinc-300 text-xs mb-1.5 block">Expires At (optional)</Label>
                  <Input
                    type="datetime-local"
                    value={form.expiresAt}
                    onChange={(e) => setForm((f) => ({ ...f, expiresAt: e.target.value }))}
                    className="bg-zinc-800 border-zinc-600 text-white"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <Button type="submit" disabled={create.isPending} className="bg-violet-600 hover:bg-violet-700">
                  {create.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Send className="w-4 h-4 mr-2" />}
                  Send Notification
                </Button>
              </div>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* List */}
      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-violet-400" /></div>
      ) : notifications.length === 0 ? (
        <div className="text-center py-12 text-zinc-500">
          <Bell className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p>No notifications yet</p>
        </div>
      ) : (
        <div className="space-y-3">
          {(notifications as any[]).map((n) => {
            const meta = TYPE_META[n.type as keyof typeof TYPE_META] ?? TYPE_META.info;
            return (
              <motion.div
                key={n.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`bg-zinc-900 border rounded-xl p-4 flex items-start gap-4 transition-opacity ${n.active ? "border-zinc-700" : "border-zinc-800 opacity-60"}`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${meta.cls} border`}>
                  <meta.Icon className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-white text-sm">{n.title}</span>
                    <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${meta.cls}`}>{n.type}</span>
                    {!n.active && <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border bg-zinc-700/30 text-zinc-500 border-zinc-700">Inactive</span>}
                    {n.expiresAt && <span className="text-[10px] text-zinc-500">Expires {new Date(n.expiresAt).toLocaleDateString()}</span>}
                  </div>
                  <p className="text-zinc-400 text-sm mt-0.5 break-words">{n.message}</p>
                  {n.link && <a href={n.link} target="_blank" rel="noopener noreferrer" className="text-violet-400 text-xs mt-0.5 block hover:underline">{n.link}</a>}
                  <p className="text-zinc-600 text-xs mt-1">{new Date(n.createdAt).toLocaleString()}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => toggle.mutate({ id: n.id, active: !n.active })}
                    className="text-zinc-400 hover:text-white transition-colors"
                    title={n.active ? "Deactivate" : "Activate"}
                  >
                    {n.active ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                  <button
                    onClick={() => del.mutate(n.id)}
                    className="text-zinc-500 hover:text-red-400 transition-colors"
                    title="Delete"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Standalone Cloudflare Worker Template ───────────────────────

const STANDALONE_WORKER_CODE = `export default {
  async fetch(req) {
    if (req.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
          "Access-Control-Allow-Headers": "*",
          "Access-Control-Max-Age": "86400",
        },
      });
    }

    const reqUrl = new URL(req.url);
    if (reqUrl.searchParams.get("ping") === "1") {
      return new Response(JSON.stringify({ ok: true, service: "pwx-video-proxy" }), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
      });
    }

    let targetUrl = reqUrl.searchParams.get("url");
    if (!targetUrl) {
      return new Response(JSON.stringify({ error: "Missing url parameter" }), {
        status: 400,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
      });
    }

    const cookieOverride = reqUrl.searchParams.get("ck")?.trim() || "";

    const extraParams = new URLSearchParams();
    for (const [key, value] of reqUrl.searchParams.entries()) {
      if (key !== "url" && key !== "ck" && !targetUrl.includes(key + "=")) {
        extraParams.set(key, value);
      }
    }
    const extraStr = extraParams.toString();
    if (extraStr) {
      targetUrl += (targetUrl.includes("?") ? "&" : "?") + extraStr;
    }

    let parsedTarget;
    try {
      parsedTarget = new URL(targetUrl);
    } catch {
      return new Response(JSON.stringify({ error: "Invalid url parameter" }), {
        status: 400,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      });
    }

    const useTargetOrigin =
      Boolean(cookieOverride) ||
      parsedTarget.hostname.includes("pwmarco") ||
      parsedTarget.pathname.includes("/recorded-stream/");
    const upstreamOrigin = useTargetOrigin ? parsedTarget.origin : "https://www.pw.live";

    const upstreamHeaders = new Headers();
    upstreamHeaders.set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36");
    upstreamHeaders.set("Origin", upstreamOrigin);
    upstreamHeaders.set("Referer", upstreamOrigin + "/");
    upstreamHeaders.set("Accept", "*/*");
    if (cookieOverride) upstreamHeaders.set("Cookie", cookieOverride);
    const range = req.headers.get("Range");
    if (range) upstreamHeaders.set("Range", range);

    try {
      const upstream = await fetch(targetUrl, {
        method: req.method,
        headers: upstreamHeaders,
        redirect: "follow",
      });

      const contentType = (upstream.headers.get("content-type") || "").toLowerCase();
      const lowerPath = parsedTarget.pathname.toLowerCase();
      const isDash = lowerPath.endsWith(".mpd") || lowerPath.endsWith(".xml") || contentType.includes("dash+xml");
      const isHls = lowerPath.endsWith(".m3u8") || contentType.includes("mpegurl");

      if (isDash && upstream.status < 300) {
        const text = await upstream.text();
        const rawNoQuery = targetUrl.split("?")[0];
        const basePath = rawNoQuery.substring(0, rawNoQuery.lastIndexOf("/") + 1);
        const rewritten = text.includes("<BaseURL>")
          ? text.replace(/<BaseURL>.*?<\\/BaseURL>/g, \`<BaseURL>\${basePath}</BaseURL>\`)
          : text.replace(/<Period([^>]*)>/, \`<Period$1>\\n    <BaseURL>\${basePath}</BaseURL>\`);
        return new Response(rewritten, {
          status: upstream.status,
          headers: {
            "Content-Type": "application/dash+xml",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
            "Access-Control-Allow-Headers": "*",
            "Cache-Control": "no-cache",
          },
        });
      }

      if (isHls && upstream.status < 300) {
        const text = await upstream.text();
        const rewritten = text
          .split(/\\r?\\n/)
          .map((line) => {
            const trimmed = line.trim();
            if (!trimmed) return line;
            if (trimmed.startsWith("#")) {
              return line.replace(/URI="([^"]+)"/g, (_m, uri) => {
                try { return \`URI="\${new URL(uri, parsedTarget.href).href}"\`; } catch { return \`URI="\${uri}"\`; }
              });
            }
            try { return new URL(trimmed, parsedTarget.href).href; } catch { return line; }
          })
          .join("\\n");
        return new Response(rewritten, {
          status: upstream.status,
          headers: {
            "Content-Type": "application/vnd.apple.mpegurl",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
            "Access-Control-Allow-Headers": "*",
            "Cache-Control": "no-cache",
          },
        });
      }

      const respHeaders = new Headers(upstream.headers);
      respHeaders.set("Access-Control-Allow-Origin", "*");
      respHeaders.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
      respHeaders.set("Access-Control-Allow-Headers", "*");
      respHeaders.set("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges");
      respHeaders.delete("x-frame-options");
      respHeaders.delete("content-security-policy");

      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: respHeaders,
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: "Upstream fetch failed", details: String(err?.message || err) }), {
        status: 502,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
      });
    }
  },
};`;

// ─── Settings Tab ─────────────────────────────────────────────────

function SettingsTab() {
  const { data: settings = [], isLoading, refetch } = useAdminSettings();
  const updateSetting = useUpdateSetting();
  const checkPwTokensStatus = useCheckPwTokensStatus();
  const { data: accessKeys = [], isLoading: keysLoading } = useAdminAccessKeys();
  const createAccessKey = useCreateAccessKey();
  const toggleAccessKey = useToggleAccessKey();
  const deleteAccessKey = useDeleteAccessKey();
  const { toast } = useToast();

  // Maintenance state
  const [maintenance, setMaintenance] = useState({ enabled: false, message: "", subMessage: "" });
  const [mLoaded, setMLoaded] = useState(false);

  const [accessGateEnabled, setAccessGateEnabled] = useState(true);
  const [accessLoaded, setAccessLoaded] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [keyLabel, setKeyLabel] = useState("");

  const [pwApiUrl, setPwApiUrl] = useState("https://proxy.streamvideo.co.in/fetch/api.penpencil.co");
  const [apiLoaded, setApiLoaded] = useState(false);

  const [pwMarcoUrl, setPwMarcoUrl] = useState("https://pwmarco.xyz");
  const [pwMarcoLoaded, setPwMarcoLoaded] = useState(false);

  const [pwTokensText, setPwTokensText] = useState("");
  const [pwTokensLoaded, setPwTokensLoaded] = useState(false);
  const [showPwTokens, setShowPwTokens] = useState(false);
  const [pwTokenStatuses, setPwTokenStatuses] = useState<PwTokenStatusInfo[] | null>(null);

  const [videoProxyUrl, setVideoProxyUrl] = useState(DEFAULT_VIDEO_PROXY_URL);
  const [videoProxyLoaded, setVideoProxyLoaded] = useState(false);
  const [testingProxy, setTestingProxy] = useState(false);
  const [proxyTestResult, setProxyTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [showWorkerCode, setShowWorkerCode] = useState(false);

  const [arolinksValidity, setArolinksValidity] = useState(24);
  const [arolinksLoaded, setArolinksLoaded] = useState(false);

  useEffect(() => {
    if (!isLoading && !mLoaded) {
      const m = (settings as any[]).find((s) => s.key === "maintenance");
      if (m?.value) {
        setMaintenance({
          enabled: m.value.enabled ?? false,
          message: m.value.message ?? "",
          subMessage: m.value.subMessage ?? "",
        });
      }
      setMLoaded(true);
    }
    if (!isLoading && !accessLoaded) {
      const gate = (settings as any[]).find((s) => s.key === "access_gate");
      setAccessGateEnabled(gate?.value?.enabled ?? true);
      setAccessLoaded(true);
    }
    if (!isLoading && !apiLoaded) {
      const p = (settings as any[]).find((s) => s.key === "pw_api_url");
      if (p?.value) setPwApiUrl(p.value as string);
      setApiLoaded(true);
    }
    if (!isLoading && !pwMarcoLoaded) {
      const pm = (settings as any[]).find((s) => s.key === "pwmarco_url");
      if (typeof pm?.value === "string" && pm.value.trim()) {
        setPwMarcoUrl(pm.value.trim());
      }
      setPwMarcoLoaded(true);
    }
    if (!isLoading && !pwTokensLoaded) {
      const pt = (settings as any[]).find((s) => s.key === "pw_auth_tokens");
      if (Array.isArray(pt?.value)) {
        setPwTokensText(
          pt.value
            .map((t: any) => (typeof t === "string" ? t.trim() : ""))
            .filter(Boolean)
            .join("\n")
        );
      } else if (typeof pt?.value === "string" && pt.value.trim()) {
        setPwTokensText(pt.value.trim());
      }
      setPwTokensLoaded(true);
    }
    if (!isLoading && !videoProxyLoaded) {
      const vp = (settings as any[]).find((s) => s.key === "video_proxy_url");
      const rawVal = typeof vp?.value === "string" ? vp.value : vp?.value?.url;
      setVideoProxyUrl(normalizeVideoProxyUrl(rawVal));
      setVideoProxyLoaded(true);
    }
    if (!isLoading && !arolinksLoaded) {
      const a = (settings as any[]).find((s) => s.key === "arolinks_validity");
      if (a?.value?.hours) setArolinksValidity(Number(a.value.hours));
      setArolinksLoaded(true);
    }
  }, [settings, isLoading, mLoaded, accessLoaded, apiLoaded, pwMarcoLoaded, videoProxyLoaded, arolinksLoaded]);

  async function saveMaintenance() {
    try {
      await updateSetting.mutateAsync({ key: "maintenance", value: maintenance });
      toast({ title: maintenance.enabled ? "🔧 Maintenance mode enabled!" : "✅ Site is now live!" });
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    }
  }

  async function saveAccessGate(enabled: boolean) {
    try {
      setAccessGateEnabled(enabled);
      await updateSetting.mutateAsync({ key: "access_gate", value: { enabled } });
      toast({ title: enabled ? "🔒 Access key gate started" : "🔓 Access key gate removed" });
    } catch (e: any) {
      setAccessGateEnabled(!enabled);
      toast({ title: "Error", description: e.message, variant: "destructive" });
    }
  }

  async function saveApiUrl() {
    try {
      await updateSetting.mutateAsync({ key: "pw_api_url", value: pwApiUrl });
      toast({ title: "API URL updated successfully!" });
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    }
  }

  async function savePwMarcoUrl() {
    const trimmed = pwMarcoUrl.trim().replace(/\/+$/, "");
    if (!/^https?:\/\//i.test(trimmed)) {
      toast({
        title: "Invalid PWMarco URL",
        description: "URL must start with https:// (e.g. https://pwmarco.xyz)",
        variant: "destructive",
      });
      return;
    }
    try {
      await updateSetting.mutateAsync({ key: "pwmarco_url", value: trimmed });
      setPwMarcoUrl(trimmed);
      toast({ title: "PWMarco Resolver URL updated!" });
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    }
  }

  async function savePwTokens() {
    const tokens = pwTokensText
      .split(/[\r\n,]+/)
      .map((line) => line.trim().replace(/^Bearer\s+/i, ""))
      .filter(Boolean);
    try {
      await updateSetting.mutateAsync({ key: "pw_auth_tokens", value: tokens });
      setPwTokensText(tokens.join("\n"));
      toast({
        title: tokens.length > 0 ? `Saved ${tokens.length} PW auth token(s)` : "Cleared PW auth tokens",
      });
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    }
  }

  async function verifyPwTokens() {
    try {
      const res = await checkPwTokensStatus.mutateAsync();
      setPwTokenStatuses(res.tokens || []);
      const validCount = (res.tokens || []).filter((t) => t.valid).length;
      toast({
        title: `Checked ${res.tokens?.length || 0} token(s)`,
        description: `${validCount} active & verified with PenPencil`,
      });
    } catch (e: any) {
      toast({ title: "Verification failed", description: e.message, variant: "destructive" });
    }
  }

  async function saveVideoProxyUrl(overrideUrl?: string) {
    const raw = overrideUrl ?? videoProxyUrl;
    const trimmed = raw.trim();
    if (trimmed && !trimmed.startsWith("/") && !/^https?:\/\//i.test(trimmed)) {
      toast({
        title: "Invalid Proxy URL",
        description: "URL must start with https:// or /api/proxy",
        variant: "destructive",
      });
      return;
    }
    const normalized = normalizeVideoProxyUrl(trimmed);
    try {
      await updateSetting.mutateAsync({ key: "video_proxy_url", value: normalized });
      setVideoProxyUrl(normalized);
      setVideoProxyUrlCache(normalized);
      toast({
        title: normalized === DEFAULT_VIDEO_PROXY_URL
          ? "Switched to built-in Edge Proxy (/api/proxy)"
          : "Backup Video Proxy Worker saved!",
      });
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    }
  }

  async function testVideoProxyUrl() {
    const trimmed = videoProxyUrl.trim();
    if (trimmed && !trimmed.startsWith("/") && !/^https?:\/\//i.test(trimmed)) {
      setProxyTestResult({ ok: false, msg: "URL must start with https:// or /api/proxy" });
      return;
    }
    setTestingProxy(true);
    setProxyTestResult(null);
    const start = performance.now();
    try {
      const testUrl = buildVideoProxyTestUrl(trimmed || DEFAULT_VIDEO_PROXY_URL);
      const res = await fetch(testUrl, { cache: "no-store", signal: AbortSignal.timeout(6000) });
      const latency = Math.round(performance.now() - start);
      const data = await res.json().catch(() => null);
      if (res.ok || (res.status === 400 && data?.error)) {
        setProxyTestResult({ ok: true, msg: `Worker live & CORS ready (${latency}ms)` });
      } else {
        setProxyTestResult({ ok: false, msg: `HTTP ${res.status} — check worker deployment` });
      }
    } catch (e: any) {
      setProxyTestResult({
        ok: false,
        msg: e?.name === "TimeoutError" ? "Request timed out (6s)" : "Unreachable or CORS blocked",
      });
    } finally {
      setTestingProxy(false);
    }
  }

  async function copyWorkerCode() {
    await navigator.clipboard.writeText(STANDALONE_WORKER_CODE);
    toast({ title: "Cloudflare Worker code copied!" });
  }

  async function generateKey() {
    try {
      const result = await createAccessKey.mutateAsync(keyLabel);
      setNewKey(result.key);
      setKeyLabel("");
      toast({ title: "Access key generated", description: "Copy it now — it cannot be shown again." });
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    }
  }

  async function copyKey() {
    if (!newKey) return;
    await navigator.clipboard.writeText(newKey);
    toast({ title: "Key copied" });
  }

  async function permanentlyDeleteKey(accessKey: any) {
    const label = accessKey.label || "this access key";
    if (!window.confirm(`Permanently delete ${label}? This cannot be undone.`)) return;
    try {
      await deleteAccessKey.mutateAsync(accessKey.id);
      toast({ title: "Access key permanently deleted" });
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    }
  }

  function renderAccessKey(accessKey: any) {
    const isArolinksKey = accessKey.source === "arolinks";
    return (
      <div key={accessKey.id} className="flex items-center gap-3 rounded-lg bg-zinc-800/70 px-3 py-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-sm text-zinc-200 truncate">{accessKey.label || "Untitled key"}</p>
            {isArolinksKey && (
              <span className="text-[9px] uppercase tracking-wider font-bold rounded border border-orange-500/30 bg-orange-500/10 px-1.5 py-0.5 text-orange-300">
                Arolinks
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-500">
            {new Date(accessKey.createdAt).toLocaleString()} ·{" "}
            {accessKey.claimedAt ? "Assigned to one device" : "Available"}
          </p>
          {isArolinksKey && accessKey.expiresAt && (
            <p className="text-xs text-orange-300/80 mt-0.5 flex items-center gap-1">
              <Clock3 className="w-3 h-3" />
              Auto-deletes {new Date(accessKey.expiresAt).toLocaleString()}
            </p>
          )}
        </div>
        <Badge className={accessKey.active ? "bg-green-600/15 text-green-400 border-green-600/30" : "bg-zinc-700 text-zinc-400 border-zinc-600"}>
          {accessKey.active ? "Active" : "Revoked"}
        </Badge>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => toggleAccessKey.mutate({ id: accessKey.id, active: !accessKey.active })}
          disabled={toggleAccessKey.isPending}
          className={accessKey.active ? "text-red-400 hover:text-red-300" : "text-green-400 hover:text-green-300"}
          title={accessKey.active ? "Revoke key" : "Reactivate key"}
        >
          {accessKey.active ? <Ban className="w-4 h-4" /> : <RefreshCw className="w-4 h-4" />}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => permanentlyDeleteKey(accessKey)}
          disabled={deleteAccessKey.isPending}
          className="text-zinc-500 hover:text-red-400"
          title="Permanently delete key"
        >
          <Trash2 className="w-4 h-4" />
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">Site Settings</h2>
        <p className="text-zinc-400 text-sm mt-0.5">Control site-wide behaviors</p>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-violet-400" /></div>
      ) : (
        <div className="space-y-4">
          {/* Generated Access Key Gate */}
          <div className={`bg-zinc-900 border rounded-xl p-5 transition-colors ${accessGateEnabled ? "border-violet-600/50" : "border-green-600/50"}`}>
            <div className="flex items-start gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${accessGateEnabled ? "bg-violet-600/20 text-violet-400" : "bg-green-600/20 text-green-400"}`}>
                <KeyRound className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-white">Generated Key Access Gate</h3>
                    <p className="text-zinc-400 text-sm">
                      {accessGateEnabled ? "Visitors need an active generated key to enter" : "Gate removed — the site is open to everyone"}
                    </p>
                  </div>
                  <Switch checked={accessGateEnabled} onCheckedChange={saveAccessGate} />
                </div>

                <div className="mt-4 flex flex-col sm:flex-row gap-2">
                  <Input
                    value={keyLabel}
                    onChange={(e) => setKeyLabel(e.target.value)}
                    placeholder="Optional label (e.g. Student batch)"
                    className="bg-zinc-800 border-zinc-600 text-white placeholder:text-zinc-500"
                  />
                  <Button onClick={generateKey} disabled={createAccessKey.isPending} className="bg-violet-600 hover:bg-violet-700 shrink-0">
                    {createAccessKey.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Plus className="w-4 h-4 mr-2" />}
                    Generate key
                  </Button>
                </div>

                {newKey && (
                  <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
                    <p className="text-amber-300 text-xs mb-2">Copy this key now. The full key will not be displayed again.</p>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 text-sm text-white break-all">{newKey}</code>
                      <Button variant="outline" size="sm" onClick={copyKey} className="border-amber-500/40 text-amber-300 hover:bg-amber-500/10">
                        <Copy className="w-4 h-4 mr-1" /> Copy
                      </Button>
                    </div>
                  </div>
                )}

                <div className="mt-4 space-y-4">
                  {keysLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
                  ) : (
                    <>
                      <div className="rounded-lg border border-orange-500/20 bg-orange-500/[0.03] p-3 space-y-2">
                        <div>
                          <p className="text-xs uppercase tracking-wider text-orange-300">Arolinks generated keys</p>
                          <p className="text-xs text-zinc-500 mt-0.5">Automatically and permanently deleted after 24 hours.</p>
                        </div>
                        {(accessKeys as any[]).filter((key) => key.source === "arolinks").length === 0 ? (
                          <p className="text-sm text-zinc-500 py-2">No Arolinks keys generated yet.</p>
                        ) : (
                          (accessKeys as any[]).filter((key) => key.source === "arolinks").map(renderAccessKey)
                        )}
                      </div>

                      <div className="rounded-lg border border-zinc-700 bg-zinc-950/30 p-3 space-y-2">
                        <div>
                          <p className="text-xs uppercase tracking-wider text-zinc-400">Admin generated keys</p>
                          <p className="text-xs text-zinc-500 mt-0.5">Keys created manually from this panel. These do not auto-expire.</p>
                        </div>
                        {(accessKeys as any[]).filter((key) => key.source !== "arolinks").length === 0 ? (
                          <p className="text-sm text-zinc-500 py-2">No admin keys generated yet.</p>
                        ) : (
                          (accessKeys as any[]).filter((key) => key.source !== "arolinks").map(renderAccessKey)
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Maintenance Mode */}
          <div className={`bg-zinc-900 border rounded-xl p-5 space-y-4 transition-colors ${maintenance.enabled ? "border-orange-600/50" : "border-zinc-700"}`}>
            <div className="flex items-start gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${maintenance.enabled ? "bg-orange-600/20 text-orange-400" : "bg-zinc-800 text-zinc-400"}`}>
                <Wrench className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold text-white">Maintenance Mode</h3>
                    <p className="text-zinc-400 text-sm">Show a maintenance page to all visitors</p>
                  </div>
                  <Switch
                    checked={maintenance.enabled}
                    onCheckedChange={(v) => setMaintenance((m) => ({ ...m, enabled: v }))}
                    className="data-[state=checked]:bg-orange-600"
                  />
                </div>

                <AnimatePresence>
                  {maintenance.enabled && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="mt-4 space-y-3 pt-4 border-t border-zinc-700">
                        <div>
                          <Label className="text-zinc-300 text-xs mb-1.5 block">Main Heading</Label>
                          <Input
                            value={maintenance.message}
                            onChange={(e) => setMaintenance((m) => ({ ...m, message: e.target.value }))}
                            placeholder="Under Maintenance"
                            className="bg-zinc-800 border-zinc-600 text-white placeholder:text-zinc-500"
                          />
                        </div>
                        <div>
                          <Label className="text-zinc-300 text-xs mb-1.5 block">Sub Message</Label>
                          <Textarea
                            value={maintenance.subMessage}
                            onChange={(e) => setMaintenance((m) => ({ ...m, subMessage: e.target.value }))}
                            placeholder="We'll be back soon!"
                            rows={2}
                            className="bg-zinc-800 border-zinc-600 text-white placeholder:text-zinc-500 resize-none"
                          />
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                onClick={saveMaintenance}
                disabled={updateSetting.isPending}
                className={maintenance.enabled ? "bg-orange-600 hover:bg-orange-700" : "bg-green-700 hover:bg-green-800"}
              >
                {updateSetting.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
                {maintenance.enabled ? "Enable Maintenance" : "Save (Site Live)"}
              </Button>
            </div>
          </div>

          {/* API Configuration */}
          <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-900/30 text-blue-400 flex items-center justify-center shrink-0">
                <Globe className="w-5 h-5" />
              </div>
              <div className="flex-1 space-y-3">
                <div>
                  <h3 className="font-semibold text-white">PW API Configuration</h3>
                  <p className="text-zinc-400 text-sm">Configure the base URL for upstream Penpencil API requests.</p>
                </div>
                <div>
                  <Label className="text-zinc-300 text-xs mb-1.5 block">API Base URL</Label>
                  <Input
                    value={pwApiUrl}
                    onChange={(e) => setPwApiUrl(e.target.value)}
                    placeholder="https://..."
                    className="bg-zinc-800 border-zinc-600 text-white placeholder:text-zinc-500"
                  />
                </div>
                <div className="flex justify-end pt-2">
                  <Button
                    onClick={saveApiUrl}
                    disabled={updateSetting.isPending}
                    className="bg-blue-600 hover:bg-blue-700 text-white"
                  >
                    {updateSetting.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
                    Save API URL
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* Own PenPencil Stream Resolver Auth Tokens */}
          <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-900/30 text-emerald-400 flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div className="flex-1 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-white">PW Auth Tokens (Own Stream Resolver)</h3>
                    <p className="text-zinc-400 text-sm">
                      Add one or more Physics Wallah Bearer tokens (one per line) to resolve lectures directly without external resolvers. Stored privately on the server.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowPwTokens((v) => !v)}
                    className="border-zinc-700 text-zinc-300 hover:text-white shrink-0"
                  >
                    {showPwTokens ? <EyeOff className="w-3.5 h-3.5 mr-1.5" /> : <Eye className="w-3.5 h-3.5 mr-1.5" />}
                    {showPwTokens ? "Hide" : "Reveal"}
                  </Button>
                </div>

                <div>
                  <Label className="text-zinc-300 text-xs mb-1.5 block">
                    Bearer JWT Token Pool (one per line, &quot;Bearer &quot; prefix optional)
                  </Label>
                  {showPwTokens ? (
                    <Textarea
                      value={pwTokensText}
                      onChange={(e) => setPwTokensText(e.target.value)}
                      rows={3}
                      placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                      className="bg-zinc-800 border-zinc-600 text-white placeholder:text-zinc-500 font-mono text-xs"
                    />
                  ) : (
                    <Input
                      type="password"
                      readOnly
                      value={
                        pwTokensText.trim()
                          ? `${pwTokensText.split(/[\r\n,]+/).filter((l) => l.trim()).length} token(s) configured — click Reveal to edit`
                          : ""
                      }
                      placeholder="No PW tokens configured yet — click Reveal to paste"
                      onClick={() => setShowPwTokens(true)}
                      className="bg-zinc-800 border-zinc-600 text-zinc-300 placeholder:text-zinc-500 text-sm cursor-pointer"
                    />
                  )}
                </div>

                {pwTokenStatuses && (
                  <div className="space-y-2 pt-1">
                    {pwTokenStatuses.length === 0 ? (
                      <p className="text-xs text-zinc-400">No tokens saved on the server yet.</p>
                    ) : (
                      pwTokenStatuses.map((t, idx) => (
                        <div
                          key={`${t.preview}-${idx}`}
                          className={`p-3 rounded-lg border text-xs space-y-1 ${
                            t.valid
                              ? "bg-emerald-950/30 border-emerald-800/50 text-emerald-200"
                              : "bg-red-950/30 border-red-800/50 text-red-200"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-semibold">{t.preview}</span>
                            <div className="flex items-center gap-2">
                              {t.username && <span className="text-zinc-300">User: {t.username}</span>}
                              <Badge
                                variant="outline"
                                className={
                                  t.valid
                                    ? "border-emerald-500/50 text-emerald-300"
                                    : "border-red-500/50 text-red-300"
                                }
                              >
                                {t.valid
                                  ? `Active • ${t.enrolledBatchCount} batches`
                                  : t.expired
                                  ? "Expired"
                                  : "Invalid"}
                              </Badge>
                            </div>
                          </div>
                          {t.expiresAt && (
                            <p className="text-[11px] text-zinc-400">
                              Expires: {new Date(t.expiresAt).toLocaleString()}
                            </p>
                          )}
                          {t.error && <p className="text-[11px] text-red-300">{t.error}</p>}
                        </div>
                      ))
                    )}
                  </div>
                )}

                <div className="flex flex-wrap justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={verifyPwTokens}
                    disabled={checkPwTokensStatus.isPending}
                    className="border-emerald-700/60 text-emerald-300 hover:bg-emerald-950/40"
                  >
                    {checkPwTokensStatus.isPending ? (
                      <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    ) : (
                      <RefreshCw className="w-4 h-4 mr-2" />
                    )}
                    Verify Tokens &amp; Batches
                  </Button>
                  <Button
                    onClick={savePwTokens}
                    disabled={updateSetting.isPending}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    {updateSetting.isPending ? (
                      <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    ) : (
                      <Save className="w-4 h-4 mr-2" />
                    )}
                    Save Tokens
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* PWMarco Stream Resolver URL */}
          <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-900/30 text-cyan-400 flex items-center justify-center shrink-0">
                <Globe className="w-5 h-5" />
              </div>
              <div className="flex-1 space-y-3">
                <div>
                  <h3 className="font-semibold text-white">PWMarco Resolver URL</h3>
                  <p className="text-zinc-400 text-sm">
                    Primary stream URL &amp; DRM ClearKeys resolver domain (update here if PWMarco changes domain again).
                    Fallback stream URL &amp; DRM ClearKeys resolver domain when a batch isn&apos;t covered by your own PW tokens.
                  </p>
                </div>
                <div>
                  <Label className="text-zinc-300 text-xs mb-1.5 block">PWMarco Base URL</Label>
                  <Input
                    value={pwMarcoUrl}
                    onChange={(e) => setPwMarcoUrl(e.target.value)}
                    placeholder="https://pwmarco.xyz"
                    className="bg-zinc-800 border-zinc-600 text-white placeholder:text-zinc-500 font-mono text-sm"
                  />
                </div>
                <div className="flex justify-end pt-2">
                  <Button
                    onClick={savePwMarcoUrl}
                    disabled={updateSetting.isPending}
                    className="bg-cyan-600 hover:bg-cyan-700 text-white"
                  >
                    {updateSetting.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
                    Save PWMarco URL
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* Video Proxy Worker Configuration */}
          <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-900/30 text-emerald-400 flex items-center justify-center shrink-0">
                <Server className="w-5 h-5" />
              </div>
              <div className="flex-1 space-y-3 min-w-0">
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="font-semibold text-white">Video Stream Proxy URL (Edge / Worker)</h3>
                    <p className="text-zinc-400 text-sm">
                      Route CloudFront video chunks through a backup Cloudflare Worker if your main account hits the daily 100k request limit.
                    </p>
                  </div>
                  <Badge
                    className={
                      normalizeVideoProxyUrl(videoProxyUrl) === DEFAULT_VIDEO_PROXY_URL
                        ? "bg-emerald-600/15 text-emerald-300 border-emerald-600/30"
                        : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                    }
                  >
                    {normalizeVideoProxyUrl(videoProxyUrl) === DEFAULT_VIDEO_PROXY_URL
                      ? "Built-in Pages Edge"
                      : "Custom Worker Active"}
                  </Badge>
                </div>

                <div>
                  <Label className="text-zinc-300 text-xs mb-1.5 block">
                    Video Proxy Base URL
                  </Label>
                  <Input
                    value={videoProxyUrl}
                    onChange={(e) => {
                      setVideoProxyUrl(e.target.value);
                      setProxyTestResult(null);
                    }}
                    placeholder="/api/proxy or https://pwx-proxy-2.account.workers.dev"
                    className="bg-zinc-800 border-zinc-600 text-white placeholder:text-zinc-500 font-mono text-sm"
                  />
                  <p className="text-xs text-zinc-500 mt-1.5">
                    Default: <code className="text-zinc-300">/api/proxy</code>. When switching accounts, paste your new Worker URL (e.g.{" "}
                    <code className="text-zinc-300">https://my-proxy.username.workers.dev</code>).
                  </p>
                </div>

                {proxyTestResult && (
                  <div
                    className={`rounded-lg border px-3 py-2 text-xs flex items-center gap-2 ${
                      proxyTestResult.ok
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        : "border-red-500/30 bg-red-500/10 text-red-300"
                    }`}
                  >
                    {proxyTestResult.ok ? (
                      <CheckCircle className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{proxyTestResult.msg}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={testVideoProxyUrl}
                      disabled={testingProxy}
                      className="border-zinc-700 text-zinc-200 hover:bg-zinc-800"
                    >
                      {testingProxy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                      ) : (
                        <Activity className="w-3.5 h-3.5 mr-1.5 text-emerald-400" />
                      )}
                      Test Proxy
                    </Button>
                    {normalizeVideoProxyUrl(videoProxyUrl) !== DEFAULT_VIDEO_PROXY_URL && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => saveVideoProxyUrl(DEFAULT_VIDEO_PROXY_URL)}
                        disabled={updateSetting.isPending}
                        className="border-zinc-700 text-zinc-300 hover:bg-zinc-800"
                      >
                        <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                        Reset to Default
                      </Button>
                    )}
                  </div>

                  <Button
                    type="button"
                    onClick={() => saveVideoProxyUrl()}
                    disabled={updateSetting.isPending}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    {updateSetting.isPending ? (
                      <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    ) : (
                      <Save className="w-4 h-4 mr-2" />
                    )}
                    Save Proxy URL
                  </Button>
                </div>

                {/* Collapsible Backup Cloudflare Worker Deployment Guide */}
                <div className="pt-2 border-t border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setShowWorkerCode((v) => !v)}
                    className="flex items-center justify-between w-full text-left text-xs font-medium text-zinc-300 hover:text-white py-1"
                  >
                    <span className="flex items-center gap-1.5">
                      <Code2 className="w-3.5 h-3.5 text-emerald-400" />
                      Backup Cloudflare Worker Code (for 2nd account deploy)
                    </span>
                    {showWorkerCode ? (
                      <ChevronUp className="w-4 h-4 text-zinc-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-zinc-400" />
                    )}
                  </button>

                  {showWorkerCode && (
                    <div className="mt-3 space-y-2.5">
                      <ol className="text-xs text-zinc-400 space-y-1 list-decimal list-inside">
                        <li>Log in to your 2nd Cloudflare account &rarr; <strong className="text-zinc-200">Workers &amp; Pages &rarr; Create Worker</strong>.</li>
                        <li>Click <strong className="text-zinc-200">Edit code</strong>, paste the script below, and click <strong className="text-zinc-200">Deploy</strong>.</li>
                        <li>Copy the deployed <code className="text-zinc-200">https://...workers.dev</code> URL, paste it above, test, and save.</li>
                      </ol>
                      <div className="relative">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={copyWorkerCode}
                          className="absolute top-2 right-2 h-7 text-xs border-zinc-700 bg-zinc-900/90 text-zinc-200 hover:bg-zinc-800"
                        >
                          <Copy className="w-3 h-3 mr-1" /> Copy Code
                        </Button>
                        <pre className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 pr-28 text-[11px] text-zinc-300 overflow-x-auto max-h-60 font-mono">
                          {STANDALONE_WORKER_CODE}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Arolinks Configuration */}
          <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-violet-900/30 text-violet-400 flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div className="flex-1 space-y-3">
                <div>
                  <h3 className="font-semibold text-white">Arolinks Key Validity</h3>
                  <p className="text-zinc-400 text-sm">Control how long keys generated via Arolinks remain active.</p>
                </div>
                <div className="flex gap-2 pt-1">
                  {[24, 48, 72].map((hrs) => (
                    <Button
                      key={hrs}
                      variant={arolinksValidity === hrs ? "default" : "outline"}
                      onClick={async () => {
                        setArolinksValidity(hrs);
                        try {
                          await updateSetting.mutateAsync({ key: "arolinks_validity", value: { hours: hrs } });
                          toast({ title: "Arolinks validity updated" });
                        } catch (e: any) {
                          toast({ title: "Failed to update", description: e.message, variant: "destructive" });
                        }
                      }}
                      disabled={updateSetting.isPending}
                      className={arolinksValidity === hrs ? "bg-violet-600 hover:bg-violet-700 text-white" : "border-zinc-700 text-zinc-300 hover:bg-zinc-800"}
                    >
                      {hrs} Hours
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Stream APIs & Cache Tab ─────────────────────────────────────

function StreamResolversTab() {
  const { data: settings = [], isLoading } = useAdminSettings();
  const { data: defaults } = useResolverDefaults();
  const updateSetting = useUpdateSetting();
  const testResolver = useTestResolver();
  const { data: cacheStats, refetch: refetchCache, isFetching: cacheFetching } = useStreamCacheStats();
  const clearCache = useClearStreamCache();
  const { toast } = useToast();

  const [resolvers, setResolvers] = useState<VideoResolverConfig[]>([]);
  const [pdfResolverUrl, setPdfResolverUrl] = useState("");
  const [advancedOpen, setAdvancedOpen] = useState<Record<string, boolean>>({});
  const [testCtx, setTestCtx] = useState({
    batchId: "698ad3519549b300a5e1cc6a",
    subjectId: "69b5698ee506a608ee297ed1",
    childId: "6aeed100120614f234bc395a",
  });
  const [testResults, setTestResults] = useState<Record<string, any>>({});

  useEffect(() => {
    const vr = (settings as any[]).find((s) => s.key === "video_resolvers");
    if (Array.isArray(vr?.value) && vr.value.length > 0) {
      setResolvers(vr.value);
    } else if (defaults?.videoResolvers) {
      setResolvers(defaults.videoResolvers);
    }

    const pr = (settings as any[]).find((s) => s.key === "pdf_resolver_url");
    if (typeof pr?.value === "string" && pr.value.trim()) {
      setPdfResolverUrl(pr.value);
    } else if (defaults?.pdfResolverUrl) {
      setPdfResolverUrl(defaults.pdfResolverUrl);
    }
  }, [settings, defaults]);

  const moveResolver = (idx: number, dir: -1 | 1) => {
    const next = idx + dir;
    if (next < 0 || next >= resolvers.length) return;
    const copy = [...resolvers];
    const [item] = copy.splice(idx, 1);
    copy.splice(next, 0, item);
    setResolvers(copy);
  };

  const addResolver = () => {
    const id = `api-${Date.now()}`;
    setResolvers((prev) => [
      ...prev,
      {
        id,
        name: `Custom API ${prev.length + 1}`,
        urlTemplate: "https://example.com/api?batchId={batchId}&subjectId={subjectId}&childId={childId}",
        enabled: true,
      },
    ]);
  };

  const handleSaveResolvers = async () => {
    const clean = resolvers
      .map((r) => ({
        ...r,
        name: r.name.trim() || "Stream API",
        urlTemplate: r.urlTemplate.trim(),
      }))
      .filter((r) => /^https?:\/\//i.test(r.urlTemplate));

    if (clean.length === 0) {
      toast({ title: "Kam se kam ek valid http(s) URL template add karein", variant: "destructive" });
      return;
    }

    try {
      await updateSetting.mutateAsync({ key: "video_resolvers", value: clean });
      setResolvers(clean);
      toast({ title: "Video Stream APIs saved! Changes live hain (no redeploy needed)." });
    } catch {
      toast({ title: "Failed to save resolvers", variant: "destructive" });
    }
  };

  const handleSavePdfResolver = async () => {
    const trimmed = pdfResolverUrl.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      toast({ title: "Valid http(s) PDF resolver URL daalein", variant: "destructive" });
      return;
    }
    try {
      await updateSetting.mutateAsync({ key: "pdf_resolver_url", value: trimmed });
      toast({ title: "PDF Resolver URL saved!" });
    } catch {
      toast({ title: "Failed to save PDF resolver", variant: "destructive" });
    }
  };

  const handleTest = async (r: VideoResolverConfig) => {
    setTestResults((prev) => ({ ...prev, [r.id]: { loading: true } }));
    try {
      const res = await testResolver.mutateAsync({
        urlTemplate: r.urlTemplate,
        name: r.name,
        urlPath: r.urlPath,
        keyIdPath: r.keyIdPath,
        keyPath: r.keyPath,
        ...testCtx,
      });
      setTestResults((prev) => ({ ...prev, [r.id]: res }));
    } catch (e: any) {
      setTestResults((prev) => ({
        ...prev,
        [r.id]: { ok: false, error: e?.message || "Test failed", elapsedMs: 0 },
      }));
    }
  };

  if (isLoading && resolvers.length === 0) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Zap className="w-5 h-5 text-amber-400" />
            Dynamic Stream &amp; PDF APIs
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Yahan se aap bina code edit ya VPS redeploy kiye video aur PDF APIs add, reorder, aur test kar sakte hain.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={addResolver}
            className="border-zinc-700 text-zinc-200 hover:bg-zinc-800 gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> Add Video API
          </Button>
          <Button
            size="sm"
            onClick={handleSaveResolvers}
            disabled={updateSetting.isPending}
            className="bg-violet-600 hover:bg-violet-500 text-white gap-1.5"
          >
            {updateSetting.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save Video APIs
          </Button>
        </div>
      </div>

      {/* Test Lecture Context */}
      <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-zinc-300 uppercase tracking-wider">
            Live API Tester Context
          </span>
          <span className="text-[11px] text-zinc-500">
            Placeholders: <code className="text-amber-300">{"{batchId}"}</code>{" "}
            <code className="text-amber-300">{"{subjectId}"}</code>{" "}
            <code className="text-amber-300">{"{childId}"}</code>
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          <div>
            <Label className="text-[11px] text-zinc-400">Test batchId</Label>
            <Input
              value={testCtx.batchId}
              onChange={(e) => setTestCtx((p) => ({ ...p, batchId: e.target.value }))}
              className="bg-zinc-950 border-zinc-800 text-zinc-200 text-xs font-mono h-8 mt-1"
            />
          </div>
          <div>
            <Label className="text-[11px] text-zinc-400">Test subjectId</Label>
            <Input
              value={testCtx.subjectId}
              onChange={(e) => setTestCtx((p) => ({ ...p, subjectId: e.target.value }))}
              className="bg-zinc-950 border-zinc-800 text-zinc-200 text-xs font-mono h-8 mt-1"
            />
          </div>
          <div>
            <Label className="text-[11px] text-zinc-400">Test childId / findKey</Label>
            <Input
              value={testCtx.childId}
              onChange={(e) => setTestCtx((p) => ({ ...p, childId: e.target.value }))}
              className="bg-zinc-950 border-zinc-800 text-zinc-200 text-xs font-mono h-8 mt-1"
            />
          </div>
        </div>
      </div>

      {/* Video Resolver List */}
      <div className="space-y-3">
        {resolvers.map((r, idx) => {
          const tr = testResults[r.id];
          const isAdv = !!advancedOpen[r.id];
          return (
            <div key={r.id} className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Badge className="bg-zinc-800 text-zinc-300 border-zinc-700 font-mono text-[11px]">
                    #{idx + 1}
                  </Badge>
                  <Input
                    value={r.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setResolvers((prev) => prev.map((x, i) => (i === idx ? { ...x, name: val } : x)));
                    }}
                    className="bg-zinc-950 border-zinc-800 text-white text-sm font-medium h-8 w-52"
                  />
                  <Switch
                    checked={r.enabled}
                    onCheckedChange={(checked) =>
                      setResolvers((prev) => prev.map((x, i) => (i === idx ? { ...x, enabled: checked } : x)))
                    }
                  />
                  <span className="text-xs text-zinc-400">{r.enabled ? "Active" : "Disabled"}</span>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleTest(r)}
                    disabled={tr?.loading}
                    className="border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10 h-8 gap-1 text-xs"
                  >
                    {tr?.loading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                    Test
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => moveResolver(idx, -1)}
                    disabled={idx === 0}
                    className="h-8 w-8 text-zinc-400 hover:text-white"
                    title="Move Up"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => moveResolver(idx, 1)}
                    disabled={idx === resolvers.length - 1}
                    className="h-8 w-8 text-zinc-400 hover:text-white"
                    title="Move Down"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setResolvers((prev) => prev.filter((_, i) => i !== idx))}
                    className="h-8 w-8 text-red-400 hover:bg-red-500/10"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>

              <div>
                <Input
                  value={r.urlTemplate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setResolvers((prev) => prev.map((x, i) => (i === idx ? { ...x, urlTemplate: val } : x)));
                  }}
                  placeholder="https://example.com/video.php?batchId={batchId}&subjectId={subjectId}&findKey={childId}"
                  className="bg-zinc-950 border-zinc-800 text-zinc-200 text-xs font-mono"
                />
              </div>

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setAdvancedOpen((p) => ({ ...p, [r.id]: !p[r.id] }))}
                  className="text-[11px] text-zinc-400 hover:text-zinc-200 flex items-center gap-1"
                >
                  <Code2 className="w-3 h-3" />
                  {isAdv ? "Hide Custom JSON Paths" : "Custom JSON Paths (Optional)"}
                </button>
              </div>

              {isAdv && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1">
                  <div>
                    <Label className="text-[11px] text-zinc-400">URL JSON Path (e.g. data.stream)</Label>
                    <Input
                      value={r.urlPath || ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        setResolvers((prev) => prev.map((x, i) => (i === idx ? { ...x, urlPath: val } : x)));
                      }}
                      placeholder="auto-detect"
                      className="bg-zinc-950 border-zinc-800 text-zinc-200 text-xs font-mono h-8 mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-[11px] text-zinc-400">Key ID Path (e.g. data.kid)</Label>
                    <Input
                      value={r.keyIdPath || ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        setResolvers((prev) => prev.map((x, i) => (i === idx ? { ...x, keyIdPath: val } : x)));
                      }}
                      placeholder="auto-detect"
                      className="bg-zinc-950 border-zinc-800 text-zinc-200 text-xs font-mono h-8 mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-[11px] text-zinc-400">Key Path (e.g. data.key)</Label>
                    <Input
                      value={r.keyPath || ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        setResolvers((prev) => prev.map((x, i) => (i === idx ? { ...x, keyPath: val } : x)));
                      }}
                      placeholder="auto-detect"
                      className="bg-zinc-950 border-zinc-800 text-zinc-200 text-xs font-mono h-8 mt-1"
                    />
                  </div>
                </div>
              )}

              {tr && !tr.loading && (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs font-mono space-y-1 ${
                    tr.ok
                      ? "bg-emerald-950/30 border-emerald-500/30 text-emerald-300"
                      : "bg-red-950/30 border-red-500/30 text-red-300"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">
                      {tr.ok ? `PASS (${tr.resolved?.format?.toUpperCase()})` : `FAIL${tr.httpStatus ? ` (HTTP ${tr.httpStatus})` : ""}`}
                    </span>
                    <span className="text-zinc-400">{tr.elapsedMs} ms</span>
                  </div>
                  {tr.ok ? (
                    <div className="text-[11px] text-zinc-300 truncate">
                      URL: {tr.resolved?.url} | ClearKeys: {tr.resolved?.clearKeys ? "Yes" : "No"}
                    </div>
                  ) : (
                    <div className="text-[11px] text-red-300 break-all">
                      {tr.error}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* PDF Resolver URL */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <Label className="text-white font-semibold text-base flex items-center gap-2">
              <FileText className="w-4 h-4 text-sky-400" />
              PDF Resolver URL Template
            </Label>
            <p className="text-xs text-zinc-400 mt-0.5">
              Placeholders: <code className="text-sky-300">{"{batchId}"}</code>,{" "}
              <code className="text-sky-300">{"{subjectId}"}</code>,{" "}
              <code className="text-sky-300">{"{pdfId}"}</code>,{" "}
              <code className="text-sky-300">{"{homeworkId}"}</code>,{" "}
              <code className="text-sky-300">{"{attachmentId}"}</code>
            </p>
          </div>
          <div className="flex gap-2">
            {defaults?.pdfResolverUrl && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPdfResolverUrl(defaults.pdfResolverUrl)}
                className="border-zinc-700 text-zinc-300 hover:bg-zinc-800 gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset
              </Button>
            )}
            <Button
              size="sm"
              onClick={handleSavePdfResolver}
              disabled={updateSetting.isPending}
              className="bg-sky-600 hover:bg-sky-500 text-white gap-1.5"
            >
              <Save className="w-3.5 h-3.5" /> Save PDF API
            </Button>
          </div>
        </div>
        <Input
          value={pdfResolverUrl}
          onChange={(e) => setPdfResolverUrl(e.target.value)}
          className="bg-zinc-950 border-zinc-800 text-zinc-200 text-xs font-mono"
        />
      </div>

      {/* Stream Cache Status */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-white font-semibold text-base flex items-center gap-2">
              <Server className="w-4 h-4 text-violet-400" />
              Signed Stream Cache ({cacheStats?.active ?? 0} active)
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Resolved signed URLs aur ClearKeys <code className="text-zinc-300">signatureExpireAt</code> tak memory mein cache rehte hain taaki repeat load instant ho.
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetchCache()}
              disabled={cacheFetching}
              className="border-zinc-700 text-zinc-300 hover:bg-zinc-800 gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${cacheFetching ? "animate-spin" : ""}`} /> Refresh
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                const res = await clearCache.mutateAsync();
                toast({ title: `Cleared ${res.cleared} cached stream(s)` });
              }}
              disabled={clearCache.isPending}
              className="border-red-500/40 text-red-400 hover:bg-red-500/10 gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear Cache
            </Button>
          </div>
        </div>
        {cacheStats && cacheStats.entries.length > 0 && (
          <div className="max-h-40 overflow-y-auto space-y-1 pt-1">
            {cacheStats.entries.map((e) => (
              <div
                key={e.key}
                className="flex items-center justify-between text-[11px] font-mono bg-zinc-950/70 border border-zinc-800/70 rounded px-2.5 py-1.5 text-zinc-300"
              >
                <span className="truncate max-w-[55%]">{e.key}</span>
                <span className="text-zinc-400">
                  {e.source} • {e.format.toUpperCase()} • {Math.floor(e.expiresInSec / 60)}m left
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main Admin Panel ─────────────────────────────────────────────

const TABS = [
  { id: "notifications", label: "Notifications", Icon: Bell },
  { id: "resolvers",     label: "Stream APIs",   Icon: Zap },
  { id: "settings",      label: "Settings",      Icon: Settings },
];

export default function AdminPanel() {
  const auth = useAdminAuth();
  const [authed, setAuthed] = useState(auth.isAuthed());
  const [tab, setTab] = useState("notifications");
  const { toast } = useToast();

  if (!authed) {
    return <AdminLogin onLogin={() => setAuthed(true)} />;
  }

  return (
    <div className="min-h-screen bg-[#0a0a0f] text-white">
      {/* Header */}
      <header className="border-b border-zinc-800 bg-zinc-950/80 backdrop-blur sticky top-0 z-50">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-lg bg-violet-600 flex items-center justify-center">
              <Shield className="w-4 h-4 text-white" />
            </div>
            <span className="font-bold text-sm">Admin Panel</span>
          </div>
          <button
            onClick={() => {
              auth.clearKey();
              setAuthed(false);
              toast({ title: "Logged out" });
            }}
            className="flex items-center gap-1.5 text-zinc-400 hover:text-white text-sm transition-colors"
          >
            <LogOut className="w-4 h-4" /> Logout
          </button>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 py-6">
        {/* Tabs */}
        <div className="flex gap-1 bg-zinc-900 rounded-xl p-1 mb-6 w-fit">
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                tab === id ? "bg-zinc-700 text-white shadow" : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {/* Content */}
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            {tab === "notifications" && <NotificationsTab />}
            {tab === "resolvers" && <StreamResolversTab />}
            {tab === "settings" && <SettingsTab />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
