"use client";

import { useState } from "react";
import { bossLoot } from "@/data/boss-loot";
import { CYCLE_LABEL, DIFFICULTY_LABEL, WEEKLY_BOSS_LIMIT, type Boss, type Difficulty } from "@/data/bosses";
import { addableBosses, bossSections, type BossRow, type BossSort } from "@/services/boss-plan";
import { CRYSTAL_LIMIT } from "@/services/crystal-cap";
import { lootShare, type LootView } from "@/services/loot";
import { EventDate } from "./BossChips";
import BossIcon from "./BossIcon";
import SortableRows, { type SortSlot } from "./SortableRows";
import { button, card, eok, eokShort, number } from "./ui";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
// 휴대폰에서 글자가 16px보다 작은 선택 칸을 누르면 iOS가 화면을 확대하므로 좁은 화면에서만 16px로 둔다.
const select = `h-11 shrink-0 rounded-lg border border-line-strong bg-surface-2 px-1.5 text-base font-semibold text-ink disabled:opacity-50 sm:px-2 sm:text-sm ${focus}`;
const square = `grid size-11 shrink-0 place-items-center rounded-xl disabled:opacity-50 ${focus}`;
const Check = () => <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="size-5"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
const Trash = () => <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="size-[18px]"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" /></svg>;

export type BossActions = {
  onParty: (row: BossRow, party: number) => void; onClear: (row: BossRow, cleared: boolean) => void;
  onDifficulty: (row: BossRow, difficulty: Difficulty) => void; onRemove: (row: BossRow) => void;
};
type ItemProps = BossActions & { row: BossRow; loots: LootView[]; onLoot: (row: BossRow, loot?: LootView) => void; when: string | null; capped: boolean; busy: boolean; edit: boolean; now: number; sort: SortSlot };

/**
 * 이번 주기에 얻은 물욕템과 추가 버튼. 누르면 그 기록을 고치거나 판매가를 넣는다. 보스 목록과 지난주 기록이 같이 쓴다.
 * 고른 난이도에서 나오는 물욕템이 없으면(자동 감지 보스) 추가 버튼을 숨긴다.
 */
export function LootChips({ boss, difficulty, loots, onLoot }: { boss: Boss; difficulty: Difficulty; loots: LootView[]; onLoot: (loot?: LootView) => void }) {
  const chip = `inline-flex min-h-8 max-w-full items-center gap-1 rounded-2xl border px-2.5 text-left text-xs font-semibold ${focus}`;
  return <>
    {loots.map(loot => <button key={loot.id} type="button" className={`${chip} border-accent/40 bg-accent/10 text-ink hover:border-accent`} aria-label={`${boss.name} 물욕템 ${loot.item} ${loot.price === null ? "판매 전" : eok(lootShare(loot))} 수정`} onClick={() => onLoot(loot)}>
      <span className="min-w-0 break-keep">{loot.item}</span><span className={`shrink-0 tabular-nums ${loot.price === null ? "text-ink-muted" : "text-accent"}`}>{loot.price === null ? "판매 전" : eokShort(lootShare(loot))}</span></button>)}
    {bossLoot(boss.key, difficulty).length > 0 && <button type="button" className={`${chip} border-dashed border-line-strong text-ink-muted hover:border-accent hover:text-accent`} aria-label={`${boss.name} 물욕템 추가`} onClick={() => onLoot()}>+ 물욕템</button>}
  </>;
}

