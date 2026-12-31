import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { build } from "esbuild";
import { issueToken, SESSION_COOKIE } from "../src/services/accounts";
import { lootShare, type LootView } from "../src/services/loot";
import { readSplitState, splitAmount, splitSuggestions, type SplitRaid, type SplitState } from "../src/services/split";

const NOW = Date.parse("2026-12-31T12:00:00+09:00");
const member = (name: string, change: Partial<SplitRaid["members"][number]> = {}) => ({ name, other: false, paid: false, ...change });
const raid = (change: Partial<SplitRaid> = {}): SplitRaid => ({ id: "r1", version: 1, date: "2026-12-26", boss: "선택받은 세렌", level: "하드", seller: "판매자",
  members: [member("판매자"), member("표창누꿍", { paid: true }), member("다른서버", { other: true, paid: true })], drops: [{ name: "데이브레이크 펜던트", result: "", price: 1_000_000_000 }], ...change });
const state = (raids: SplitRaid[], change: Partial<SplitState> = {}): SplitState => ({ raids, fee: 3, sellerPays: false, ...change });
type Row = Parameters<typeof splitSuggestions>[2][number];
const record = (change: Partial<Row> = {}): Row => ({ id: "l1", characterId: "a", period: "2026-12-24", boss: "chosen_seren", difficulty: "hard", item: "데이브레이크 펜던트", partySize: 3, price: null, fee: 3, amount: null, split: false, raidId: null, raidVersion: null, raidAmount: null, ...change });
const ME = [{ id: "a", name: "표창누꿍" }];
const find = (raids: SplitRaid[], characters = ME, records: Row[] = [], ignored: { characterId: string; raidId: string }[] = [], change: Partial<SplitState> = {}) => splitSuggestions(state(raids, change), characters, records, ignored, NOW);

test("분배 금액은 분배 사이트와 같고, 다른 서버는 등록가에서 판매 수수료를 뺀다", () => {
  assert.equal(splitAmount(raid(), state([]), false), 323_333_333);
  assert.equal(splitAmount(raid(), state([]), true), Math.floor(Math.floor(323_333_333 / 1.1) * 0.97));
  assert.equal(splitAmount(raid(), state([], { sellerPays: true }), true), Math.floor(323_333_333 * 0.97));
  assert.equal(splitAmount(raid({ drops: [{ name: "가", result: "", price: 101 }, { name: "나", result: "", price: 101 }, { name: "다", result: "", price: null }] }), state([]), false), Math.floor((97 + 97) / 3), "물욕템마다 수수료를 버림하고 안 팔린 것은 뺀다");
});

test("분배가 체크된 파티원과 전원 분배를 끝낸 판매자에게만 추천한다", () => {
  const [one] = find([raid()]).suggestions;
  assert.deepEqual({ ...one }, { characterId: "a", raid: "r1", version: 1, date: "2026-12-26", period: "2026-12-24", boss: "chosen_seren", difficulty: "hard", item: "데이브레이크 펜던트", items: ["데이브레이크 펜던트"], price: 1_000_000_000, fee: 3, partySize: 3, amount: 323_333_333, role: "same", recorded: null, same: [] });
  const members = [member("판매자"), member("표창누꿍"), member("다른서버", { other: true, paid: true })];
  assert.equal(find([raid({ members })]).suggestions.length, 0, "아직 분배받지 않았다");
  assert.equal(find([raid({ members })], [{ id: "s", name: "판매자" }]).suggestions.length, 0, "한 명이라도 남으면 판매자 몫도 끝나지 않았다");
  assert.equal(find([raid()], [{ id: "s", name: "판매자" }]).suggestions[0].role, "seller");
  assert.equal(find([raid()], [{ id: "o", name: "다른서버" }]).suggestions[0].role, "other");
  assert.equal(find([raid()], [{ id: "x", name: "표창누" }]).suggestions.length, 0, "닉네임이 완전히 같아야 한다");
  assert.equal(find([raid()], [...ME, { id: "s", name: "판매자" }]).suggestions.length, 2, "내 캐릭터가 둘이면 각각 추천한다");
  assert.equal(find([raid({ drops: [{ name: "데이브레이크 펜던트", result: "", price: null }] })]).suggestions.length, 0);
});

test("얻은 날의 주기에 넣고, 모르는 보스·난이도와 앞날은 뺀다", () => {
  assert.equal(find([raid({ date: "2026-12-30" })]).suggestions[0].period, "2026-12-24"); assert.equal(find([raid({ date: "2026-12-31" })]).suggestions[0].period, "2026-12-31");
  assert.equal(find([raid({ boss: "검은 마법사", level: "익스트림" })]).suggestions[0].period, "2026-12-01");
  assert.equal(find([raid({ boss: "없는 보스" }), raid({ level: "헬" }), raid({ date: "2027-01-08" }), raid({ date: "엉뚱" })]).suggestions.length, 0);
  const box = find([raid({ drops: [{ name: "혼돈의 칠흑 장신구 상자", result: "마력이 깃든 안대", price: 10_000 }, { name: "생명의 연마석", result: "", price: 10_000 }] })]).suggestions[0];
  assert.equal(box.item, "마력이 깃든 안대 외 1개"); assert.deepEqual(box.items, ["마력이 깃든 안대", "생명의 연마석"]);
});

