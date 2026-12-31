import test from "node:test";
import assert from "node:assert/strict";
import { BOSSES, bossKeyOfName, findBoss, levelOf, maxPartyOf, shareOf } from "../src/data/bosses";
import { BOSS_RATIO } from "../src/data/boss-ratio";
import { bossRows, bossSections, bossTotals, copyPlan, hiddenBosses, judgeState, readSchedulerState, restoreBoss, settingInput, settleState, type BossState } from "../src/services/boss-plan";
import { isPeriodEnd, monthStart, nextReset, pastDays, periodOf, weekLabel, weekStart } from "../src/services/period";
import { accountIncome, bossIncome, incomeByMonth } from "../src/services/boss-income";
import { CAP_SINCE, capGroup, capWeek, isMapleId, mapleIdLabel, overCap } from "../src/services/crystal-cap";
import { LATE_MS, planFromForm, planIn, planInput, planLabel, planToday, unscheduled, weekSchedule, type BossPlanView } from "../src/services/boss-schedule";
import { bucketKey, daysBetween, hourly, summarize, total, valueOf, type ProfitRecord } from "../src/services/profit";

const kst = (text: string) => Date.parse(`${text}+09:00`);

test("weekly bosses reset on Thursday 00:00 KST and monthly bosses on the 1st", () => {
  // 2026-10-01은 목요일이다.
  assert.equal(weekStart(kst("2026-10-01T00:00:00")), "2026-10-01");
  assert.equal(weekStart(kst("2026-09-30T23:59:59")), "2026-09-24");
  assert.equal(weekStart(kst("2026-10-07T23:59:59")), "2026-10-01");
  assert.equal(weekStart(kst("2026-10-08T00:00:00")), "2026-10-08");
  // UTC로는 아직 수요일이지만 한국은 목요일 0시가 지났다.
  assert.equal(weekStart(Date.parse("2026-09-30T15:00:00Z")), "2026-10-01");
  assert.equal(monthStart(kst("2026-10-31T23:59:59")), "2026-10-01");
  assert.equal(monthStart(Date.parse("2026-09-30T15:00:00Z")), "2026-10-01");
  assert.equal(periodOf("monthly", kst("2026-10-03T12:00:00")), "2026-10-01");
  assert.equal(nextReset("weekly", kst("2026-10-03T12:00:00")), kst("2026-10-08T00:00:00"));
  assert.equal(nextReset("monthly", kst("2026-12-15T12:00:00")), kst("2027-01-01T00:00:00"));
  assert.equal(weekLabel("2026-10-01"), "10/1(목) ~ 10/7(수)");
});

test("past-date lookups cover yesterday back to 13 days ago; Wednesdays and month ends close a period", () => {
  const days = pastDays(kst("2026-10-29T10:00:00"));
  assert.equal(days.length, 13); assert.equal(days[0], "2026-10-16"); assert.equal(days.at(-1), "2026-10-28");
  assert.deepEqual(pastDays(kst("2026-10-29T00:00:00")), pastDays(kst("2026-10-29T23:59:59")), "uses the Korean date");
  assert.ok(isPeriodEnd("weekly", "2026-10-28")); assert.ok(!isPeriodEnd("weekly", "2026-10-29"));
  assert.ok(isPeriodEnd("monthly", "2026-10-31")); assert.ok(isPeriodEnd("monthly", "2026-02-28")); assert.ok(!isPeriodEnd("monthly", "2026-10-30"));
});

test("boss catalog is consistent and matches Nexon names regardless of spacing", () => {
  const keys = new Set(BOSSES.map(boss => boss.key)); assert.equal(keys.size, BOSSES.length);
  for (const boss of BOSSES) {
    assert.ok(boss.levels.length > 0, boss.key);
    for (const level of boss.levels) assert.ok(Number.isSafeInteger(level.price) && level.price > 0, `${boss.key} ${level.difficulty}`);
    assert.equal(new Set(boss.levels.map(level => level.difficulty)).size, boss.levels.length, `${boss.key} duplicate difficulty`);
  }
  assert.equal(bossKeyOfName("진힐라"), "verus_hilla"); assert.equal(bossKeyOfName("진 힐라"), "verus_hilla");
  assert.equal(bossKeyOfName("검은 마법사"), "black_mage"); assert.equal(bossKeyOfName("블러디퀸"), "crimson_queen");
  assert.equal(bossKeyOfName("가디언 엔젤 슬라임"), "guardian_angel_slime"); assert.equal(bossKeyOfName("없는 보스"), null);
  // 2026-09-17 패치 가격 몇 가지.
  assert.equal(levelOf(findBoss("zakum")!, "chaos")!.price, 4_040_000);
  assert.equal(levelOf(findBoss("guardian_kalos")!, "normal")!.price, 479_000_000);
  assert.equal(levelOf(findBoss("black_mage")!, "extreme")!.price, 5_680_000_000);
  assert.equal(maxPartyOf(findBoss("lotus")!, "extreme"), 2); assert.equal(maxPartyOf(findBoss("lotus")!, "hard"), 6);
  assert.equal(maxPartyOf(findBoss("limbo")!, "normal"), 3);
  assert.equal(shareOf(4_040_000, 3), 1_346_666); assert.equal(shareOf(100, 0), 100);
});

