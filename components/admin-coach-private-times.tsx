"use client";

import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { todayHktDate } from "../lib/format-hkt";
import { inclusiveEndDateKey, isAllDayBlock, parseBlockWallClock, type PersonalBlockDto } from "../lib/coach-personal-blocks";

type BusyBlock = PersonalBlockDto & { coach_id: number };

/** [F003][S003] Master overview of every coach's private dates; never render titles or notes. */
export default function AdminCoachPrivateTimes({ coaches }: { coaches: { id: number; full_name: string }[] }) {
  const [month, setMonth] = useState(() => todayHktDate().slice(0, 7));
  const [coachId, setCoachId] = useState("");
  const [blocks, setBlocks] = useState<BusyBlock[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);

  // [F003][S003] Offer past and future months in descending YYYY-MM order.
  const currentMonth = todayHktDate().slice(0, 7);
  const [currentYear, currentNumber] = currentMonth.split("-").map(Number);
  const months = Array.from({ length: 121 }, (_, index) =>
    new Date(Date.UTC(currentYear, currentNumber - 1 + 60 - index, 1)).toISOString().slice(0, 7)
  );

  // [F003][S003] Fetch all coaches independently of the coach-management search filter.
  useEffect(() => {
    let active = true;
    if (!/^\d{4}-\d{2}$/.test(month)) return;
    const [year, number] = month.split("-").map(Number);
    const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
    setLoading(true);
    setError("");
    void api.coachListPersonalBlocks({ from_date: `${month}-01`, to_date: `${month}-${last}` })
      .then((data) => {
        if (active) setBlocks((data as BusyBlock[]).filter((block) => block.kind !== "trial"));
      })
      .catch(() => { if (active) { setBlocks([]); setError("未能載入私人時段，請按重新整理重試。"); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [month, refresh]);

  const visible = blocks.filter((block) => !coachId || block.coach_id === Number(coachId));
  return (
    <section aria-labelledby="coach-private-times-title" className="space-y-4 rounded-xl border border-ink/10 bg-surface p-4 shadow-sm">
      <h3 id="coach-private-times-title" className="text-lg font-semibold">教練私人時段</h3>
      <p className="text-sm text-ink/60">查看所有教練（包括自己）已填寫的私人日期及時段；不顯示私人事項內容或備註。</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">月份<select aria-label="私人時段月份" value={month} onChange={(event) => setMonth(event.target.value)} className="ml-2 rounded-lg border p-2">
          {months.map((value) => <option key={value} value={value}>{value}</option>)}
        </select></label>
        <label className="text-sm">教練<select aria-label="私人時段教練" value={coachId} onChange={(event) => setCoachId(event.target.value)} className="ml-2 rounded-lg border p-2">
          <option value="">全部教練</option>
          {coaches.map((coach) => <option key={coach.id} value={coach.id}>{coach.full_name}</option>)}
        </select></label>
        <button type="button" onClick={() => setRefresh((value) => value + 1)} className="rounded-lg border px-3 py-2 text-sm">重新整理私人時段</button>
      </div>
      {loading ? <p role="status">載入私人時段中…</p> : error ? <p role="alert">{error}</p> : visible.length === 0 ? <p className="text-sm text-ink/60">所選月份沒有私人時段。</p> : (
        <ul className="divide-y divide-ink/10">
          {visible.map((block) => {
            // [F003][S003] API timestamps are HKT wall-clock; midnight end is exclusive.
            const start = parseBlockWallClock(block.start_at);
            const end = parseBlockWallClock(block.end_at);
            const allDay = isAllDayBlock(block.start_at, block.end_at, block.all_day);
            return <li key={block.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
              <span className="font-semibold">{coaches.find((coach) => coach.id === block.coach_id)?.full_name ?? `教練 #${block.coach_id}`}</span>
              <span>{start.dateKey}{allDay ? ` 至 ${inclusiveEndDateKey(block.start_at, block.end_at)} · 全天` : ` ${String(start.hour).padStart(2, "0")}:${String(start.minute).padStart(2, "0")} 至 ${end.dateKey} ${String(end.hour).padStart(2, "0")}:${String(end.minute).padStart(2, "0")}`}</span>
            </li>;
          })}
        </ul>
      )}
    </section>
  );
}