/** 보스 한 줄. 인원은 늘 바로 바꾸고, 난이도와 삭제는 목록 편집에서만 보인다. */
function BossItem({ row, loots, onLoot, when, capped, busy, edit, now, sort, onParty, onClear, onDifficulty, onRemove }: ItemProps) {
  const { boss } = row; const fromApi = row.clearSource === "api";
  const pickLevel = edit && !row.cleared && boss.levels.length > 1;
  const notes = [pickLevel ? null : DIFFICULTY_LABEL[row.difficulty],
    edit ? (row.registered ? "게임 스케줄러 등록" : row.added ? "직접 추가" : null) : row.added && !row.registered ? "직접 추가" : null,
    row.overLimit ? `주간 ${WEEKLY_BOSS_LIMIT}마리 초과 · 수익 제외` : capped ? `계정 한도 ${CRYSTAL_LIMIT}개 초과 · 합계 제외` : null].filter(Boolean).join(" · ");
  const share = boss.auto ? "가격 미정" : eok(row.share);
  function toggle(event: React.MouseEvent<HTMLButtonElement>) {
    // 체크한 줄은 완료 칸으로 옮겨 가 사라지므로, 키보드로 이어서 체크할 수 있게 다음 줄로 초점을 옮긴다.
    const checks = [...event.currentTarget.closest("section")?.querySelectorAll<HTMLButtonElement>("[data-boss-check]") ?? []];
    const index = checks.indexOf(event.currentTarget); (checks[index + 1] ?? checks[index - 1])?.focus({ preventScroll: true });
    onClear(row, true);
  }
  return <li style={sort.style} className={`flex min-h-[68px] items-center gap-2.5 border-t border-line py-2 sm:gap-3.5 ${row.overLimit || capped ? "opacity-60" : ""} ${sort.className}`}>
    {/* 휴대폰의 목록 편집은 난이도 칸이 더 있어 손잡이를 둘 자리가 없다. */}
    {edit ? <div className="contents max-sm:hidden">{sort.handle}</div> : sort.handle}
    <BossIcon boss={boss} />
    <div className="min-w-0 flex-1">
      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        <span className={`max-w-full truncate text-[15px] font-semibold sm:text-base ${row.cleared ? "text-ink-muted" : ""}`} title={boss.name}>
          {pickLevel ? <><span className="sm:hidden">{boss.short}</span><span className="max-sm:hidden">{boss.name}</span></> : boss.name}</span>
        {boss.auto ? <span className="shrink-0 rounded-full bg-surface-3 px-2 py-0.5 text-[11px] font-semibold text-ink-muted" title={boss.note}>이벤트·자동 감지</span>
          : boss.cycle === "season" && <span className="shrink-0 rounded-full bg-surface-3 px-2 py-0.5 text-[11px] font-semibold text-ink-muted" title={boss.note}>{CYCLE_LABEL[boss.cycle]}</span>}
        <EventDate boss={boss} now={now} />
      </p>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1"><p className={`text-[13px] text-ink-muted ${pickLevel ? "max-sm:hidden" : ""}`}>{notes}{when && <>{notes && " · "}<b className="font-semibold tabular-nums text-accent">{when}</b></>}
        <span className="sm:hidden">{notes || when ? " · " : ""}<b className={`tabular-nums ${row.cleared ? "text-accent" : "text-ink"}`}>{share}</b></span></p>
        {!edit && <LootChips boss={boss} difficulty={row.difficulty} loots={loots} onLoot={loot => onLoot(row, loot)} />}</div>
    </div>
    {pickLevel && <select aria-label={`${boss.name} 난이도`} disabled={busy} value={row.difficulty} className={`${select} w-[88px]`}
      onChange={event => onDifficulty(row, event.target.value as Difficulty)}>
      {boss.levels.map(level => <option key={level.difficulty} value={level.difficulty}>{DIFFICULTY_LABEL[level.difficulty]}</option>)}
    </select>}
    <select aria-label={`${boss.name} 파티 인원`} value={row.partySize} disabled={busy} className={`${select} w-[62px]`} onChange={event => onParty(row, Number(event.target.value))}>
      {Array.from({ length: row.maxParty }, (_, index) => index + 1).map(size => <option key={size} value={size}>{size}명</option>)}
    </select>
    <div className="w-28 shrink-0 text-right max-sm:hidden">
      <p className={`font-bold tabular-nums ${boss.auto ? "text-ink-faint" : row.cleared ? "text-accent" : ""}`} title={boss.auto ? boss.note : `${number(row.share)} 메소`}>{boss.auto ? "—" : share}</p>
      <p className="text-xs tabular-nums text-ink-faint">{boss.auto ? "가격 미정" : boss.cycle === "season" ? "시즌 보상" : row.partySize > 1 ? `${eok(row.price)} ÷ ${row.partySize}` : "솔로 정가"}</p>
    </div>
    {edit ? <button type="button" className={`${square} border border-line-strong bg-surface-2 text-ink-muted hover:border-danger hover:text-danger`} aria-label={`${boss.name} 목록에서 삭제`}
      title={row.registered ? "게임 스케줄러에 남아 있어도 이 목록과 예상 수익에서 뺍니다." : "목록에서 삭제"} disabled={busy} onClick={() => onRemove(row)}><Trash /></button>
      : !row.cleared ? <button type="button" data-boss-check className={`${square} border-2 border-line-strong bg-surface-1 text-line-strong hover:border-accent hover:text-accent`} aria-label={`${boss.name} 처치 체크`}
        title="게임에서 잡았는데 아직 반영되지 않았으면 직접 체크하세요." disabled={busy} onClick={toggle}><Check /></button>
      : fromApi ? <span className="w-[72px] shrink-0 text-center text-[13px] font-medium text-success" title="넥슨 스케줄러에서 완료로 확인되었습니다.">넥슨 확인</span>
      : <button type="button" className={`h-11 w-[72px] shrink-0 rounded-lg border border-line-strong bg-surface-1 text-[13px] font-medium hover:bg-surface-3 disabled:opacity-50 ${focus}`}
        aria-label={`${boss.name} 체크 해제`} disabled={busy} onClick={() => onClear(row, false)}>체크 해제</button>}
  </li>;
}

