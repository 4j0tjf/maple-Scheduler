"use client";

import { DIFFICULTY_LABEL, WEEKLY_BOSS_LIMIT, type Boss } from "@/data/bosses";
import { bossSections, bossTotals, isEventBoss, type BossRow } from "@/services/boss-plan";
import type { CharacterView } from "@/services/client";
import { CRYSTAL_LIMIT, type CapGroup } from "@/services/crystal-cap";
import BossIcon from "./BossIcon";
import CharacterAvatar from "./CharacterAvatar";
import { card, eok, eokShort, number } from "./ui";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
// 가로로 넘기는 칸 안쪽에서는 바깥 테두리가 잘리므로 안으로 그린다.
const focusInside = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent";
/** 열 순서: 주간 → 이벤트(시즌·자동 감지) → 월간. 묶음이 바뀌는 열에는 왼쪽에 선을 긋는다. */
const groupOfBoss = (boss: Boss) => isEventBoss(boss) ? 1 : boss.cycle === "monthly" ? 2 : 0;
const describe = (row: BossRow) => `${DIFFICULTY_LABEL[row.difficulty]}${row.partySize > 1 ? ` ${row.partySize}명` : ""}`;

/** 남은 수익. 남은 보스가 없으면 "–". */
const rest = (rows: BossRow[] | null) => { const sections = rows && bossSections(rows); return !sections ? "—" : sections.remaining ? eokShort(sections.remainingAmount) : "–"; };

type Entry = { character: CharacterView; rows: BossRow[] | null };
type Actions = { excluded: ReadonlySet<string>; isBusy: (id: string, key: string) => boolean; onClear: (id: string, row: BossRow, cleared: boolean) => void; onPick: (id: string) => void };

function Cell({ name, row, capped, busy, onToggle }: { name: string; row: BossRow; capped: boolean; busy: boolean; onToggle: () => void }) {
  const detail = `${row.boss.name} ${describe(row)} · ${row.boss.auto ? "가격 미정" : `${number(row.share)} 메소`}${row.overLimit ? ` · 주간 ${WEEKLY_BOSS_LIMIT}마리 초과(수익 제외)` : capped ? ` · 계정 한도 ${CRYSTAL_LIMIT}개 초과(합계 제외)` : ""}`;
  const box = "grid h-11 w-full place-items-center rounded-lg border text-xs font-semibold leading-tight";
  const check = <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="size-[18px]"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
  // 넥슨이 완료로 확인한 처치는 풀 수 없다.
  if (row.cleared && row.clearSource === "api") return <span role="img" aria-label={`${name} ${row.boss.name} 처치함(넥슨 확인)`} title={`${detail} · 넥슨 확인`} className={`${box} border-transparent bg-success/10 text-success`}>{check}</span>;
  // 저장 중에 disabled로 두면 키보드 초점을 잃으므로 aria-disabled만 준다(중복 저장은 onClear가 막는다).
  return <button type="button" aria-pressed={row.cleared} aria-disabled={busy} aria-label={`${name} ${row.boss.name} ${describe(row)} 처치`} title={detail} onClick={onToggle}
    className={`${box} ${focusInside} ${busy ? "opacity-50" : row.overLimit || capped ? "opacity-60" : ""} ${row.cleared ? "border-transparent bg-accent/10 text-accent hover:border-accent" : "border-line-strong bg-surface-1 hover:border-accent hover:text-accent"}`}>
    {row.cleared ? check : <span>{DIFFICULTY_LABEL[row.difficulty]}{row.partySize > 1 && <span className="block font-medium text-ink-muted">{row.partySize}명</span>}</span>}
  </button>;
}

/** "5/12"와 완료 표시. 캐릭터 탭과 같은 기준이다. */
function Progress({ rows }: { rows: BossRow[] | null }) {
  if (!rows) return <span className="text-ink-muted">—</span>;
  const { count, clearedCount } = bossTotals(rows).weekly; const { finished } = bossSections(rows);
  return <span className={`tabular-nums ${finished ? "text-success" : "text-ink-muted"}`}>{clearedCount}/{count}{finished && " 완료"}</span>;
}