const NOW = kst("2026-10-03T12:00:00");
function wire(entries: [string, string, string, boolean, boolean][]) {
  return { boss_contents: entries.map(([name, difficulty, cycle, registered, complete]) =>
    ({ content_name: name, difficulty, cycle, registration_flag: String(registered), complete_flag: String(complete) })), weekly_boss_clear_count: 1, weekly_boss_clear_limit_count: 12 };
}

test("scheduler response keeps weekly and monthly bosses, drops daily ones and reads string flags", () => {
  const state = readSchedulerState(wire([["자쿰", "chaos", "bossWeekly", true, true], ["힐라", "hard", "bossDaily", true, true],
    ["검은 마법사", "extreme", "bossMonthly", false, false], ["새 보스", "normal", "bossWeekly", true, false]]), NOW);
  assert.equal(state.bosses.length, 3); assert.equal(state.weeklyStale, false);
  assert.deepEqual(state.bosses[0], { boss: "zakum", name: "자쿰", difficulty: "chaos", cycle: "weekly", registered: true, complete: true });
  assert.equal(state.bosses[2].boss, null, "unknown bosses are kept but unmatched");
  assert.equal(state.weeklyCount, 1); assert.equal(state.weeklyLimit, 12);
  assert.equal(readSchedulerState(wire([["검은 마법사", "hard", "bossMonthly", false, false]]), NOW).weeklyStale, true, "abbreviated response");
  assert.equal(readSchedulerState({}, NOW).weeklyStale, true);
});

test("boss list merges game registration, clears and manual additions", () => {
  const state = readSchedulerState(wire([["루시드", "hard", "bossWeekly", true, false], ["윌", "normal", "bossWeekly", true, false],
    ["윌", "hard", "bossWeekly", false, true], ["듄켈", "hard", "bossWeekly", false, false]]), NOW);
  const rows = bossRows(state, { lucid: { difficulty: null, partySize: 2, added: false }, zakum: { difficulty: "chaos", partySize: 1, added: true } }, {}, NOW);
  const byKey = Object.fromEntries(rows.map(row => [row.boss.key, row]));
  assert.deepEqual(Object.keys(byKey).sort(), ["lucid", "will", "zakum"], "unregistered and uncleared bosses stay out");
  assert.equal(byKey.lucid.share, Math.floor(59_700_000 / 2)); assert.equal(byKey.lucid.cleared, false); assert.equal(byKey.lucid.registered, true);
  assert.equal(byKey.will.difficulty, "hard", "the difficulty actually cleared wins over the registered one");
  assert.equal(byKey.will.cleared, true); assert.equal(byKey.will.clearSource, "api");
  assert.equal(byKey.zakum.added, true);
  assert.deepEqual(rows.map(row => row.boss.key), ["zakum", "lucid", "will"], "list keeps the catalog (boss list) order");
  const totals = bossTotals(rows);
  assert.equal(totals.weekly.cleared, 73_200_000); assert.equal(totals.weekly.planned, 73_200_000 + 29_850_000 + 4_040_000);
  assert.equal(totals.weekly.clearedCount, 1); assert.equal(totals.weekly.count, 3);
});