test("직접 넣은 같은 물욕템을 알려 주고, 추가한 분배는 금액이 바뀌었을 때만 다시 보인다", () => {
  assert.deepEqual(find([raid()], ME, [record({ price: 900 }), record({ id: "l2", period: "2026-12-17" }), record({ id: "l3", item: "백옥의 보스 반지 상자" })]).suggestions[0].same, [{ id: "l1", item: "데이브레이크 펜던트", amount: 291 }]);
  const linked = record({ raidId: "r1", raidVersion: 1, raidAmount: 323_333_333, amount: 300_000_000, price: 1_000_000_000, split: true });
  assert.equal(find([raid()], ME, [linked]).suggestions.length, 0);
  assert.equal(find([raid()], ME, [linked], [], { fee: 5 }).suggestions.length, 0, "분배 사이트의 수수료 설정만 바뀌었다");
  assert.equal(find([raid({ version: 2 })], ME, [linked]).suggestions.length, 0, "금액이 그대로다");
  const [changed] = find([raid({ version: 3, drops: [{ name: "데이브레이크 펜던트", result: "", price: 2_000_000_000 }] })], ME, [linked]).suggestions;
  assert.equal(changed.recorded, 300_000_000); assert.equal(changed.amount, 646_666_666);
  assert.deepEqual(find([raid()], ME, [], [{ characterId: "a", raidId: "r1" }]), { suggestions: [], ignored: 1 });
  assert.equal(lootShare(linked), 300_000_000, "분배 기록은 받은 금액이 내 몫이다");
});

test("분배 사이트 응답 형식이 다르면 쓰지 않는다", () => {
  const settings = { fee: 3, rate: 0, sellerPays: false, updated: "", version: 0 };
  assert.equal(readSplitState(null), null); assert.equal(readSplitState({ raids: [] }), null); assert.equal(readSplitState({ raids: [], settings: { ...settings, fee: "3" } }), null);
  assert.equal(readSplitState({ raids: [raid(), { id: 1 }, { ...raid(), members: [] }, { ...raid(), drops: [{ name: "가", price: -1 }] }], settings, user: null })!.raids.length, 1);
});

/** 라우트를 묶되 DB(@/lib/prisma)와 server-only만 바꿔 끼운다. */
async function loadRoute() {
  const bundled = await build({ entryPoints: ["src/app/api/loot/split/route.ts"], bundle: true, write: false, platform: "node", format: "cjs",
    plugins: [{ name: "test-db", setup(builder) {
      builder.onResolve({ filter: /^@\/lib\/prisma$/ }, () => ({ path: "db", namespace: "test" }));
      builder.onResolve({ filter: /^server-only$/ }, () => ({ path: "noop", namespace: "test" }));
      builder.onLoad({ filter: /.*/, namespace: "test" }, args => ({ contents: args.path === "db" ? "export const prisma = globalThis.__splitTestDb;" : "" }));
    } }] });
  const loaded = { exports: {} };
  new Function("require", "module", "exports", bundled.outputFiles[0].text)(createRequire(path.resolve("package.json")), loaded, loaded.exports);
  return loaded.exports as Record<"GET" | "POST" | "DELETE", (request: Request) => Promise<Response>>;
}

