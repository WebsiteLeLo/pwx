import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiUrl } from "@/lib/apiUrl";
import { getStoredAccessKey, verifyAccessKey } from "@/lib/access-key";

const api = (path: string) => apiUrl(path);

export function useAdminAuth() {
  return {
    isAuthed: () => localStorage.getItem("admin_key") !== null,
    getKey: () => localStorage.getItem("admin_key") ?? "",
    setKey: (key: string) => localStorage.setItem("admin_key", key),
    clearKey: () => localStorage.removeItem("admin_key"),
  };
}

function adminKey() {
  return localStorage.getItem("admin_key") ?? "";
}

function adminHeaders() {
  return { "Content-Type": "application/json" };
}

function withKey(url: string) {
  return `${url}?_k=${encodeURIComponent(adminKey())}`;
}

// ─── Public ─────────────────────────────────────────────────────

export function usePublicNotifications() {
  return useQuery({
    queryKey: ["public-notifications"],
    queryFn: async () => {
      const r = await fetch(api("/notifications"));
      if (!r.ok) return [];
      return r.json();
    },
    staleTime: 1000 * 60 * 2,      // 2 min fresh — no refetch needed within this window
    refetchInterval: 1000 * 60 * 2, // poll every 2 minutes (was every 10 sec)
    refetchOnMount: true,
  });
}

async function fetchWithTimeout(url: string, timeoutMs = 4000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function useMaintenanceMode() {
  return useQuery({
    queryKey: ["settings", "maintenance"],
    queryFn: async () => {
      try {
        const r = await fetchWithTimeout(api("/settings/maintenance"), 4000);
        if (!r.ok) return null;
        return r.json();
      } catch {
        return null;
      }
    },
    staleTime: 1000 * 60 * 5,      // 5 min fresh
    refetchInterval: 1000 * 60 * 5, // poll every 5 minutes (was every 15 sec)
    refetchOnMount: true,
    retry: 0,
  });
}

export function useAccessGateSetting() {
  return useQuery({
    queryKey: ["settings", "access_gate"],
    queryFn: async () => {
      try {
        const r = await fetchWithTimeout(api("/settings/access_gate"), 4000);
        if (!r.ok) return null;
        return r.json();
      } catch {
        return null;
      }
    },
    staleTime: 1000 * 30,
    refetchInterval: 1000 * 30,
    refetchOnMount: true,
    retry: 0,
  });
}

export const useTelegramGateSetting = useAccessGateSetting;

export function redirectToAccessGate() {
  const currentUrl = window.location.pathname + window.location.search;
  try {
    localStorage.setItem("pwx_access_redirect", currentUrl);
  } catch {}
  window.location.href = `/access?redirect=${encodeURIComponent(currentUrl)}`;
}

export function useVerifiedAccess() {
  const { data: setting, isLoading: settingLoading } = useAccessGateSetting();
  const accessGateEnabled = setting?.value?.enabled ?? true;
  const storedKey = getStoredAccessKey();

  const verification = useQuery({
    queryKey: ["access-key-verification", storedKey],
    queryFn: () => verifyAccessKey(storedKey),
    enabled: accessGateEnabled && Boolean(storedKey),
    staleTime: 1000 * 60,
    refetchOnMount: true,
  });

  const isChecking = settingLoading || (accessGateEnabled && Boolean(storedKey) && verification.isLoading);
  const hasAccess = !accessGateEnabled || (Boolean(storedKey) && verification.data === true);

  const ensureAccessOrRedirect = (): boolean => {
    if (isChecking) return false;
    if (hasAccess) return true;
    redirectToAccessGate();
    return false;
  };

  return { hasAccess, isChecking, accessGateEnabled, ensureAccessOrRedirect };
}

// ─── Admin ───────────────────────────────────────────────────────

export function useAdminNotifications() {
  return useQuery({
    queryKey: ["admin-notifications"],
    queryFn: async () => {
      const r = await fetch(withKey(api("/admin/notifications")), { headers: adminHeaders() });
      if (!r.ok) throw new Error("Unauthorized");
      return r.json();
    },
  });
}

export function useCreateNotification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: Record<string, any>) => {
      const r = await fetch(withKey(api("/admin/notifications")), {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify(data),
      });
      if (!r.ok) throw new Error(await r.text());
      return r.json();
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-notifications"] }); qc.invalidateQueries({ queryKey: ["public-notifications"] }); },
  });
}

export function useToggleNotification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, active }: { id: number; active: boolean }) => {
      const r = await fetch(withKey(api(`/admin/notifications/${id}`)), {
        method: "PATCH",
        headers: adminHeaders(),
        body: JSON.stringify({ active }),
      });
      if (!r.ok) throw new Error(await r.text());
      return r.json();
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-notifications"] }); qc.invalidateQueries({ queryKey: ["public-notifications"] }); },
  });
}

export function useDeleteNotification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const r = await fetch(withKey(api(`/admin/notifications/${id}`)), {
        method: "DELETE",
        headers: adminHeaders(),
      });
      if (!r.ok) throw new Error(await r.text());
      return r.json();
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-notifications"] }); qc.invalidateQueries({ queryKey: ["public-notifications"] }); },
  });
}