/** 메이플ID의 주간 결정석 판매 한도. 진한 막대는 잡은 것, 옅은 막대는 목록 전체다. */
function Limit({ group }: { group: CapGroup }) {
  const width = (count: number) => ({ width: `${Math.min(100, count / CRYSTAL_LIMIT * 100)}%` });
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-muted" title="메이플ID마다 한 주에 팔 수 있는 주간 보스 결정석 수입니다. 이벤트 보스와 월간 보스는 세지 않습니다.">
    <span>주간 결정석 판매 한도</span>
    <span aria-hidden className="relative h-2 w-28 overflow-hidden rounded-full bg-surface-3 sm:w-36"><span className="absolute inset-y-0 left-0 bg-line-strong" style={width(group.count)} /><span className={`absolute inset-y-0 left-0 ${group.over ? "bg-warning" : "bg-accent"}`} style={width(group.clearedCount)} /></span>
    <span className="tabular-nums">처치 {group.clearedCount} · 목록 <strong className={group.over ? "text-warning" : "text-ink"}>{group.count} / {CRYSTAL_LIMIT}</strong></span>
    {group.over > 0 && <span className="tabular-nums text-warning">{group.over}개 초과 · {eokShort(group.overAmount)} 제외</span>}
  </div>;
}

/**
 * 모든 캐릭터의 보스를 한 번에 본다. 넓은 화면은 캐릭터 × 보스 표, 좁은 화면은 캐릭터마다 남은 보스만 모은 카드다.
 * 결정석 판매 한도를 같이 쓰는 묶음(메이플ID)마다 구역을 나눈다.
 * 칸을 누르면 바로 처치로 체크하고, 캐릭터 이름을 누르면 그 캐릭터의 목록을 연다.
 */
export default function BossOverview({ entries, groups, catalog, onlyLeft, ...actions }: Actions & { entries: Entry[]; groups: CapGroup[]; catalog: Boss[]; onlyLeft: boolean }) {
  const shown = entries.filter(({ rows }) => !onlyLeft || !rows || bossSections(rows).remaining > 0);
  // 열은 거르기 전 모든 캐릭터에서 모은다. 캐릭터를 걸러도 표 모양이 바뀌지 않는다.
  const used = new Set(entries.flatMap(({ rows }) => rows?.map(row => row.boss.key) ?? []));
  const columns = catalog.filter(boss => used.has(boss.key)).sort((a, b) => groupOfBoss(a) - groupOfBoss(b));
  if (!columns.length) return <section className={`${card} py-10 text-center text-sm text-ink-muted`} aria-label="전체 현황">{entries.some(({ rows }) => rows) ? "목록에 보스가 있는 캐릭터가 없습니다. 캐릭터 화면에서 보스를 추가하세요." : "보스 정보를 불러오는 중…"}</section>;
  if (!shown.length) return <section className={`${card} py-10 text-center`} aria-label="전체 현황"><p className="text-base font-bold">모든 캐릭터가 이번 주 보스를 끝냈습니다</p></section>;
  return <div className="space-y-5">
    {groups.map(group => {
      const mine = entries.filter(({ character }) => group.ids.includes(character.id)); const rows = shown.filter(entry => mine.includes(entry));
      return rows.length > 0 && <Group key={group.key} group={group} entries={mine} shown={rows} columns={columns} {...actions} />; })}
    <p className="px-1 text-xs text-ink-faint max-lg:hidden">칸을 누르면 처치로 체크합니다. <span className="text-success">초록 체크</span>는 넥슨에서 확인한 처치, <span className="text-accent">주황 체크</span>는 직접 체크한 처치(다시 누르면 해제)입니다.</p>
  </div>;
}

