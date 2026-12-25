import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { build } from "esbuild";
import { verifyPassword } from "../src/services/accounts";

const TOKEN = "t".repeat(64);
type Row = { id: string; username: string; passwordHash: string; createdAt: Date; _count: { characters: number } };

async function load(entry: string) {
  const bundled = await build({ entryPoints: [entry], bundle: true, write: false, platform: "node", format: "cjs",
    plugins: [{ name: "test-db", setup(builder) {
      builder.onResolve({ filter: /^@\/lib\/prisma$/ }, () => ({ path: "db", namespace: "test" }));
      builder.onLoad({ filter: /.*/, namespace: "test" }, () => ({ contents: "export const prisma = globalThis.__adminTestDb;" }));
    } }],
  });
  const loaded = { exports: {} };
  new Function("require", "module", "exports", bundled.outputFiles[0].text)(createRequire(path.resolve("package.json")), loaded, loaded.exports);
  return loaded.exports as Record<string, (request: Request) => Promise<Response>>;
}

test("관리 API: 터널·토큰 차단, 목록에 비밀 없음, 초기화와 잠금 해제", async () => {
  const row: Row = { id: "a", username: "maple01", passwordHash: "scrypt$old$hash", createdAt: new Date(), _count: { characters: 2 } };
  const actions: Record<string, string>[] = []; let selected: object = {};
  (globalThis as { __adminTestDb?: unknown }).__adminTestDb = {
    account: {
      async findMany({ select }: { select: object }) { selected = select; return [row]; },
      async findUnique({ where }: { where: { id?: string; username?: string } }) { return where.id === row.id || where.username === row.username ? row : null; },
      async update({ data }: { data: Partial<Row> }) { return Object.assign(row, data); },
    },
    adminAction: { async findMany() { return actions; }, async create({ data }: { data: Record<string, string> }) { actions.push(data); return data; } },
    $transaction: (work: Promise<unknown>[]) => Promise.all(work),
  };
  const admin = await load("src/app/api/admin/accounts/route.ts"); const session = await load("src/app/api/session/route.ts");
  const call = (body?: object, headers: Record<string, string> = { authorization: `Bearer ${TOKEN}` }) =>
    admin[body ? "POST" : "GET"](new Request("http://127.0.0.1:3300/scheduler/api/admin/accounts", { method: body ? "POST" : "GET", headers, ...(body ? { body: JSON.stringify(body) } : {}) }));
  const login = (password: string) => session.POST(new Request("http://127.0.0.1:3300/scheduler/api/session", { method: "POST", body: JSON.stringify({ mode: "login", username: "maple01", password }) }));

  delete process.env.SCHEDULER_ADMIN_TOKEN;
  assert.equal((await call()).status, 503, "토큰을 설정하지 않으면 꺼져 있다");
  process.env.SCHEDULER_ADMIN_TOKEN = TOKEN;
  assert.equal((await call(undefined, {})).status, 401);
  assert.equal((await call(undefined, { authorization: `Bearer ${"x".repeat(64)}` })).status, 401);
  assert.equal((await call(undefined, { authorization: `Bearer ${TOKEN}`, "cf-ray": "1" })).status, 404, "토큰이 맞아도 터널 요청은 막는다");
  assert.equal((await call({ action: "reset", id: "a", username: "maple01", actor: "x" }, { authorization: `Bearer ${TOKEN}`, "cf-connecting-ip": "1.1.1.1" })).status, 404);

  // 다른 묶음(로그인 API)에서 잠긴 계정을 관리 API가 보고 푼다.
  for (let index = 0; index < 5; index++) assert.equal((await login("wrong-password")).status, 401);
  assert.equal((await login("wrong-password")).status, 429);
  const listed = await call(); const text = await listed.text();
  assert.equal(listed.headers.get("cache-control"), "no-store");
  assert.equal(JSON.parse(text).accounts[0].locked, true); assert.equal(JSON.parse(text).accounts[0].characters, 2);
  assert.ok(!text.includes("scrypt")); assert.ok(!("passwordHash" in selected) && !("nexonApiKey" in selected));
  assert.equal((await call({ action: "unlock", id: "a", username: "maple01", actor: "me@example.com" })).status, 200);
  assert.equal((await login("wrong-password")).status, 401, "잠금이 풀렸다");

  const before = row.passwordHash;
  assert.equal((await call({ action: "reset", id: "a", username: "other", actor: "me@example.com" })).status, 404);
  assert.equal((await call({ action: "reset", id: "a", username: "maple01" })).status, 400);
  assert.equal((await call({ action: "remove", id: "a", username: "maple01", actor: "me@example.com" })).status, 400);
  assert.equal(row.passwordHash, before, "거절한 요청은 비밀번호를 바꾸지 않는다");
  const { password } = await (await call({ action: "reset", id: "a", username: "maple01", actor: "me@example.com" })).json() as { password: string };
  assert.ok(await verifyPassword(password, row.passwordHash)); assert.equal((await login(password)).status, 200);
  assert.deepEqual(actions, [{ actor: "me@example.com", action: "unlock", username: "maple01" }, { actor: "me@example.com", action: "reset", username: "maple01" }]);
  assert.ok(!JSON.stringify(actions).includes(password), "임시 비밀번호는 기록하지 않는다");
});
