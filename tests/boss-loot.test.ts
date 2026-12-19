import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { BOSSES, HILDE_KEY } from "../src/data/bosses";
import { bossLoot } from "../src/data/boss-loot";

test("결정석 가격표의 모든 보스에 아이콘과 중복 없는 보상 목록이 있다", () => {
  for (const boss of BOSSES) {
    const items = bossLoot(boss.key);
    assert.ok(items.length, boss.name);
    assert.equal(new Set(items.map(item => item.name)).size, items.length);
    for (const { name, icon, difficulties } of items) {
      if (boss.cycle === "season") {
        assert.match(icon, /^\/scheduler\/season-loot\/\d+\.png$/);
        assert.ok(existsSync(icon.replace("/scheduler/", "public/")), name);
        assert.deepEqual(difficulties, []);
      } else {
        assert.match(icon, /^(?:\/boss-loot-icons\/[A-Z]{8}\.png|https:\/\/open\.api\.nexon\.com\/static\/maplestory\/item\/icon\/[A-Z]{8})$/, name);
        // 분배 목록에는 가격표에 아직 없는 익스트림 림보·발드릭스도 있다.
        assert.ok(difficulties.every(d => boss.levels.some(level => level.difficulty === d)
          || (d === "extreme" && ["limbo", "bardrix"].includes(boss.key))), boss.name + name);
      }
    }
    for (const { difficulty } of boss.levels) {
      const filtered = bossLoot(boss.key, difficulty);
      assert.ok(filtered.length, boss.name + difficulty);
      if (boss.cycle === "season") continue;
      assert.deepEqual(filtered.map(item => item.name).sort(), items.filter(item => item.difficulties.includes(difficulty)).map(item => item.name).sort());
    }
  }
});

test("분배 아이콘과 난이도별 보상이 연결되고 미등록 보스는 빈 목록을 반환한다", () => {
  const belt = bossLoot("lucid").find(item => item.name === "몽환의 벨트");
  assert.equal(belt?.icon, "/boss-loot-icons/KEOBJEOJ.png");
  assert.deepEqual(belt?.difficulties, ["hard"]);
  assert.deepEqual(bossLoot("lucid").find(item => item.name === "트와일라이트 마크")?.difficulties, ["normal", "hard"]);
  assert.ok(bossLoot("kaling", "extreme").some(item => item.name === "익셉셔널 해머 (귀고리)"));
  assert.ok(!bossLoot("kaling", "hard").some(item => item.name.includes("해머")));
  assert.deepEqual(bossLoot("limbo").find(item => item.name === "익셉셔널 해머 (포켓)")?.difficulties, ["extreme"]);
  assert.ok(bossLoot(HILDE_KEY).some(item => item.name === "프리아로이드"));
  assert.deepEqual(bossLoot("event-새보스"), []);
});
