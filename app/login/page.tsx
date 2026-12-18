"use client";

/**
 * [F006][S002]
 * Feature: Auth / Login
 * Step: Blank credential fields (no demo account prefill)
 * Logic: Staff login page; stores Bearer session in localStorage.
 *        Never prefill or display another user's username/password on this page.
 */

import { FormEvent, useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { usePeriodicHealthPing } from "../../hooks/use-periodic-health-ping";
import { api } from "../../lib/api";
import BuildFooter from "../../components/build-footer";
import { clearAuthSession, getAuthSession, mergeAuthSessionFromMe, setAuthSession } from "../../lib/auth";

export default function LoginPage() {
  usePeriodicHealthPing();
  const router = useRouter();
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("logout") === "1" || sp.get("clear") === "1") {
      clearAuthSession();
      window.history.replaceState({}, "", "/login");
    }
    const existing = getAuthSession();
    if (existing) {
      router.push(existing.role === "COACH" ? "/coach-portal" : "/admin");
    }
  }, [router]);

  // [F006][S002] Keep fields empty so coaches / staff never see another account's credentials.
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setLoading(true);
    setError("");
    try {
      clearAuthSession();
      const data = (await api.login({ username: username.trim(), password })) as {
        token: string;
        username: string;
        role: "ADMIN" | "CLERK" | "COACH";
        access_role?: string;
        is_master_admin?: boolean;
        permissions?: string[];
      };
      const role: "ADMIN" | "CLERK" | "COACH" =
        data.role === "ADMIN" || data.role === "CLERK" || data.role === "COACH" ? data.role : "CLERK";
      setAuthSession(
        mergeAuthSessionFromMe(
          { token: data.token, username: data.username, role },
          data
        )
      );
      router.push(role === "COACH" ? "/coach-portal" : "/admin");
    } catch (err) {
      setError((err as Error).message ?? "Login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col bg-canvas">
      <div className="flex flex-1 items-center justify-center px-4 py-10 sm:p-6">
      {/* [F006][S002] Carry the existing peach actions and quiet card borders into the login surface. */}
      <form onSubmit={onSubmit} className="w-full max-w-md space-y-6 rounded-2xl border border-ink/10 bg-white p-6 shadow-sm sm:p-8">
        <div>
          {/* [F006][S002] Use the existing company logo asset shared with official documents. */}
          <Image src="/zomate-logo.png" alt="Zomate Fitness 公司標誌" width={512} height={512} preload sizes="144px" className="mx-auto mb-5 h-32 w-32 object-contain sm:h-36 sm:w-36" />
          <p className="mb-3 text-lg font-bold tracking-tight text-ink">Zomate Fitness</p><h1 className="text-2xl font-bold tracking-tight text-ink">後台登入</h1><p className="mt-2 text-sm text-ink/60">登入以管理課堂、學生及付款紀錄。</p>
        </div>
        <div className="space-y-4">
          <label className="block text-sm font-medium text-ink">
            帳號
            <input
              className="mt-2 min-h-11 w-full rounded-lg border border-ink/15 bg-white px-3 text-ink"
              value={username}
              onChange={(ev) => setUsername(ev.target.value)}
              autoComplete="username"
              required
            />
          </label>
          <label className="block text-sm font-medium text-ink">
            密碼
            <input
              className="mt-2 min-h-11 w-full rounded-lg border border-ink/15 bg-white px-3 text-ink"
              value={password}
              onChange={(ev) => setPassword(ev.target.value)}
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
        </div>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={loading} className="min-h-11 w-full rounded-lg font-semibold">
          {loading ? "登入中..." : "登入"}
        </button>
      </form>
      </div>
      <BuildFooter className="pb-4" />
    </main>
  );
}
