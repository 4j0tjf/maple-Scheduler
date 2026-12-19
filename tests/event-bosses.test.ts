import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";
import path from "node:path";
import { autoBossKey, BOSSES, findBoss, LOW_TIER_BOSSES } from "../src/data/bosses";
import { addableBosses, bossRows, bossTotals, hiddenBosses, readSchedulerState, type BossState } from "../src/services/boss-plan";
import { bossCatalog, eventEnded, eventShort, eventUntil, matchEvent, nameVariants, noticeText, priceBosses, readNoticeList, unknownBosses, type EventBossView } from "../src/services/event-bosses";

const NOW = Date.parse("2026-12-19T12:00:00+09:00");
const flag = (value: boolean) => value ? "true" : "false";
const item = (name: string, difficulty: string, registered: boolean, complete = false, cycle = "bossWeekly") =>
  ({ content_name: name, difficulty, cycle, registration_flag: flag(registered), complete_flag: flag(complete) });
const scheduler = (bosses: ReturnType<typeof item>[]): BossState => readSchedulerState({
  boss_contents: [item("자쿰", "chaos", true), item("일간 보스", "normal", false, false, "bossDaily"), ...bosses],
  weekly_boss_clear_count: 0, weekly_boss_clear_limit_count: 12,
}, NOW);
test("보스 추가 목록: 레벨과 무관하게 목록에 없는 보스 전부, 하드 스우 미만·끝난 시즌·기간을 모르는 시즌 보스는 뺀다", () => {
  const later = Date.parse("2027-01-14T23:59:00+09:00"); const ended = Date.parse("2026-12-18T23:59:00+09:00");
  const queen = autoBossKey("이벤트 보스 설원의 여왕"); const mystery = autoBossKey("수수께끼 보스"); const past = autoBossKey("지난 이벤트 보스");
  const keys = (list: { key: string }[]) => list.map(boss => boss.key);
  const plain = bossCatalog([]);
  const normal = BOSSES.filter(boss => boss.cycle !== "season" && !LOW_TIER_BOSSES.has(boss.key)).map(boss => boss.key);
  assert.deepEqual([...LOW_TIER_BOSSES], ["zakum", "magnus", "papulatus", "von_bon", "pierre", "crimson_queen", "vellum"]);
  // 시즌 보스(메이린)는 이벤트 공지에서 진행 중인 기간을 찾지 못하면 나오지 않는다. 자쿰~벨룸도 없다.
  assert.deepEqual(keys(addableBosses(plain, new Set(), NOW)), normal);
  assert.ok(normal.includes("lotus") && normal.includes("jupiter") && normal.includes("black_mage"), "고레벨·월간 보스까지 전부");
  assert.deepEqual(keys(addableBosses(plain, new Set(["lotus", "jupiter"]), NOW)), normal.filter(key => key !== "lotus" && key !== "jupiter"), "이미 목록에 있는 보스는 뺀다");

  const catalog = bossCatalog([view({ key: "meirin", name: "시즌 보스 메이린", endsAt: later }),
    view({ key: queen, name: "이벤트 보스 설원의 여왕", auto: true, endsAt: later }), view({ key: mystery, name: "수수께끼 보스", auto: true }),
    view({ key: past, name: "지난 이벤트 보스", auto: true, endsAt: ended })]);
  assert.deepEqual(keys(addableBosses(catalog, new Set(), NOW)), [...normal.slice(0, normal.indexOf("jupiter") + 1), "meirin", queen], "진행 중인 이벤트만");
  assert.ok(!keys(addableBosses(catalog, new Set(), later + 1)).includes("meirin"), "끝나면 빠진다");
  // 이미 게임 스케줄러에 등록한 지난 시즌 보스는 보스 추가 목록과 별개로 목록에 남는다(기간을 모르면 판단하지 않는다).
  assert.ok(bossRows(scheduler([item("시즌 보스 메이린", "hard", true)]), {}, {}, NOW, plain).some(row => row.boss.key === "meirin"));
});

