"use client";

import { useEffect, useRef, useState } from "react";
import { DIFFICULTY_LABEL, levelOf, maxPartyOf, shareOf, type Boss, type Difficulty } from "@/data/bosses";
import { bossIncome, type IncomeRow } from "@/services/boss-income";
import { addableBosses, type BossClearView } from "@/services/boss-plan";
import { api, ApiError, errorText } from "@/services/client";
import type { LootView } from "@/services/loot";
import { weekLabel } from "@/services/period";
import BossIcon from "./BossIcon";
import { AddBoss, LootChips } from "./BossList";
import { button, eok, eokShort, number } from "./ui";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const select = `h-11 shrink-0 rounded-lg border border-line-strong bg-surface-2 px-1.5 text-base font-semibold text-ink disabled:opacity-50 sm:text-sm ${focus}`;
type Clears = Record<string, BossClearView>;

/**
 * 캐릭터 한 명의 지난주 처치 기록을 고치는 창. 빠진 처치를 넣고 인원을 바로잡는다.
 * 넥슨이 확인한 처치는 인원만, 직접 넣은 처치는 난이도·삭제까지 바꿀 수 있다. 고칠 때마다 바로 저장한다.
 */
export default function LastWeek({ character, catalog, loots, onLoot, onIncome, onClose, onUnauthorized }: {
  /** 이 캐릭터의 물욕템. onLoot는 추가·수정 창을 연다. */
  loots: LootView[]; onLoot: (target: { boss: Boss; difficulty: Difficulty; period: string; partySize: number; loot?: LootView }) => void;
  character: { id: string; name: string }; catalog: Boss[]; onIncome: (income: IncomeRow[]) => void; onClose: () => void; onUnauthorized: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null); const [data, setData] = useState<{ period: string; clears: Clears } | null>(null);
  const [saving, setSaving] = useState(false); const [error, setError] = useState(""); const [adding, setAdding] = useState(false);
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  useEffect(() => {
    let alive = true;
    api<{ period: string; clears: Clears }>(`/api/bosses/last-week?character=${character.id}`).then(next => { if (alive) setData(next); }, failure => {
      if (!alive) return; if (failure instanceof ApiError && failure.status === 401) onUnauthorized(); else setError(errorText(failure, "지난주 기록을 불러오지 못했습니다.")); });
    return () => { alive = false; };
  }, [character.id, onUnauthorized]);
  async function save(boss: Boss, body: { cleared: boolean; difficulty?: Difficulty; partySize?: number }) {
    if (!data || saving) return;
    setSaving(true); setError("");
    try {
      const next = await api<{ period: string; clears: Clears; income: IncomeRow[] }>("/api/bosses/last-week", null, { method: "POST", body: JSON.stringify({ character: character.id, period: data.period, boss: boss.key, ...body }) });
      setData({ period: next.period, clears: next.clears }); onIncome(next.income);
    } catch (failure) { if (failure instanceof ApiError && failure.status === 401) onUnauthorized(); else setError(`저장하지 못했습니다: ${errorText(failure)}`); }
    finally { setSaving(false); }
  }
  const rows = data ? catalog.filter(boss => data.clears[boss.key]).map(boss => ({ boss, clear: data.clears[boss.key] })) : [];
  const income = data ? bossIncome(Object.entries(data.clears).map(([boss, clear]) => ({ characterId: character.id, period: data.period, boss, price: clear.price, partySize: clear.partySize })))[0] : undefined;
  // 지난주에 진행 중이던 이벤트 보스까지 넣을 수 있도록 그 주의 첫 시각으로 고른다.
  const options = data ? addableBosses(catalog, new Set(Object.keys(data.clears)), Date.parse(`${data.period}T00:00:00+09:00`)).filter(boss => boss.cycle !== "monthly") : [];
  return <dialog ref={dialog} aria-labelledby="last-week-title" onClose={onClose} onClick={event => { if (event.target === dialog.current) dialog.current?.close(); }}
    className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl border border-line bg-surface-1 p-0 text-ink shadow-lg backdrop:bg-black/50">
    <div className="p-4 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h2 id="last-week-title" className="truncate text-lg font-bold tracking-tight">{character.name} 지난주 기록</h2>
          {data && <p className="mt-0.5 text-[13px] tabular-nums text-ink-muted">{weekLabel(data.period)} · {rows.length}마리 · <span title={`${number(income?.amount ?? 0)} 메소`}>{eokShort(income?.amount ?? 0)}</span></p>}</div>
        <button type="button" className={`${button} min-h-11 shrink-0`} onClick={() => dialog.current?.close()}>닫기</button>
      </div>
      <p className="mt-2 text-pretty text-xs text-ink-faint">고치면 바로 저장되고 종합 수익에 반영됩니다. 넥슨이 확인한 처치는 인원만 바꿀 수 있습니다. 이번 주 목록은 바뀌지 않습니다.</p>
      {error && <p role="alert" className="mt-3 text-sm text-warning">{error}</p>}
      {!data ? !error && <p className="py-8 text-center text-sm text-ink-muted">불러오는 중…</p> : <>
        {!rows.length && <p className="mt-4 rounded-xl border border-dashed border-line-strong bg-surface-2 px-4 py-6 text-center text-sm text-ink-muted">지난주 처치 기록이 없습니다.</p>}
        <ul className="mt-3">{rows.map(({ boss, clear }) => { const difficulty = clear.difficulty as Difficulty; const manual = clear.source === "manual";
          return <li key={boss.key} className="flex min-h-[64px] flex-wrap items-center gap-x-2.5 gap-y-1.5 border-t border-line py-2">
            <BossIcon boss={boss} size="sm" />
            <div className="min-w-0 flex-1"><p className="truncate text-[15px] font-semibold" title={boss.name}>{boss.name}</p>
              <p className="text-[13px] tabular-nums text-ink-muted">{!manual && <>{DIFFICULTY_LABEL[difficulty]} · <span className="text-success">넥슨 확인</span> · </>}{boss.auto ? "가격 미정" : eok(shareOf(clear.price, clear.partySize))}</p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 empty:hidden"><LootChips boss={boss} difficulty={difficulty} loots={loots.filter(loot => loot.boss === boss.key && loot.period === data!.period)}
                onLoot={loot => onLoot({ boss, difficulty: loot?.difficulty ?? difficulty, period: data!.period, partySize: clear.partySize, loot })} /></div></div>
            {manual && boss.levels.length > 1 && <select aria-label={`${boss.name} 지난주 난이도`} className={`${select} w-[88px]`} value={difficulty} disabled={saving}
              onChange={event => { const next = event.target.value as Difficulty; void save(boss, { cleared: true, difficulty: next, partySize: Math.min(clear.partySize, maxPartyOf(boss, next)) }); }}>
              {boss.levels.map(level => <option key={level.difficulty} value={level.difficulty}>{DIFFICULTY_LABEL[level.difficulty]}</option>)}</select>}
            <select aria-label={`${boss.name} 지난주 파티 인원`} className={`${select} w-[62px]`} value={clear.partySize} disabled={saving} onChange={event => void save(boss, { cleared: true, difficulty, partySize: Number(event.target.value) })}>
              {Array.from({ length: Math.max(clear.partySize, levelOf(boss, difficulty) ? maxPartyOf(boss, difficulty) : 1) }, (_, index) => index + 1).map(size => <option key={size} value={size}>{size}명</option>)}</select>
            {manual && <button type="button" className={`h-11 shrink-0 rounded-lg border border-line-strong px-2.5 text-[13px] font-medium hover:border-danger hover:text-danger disabled:opacity-50 ${focus}`} aria-label={`${boss.name} 지난주 기록 삭제`} disabled={saving} onClick={() => void save(boss, { cleared: false })}>삭제</button>}
          </li>; })}</ul>
        <button type="button" aria-expanded={adding} className={`${button} mt-3 min-h-11 max-sm:w-full`} onClick={() => setAdding(!adding)}>{adding ? "빠진 처치 닫기" : "빠진 처치 넣기"}</button>
        {adding && <AddBoss single options={options} isBusy={() => saving} onAdd={(boss, difficulty) => void save(boss, { cleared: true, difficulty, partySize: 1 })} />}
      </>}
    </div>
  </dialog>;
}
