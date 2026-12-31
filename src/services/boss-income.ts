import { findBoss, shareOf, WEEKLY_BOSS_LIMIT } from "@/data/bosses";
import { CAP_SINCE, capGroup, overCap } from "./crystal-cap";
import { lootMonth, lootShare, type LootView } from "./loot";
import { monthStart, weekStart } from "./period";

/**
 * 보스 수익 종합. 저장된 처치 기록(boss_clears)을 주(목~수)·달로 묶는다. 서버(집계)와 화면(주간 보스 탭의 종합)이 같이 쓴다.
 * 수익은 파티원 1인 몫(처치할 때의 판매가 ÷ 인원, 버림)이다.
 */
export type ClearRecord = { characterId: string; period: string; boss: string; price: number; partySize: number };
/**
 * 캐릭터 한 명의 한 주기 수익. weekly는 그 주(목요일 period)의 주간 보스(12마리 제한 안)와 시즌 보스,
 * monthly는 그 달(1일 period)의 월간 보스다. dropped는 12마리나 메이플ID 판매 한도를 넘겨 뺀 주간 보스 수.
 */
export type IncomeRow = { characterId: string; period: string; cycle: "weekly" | "monthly"; amount: number; count: number; dropped: number };

/**
 * 캐릭터·주기별 수익. 주간 보스는 캐릭터마다 몫이 큰 12마리만 센다.
 * capOf(캐릭터 → 판매 한도를 같이 쓰는 묶음, crystal-cap.ts)를 주면 그 묶음에서 한 주 90개를 넘은 싼 결정석도 뺀다.
 */
export function bossIncome(clears: ClearRecord[], limit = WEEKLY_BOSS_LIMIT, capOf?: (characterId: string) => string): IncomeRow[] {
  const groups = new Map<string, { row: IncomeRow; weekly: number[] }>();
  for (const clear of clears) {
    const boss = findBoss(clear.boss); if (!boss) continue;
    const cycle = boss.cycle === "monthly" ? "monthly" : "weekly";
    const key = `${clear.characterId}|${clear.period}|${cycle}`;
    let group = groups.get(key);
    if (!group) groups.set(key, group = { row: { characterId: clear.characterId, period: clear.period, cycle, amount: 0, count: 0, dropped: 0 }, weekly: [] });
    const share = shareOf(clear.price, clear.partySize);
    if (boss.cycle === "weekly") group.weekly.push(share);
    else { group.row.amount += share; group.row.count += 1; }
  }
  const kept = new Map([...groups.values()].map(({ row, weekly }) => [row, weekly.sort((a, b) => b - a).slice(0, limit)]));
  if (capOf) {
    const shared = new Map<string, { row: IncomeRow; share: number; cleared: boolean }[]>();
    for (const [row, shares] of kept) {
      if (!shares.length || row.period < CAP_SINCE) continue;
      const key = `${row.period}|${capOf(row.characterId)}`;
      shared.set(key, [...shared.get(key) ?? [], ...shares.map(share => ({ row, share, cleared: true }))]);
    }
    // shares는 큰 순서라 뺄 때는 뒤에서부터 뺀다.
    for (const items of shared.values()) for (const { row } of overCap(items)) kept.get(row)!.pop();
  }
  return [...groups.values()].map(({ row, weekly }) => {
    const sold = kept.get(row)!;
    return { ...row, amount: row.amount + sold.reduce((sum, share) => sum + share, 0), count: row.count + sold.length, dropped: weekly.length - sold.length };
  });
}

/** 저장된 처치 기록과 캐릭터로 계정 전체 수익을 만든다. */
export function accountIncome(clears: { characterId: string; period: string; boss: string; price: bigint | number; partySize: number }[], characters: { id: string; mapleId: number; world: string | null }[]) {
  const caps = new Map(characters.map(row => [row.id, capGroup(row).key]));
  return bossIncome(clears.map(row => ({ characterId: row.characterId, period: row.period, boss: row.boss, price: Number(row.price), partySize: row.partySize })), undefined, id => caps.get(id) ?? "");
}

export type WeekIncome = { start: string; end: string; amount: number; current: boolean };
/** loot는 그 달에 얻은 물욕템의 내 몫 합계, unsold는 아직 팔지 않은 수다. */
export type MonthIncome = { month: string; weeks: WeekIncome[]; loot: number; unsold: number; monthly: number; total: number };

const DAY = 24 * 3600_000;
const dateOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const previousMonth = (month: string) => { const [year, number] = month.split("-").map(Number); return dateOf(Date.UTC(year, number - 2, 1)).slice(0, 7); };

/**
 * 달별 수익. 주는 시작일(목요일)이 속한 달에 넣는다(10/29~11/4 주는 10월). 그 달의 모든 주를 보이고(아직 오지 않은 주 포함) 기록이 없으면 0이다.
 * 물욕템은 얻은 주기가 속한 달에 넣고 주별 금액에는 더하지 않는다.
 * 처치·물욕템 기록이 있는 가장 이른 달부터 이번 달까지, 최근 달이 앞에 온다.
 */
export function incomeByMonth(rows: IncomeRow[], now: number, loots: LootView[] = []): MonthIncome[] {
  const thisWeek = weekStart(now); const thisMonth = monthStart(now).slice(0, 7);
  const weekly = new Map<string, number>(); const monthly = new Map<string, number>();
  for (const row of rows) {
    if (row.cycle === "monthly") monthly.set(row.period.slice(0, 7), (monthly.get(row.period.slice(0, 7)) ?? 0) + row.amount);
    else weekly.set(row.period, (weekly.get(row.period) ?? 0) + row.amount);
  }
  const first = [...rows.map(row => row.period.slice(0, 7)), ...loots.map(lootMonth), thisMonth].sort()[0];
  const months: MonthIncome[] = [];
  for (let month = thisMonth; month >= first; month = previousMonth(month)) {
    const weeks: WeekIncome[] = [];
    const start = Date.parse(`${month}-01T00:00:00Z`);
    // 그 달의 첫 목요일(getUTCDay 4)부터 7일씩.
    for (let day = start + ((4 - new Date(start).getUTCDay() + 7) % 7) * DAY; dateOf(day).startsWith(month); day += 7 * DAY) {
      const key = dateOf(day);
      weeks.push({ start: key, end: dateOf(day + 6 * DAY), amount: weekly.get(key) ?? 0, current: key === thisWeek });
    }
    const boss = monthly.get(month) ?? 0;
    const found = loots.filter(row => lootMonth(row) === month); const loot = found.reduce((sum, row) => sum + lootShare(row), 0);
    months.push({ month, weeks, loot, unsold: found.filter(row => row.price === null).length, monthly: boss, total: weeks.reduce((sum, week) => sum + week.amount, 0) + loot + boss });
  }
  return months;
}
