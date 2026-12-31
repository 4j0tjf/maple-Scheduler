"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { bossLoot } from "@/data/boss-loot";
import { DIFFICULTY_LABEL, maxPartyOf, type Boss, type Difficulty } from "@/data/bosses";
import { api, ApiError, errorText } from "@/services/client";
import { LOOT_FEES, LOOT_PRICE_MAX, lootShare, type LootView } from "@/services/loot";
import { weekLabel } from "@/services/period";
import LootIcon from "./LootIcon";
import { button, eok, number, primary } from "./ui";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const input = `mt-1.5 block h-11 w-full min-w-0 rounded-lg border border-line-strong bg-surface-2 px-2.5 text-base font-semibold tabular-nums text-ink disabled:opacity-50 sm:text-sm ${focus}`;
/** 마지막으로 고른 수수료(이 브라우저). */
const FEE = "maple-scheduler-loot-fee-v1";
const savedFee = () => { try { const fee = Number(localStorage.getItem(FEE)); return LOOT_FEES.find(value => value === fee) ?? LOOT_FEES[0]; } catch { return LOOT_FEES[0]; } };
/** 물욕템을 얻은 주기("12/24(목) ~ 12/30(수)" · "12월"). */
export const lootPeriodLabel = (boss: Boss | undefined, period: string) => boss?.cycle === "monthly" ? `${Number(period.slice(5, 7))}월` : weekLabel(period);

/** 세 자리마다 쉼표를 붙이는 메소 입력 칸. 쉼표가 늘거나 줄어도 커서는 입력하던 숫자 뒤에 둔다. */
function MesoInput({ value, onChange, placeholder = "비워 두면 판매 전" }: { value: number | null; onChange: (value: number | null) => void; placeholder?: string }) {
  const ref = useRef<HTMLInputElement>(null); const caret = useRef<number | null>(null); const text = value === null ? "" : number(value);
  useLayoutEffect(() => {
    const digits = caret.current; caret.current = null; if (digits === null || document.activeElement !== ref.current) return;
    let at = 0; for (let seen = 0; at < text.length && seen < digits; at++) if (/\d/.test(text[at])) seen++;
    ref.current?.setSelectionRange(at, at);
  });
  return <input ref={ref} type="text" inputMode="numeric" autoComplete="off" placeholder={placeholder} className={input} value={text} onChange={event => {
    const digits = event.target.value.replace(/\D/g, ""); const next = digits ? Number(digits) : 0; if (next > LOOT_PRICE_MAX) return;
    const before = event.target.value.slice(0, event.target.selectionStart ?? undefined).replace(/\D/g, "").length;
    caret.current = Math.max(0, before - (digits.length - digits.replace(/^0+/, "").length)); onChange(next || null);
  }} />;
}

/** 물욕템을 넣을 자리. loot가 있으면 그 기록을 고친다. */
export type LootTarget = { character: { id: string; name: string }; boss: Boss; difficulty: Difficulty; period: string; partySize: number; loot?: LootView };

/**
 * 물욕템 추가·수정 창. 물욕템은 그 보스의 고른 난이도에서 나오는 것만 보인다.
 * 판매가를 비워 두면 판매 전으로 남고, 팔린 뒤 같은 창에서 판매가를 넣는다.
 * 보스 분배에서 넣은 기록은 실제 받은 금액만 고친다(다른 서버는 옥션 수수료에 따라 다를 수 있다).
 */
