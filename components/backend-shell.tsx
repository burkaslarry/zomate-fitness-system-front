"use client";

/**
 * [F006][S002]
 * Feature: Shared API client (Next.js to FastAPI)
 * Step: (see Logic)
 * Logic: Authenticated admin layout shell and navigation.
 */

import Link from "next/link";
import Image from "next/image";
import { ReactNode, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { clearAuthSession, getAuthSession, mergeAuthSessionFromMe, setAuthSession, waitForSessionReplacement, type AuthSession } from "../lib/auth";
import { canAccessHref, normalizeAccessRole } from "../lib/access-rights";
import { api, getResolvedApiBaseUrl, isUsingNextMockApi } from "../lib/api";
import { PERIODIC_HEALTH_INTERVAL_MS } from "../hooks/use-periodic-health-ping";
import BuildFooter from "./build-footer";

type NavItem = { href: string; label: string };

const MENU_SECTIONS: { label?: string; frameClass: string; items: NavItem[] }[] = [
  {
    label: "總覽", frameClass: "px-1 py-2",
    items: [
      { href: "/admin", label: "營運總覽" }
    ]
  },
  {
    label: "會員", frameClass: "px-1 py-2",
    items: [
      { href: "/admin/students", label: "學生名單" },
      { href: "/register", label: "+ 新會員" }
    ]
  },
  {
    label: "課堂與排程", frameClass: "px-1 py-2",
    items: [
      { href: "/admin/coach-schedule", label: "學生課堂與教練排程" },
      { href: "/admin/attendance/qr-console", label: "QR 簽到中心" }
    ]
  },
  {
    // [F006][S002] Six shared groups preserve routes and existing access checks.
    label: "收費", frameClass: "px-1 py-2",
    items: [
      { href: "/regCourse", label: "+ 報 Course / 收費" },
      { href: "/admin/payments", label: "付款紀錄" },
      { href: "/admin/installments", label: "分期付款學生" }
    ]
  },
  {
    label: "教練", frameClass: "px-1 py-2",
    items: [
      { href: "/admin/coaches", label: "教練資料" },
      { href: "/admin/finance/payroll", label: "教練出勤收入匯出" }
    ]
  },
  {
    label: "設定", frameClass: "px-1 py-2",
    items: [
      { href: "/admin/branches", label: "分店/課堂類別管理" },
      { href: "/admin/system-users", label: "系統帳號 · Access Rights" },
      { href: "/admin/settings/whatsapp", label: "WhatsApp 設定" }
    ]
  }
];

/** [F006][S002] Shared mobile/desktop menu uses clear active state and comfortable touch targets. */
function navLinkClass(active: boolean): string {
  return `flex min-h-11 items-center gap-3 rounded-lg border-l-[3px] border-transparent px-3 py-2 text-[13px] leading-5 transition ${
    active
      ? "border-brand bg-brand text-white font-semibold"
      : "text-ink/80 hover:bg-canvas/80 hover:text-ink"
  }`;
}

function isNavActive(pathname: string, href: string): boolean {
  // [F006][S002] Dashboard is active only on its own route, not every admin page.
  if (href === "/admin") return pathname === "/admin";
  if (href === "/coach") return pathname === "/coach";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** [F006][S002] Admin mobile — quick tabs for 教練上堂 section. */
const ADMIN_MOBILE_COACH_TABS = [
  { href: "/admin/coach-schedule", label: "課堂與排程", match: (p: string) => p === "/admin/coach-schedule" || p === "/coach" || p.startsWith("/coach/calendar") }
] as const;

/** [F006][S002] Admin mobile — primary shortcuts for staff on phone. */
const ADMIN_MOBILE_MAIN_TABS = [
  { href: "/admin", label: "面板", match: (p: string) => p === "/admin" },
  {
    href: "/admin/students",
    label: "學生",
    match: (p: string) => p.startsWith("/admin/students")
  },
  { href: "/admin/coach-schedule", label: "學生課堂與教練排程", match: (p: string) => p === "/admin/coach-schedule" },
  {
    href: "/admin/coaches",
    label: "教練",
    match: (p: string) => p.startsWith("/admin/coaches")
  },
  {
    href: "/admin/payments",
    label: "付款",
    match: (p: string) => p.startsWith("/admin/payments")
  }
] as const;

function isCoachSectionPath(pathname: string): boolean {
  return pathname === "/admin/coach-schedule" || pathname === "/coach" || pathname.startsWith("/coach/");
}

/** Routes that show admin bottom nav on mobile (staff workflows). */
function isAdminMobileNavPath(pathname: string): boolean {
  if (isCoachSectionPath(pathname)) return true;
  if (pathname === "/regCourse") return true;
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

export default function BackendShell({
  children,
  title,
  layout = "admin"
}: {
  children: ReactNode;
  title: string;
  /** `coach`: 教練入口 — 無左欄、全寬內容（配合行動版主畫面） */
  layout?: "admin" | "coach";
}) {
  /** Verified session from `/api/auth/me`; `null` until first successful ping */
  const [verifiedSession, setVerifiedSession] = useState<AuthSession | null>(null);
  /** 已確認無效／已登出，準備顯示空白並由 login 接手 */
  const [rejected, setRejected] = useState(false);
  /** 來自 localStorage（僅在 client mounted 後讀取，避免 SSR hydration 不匹配） */
  const [storedSession, setStoredSession] = useState<AuthSession | null>(null);
  const [apiStatus, setApiStatus] = useState<"checking" | "online" | "offline">("checking");
  const [dbStatus, setDbStatus] = useState<"idle" | "checking" | "ok" | "error" | "na">("idle");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [portalReady, setPortalReady] = useState(false);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    let cancelled = false;
    const s = getAuthSession();
    setStoredSession(s);
    if (!s) {
      router.replace("/login");
      setRejected(true);
      return;
    }
    void (async () => {
      try {
        const me = (await api.me()) as Parameters<typeof mergeAuthSessionFromMe>[1];
        const merged = mergeAuthSessionFromMe(s, me);
        setAuthSession(merged);
        if (!cancelled) {
          setStoredSession(merged);
          setVerifiedSession(merged);
        }
        return;
      } catch {
        /** [F006][S002] Silent session token healing — one background retry before logout. */
        await new Promise((resolve) => window.setTimeout(resolve, 450));
        try {
          await api.me();
          if (!cancelled) setVerifiedSession(s);
          return;
        } catch {
          /* fall through to session replacement / logout */
        }
        const replacement = await waitForSessionReplacement(s.token);
        if (replacement) {
          try {
            await api.me();
            if (!cancelled) {
              setStoredSession(replacement);
              setVerifiedSession(replacement);
            }
            return;
          } catch {
            /* fall through to logout */
          }
        }
        clearAuthSession();
        setStoredSession(null);
        if (!cancelled) {
          setRejected(true);
          router.replace("/login");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  /** [F006][S002] Mid-session stale-auth — silent one-shot heal on panel routes. */
  useEffect(() => {
    let cancelled = false;
    const onStaleAuth = () => {
      const s = getAuthSession();
      if (!s || cancelled) return;
      void (async () => {
        await new Promise((resolve) => window.setTimeout(resolve, 300));
        try {
          await api.me();
          if (!cancelled) setVerifiedSession(s);
        } catch {
          /* BackendShell mount path handles hard logout */
        }
      })();
    };
    window.addEventListener("zomate_stale_auth", onStaleAuth);
    return () => {
      cancelled = true;
      window.removeEventListener("zomate_stale_auth", onStaleAuth);
    };
  }, []);

  useEffect(() => {
    setPortalReady(true);
  }, []);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileNavOpen]);

  useEffect(() => {
    let cancelled = false;
    const probeLiveness = () => {
      void (async () => {
        try {
          await api.health();
          if (cancelled) return;
          setApiStatus("online");
        } catch {
          if (!cancelled) {
            setApiStatus("offline");
            setDbStatus("idle");
          }
        }
      })();
    };
    const probeDb = () => {
      if (isUsingNextMockApi()) {
        setDbStatus("na");
        return;
      }
      void (async () => {
        if (cancelled) return;
        setDbStatus("checking");
        try {
          await api.healthDb();
          if (!cancelled) setDbStatus("ok");
        } catch {
          if (!cancelled) setDbStatus("error");
        }
      })();
    };
    probeLiveness();
    probeDb();
    const liveId = window.setInterval(probeLiveness, PERIODIC_HEALTH_INTERVAL_MS);
    // [F006][S001] Readiness 每 30 分鐘一次；liveness 唔佔 DB 連線。
    const dbId = window.setInterval(probeDb, 30 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(liveId);
      window.clearInterval(dbId);
    };
  }, []);

  const accessRole = useMemo(() => {
    const session = verifiedSession ?? storedSession;
    if (!session) return "CLERK" as const;
    return session.accessRole ?? normalizeAccessRole(session.role, session.username);
  }, [verifiedSession, storedSession]);

  const sessionPermissions = useMemo(() => {
    const session = verifiedSession ?? storedSession;
    return session?.permissions;
  }, [verifiedSession, storedSession]);

  /** [F007][S004] Reload after switching to discard old workspace data and in-flight UI state. */
  async function switchWorkspace(workspace: "master" | "coach") {
    const session = verifiedSession ?? storedSession;
    if (!session) return;
    try {
      const result = await api.switchWorkspace(workspace);
      setAuthSession(mergeAuthSessionFromMe(session, result));
      window.location.assign(workspace === "coach" ? "/coach-portal" : "/admin");
    } catch {
      window.alert("切換失敗，請重新整理再試；登入身份未有變更。");
    }
  }

  const filteredMenuSections = useMemo(
    () =>
      MENU_SECTIONS.map((section) => ({
        ...section,
        items: section.items.filter((item) => canAccessHref(accessRole, item.href, sessionPermissions))
      })).filter((section) => section.items.length > 0),
    [accessRole, sessionPermissions]
  );

  const filteredMobileCoachTabs = useMemo(
    () => ADMIN_MOBILE_COACH_TABS.filter((tab) => canAccessHref(accessRole, tab.href, sessionPermissions)),
    [accessRole, sessionPermissions]
  );

  const filteredMobileMainTabs = useMemo(
    () => ADMIN_MOBILE_MAIN_TABS.filter((tab) => canAccessHref(accessRole, tab.href, sessionPermissions)),
    [accessRole, sessionPermissions]
  );

  const provisional = storedSession;
  const verifying = Boolean(provisional && !verifiedSession && !rejected);
  const displaySession = verifiedSession ?? provisional;

  if (rejected || (!provisional && !displaySession)) {
    return null;
  }

  if (!displaySession) {
    return null;
  }
  async function doLogout() {
    try {
      await api.logout();
    } finally {
      clearAuthSession();
      router.replace("/login");
    }
  }

  const showAdminSidebar = layout === "admin";
  const showAdminMobileBottomNav = showAdminSidebar && isAdminMobileNavPath(pathname);
  const showAdminMobileCoachTabs = showAdminSidebar && isCoachSectionPath(pathname);
  const showAdminMobileMainTabs = showAdminSidebar && showAdminMobileBottomNav && !isCoachSectionPath(pathname);

  const navSections = (
    <>
      {filteredMenuSections.map((section, si) => (
        <div key={si} className={section.frameClass}>
          {/* [F006][S002] Reference-style text groups keep navigation distinct from content cards. */}
          {section.label && <p className="mb-2 px-3 text-xs font-bold text-ink/80">{section.label}</p>}
          <div className="space-y-0.5">
            {section.items.map((item) => {
              const active = isNavActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={navLinkClass(active)}
                  onClick={() => setMobileNavOpen(false)}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );

  const mobileNavDrawer =
    showAdminSidebar && mobileNavOpen ? (
      <div className="fixed inset-0 z-[180] lg:hidden" role="dialog" aria-modal="true" aria-label="後台選單">
        <button
          type="button"
          className="absolute inset-0 bg-ink/40 backdrop-blur-[1px]"
          aria-label="關閉選單"
          onClick={() => setMobileNavOpen(false)}
        />
        <aside className="absolute left-0 top-0 z-10 flex h-full w-[min(88vw,280px)] flex-col overflow-y-auto border-r border-ink/10 bg-surface px-4 pb-6 pt-5 shadow-xl">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-ink">Zomate Fitness</h2>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="rounded-lg border border-ink/15 px-2.5 py-1 text-xs text-ink/70"
            >
              關閉
            </button>
          </div>
          <nav className="flex-1 space-y-3">{navSections}</nav>
          <button
            type="button"
            onClick={() => void doLogout()}
            className="mt-4 rounded-lg border border-ink/15 px-3 py-2.5 text-left text-[13px] text-ink/90"
          >
            登出
          </button>
        </aside>
      </div>
    ) : null;

  return (
    <div className="backend-workspace flex min-h-screen bg-canvas text-ink">
      {showAdminSidebar ? (
      <aside
        data-admin-sidebar
        className="sticky top-0 hidden h-screen w-[260px] shrink-0 overflow-y-auto border-r border-ink/10 bg-surface lg:block"
      >
        <div className="flex min-h-full w-[260px] flex-col px-4 pb-5 pt-5">
          <div className="mb-5">
            <h2 className="text-[15px] font-semibold leading-snug tracking-[-0.01em]">Zomate Fitness</h2>
            <div
              className="mt-2 space-y-1 text-[11px] leading-4 text-ink/55"
              title={
                isUsingNextMockApi()
                  ? "NEXT_PUBLIC_USE_NEXT_MOCK_API=1 — mock API"
                  : `${getResolvedApiBaseUrl()} — FastAPI`
              }
            >
              <div className="flex items-center gap-2">
                <span
                  className={`inline-block h-2 w-2 shrink-0 rounded-full ${
                    apiStatus === "online"
                      ? "bg-emerald-500"
                      : apiStatus === "offline"
                        ? "bg-rose-400"
                        : "bg-amber-400"
                  }`}
                />
                <span>
                  {apiStatus === "online"
                    ? isUsingNextMockApi()
                      ? "API：Next mock"
                      : "API：Working"
                    : apiStatus === "offline"
                      ? "API：離線"
                      : "API：檢查中…"}
                </span>
              </div>
              {apiStatus === "online" && !isUsingNextMockApi() && (dbStatus === "checking" || dbStatus === "ok" || dbStatus === "error") && (
                <div className="flex items-center gap-2 pl-4">
                  <span
                    className={`inline-block h-2 w-2 shrink-0 rounded-full ${
                      dbStatus === "ok" ? "bg-emerald-500" : dbStatus === "error" ? "bg-rose-400" : "bg-amber-400"
                    }`}
                  />
                  <span
                    className={`text-[10px] leading-snug ${
                      dbStatus === "ok" ? "text-emerald-700" : dbStatus === "error" ? "text-rose-600" : "text-ink/45"
                    }`}
                  >
                    {dbStatus === "checking" ? "PostgreSQL…" : null}
                    {dbStatus === "ok" ? "後台已連線" : null}
                    {dbStatus === "error" ? "DB：無法連線" : null}
                  </span>
                </div>
              )}
            </div>
          </div>
          <nav className="flex-1 space-y-3">{navSections}</nav>
          <button
            type="button"
            onClick={doLogout}
            className="mt-4 rounded-lg border border-ink/15 bg-transparent px-3 py-2.5 text-left text-[13px] text-ink/90 transition hover:border-primary/50 hover:bg-canvas/60"
          >
            登出
          </button>
        </div>
      </aside>
      ) : null}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col bg-canvas">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-ink/10 bg-canvas/95 px-3 py-3 backdrop-blur-md md:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {showAdminSidebar ? (
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg border border-ink/15 bg-surface px-3 py-2 text-xs font-medium text-ink lg:hidden"
                aria-label="開啟選單"
              >
                選單
              </button>
            ) : null}
            <Image src="/zomate-logo.png" alt="Zomate Fitness" width={40} height={40} className="h-10 w-10 shrink-0 object-contain" />
            <h1 className="min-w-0 flex-1 truncate text-[16px] font-semibold tracking-[-0.02em] text-ink md:text-lg">{title}</h1>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {/* [F007][S004] Server-authorized platform switch stays in the shared top-right header. */}
            {displaySession.availableWorkspaces?.length === 2 && <nav aria-label="工作台切換">
              <button type="button" onClick={() => void switchWorkspace(displaySession.workspace === "coach" ? "master" : "coach")} className="min-h-11 whitespace-nowrap rounded-lg border border-primary/40 bg-primary/15 px-3 text-xs font-semibold md:text-sm">{displaySession.workspace === "coach" ? "Master平台" : "教練平台"}</button>
            </nav>}
            {layout === "coach" ? (
              <button
                type="button"
                onClick={() => void doLogout()}
                className="rounded-lg border border-ink/15 bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-canvas"
              >
                登出
              </button>
            ) : null}
            <div
              data-admin-user-badge
              className="hidden h-9 shrink-0 items-center gap-2 rounded-full border border-ink/15 bg-surface px-3 text-[12px] text-ink sm:flex md:text-[13px]"
            >
            <span
              className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/90 text-[11px] font-semibold text-black"
              aria-hidden="true"
            >
              {displaySession.username.slice(0, 1).toUpperCase()}
            </span>
            <span className="max-w-[10rem] truncate whitespace-nowrap md:max-w-none">
              {displaySession.username} ({displaySession.role})
              {verifying ? <span className="text-ink/45"> · 驗證中</span> : null}
            </span>
          </div>
          </div>
        </header>
        <main
          className={`relative min-w-0 flex-1 overflow-y-auto ${
            layout === "coach"
              ? "p-3 sm:p-4"
              : showAdminMobileBottomNav
                ? "p-3 pb-24 lg:p-6 lg:pb-6"
                : "p-3 pb-6 lg:p-6"
          }`}
        >
          {verifying ? (
            <div
              className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-canvas/80 backdrop-blur-[2px]"
              aria-busy="true"
              aria-live="polite"
            >
              <span className="inline-block h-8 w-8 animate-spin rounded-full border-2 border-ink/15 border-t-primary" />
              <span className="text-sm text-ink/55">驗證登入…</span>
            </div>
          ) : null}
        {children}
        </main>
        <BuildFooter className="border-t border-ink/10 px-3 py-2 md:px-6" />
        {showAdminMobileCoachTabs ? (
          <nav
            data-admin-bottom-nav
            className="fixed bottom-0 left-0 right-0 z-40 border-t border-ink/10 bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
          >
            <div className="mx-auto flex max-w-lg">
              {filteredMobileCoachTabs.map((tab) => {
                const active = tab.match(pathname);
                return (
                  <Link
                    key={tab.href}
                    href={tab.href}
                    className={`flex flex-1 flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-medium transition ${
                      active ? "text-primary" : "text-ink/55"
                    }`}
                  >
                    <span
                      className={`h-1 w-8 rounded-full ${active ? "bg-primary" : "bg-transparent"}`}
                      aria-hidden
                    />
                    {tab.label}
                  </Link>
                );
              })}
            </div>
          </nav>
        ) : showAdminMobileMainTabs && filteredMobileMainTabs.length > 0 ? (
          <nav
            data-admin-bottom-nav
            className="fixed bottom-0 left-0 right-0 z-40 border-t border-ink/10 bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
          >
            <div className="mx-auto flex max-w-lg">
              {filteredMobileMainTabs.map((tab) => {
                const active = tab.match(pathname);
                return (
                  <Link
                    key={tab.href}
                    href={tab.href}
                    className={`flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition sm:text-[11px] ${
                      active ? "text-primary" : "text-ink/55"
                    }`}
                  >
                    <span
                      className={`h-1 w-7 rounded-full sm:w-8 ${active ? "bg-primary" : "bg-transparent"}`}
                      aria-hidden
                    />
                    {tab.label}
                  </Link>
                );
              })}
            </div>
          </nav>
        ) : (
          <nav data-admin-bottom-nav className="hidden" aria-hidden="true" />
        )}
      </div>
      {portalReady && mobileNavDrawer ? createPortal(mobileNavDrawer, document.body) : null}
    </div>
  );
}