function Group({ group, entries, shown, columns, excluded, isBusy, onClear, onPick }: Actions & { group: CapGroup; entries: Entry[]; shown: Entry[]; columns: Boss[] }) {
  const divided = (index: number) => index > 0 && groupOfBoss(columns[index]) !== groupOfBoss(columns[index - 1]);
  const header = <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5">
    <h2 className="text-base font-bold tracking-tight lg:text-lg">{group.label} <span className="text-sm font-medium text-ink-muted">{entries.length}명</span></h2><Limit group={group} /></div>;
  return <section aria-label={`${group.label} 전체 현황`}>
    <div className={`${card} max-lg:hidden`}>
      <div className="mb-4">{header}</div>
      <div tabIndex={0} role="group" aria-label="캐릭터별 보스 표" className={`relative overflow-x-auto ${focusInside}`}>
        <table className="w-full table-fixed border-separate border-spacing-0 text-[13px]" style={{ minWidth: 236 + columns.length * 57 }}>
          <thead><tr className="text-ink-muted">
            <th scope="col" className="sticky left-0 z-10 w-[160px] bg-surface-1 pb-2 text-left align-bottom font-semibold">캐릭터</th>
            {columns.map((boss, index) => <th key={boss.key} scope="col" title={boss.name} className={`px-0.5 pb-2 text-xs font-semibold ${divided(index) ? "border-l border-line" : ""}`}>
              <span className="flex flex-col items-center gap-1"><BossIcon boss={boss} size="sm" /><span className="w-full truncate">{boss.short}</span></span></th>)}
            <th scope="col" className="w-[76px] pb-2 text-right align-bottom font-semibold">남은 수익</th>
          </tr></thead>
          <tbody>{shown.map(({ character, rows }) => <tr key={character.id}>
            <th scope="row" className="sticky left-0 z-10 border-t border-line bg-surface-1 p-0 text-left font-normal">
              <button type="button" title={`${character.name} 목록 열기`} onClick={() => onPick(character.id)} className={`flex min-h-14 w-full items-center gap-2.5 rounded-lg pr-2 text-left hover:text-accent ${focusInside}`}>
                <CharacterAvatar name={character.name} image={character.image} size="sm" />
                <span className="min-w-0"><span className="block truncate text-sm font-semibold">{character.name}</span>
                  <span className="block truncate text-xs font-medium text-ink-muted">{character.level != null && `Lv.${character.level} · `}<Progress rows={rows} /></span></span>
              </button></th>
            {columns.map((boss, index) => { const row = rows?.find(item => item.boss.key === boss.key);
              return <td key={boss.key} className={`border-t border-line px-[3px] py-1.5 text-center ${divided(index) ? "border-l" : ""}`}>
                {row ? <Cell name={character.name} row={row} capped={excluded.has(`${character.id}|${boss.key}`)} busy={isBusy(character.id, boss.key)} onToggle={() => onClear(character.id, row, !row.cleared)} /> : <span className="text-ink-faint"><span aria-hidden>–</span><span className="sr-only">목록에 없음</span></span>}</td>; })}
            <td className="border-t border-line text-right text-[15px] font-bold tabular-nums">{rest(rows)}</td>
          </tr>)}</tbody>
          <tfoot><tr className="font-semibold text-ink-muted">
            <th scope="row" className="sticky left-0 z-10 border-t border-line-strong bg-surface-1 py-2.5 text-left">남은 캐릭터</th>
            {columns.map((boss, index) => { const count = entries.filter(({ rows }) => rows?.some(row => row.boss.key === boss.key && !row.cleared && !row.overLimit)).length;
              return <td key={boss.key} className={`border-t border-line-strong text-center tabular-nums ${divided(index) ? "border-l border-l-line" : ""}`}>{count ? `${count}명` : "–"}</td>; })}
            <td className="border-t border-line-strong" />
          </tr></tfoot>
        </table>
      </div>
    </div>

    <div className="mb-2.5 lg:hidden">{header}</div>
    <ul className="grid items-start gap-2.5 sm:grid-cols-2 lg:hidden">{shown.map(({ character, rows }) => { const open = (rows?.filter(row => !row.cleared) ?? []).sort((a, b) => groupOfBoss(a.boss) - groupOfBoss(b.boss));
      return <li key={character.id} className="min-w-0 rounded-2xl border border-line bg-surface-1 px-3.5 py-1 shadow-card">
        <button type="button" title={`${character.name} 목록 열기`} onClick={() => onPick(character.id)} className={`flex min-h-12 w-full items-center gap-2 rounded-lg text-left ${focus}`}>
          <CharacterAvatar name={character.name} image={character.image} size="sm" />
          <span className="min-w-0 truncate text-[15px] font-bold">{character.name}</span><span className="shrink-0 text-[13px] font-medium"><Progress rows={rows} /></span>
          <span className="ml-auto shrink-0 text-[15px] font-bold tabular-nums">{rest(rows)}</span>
        </button>
        {open.length > 0 && <div className="grid grid-cols-4 gap-1.5 pb-2.5 pt-0.5">{open.map(row => <button key={row.boss.key} type="button" disabled={isBusy(character.id, row.boss.key)} onClick={() => onClear(character.id, row, true)}
          aria-label={`${character.name} ${row.boss.name} ${describe(row)} 처치 체크`} title={row.boss.auto ? row.boss.note : eok(row.share)}
          className={`min-h-12 min-w-0 rounded-lg border border-line-strong bg-surface-2 px-0.5 text-[13px] font-semibold leading-tight disabled:opacity-50 ${row.overLimit || excluded.has(`${character.id}|${row.boss.key}`) ? "opacity-60" : ""} ${focus}`}>
          <span className="block truncate">{row.boss.short}</span><span className="block truncate text-xs font-medium text-ink-muted">{describe(row)}</span></button>)}</div>}
      </li>; })}</ul>
  </section>;
}
