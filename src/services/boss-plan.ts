import { autoBossKey, BOSSES, bossKeyOfName, findBoss, isDifficulty, levelOf, LOW_TIER_BOSSES, maxPartyOf, shareOf, WEEKLY_BOSS_LIMIT, type Boss, type Cycle, type Difficulty } from "@/data/bosses";
import { autoDifficulty, eventEnded } from "./event-bosses";
import { addDays, koreaDate, periodOf } from "./period";

/**
 * 넥슨 스케줄러 응답(scheduler/character-state)의 보스 부분과, 그것으로 만든 캐릭터별 보스 목록.
 * 서버(동기화·처치 저장)와 화면(목록·합계)이 같이 쓴다.
 */
export type ApiBoss = { boss: string | null; name: string; difficulty: string; cycle: Cycle; registered: boolean; complete: boolean };
export type BossState = {
  /** 응답을 받은 시각. 완료 여부는 이 시각이 속한 주기(주·달)의 것이다. */
  fetchedAt: number;
  bosses: ApiBoss[];
  weeklyCount: number | null; weeklyLimit: number | null;
  /** 주간 보스 항목이 하나도 없으면 미접속 등으로 줄어든 응답이다. 이때 등록·완료 여부를 믿지 않는다. */
  weeklyStale: boolean;
  /** 축약 응답에서도 유지할 마지막 확인 등록 목록. 완료 정보는 복사하지 않는다. */
  registrationFallback?: { fetchedAt: number; bosses: ApiBoss[] };
  /** 저장본도 과거 13일 응답도 없는 경우 같은 한국 날짜의 반복 조회를 피한다. */
  registrationCheckedDay?: string;
  /** 그날 게임에 접속했는지. 접속하지 않은 날의 응답에는 일간 보스(bossDaily) 항목이 없다. 예전에 저장한 상태에는 없다. */
  loggedIn?: boolean;
  /** 주기가 바뀐 뒤 아직 접속하지 않아 넥슨이 지난 주기 완료를 보내고 있어 완료 표시를 지운 주기. */
  waiting?: Group[];
};
/** 초기화 단위. 시즌 보스는 주간 보스와 함께 목요일에 초기화된다. */
export type Group = "weekly" | "monthly";
export const groupOf = (cycle: Cycle): Group => cycle === "monthly" ? "monthly" : "weekly";

type Wire = { boss_contents?: unknown; weekly_boss_clear_count?: unknown; weekly_boss_clear_limit_count?: unknown };
/** 넥슨 응답 → BossState. 일간 보스(bossDaily)는 그날 접속했는지만 보고 버린다. 플래그는 문자열 "true"/"false"로 온다. */
export function readSchedulerState(data: Wire, fetchedAt: number): BossState {
  const list = Array.isArray(data.boss_contents) ? data.boss_contents as Record<string, unknown>[] : [];
  const bosses: ApiBoss[] = [];
  for (const item of list) {
    const cycle = item?.cycle === "bossWeekly" ? "weekly" : item?.cycle === "bossMonthly" ? "monthly" : null;
    if (!cycle || typeof item.content_name !== "string") continue;
    const boss = bossKeyOfName(item.content_name);
    bosses.push({ boss, name: item.content_name, difficulty: String(item.difficulty ?? ""), cycle: findBoss(boss)?.cycle === "season" ? "season" : cycle,
      registered: item.registration_flag === "true" || item.registration_flag === true,
      complete: item.complete_flag === "true" || item.complete_flag === true });
  }
  const count = (value: unknown) => Number.isInteger(value) ? value as number : null;
  return { fetchedAt, bosses, weeklyCount: count(data.weekly_boss_clear_count), weeklyLimit: count(data.weekly_boss_clear_limit_count),
    weeklyStale: !list.some(item => item?.cycle === "bossWeekly"), loggedIn: list.some(item => item?.cycle === "bossDaily") };
}

/**
 * 넥슨은 주기가 바뀌어도(주간 목요일 0시·월간 1일 0시) 캐릭터가 게임에 접속하기 전까지 지난 주기의 완료 표시를 그대로 보낸다.
 * 그 상태(그날 기준)의 완료 표시가 이번 주기 것인지 주기마다 판정한다.
 * - fresh: 그날 접속했거나, 주기 첫날부터 그 전날 사이에 접속한 날이 있다.
 * - stale: 주기 첫날부터 그 전날까지 모든 날의 접속 여부를 아는데 접속한 날이 없다. 완료 표시는 모두 지난 주기 것이다.
 * - doubtful: 모르는 날이 있고, 완료 표시가 지난 주기 마지막 날과 똑같다. 지난 주기 것일 수 있어 세지 않는다(지우지도 않는다).
 * activity는 날짜 → 그날 접속 여부(지난 날짜 조회·화면 동기화에서 본 것), previous는 주기마다 지난 주기 마지막 날의 상태다.
 */