test("after a reset the game keeps last period's clears until the character logs in", () => {
  const entries: [string, string, string, boolean, boolean][] = [["루시드", "hard", "bossWeekly", true, true], ["윌", "hard", "bossWeekly", true, true], ["검은 마법사", "hard", "bossMonthly", true, true]];
  const daily: [string, string, string, boolean, boolean] = ["자쿰", "normal", "bossDaily", false, false];
  const at = (text: string, list = entries) => readSchedulerState(wire(list), kst(text));
  const offline = at("2026-10-29T09:00:00"); const online = at("2026-10-29T09:00:00", [...entries, daily]);
  assert.equal(offline.loggedIn, false, "no daily boss entries: not logged in today"); assert.equal(online.loggedIn, true);
  // 목요일(주기 첫날): 접속하지 않았으면 주간 완료는 지난주 것이다. 월간(10/1부터)은 모르는 날이 있어 지난달 마지막 날과 비교한다.
  assert.deepEqual(judgeState(offline, new Map(), {}), { weekly: "stale", monthly: "fresh" });
  assert.deepEqual(judgeState(online, new Map(), {}), { weekly: "fresh", monthly: "fresh" });
  // 금요일: 목요일 접속 여부를 알면 그대로, 모르면 지난주 마지막 날(수요일)과 같은 완료는 의심한다.
  const friday = at("2026-10-30T09:00:00");
  assert.equal(judgeState(friday, new Map([["2026-10-29", true]]), {}).weekly, "fresh");
  assert.equal(judgeState(friday, new Map([["2026-10-29", false]]), {}).weekly, "stale");
  const wednesday = at("2026-10-28T20:00:00");
  assert.equal(judgeState(friday, new Map(), { weekly: wednesday }).weekly, "doubtful");
  assert.equal(judgeState(friday, new Map(), { weekly: at("2026-10-28T20:00:00", [entries[0]]) }).weekly, "fresh", "different clears: the character played this week");
  assert.equal(judgeState(friday, new Map(), {}).weekly, "fresh", "nothing to compare: trust it");
  // 11/1(월간 첫날)에 접속하지 않았으면 검은 마법사 완료는 지난달 것이다.
  assert.equal(judgeState(at("2026-11-01T09:00:00"), new Map([["2026-10-29", true], ["2026-10-30", true], ["2026-10-31", true]]), {}).monthly, "stale");

  const settled = settleState(offline, { weekly: "stale", monthly: "fresh" });
  assert.deepEqual(settled.waiting, ["weekly"]); assert.equal(settled.weeklyCount, 0);
  assert.deepEqual(bossRows(settled, {}, {}, kst("2026-10-29T09:00:00")).map(row => [row.boss.key, row.cleared]), [["lucid", false], ["will", false], ["black_mage", true]]);
  assert.deepEqual(settleState(online, { weekly: "fresh", monthly: "fresh" }).waiting, []);
});

test("completion from an earlier week is ignored, stored clears keep their price and stale responses fall back to settings", () => {
  const lastWeek = readSchedulerState(wire([["카링", "normal", "bossWeekly", true, true]]), kst("2026-09-30T12:00:00"));
  const [row] = bossRows(lastWeek, {}, {}, NOW);
  assert.equal(row.boss.key, "kaling"); assert.equal(row.cleared, false, "last week's clear does not count this week"); assert.equal(row.registered, true);
  const cleared = bossRows(null, {}, { kaling: { period: "2026-10-01", difficulty: "normal", partySize: 3, price: 678_000_000, source: "manual" } }, NOW)[0];
  assert.equal(cleared.price, 678_000_000, "price at clear time"); assert.equal(cleared.share, 226_000_000); assert.equal(cleared.clearSource, "manual");
  assert.equal(bossRows(null, {}, { kaling: { period: "2026-09-24", difficulty: "normal", partySize: 3, price: 1, source: "manual" } }, NOW).length, 0, "old period clear is ignored");
  const stale: BossState = { ...lastWeek, weeklyStale: true };
  assert.equal(bossRows(stale, {}, {}, NOW).length, 0);
  assert.equal(bossRows(stale, { kaling: { difficulty: "easy", partySize: 1, added: true } }, {}, NOW)[0].difficulty, "easy");
});

test("a deleted boss stays out while the game scheduler still lists it, and the hide lifts once the game drops it", () => {
  // 챌린저스 월드가 끝나도 넥슨 스케줄러에 남는 시즌 보스.
  const state = readSchedulerState(wire([["시즌 보스 메이린", "hard", "bossWeekly", true, false], ["루시드", "hard", "bossWeekly", true, false]]), NOW);
  assert.deepEqual(bossRows(state, {}, {}, NOW).map(row => row.boss.key), ["lucid", "meirin"]);
  const hidden = { meirin: { difficulty: null, partySize: 1, added: false, hidden: true } };
  const rows = bossRows(state, hidden, {}, NOW);
  assert.deepEqual(rows.map(row => row.boss.key), ["lucid"]);
  assert.equal(bossTotals(rows).weekly.planned, 59_700_000, "a deleted boss leaves expected income");
  assert.deepEqual(hiddenBosses(state, hidden, {}, NOW).map(boss => boss.key), ["meirin"], "still in the game scheduler, so it can be restored");
  const clear = { meirin: { period: "2026-10-01", difficulty: "hard", partySize: 1, price: 600_000_000, source: "api" as const } };
  assert.deepEqual(bossRows(state, hidden, clear, NOW).map(row => row.boss.key), ["lucid"], "even a clear this week does not bring it back");
  const dropped = readSchedulerState(wire([["루시드", "hard", "bossWeekly", true, false]]), NOW);
  assert.deepEqual(hiddenBosses(dropped, hidden, {}, NOW), [], "the game dropped it, so sync can lift the hide");
  assert.deepEqual(hiddenBosses(dropped, hidden, clear, NOW).map(boss => boss.key), ["meirin"], "a clear this week keeps the hide until the reset");
  assert.deepEqual(hiddenBosses(state, { lucid: { hidden: false } }, {}, NOW), []);
});