test("결정석 가격표: 시즌 보스(메이린)는 끝나도 남기고, 자동 감지 보스는 가격 미정으로 넣었다가 기간이 끝나면 뺀다", () => {
  const ended = Date.parse("2026-12-18T23:59:00+09:00"); const later = Date.parse("2027-01-14T23:59:00+09:00");
  const keys = (list: { key: string }[]) => list.map(boss => boss.key);
  const base = BOSSES.map(boss => boss.key);
  const queen = autoBossKey("이벤트 보스 설원의 여왕"); const mystery = autoBossKey("수수께끼 보스"); const past = autoBossKey("지난 이벤트 보스");
  assert.deepEqual(keys(priceBosses(bossCatalog([]), NOW)), base, "이벤트 정보가 없으면 기존 보스만");
  const catalog = bossCatalog([view({ key: "meirin", name: "시즌 보스 메이린", endsAt: ended }),
    view({ key: queen, name: "이벤트 보스 설원의 여왕", auto: true, difficulties: ["normal", "hard"], endsAt: later }),
    view({ key: mystery, name: "수수께끼 보스", auto: true }), view({ key: past, name: "지난 이벤트 보스", auto: true, endsAt: ended })]);
  assert.deepEqual(keys(priceBosses(catalog, NOW)), [...base, queen, mystery], "메이린은 기간이 끝나도 남고, 끝난 자동 감지 보스만 빠진다(기간을 모르면 남는다)");
  assert.ok(!keys(priceBosses(catalog, later + 1)).includes(queen), "기간이 끝나면 가격표에서도 빠진다");
  assert.deepEqual(priceBosses(catalog, NOW).filter(boss => boss.auto).map(boss => boss.levels.map(level => level.price)), [[0, 0], [0]], "가격은 모른다(0)");
});

const findBossIn = (catalog: ReturnType<typeof bossCatalog>, key: string) => catalog.find(boss => boss.key === key)!;
const view = (patch: Partial<EventBossView> & { key: string; name: string }): EventBossView =>
  ({ auto: false, cycle: "weekly", difficulties: [], endsAt: null, title: null, url: null, ...patch });

test("힐데는 기존 이벤트 키와 기간을 유지하고 주간 보스와 가격표에 같은 1인 보상을 표시한다", () => {
  const name = "시즌 보스 힐데"; const key = autoBossKey(name);
  const endsAt = Date.parse("2027-03-17T23:59:00+09:00");
  const catalog = bossCatalog([view({ key, name, auto: true, difficulties: ["normal"], endsAt })]);
  const listed = priceBosses(catalog, NOW).filter(boss => boss.key === key);
  assert.equal(listed.length, 1);
  const [boss] = listed;
  assert.ok(!boss.auto);
  assert.equal(boss.event?.endsAt, endsAt);
  assert.equal(boss.cycle, "season");
  assert.ok(addableBosses(catalog, new Set(), NOW).includes(boss));
  assert.ok(!addableBosses(catalog, new Set(), endsAt).includes(boss));
  assert.deepEqual(boss.levels, [
    { difficulty: "normal", price: 200_000_000 }, { difficulty: "hard", price: 450_000_000 },
    { difficulty: "extreme", price: 750_000_000 },
  ]);
  for (const { difficulty, price } of boss.levels) {
    const state = scheduler([item(name, difficulty, true, true)]);
    assert.equal(state.bosses.find(entry => entry.name === name)?.boss, key);
    const rows = bossRows(state, {}, {}, NOW, catalog).filter(row => row.boss.key === key);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].maxParty, 1);
    assert.deepEqual(bossTotals(rows).weekly, { planned: price, cleared: price, count: 0, clearedCount: 0 });
  }
  const old = scheduler([item(name, "normal", true)]);
  old.bosses = old.bosses.map(entry => entry.name === name ? { ...entry, boss: null, cycle: "weekly" } : entry);
  const settings = { [key]: { added: false, difficulty: "hard", partySize: 3 } };
  assert.equal(bossRows(old, settings, {}, NOW, catalog).find(row => row.boss.key === key)?.share, 450_000_000);
});

test("공지 본문: 태그·스크립트를 빼고 이미지 대체 글자와 엔티티를 살려 이름 찾기용 글자로 만든다", () => {
  const text = noticeText("[이벤트] 겨울 시즌", `<style>.a{color:red}</style><p>시즌&nbsp;보스 <b>메이린</b>을 처치하세요</p>
    <img src="x.png" alt="이벤트 보스 &quot;설원의 여왕&quot;"><script>var 가짜보스 = 1;</script>&#xD14C;&#49828;&#xD2B8;`);
  assert.ok(text.includes("시즌보스메이린"));
  assert.ok(text.includes("설원의여왕"), "이미지 대체 글자");
  assert.ok(text.includes("테스트"), "숫자 엔티티");
  assert.ok(!text.includes("가짜보스") && !text.includes("color"), "스크립트·스타일은 버린다");
  assert.ok(text.startsWith("이벤트겨울시즌"), "제목도 넣는다");
});

