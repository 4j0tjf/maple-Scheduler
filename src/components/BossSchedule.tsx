"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { DIFFICULTY_LABEL } from "@/data/bosses";
import type { BossRow } from "@/services/boss-plan";
import { PLAN_DAYS, PLAN_MEMO_MAX, planFromForm, planIn, planToday, unscheduled, weekSchedule, type BossPlanView, type PlanForm, type ScheduleItem } from "@/services/boss-schedule";
import type { CharacterView } from "@/services/client";
import { addDays, weekLabel, weekStart } from "@/services/period";
import BossIcon from "./BossIcon";
import { button, card, hoursText } from "./ui";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const input = `mt-1.5 block h-11 w-full min-w-0 rounded-lg border border-line-strong bg-surface-2 px-2.5 text-base font-normal text-ink disabled:opacity-50 sm:text-sm ${focus}`;
const choice = (on: boolean) => `rounded-lg border font-semibold disabled:opacity-50 ${focus} ${on ? "border-accent bg-accent/10 text-accent" : "border-line-strong bg-surface-2 text-ink hover:border-accent"}`;
const pill = "inline-block shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold";
const Check = () => <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="size-5"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;

type Entry = { character: CharacterView; rows: BossRow[]; plans: Record<string, BossPlanView> };
/** 입력 중인 일정. form은 고치기 시작한 값(없으면 저장된 값), opened는 열 때마다 달라지는 번호다. */
type Draft = { character: string; boss: string; form: PlanForm | null; opened: number };
const wide = "(min-width: 1024px)";
/** 넓은 화면이면 입력 칸을 옆에, 아니면 창으로 띄운다. */
const useWide = () => useSyncExternalStore(notify => { const query = matchMedia(wide); query.addEventListener("change", notify); return () => query.removeEventListener("change", notify); }, () => matchMedia(wide).matches, () => true);

