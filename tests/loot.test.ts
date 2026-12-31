import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { build } from "esbuild";
import { bossLoot } from "../src/data/boss-loot";
import { findBoss } from "../src/data/bosses";
import { issueToken, SESSION_COOKIE } from "../src/services/accounts";
import { incomeByMonth } from "../src/services/boss-income";
import { isLootPeriod, lootInput, lootShare, type LootView } from "../src/services/loot";
import { addDays, weekStart } from "../src/services/period";

const NOW = Date.parse("2026-12-31T12:00:00+09:00");
const loot = (change: Partial<LootView> = {}): LootView => ({ id: "1", characterId: "a", period: "2026-12-24", boss: "lucid", difficulty: "hard", item: "몽환의 벨트", partySize: 1, price: null, fee: 3, amount: null, split: false, ...change });

test("물욕템 내 몫은 보스 분배와 같이 수수료를 빼고 인원으로 나누며, 판매 전이면 0이다", () => {
  assert.equal(lootShare({ price: 1_000_000_000, fee: 3, partySize: 3 }), 323_333_333);
  assert.equal(lootShare({ price: 1_000_000_000, fee: 5, partySize: 1 }), 950_000_000);
  assert.equal(lootShare({ price: 9_999_999_999_999, fee: 3, partySize: 1 }), 9_699_999_999_999);
  assert.equal(lootShare({ price: null, fee: 3, partySize: 2 }), 0);
});

test("그 난이도에서 나오는 물욕템만 받는다", () => {
  const lucid = findBoss("lucid")!; const form = { item: "몽환의 벨트", partySize: 2, price: null, fee: 3 };
  assert.deepEqual(lootInput(lucid, "hard", form), form);
  assert.equal(typeof lootInput(lucid, "normal", form), "string", "노멀 루시드에서는 나오지 않는다");
  assert.equal(typeof lootInput(lucid, "extreme", form), "string");
  assert.equal(typeof lootInput(lucid, "hard", { ...form, item: "없는 물욕템" }), "string");
  assert.deepEqual(lootInput(lucid, "hard", { ...form, item: "목록에서 빠진 물욕템" }, "목록에서 빠진 물욕템"), { ...form, item: "목록에서 빠진 물욕템" });
  assert.ok(bossLoot("lucid", "normal").every(item => item.name !== "몽환의 벨트"));
  for (const bad of [{ partySize: 0 }, { partySize: 7 }, { partySize: 1.5 }, { price: 0 }, { price: 1.5 }, { price: 10_000_000_000_000 }, { price: "1" }, { price: undefined }, { fee: 4 }]) assert.equal(typeof lootInput(lucid, "hard", { ...form, ...bad }), "string", JSON.stringify(bad));
  assert.equal(typeof lootInput(findBoss("lotus")!, "extreme", { item: "컴플리트 언더컨트롤", partySize: 3, price: null, fee: 3 }), "string", "익스트림 스우는 2명까지");
});

test("얻은 주기는 주간 보스면 목요일, 월간 보스면 1일이고 앞날은 받지 않는다", () => {
  const lucid = findBoss("lucid")!; const mage = findBoss("black_mage")!;
  assert.ok(isLootPeriod(lucid, "2026-12-31", NOW)); assert.ok(isLootPeriod(lucid, "2026-12-24", NOW)); assert.ok(isLootPeriod(mage, "2026-12-01", NOW));
  for (const period of ["2026-12-30", "2027-01-07", "2026-13-01", "", null]) assert.equal(isLootPeriod(lucid, period, NOW), false, String(period));
  assert.equal(isLootPeriod(mage, "2026-12-31", NOW), false);
});

test("종합은 물욕템을 얻은 달에 따로 더하고 주별 결정석 금액은 그대로 둔다", () => {
  const months = incomeByMonth([{ characterId: "a", period: "2026-12-24", cycle: "weekly", amount: 100, count: 1, dropped: 0 }], NOW,
    [loot({ price: 1_000, partySize: 2 }), loot({ id: "2" }), loot({ id: "3", boss: "black_mage", period: "2026-12-01", price: 1_000 }), loot({ id: "4", period: "2026-10-29", price: 2_000 })]);
  assert.deepEqual(months.map(month => [month.month, month.loot, month.unsold, month.total]), [["2026-12", 485 + 970, 1, 100 + 485 + 970], ["2026-11", 0, 0, 0], ["2026-10", 1_940, 0, 1_940]]);
  assert.equal(months[0].weeks.find(week => week.start === "2026-12-24")!.amount, 100);
});