/** 목록에서 삭제했지만 게임 스케줄러에는 아직 남아 있는 보스. 실수로 지웠으면 되돌린다. */
function HiddenBosses({ bosses, isBusy, onRestore }: { bosses: Boss[]; isBusy: (key: string) => boolean; onRestore: (boss: Boss) => void }) {
  if (!bosses.length) return null;
  return <div className="mt-3 flex flex-wrap items-center gap-x-2 text-xs text-ink-faint">
    <span>목록에서 삭제함(게임 스케줄러에는 남아 있음):</span>
    {bosses.map(boss => <button key={boss.key} type="button" className={`group flex min-h-11 items-center disabled:opacity-50 ${focus}`} aria-label={`${boss.name} 목록에 되돌리기`}
      disabled={isBusy(boss.key)} onClick={() => onRestore(boss)}>
      <span className="rounded-full border border-line-strong px-2.5 py-1 text-ink-muted group-hover:border-accent group-hover:text-accent">{boss.short} 되돌리기</span></button>)}
  </div>;
}

/** 목록에 없는 보스 고르기. 난이도를 누르면 그 난이도로 바로 넣는다. 하드 스우 미만 보스와 끝난 이벤트·시즌 보스는 뺀다(addableBosses). */
export function AddBoss({ options, isBusy, onAdd, single = false }: { /** 좁은 창에서 한 줄에 하나씩 보인다. */ single?: boolean; options: Boss[]; isBusy: (key: string) => boolean; onAdd: (boss: Boss, difficulty: Difficulty) => void }) {
  if (!options.length) return <p className="mt-3 rounded-xl bg-surface-2 px-4 py-3 text-sm text-ink-muted">더 추가할 보스가 없습니다.</p>;
  return <ul className={`mt-3 grid gap-2 ${single ? "" : "xl:grid-cols-2"}`} aria-label="추가할 보스">
    {options.map(boss => <li key={boss.key} className="flex items-center gap-3 rounded-xl border border-line bg-surface-2 p-2.5">
      <BossIcon boss={boss} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{boss.name}{boss.auto ? <span className="font-normal text-ink-muted"> · 이벤트·자동 감지</span> : boss.cycle !== "weekly" && <span className="font-normal text-ink-muted"> · {CYCLE_LABEL[boss.cycle]}</span>}</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {boss.levels.map(level => <button key={level.difficulty} type="button" disabled={isBusy(boss.key)} onClick={() => onAdd(boss, level.difficulty)}
            aria-label={`${boss.name} ${DIFFICULTY_LABEL[level.difficulty]} 추가`}
            className={`min-h-9 rounded-lg border border-line-strong bg-surface-1 px-2.5 text-xs font-semibold hover:border-accent hover:text-accent disabled:opacity-50 ${focus}`}>
            {DIFFICULTY_LABEL[level.difficulty]}{!boss.auto && <span className="ml-1 font-normal tabular-nums text-ink-muted">{eokShort(level.price)}</span>}</button>)}
        </div>
      </div>
    </li>)}
  </ul>;
}

