import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { build } from "esbuild";
import { BOSSES } from "../src/data/bosses";
import { issueToken, SESSION_COOKIE } from "../src/services/accounts";
import { bossOrder, bossRows, bossSections, moveBoss, orderRows } from "../src/services/boss-plan";

const NOW = Date.parse("2027-01-02T12:00:00+09:00");
const BASE = BOSSES.map(boss => boss.key);
const added = (keys: string[]) => bossRows(null, Object.fromEntries(keys.map(key => [key, { difficulty: BOSSES.find(boss => boss.key === key)!.levels.at(-1)!.difficulty, partySize: 1, added: true }])), {}, NOW);
const keys = (rows: { boss: { key: string } }[]) => rows.map(row => row.boss.key);

test("직접 정한 순서에 없는 보스는 기본 순서의 앞 보스 뒤에 들어간다", () => {
  assert.deepEqual(bossOrder(BOSSES, []), BASE);
  const saved = [...BASE].reverse().filter(key => key !== "lucid"); const order = bossOrder(BOSSES, [...saved, "event-끝난보스"]);
  assert.equal(order.length, BASE.length); assert.equal(order[order.indexOf("lucid") - 1], BASE[BASE.indexOf("lucid") - 1]);
  assert.deepEqual(bossOrder(BOSSES, saved.filter(key => key !== BASE[0]))[0], BASE[0], "맨 앞 보스는 맨 앞에 둔다");
});

test("보이는 목록에서 옮긴 자리가 그대로 나오고, 안 보이는 보스의 순서는 바뀌지 않는다", () => {
  const shown = ["lotus", "lucid", "will", "darknell", "kaling"]; const rows = added(shown);
  for (let from = 0; from < shown.length; from++) for (let to = 0; to < shown.length; to++) {
    const expected = [...shown]; expected.splice(to, 0, ...expected.splice(from, 1));
    const order = moveBoss(bossOrder(BOSSES, []), shown, from, to);
    assert.deepEqual(keys(orderRows(rows, BOSSES, order)), expected, `${from}→${to}`);
    assert.deepEqual([...order].sort(), [...BASE].sort()); assert.deepEqual(order.filter(key => !shown.includes(key)), BASE.filter(key => !shown.includes(key)));
  }
  assert.deepEqual(moveBoss(BASE, shown, 1, 9), BASE); assert.deepEqual(keys(orderRows(rows, BOSSES, [])), shown);
});

test("12마리를 넘겨도 보이는 순서에서 옮기고, 수익 계산은 순서와 무관하다", () => {
  const weekly = BOSSES.filter(boss => boss.cycle === "weekly").slice(-14).map(boss => boss.key); const rows = added(weekly);
  const before = bossSections(rows); const shown = keys(before.left); assert.equal(before.left.slice(-2).every(row => row.overLimit), true);
  const order = moveBoss(bossOrder(BOSSES, []), shown, shown.length - 1, 0); const after = bossSections(orderRows(rows, BOSSES, order), "base", true);
  assert.deepEqual(keys(after.left), [shown.at(-1), ...shown.slice(0, -1)]);
  assert.equal(after.remaining, before.remaining); assert.equal(after.remainingAmount, before.remainingAmount);
  const share = bossSections(orderRows(rows, BOSSES, order), "share", true); assert.equal(share.left.slice(-2).every(row => row.overLimit), true, "수익순은 그대로다");
});

test("보스 순서 API는 로그인한 계정에만 저장하고 모르는 보스는 뺀다", async () => {
  const saved: Record<string, string[]> = {};
  (globalThis as typeof globalThis & { __orderTestDb?: unknown }).__orderTestDb = {
    account: { findUnique: async ({ where }: { where: { id: string } }) => ({ id: where.id, username: where.id, passwordHash: `hash-${where.id}` }), update: async ({ where, data }: { where: { id: string }; data: { bossOrder: string[] } }) => { saved[where.id] = data.bossOrder; } },
    eventBoss: { findMany: async () => [] },
  };
  const bundled = await build({ entryPoints: ["src/app/api/bosses/order/route.ts"], bundle: true, write: false, platform: "node", format: "cjs",
    plugins: [{ name: "test-db", setup(builder) {
      builder.onResolve({ filter: /^@\/lib\/prisma$/ }, () => ({ path: "db", namespace: "test" }));
      builder.onResolve({ filter: /^server-only$/ }, () => ({ path: "noop", namespace: "test" }));
      builder.onLoad({ filter: /.*/, namespace: "test" }, args => ({ contents: args.path === "db" ? "export const prisma = globalThis.__orderTestDb;" : "" }));
    } }] });
  const loaded = { exports: {} }; new Function("require", "module", "exports", bundled.outputFiles[0].text)(createRequire(path.resolve("package.json")), loaded, loaded.exports);
  const { PUT } = loaded.exports as { PUT: (request: Request) => Promise<Response> };
  const put = (account: string | null, order: unknown, origin = "http://127.0.0.1") => PUT(new Request("http://127.0.0.1/scheduler/api/bosses/order", { method: "PUT", body: JSON.stringify({ order }),
    headers: { host: "127.0.0.1", origin, "content-type": "application/json", ...(account ? { cookie: `${SESSION_COOKIE}=${issueToken(account, `hash-${account}`).token}` } : {}) } }));
  assert.equal((await put(null, ["lucid"])).status, 401); assert.equal((await put("a", ["lucid"], "https://evil.example")).status, 403);
  for (const bad of [null, "lucid", [1], ["lucid", "lucid"]]) assert.equal((await put("a", bad)).status, 400, JSON.stringify(bad));
  assert.deepEqual(saved, {});
  assert.deepEqual(await (await put("a", ["will", "없는보스", "lucid"])).json(), { order: ["will", "lucid"] }); assert.deepEqual(saved, { a: ["will", "lucid"] });
  assert.equal((await put("a", [])).status, 200); assert.deepEqual(saved.a, []);
});
