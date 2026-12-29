import { prisma } from "@/lib/prisma";
import { isDifficulty, levelOf, maxPartyOf } from "@/data/bosses";
import { denied, json, LOGIN_REQUIRED, readJson, sameSite, sessionAccount } from "@/services/access";
import { accountIncome } from "@/services/boss-income";
import { findIn } from "@/services/event-bosses";
import { eventCatalog } from "@/services/event-sync";
import { addDays, weekStart } from "@/services/period";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const lastWeek = () => addDays(weekStart(Date.now()), -7);
async function clearsOf(characterId: string, period: string) {
  const rows = await prisma.bossClear.findMany({ where: { characterId, period } });
  return Object.fromEntries(rows.map(row => [row.boss, { period, difficulty: row.difficulty, partySize: row.partySize, price: Number(row.price), source: row.source }]));
}
const own = (accountId: string, id: string) => prisma.character.findFirst({ where: { id, accountId }, select: { id: true } });

/** ?character=<id> 그 캐릭터의 지난주 처치 기록. */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("character"); if (!id) return denied("캐릭터 id가 없습니다.", 400);
  try {
    const account = await sessionAccount(request); if (!account) return denied(LOGIN_REQUIRED, 401);
    if (!await own(account.id, id)) return denied("캐릭터를 찾을 수 없습니다.", 404);
    const period = lastWeek(); return json({ period, clears: await clearsOf(id, period) });
  } catch { return denied("저장소에 연결할 수 없습니다.", 503); }
}

/**
 * 지난주 처치 기록 하나를 고친다. { character, period, boss, cleared, difficulty?, partySize? }
 * 넥슨이 확인한 처치(source=api)는 인원만 바꿀 수 있고, 직접 체크한 처치는 난이도를 바꾸거나 지울 수 있다. 빠진 처치는 새로 넣는다.
 * period는 화면이 보고 있던 주다. 그사이 목요일이 지나 지난주가 바뀌었으면 엉뚱한 주를 고치지 않도록 거절한다.
 * 이번 주 설정(boss_settings)은 바꾸지 않는다. 고친 뒤의 기록과 계정 전체 수익을 돌려준다.
 */
export async function POST(request: Request) {
  const cross = sameSite(request); if (cross) return cross;
  const body = await readJson<{ character?: unknown; period?: unknown; boss?: unknown; cleared?: unknown; difficulty?: unknown; partySize?: unknown }>(request);
  if (!body || typeof body.character !== "string" || typeof body.cleared !== "boolean") return denied("요청 형식이 올바르지 않습니다.", 400);
  const characterId = body.character; const period = lastWeek();
  if (body.period !== period) return denied("주가 바뀌었습니다. 창을 닫고 다시 여세요.", 409);
  try {
    const account = await sessionAccount(request); if (!account) return denied(LOGIN_REQUIRED, 401);
    if (!await own(account.id, characterId)) return denied("캐릭터를 찾을 수 없습니다.", 404);
    const boss = findIn(await eventCatalog(), typeof body.boss === "string" ? body.boss : null);
    if (!boss || boss.cycle === "monthly") return denied("보스가 올바르지 않습니다.", 400);
    const where = { characterId_period_boss: { characterId, period, boss: boss.key } };
    const existing = await prisma.bossClear.findUnique({ where });
    if (!body.cleared) {
      if (existing?.source === "api") return denied("넥슨 스케줄러에서 완료로 확인된 보스라 지울 수 없습니다.", 409);
      if (existing) await prisma.bossClear.delete({ where });
    } else {
      const difficulty = existing?.source === "api" ? existing.difficulty : body.difficulty;
      const level = isDifficulty(difficulty) ? levelOf(boss, difficulty) : undefined; if (!level) return denied("이 보스에 없는 난이도입니다.", 400);
      const max = maxPartyOf(boss, level.difficulty); const partySize = body.partySize;
      if (typeof partySize !== "number" || !Number.isInteger(partySize) || partySize < 1 || partySize > max) return denied(`파티 인원은 1~${max}명입니다.`, 400);
      // 난이도가 그대로면 처치할 때의 가격을 지킨다.
      const price = existing?.difficulty === level.difficulty ? existing.price : BigInt(level.price);
      const data = { difficulty: level.difficulty, partySize, price, source: existing?.source ?? "manual" };
      await prisma.bossClear.upsert({ where, create: { characterId, period, boss: boss.key, ...data }, update: data });
    }
    const characters = await prisma.character.findMany({ where: { accountId: account.id }, select: { id: true, mapleId: true, world: true } });
    const clears = await prisma.bossClear.findMany({ where: { characterId: { in: characters.map(row => row.id) } } });
    return json({ period, clears: await clearsOf(characterId, period), income: accountIncome(clears, characters) });
  } catch { return denied("저장소에 연결할 수 없습니다.", 503); }
}
