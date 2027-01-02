"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { levelOf, maxPartyOf, WEEKLY_BOSS_LIMIT, type Boss, type Difficulty } from "@/data/bosses";
import { incomeByMonth, type IncomeRow, type MonthIncome } from "@/services/boss-income";
import { bossOrder, bossRows, bossSections, bossTotals, copyPlan, DEFAULT_SETTING, hiddenBosses, moveBoss, orderRows, restoreBoss, type BossClearView, type BossRow, type BossSettingView, type BossSort, type BossState } from "@/services/boss-plan";
import { planLabel, weekSchedule, type BossPlanView } from "@/services/boss-schedule";
import { api, ApiError, errorText, type CharacterView } from "@/services/client";
import { capWeek, CRYSTAL_LIMIT, MAPLE_IDS, mapleIdLabel } from "@/services/crystal-cap";
import { bossCatalog, type EventBossView } from "@/services/event-bosses";
import type { LootView } from "@/services/loot";
import { monthStart, nextReset, weekLabel, weekStart } from "@/services/period";
import BossList from "./BossList";
import BossOverview from "./BossOverview";
import BossSchedule from "./BossSchedule";
import LastWeek from "./LastWeek";
import LootDialog, { type LootTarget } from "./LootDialog";
import LootMonth from "./LootMonth";
import LootSplit, { type SplitOverview } from "./LootSplit";
import CharacterAvatar from "./CharacterAvatar";
import NexonKey from "./NexonKey";
import { button, card, eok, eokShort, field, number, primary, smallButton } from "./ui";

type BossCharacter = { id: string; level: number | null; image: string | null; className: string | null; world: string | null;
  state: BossState | null; syncedAt: number | null; error: string | null; settings: Record<string, BossSettingView>; clears: Record<string, BossClearView>; plans: Record<string, BossPlanView> };
type BossData = { now: number; nexon: boolean; characters: BossCharacter[]; income: IncomeRow[]; events?: EventBossView[]; loot: LootView[]; /** 직접 정한 보스 순서. 비어 있으면 기본 순서다. */ order: string[] };
const TAB = "maple-scheduler-boss-tab-v1";
const left = (ms: number) => { const hours = Math.max(0, Math.floor(ms / 3600_000)); return hours >= 24 ? `${Math.floor(hours / 24)}일 ${hours % 24}시간` : `${hours}시간 ${Math.floor(ms / 60_000) % 60}분`; };
const ago = (at: number | null, now: number) => {
  if (!at) return "아직 받지 않음";
  const minutes = Math.floor((now - at) / 60_000);
  return minutes < 1 ? "방금" : minutes < 60 ? `${minutes}분 전` : minutes < 1440 ? `${Math.floor(minutes / 60)}시간 전` : new Date(at).toLocaleDateString("ko-KR");
};

/** 캐릭터 등록. 계정의 넥슨 API 키로 캐릭터를 찾아 이미지·레벨을 함께 저장한다(다른 넥슨 ID의 캐릭터도 이름으로 찾는다). */
function RegisterForm({ onDone, onCancel }: { onDone: (character: CharacterView, warning: string | null) => void; onCancel?: () => void }) {
  const [name, setName] = useState(""); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const { character, warning } = await api<{ character: CharacterView; warning: string | null }>("/api/characters", null, { method: "POST", body: JSON.stringify({ name }) });
      setName(""); onDone(character, warning);
    } catch (failure) { setError(errorText(failure, "등록하지 못했습니다.")); }
    finally { setBusy(false); }
  }
  return <form className="flex flex-wrap items-center gap-2" onSubmit={event => void submit(event)}>
    <input className={`${field} w-48`} aria-label="등록할 캐릭터명" placeholder="게임 캐릭터명" value={name} maxLength={12} required autoFocus onChange={event => setName(event.target.value)} />
    <button className={primary} disabled={busy}>{busy ? "넥슨에서 찾는 중…" : "등록"}</button>
    {onCancel && <button type="button" className={button} onClick={onCancel}>취소</button>}
    {error && <p role="alert" className="basis-full text-sm text-warning">{error}</p>}
  </form>;
}

/** 캐릭터 메모. 입력을 멈추면 0.8초 뒤 저장한다. */
function Memo({ character, onSaved }: { character: CharacterView; onSaved: (memo: string) => void }) {
  const [text, setText] = useState(character.memo); const [state, setState] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null); const latest = useRef(text);
  const save = useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const memo = latest.current; setState("saving");
    try { await api(`/api/characters?id=${character.id}`, null, { method: "PATCH", body: JSON.stringify({ memo }) }); onSaved(memo); setState(latest.current === memo ? "saved" : "dirty"); }
    catch { setState("error"); }
  }, [character.id, onSaved]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return <label className="mt-4 block">
    <span className="flex items-baseline justify-between text-xs font-semibold text-ink-muted">메모
      <span className={`font-normal ${state === "error" ? "text-warning" : "text-ink-faint"}`} aria-live="polite">
        {state === "saving" ? "저장 중…" : state === "dirty" ? "입력 중" : state === "error" ? "저장 실패 · 다시 입력하면 재시도" : "저장됨"}</span></span>
    <textarea className={`${field} mt-1 h-24 w-full resize-y`} maxLength={2000} value={text} placeholder="남은 보스, 할 일 등을 적어 두세요."
      onChange={event => { setText(event.target.value); latest.current = event.target.value; setState("dirty");
        if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => void save(), 800); }}
      onBlur={() => { if (timer.current) void save(); }} />
  </label>;
}

const shortDate = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
/**
 * 계정 전체 보스 수익 종합. 한 달의 주(목~수)별 결정석 수익과 물욕템, 월간 보스, 그 달 총 수익. 물욕템을 누르면 그 달 내역을 연다. 이번 주가 든 달을 먼저 보이고 ‹ ›로 지난 달을 본다.
 * 주는 시작일(목요일)이 속한 달에 넣는다(10/29~11/4 주는 10월).
 */
