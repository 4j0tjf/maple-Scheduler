import { prisma } from "@/lib/prisma";
import { denied, json, LOGIN_REQUIRED, readJson, sameSite, sessionAccount } from "@/services/access";
import { eventCatalog } from "@/services/event-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 보스 목록 순서를 저장한다(계정의 모든 캐릭터가 같이 쓴다). { order: 보스 key[] } 비우면 기본 순서로 돌아간다. 읽기는 GET /api/bosses가 함께 준다. */
export async function PUT(request: Request) {
  const cross = sameSite(request); if (cross) return cross;
  const body = await readJson<{ order?: unknown }>(request); const sent = body?.order;
  if (!Array.isArray(sent) || !sent.every((key): key is string => typeof key === "string") || new Set(sent).size !== sent.length) return denied("보스 순서가 올바르지 않습니다.", 400);
  try {
    const account = await sessionAccount(request); if (!account) return denied(LOGIN_REQUIRED, 401);
    // 화면을 연 뒤 끝난 이벤트 보스처럼 지금 목록에 없는 것은 뺀다.
    const known = new Set((await eventCatalog()).map(boss => boss.key)); const order = sent.filter(key => known.has(key));
    await prisma.account.update({ where: { id: account.id }, data: { bossOrder: order } });
    return json({ order });
  } catch { return denied("저장소에 연결할 수 없습니다.", 503); }
}