/** 이 캐릭터의 보스 구성을 받을 캐릭터 고르기. */
function CopyBosses({ targets, saving, onCopy }: { targets: { id: string; name: string }[]; saving: boolean; onCopy: (ids: string[]) => void }) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const ids = targets.filter(row => picked.has(row.id)).map(row => row.id); const all = ids.length === targets.length;
  const chip = (on: boolean) => `min-h-11 rounded-lg border px-3 text-sm font-semibold disabled:opacity-50 ${focus} ${on ? "border-accent bg-accent/10 text-accent" : "border-line-strong bg-surface-1 hover:border-accent"}`;
  return <div role="group" aria-label="구성을 받을 캐릭터" className="mt-3 rounded-xl bg-surface-2 p-4">
    <p className="text-sm font-semibold">받을 캐릭터</p>
    <p className="mt-1 text-pretty text-[13px] text-ink-muted">받는 캐릭터의 보스 목록·난이도·인원을 이 캐릭터와 똑같이 바꿉니다. 처치 기록과 이번 주기에 이미 잡은 보스, 이벤트 보스는 그대로 둡니다.</p>
    <div className="mt-3 flex flex-wrap gap-2">
      {targets.map(row => <button key={row.id} type="button" aria-pressed={picked.has(row.id)} disabled={saving} className={chip(picked.has(row.id))}
        onClick={() => setPicked(current => { const next = new Set(current); if (!next.delete(row.id)) next.add(row.id); return next; })}>{row.name}</button>)}
    </div>
    <div className="mt-3 flex flex-wrap gap-2">
      <button type="button" className={`min-h-11 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-ink hover:brightness-110 disabled:opacity-40 max-sm:flex-1 ${focus}`} disabled={!ids.length || saving} onClick={() => onCopy(ids)}>
        {saving ? "복사하는 중…" : ids.length ? `${ids.length}명에게 복사` : "받을 캐릭터를 고르세요"}</button>
      {targets.length > 1 && <button type="button" className={`${button} min-h-11`} disabled={saving} onClick={() => setPicked(all ? new Set() : new Set(targets.map(row => row.id)))}>{all ? "모두 해제" : "모두 선택"}</button>}
    </div>
  </div>;
}

/**
 * 캐릭터 한 명의 보스 목록. 남은 보스를 위에 두고, 잡은 보스는 접어 둔다. 월간 보스(검은 마법사)는 초기화 주기가 달라 따로 둔다.
 * 캐릭터가 바뀌면 편집·펼침 상태를 처음으로 돌리도록 key를 캐릭터 id로 준다.
 */