export type Freshness = "fresh" | "stale" | "doubtful";
export function judgeState(state: BossState, activity: Map<string, boolean>, previous: Partial<Record<Group, BossState | null>>): Record<Group, Freshness> {
  const day = koreaDate(state.fetchedAt);
  const judge = (group: Group): Freshness => {
    if (state.loggedIn) return "fresh";
    let known = true;
    for (let date = periodOf(group, state.fetchedAt); date < day; date = addDays(date, 1)) {
      const seen = activity.get(date);
      if (seen) return "fresh";
      if (seen === undefined) known = false;
    }
    if (known) return "stale";
    const before = previous[group]; const now = completeKeys(state, group);
    return before && now.size && sameKeys(now, completeKeys(before, group)) ? "doubtful" : "fresh";
  };
  return { weekly: judge("weekly"), monthly: judge("monthly") };
}
const completeKeys = (state: BossState, group: Group) =>
  new Set(state.bosses.filter(entry => entry.complete && groupOf(entry.cycle) === group).map(entry => `${entry.boss ?? entry.name}|${entry.difficulty}`));
const sameKeys = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every(key => b.has(key));
/** fresh가 아닌 주기의 완료 표시를 지운다. waiting에 그 주기를 남겨 화면이 "접속 전" 안내를 띄운다. */
export function settleState(state: BossState, verdict: Record<Group, Freshness>): BossState {
  const waiting = (["weekly", "monthly"] as const).filter(group => verdict[group] !== "fresh");
  if (!waiting.length) return { ...state, waiting: [] };
  return { ...state, waiting, weeklyCount: waiting.includes("weekly") ? 0 : state.weeklyCount,
    bosses: state.bosses.map(entry => waiting.includes(groupOf(entry.cycle)) ? { ...entry, complete: false } : entry) };
}

/** hidden: 목록에서 삭제함. 넥슨 스케줄러에 등록돼 있어도 목록·수익에서 뺀다(챌린저스 월드가 끝난 뒤에도 남는 시즌 보스 등). */
export type BossSettingView = { difficulty: string | null; partySize: number; added: boolean; hidden?: boolean };
export type BossClearView = { period: string; difficulty: string; partySize: number; price: number; source: "api" | "manual" };
export type BossRow = {
  boss: Boss; difficulty: Difficulty; partySize: number; maxParty: number;
  /** 1인 판매가와 파티원 1인 몫(가격 ÷ 인원, 버림). */
  price: number; share: number;
  /** 게임 스케줄러에 등록됨 · 직접 추가함 · 이번 주기에 처치함. */
  registered: boolean; added: boolean; cleared: boolean; clearSource: "api" | "manual" | null;
  /** 12마리 제한 밖(주간 보스 중 몫이 작은 쪽). 예상 수익에 넣지 않는다. */
  overLimit: boolean;
  period: string;
};

/** 그 보스의 API 항목. 자동 감지 보스(이름이 맞지 않은 항목)는 이름으로 만든 key로 찾고, 모르는 난이도는 노멀로 본다. */
function entriesOf(list: ApiBoss[], boss: Boss) {
  return list.filter(entry => (entry.boss ?? autoBossKey(entry.name)) === boss.key)
    .map(entry => boss.auto ? { ...entry, difficulty: autoDifficulty(entry.difficulty) } : entry)
    .filter(entry => isDifficulty(entry.difficulty));
}
/** 그 주기의 API 완료·등록 정보. 지난 주기에 받은 응답의 완료 표시는 쓰지 않는다. */
export function apiFor(state: BossState | null, boss: Boss, now: number) {
  if (!state) return { registered: undefined, complete: undefined };
  const same = periodOf(boss.cycle, state.fetchedAt) === periodOf(boss.cycle, now);
  const registeredEntries = entriesOf(state.weeklyStale ? state.registrationFallback?.bosses ?? [] : state.bosses, boss);
  const entries = entriesOf(state.bosses, boss);
  const priced = (list: ApiBoss[]) => list.sort((a, b) => (levelOf(boss, b.difficulty)?.price ?? 0) - (levelOf(boss, a.difficulty)?.price ?? 0))[0];
  return { registered: priced(registeredEntries.filter(entry => entry.registered)), complete: same && !state.weeklyStale ? priced(entries.filter(entry => entry.complete)) : undefined };
}