test("only twelve weekly bosses count toward expected income, cleared ones first; monthly bosses are separate", () => {
  const weekly = BOSSES.filter(boss => boss.cycle === "weekly").slice(0, 14);
  const settings = Object.fromEntries(weekly.map(boss => [boss.key, { difficulty: boss.levels[0].difficulty, partySize: 1, added: true }]));
  settings.black_mage = { difficulty: "hard", partySize: 1, added: true };
  const cheapest = weekly[0];
  const rows = bossRows(null, settings, { [cheapest.key]: { period: "2026-10-01", difficulty: cheapest.levels[0].difficulty, partySize: 1, price: cheapest.levels[0].price, source: "manual" } }, NOW);
  const over = rows.filter(row => row.overLimit);
  assert.equal(over.length, 2); assert.ok(!rows.find(row => row.boss.key === cheapest.key)!.overLimit, "a cleared boss always counts");
  const totals = bossTotals(rows);
  assert.equal(totals.weekly.count, 12); assert.equal(totals.monthly.planned, 465_000_000);
  assert.equal(rows.find(row => row.boss.key === "black_mage")!.period, "2026-10-01");
});

test("bosses cleared beyond the weekly limit do not add to this week's income", () => {
  const weekly = BOSSES.filter(boss => boss.cycle === "weekly").slice(0, 14);
  const clears = Object.fromEntries(weekly.map(boss => [boss.key, { period: "2026-10-01", difficulty: boss.levels[0].difficulty, partySize: 1, price: boss.levels[0].price, source: "manual" as const }]));
  const totals = bossTotals(bossRows(null, {}, clears, NOW));
  const shares = weekly.map(boss => boss.levels[0].price).sort((a, b) => b - a);
  assert.equal(totals.weekly.cleared, shares.slice(0, 12).reduce((sum, value) => sum + value, 0)); assert.equal(totals.weekly.clearedCount, 14);
});

test("boss income counts each character's top twelve weekly shares, season bosses on top and monthly bosses per month", () => {
  const weekly = BOSSES.filter(boss => boss.cycle === "weekly").slice(0, 14);
  const clear = (characterId: string, period: string, boss: string, price: number, partySize = 1) => ({ characterId, period, boss, price, partySize });
  const clears = weekly.map(boss => clear("a", "2026-10-01", boss.key, boss.levels.at(-1)!.price));
  clears.push(clear("a", "2026-10-01", "meirin", 600_000_000), clear("a", "2026-10-01", "black_mage", 9_200_000_000, 2), clear("b", "2026-10-01", "lucid", 59_700_000, 3), clear("a", "2026-10-01", "unknown", 1));
  const rows = bossIncome(clears);
  const shares = weekly.map(boss => boss.levels.at(-1)!.price).sort((x, y) => y - x);
  const a = rows.find(row => row.characterId === "a" && row.cycle === "weekly")!;
  assert.equal(a.count, 13, "twelve weekly bosses + the season boss"); assert.equal(a.dropped, 2);
  assert.equal(a.amount, shares.slice(0, 12).reduce((sum, value) => sum + value, 0) + 600_000_000);
  assert.deepEqual(rows.find(row => row.cycle === "monthly"), { characterId: "a", period: "2026-10-01", cycle: "monthly", amount: 4_600_000_000, count: 1, dropped: 0 });
  assert.equal(rows.find(row => row.characterId === "b")!.amount, 19_900_000, "price ÷ party, floored");
});

test("boss income groups every week into the month its Thursday starts in, newest month first", () => {
  const row = (period: string, amount: number, cycle: "weekly" | "monthly" = "weekly") => ({ characterId: "a", period, cycle, amount, count: 1, dropped: 0 });
  const months = incomeByMonth([row("2026-09-24", 100), row("2026-10-01", 200), row("2026-10-01", 50), row("2026-10-29", 300), row("2026-10-01", 1000, "monthly")], kst("2026-11-03T12:00:00"));
  assert.deepEqual(months.map(month => month.month), ["2026-11", "2026-10", "2026-09"]);
  assert.deepEqual(months[0].weeks.map(week => [week.start, week.amount]), [["2026-11-05", 0], ["2026-11-12", 0], ["2026-11-19", 0], ["2026-11-26", 0]], "the week of 10/29 belongs to October; later weeks show as empty");
  const october = months[1];
  assert.deepEqual(october.weeks.map(week => [week.start, week.amount, week.current]),
    [["2026-10-01", 250, false], ["2026-10-08", 0, false], ["2026-10-15", 0, false], ["2026-10-22", 0, false], ["2026-10-29", 300, true]]);
  assert.equal(october.weeks.at(-1)!.end, "2026-11-04");
  assert.equal(october.monthly, 1000); assert.equal(october.total, 1550);
  assert.deepEqual(months[2].weeks.map(week => week.start), ["2026-09-03", "2026-09-10", "2026-09-17", "2026-09-24"]);
  assert.deepEqual(incomeByMonth([], NOW).map(month => [month.month, month.weeks.length, month.total]), [["2026-10", 5, 0]], "no records: this month only");
});