function IncomeSummary({ months, now, onLoot }: { months: MonthIncome[]; now: number; onLoot: (month: string) => void }) {
  const home = Math.max(0, months.findIndex(month => month.weeks.some(week => week.current)));
  const [offset, setOffset] = useState(0);
  const index = Math.min(months.length - 1, Math.max(0, home + offset)); const month = months[index];
  if (!month) return null;
  const title = Number(month.month.slice(5, 7)); const best = Math.max(1, ...month.weeks.map(week => week.amount));
  const range = month.weeks.length ? `${shortDate(month.weeks[0].start)} ~ ${shortDate(month.weeks.at(-1)!.end)}` : "";
  const value = (amount: number) => <span className="font-semibold tabular-nums" title={`${number(amount)} 메소`}>{amount > 0 ? eokShort(amount) : "-"}</span>;
  const arrow = "grid size-9 place-items-center rounded-md text-ink-muted hover:bg-surface-3 hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent";
  return <section className={card} aria-labelledby="income-title">
    <div className="flex items-center justify-between gap-2">
      <h2 id="income-title" className="text-sm font-bold">종합 <span className="font-medium text-ink-muted">({range})</span></h2>
      <div className="flex gap-0.5">
        <button type="button" className={arrow} aria-label="지난 달" disabled={index >= months.length - 1} onClick={() => setOffset(index + 1 - home)}>‹</button>
        <button type="button" className={arrow} aria-label="다음 달" disabled={index <= 0} onClick={() => setOffset(index - 1 - home)}>›</button>
      </div>
    </div>
    <ul className="mt-2 space-y-2.5 text-sm">
      {month.weeks.map(week => <li key={week.start}>
        <p className="flex items-baseline justify-between gap-2">
          <span className={week.current ? "font-semibold text-info" : "text-ink-muted"}>{shortDate(week.start)} ~ {shortDate(week.end)}{week.current && <span className="ml-1 text-xs">(이번 주)</span>}</span>
          {value(week.amount)}
        </p>
        <div aria-hidden className="mt-1 h-1 overflow-hidden rounded-full bg-surface-3"><div className={`h-full ${week.current ? "bg-accent" : "bg-line-strong"}`} style={{ width: `${week.amount / best * 100}%` }} /></div>
      </li>)}
      <li><button type="button" className="-mx-2 flex min-h-9 w-[calc(100%+1rem)] items-center justify-between gap-2 rounded-lg px-2 text-left hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent" title={`${title}월 물욕템 내역`} onClick={() => onLoot(month.month)}>
        <span className="font-semibold text-accent">물욕템{month.unsold > 0 && <span className="ml-1.5 text-xs font-medium text-ink-muted">판매 전 {month.unsold}개</span>}</span>
        <span>{value(month.loot)}<span aria-hidden className="ml-1.5 text-ink-faint">›</span></span></button></li>
      <li className="flex items-baseline justify-between gap-2"><span className="font-semibold text-accent">월간 보스</span>{value(month.monthly)}</li>
    </ul>
    <p className="mt-3 flex items-baseline justify-between gap-2 border-t border-line pt-3">
      <span className="text-sm font-bold">{month.month === monthStart(now).slice(0, 7) ? "이번 달" : `${title}월`} 총 수익</span>
      <span className="text-lg font-bold tabular-nums text-accent" title={`${number(month.total)} 메소`}>{month.total > 0 ? eokShort(month.total) : "-"}</span>
    </p>
  </section>;
}

/** 휴대폰의 ⋮ 메뉴(SchedulerApp)에서 부르는 동작. */
export type BossPanelHandle = { refresh: () => void; register: () => void };
/** 화면 아래에 잠깐 뜨는 알림. undo를 누르면 방금 한 변경을 되돌린다. */
type Toast = { id: number; text: string; undo: () => void; ms: number };
const TOAST_MS = 8_000;
/** 구성 복사는 바뀌는 것이 많아 결과를 살펴볼 시간을 더 준다. */
const COPY_TOAST_MS = 20_000;
/** 마지막으로 본 화면(캐릭터별 · 전체 현황 · 파티 일정)을 이 브라우저에 남긴다. */
const VIEW = "scheduler-boss-view";
type ViewMode = "list" | "all" | "plan";
/** 캐릭터 id → 보스 key → 설정. */
type SettingChanges = Record<string, Record<string, BossSettingView>>;

/**
 * 주간 보스 탭. 화면은 캐릭터별, 전체 현황(BossOverview), 파티 일정(BossSchedule) 셋이고 마지막에 본 쪽을 기억한다.
 * 캐릭터별은 위에서부터 이번 주 요약, 캐릭터 선택, 고른 캐릭터의 보스 목록(남은 보스 먼저), 캐릭터 정보·메모, 종합 수익이다.
 * 보스 목록과 클리어 여부는 넥슨 스케줄러 API(게임의 스케줄러 등록 상태)에서 가져오고, 직접 추가·체크도 할 수 있다.
 */