/**
 * 캐릭터의 보스 목록. 게임 스케줄러에 등록한 보스, 이번 주기에 처치한 보스, 직접 추가한 보스를 모은다.
 * 난이도는 처치한 난이도 → 직접 고른 난이도 → 게임에 등록한 난이도 순서로 정한다.
 * catalog는 보스 목록(bossCatalog: 이벤트 기간·자동 감지 보스 포함)이다. 이벤트 기간이 지난 보스는 이번 주기에 잡은 기록이 없으면 뺀다.
 */
export function bossRows(state: BossState | null, settings: Record<string, BossSettingView>, clears: Record<string, BossClearView>, now: number, catalog: Boss[] = BOSSES): BossRow[] {
  const rows: BossRow[] = [];
  for (const boss of catalog) {
    const period = periodOf(boss.cycle, now);
    const api = apiFor(state, boss, now);
    const setting = settings[boss.key]; const clear = clears[boss.key]?.period === period ? clears[boss.key] : undefined;
    if (setting?.hidden || (!api.registered && !api.complete && !setting?.added && !clear)) continue;
    if (eventEnded(boss, now) && !api.complete && !clear) continue;
    const pick = [clear?.difficulty, api.complete?.difficulty, setting?.difficulty, api.registered?.difficulty].find(value => isDifficulty(value) && levelOf(boss, value));
    if (!pick) continue;
    const difficulty = pick as Difficulty;
    const maxParty = maxPartyOf(boss, difficulty);
    const partySize = Math.min(maxParty, Math.max(1, clear?.partySize ?? setting?.partySize ?? 1));
    // 처치한 주기에는 처치할 때의 가격을 쓴다. 가격 패치가 있어도 그 주의 수익은 바뀌지 않는다.
    const price = clear?.price ?? levelOf(boss, difficulty)!.price;
    rows.push({ boss, difficulty, partySize, maxParty, price, share: shareOf(price, partySize),
      registered: !!api.registered, added: !!setting?.added, cleared: !!clear || !!api.complete,
      clearSource: clear?.source ?? (api.complete ? "api" : null), overLimit: false, period });
  }
  // 화면 순서는 BOSSES(저장한 보스 목록 HTML 순서)를 유지하고, 수익에 넣을 보스만 몫 순으로 고른다.
  const limit = state?.weeklyLimit || WEEKLY_BOSS_LIMIT;
  // 처치한 보스를 먼저 세고, 남은 자리는 몫이 큰 보스부터 채운다.
  const weekly = rows.filter(row => row.boss.cycle === "weekly").sort((a, b) => b.share - a.share || a.boss.level - b.boss.level);
  const counted = new Set([...weekly.filter(row => row.cleared), ...weekly.filter(row => !row.cleared)].slice(0, limit));
  for (const row of weekly) row.overLimit = !counted.has(row);
  return rows;
}

/**
 * 목록에서 삭제했지만 넥슨 스케줄러 등록·이번 주기 처치 때문에 원래는 목록에 나올 보스(되돌리기 버튼용). catalog는 bossRows와 같다.
 * 여기서 빠진 보스는 삭제 표시가 더는 필요 없으므로 동기화할 때 지운다. 그래야 나중에 게임에서 다시 등록하면 목록에 다시 나온다.
 */
export function hiddenBosses(state: BossState | null, settings: Record<string, Pick<BossSettingView, "hidden">>, clears: Record<string, Pick<BossClearView, "period">>, now: number, catalog: Boss[] = BOSSES): Boss[] {
  return catalog.filter(boss => {
    if (!settings[boss.key]?.hidden) return false;
    const api = apiFor(state, boss, now);
    const cleared = !!api.complete || clears[boss.key]?.period === periodOf(boss.cycle, now);
    // 이벤트가 끝난 보스는 목록에 원래 나오지 않으므로 되돌릴 것도 없다.
    return cleared || (!!api.registered && !eventEnded(boss, now));
  });
}