const record = (patch: Partial<ProfitRecord>): ProfitRecord => ({ id: "x", characterId: "c", day: "2026-10-03", startedAt: kst("2026-10-03T10:00:00"),
  endedAt: kst("2026-10-03T10:30:00"), status: "saved", meso: 100_000_000, fragments: 10, auctionPrice: "8000000", manualPrice: null, map: null, potions: 1, ...patch });

test("hunting profit adds meso and fragment value and groups by day, Thursday week and month", () => {
  assert.deepEqual(valueOf(record({})), { fragmentValue: 80_000_000, profit: 180_000_000, unpriced: false });
  assert.deepEqual(valueOf(record({ auctionPrice: null, manualPrice: "5000000" })).fragmentValue, 50_000_000);
  assert.deepEqual(valueOf(record({ auctionPrice: null })), { fragmentValue: null, profit: 100_000_000, unpriced: true });
  assert.equal(valueOf(record({ meso: null, fragments: null })).profit, null);
  assert.equal(bucketKey(record({}), "week"), "2026-10-01"); assert.equal(bucketKey(record({}), "month"), "2026-10");
  const rows = [record({ id: "a" }), record({ id: "b", day: "2026-09-30", startedAt: kst("2026-09-30T10:00:00"), endedAt: kst("2026-09-30T12:00:00") }),
    record({ id: "c", meso: null, fragments: null })];
  const weeks = summarize(rows, "week");
  assert.deepEqual(weeks.map(bucket => bucket.key), ["2026-10-01", "2026-09-24"]);
  assert.equal(weeks[0].hunts, 2); assert.equal(weeks[0].counted, 1); assert.equal(weeks[0].profit, 180_000_000);
  const all = total(rows); assert.equal(all.profit, 360_000_000); assert.equal(all.ms, 3 * 3600_000);
  assert.equal(hourly(all), 120_000_000); assert.equal(hourly(total([record({ endedAt: kst("2026-10-03T10:05:00") })])), null, "too short to rate");
  assert.deepEqual(daysBetween("2026-09-29", "2026-10-02"), ["2026-09-29", "2026-09-30", "2026-10-01", "2026-10-02"]);
});

test("ratio sort lists easier bosses first, then bosses missing from the table, then over-limit ones", () => {
  for (const [key, ratios] of Object.entries(BOSS_RATIO)) for (const difficulty of Object.keys(ratios)) assert.ok(levelOf(findBoss(key)!, difficulty), `${key} ${difficulty}`);
  const now = kst("2026-10-03T12:00:00");
  const pick = (entries: [string, string][]) => Object.fromEntries(entries.map(([key, difficulty]) => [key, { difficulty, partySize: 1, added: true }]));
  const order = (settings: ReturnType<typeof pick>) => bossSections(bossRows(null, settings, {}, now), "ratio").left.map(row => `${row.boss.key}:${row.difficulty}`);
  // 하드 스우·데미안은 기준표에 없어 목록 순서대로 뒤에 온다.
  assert.deepEqual(order(pick([["lotus", "hard"], ["damien", "hard"], ["lucid", "hard"], ["will", "hard"], ["verus_hilla", "hard"], ["chosen_seren", "hard"], ["guardian_kalos", "easy"]])),
    ["will:hard", "verus_hilla:hard", "lucid:hard", "guardian_kalos:easy", "chosen_seren:hard", "lotus:hard", "damien:hard"]);
  assert.deepEqual(order(pick([["lucid", "hard"], ["verus_hilla", "normal"], ["chosen_seren", "normal"], ["guardian_kalos", "normal"]])),
    ["verus_hilla:normal", "lucid:hard", "chosen_seren:normal", "guardian_kalos:normal"], "difficulty decides the ratio");
  const thirteen = BOSSES.filter(boss => boss.cycle === "weekly").slice(-13).map(boss => [boss.key, boss.levels[0].difficulty] as [string, string]);
  const left = bossSections(bossRows(null, pick(thirteen), {}, now), "ratio").left;
  assert.equal(left.length, 13); assert.deepEqual(left.map(row => row.overLimit), [...Array(12).fill(false), true]);
});