/** 라우트를 묶되 DB(@/lib/prisma)와 server-only만 바꿔 끼운다. */
async function loadRoute() {
  const bundled = await build({ entryPoints: ["src/app/api/loot/route.ts"], bundle: true, write: false, platform: "node", format: "cjs",
    plugins: [{ name: "test-db", setup(builder) {
      builder.onResolve({ filter: /^@\/lib\/prisma$/ }, () => ({ path: "db", namespace: "test" }));
      builder.onResolve({ filter: /^server-only$/ }, () => ({ path: "noop", namespace: "test" }));
      builder.onLoad({ filter: /.*/, namespace: "test" }, args => ({ contents: args.path === "db" ? "export const prisma = globalThis.__lootTestDb;" : "" }));
    } }] });
  const loaded = { exports: {} };
  new Function("require", "module", "exports", bundled.outputFiles[0].text)(createRequire(path.resolve("package.json")), loaded, loaded.exports);
  return loaded.exports as Record<"POST" | "PATCH" | "DELETE", (request: Request) => Promise<Response>>;
}

test("물욕템 API는 자기 캐릭터의 기록만 넣고 고치고 지운다", async () => {
  type Row = { id: string; characterId: string; period: string; boss: string; difficulty: string; item: string; partySize: number; price: bigint | null; fee: number; amount: bigint | null; raidId: string | null };
  const rows = new Map<string, Row>(); const owner: Record<string, string> = { ca: "a", cb: "b" };
  (globalThis as typeof globalThis & { __lootTestDb?: unknown }).__lootTestDb = {
    account: { findUnique: async ({ where }: { where: { id: string } }) => ({ id: where.id, username: where.id, passwordHash: `hash-${where.id}` }) },
    character: { findFirst: async ({ where }: { where: { id: string; accountId: string } }) => owner[where.id] === where.accountId ? { id: where.id } : null },
    eventBoss: { findMany: async () => [] },
    lootRecord: {
      findFirst: async ({ where }: { where: { id: string; character: { accountId: string } } }) => { const row = rows.get(where.id); return row && owner[row.characterId] === where.character.accountId ? row : null; },
      create: async ({ data }: { data: Omit<Row, "id" | "amount" | "raidId"> }) => { const row = { id: `r${rows.size + 1}`, amount: null, raidId: null, ...data }; rows.set(row.id, row); return row; },
      update: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => { const row = { ...rows.get(where.id)!, ...data }; rows.set(row.id, row); return row; },
      delete: async ({ where }: { where: { id: string } }) => rows.delete(where.id),
    },
  };
  const route = await loadRoute(); const url = "http://127.0.0.1/scheduler/api/loot";
  const call = (method: "POST" | "PATCH" | "DELETE", account: string | null, body?: object, id?: string, origin = "http://127.0.0.1") => route[method](new Request(id ? `${url}?id=${id}` : url, { method, body: body && JSON.stringify(body),
    headers: { host: "127.0.0.1", origin, "content-type": "application/json", ...(account ? { cookie: `${SESSION_COOKIE}=${issueToken(account, `hash-${account}`).token}` } : {}) } }));
  const period = addDays(weekStart(Date.now()), -7);
  const body = { character: "ca", boss: "lucid", difficulty: "hard", period, item: "몽환의 벨트", partySize: 2, price: null, fee: 3 };
  assert.equal((await call("POST", null, body)).status, 401); assert.equal((await call("POST", "b", body)).status, 404);
  assert.equal((await call("POST", "a", body, undefined, "https://evil.example")).status, 403);
  assert.equal((await call("POST", "a", { ...body, difficulty: "normal" })).status, 400); assert.equal((await call("POST", "a", { ...body, period: addDays(period, 1) })).status, 400);
  assert.equal(rows.size, 0);
  const created = await call("POST", "a", body); assert.equal(created.status, 201);
  const { loot: saved } = await created.json() as { loot: LootView }; assert.deepEqual(saved, { id: "r1", characterId: "ca", boss: "lucid", difficulty: "hard", period, item: "몽환의 벨트", partySize: 2, price: null, fee: 3, amount: null, split: false });
  const sold = { item: saved.item, partySize: 2, price: 1_500_000_000, fee: 5 };
  assert.equal((await call("PATCH", "b", sold, "r1")).status, 404); assert.equal((await call("PATCH", "a", { ...sold, item: "거대한 공포" }, "r1")).status, 400);
  const patched = await call("PATCH", "a", sold, "r1"); assert.equal(patched.status, 200); assert.equal(((await patched.json()) as { loot: LootView }).loot.price, 1_500_000_000); assert.equal(rows.get("r1")!.price, 1_500_000_000n);
  // 보스 분배에서 넣은 기록은 받은 금액만 고친다.
  rows.set("r9", { ...rows.get("r1")!, id: "r9", raidId: "raid", amount: 700n });
  assert.equal((await call("PATCH", "a", sold, "r9")).status, 400); assert.equal((await call("PATCH", "b", { amount: 650 }, "r9")).status, 404);
  assert.equal((await call("PATCH", "a", { amount: 650, price: 1 }, "r9")).status, 200); assert.equal(rows.get("r9")!.amount, 650n); assert.equal(rows.get("r9")!.price, 1_500_000_000n); rows.delete("r9");
  assert.equal((await call("DELETE", "b", undefined, "r1")).status, 404); assert.equal(rows.size, 1);
  assert.equal((await call("DELETE", "a", undefined, "r1")).status, 200); assert.equal(rows.size, 0);
});