test("이름 찾기: 시즌 보스·이벤트 보스 머리말을 뺀 이름으로도 찾고, 가장 늦게 끝나는 공지를 고른다", () => {
  assert.equal(eventShort("시즌 보스 메이린"), "메이린");
  assert.equal(eventShort("[이벤트] 이벤트보스 설원의 여왕"), "설원의 여왕");
  assert.equal(eventShort("이벤트 보스"), "이벤트 보스", "머리말만 있으면 그대로");
  assert.deepEqual(nameVariants("시즌 보스 메이린", "메이린"), ["시즌보스메이린", "메이린"]);
  assert.deepEqual(nameVariants("윌"), [], "한 글자 이름은 관련 없는 글에 너무 자주 나온다");
  const end1 = Date.parse("2026-12-31T23:59:00+09:00"); const end2 = Date.parse("2027-01-14T23:59:00+09:00");
  const notices = [
    { id: 1, title: "메이린 처치 이벤트", url: "https://a/1", endsAt: end1, text: noticeText("메이린 처치 이벤트", "") },
    { id: 2, title: "챌린저스 월드 시즌 3", url: "https://a/2", endsAt: end2, text: noticeText("챌린저스 월드 시즌 3", "<p>시즌 보스 메이린 등장</p>") },
    { id: 3, title: "끝이 없는 메이린 안내", url: "https://a/3", endsAt: null, text: null },
    { id: 4, title: "다른 이벤트", url: "https://a/4", endsAt: end2 + 1, text: noticeText("다른 이벤트", "<p>사냥</p>") },
  ];
  assert.deepEqual(matchEvent(nameVariants("시즌 보스 메이린", "메이린"), notices), { endsAt: end2, noticeId: 2, title: "챌린저스 월드 시즌 3", url: "https://a/2" });
  assert.equal(matchEvent(nameVariants("설원의 여왕"), notices), null);
  // 본문을 아직 받지 못한 공지는 제목으로만 찾는다.
  assert.equal(matchEvent(["여왕"], [{ id: 9, title: "여왕의 귀환", url: "", endsAt: end1, text: null }])?.noticeId, 9);
});

test("넥슨 공지 목록 해석: 기간이 없거나 형식이 틀린 줄을 걸러낸다", () => {
  const items = readNoticeList({ event_notice: [
    { title: "A", url: "https://maplestory.nexon.com/News/Event/1", notice_id: 1, date: "2026-12-18T10:00+09:00", date_event_start: "2026-12-18T10:00+09:00", date_event_end: "2027-01-14T23:59+09:00" },
    { title: "B", url: "javascript:alert(1)", notice_id: "2", date_event_end: null },
    { title: 3, notice_id: 3 }, { title: "D", notice_id: -1 }, null,
  ] });
  assert.deepEqual(items, [
    { id: 1, title: "A", url: "https://maplestory.nexon.com/News/Event/1", startsAt: Date.parse("2026-12-18T10:00+09:00"), endsAt: Date.parse("2027-01-14T23:59+09:00") },
    { id: 2, title: "B", url: "", startsAt: null, endsAt: null },
  ]);
  assert.deepEqual(readNoticeList(null), []);
  assert.equal(eventUntil(Date.parse("2027-01-14T23:59+09:00")), "1/14까지");
  assert.equal(eventUntil(Date.parse("2027-01-08T10:00+09:00")), "1/8 10:00까지");
});