const info = (row: BossRow) => `${DIFFICULTY_LABEL[row.difficulty]} · ${row.partySize > 1 ? `${row.partySize}명` : "솔로"}`;
const dateOf = (week: string, day: number) => { const date = addDays(week, day); return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`; };
const until = (item: ScheduleItem, now: number) => item.row.cleared ? "완료" : now < item.at ? now > item.at - 60_000 ? "곧 시작" : `${hoursText(item.at - now)} 뒤` : item.late ? "시간 지남" : "지금";
const origin = (item: ScheduleItem) => item.moved ? `매주 ${PLAN_DAYS[item.plan.day!]} ${item.plan.time}에서 이번 주만 옮김` : item.repeats ? "매주 반복" : "이번 주만";

/** 확인 필요·이번 주만 표시. */
function Tag({ item }: { item: ScheduleItem }) {
  if (item.row.cleared) return null;
  if (item.late) return <span className={`${pill} bg-warning/15 text-warning`}>확인 필요</span>;
  return item.repeats && !item.moved ? null : <span className={`${pill} bg-surface-3 text-ink-muted`}>이번 주만</span>;
}
function ClearButton({ name, item, busy, onClear }: { name: string; item: ScheduleItem; busy: boolean; onClear: (cleared: boolean) => void }) {
  const { row } = item; const label = `${name} ${row.boss.name}`;
  if (row.clearSource === "api") return <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-success/10 text-success" title="넥슨 스케줄러에서 완료로 확인되었습니다."><Check /><span className="sr-only">{label} 넥슨 확인</span></span>;
  return <button type="button" aria-pressed={row.cleared} aria-label={`${label} 처치`} disabled={busy} onClick={() => onClear(!row.cleared)}
    className={`grid size-11 shrink-0 place-items-center rounded-xl disabled:opacity-50 ${focus} ${row.cleared ? "bg-accent text-accent-ink" : "border-2 border-line-strong bg-surface-1 text-line-strong hover:border-accent hover:text-accent"}`}><Check /></button>;
}

/** 일정 입력. 캐릭터나 보스를 바꾸면 그 보스에 저장된 일정을 불러온다. 창 폭이 바뀌어 자리를 옮겨도 입력이 남도록 값은 위에서 들고 있는다. */
function PlanEditor({ entries, draft, onDraft, now, isBusy, onSave, onClose }: { entries: Entry[]; draft: Draft; onDraft: (draft: Draft) => void; now: number; isBusy: (id: string, key: string) => boolean;
  onSave: (id: string, row: BossRow, plan: BossPlanView | null) => void; onClose: () => void }) {
  const week = weekStart(now); const title = useId();
  const entry = entries.find(item => item.character.id === draft.character) ?? entries[0];
  const row = entry.rows.find(item => item.boss.key === draft.boss) ?? entry.rows[0]; const old = row && entry.plans[row.boss.key]; const saved = planIn(old, week);
  const initial = (from: Entry, item: BossRow | undefined): PlanForm => {
    const plan = item && from.plans[item.boss.key]; const found = planIn(plan, week);
    return { day: found?.day ?? planToday(now), time: found?.time ?? "21:00", weekly: found ? found.repeats && !found.moved : item?.boss.cycle !== "monthly", memo: found ? plan!.memo : "" };
  };
  const form = draft.form ?? initial(entry, row); const setForm = (next: PlanForm) => onDraft({ ...draft, character: entry.character.id, boss: row?.boss.key ?? "", form: next });
  const heading = useRef<HTMLHeadingElement>(null); useEffect(() => { heading.current?.focus(); }, []);
  function pick(from: Entry, key: string) { const item = from.rows.find(item => item.boss.key === key) ?? from.rows[0]; onDraft({ ...draft, character: from.character.id, boss: item?.boss.key ?? "", form: null }); }
  const monthly = row?.boss.cycle === "monthly"; const weekly = form.weekly && !monthly; const busy = !!row && isBusy(entry.character.id, row.boss.key);
  const note = weekly ? `다음 주부터도 매주 ${PLAN_DAYS[form.day]}요일 ${form.time}에 나옵니다.`
    : old && old.day !== null ? `다음 주부터는 원래대로 매주 ${PLAN_DAYS[old.day]}요일 ${old.time}입니다.` : monthly ? "월간 보스는 이번 주 일정으로만 넣습니다." : "이번 주가 지나면 사라집니다.";
  return <form aria-labelledby={title} onSubmit={event => { event.preventDefault(); if (row && !busy) { onSave(entry.character.id, row, planFromForm(old, { ...form, weekly }, week)); onClose(); } }}>
    <div className="flex items-center justify-between gap-2"><h2 id={title} ref={heading} tabIndex={-1} className="text-base font-bold tracking-tight outline-none">{saved ? "일정 수정" : "일정 추가"}</h2>
      <button type="button" className={`${button} min-h-11`} onClick={onClose}>닫기</button></div>
    <div className="mt-3 grid gap-3.5 text-[13px] font-semibold text-ink-muted">
      <div className="grid grid-cols-2 gap-2.5">
        <label className="min-w-0">캐릭터<select className={input} value={entry.character.id} onChange={event => { const from = entries.find(item => item.character.id === event.target.value); if (from) pick(from, draft.boss); }}>
          {entries.map(({ character }) => <option key={character.id} value={character.id}>{character.name}</option>)}</select></label>
        <label className="min-w-0">시간<input type="time" required className={`${input} appearance-none`} value={form.time} onChange={event => setForm({ ...form, time: event.target.value })} /></label>
      </div>
      <label className="min-w-0">보스<select className={input} value={row?.boss.key ?? ""} disabled={!row} onChange={event => pick(entry, event.target.value)}>
        {entry.rows.length ? entry.rows.map(item => <option key={item.boss.key} value={item.boss.key}>{item.boss.name} · {info(item)}{item.cleared ? " · 완료" : ""}</option>) : <option value="">목록에 보스가 없습니다</option>}</select></label>
      <div role="group" aria-label="요일"><span>요일</span><div className="mt-1.5 grid grid-cols-7 gap-1">
        {PLAN_DAYS.map((name, day) => <button key={name} type="button" aria-pressed={form.day === day} aria-label={`${dateOf(week, day)} ${name}요일`} className={`${choice(form.day === day)} h-12 text-sm leading-tight`} onClick={() => setForm({ ...form, day })}>
          {name}<span className="block text-xs font-medium tabular-nums">{Number(addDays(week, day).slice(8))}</span></button>)}</div></div>
      <div role="group" aria-label="반복"><span>반복</span><div className="mt-1.5 grid grid-cols-2 gap-1.5">
        <button type="button" aria-pressed={weekly} disabled={monthly} className={`${choice(weekly)} h-11 text-sm`} onClick={() => setForm({ ...form, weekly: true })}>매주</button>
        <button type="button" aria-pressed={!weekly} className={`${choice(!weekly)} h-11 text-sm`} onClick={() => setForm({ ...form, weekly: false })}>이번 주만</button></div>
        <p className="mt-1.5 text-xs font-normal text-ink-faint" aria-live="polite">{note}</p></div>
      <label className="min-w-0">파티 메모<input type="text" className={input} maxLength={PLAN_MEMO_MAX} placeholder="파티원, 모이는 곳" value={form.memo} onChange={event => setForm({ ...form, memo: event.target.value })} /></label>
      <div className="flex gap-2">
        <button className={`min-h-11 flex-1 rounded-lg bg-accent px-4 text-sm font-bold text-accent-ink hover:brightness-110 disabled:opacity-40 ${focus}`} disabled={!row || busy}>저장</button>
        {row && saved && <button type="button" className={`${button} min-h-11 text-ink hover:border-danger hover:text-danger`} disabled={busy} onClick={() => { onSave(entry.character.id, row, null); onClose(); }}>삭제</button>}
      </div>
    </div>
  </form>;
}
/** 좁은 화면의 입력 창. 아래에서 올라온 것처럼 화면 아래에 붙인다. */
function Sheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} aria-label="일정 입력" onClose={onClose} onClick={event => { if (event.target === dialog.current) dialog.current?.close(); }}
    className="mx-auto mb-0 mt-auto max-h-[calc(100dvh-2rem)] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-line bg-surface-1 p-0 text-ink shadow-lg backdrop:bg-black/50">
    <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">{children}</div></dialog>;
}

/**
 * 파티 일정. 오늘 일정과 지난 일정 확인, 목~수 이번 주 일정, 시간을 정하지 않은 파티 보스를 보인다.
 * 휴대폰에서는 날짜마다 묶은 목록 하나로 보인다. 처치 체크는 캐릭터별 목록과 같은 기록이다.
 */
export default function BossSchedule({ entries, current, now, isBusy, onClear, onSave }: {
  entries: Entry[]; /** 새 일정에 먼저 고를 캐릭터. */ current: string; now: number; isBusy: (id: string, key: string) => boolean;
  onClear: (id: string, row: BossRow, cleared: boolean) => void; /** plan이 null이면 지운다. */ onSave: (id: string, row: BossRow, plan: BossPlanView | null) => void;
}) {
  const [editing, setEditing] = useState<Draft | null>(null); const isWide = useWide(); const opener = useRef<HTMLElement | null>(null);
  const week = weekStart(now); const today = planToday(now);
  const flat = entries.map(({ character, rows, plans }) => ({ id: character.id, rows, plans }));
  const items = weekSchedule(flat, now); const todays = items.filter(item => item.day === today); const late = items.filter(item => item.late && item.day < today); const missing = unscheduled(flat, now);
  const nameOf = (id: string) => entries.find(item => item.character.id === id)?.character.name ?? "";
  function open(target: Pick<Draft, "character" | "boss">) { opener.current = document.activeElement as HTMLElement | null; setEditing(before => ({ ...target, form: null, opened: (before?.opened ?? 0) + 1 })); }
  function close() { setEditing(null); const back = opener.current; requestAnimationFrame(() => { if (back?.isConnected) back.focus({ preventScroll: true }); }); }
  const edit = (item: ScheduleItem) => open({ character: item.characterId, boss: item.row.boss.key });
  const add = () => { const entry = entries.find(item => item.character.id === current) ?? entries[0]; if (!entry) return;
    const free = entry.rows.filter(row => !row.cleared && !planIn(entry.plans[row.boss.key], week)); open({ character: entry.character.id, boss: ([...free].sort((a, b) => b.partySize - a.partySize)[0] ?? entry.rows[0])?.boss.key ?? "" }); };
  const key = (item: ScheduleItem) => `${item.characterId}|${item.row.boss.key}`;
  const check = (item: ScheduleItem) => <ClearButton name={nameOf(item.characterId)} item={item} busy={isBusy(item.characterId, item.row.boss.key)} onClear={cleared => onClear(item.characterId, item.row, cleared)} />;
  const editLabel = (item: ScheduleItem) => `${nameOf(item.characterId)} ${item.row.boss.name} ${PLAN_DAYS[item.day]}요일 ${item.time} 일정 수정`;
  const editor = editing && <PlanEditor key={editing.opened} entries={entries} draft={editing} onDraft={setEditing} now={now} isBusy={isBusy} onSave={onSave} onClose={close} />;
  const none = missing.length > 0 && <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13px] text-ink-muted"><span>시간을 정하지 않은 파티 보스</span>
    {missing.map(({ characterId, row }) => <button key={`${characterId}|${row.boss.key}`} type="button" onClick={() => open({ character: characterId, boss: row.boss.key })}
      className={`min-h-11 rounded-lg border border-dashed border-line-strong bg-surface-1 px-3 text-left font-semibold text-ink hover:border-accent ${focus}`}>{nameOf(characterId)} · {row.boss.short} {DIFFICULTY_LABEL[row.difficulty]} {row.partySize}명 <span className="text-accent">시간 정하기</span></button>)}</div>;

  return <div className="space-y-4 sm:space-y-5">
    <div className={`grid items-start gap-5 max-sm:hidden ${editing && isWide ? "grid-cols-[minmax(0,1fr)_340px]" : ""}`}>
      <section className={card} aria-labelledby="plan-today">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <h2 id="plan-today" className="text-lg font-bold tracking-tight">오늘 일정 <span className="tabular-nums">{todays.filter(item => !item.row.cleared).length}</span> <span className="ml-1 text-sm font-medium text-ink-muted">{dateOf(week, today)}({PLAN_DAYS[today]})</span></h2>
          <button type="button" className={`${button} min-h-11`} onClick={add}>일정 추가</button></div>
        {!todays.length && <p className="border-t border-line py-8 text-center text-sm text-ink-muted">오늘은 일정이 없습니다.</p>}
        <ul>{todays.map(item => <li key={key(item)} className="flex min-h-20 flex-wrap items-center gap-x-3.5 gap-y-2 border-t border-line py-2">
          <div className="w-24 shrink-0 tabular-nums"><p className="text-[22px] font-bold leading-tight">{item.time}</p><p className={`mt-0.5 text-xs ${item.late ? "text-warning" : "text-ink-muted"}`}>{until(item, now)}</p></div>
          <BossIcon boss={item.row.boss} />
          <div className="min-w-0 flex-1 basis-40">
            <p className="flex flex-wrap items-center gap-x-1.5 font-semibold">{item.row.boss.name} <span className="text-sm font-medium text-ink-muted">{info(item.row)}</span></p>
            <p className="mt-0.5 break-words text-[13px] text-ink-muted"><b className="font-semibold text-ink">{nameOf(item.characterId)}</b>{item.plan.memo && ` · ${item.plan.memo}`}</p>
            <p className="mt-0.5 text-xs text-ink-faint">{origin(item)}</p></div>
          <button type="button" className={`${button} min-h-11`} aria-label={editLabel(item)} onClick={() => edit(item)}>수정</button>{check(item)}</li>)}</ul>
        {late.length > 0 && <div className="mt-2 rounded-xl bg-warning/10 px-4 py-3"><p className="text-[13px] font-bold text-warning">시간이 지났는데 처치 기록이 없습니다</p>
          <ul>{late.map(item => <li key={key(item)} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <p className="min-w-0 flex-1 basis-48"><b>{nameOf(item.characterId)} · {item.row.boss.name}</b> <span className="text-ink-muted">{info(item.row)} · {PLAN_DAYS[item.day]} {item.time}</span></p>
            <button type="button" className={`${button} min-h-11`} disabled={isBusy(item.characterId, item.row.boss.key)} aria-label={`${nameOf(item.characterId)} ${item.row.boss.name} 잡았어요`} onClick={() => onClear(item.characterId, item.row, true)}>잡았어요</button>
            <button type="button" className={`${button} min-h-11`} aria-label={`${nameOf(item.characterId)} ${item.row.boss.name} 시간 옮기기`} onClick={() => edit(item)}>시간 옮기기</button></li>)}</ul></div>}
      </section>
      {editing && isWide && <section className={card} aria-label="일정 입력">{editor}</section>}
    </div>
    {editing && !isWide && <Sheet onClose={close}>{editor}</Sheet>}

    <section className={`${card} max-sm:hidden`} aria-labelledby="plan-week">
      <h2 id="plan-week" className="mb-3 text-lg font-bold tracking-tight">이번 주 일정 <span className="ml-1 text-sm font-medium tabular-nums text-ink-muted">{weekLabel(week)}</span></h2>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(128px,1fr))] gap-2">{PLAN_DAYS.map((name, day) => { const list = items.filter(item => item.day === day);
        return <div key={name} role="group" aria-label={`${name}요일`} className={`min-h-36 min-w-0 rounded-xl border px-2 py-2.5 ${day === today ? "border-accent/30 bg-accent/5" : "border-line bg-surface-2"}`}>
          <h3 className={`mx-1 mb-2 text-sm font-bold ${day === today ? "text-accent" : day < today ? "text-ink-faint" : ""}`}>{name} <span className="font-medium tabular-nums">{dateOf(week, day)}</span>{day === today && " 오늘"}</h3>
          {!list.length && <p className="mx-1 text-xs text-ink-faint">없음</p>}
          <ul className="space-y-1.5">{list.map(item => <li key={key(item)}><button type="button" aria-label={editLabel(item)} title={item.plan.memo || undefined} onClick={() => edit(item)}
            className={`w-full rounded-lg border px-2 py-2 text-left hover:border-accent ${focus} ${item.row.cleared ? "border-transparent bg-surface-3 text-ink-muted" : item.late ? "border-warning bg-surface-1" : day === today ? "border-accent bg-surface-1" : "border-line-strong bg-surface-1"}`}>
            <span className="flex items-center justify-between gap-1 text-[15px] font-bold tabular-nums">{item.time}{item.row.cleared && <span className="text-xs font-semibold text-success">완료</span>}</span>
            <span className="block text-sm font-semibold">{item.row.boss.short} <span className="text-xs font-medium">{info(item.row)}</span></span>
            <span className="block truncate text-xs">{nameOf(item.characterId)}</span><Tag item={item} /></button></li>)}</ul></div>; })}</div>
      {none && <div className="mt-3.5">{none}</div>}
    </section>

    <div className="space-y-2.5 sm:hidden">
      <button type="button" className={`${button} min-h-11 w-full`} onClick={add}>일정 추가</button>
      {!items.length && <p className="rounded-xl border border-dashed border-line-strong bg-surface-1 px-4 py-8 text-center text-sm text-ink-muted">이번 주 일정이 없습니다.</p>}
      {PLAN_DAYS.map((name, day) => { const list = items.filter(item => item.day === day); return list.length > 0 && <section key={name} className="rounded-2xl border border-line bg-surface-1 px-3.5 pb-0.5 pt-2.5 shadow-card" aria-label={`${name}요일 일정`}>
        <h2 className={`mb-2 text-sm font-bold ${day === today ? "text-accent" : day < today ? "text-ink-faint" : ""}`}>{name} <span className="tabular-nums">{dateOf(week, day)}</span>{day === today && " · 오늘"}</h2>
        <ul>{list.map(item => <li key={key(item)} className="flex min-h-[68px] items-center gap-2.5 border-t border-line">
          <button type="button" aria-label={editLabel(item)} onClick={() => edit(item)} className={`flex min-h-[60px] min-w-0 flex-1 items-center gap-2.5 text-left ${focus}`}>
            <span className={`w-[52px] shrink-0 text-[17px] font-bold tabular-nums ${item.row.cleared ? "text-ink-muted" : ""}`}>{item.time}</span>
            <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-x-1.5 text-[15px] font-semibold">{item.row.boss.short} <span className="text-[13px] font-medium text-ink-muted">{info(item.row)}</span><Tag item={item} /></span>
              <span className="block truncate text-[13px] text-ink-muted">{nameOf(item.characterId)}{item.plan.memo && ` · ${item.plan.memo}`}</span></span></button>{check(item)}</li>)}</ul></section>; })}
      {none}
    </div>
  </div>;
}
