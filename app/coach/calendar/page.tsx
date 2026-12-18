"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getAuthSession } from "../../../lib/auth";

/** [F008][S007] Legacy student calendar opens the shared staff calendar without another implementation. */
export default function CoachCalendarPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace(getAuthSession()?.role === "COACH" ? "/coach-portal?tab=schedule" : "/admin/coach-schedule");
  }, [router]);
  return <p role="status" className="p-4 text-sm">正在開啟課堂與排程…</p>;
}