test("boss list sections keep what is left first, park over-limit bosses last and leave the 13/12 count alone", () => {
  const now = kst("2026-10-03T12:00:00"); const weekly = BOSSES.filter(boss => boss.cycle === "weekly");
  const setting = (key: string) => [key, { difficulty: findBoss(key)!.levels[0].difficulty, partySize: 1, added: true }] as const;
  const clear = (key: string) => [key, { period: periodOf(findBoss(key)!.cycle, now), difficulty: findBoss(key)!.levels[0].difficulty, partySize: 1, price: findBoss(key)!.levels[0].price, source: "manual" as const }] as const;
  const thirteen = weekly.slice(-13).map(boss => boss.key);
  const settings = Object.fromEntries([...thirteen, "black_mage", "meirin"].map(setting));

  const open = bossSections(bossRows(null, settings, Object.fromEntries([clear(thirteen[12])]), now));
  assert.equal(open.left.length, 13, "11 weekly + season boss + one over the limit"); assert.equal(open.remaining, 12);
  assert.equal(open.left.at(-1)!.overLimit, true); assert.equal(open.left.filter(row => row.overLimit).length, 1);
  assert.equal(open.remainingAmount, open.left.slice(0, 12).reduce((sum, row) => sum + row.share, 0));
  assert.deepEqual(open.monthly.map(row => row.boss.key), ["black_mage"]); assert.equal(open.finished, false);
  const shares = bossSections(bossRows(null, settings, {}, now), "share").left.slice(0, 13).map(row => row.share);
  assert.deepEqual(shares, [...shares].sort((a, b) => b - a));

  const all = bossRows(null, settings, Object.fromEntries([...thirteen, "meirin"].map(clear)), now); const done = bossSections(all);
  assert.equal(done.finished, true, "a remaining monthly boss does not block the week"); assert.equal(done.done.length, 14);
  assert.deepEqual([bossTotals(all).weekly.clearedCount, bossTotals(all).weekly.count], [13, 12]);
  assert.equal(bossSections([]).finished, false);
});

test("a failed save or undo restores only that boss", () => {
  const setting = (partySize: number) => ({ difficulty: "hard", partySize, added: false });
  const clear = { period: "2026-10-01", difficulty: "hard", partySize: 1, price: 1, source: "manual" as const };
  const before = { id: "c", settings: { will: setting(1) } as Record<string, ReturnType<typeof setting>>, clears: {} };
  const current = { id: "c", settings: { will: setting(3), lucid: setting(2) }, clears: { will: clear, lucid: clear } };
  assert.deepEqual(restoreBoss(current, before, "will"), { id: "c", settings: { will: setting(1), lucid: setting(2) }, clears: { lucid: clear } });
  assert.deepEqual(restoreBoss(current, before, "lucid"), { id: "c", settings: { will: setting(3) }, clears: { will: clear } });
  assert.deepEqual(current.clears, { will: clear, lucid: clear }, "the current state is not mutated");
});

test("copying a boss setup matches the source list but keeps clears, event bosses and the game registration in mind", () => {
  const now = kst("2026-10-03T12:00:00"); const week = periodOf("weekly", now);
  const set = (difficulty: string | null, partySize = 1, added = true, hidden = false) => ({ difficulty, partySize, added, hidden });
  const clear = (difficulty: string, partySize = 1) => ({ period: week, difficulty, partySize, price: 1, source: "manual" as const });
  const entry = (boss: string, difficulty: string) => ({ boss, name: findBoss(boss)!.name, difficulty, cycle: "weekly" as const, registered: true, complete: false });
  const source = bossRows(null, { lucid: set("hard", 2), will: set("hard"), black_mage: set("hard"), lotus: set("hard", 2), meirin: set("normal") }, {}, now);
  const target = {
    state: { fetchedAt: now, bosses: [entry("will", "normal"), entry("damien", "hard")], weeklyCount: 0, weeklyLimit: 12, weeklyStale: false },
    settings: { lotus: set("hard", 2), kaling: set("normal", 3), guardian_kalos: set("easy"), lucid: set(null, 1, false, true) },
    clears: { kaling: clear("normal", 3), lucid: clear("normal", 1) },
  };
  const plan = copyPlan(source, target, now);
  assert.deepEqual(plan, {
    lucid: set("hard", 2), will: set("hard", 1, false), black_mage: set("hard"),
    damien: set(null, 1, false, true), guardian_kalos: set(null, 1, false, false),
  }, "lotus is already equal; the cleared kaling and the season boss are left alone");
  const after = bossRows(target.state, { ...target.settings, ...plan }, target.clears, now);
  assert.deepEqual(after.map(row => row.boss.key).sort(), ["black_mage", "kaling", "lotus", "lucid", "will"]);
  assert.deepEqual([after.find(row => row.boss.key === "lucid")!.difficulty, after.find(row => row.boss.key === "lucid")!.partySize], ["normal", 1], "this week's clear keeps its own difficulty and party");
  assert.deepEqual(copyPlan(source, { ...target, settings: { ...target.settings, ...plan } }, now), {}, "copying twice changes nothing");
});