export function useAdminSettings() {
  return useQuery({
    queryKey: ["admin-settings"],
    queryFn: async () => {
      const r = await fetch(withKey(api("/admin/settings")), { headers: adminHeaders() });
      if (!r.ok) throw new Error("Unauthorized");
      return r.json();
    },
  });
}

export function useAdminAccessKeys() {
  return useQuery({
    queryKey: ["admin-access-keys"],
    queryFn: async () => {
      const r = await fetch(withKey(api("/admin/access-keys")), { headers: adminHeaders() });
      if (!r.ok) throw new Error("Unauthorized");
      return r.json();
    },
  });
}

export function useCreateAccessKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (label?: string) => {
      const r = await fetch(withKey(api("/admin/access-keys")), {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({ label: label?.trim() || undefined }),
      });
      if (!r.ok) throw new Error(await r.text());
      return r.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-access-keys"] });
    },
  });
}

export function useToggleAccessKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, active }: { id: number; active: boolean }) => {
      const r = await fetch(withKey(api(`/admin/access-keys/${id}`)), {
        method: "PATCH",
        headers: adminHeaders(),
        body: JSON.stringify({ active }),
      });
      if (!r.ok) throw new Error(await r.text());
      return r.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-access-keys"] });
    },
  });
}

export function useDeleteAccessKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const r = await fetch(withKey(api(`/admin/access-keys/${id}`)), {
        method: "DELETE",
        headers: adminHeaders(),
      });
      if (!r.ok) throw new Error(await r.text());
      return r.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-access-keys"] });
    },
  });
}

export function useUpdateSetting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ key, value }: { key: string; value: any }) => {
      const r = await fetch(withKey(api(`/admin/settings/${key}`)), {
        method: "PUT",
        headers: adminHeaders(),
        body: JSON.stringify({ value }),
      });
      if (!r.ok) throw new Error(await r.text());
      return r.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-settings"] });
      qc.invalidateQueries({ queryKey: ["settings"] });
    },
  });
}

export interface PwTokenStatusInfo {
  preview: string;
  userId?: string;
  username?: string;
  expiresAt?: string;
  expired: boolean;
  valid: boolean;
  enrolledBatchCount: number;
  sampleBatches: string[];
  error?: string;
}

export function useCheckPwTokensStatus() {
  return useMutation({
    mutationFn: async (): Promise<{ tokens: PwTokenStatusInfo[] }> => {
      const r = await fetch(withKey(api("/admin/pw-tokens/status")), {
        headers: adminHeaders(),
      });
      if (!r.ok) throw new Error(await r.text());
      return r.json();
    },
  });
}

export interface VideoResolverConfig {
  id: string;
  name: string;
  urlTemplate: string;
  enabled: boolean;
  urlPath?: string;
  keyIdPath?: string;
  keyPath?: string;
}

export function useResolverDefaults() {
  return useQuery({
    queryKey: ["admin-resolver-defaults"],
    queryFn: async (): Promise<{ videoResolvers: VideoResolverConfig[]; pdfResolverUrl: string }> => {
      const r = await fetch(withKey(api("/admin/resolvers/defaults")), {
        headers: adminHeaders(),
      });
      if (!r.ok) throw new Error(await r.text());
      return r.json();
    },
  });
}

export function useTestResolver() {
  return useMutation({
    mutationFn: async (payload: {
      urlTemplate: string;
      name?: string;
      batchId: string;
      subjectId: string;
      childId: string;
      urlPath?: string;
      keyIdPath?: string;
      keyPath?: string;
    }) => {
      const r = await fetch(withKey(api("/admin/resolvers/test")), {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify(payload),
      });
      if (!r.ok) throw new Error(await r.text());
      return r.json() as Promise<{
        ok: boolean;
        elapsedMs: number;
        targetUrl: string;
        httpStatus?: number;
        resolved?: { url: string; format: string; clearKeys: Record<string, string> | null; title: string; source: string };
        error?: string;
        rawPreview?: string;
      }>;
    },
  });
}

export function useStreamCacheStats() {
  return useQuery({
    queryKey: ["admin-stream-cache"],
    queryFn: async (): Promise<{
      total: number;
      active: number;
      entries: Array<{ key: string; source: string; format: string; expiresInSec: number }>;
    }> => {
      const r = await fetch(withKey(api("/admin/resolvers/cache")), {
        headers: adminHeaders(),
      });
      if (!r.ok) throw new Error(await r.text());
      return r.json();
    },
  });
}

export function useClearStreamCache() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const r = await fetch(withKey(api("/admin/resolvers/cache/clear")), {
        method: "POST",
        headers: adminHeaders(),
      });
      if (!r.ok) throw new Error(await r.text());
      return r.json() as Promise<{ cleared: number }>;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-stream-cache"] });
    },
  });
}

export async function verifyAdminKey(key: string): Promise<boolean> {
  try {
    const r = await fetch(api("/admin/auth"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key }),
    });
    return r.ok;
  } catch {
    return false;
  }
}