export default function BossList({ rows, hidden, catalog, now, limit, sort, onSort, ordered, onMove, onResetOrder, isBusy, isCapped, whenOf, lootsOf, onLoot, notice, next, onNext, onRestore, onAdd, copyTargets, copying, onCopy, ...actions }: BossActions & {
  rows: BossRow[]; hidden: Boss[]; catalog: Boss[]; now: number; limit: number; sort: BossSort; onSort: (sort: BossSort) => void;
  /** 직접 정한 순서를 쓰는 중인지. onMove는 보이는 목록(keys)에서 from번째를 to번째로 옮긴다. */
  ordered: boolean; onMove: (keys: string[], from: number, to: number) => void; onResetOrder: () => void; isBusy: (key: string) => boolean;
  /** 메이플ID 판매 한도를 넘겨 계정 합계에서 빠지는 보스인지. */
  isCapped: (key: string) => boolean;
  /** 남은 보스의 이번 주 파티 일정("오늘 22:30"). */
  whenOf: (key: string) => string | null;
  /** 그 보스에서 이번 주기에 얻은 물욕템. onLoot는 추가·수정 창을 연다. */
  lootsOf: (row: BossRow) => LootView[]; onLoot: (row: BossRow, loot?: LootView) => void;
  /** 넥슨 응답이 불완전할 때의 안내. */
  notice?: React.ReactNode;
  /** 아직 남은 보스가 있는 다음 캐릭터 이름. */
  next: string | null; onNext: () => void; onRestore: (boss: Boss) => void; onAdd: (boss: Boss, difficulty: Difficulty) => void;
  /** 이 구성을 받을 수 있는 다른 캐릭터. onCopy는 저장에 성공하면 true를 준다. */
  copyTargets: { id: string; name: string }[]; copying: boolean; onCopy: (ids: string[]) => Promise<boolean>;
}) {
  const [edit, setEdit] = useState(false); const [openDone, setOpenDone] = useState(false); const [open, setOpen] = useState<"add" | "copy" | null>(null); const adding = open === "add";
  const { left, done, monthly, remaining, remainingAmount, finished } = bossSections(rows, sort, ordered);
  const item = (row: BossRow, slot: SortSlot) => <BossItem key={row.boss.key} sort={slot} row={row} loots={lootsOf(row)} onLoot={onLoot} when={row.cleared ? null : whenOf(row.boss.key)} capped={isCapped(row.boss.key)} busy={isBusy(row.boss.key)} edit={edit} now={now} {...actions} />;
  // 수익순은 금액으로 정해지므로 손잡이를 숨긴다.
  const list = (items: BossRow[]) => <SortableRows rows={items} keyOf={row => row.boss.key} nameOf={row => row.boss.name} enabled={sort === "base"} onMove={(from, to) => onMove(items.map(row => row.boss.key), from, to)} render={item} />;
  const segment = (on: boolean) => `h-9 rounded-lg px-3.5 text-sm font-semibold ${focus} ${on ? "bg-surface-3 text-ink" : "text-ink-muted hover:text-ink"}`;
  return <section className={`${card} max-sm:p-4`} aria-labelledby="boss-list-title">
    <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
      <h2 id="boss-list-title" className="text-base font-bold tracking-tight sm:text-lg">남은 보스 <span className="tabular-nums">{remaining}</span>
        <span className="ml-1.5 text-sm font-medium tabular-nums text-ink-muted">{eok(remainingAmount)}</span></h2>
      <div className="flex items-center gap-1.5 sm:gap-2">
        <div role="group" aria-label="정렬" className="flex gap-0.5 rounded-xl border border-line p-[3px] max-sm:hidden">
          <button type="button" aria-pressed={sort === "base"} className={segment(sort === "base")} onClick={() => onSort("base")}>{ordered ? "내 순서" : "기본순"}</button>
          <button type="button" aria-pressed={sort === "share"} className={segment(sort === "share")} onClick={() => onSort("share")}>수익순</button>
        </div>
        <button type="button" aria-pressed={sort === "share"} onClick={() => onSort(sort === "share" ? "base" : "share")}
          className={`h-11 rounded-lg border border-line-strong px-3 text-[13px] font-semibold sm:hidden ${focus} ${sort === "share" ? "bg-surface-3 text-ink" : "text-ink-muted"}`}>수익순</button>
        <button type="button" aria-pressed={edit} disabled={!rows.length} onClick={() => setEdit(!edit)} className={`${button} h-11 max-sm:px-3 max-sm:text-[13px]`}>
          <span className="sm:hidden">{edit ? "완료" : "편집"}</span><span className="max-sm:hidden">{edit ? "편집 끝내기" : "목록 편집"}</span></button>
      </div>
    </div>
    {notice}
    {!rows.length && <p className="rounded-xl border border-dashed border-line-strong bg-surface-2 px-4 py-8 text-center text-sm text-ink-muted">
      목록에 보스가 없습니다. 게임의 스케줄러에 주간 보스를 등록하거나 아래에서 직접 추가하세요.</p>}
    {finished && <div className="border-t border-line py-8 text-center">
      <p className="text-base font-bold">이번 주 보스를 모두 잡았습니다</p>
      {next && <button type="button" className={`mt-3.5 min-h-11 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-ink hover:brightness-110 ${focus}`} onClick={onNext}>남은 캐릭터 보기: {next}</button>}
    </div>}
    {left.length > 0 && list(left)}
    {monthly.length > 0 && <div role="group" aria-label="월간 보스">
      <p className="mb-2 mt-4 text-sm font-bold">월간 보스 <span className="text-[13px] font-medium text-ink-muted">매월 1일 0시 초기화 · 주간 {WEEKLY_BOSS_LIMIT}마리와 따로 셈</span></p>
      {list(monthly)}
    </div>}
    {done.length > 0 && <div className="mt-3 rounded-xl bg-surface-2 px-3 sm:px-4">
      <button type="button" aria-expanded={openDone} onClick={() => setOpenDone(!openDone)} className={`flex min-h-[52px] w-full flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl py-1.5 text-left text-sm ${focus}`}>
        <b>완료 {done.length}</b><span className="tabular-nums text-ink-muted">{eok(done.reduce((sum, row) => sum + (row.overLimit ? 0 : row.share), 0))}</span>
        {!openDone && <span className="flex flex-wrap gap-1 max-sm:hidden">{done.map(row => <BossIcon key={row.boss.key} boss={row.boss} size="sm" />)}</span>}
        <span className="ml-auto font-semibold text-ink-muted">{openDone ? "접기" : "펼치기"}</span>
      </button>
      {openDone && list(done)}
    </div>}
    <div className="mt-4 flex flex-wrap gap-2">
      <button type="button" aria-expanded={adding} onClick={() => setOpen(adding ? null : "add")} className={`${button} min-h-11 max-sm:flex-1`}>{adding ? "보스 추가 닫기" : "보스 추가"}</button>
      {copyTargets.length > 0 && rows.length > 0 && <button type="button" aria-expanded={open === "copy"} onClick={() => setOpen(open === "copy" ? null : "copy")} className={`${button} min-h-11 max-sm:flex-1`}>
        {open === "copy" ? "구성 복사 닫기" : <><span className="sm:hidden">구성 복사</span><span className="max-sm:hidden">이 구성을 다른 캐릭터에 복사</span></>}</button>}
    </div>
    {edit && ordered && <button type="button" onClick={onResetOrder} className={`${button} mt-2 min-h-11 max-sm:w-full`}>보스 순서 처음대로</button>}
    {open === "copy" && copyTargets.length > 0 && rows.length > 0 && <CopyBosses targets={copyTargets} saving={copying} onCopy={ids => void onCopy(ids).then(done => { if (done) setOpen(null); })} />}
    {adding && <AddBoss options={addableBosses(catalog, new Set(rows.map(row => row.boss.key)), now)} isBusy={isBusy} onAdd={onAdd} />}
    <HiddenBosses bosses={hidden} isBusy={isBusy} onRestore={onRestore} />
    <p className="mt-3 text-pretty text-xs leading-relaxed text-ink-faint">게임 스케줄러에 등록한 보스와 클리어 여부는 넥슨 Open API에서 5분마다 가져옵니다(게임 반영은 몇 분 늦을 수 있음). 아직 반영되지 않은 처치는 직접 체크하세요.
      결정석 몫은 1인 판매가 ÷ 인원(소수점 버림)이고, 예상 수익에는 몫이 큰 순서로 캐릭터당 주간 보스 {limit}마리까지만 넣습니다.
      이벤트·신규 보스는 게임 스케줄러에 나오면 자동으로 추가되고, 이벤트 기간이 끝나면 빠집니다.</p>
  </section>;
}