test("bulk boss settings are validated one by one", () => {
  const boss = findBoss("lucid")!; const ok = { difficulty: "hard", partySize: 2, added: true, hidden: false };
  assert.deepEqual(settingInput(boss, ok), ok);
  assert.deepEqual(settingInput(boss, { ...ok, hidden: true }), { difficulty: null, partySize: 2, added: false, hidden: true });
  assert.deepEqual(settingInput(boss, { ...ok, difficulty: null, added: false }), { difficulty: null, partySize: 2, added: false, hidden: false });
  for (const bad of [null, "x", {}, { ...ok, difficulty: "extreme" }, { ...ok, difficulty: undefined }, { ...ok, partySize: 0 }, { ...ok, partySize: 99 }, { ...ok, partySize: 1.5 }, { ...ok, partySize: "2" }, { ...ok, added: 1 }, { ...ok, hidden: undefined }])
    assert.equal(settingInput(boss, bad), null, JSON.stringify(bad));
});

test("the weekly crystal sale limit is shared per maple ID, with challengers worlds counted apart", () => {
  assert.equal(capGroup({ mapleId: 0, world: "스카니아" }).key, capGroup({ mapleId: 0, world: null }).key, "worlds no longer matter");
  assert.notEqual(capGroup({ mapleId: 0, world: "스카니아" }).key, capGroup({ mapleId: 1, world: "스카니아" }).key);
  assert.equal(capGroup({ mapleId: 0, world: "챌린저스2" }).label, "본계정 · 챌린저스 월드");
  assert.deepEqual([0, 1, 2].map(mapleIdLabel), ["본계정", "부계정", "부계정 2"]);
  assert.deepEqual([0, 5, 6, -1, 1.5, "1", null].map(isMapleId), [true, true, false, false, false, false, false]);
  const item = (share: number, cleared = false) => ({ share, cleared });
  assert.deepEqual(overCap([item(1, true), item(9), item(5), item(3)], 2), [item(5), item(3)], "cleared crystals are sold first, then the expensive ones");
});

test("crystals over the sale limit leave the account totals but not the list counts", () => {
  const now = kst("2026-12-29T12:00:00"); const twelve = BOSSES.filter(boss => boss.cycle === "weekly").slice(-12);
  const settings = Object.fromEntries([...twelve, findBoss("black_mage")!, findBoss("meirin")!].map(boss => [boss.key, { difficulty: boss.levels[0].difficulty, partySize: 1, added: true }]));
  const entries = (count: number, mapleId: (index: number) => number = () => 0) => Array.from({ length: count }, (_, index) => ({ id: `c${index}`, owner: { mapleId: mapleId(index), world: null }, rows: bossRows(null, settings, {}, now) }));
  const seven = capWeek(entries(7)); assert.deepEqual([seven.groups[0].count, seven.groups[0].over, seven.plannedCut], [84, 0, 0], "season and monthly bosses are not counted");
  const eight = capWeek(entries(8)); const cheapest = entries(8).flatMap(entry => entry.rows.filter(row => row.boss.cycle === "weekly").map(row => row.share)).sort((a, b) => a - b).slice(0, 6);
  assert.deepEqual([eight.groups[0].count, eight.groups[0].over, eight.excluded.size], [96, 6, 6]);
  assert.equal(eight.plannedCut, cheapest.reduce((sum, value) => sum + value, 0)); assert.equal(eight.clearedCut, 0);
  assert.deepEqual(bossTotals(entries(8)[0].rows).weekly.count, 12, "each character still shows 12");
  const split = capWeek(entries(8, index => index % 2)); assert.deepEqual(split.groups.map(group => [group.label, group.count, group.over]), [["본계정", 48, 0], ["부계정", 48, 0]]);
});

test("past weeks apply the sale limit from the week it became per maple ID", () => {
  const weekly = BOSSES.filter(boss => boss.cycle === "weekly").slice(-12); const ids = Array.from({ length: 8 }, (_, index) => `c${index}`);
  const clears = (period: string) => ids.flatMap(characterId => weekly.map(boss => ({ characterId, period, boss: boss.key, price: BigInt(boss.levels[0].price), partySize: 1 })));
  const sum = (rows: { amount: number; count: number }[]) => [rows.reduce((total, row) => total + row.amount, 0), rows.reduce((total, row) => total + row.count, 0)];
  const all = clears(CAP_SINCE).map(row => Number(row.price)).sort((a, b) => b - a); const full = all.reduce((total, value) => total + value, 0);
  const one = ids.map(id => ({ id, mapleId: 0, world: null })); const two = ids.map((id, index) => ({ id, mapleId: index % 2, world: null }));
  assert.deepEqual(sum(accountIncome(clears(CAP_SINCE), one)), [all.slice(0, 90).reduce((total, value) => total + value, 0), 90]);
  assert.deepEqual(sum(accountIncome(clears(CAP_SINCE), two)), [full, 96]);
  assert.deepEqual(sum(accountIncome(clears("2026-11-12"), one)), [full, 96], "earlier weeks are left as they were");
  assert.deepEqual(sum(accountIncome([...clears(CAP_SINCE), ...clears("2026-11-26")], one))[1], 180, "each week has its own limit");
});

