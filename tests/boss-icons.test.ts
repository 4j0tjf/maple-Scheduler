import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { GET } from "../src/app/api/boss-icons/route";
import { autoBossKey } from "../src/data/bosses";

test("자동 감지된 시즌 보스 힐데와 hilde가 같은 아이콘을 제공한다", async t => {
  const dir = await mkdtemp(path.join(tmpdir(), "scheduler-icons-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  t.mock.method(process, "cwd", () => dir);
  const folder = path.join(dir, "public", "bosses");
  await mkdir(folder, { recursive: true });
  const url = "http://localhost/scheduler/api/boss-icons";
  const key = autoBossKey("시즌 보스 힐데");
  const get = (key: string) => GET(new Request(url + "?key=" + encodeURIComponent(key)));
  assert.equal((await get(key)).status, 404);
  await writeFile(path.join(folder, "hilde.png"), "hilde");
  await writeFile(path.join(folder, "meirin.webp"), "meirin");
  const list = await GET(new Request(url));
  assert.deepEqual((await list.json()).icons, { hilde: "hilde.png", [key]: "hilde.png", meirin: "meirin.webp" });
  for (const name of [key, "hilde"]) {
    const response = await get(name);
    assert.equal(response.headers.get("content-type"), "image/png");
    assert.equal(await response.text(), "hilde");
  }
});
