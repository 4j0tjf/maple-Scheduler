import { prisma } from "@/lib/prisma";
import { denied, json, LOGIN_REQUIRED, readJson, sameSite, sessionAccount } from "@/services/access";
import { planInput } from "@/services/boss-schedule";
import { findIn } from "@/services/event-bosses";
import { eventCatalog } from "@/services/event-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 보스 하나의 파티 일정을 통째로 바꾼다. { character, boss, plan: BossPlanView | null } plan이 null이면 지운다. 읽기는 GET /api/bosses가 함께 준다. */
export async function PUT(request: Request) {
  const cross = sameSite(request); if (cross) return cross;
  const body = await readJson<{ character?: unknown; boss?: unknown; plan?: unknown }>(request);
  if (!body || typeof body.character !== "string" || typeof body.boss !== "string" || body.plan === undefined) return denied("요청 형식이 올바르지 않습니다.", 400);
  const characterId = body.character;
  try {
    const account = await sessionAccount(request); if (!account) return denied(LOGIN_REQUIRED, 401);
    if (!await prisma.character.findFirst({ where: { id: characterId, accountId: account.id }, select: { id: true } })) return denied("캐릭터를 찾을 수 없습니다.", 404);
    const boss = findIn(await eventCatalog(), body.boss); if (!boss) return denied("보스가 올바르지 않습니다.", 400);
    if (body.plan === null) { await prisma.bossPlan.deleteMany({ where: { characterId, boss: boss.key } }); return json({ ok: true, plan: null }); }
    const plan = planInput(boss, body.plan); if (!plan) return denied("일정이 올바르지 않습니다.", 400);
    await prisma.bossPlan.upsert({ where: { characterId_boss: { characterId, boss: boss.key } }, create: { characterId, boss: boss.key, ...plan }, update: plan });
    return json({ ok: true, plan });
  } catch { return denied("저장소에 연결할 수 없습니다.", 503); }
}