export type BossTotals = { weekly: { cleared: number; planned: number; count: number; clearedCount: number }; monthly: { cleared: number; planned: number } };
/** 이번 주(시즌 보스 포함)와 이번 달(월간 보스) 결정석 수익. planned는 목록을 모두 잡았을 때다. */
export function bossTotals(rows: BossRow[]): BossTotals {
  const totals: BossTotals = { weekly: { cleared: 0, planned: 0, count: 0, clearedCount: 0 }, monthly: { cleared: 0, planned: 0 } };
  for (const row of rows) {
    const bucket = row.boss.cycle === "monthly" ? totals.monthly : totals.weekly;
    // 12마리를 넘겨 잡은 주간 보스는 결정석을 팔 수 없으므로 수익에 넣지 않는다(보스 수익 탭과 같은 기준).
    if (row.cleared && !row.overLimit) bucket.cleared += row.share;
    if (!row.overLimit) bucket.planned += row.share;
    if (row.boss.cycle === "weekly") { totals.weekly.count += row.overLimit ? 0 : 1; totals.weekly.clearedCount += row.cleared ? 1 : 0; }
  }
  return totals;
}

/**
 * '보스 추가'에 넣을 보스. 목록에 아직 없는 보스 전부(캐릭터 레벨과 무관)에서 아래를 뺀다.
 * - 하드 스우보다 낮은 보스(LOW_TIER_BOSSES)
 * - 이벤트 기간이 지난 보스
 * - 시즌 보스·자동 감지 보스 중 지금 진행 중인 이벤트 공지를 찾지 못한 것(지난 시즌 보스가 남지 않게 한다).
 *   이런 보스도 게임 스케줄러에 등록한 캐릭터의 목록에는 그대로 나온다.
 */
export function addableBosses(catalog: Boss[], shown: ReadonlySet<string>, now: number): Boss[] {
  return catalog.filter(boss => {
    if (shown.has(boss.key) || eventEnded(boss, now) || LOW_TIER_BOSSES.has(boss.key)) return false;
    return boss.cycle === "season" || boss.auto ? boss.event?.endsAt != null : true;
  });
}

/**
 * 보스 목록 화면의 나눔. 주간·시즌 보스는 남은 것과 잡은 것으로, 월간 보스는 따로 둔다.
 * remaining·remainingAmount는 앞으로 잡으면 수익이 되는 보스만 센다(12마리 초과로 수익에서 빠지는 보스는 목록 맨 뒤에 두고 세지 않는다).
 */
export type BossSort = "base" | "share";
/** own이면 직접 정한 순서(orderRows)라 초과한 보스도 놓은 자리에 둔다. */
export function bossSections(rows: BossRow[], sort: BossSort = "base", own = false) {
  const weekly = rows.filter(row => row.boss.cycle !== "monthly"); const open = weekly.filter(row => !row.cleared);
  const counted = open.filter(row => !row.overLimit);
  if (sort === "share") counted.sort((a, b) => b.share - a.share);
  return { left: own && sort === "base" ? open : [...counted, ...open.filter(row => row.overLimit)], done: weekly.filter(row => row.cleared), monthly: rows.filter(row => row.boss.cycle === "monthly"),
    remaining: counted.length, remainingAmount: counted.reduce((sum, row) => sum + row.share, 0), finished: weekly.length > 0 && !counted.length };
}

/** 직접 정한 순서를 보스 전체로 채운다. 순서를 정한 뒤 생긴 보스는 기본 순서에서 바로 앞에 있던 보스 뒤에 넣는다. */
export function bossOrder(catalog: Boss[], saved: string[]): string[] {
  const known = new Set(catalog.map(boss => boss.key)); const order = saved.filter(key => known.has(key)); const placed = new Set(order);
  catalog.forEach((boss, index) => { if (placed.has(boss.key)) return; order.splice(index ? order.indexOf(catalog[index - 1].key) + 1 : 0, 0, boss.key); placed.add(boss.key); });
  return order;
}
/** 목록을 직접 정한 순서로. 정하지 않았으면 그대로 둔다. */
export function orderRows(rows: BossRow[], catalog: Boss[], saved: string[]): BossRow[] {
  if (!saved.length) return rows;
  const place = new Map(bossOrder(catalog, saved).map((key, index) => [key, index])); return [...rows].sort((a, b) => place.get(a.boss.key)! - place.get(b.boss.key)!);
}
/**
 * 화면에 보이는 목록(shown)에서 from번째를 to번째로 옮긴 전체 순서. 지금 안 보이는 보스(잡은 보스, 다른 캐릭터의 보스)의 순서는 그대로다.
 * 먼저 보이는 보스끼리는 보이는 순서대로 맞춘다(기본순에서는 초과한 보스가 맨 뒤에 보인다). 아래로 옮기면 새로 지나친 보스 바로 뒤, 위로 옮기면 바로 앞에 둔다.
 */