test("자동 감지: 보스 목록에 없는 보스를 이름별로 모으고, 시즌 보스처럼 12마리 제한 밖·가격 0으로 목록에 넣는다", () => {
  const state = scheduler([item("이벤트 보스 설원의 여왕", "normal", true), item("이벤트 보스 설원의 여왕", "hard", false), item("수수께끼 보스", "nightmare", false),
    item("시즌 보스 메이린", "normal", true), item("월간 이벤트 보스", "normal", true, false, "bossMonthly")]);
  const seen = unknownBosses(state);
  assert.deepEqual(seen.map(entry => entry.key), [autoBossKey("이벤트 보스 설원의 여왕"), autoBossKey("수수께끼 보스"), autoBossKey("월간 이벤트 보스")]);
  assert.equal(autoBossKey("이벤트 보스 설원의 여왕"), autoBossKey("이벤트보스 설원의여왕"), "띄어쓰기만 다르면 같은 key");
  assert.deepEqual(seen[0].difficulties, ["normal", "hard"]);
  assert.equal(seen[2].cycle, "monthly");

  const catalog = bossCatalog(seen.map(entry => view({ ...entry, auto: true })));
  const queen = catalog.find(boss => boss.key === seen[0].key)!;
  assert.equal(queen.cycle, "season"); assert.equal(queen.short, "설원의 여왕"); assert.ok(queen.auto);
  assert.deepEqual(queen.levels, [{ difficulty: "normal", price: 0 }, { difficulty: "hard", price: 0 }]);
  assert.deepEqual(catalog.find(boss => boss.key === seen[1].key)!.levels, [{ difficulty: "normal", price: 0 }], "모르는 난이도는 노멀");
  assert.equal(catalog.find(boss => boss.key === seen[2].key)!.cycle, "monthly");

  const rows = bossRows(state, {}, {}, NOW, catalog);
  const auto = rows.find(row => row.boss.key === queen.key)!;
  assert.equal(auto.difficulty, "normal"); assert.ok(auto.registered); assert.equal(auto.share, 0);
  assert.ok(rows.some(row => row.boss.key === "meirin"));
  assert.ok(!rows.some(row => row.boss.key === seen[1].key), "등록하지 않은 자동 감지 보스는 목록에 없다");
  assert.equal(bossTotals(rows).weekly.count, 1, "주간 12마리 수에는 자쿰만 센다");
  // 보스 목록을 넘기지 않으면(예전 화면) 자동 감지 보스는 나오지 않는다.
  assert.ok(!bossRows(state, {}, {}, NOW).some(row => row.boss.auto));
});

test("이벤트 기간: 끝난 보스는 목록·되돌리기·보스 추가에서 빠지고, 이번 주기에 잡았으면 초기화까지 남는다", () => {
  const ended = Date.parse("2026-12-18T23:59:00+09:00"); const later = Date.parse("2027-01-14T23:59:00+09:00");
  const queen = autoBossKey("이벤트 보스 설원의 여왕");
  const events = [view({ key: "meirin", name: "시즌 보스 메이린", endsAt: ended, title: "챌린저스 월드", url: "https://a/2" }),
    view({ key: queen, name: "이벤트 보스 설원의 여왕", auto: true, difficulties: ["normal"], endsAt: later })];
  const catalog = bossCatalog(events);
  assert.ok(eventEnded(findBossIn(catalog, "meirin"), NOW)); assert.ok(!eventEnded(findBossIn(catalog, queen), NOW));
  assert.ok(!eventEnded(findBoss("zakum")!, NOW), "기간이 없으면 끝나지 않은 것");

  const registered = scheduler([item("시즌 보스 메이린", "hard", true), item("이벤트 보스 설원의 여왕", "normal", true)]);
  const keys = (rows: { boss: { key: string } }[]) => rows.map(row => row.boss.key);
  assert.deepEqual(keys(bossRows(registered, {}, {}, NOW, catalog)), ["zakum", queen], "끝난 메이린은 빠지고 진행 중인 여왕은 남는다");
  assert.deepEqual(keys(bossRows(registered, {}, {}, ended - 1, catalog)), ["zakum", "meirin", queen], "끝나기 전에는 보인다");
  assert.deepEqual(keys(bossRows(registered, { meirin: { difficulty: "hard", partySize: 1, added: true } }, {}, NOW, catalog)), ["zakum", queen], "직접 추가한 보스도 빠진다");

  const cleared = scheduler([item("시즌 보스 메이린", "hard", true, true)]);
  assert.ok(keys(bossRows(cleared, {}, {}, NOW, catalog)).includes("meirin"), "이번 주에 잡은 기록(넥슨 완료)은 초기화까지 남는다");
  const manual = { meirin: { period: "2026-12-17", difficulty: "hard", partySize: 1, price: 600_000_000, source: "manual" as const } };
  assert.ok(keys(bossRows(registered, {}, manual, NOW, catalog)).includes("meirin"), "직접 체크한 처치도 남는다");
  assert.ok(!keys(bossRows(registered, {}, manual, Date.parse("2026-12-24T00:00:00+09:00"), catalog)).includes("meirin"), "다음 주에는 빠진다");

  const hidden = { meirin: { hidden: true }, [queen]: { hidden: true } };
  assert.deepEqual(hiddenBosses(registered, hidden, {}, NOW, catalog).map(boss => boss.key), [queen], "끝난 보스는 되돌리기 목록에 없다(동기화 때 삭제 표시가 풀린다)");
});