export default function BossPanel({ ref, characters, nexonVersion, onCharactersChanged, onCharacterUpdated, onReorder, onUnauthorized, onNexonKeyChanged }: {
  ref?: React.Ref<BossPanelHandle>;
  characters: CharacterView[]; onCharactersChanged: (select?: string) => void; onCharacterUpdated: (id: string, patch: Partial<CharacterView>) => void; onUnauthorized: () => void;
  /** 화면의 캐릭터 순서만 바꾼다. 저장은 이 화면이 한다. */
  onReorder: (ids: string[]) => void;
  /** 계정의 넥슨 API 키를 바꿀 때마다 올라가는 값. 바뀌면 보스 정보를 다시 받는다. */
  nexonVersion: number; onNexonKeyChanged: () => void;
}) {
  const [data, setData] = useState<BossData | null>(null); const [loading, setLoading] = useState(false); const [error, setError] = useState("");
  // 마지막으로 본 캐릭터 탭(이 브라우저). 로그인 뒤에만 그리는 화면이라 처음부터 저장소를 읽어도 된다.
  const [preferred, setPreferred] = useState<string | null>(() => { try { return localStorage.getItem(TAB); } catch { return null; } });
  const [registering, setRegistering] = useState(false);
  // 저장 중인 "캐릭터|보스". 다른 보스는 기다리지 않고 이어서 체크할 수 있다.
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set()); const [notice, setNotice] = useState("");
  const [toast, setToast] = useState<Toast | null>(null); const toastId = useRef(0);
  const [sort, setSort] = useState<BossSort>("base"); const [moving, setMoving] = useState(false);
  const [mode, setMode] = useState<ViewMode>(() => { try { const saved = localStorage.getItem(VIEW); return saved === "all" || saved === "plan" ? saved : "list"; } catch { return "list"; } });
  const [onlyLeft, setOnlyLeft] = useState(false); const [lastWeek, setLastWeek] = useState(false);
  // 물욕템 추가·수정 창과 그 달 내역 창. 내역·지난주 기록 위에 추가 창이 겹쳐 열린다.
  const [lootTarget, setLootTarget] = useState<LootTarget | null>(null); const [lootMonth, setLootMonth] = useState<string | null>(null);
  // 보스 분배 추천. 보스 정보와 따로 받아 분배 사이트가 느리거나 꺼져 있어도 이 화면은 그대로 쓴다.
  const [split, setSplit] = useState<SplitOverview | null>(null); const [splitOpen, setSplitOpen] = useState(false);
  const [copying, setCopying] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  // 순서만 바꿨을 때는 다시 받지 않도록 정렬해서 비교한다.
  const ids = characters.map(row => row.id).sort().join(",");
  const loadSplit = useCallback(async () => {
    try { setSplit(await api<SplitOverview>("/api/loot/split")); }
    catch (failure) { if (failure instanceof ApiError && failure.status === 401) onUnauthorized(); else setSplit(null); }
  }, [onUnauthorized]);
  const load = useCallback(async (refresh = false, only?: string) => {
    setLoading(true); setError(""); void loadSplit();
    try {
      const query = new URLSearchParams({ ...(refresh ? { refresh: "1" } : {}), ...(only ? { character: only } : {}) });
      const next = await api<BossData>(`/api/bosses?${query}`);
      setData(next); setNow(next.now);
      for (const row of next.characters) onCharacterUpdated(row.id, { level: row.level, image: row.image, className: row.className, world: row.world });
    } catch (failure) { if (failure instanceof ApiError && failure.status === 401) onUnauthorized(); else setError(errorText(failure, "보스 정보를 불러오지 못했습니다.")); }
    finally { setLoading(false); }
  }, [loadSplit, onCharacterUpdated, onUnauthorized]);
  // 캐릭터가 바뀔 때(등록·해제)와 넥슨 API 키를 바꿨을 때 다시 받고, 5분마다 넥슨 저장본을 새로 받는다.
  useEffect(() => {
    const first = setTimeout(() => void load(), 0); const timer = setInterval(() => void load(), 5 * 60_000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [load, ids, nexonVersion]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(timer); }, []);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(null), toast.ms); return () => clearTimeout(timer); }, [toast]);
  // 저장이 끝난 뒤(실패·실행 취소)에도 가장 새 값을 보도록 따로 들고 있는다.
  const latest = useRef(data); useEffect(() => { latest.current = data; }, [data]);
  useImperativeHandle(ref, () => ({ refresh: () => void load(true), register: () => setRegistering(true) }), [load]);
  const selected = characters.find(row => row.id === preferred)?.id ?? characters[0]?.id ?? null;
  function choose(id: string) { setPreferred(id); try { localStorage.setItem(TAB, id); } catch { /* 이번 화면에서만 */ } }
  function show(next: ViewMode) { setMode(next); try { localStorage.setItem(VIEW, next); } catch { /* 이번 화면에서만 */ } }

  // 보스 목록: src/data/bosses.ts + 이벤트 기간 + 넥슨 스케줄러에서 자동으로 찾은 보스.
  const catalog = useMemo(() => bossCatalog(data?.events ?? []), [data?.events]);
  const views = useMemo(() => new Map((data?.characters ?? []).map(row => [row.id, {
    row, rows: bossRows(row.state, row.settings, row.clears, now, catalog), hidden: hiddenBosses(row.state, row.settings, row.clears, now, catalog) }])), [data, now, catalog]);
  // 메이플ID별 결정석 판매 한도. 캐릭터 자신의 수익에는 넣지 않고 계정 합계에서만 뺀다.
  const cap = useMemo(() => capWeek(characters.map(row => ({ id: row.id, owner: row, rows: views.get(row.id)?.rows ?? [] }))), [characters, views]);
  const account = useMemo(() => {
    let cleared = 0, planned = 0, monthly = 0, done = 0, total = 0, monthlyDone = 0, monthlyTotal = 0;
    for (const { rows } of views.values()) {
      for (const row of rows) if (row.boss.cycle === "monthly") { monthlyTotal += 1; if (row.cleared) monthlyDone += 1; }
      const totals = bossTotals(rows);
      cleared += totals.weekly.cleared; planned += totals.weekly.planned; monthly += totals.monthly.cleared;
      done += totals.weekly.clearedCount; total += totals.weekly.count;
    }
    cleared -= cap.clearedCut; planned -= cap.plannedCut;
    return { cleared, planned, monthly, done, total, monthlyDone, monthlyTotal };
  }, [views, cap]);
  const schedule = useMemo(() => weekSchedule((data?.characters ?? []).map(row => ({ id: row.id, rows: views.get(row.id)?.rows ?? [], plans: row.plans })), now), [data, views, now]);
  // 종합 표. 지난 주기는 저장된 처치 기록, 이번 주·이번 달은 위 합계(방금 체크한 처치 포함)와 같은 값을 쓴다.
  const months = useMemo(() => {
    if (!data) return [];
    const week = weekStart(now); const month = monthStart(now);
    const past = data.income.filter(row => row.period !== (row.cycle === "monthly" ? month : week));
    return incomeByMonth([...past, { characterId: "", period: week, cycle: "weekly", amount: account.cleared, count: 0, dropped: 0 },
      { characterId: "", period: month, cycle: "monthly", amount: account.monthly, count: 0, dropped: 0 }], now, data.loot);
  }, [data, now, account]);

  function patchCharacter(id: string, change: (row: BossCharacter) => BossCharacter) {
    setData(current => current && { ...current, characters: current.characters.map(row => row.id === id ? change(row) : row) });
  }
  /**
   * 보스 하나를 바꾼다. 화면을 먼저 바꾸고 저장하며, 실패하면 그 보스만 되돌린다(그사이 체크한 다른 보스는 그대로).
   * undo를 주면 저장한 뒤 실행 취소가 있는 알림을 띄운다.
   */
  async function act(id: string, boss: Boss, request: () => Promise<unknown>, optimistic: (character: BossCharacter) => BossCharacter, undo?: { text: string; request: () => Promise<unknown> }) {
    const before = latest.current?.characters.find(row => row.id === id); const token = `${id}|${boss.key}`;
    if (!before || busy.has(token)) return;
    setBusy(current => new Set(current).add(token)); setNotice(""); setToast(null); patchCharacter(id, optimistic);
    try {
      await request();
      if (undo) setToast({ id: ++toastId.current, ms: TOAST_MS, text: undo.text, undo: () => void act(id, boss, undo.request, character => restoreBoss(character, before, boss.key)) });
    } catch (failure) {
      patchCharacter(id, character => restoreBoss(character, before, boss.key));
      if (failure instanceof ApiError && failure.status === 401) onUnauthorized(); else setNotice(`${boss.name} 변경을 저장하지 못했습니다: ${errorText(failure)}`);
    } finally { setBusy(current => { const next = new Set(current); next.delete(token); return next; }); }
  }
  const patchBoss = (id: string, boss: Boss, body: object) => () => api("/api/bosses", null, { method: "PATCH", body: JSON.stringify({ character: id, boss: boss.key, ...body }) });
  const postClear = (id: string, row: BossRow, cleared: boolean) => () => api("/api/bosses", null, { method: "POST", body: JSON.stringify({ character: id, boss: row.boss.key, difficulty: row.difficulty, cleared }) });
  const setting = (character: BossCharacter, key: string): BossSettingView => character.settings[key] ?? DEFAULT_SETTING;
  const change = (id: string, boss: Boss, body: Partial<BossSettingView>, text?: string) => {
    const before = latest.current?.characters.find(row => row.id === id); if (!before) return;
    const old = setting(before, boss.key);
    // 되돌릴 때는 바꾸기 전 설정을 모두 보낸다(삭제하면 서버가 난이도·직접 추가 표시도 지운다).
    void act(id, boss, patchBoss(id, boss, body), character => {
      const settings = { ...character.settings, [boss.key]: { ...setting(character, boss.key), ...body } };
      const clear = character.clears[boss.key];
      return { ...character, settings, clears: clear && body.partySize ? { ...character.clears, [boss.key]: { ...clear, partySize: body.partySize } } : character.clears };
    }, text ? { text, request: patchBoss(id, boss, { difficulty: old.difficulty, partySize: old.partySize, added: old.added, hidden: old.hidden ?? false }) } : undefined);
  };
  const onParty = (id: string, row: BossRow, partySize: number) => change(id, row.boss, { partySize });
  const onDifficulty = (id: string, row: BossRow, difficulty: Difficulty) => change(id, row.boss, { difficulty, partySize: Math.min(row.partySize, maxPartyOf(row.boss, difficulty)) });
  const onClear = (id: string, row: BossRow, cleared: boolean) => void act(id, row.boss, postClear(id, row, cleared), character => {
    const clears = { ...character.clears };
    if (cleared) clears[row.boss.key] = { period: row.period, difficulty: row.difficulty, partySize: row.partySize, price: levelOf(row.boss, row.difficulty)!.price, source: "manual" };
    else delete clears[row.boss.key];
    return { ...character, clears };
  }, { text: `${mode !== "list" ? `${characters.find(item => item.id === id)?.name} ` : ""}${row.boss.name} ${cleared ? "처치 완료" : "체크 해제"}`, request: postClear(id, row, !cleared) });
  // 삭제: 게임 스케줄러에 등록돼 있어도 목록에서 뺀다(챌린저스 월드가 끝난 뒤에도 넥슨 API에 남는 시즌 보스 등).
  const onRemove = (id: string, row: BossRow) => change(id, row.boss, { hidden: true, added: false, difficulty: null }, `${row.boss.name} 목록에서 삭제`);
  const onRestore = (id: string, boss: Boss) => change(id, boss, { hidden: false });
  const onAdd = (id: string, boss: Boss, difficulty: Difficulty) => change(id, boss, { added: true, difficulty, hidden: false }, `${boss.name} 목록에 추가`);
  /** 보스 하나의 파티 일정을 저장한다(null이면 삭제). 화면을 먼저 바꾸고, 실패하면 그 일정만 되돌린다. */
  async function savePlan(id: string, boss: Boss, plan: BossPlanView | null, text?: string) {
    const before = latest.current?.characters.find(row => row.id === id)?.plans[boss.key] ?? null; const token = `${id}|${boss.key}`;
    if (busy.has(token)) return;
    const apply = (next: BossPlanView | null) => patchCharacter(id, character => { const plans = { ...character.plans }; if (next) plans[boss.key] = next; else delete plans[boss.key]; return { ...character, plans }; });
    setBusy(current => new Set(current).add(token)); setNotice(""); setToast(null); apply(plan);
    try {
      await api("/api/bosses/plans", null, { method: "PUT", body: JSON.stringify({ character: id, boss: boss.key, plan }) });
      if (text) setToast({ id: ++toastId.current, ms: TOAST_MS, text, undo: () => void savePlan(id, boss, before) });
    } catch (failure) {
      apply(before);
      if (failure instanceof ApiError && failure.status === 401) onUnauthorized(); else setNotice(`${boss.name} 일정을 저장하지 못했습니다: ${errorText(failure)}`);
    } finally { setBusy(current => { const next = new Set(current); next.delete(token); return next; }); }
  }
  /** 여러 캐릭터의 보스 설정을 한 번에 저장한다(처치 기록은 그대로). 실패하면 바꾼 설정만 되돌린다. text를 주면 실행 취소 알림을 띄운다. */
  async function saveSettings(changes: SettingChanges, text?: string) {
    const before: SettingChanges = {};
    for (const [id, bosses] of Object.entries(changes)) {
      const character = latest.current?.characters.find(row => row.id === id); if (!character) return false;
      before[id] = Object.fromEntries(Object.keys(bosses).map(key => [key, { ...DEFAULT_SETTING, ...character.settings[key] }]));
    }
    const tokens = Object.entries(changes).flatMap(([id, bosses]) => Object.keys(bosses).map(key => `${id}|${key}`));
    const apply = (next: SettingChanges) => { for (const [id, bosses] of Object.entries(next)) patchCharacter(id, character => ({ ...character, settings: { ...character.settings, ...bosses } })); };
    setCopying(true); setBusy(current => new Set([...current, ...tokens])); setNotice(""); setToast(null); apply(changes);
    try {
      await api("/api/bosses", null, { method: "PUT", body: JSON.stringify({ characters: changes }) });
      if (text) setToast({ id: ++toastId.current, ms: COPY_TOAST_MS, text, undo: () => void saveSettings(before) });
      return true;
    } catch (failure) {
      apply(before);
      if (failure instanceof ApiError && failure.status === 401) onUnauthorized(); else setNotice(`보스 구성을 저장하지 못했습니다: ${errorText(failure)}`);
      return false;
    } finally { setCopying(false); setBusy(current => { const next = new Set(current); for (const token of tokens) next.delete(token); return next; }); }
  }
  /** 이 캐릭터의 보스 구성을 고른 캐릭터들에 복사한다. */
  async function copyTo(from: CharacterView, ids: string[]) {
    const source = views.get(from.id)?.rows; if (!source || !data) return false;
    const plans = data.characters.filter(row => ids.includes(row.id)).map(row => [row.id, copyPlan(source, row, now, catalog)] as const).filter(([, plan]) => Object.keys(plan).length);
    if (!plans.length) { setNotice("고른 캐릭터의 구성이 이미 같습니다."); return true; }
    return saveSettings(Object.fromEntries(plans), `${from.name} 구성을 ${ids.length}명에게 복사`);
  }
  // 순서를 연달아 바꿔도 마지막에 바꾼 것이 남도록 차례로 저장한다.
  const orderQueue = useRef<Promise<void>>(Promise.resolve());
  /** 보스 순서를 저장한다(모든 캐릭터에 적용, 빈 목록이면 기본 순서). 화면을 먼저 바꾸고, 실패하면 되돌린다. */
  function saveOrder(order: string[], text?: string) {
    const before = latest.current?.order; if (!before) return;
    setNotice(""); setToast(null); setData(row => row && { ...row, order });
    orderQueue.current = orderQueue.current.then(async () => {
      try {
        await api("/api/bosses/order", null, { method: "PUT", body: JSON.stringify({ order }) });
        if (text && latest.current?.order === order) setToast({ id: ++toastId.current, ms: TOAST_MS, text, undo: () => saveOrder(before) });
      } catch (failure) {
        setData(row => row && row.order === order ? { ...row, order: before } : row);
        if (failure instanceof ApiError && failure.status === 401) onUnauthorized(); else setNotice(`보스 순서를 저장하지 못했습니다: ${errorText(failure)}`);
      }
    });
  }
  /** 추천을 처리한 결과로 추천과 물욕템 기록을 함께 바꾼다. */
  function applySplit(next: SplitOverview) { setSplit(next); setData(row => row && { ...row, loot: next.loot }); }
  async function restoreSplit() {
    try { const next = await api<SplitOverview>("/api/loot/split", null, { method: "DELETE" }); applySplit(next); setLootMonth(null); setSplitOpen(true); }
    catch (failure) { if (failure instanceof ApiError && failure.status === 401) onUnauthorized(); else { setLootMonth(null); setNotice(`숨긴 추천을 불러오지 못했습니다: ${errorText(failure)}`); } }
  }
  /** 캐릭터 순서 바꾸기. 고른 캐릭터를 to 자리로 옮기고 저장한다. */
  async function move(id: string, to: number) {
    const before = characters.map(row => row.id); const order = before.filter(item => item !== id); order.splice(to, 0, id);
    choose(id); setMoving(true); setNotice(""); onReorder(order);
    try { await api("/api/characters", null, { method: "PATCH", body: JSON.stringify({ order }) }); }
    catch (failure) { onReorder(before); if (failure instanceof ApiError && failure.status === 401) onUnauthorized(); else setNotice(`캐릭터 순서를 저장하지 못했습니다: ${errorText(failure)}`); }
    finally { setMoving(false); }
  }
  async function moveMapleId(character: CharacterView, mapleId: number) {
    onCharacterUpdated(character.id, { mapleId }); setNotice("");
    // 지난 주들의 종합 수익도 한도가 달라지므로 다시 받는다.
    try { await api(`/api/characters?id=${character.id}`, null, { method: "PATCH", body: JSON.stringify({ mapleId }) }); void load(); }
    catch (failure) { onCharacterUpdated(character.id, { mapleId: character.mapleId }); if (failure instanceof ApiError && failure.status === 401) onUnauthorized(); else setNotice(`계정 구분을 저장하지 못했습니다: ${errorText(failure)}`); }
  }
  async function remove(character: CharacterView) {
    if (!window.confirm(`${character.name} 캐릭터를 등록 해제할까요?\n이 캐릭터의 메모, 보스 설정·처치 기록·파티 일정·물욕템, 사냥 기록이 함께 지워지며 되돌릴 수 없습니다.`)) return;
    try { await api(`/api/characters?id=${character.id}`, null, { method: "DELETE" }); onCharactersChanged(); }
    catch (failure) { setNotice(errorText(failure, "등록 해제하지 못했습니다.")); }
  }

  const resetIn = nextReset("weekly", now) - now;
  const current = characters.find(row => row.id === selected) ?? null;
  const view = current ? views.get(current.id) : undefined;
  const totals = view ? bossTotals(view.rows) : null;
  const limit = view?.row.state?.weeklyLimit || WEEKLY_BOSS_LIMIT;
  const position = current ? characters.indexOf(current) : -1;
  // 다음에 볼 캐릭터: 지금 캐릭터 뒤에서부터 찾고, 없으면 앞에서 찾는다.
  const next = [...characters.slice(position + 1), ...characters.slice(0, Math.max(0, position))].find(row => { const rows = views.get(row.id)?.rows; return !!rows && bossSections(rows).remaining > 0; });
  // 캐릭터가 하나면 전체 현황은 캐릭터별과 같아 보이지 않는다.
  const shown: ViewMode = mode === "all" && characters.length < 2 ? "list" : mode; const overview = shown === "all";
  const tabs: [ViewMode, string][] = [["list", "캐릭터별"], ...(characters.length > 1 ? [["all", "전체 현황"] as [ViewMode, string]] : []), ["plan", "파티 일정"]];
  const today = schedule.filter(item => !item.row.cleared && planLabel(item, now).startsWith("오늘")).length;
  const progress = account.planned ? Math.min(100, account.cleared / account.planned * 100) : 0;

  return <div className="min-w-0 space-y-4 sm:space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-4 max-lg:pr-12">
      <div>
        <h1 className="text-xl font-bold tracking-tight sm:text-3xl">주간 <span className="text-accent">보스</span></h1>
        <p className="text-xs text-ink-muted sm:mt-1 sm:text-sm"><span className="max-sm:hidden">이번 주 {weekLabel(weekStart(now))} · </span>
          {loading && data ? <span role="status" className="sm:hidden">넥슨에서 받는 중…</span> : null}<span className={loading && data ? "max-sm:hidden" : ""}>초기화까지 <span className="tabular-nums">{left(resetIn)}</span></span></p>
      </div>
      {characters.length > 0 && <div className="text-right tabular-nums sm:hidden">
        <p className="text-lg font-bold leading-tight" title={`${number(account.cleared)} 메소`}><span className="text-accent">{eokShort(account.cleared)}</span> <span className="text-[13px] font-medium text-ink-muted">/ {eokShort(account.planned)}</span></p>
        <p className="text-xs text-ink-muted">처치 {account.done} / {account.total}마리</p>
      </div>}
      <div className="flex flex-wrap gap-2 max-sm:hidden">
        <button className={`${button} min-h-11`} disabled={loading || !characters.length} onClick={() => void load(true)}>{loading ? "넥슨에서 받는 중…" : "넥슨 새로고침"}</button>
        <button className={`${primary} min-h-11`} onClick={() => setRegistering(!registering)}>캐릭터 등록</button>
      </div>
    </header>
    {characters.length > 0 && <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-surface-3 sm:hidden"><div className="h-full rounded-full bg-accent" style={{ width: `${progress}%` }} /></div>}

    {registering && <section className={card} aria-label="캐릭터 등록">
      <h2 className="text-base font-bold tracking-tight">캐릭터 <span className="text-accent">등록</span></h2>
      <p className="mb-3 mt-1 text-sm text-ink-muted">게임 캐릭터명을 넣으면 이 계정의 넥슨 API 키로 이미지·레벨·직업과 게임 스케줄러에 등록한 보스를 가져옵니다. 다른 넥슨 ID의 캐릭터도 이름만 맞으면 등록할 수 있습니다.</p>
      <RegisterForm onCancel={() => setRegistering(false)} onDone={(character, warning) => {
        setRegistering(false); choose(character.id); onCharactersChanged(character.id);
        setNotice(warning ? `${character.name} 등록 완료 · 보스 정보는 아직 받지 못했습니다: ${warning}` : `${character.name} 캐릭터를 등록했습니다.`);
      }} />
    </section>}
    {error && <p role="alert" className="text-sm text-warning">{error}</p>}
    {notice && <p role="status" className="text-sm text-ink-muted">{notice}</p>}
    {data && !data.nexon && <section aria-label="넥슨 API 키 등록" className="space-y-2 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3">
      <p className="text-sm text-warning">이 계정에 넥슨 API 키가 없어 캐릭터 이미지·레벨과 게임 스케줄러의 보스·클리어 여부를 가져오지 못합니다. 보스는 직접 추가·체크할 수 있습니다.</p>
      <p className="text-xs text-ink-muted"><a className="underline hover:text-ink" href="https://openapi.nexon.com/" target="_blank" rel="noreferrer">openapi.nexon.com</a>에서
        애플리케이션을 등록하고 받은 키를 넣으세요. 키는 계정마다 따로 쓰며, 나중에 계정 메뉴의 &apos;넥슨 API 키&apos;에서 바꾸거나 지울 수 있습니다.</p>
      <div className="max-w-md"><NexonKey compact onUnauthorized={onUnauthorized} onChanged={registered => {
        if (registered) setNotice("넥슨 API 키를 등록했습니다. 캐릭터 정보와 보스 상태를 넥슨에서 받습니다."); onNexonKeyChanged(); }} /></div>
    </section>}

    {!characters.length ? <section className={`${card} text-center`}>
      <h2 className="text-lg font-bold tracking-tight">먼저 캐릭터를 등록하세요</h2>
      <p className="mx-auto mt-2 max-w-lg text-sm text-ink-muted">등록한 캐릭터마다 탭이 생기고, 게임 스케줄러에 등록한 주간 보스와 클리어 여부, 결정석 수익을 볼 수 있습니다.</p>
      {!registering && <div className="mt-4 flex justify-center"><RegisterForm onDone={character => { choose(character.id); onCharactersChanged(character.id); }} /></div>}
    </section> : <>
      <section aria-label="이번 주 요약" className={`${card} max-sm:hidden`}>
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3 tabular-nums">
          <div><p className="text-[13px] text-ink-muted">이번 주 결정석 수익</p>
            <p className="mt-0.5 text-3xl font-bold leading-tight" title={`${number(account.cleared)} 메소`}><span className="text-accent">{eokShort(account.cleared)}</span> <span className="text-lg font-medium text-ink-muted">/ 예상 {eokShort(account.planned)}</span></p></div>
          <dl className="flex flex-wrap gap-x-9 gap-y-3">
            {([["처치", `${account.done} / ${account.total}마리`], ["남은 수익", eokShort(Math.max(0, account.planned - account.cleared))], ["월간 보스", `${account.monthlyDone} / ${account.monthlyTotal}마리`]] as const)
              .map(([label, value]) => <div key={label}><dt className="text-[13px] text-ink-muted">{label}</dt><dd className="mt-0.5 text-lg font-bold">{value}</dd></div>)}
          </dl>
        </div>
        <div aria-hidden className="mt-4 h-2.5 overflow-hidden rounded-full bg-surface-3"><div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${progress}%` }} /></div>
      </section>

      {!!split?.suggestions.length && <button type="button" onClick={() => setSplitOpen(true)}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-accent/40 bg-accent/10 px-4 py-2.5 text-left text-[13px] hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        <span className="text-pretty"><b className="text-accent">보스 분배 추천 {split.suggestions.length}건</b> · 분배가 끝난 물욕템을 수익에 추가할 수 있습니다.</span><span className="shrink-0 font-semibold text-accent">보기 ›</span></button>}

      {cap.groups.filter(group => group.over > 0).map(group => <p key={group.key} className="text-pretty rounded-xl border border-warning/40 bg-warning/10 px-4 py-2.5 text-[13px]">
        <b className="text-warning">{group.label} 결정석 {group.count}개</b> · 한 주 판매 한도 {CRYSTAL_LIMIT}개를 넘어 가장 싼 {group.over}개({eokShort(group.overAmount)})를 합계에서 뺐습니다.
        {group.ids.length > 1 && " 다른 메이플ID의 캐릭터가 섞여 있으면 캐릭터 정보의 '계정'에서 나누세요."}</p>)}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="보기" className="flex gap-1 rounded-xl border border-line bg-surface-1 p-1 max-sm:w-full">
          {tabs.map(([value, label]) => <button key={value} type="button" aria-pressed={value === shown} onClick={() => show(value)}
            className={`min-h-9 rounded-lg px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-accent max-sm:flex-1 max-sm:px-2 ${value === shown ? "bg-surface-3 text-ink" : "text-ink-muted hover:text-ink"}`}>{label}{value === "plan" && today > 0 && <span className="ml-1.5 tabular-nums text-accent" title="오늘 남은 일정">{today}<span className="sr-only">개 오늘 남음</span></span>}</button>)}
        </div>
        {overview && <button type="button" aria-pressed={onlyLeft} onClick={() => setOnlyLeft(!onlyLeft)}
          className={`min-h-11 rounded-xl border px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${onlyLeft ? "border-accent bg-accent/10 text-accent" : "border-line-strong bg-surface-1 hover:bg-surface-2"}`}>남은 캐릭터만 보기</button>}
      </div>
      {shown === "plan" ? <BossSchedule entries={characters.map(character => ({ character, rows: views.get(character.id)?.rows ?? [], plans: views.get(character.id)?.row.plans ?? {} }))} current={selected ?? ""} now={now}
        isBusy={(id, key) => busy.has(`${id}|${key}`)} onClear={onClear} onSave={(id, row, plan) => void savePlan(id, row.boss, plan, `${characters.find(item => item.id === id)?.name ?? ""} ${row.boss.name} 일정 ${plan ? "저장" : "삭제"}`)} />
        : overview ? <BossOverview entries={characters.map(character => ({ character, rows: views.get(character.id)?.rows ?? null }))} groups={cap.groups} excluded={cap.excluded} catalog={catalog} onlyLeft={onlyLeft}
        isBusy={(id, key) => busy.has(`${id}|${key}`)} onClear={onClear} onPick={id => { choose(id); show("list"); }} /> : <>
      {/* 캐릭터 탭. 넓은 화면에서는 줄을 바꿔 모두 보이고, 휴대폰에서는 가로로 넘기며 위에 붙어 있다. */}
      <div role="tablist" aria-label="캐릭터" className="flex gap-2 max-sm:sticky max-sm:top-[51px] max-sm:z-20 max-sm:-mx-4 max-sm:overflow-x-auto max-sm:bg-surface-0 max-sm:px-4 max-sm:py-2 sm:grid sm:grid-cols-[repeat(auto-fill,minmax(134px,1fr))]">
        {characters.map(row => {
          const item = views.get(row.id); const sum = item ? bossTotals(item.rows).weekly : null; const finished = !!item && bossSections(item.rows).finished; const active = row.id === selected;
          return <button key={row.id} id={`boss-tab-${row.id}`} type="button" role="tab" aria-selected={active} aria-controls="boss-panel" tabIndex={active ? 0 : -1}
            onClick={() => choose(row.id)}
            onKeyDown={event => {
              const index = characters.findIndex(item => item.id === row.id); const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key]; if (!move) return;
              const next = characters[(index + move + characters.length) % characters.length]; choose(next.id); document.getElementById(`boss-tab-${next.id}`)?.focus();
            }}
            title={`${row.name}${row.level != null ? ` · Lv.${row.level}` : ""}`}
            className={`min-w-0 rounded-xl border px-2 py-2 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent max-sm:shrink-0 ${active
              ? "border-accent bg-accent/10" : "border-line bg-surface-1 hover:bg-surface-2"}`}>
            <span className="flex items-center gap-2">
              <CharacterAvatar name={row.name} image={row.image} size="sm" />
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-semibold max-sm:max-w-28">{row.name}</span>
                <span className={`block text-xs font-medium tabular-nums ${finished ? "text-success" : "text-ink-muted"}`}>{sum ? `${sum.clearedCount}/${sum.count}` : "—"}{finished && <span className="sr-only"> 완료</span>}</span>
              </span>
            </span>
            <span aria-hidden className="mt-1.5 block h-1 overflow-hidden rounded-full bg-surface-3"><span className={`block h-full ${finished ? "bg-success" : "bg-accent"}`} style={{ width: `${sum?.count ? Math.min(100, sum.clearedCount / sum.count * 100) : 0}%` }} /></span>
          </button>;
        })}
      </div>

      {current && <div id="boss-panel" role="tabpanel" aria-labelledby={`boss-tab-${current.id}`} className="grid items-start gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_288px]">
        <BossList key={current.id} rows={orderRows(view?.rows ?? [], catalog, data?.order ?? [])} ordered={!!data?.order.length}
          onMove={(keys, from, to) => saveOrder(moveBoss(bossOrder(catalog, data?.order ?? []), keys, from, to), "보스 순서를 바꿨습니다")} onResetOrder={() => saveOrder([], "보스 순서를 처음대로 되돌렸습니다")} hidden={view?.hidden ?? []} catalog={catalog} now={now} limit={limit} sort={sort} onSort={setSort}
          isBusy={key => busy.has(`${current.id}|${key}`)} isCapped={key => cap.excluded.has(`${current.id}|${key}`)}
          whenOf={key => { const item = schedule.find(item => item.characterId === current.id && item.row.boss.key === key); return item ? planLabel(item, now) : null; }} next={next?.name ?? null} onNext={() => { if (next) choose(next.id); }}
          onParty={(row, size) => onParty(current.id, row, size)} onClear={(row, cleared) => onClear(current.id, row, cleared)} onDifficulty={(row, difficulty) => onDifficulty(current.id, row, difficulty)}
          onRemove={row => onRemove(current.id, row)} onRestore={boss => onRestore(current.id, boss)} onAdd={(boss, difficulty) => onAdd(current.id, boss, difficulty)}
          lootsOf={row => (data?.loot ?? []).filter(loot => loot.characterId === current.id && loot.boss === row.boss.key && loot.period === row.period)}
          onLoot={(row, loot) => setLootTarget({ character: current, boss: row.boss, difficulty: loot?.difficulty ?? row.difficulty, period: row.period, partySize: row.partySize, loot })}
          copyTargets={characters.filter(row => row.id !== current.id)} copying={copying} onCopy={ids => copyTo(current, ids)}
          notice={view?.row.state?.weeklyStale ? <p className="mb-3 rounded-lg bg-surface-2 px-3 py-2 text-xs text-ink-muted">
            {view.row.state.registrationFallback
              ? <>넥슨의 현재 응답에 보스 목록이 없어 {new Date(view.row.state.registrationFallback.fetchedAt).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}에 확인한 등록 목록을 표시합니다. 과거 클리어는 이번 처치로 복사하지 않습니다.</>
              : <>넥슨의 현재 응답에 보스 목록이 없고, 아직 복원할 등록 목록도 확인되지 않았습니다. 보스를 직접 추가하거나 게임 접속 후 새로고침하세요.</>}
          </p> : view?.row.state?.waiting?.length ? <p className="mb-3 rounded-lg bg-surface-2 px-3 py-2 text-xs text-ink-muted">
            {view.row.state.waiting.map(group => group === "weekly" ? "목요일" : "1일").join("·")} 초기화 뒤 아직 게임에 접속하지 않아 넥슨이 {view.row.state.waiting.map(group => group === "weekly" ? "지난주" : "지난달").join("·")} 클리어를 그대로 보내고 있습니다.
            그 클리어는 이번 {view.row.state.waiting.map(group => group === "weekly" ? "주" : "달").join("·")} 처치로 세지 않고, 게임에 접속하면 몇 분 뒤 이번 클리어가 반영됩니다.</p> : null} />

        <div className="grid min-w-0 gap-4 sm:gap-5">
          <section className={card} aria-label={`${current.name} 정보`}>
            <div className="flex items-center gap-3.5">
              <CharacterAvatar name={current.name} image={current.image} size="lg" />
              <div className="min-w-0">
                <h2 className="truncate text-[17px] font-bold tracking-tight" title={current.name}>{current.name}</h2>
                <p className="mt-0.5 text-[13px] text-ink-muted">{current.level != null ? `Lv.${current.level}` : "레벨 미확인"}{current.className ? ` · ${current.className}` : ""}{current.world ? ` · ${current.world}` : ""}</p>
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-2 text-center tabular-nums">
              <div className="rounded-xl bg-surface-2 px-1 py-2"><dt className="text-xs text-ink-muted">이번 주 수익</dt><dd className="mt-0.5 text-[15px] font-bold text-accent">{eok(totals?.weekly.cleared ?? 0)}</dd><dd className="text-xs text-ink-faint">예상 {eokShort(totals?.weekly.planned ?? 0)}</dd></div>
              <div className="rounded-xl bg-surface-2 px-1 py-2"><dt className="text-xs text-ink-muted">처치</dt><dd className="mt-0.5 text-[15px] font-bold">{totals?.weekly.clearedCount ?? 0} / {totals?.weekly.count ?? 0}</dd><dd className="text-xs text-ink-faint">주간 보스</dd></div>
            </dl>
            <Memo key={current.id} character={current} onSaved={memo => onCharacterUpdated(current.id, { memo })} />
            <p className="mt-3 text-xs text-ink-faint">넥슨 동기화 {ago(view?.row.syncedAt ?? null, now)}{view?.row.state && !view.row.state.weeklyStale && view.row.state.weeklyCount != null ? ` · 게임 기준 주간 처치 ${view.row.state.weeklyCount}/${view.row.state.weeklyLimit ?? limit}` : ""}</p>
            {view?.row.error && <p className="mt-1 text-xs text-warning">{view.row.error}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button className={`${smallButton} min-h-9`} disabled={loading} onClick={() => void load(true, current.id)}>이 캐릭터 새로고침</button>
              <button className={`${smallButton} min-h-9`} onClick={() => setLastWeek(true)}>지난주 기록 수정</button>
              <button className={`${smallButton} min-h-9 text-warning`} onClick={() => void remove(current)}>등록 해제</button>
            </div>
            {characters.length > 1 && <label className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3 text-xs text-ink-muted" title="메이플ID마다 결정석 판매 한도를 따로 셉니다. 다른 메이플ID의 캐릭터면 부계정으로 나누세요.">
              계정(판매 한도 {CRYSTAL_LIMIT}개)
              <select className="h-11 rounded-lg border border-line-strong bg-surface-2 px-2 text-base font-semibold text-ink focus-visible:outline-2 focus-visible:outline-accent sm:h-9 sm:text-sm" value={current.mapleId} onChange={event => void moveMapleId(current, Number(event.target.value))}>
                {Array.from({ length: MAPLE_IDS }, (_, id) => <option key={id} value={id}>{mapleIdLabel(id)}</option>)}</select>
            </label>}
            {characters.length > 1 && <div role="group" aria-label="캐릭터 순서" className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs text-ink-muted">
              <span className="mr-auto tabular-nums">순서 {position + 1} / {characters.length}</span>
              <button className={`${smallButton} min-h-9`} disabled={moving || position === 0} onClick={() => void move(current.id, 0)}>맨 앞</button>
              <button className={`${smallButton} min-h-9`} disabled={moving || position === 0} onClick={() => void move(current.id, position - 1)}>앞으로</button>
              <button className={`${smallButton} min-h-9`} disabled={moving || position === characters.length - 1} onClick={() => void move(current.id, position + 1)}>뒤로</button>
            </div>}
          </section>
          <IncomeSummary months={months} now={now} onLoot={setLootMonth} />
        </div>
      </div>}
      {current && lastWeek && <LastWeek key={current.id} character={current} catalog={catalog} loots={(data?.loot ?? []).filter(loot => loot.characterId === current.id)} onLoot={target => setLootTarget({ character: current, ...target })} onIncome={income => setData(row => row && { ...row, income })} onClose={() => setLastWeek(false)} onUnauthorized={onUnauthorized} />}
      {data && lootMonth && <LootMonth month={lootMonth} loots={data.loot} names={new Map(characters.map(row => [row.id, row.name]))} catalog={catalog} ignored={split?.ignored ?? 0} available={!!split?.available} onRestore={() => void restoreSplit()} onClose={() => setLootMonth(null)}
        onEdit={(loot, boss) => { const owner = characters.find(row => row.id === loot.characterId); if (owner) setLootTarget({ character: owner, boss, difficulty: loot.difficulty, period: loot.period, partySize: loot.partySize, loot }); }} />}
      {splitOpen && <LootSplit suggestions={split?.suggestions ?? []} names={new Map(characters.map(row => [row.id, row.name]))} onChanged={applySplit} onReload={() => void loadSplit()} onClose={() => setSplitOpen(false)} onUnauthorized={onUnauthorized} />}
      {lootTarget && <LootDialog target={lootTarget} onClose={() => setLootTarget(null)} onUnauthorized={onUnauthorized}
        onSaved={loot => { setData(row => row && { ...row, loot: row.loot.some(item => item.id === loot.id) ? row.loot.map(item => item.id === loot.id ? loot : item) : [...row.loot, loot] }); void loadSplit(); }}
        onDeleted={id => { setData(row => row && { ...row, loot: row.loot.filter(item => item.id !== id) }); void loadSplit(); }} />}
      </>}
    </>}
    {/* 알림 칸은 늘 두어야 화면 낭독기가 새 알림을 읽는다. 휴대폰에서는 아래 탭 위에 띄운다. */}
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-40 flex justify-center lg:bottom-6">
      {toast && <div key={toast.id} className="pointer-events-auto flex min-w-0 items-center gap-3 rounded-xl bg-ink py-1 pl-5 pr-2 text-sm text-surface-1 shadow-lg max-sm:w-full max-sm:justify-between">
        <span>{toast.text}</span>
        <button type="button" className="min-h-11 shrink-0 rounded-lg px-3 font-bold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-current" onClick={toast.undo}>실행 취소</button>
      </div>}
    </div>
  </div>;
}