export function moveBoss(order: string[], shown: string[], from: number, to: number): string[] {
  const key = shown[from]; const beside = shown[to]; if (key === undefined || beside === undefined || from === to) return order;
  const seen = new Set(shown); let at = 0; const next = order.map(item => seen.has(item) ? shown[at++] : item).filter(item => item !== key);
  next.splice(next.indexOf(beside) + (to > from ? 1 : 0), 0, key);
  return next;
}

/** 저장 실패·실행 취소 때 그 보스의 설정과 처치만 before로 되돌린다. 그사이 바뀐 다른 보스는 그대로 둔다. */
export function restoreBoss<T extends { settings: Record<string, BossSettingView>; clears: Record<string, BossClearView> }>(current: T, before: T, key: string): T {
  const settings = { ...current.settings }; const clears = { ...current.clears };
  if (before.settings[key]) settings[key] = before.settings[key]; else delete settings[key];
  if (before.clears[key]) clears[key] = before.clears[key]; else delete clears[key];
  return { ...current, settings, clears };
}

/** 이벤트 보스(시즌·자동 감지). 캐릭터마다 참여 여부가 달라 구성 복사에서 빼고, 전체 현황에서 따로 모은다. */
export const isEventBoss = (boss: Boss) => boss.cycle === "season" || !!boss.auto;
export const DEFAULT_SETTING: BossSettingView = { difficulty: null, partySize: 1, added: false, hidden: false };
const sameSetting = (a: BossSettingView, b: BossSettingView) => a.difficulty === b.difficulty && a.partySize === b.partySize && a.added === b.added && !!a.hidden === !!b.hidden;

/**
 * 보스 구성 복사. source 목록의 보스·난이도·인원과 같아지도록 target에서 바꿀 보스 설정만 돌려준다(보스 key → 새 설정).
 * 처치 기록은 바꾸지 않는다. source에 없는 보스는 목록에서 빼되, target이 이번 주기에 이미 잡은 보스는 수익이 사라지지 않게 그대로 둔다.
 * 이벤트 보스는 넣지도 빼지도 않는다.
 */
export function copyPlan(source: BossRow[], target: { state: BossState | null; settings: Record<string, BossSettingView>; clears: Record<string, BossClearView> }, now: number, catalog: Boss[] = BOSSES): Record<string, BossSettingView> {
  const plan: Record<string, BossSettingView> = {}; const wanted = new Set(source.map(row => row.boss.key));
  const put = (boss: Boss, make: (current: BossSettingView, registered: boolean) => BossSettingView) => {
    const current = target.settings[boss.key] ?? DEFAULT_SETTING; const next = make(current, !!apiFor(target.state, boss, now).registered);
    if (!sameSetting(current, next)) plan[boss.key] = next;
  };
  for (const row of source) if (!isEventBoss(row.boss))
    put(row.boss, (current, registered) => ({ difficulty: row.difficulty, partySize: row.partySize, added: current.added || !registered, hidden: false }));
  for (const row of bossRows(target.state, target.settings, target.clears, now, catalog)) if (!isEventBoss(row.boss) && !wanted.has(row.boss.key) && !row.cleared)
    put(row.boss, (current, registered) => ({ difficulty: null, partySize: current.partySize, added: false, hidden: registered }));
  return plan;
}

/** 화면이 보낸 보스 설정 하나를 확인한다. 올바르지 않으면 null. 목록에서 삭제한 보스는 난이도·직접 추가 표시를 두지 않는다. */
export function settingInput(boss: Boss, value: unknown): Required<BossSettingView> | null {
  if (!value || typeof value !== "object") return null;
  const { difficulty, partySize, added, hidden } = value as Record<string, unknown>;
  if (difficulty !== null && (!isDifficulty(difficulty) || !levelOf(boss, difficulty))) return null;
  if (typeof added !== "boolean" || typeof hidden !== "boolean" || !Number.isInteger(partySize)) return null;
  const party = partySize as number; if (party < 1 || party > Math.max(...boss.levels.map(level => maxPartyOf(boss, level.difficulty)))) return null;
  return { difficulty: hidden ? null : difficulty, partySize: Math.min(party, maxPartyOf(boss, difficulty ?? boss.levels[0].difficulty)), added: !hidden && added, hidden };
}