/** event-sync를 메모리 DB와 가짜 넥슨 서버로 돌린다. */
type Row = Record<string, unknown>;
function memoryDb() {
  const tables = { eventBoss: new Map<string, Row>(), eventNotice: new Map<number, Row>() };
  const matches = (row: Row, where: Row = {}) => Object.entries(where).every(([field, rule]) => {
    const value = row[field];
    if (rule && typeof rule === "object" && !(rule instanceof Date)) {
      const condition = rule as { in?: unknown[]; not?: unknown; lt?: Date };
      if (condition.in) return condition.in.includes(value);
      if ("not" in condition) return value !== condition.not;
      if (condition.lt) return value instanceof Date && value < condition.lt;
    }
    return value === rule;
  });
  const table = <K>(map: Map<K, Row>, id: string, defaults: () => Row) => ({
    async findMany({ where }: { where?: Row } = {}) { return [...map.values()].filter(row => matches(row, where)).map(row => ({ ...row })); },
    async create({ data }: { data: Row }) { if (map.has(data[id] as K)) throw new Error("unique"); map.set(data[id] as K, { ...defaults(), ...data }); },
    async update({ where, data }: { where: Row; data: Row }) { const row = map.get(where[id] as K); if (!row) throw new Error("missing"); Object.assign(row, data); },
    async upsert({ where, create, update }: { where: Row; create: Row; update: Row }) {
      const row = map.get(where[id] as K); if (row) Object.assign(row, update); else map.set(create[id] as K, { ...defaults(), ...create });
    },
    async deleteMany({ where }: { where?: Row } = {}) { for (const [key, row] of map) if (matches(row, where)) map.delete(key); },
  });
  return { tables, prisma: {
    eventBoss: table(tables.eventBoss, "key", () => ({ auto: false, cycle: "weekly", difficulties: [], firstSeenAt: new Date(), lastSeenAt: new Date(), endsAt: null, noticeId: null, noticeTitle: null, noticeUrl: null, matchedAt: null })),
    eventNotice: table(tables.eventNotice, "id", () => ({ startsAt: null, endsAt: null, text: null, seenAt: new Date(), fetchedAt: new Date() })),
    account: { async findMany() { return [{ id: "a1" }, { id: "a2" }]; }, async findUnique({ where }: { where: { id: string } }) { return { nexonApiKey: `key-${where.id}-0123456789abcdef` }; } },
  } };
}

