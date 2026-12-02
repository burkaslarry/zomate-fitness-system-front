"use client";

/**
 * [F008][S005]
 * Feature: Coach Session Management
 * Step: Coach portal — bottom tabs (報 Course via 學員 detail, not a tab)
 */

import { CalendarDays, ClipboardList, LayoutDashboard, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { LucideIcon } from "lucide-react";

const TABS: {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  match: (path: string, tab: string | null) => boolean;
}[] = [
  {
    id: "dashboard",
    label: "儀表板",
    href: "/coach-portal",
    icon: LayoutDashboard,
    match: (path, tab) => path === "/coach-portal" && (!tab || tab === "dashboard")
  },
  {
    id: "schedule",
    label: "課堂",
    href: "/coach-portal?tab=schedule",
    icon: CalendarDays,
    match: (path, tab) => path.startsWith("/coach-portal/events/") || (path === "/coach-portal" && tab === "schedule")
  },
  {
    id: "students",
    label: "學生",
    href: "/coach-portal?tab=students",
    icon: UserRound,
    match: (path, tab) => path.startsWith("/coach-portal/students/") || (path === "/coach-portal" && (tab === "students" || tab === "payments"))
  },
  {
    id: "report",
    label: "回顧",
    href: "/coach-portal/report",
    icon: ClipboardList,
    match: (path) => path.startsWith("/coach-portal/report")
  }
];

export default function CoachPortalBottomNav() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tab = searchParams.get("tab");

  return (
    <nav
      data-coach-portal-tabs
      aria-label="教練主要導航"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-ink/10 bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md"
    >
      <div className="mx-auto flex max-w-lg justify-around">
        {TABS.map((item) => {
          const active = item.match(pathname, tab);
          const Icon = item.icon;
          return (
            <Link
              key={item.id}
               href={item.href}
               aria-current={active ? "page" : undefined}
               className={`flex min-h-16 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-xs font-medium transition ${
                 active ? "bg-primary/15 text-black" : "text-ink/55 hover:text-ink"
              }`}
            >
              <Icon
                className={`h-5 w-5 ${active ? "text-black" : "text-ink/45"}`}
                strokeWidth={active ? 2.25 : 1.75}
                aria-hidden
              />
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