const plan = (value: Partial<BossPlanView>): BossPlanView => ({ day: null, time: null, week: null, weekDay: null, weekTime: null, memo: "", ...value });

test("a party plan repeats weekly, and moving it for one week returns to the usual time", () => {
  const usual = planFromForm(undefined, { day: 3, time: "22:00", weekly: true, memo: " 고정팟 " }, "2026-12-24"); assert.deepEqual(usual, plan({ day: 3, time: "22:00", memo: "고정팟" }));
  const moved = planFromForm(usual, { day: 5, time: "22:30", weekly: false, memo: "고정팟" }, "2026-12-24");
  assert.deepEqual(planIn(moved, "2026-12-24"), { day: 5, time: "22:30", repeats: true, moved: true }); assert.deepEqual(planIn(moved, "2026-12-31"), { day: 3, time: "22:00", repeats: true, moved: false });
  assert.deepEqual(planFromForm(moved, { day: 5, time: "22:30", weekly: true, memo: "" }, "2026-12-24"), plan({ day: 5, time: "22:30" }), "weekly replaces both");
  const once = planFromForm(undefined, { day: 0, time: "00:00", weekly: false, memo: "" }, "2026-12-24");
  assert.deepEqual(planIn(once, "2026-12-24"), { day: 0, time: "00:00", repeats: false, moved: false }); assert.equal(planIn(once, "2026-12-31"), null); assert.equal(planIn(undefined, "2026-12-24"), null);
});

test("party plans are validated before saving", () => {
  const limbo = findBoss("limbo")!; const mage = findBoss("black_mage")!; const usual = plan({ day: 6, time: "23:59" }); const once = plan({ week: "2026-12-24", weekDay: 0, weekTime: "00:00" });
  assert.deepEqual(planInput(limbo, { ...usual, extra: 1 }), usual); assert.deepEqual(planInput(limbo, once), once); assert.deepEqual(planInput(mage, once), once);
  assert.equal(planInput(mage, usual), null, "a monthly boss cannot repeat weekly");
  for (const bad of [null, [], {}, plan({}), { ...usual, day: 7 }, { ...usual, day: "1" }, { ...usual, time: "24:00" }, { ...usual, time: null }, { ...usual, time: "9:00" }, { ...once, week: "2026-12-25" }, { ...once, week: "2026-13-40" }, { ...once, weekTime: null }, { ...usual, week: "2026-12-24" }, { ...usual, memo: "가".repeat(101) }, { ...usual, memo: null }])
    assert.equal(planInput(limbo, bad), null, JSON.stringify(bad));
});

test("this week's schedule is in time order, flags missed runs and lists party bosses without a time", () => {
  const now = kst("2026-12-29T11:00:00"); const party = (key: string, partySize: number) => [key, { difficulty: findBoss(key)!.levels[0].difficulty, partySize, added: true }] as const;
  const settings = Object.fromEntries([party("limbo", 3), party("kaling", 3), party("lotus", 1), party("will", 2)]);
  const clears = { will: { period: "2026-12-24", difficulty: findBoss("will")!.levels[0].difficulty, partySize: 2, price: 1, source: "manual" as const } };
  const entry = (plans: Record<string, BossPlanView>) => [{ id: "a", rows: bossRows(null, settings, clears, now), plans }];
  const items = weekSchedule(entry({ kaling: plan({ day: 5, time: "22:30" }), will: plan({ day: 0, time: "21:00" }), lotus: plan({ day: 2, time: "21:00" }), damien: plan({ day: 1, time: "21:00" }) }), now);
  assert.deepEqual(items.map(item => [item.row.boss.key, item.late]), [["will", false], ["lotus", true], ["kaling", false]], "bosses outside the list are left out");
  assert.equal(items[2].at, kst("2026-12-29T22:30:00")); assert.deepEqual(items.map(item => planLabel(item, now)), ["목 21:00", "토 21:00", "오늘 22:30"]);
  const at = kst("2026-12-29T22:30:00"); const late = (time: number) => weekSchedule(entry({ kaling: plan({ day: 5, time: "22:30" }) }), time)[0].late;
  assert.deepEqual([late(at), late(at + LATE_MS - 1), late(at + LATE_MS)], [false, false, true]);
  assert.deepEqual(unscheduled(entry({ kaling: plan({ day: 5, time: "22:30" }) }), now).map(item => item.row.boss.key), ["limbo"], "solo and cleared bosses need no time");
  assert.deepEqual([planToday(kst("2026-12-24T00:00:00")), planToday(kst("2026-12-30T23:59:59")), planToday(kst("2026-12-31T00:00:00"))], [0, 6, 0]);
});