test("분배 추천 API는 자기 캐릭터만, 분배 사이트에서 다시 계산한 금액으로 한 번만 넣는다", async () => {
  type Saved = Record<string, unknown> & { id: string; characterId: string; raidId: string | null };
  const rows: Saved[] = [{ id: "old", characterId: "ca", period: "2026-12-24", boss: "chosen_seren", difficulty: "hard", item: "데이브레이크 펜던트", partySize: 3, price: null, fee: 3, amount: null, raidId: null, raidVersion: null, raidAmount: null }];
  let ignores: { characterId: string; raidId: string }[] = []; const characters = [{ id: "ca", name: "표창누꿍", accountId: "a" }, { id: "cb", name: "판매자", accountId: "b" }];
  const owned = (accountId: string, id: string) => characters.some(row => row.id === id && row.accountId === accountId);
  type Mine = { where: { character: { accountId: string } } }; type Key = { where: { characterId_raidId: { characterId: string; raidId: string } }; data: object };
  (globalThis as typeof globalThis & { __splitTestDb?: unknown }).__splitTestDb = {
    account: { findUnique: async ({ where }: { where: { id: string } }) => ({ id: where.id, username: where.id, passwordHash: `hash-${where.id}` }) },
    character: { findMany: async ({ where }: { where: { accountId: string } }) => characters.filter(row => row.accountId === where.accountId) },
    // 라우트가 만든 작업을 트랜잭션에서 차례로 실행한다.
    $transaction: async (work: (() => void)[]) => { for (const run of work) run(); },
    lootRecord: {
      findMany: async ({ where }: Mine) => rows.filter(row => owned(where.character.accountId, row.characterId)),
      create: ({ data }: { data: Omit<Saved, "id"> }) => () => { if (rows.some(row => row.raidId === data.raidId && row.characterId === data.characterId)) throw Object.assign(new Error(), { code: "P2002" }); rows.push({ id: `n${rows.length}`, ...data } as Saved); },
      update: ({ where, data }: Key) => () => { Object.assign(rows.find(row => row.raidId === where.characterId_raidId.raidId && row.characterId === where.characterId_raidId.characterId)!, data); },
      deleteMany: ({ where }: { where: { id: { in: string[] } } }) => () => { for (const id of where.id.in) rows.splice(rows.findIndex(row => row.id === id), 1); },
    },
    lootIgnore: {
      findMany: async ({ where }: Mine) => ignores.filter(row => owned(where.character.accountId, row.characterId)),
      create: ({ data }: { data: { characterId: string; raidId: string } }) => () => { ignores.push(data); },
      deleteMany: async ({ where }: Mine) => { ignores = ignores.filter(row => !owned(where.character.accountId, row.characterId)); },
    },
  };
  let site: unknown = { raids: [raid()], settings: { fee: 3, rate: 0, sellerPays: false }, user: null };
  const original = globalThis.fetch; globalThis.fetch = async () => site ? Response.json(site) : Promise.reject(new Error("꺼짐"));
  try {
    const route = await loadRoute();
    const call = async (method: "GET" | "POST" | "DELETE", account: string | null, body?: object, origin = "http://127.0.0.1") => {
      const response = await route[method](new Request("http://127.0.0.1/scheduler/api/loot/split", { method, body: body && JSON.stringify(body), headers: { host: "127.0.0.1", origin, "content-type": "application/json", ...(account ? { cookie: `${SESSION_COOKIE}=${issueToken(account, `hash-${account}`).token}` } : {}) } }));
      return { status: response.status, data: await response.json() as { available: boolean; suggestions: { same: unknown[]; recorded: number | null }[]; ignored: number; loot: LootView[] } };
    };
    const item = { characterId: "ca", raid: "r1", version: 1 };
    assert.equal((await call("GET", null)).status, 401); assert.equal((await call("POST", null, { action: "add", items: [item] })).status, 401);
    assert.equal((await call("POST", "a", { action: "add", items: [item] }, "https://evil.example")).status, 403);
    assert.equal((await call("POST", "b", { action: "add", items: [item] })).status, 409, "남의 캐릭터에는 넣을 수 없다");
    for (const bad of [{ action: "없음", items: [item] }, { action: "add", items: [] }, { action: "add", items: [item, item] }, { action: "add", items: [null] }]) assert.equal((await call("POST", "a", bad)).status, 400);
    assert.equal((await call("POST", "a", { action: "add", items: [{ ...item, version: 0 }] })).status, 409, "본 뒤에 분배 기록이 바뀌었다"); assert.equal((await call("POST", "a", { action: "update", items: [item] })).status, 409);
    assert.equal(rows.length, 1); assert.equal((await call("GET", "a")).data.suggestions[0].same.length, 1);
    const ignored = await call("POST", "a", { action: "ignore", items: [item] }); assert.deepEqual([ignored.data.suggestions.length, ignored.data.ignored], [0, 1]);
    assert.equal((await call("DELETE", "b")).status, 200); assert.equal(ignores.length, 1, "다른 계정의 숨김은 그대로다"); assert.equal((await call("DELETE", "a")).data.suggestions.length, 1);
    const replaced = await call("POST", "a", { action: "replace", items: [{ ...item, amount: 1 }] });
    assert.equal(replaced.status, 200); assert.equal(replaced.data.suggestions.length, 0); assert.equal(replaced.data.loot.length, 1); assert.equal(replaced.data.loot[0].amount, 323_333_333); assert.equal(replaced.data.loot[0].split, true);
    assert.equal((await call("POST", "a", { action: "add", items: [item] })).status, 409, "두 번 넣지 않는다");
    site = { raids: [raid({ version: 2, drops: [{ name: "데이브레이크 펜던트", result: "", price: 2_000_000_000 }] })], settings: { fee: 3, sellerPays: false } };
    assert.equal((await call("GET", "a")).data.suggestions[0].recorded, 323_333_333);
    const kept = await call("POST", "a", { action: "keep", items: [{ ...item, version: 2 }] }); assert.equal(kept.data.suggestions.length, 0); assert.equal(kept.data.loot[0].amount, 323_333_333);
    site = null; const off = await call("GET", "a"); assert.deepEqual([off.status, off.data.available, off.data.suggestions.length, off.data.loot.length], [200, false, 0, 1]); assert.equal((await call("POST", "a", { action: "add", items: [item] })).status, 503);
  } finally { globalThis.fetch = original; }
});
