"use client";

import { useEffect, useRef, useState } from "react";
import { bossLoot } from "@/data/boss-loot";
import { DIFFICULTY_LABEL, findBoss } from "@/data/bosses";
import { api, ApiError, errorText } from "@/services/client";
import type { LootView } from "@/services/loot";
import type { SplitSuggestion } from "@/services/split";
import LootIcon from "./LootIcon";
import { button, eok, eokShort, number, primary } from "./ui";

/** GET·POST·DELETE /api/loot/split 응답. available이 false면 분배 사이트에 연결하지 못했다. */
export type SplitOverview = { available: boolean; suggestions: SplitSuggestion[]; ignored: number; loot: LootView[] };
type Action = "add" | "replace" | "update" | "keep" | "ignore";
const itemKey = (row: SplitSuggestion) => `${row.characterId}|${row.raid}`;
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const small = `min-h-11 rounded-lg border px-3 text-[13px] font-semibold disabled:opacity-50 ${focus}`;
const plain = `${small} border-line-strong hover:bg-surface-3`; const strong = `${small} border-accent text-accent hover:bg-accent/10`;
/** 바로 추가해도 되는 추천. 직접 넣은 기록과 겹치거나 금액이 바뀐 것은 하나씩 고르게 한다. */
const isPlain = (row: SplitSuggestion) => row.recorded === null && !row.same.length;

/**
 * 보스 분배 추천 창. 분배 사이트에서 분배가 끝난 물욕템을 보여 주고, 고른 것만 물욕템 수익에 넣는다.
 * 직접 넣은 기록과 같은 물욕템이면 두 번 더해지지 않게 바꾸기를 먼저 보인다.
 */