test("공지 확인: 진행 중 공지를 남기고 본문에서 보스 이름을 찾아 종료 시각을 붙인다(1시간에 한 번)", async () => {
  const db = memoryDb();
  const bridge = globalThis as typeof globalThis & { __eventDb?: unknown };
  bridge.__eventDb = db.prisma;
  const bundle = await build({ entryPoints: ["src/services/event-sync.ts"], bundle: true, write: false, platform: "node", format: "cjs", plugins: [{
    name: "event-db", setup(builder) {
      builder.onResolve({ filter: /^@\/lib\/prisma$/ }, () => ({ path: "db", namespace: "test" }));
      builder.onResolve({ filter: /^server-only$/ }, () => ({ path: "noop", namespace: "test" }));
      builder.onResolve({ filter: /nexon-key-store$/ }, () => ({ path: "keys", namespace: "test" }));
      builder.onLoad({ filter: /.*/, namespace: "test" }, args => ({ contents: args.path === "db" ? "export const prisma = globalThis.__eventDb;"
        : args.path === "keys" ? "export async function readAccountKey(store, id) { return (await store.findUnique({ where: { id } })).nexonApiKey; }" : "" }));
    },
  }] });
  const loaded = { exports: {} as Record<string, (...args: unknown[]) => Promise<unknown>> };
  new Function("require", "module", "exports", bundle.outputFiles[0].text)(createRequire(path.resolve("package.json")), loaded, loaded.exports);
  const sync = loaded.exports;

  const end = "2027-01-14T23:59+09:00"; const calls: string[] = []; let rejectKey = "";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const key = (init?.headers as Record<string, string>)["x-nxopen-api-key"]; const target = new URL(url); calls.push(`${key}:${target.pathname}${target.search}`);
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (key === rejectKey) return reply({ error: { name: "OPENAPI00005", message: "invalid" } }, 400);
    if (target.pathname.endsWith("/notice-event")) return reply({ event_notice: [
      { title: "챌린저스 월드 시즌 3", url: "https://maplestory.nexon.com/News/Event/100", notice_id: 100, date: "2026-12-18T10:00+09:00", date_event_start: "2026-12-18T10:00+09:00", date_event_end: end },
      { title: "겨울 사냥 이벤트", url: "https://maplestory.nexon.com/News/Event/101", notice_id: 101, date: "2026-12-18T10:00+09:00", date_event_start: "2026-12-18T10:00+09:00", date_event_end: "2026-12-25T23:59+09:00" },
    ] });
    if (target.pathname.endsWith("/notice-event/detail")) return reply({ title: "", contents: target.searchParams.get("notice_id") === "100"
      ? "<div><p>시즌 보스 <b>메이린</b>과 <img alt='이벤트 보스 설원의 여왕'></p></div>" : "<p>몬스터 사냥</p>" });
    return reply({ error: { name: "OPENAPI00006" } }, 400);
  }) as typeof fetch;
  try {
    const now = Date.parse("2026-12-19T12:00:00+09:00");
    // 동기화에서 처음 보는 보스를 저장한다. 공지를 아직 받지 않아 기간은 없다.
    await sync.noteEventBosses(scheduler([item("이벤트 보스 설원의 여왕", "normal", true), item("이벤트 보스 설원의 여왕", "hard", false)]), now);
    const queen = autoBossKey("이벤트 보스 설원의 여왕");
    assert.equal(db.tables.eventBoss.get(queen)?.endsAt, null);
    assert.deepEqual(db.tables.eventBoss.get(queen)?.difficulties, ["normal", "hard"]);

    assert.equal(await sync.refreshEventNoticesWithAnyKey(now), 2);
    assert.deepEqual(calls.map(call => call.replace(/^key-a1-0123456789abcdef:\/maplestory\/v1/, "")), ["/notice-event", "/notice-event/detail?notice_id=100", "/notice-event/detail?notice_id=101"]);
    assert.equal((db.tables.eventBoss.get(queen)?.endsAt as Date).getTime(), Date.parse(end), "이미지 대체 글자에서 찾음");
    assert.equal(db.tables.eventBoss.get("meirin")?.noticeTitle, "챌린저스 월드 시즌 3", "시즌 보스는 찾으면 행을 만든다");
    assert.equal(db.tables.eventBoss.get("meirin")?.auto, false);
    assert.ok(!db.tables.eventNotice.get(101)?.text?.toString().includes("메이린"));

    const views = await sync.eventViews() as EventBossView[];
    assert.deepEqual(views.find(row => row.key === queen), { key: queen, name: "이벤트 보스 설원의 여왕", auto: true, cycle: "weekly", difficulties: ["normal", "hard"],
      endsAt: Date.parse(end), title: "챌린저스 월드 시즌 3", url: "https://maplestory.nexon.com/News/Event/100" });

    // 1시간 안에는 다시 받지 않는다. 지난 뒤에는 목록만 받고 본문은 하루가 지나기 전까지 다시 받지 않는다.
    calls.length = 0;
    assert.equal(await sync.refreshEventNotices("key-a1-0123456789abcdef", now + 30 * 60_000), null);
    assert.equal(calls.length, 0);
    assert.equal(await sync.refreshEventNotices("key-a1-0123456789abcdef", now + 61 * 60_000), 2);
    assert.equal(calls.length, 1);

    // 새 보스가 생기면 저장한 공지에서 기간을 바로 찾는다(넥슨을 다시 부르지 않는다).
    calls.length = 0;
    await sync.noteEventBosses(scheduler([item("메이린 연습", "normal", true)]), now + 62 * 60_000);
    assert.equal((db.tables.eventBoss.get(autoBossKey("메이린 연습"))?.endsAt as Date | null), null, "'메이린연습'은 공지에 없다");
    assert.equal(calls.length, 0);

    // 첫 계정의 키가 거부되면 다음 계정의 키로 받는다.
    calls.length = 0; rejectKey = "key-a1-0123456789abcdef";
    assert.equal(await sync.refreshEventNoticesWithAnyKey(now + 3 * 3600_000), 2);
    assert.deepEqual(calls.map(call => call.split(":")[0]), ["key-a1-0123456789abcdef", "key-a2-0123456789abcdef"]);
  } finally { globalThis.fetch = originalFetch; delete bridge.__eventDb; }
});
