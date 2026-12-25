import { prisma } from "@/lib/prisma";
import { denied, json, readJson } from "@/services/access";
import { hashPassword, normalizeUsername, temporaryPassword } from "@/services/accounts";
import { adminDenied } from "@/services/admin-access";
import { loginFailures } from "@/services/login-limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 계정 목록과 최근 작업 기록. 비밀번호 해시와 넥슨 API 키는 고르지도 않는다. */
export async function GET(request: Request) {
  const refused = adminDenied(request); if (refused) return refused;
  try {
    const [accounts, actions] = await Promise.all([
      prisma.account.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, username: true, createdAt: true, _count: { select: { characters: true } } } }),
      prisma.adminAction.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
    ]);
    return json({
      accounts: accounts.map(row => ({ id: row.id, username: row.username, createdAt: row.createdAt, characters: row._count.characters, locked: loginFailures.blocked(row.username) })),
      actions,
    });
  } catch { return denied("계정 저장소에 연결할 수 없습니다.", 503); }
}

/**
 * 계정 작업. { action: "reset" | "unlock", id, username, actor }
 * reset은 임시 비밀번호를 만들어 이 응답에서 한 번만 돌려준다(기록·로그에 남기지 않는다). 그 계정의 기존 로그인은 모두 끊긴다.
 * 화면의 목록이 낡아 다른 계정을 건드리는 일이 없도록 id와 아이디가 모두 맞아야 한다.
 */
export async function POST(request: Request) {
  const refused = adminDenied(request); if (refused) return refused;
  const body = await readJson<{ action?: unknown; id?: unknown; username?: unknown; actor?: unknown }>(request);
  const action = body?.action; const username = normalizeUsername(body?.username);
  if ((action !== "reset" && action !== "unlock") || typeof body?.id !== "string" || !username) return denied("계정과 작업을 지정하세요.", 400);
  const actor = typeof body.actor === "string" ? body.actor.trim().slice(0, 200) : "";
  if (!actor) return denied("작업한 관리자를 알 수 없습니다.", 400);
  try {
    const account = await prisma.account.findUnique({ where: { id: body.id }, select: { id: true, username: true } });
    if (!account || account.username !== username) return denied("계정이 없습니다. 목록을 새로고침하세요.", 404);
    const record = prisma.adminAction.create({ data: { actor, action, username } });
    if (action === "unlock") {
      await record;
      loginFailures.clear(username);
      return json({ ok: true });
    }
    const password = temporaryPassword();
    // 기록을 남기지 못하면 비밀번호도 바꾸지 않는다.
    await prisma.$transaction([prisma.account.update({ where: { id: account.id }, data: { passwordHash: await hashPassword(password) } }), record]);
    loginFailures.clear(username);
    return json({ ok: true, password });
  } catch { return denied("계정 작업을 저장하지 못했습니다.", 503); }
}