export default function LootDialog({ target, onSaved, onDeleted, onClose, onUnauthorized }: { target: LootTarget; onSaved: (loot: LootView) => void; onDeleted: (id: string) => void; onClose: () => void; onUnauthorized: () => void }) {
  const { character, boss, difficulty, period, loot } = target; const split = loot?.split ?? false;
  const dialog = useRef<HTMLDialogElement>(null); useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  const listed = bossLoot(boss.key, difficulty);
  // 저장한 뒤 목록에서 빠진 물욕템도 고칠 수 있게 맨 위에 남긴다.
  const items = loot && !listed.some(item => item.name === loot.item) ? [{ name: loot.item, icon: "", difficulties: [] }, ...listed] : listed;
  const [item, setItem] = useState(loot?.item ?? (items.length === 1 ? items[0].name : "")); const [price, setPrice] = useState(loot?.price ?? null);
  const [fee, setFee] = useState<number>(() => loot?.fee ?? savedFee()); const max = maxPartyOf(boss, difficulty); const [partySize, setPartySize] = useState(Math.min(max, loot?.partySize ?? target.partySize));
  const [amount, setAmount] = useState(loot?.amount ?? null);
  const [saving, setSaving] = useState(false); const [error, setError] = useState("");
  async function send(request: () => Promise<void>, failed: string) {
    if (saving) return; setSaving(true); setError("");
    try { await request(); dialog.current?.close(); }
    catch (failure) { if (failure instanceof ApiError && failure.status === 401) onUnauthorized(); else setError(`${failed}: ${errorText(failure)}`); setSaving(false); }
  }
  const save = () => send(async () => {
    const form = split ? { amount } : { item, price, fee, partySize };
    const saved = loot ? await api<{ loot: LootView }>(`/api/loot?id=${loot.id}`, null, { method: "PATCH", body: JSON.stringify(form) })
      : await api<{ loot: LootView }>("/api/loot", null, { method: "POST", body: JSON.stringify({ character: character.id, boss: boss.key, difficulty, period, ...form }) });
    if (!split) try { localStorage.setItem(FEE, String(fee)); } catch { /* 이번 화면에서만 */ }
    onSaved(saved.loot);
  }, "저장하지 못했습니다");
  const remove = () => { if (loot && window.confirm(`${loot.item} 기록을 삭제할까요?\n${split ? "보스 분배 추천에 다시 나옵니다." : "되돌릴 수 없습니다."}`)) void send(async () => { await api(`/api/loot?id=${loot.id}`, null, { method: "DELETE" }); onDeleted(loot.id); }, "삭제하지 못했습니다"); };
  return <dialog ref={dialog} aria-labelledby="loot-title" onClose={onClose} onClick={event => { if (event.target === dialog.current) dialog.current?.close(); }}
    className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-line bg-surface-1 p-0 text-ink shadow-lg backdrop:bg-black/50">
    <form className="p-4 sm:p-6" onSubmit={event => { event.preventDefault(); void save(); }}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h2 id="loot-title" className="text-lg font-bold tracking-tight">물욕템 {loot ? "수정" : "추가"}</h2>
          <p className="mt-0.5 text-[13px] text-ink-muted">{character.name} · <b className="font-semibold text-ink">{DIFFICULTY_LABEL[difficulty]} {boss.name}</b> · <span className="tabular-nums">{lootPeriodLabel(boss, period)}</span></p></div>
        <button type="button" className={`${button} min-h-11 shrink-0`} onClick={() => dialog.current?.close()}>닫기</button>
      </div>
      {split ? <fieldset className="mt-4 text-[13px] font-semibold text-ink-muted" disabled={saving}>
        <p className="mb-3 text-pretty rounded-xl bg-surface-2 px-3.5 py-2.5 font-normal"><b className="font-semibold text-ink">{loot!.item}</b><br />보스 분배에서 가져온 기록입니다. 받은 금액만 고칠 수 있습니다.</p>
        <label className="block">받은 금액 (메소)<MesoInput value={amount} onChange={setAmount} placeholder="받은 금액" /></label>
        <p className="mt-1 min-h-4 text-xs font-normal tabular-nums text-ink-faint">{amount !== null && `${eok(amount)} 메소`}</p>
      </fieldset> : <>
      <fieldset className="mt-4" disabled={saving}><legend className="text-[13px] font-semibold text-ink-muted">획득한 물욕템</legend>
        <div className="mt-1.5 grid gap-1.5">{items.map(option => <label key={option.name} className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-2.5 py-1.5 has-focus-visible:outline-2 has-focus-visible:outline-accent ${item === option.name ? "border-accent bg-accent/10" : "border-line bg-surface-2 hover:border-line-strong"}`}>
          <input type="radio" name="loot-item" required className="sr-only" checked={item === option.name} onChange={() => setItem(option.name)} />
          <LootIcon icon={option.icon} /><span className={`min-w-0 break-keep text-sm font-semibold ${item === option.name ? "text-accent" : ""}`}>{option.name}</span></label>)}</div>
        {boss.cycle === "season" && <p className="mt-1.5 text-xs text-ink-faint">시즌 보스는 난이도별 보상이 공개되지 않아 주요 보상을 모두 보여 줍니다.</p>}
      </fieldset>
      <fieldset disabled={saving} className="mt-4 text-[13px] font-semibold text-ink-muted">
        <label className="block">판매가 (메소)<MesoInput value={price} onChange={setPrice} /></label>
        <p className="mt-1 min-h-4 text-xs font-normal tabular-nums text-ink-faint">{price === null ? "팔린 뒤에 넣어도 됩니다." : `${eok(price)} 메소`}</p>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <label>수수료<select className={input} value={fee} onChange={event => setFee(Number(event.target.value))}>{LOOT_FEES.map(value => <option key={value} value={value}>{value}%</option>)}</select></label>
          <label>나눈 인원<select className={input} value={partySize} onChange={event => setPartySize(Number(event.target.value))}>{Array.from({ length: max }, (_, index) => index + 1).map(size => <option key={size} value={size}>{size}명</option>)}</select></label>
        </div>
      </fieldset>
      <p className="mt-4 flex items-baseline justify-between gap-2 rounded-xl bg-surface-2 px-3.5 py-2.5 text-sm" aria-live="polite"><span className="font-semibold">내 몫</span>
        {price === null ? <span className="font-semibold text-ink-muted">판매 전</span> : <span className="font-bold tabular-nums text-accent" title={`${number(lootShare({ price, fee, partySize }))} 메소`}>{eok(lootShare({ price, fee, partySize }))}</span>}</p></>}
      {error && <p role="alert" className="mt-3 text-sm text-warning">{error}</p>}
      <div className="mt-4 flex gap-2">
        {loot && <button type="button" className={`${button} min-h-11 text-warning`} disabled={saving} onClick={remove}>삭제</button>}
        <button className={`${primary} min-h-11 flex-1`} disabled={saving || (split ? amount === null : !item)}>{saving ? "저장하는 중…" : split ? amount === null ? "받은 금액을 넣으세요" : "저장" : !item ? "물욕템을 고르세요" : "저장"}</button>
      </div>
    </form>
  </dialog>;
}