export default function LootSplit({ suggestions, names, onChanged, onReload, onClose, onUnauthorized }: { suggestions: SplitSuggestion[]; names: Map<string, string>; onChanged: (next: SplitOverview) => void; onReload: () => void; onClose: () => void; onUnauthorized: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null); useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  const [saving, setSaving] = useState(false); const [error, setError] = useState(""); const [done, setDone] = useState("");
  const ready = suggestions.filter(isPlain); const total = ready.reduce((sum, row) => sum + row.amount, 0);
  async function send(action: Action, rows: SplitSuggestion[], text: string) {
    if (saving) return; setSaving(true); setError(""); setDone("");
    try {
      onChanged(await api<SplitOverview>("/api/loot/split", null, { method: "POST", body: JSON.stringify({ action, items: rows.map(({ characterId, raid, version }) => ({ characterId, raid, version })) }) }));
      setDone(text);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onUnauthorized();
      else { setError(errorText(failure)); if (failure instanceof ApiError && failure.status === 409) onReload(); }
    } finally { setSaving(false); }
  }
  return <dialog ref={dialog} aria-labelledby="loot-split-title" onClose={onClose} onClick={event => { if (event.target === dialog.current) dialog.current?.close(); }}
    className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl border border-line bg-surface-1 p-0 text-ink shadow-lg backdrop:bg-black/50">
    <div className="p-4 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h2 id="loot-split-title" className="text-lg font-bold tracking-tight">보스 분배 추천</h2>
          <p className="mt-0.5 text-pretty text-[13px] text-ink-muted">보스 분배에서 등록한 캐릭터에게 분배가 끝난 물욕템입니다. 추가한 것만 물욕템 수익에 들어갑니다.</p></div>
        <button type="button" className={`${button} min-h-11 shrink-0`} onClick={() => dialog.current?.close()}>닫기</button>
      </div>
      {ready.length > 1 && <button type="button" className={`${primary} mt-4 min-h-11 w-full`} disabled={saving} onClick={() => void send("add", ready, `${ready.length}건을 추가했습니다.`)}>{saving ? "저장하는 중…" : `${ready.length}건 모두 추가 · ${eokShort(total)}`}</button>}
      <div role="status" className="text-sm text-success">{done && <p className="mt-3">{done}</p>}</div>
      {error && <p role="alert" className="mt-3 text-sm text-warning">{error}</p>}
      {!suggestions.length && <p className="mt-4 rounded-xl border border-dashed border-line-strong bg-surface-2 px-4 py-6 text-center text-sm text-ink-muted">남은 추천이 없습니다.</p>}
      <ul className="mt-3">{suggestions.map(row => { const boss = findBoss(row.boss); const name = names.get(row.characterId) ?? ""; const label = `${name} ${row.item}`;
        return <li key={itemKey(row)} className="border-t border-line py-3">
          <div className="flex items-start gap-2.5">
            <LootIcon icon={bossLoot(row.boss, row.difficulty).find(item => item.name === row.items[0])?.icon ?? ""} />
            <div className="min-w-0 flex-1"><p className="break-keep text-[15px] font-semibold">{row.items.join(", ")}</p>
              <p className="text-[13px] tabular-nums text-ink-muted">{name} · {DIFFICULTY_LABEL[row.difficulty]} {boss?.short ?? row.boss} · {Number(row.date.slice(5, 7))}/{Number(row.date.slice(8))}</p>
              <p className="mt-0.5 text-xs tabular-nums text-ink-faint">판매 {eok(row.price)} · 수수료 {row.fee}% · {row.partySize}명{row.role === "seller" ? " · 판매자 몫" : row.role === "other" ? " · 다른 서버(옥션 판매 수수료를 뺀 금액)" : ""}</p></div>
            <p className="shrink-0 text-right font-bold tabular-nums text-accent" title={`${number(row.amount)} 메소`}>{row.recorded !== null && <span className="block text-xs font-medium text-ink-faint line-through">{eokShort(row.recorded)}</span>}{eokShort(row.amount)}</p>
          </div>
          {row.recorded !== null && <p className="mt-2 text-pretty rounded-lg bg-surface-2 px-3 py-2 text-[13px] text-ink-muted">추가한 뒤 보스 분배의 금액이 바뀌었습니다.</p>}
          {row.same.length > 0 && <p className="mt-2 text-pretty rounded-lg bg-surface-2 px-3 py-2 text-[13px] text-ink-muted">직접 넣은 <b className="font-semibold text-ink">{row.same.map(item => `${item.item} ${item.amount === null ? "판매 전" : eokShort(item.amount)}`).join(", ")}</b> 기록과 같은 것일 수 있습니다. 바꾸면 그 기록을 지우고 분배 금액으로 넣습니다.</p>}
          <div className="mt-2 flex flex-wrap justify-end gap-2">
            {row.recorded !== null ? <>
              <button type="button" className={plain} disabled={saving} aria-label={`${label} 그대로 두기`} onClick={() => void send("keep", [row], "기록을 그대로 두었습니다.")}>그대로 두기</button>
              <button type="button" className={strong} disabled={saving} aria-label={`${label} 금액 바꾸기`} onClick={() => void send("update", [row], "금액을 바꿨습니다.")}>금액 바꾸기</button></> : <>
              <button type="button" className={plain} disabled={saving} aria-label={`${label} 무시`} onClick={() => void send("ignore", [row], "추천에서 숨겼습니다. 물욕템 내역에서 다시 볼 수 있습니다.")}>무시</button>
              {row.same.length > 0 ? <>
                <button type="button" className={plain} disabled={saving} aria-label={`${label} 따로 추가`} onClick={() => void send("add", [row], "추가했습니다.")}>따로 추가</button>
                <button type="button" className={strong} disabled={saving} aria-label={`${label} 기존 기록 바꾸기`} onClick={() => void send("replace", [row], "기존 기록을 분배 금액으로 바꿨습니다.")}>기존 기록 바꾸기</button></>
                : <button type="button" className={strong} disabled={saving} aria-label={`${label} 추가`} onClick={() => void send("add", [row], "추가했습니다.")}>추가</button>}</>}
          </div>
        </li>; })}</ul>
    </div>
  </dialog>;
}
