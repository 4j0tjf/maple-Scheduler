import { prisma } from "@/lib/prisma";
import { denied, json, LOGIN_REQUIRED, readJson, sameSite, sessionAccount } from "@/services/access";
import { findIn } from "@/services/event-bosses";
import { eventCatalog } from "@/services/event-sync";
import { isLootPeriod, LOOT_PRICE_MAX, lootInput, lootView, type LootForm } from "@/services/loot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const stored = (form: LootForm) => ({ ...form, price: form.price === null ? null : BigInt(form.price) });
/** 이 계정 캐릭터의 기록만 찾는다. */
const own = (accountId: string, request: Request) =>
  prisma.lootRecord.findFirst({ where: { id: new URL(request.url).searchParams.get("id") ?? "", character: { accountId } } });

/** 물욕템 추가. { character, boss, difficulty, period, item, partySize, price, fee } price가 null이면 판매 전이다. 읽기는 GET /api/bosses가 함께 준다. */
export async function POST(request: Request) {
  const cross = sameSite(request); if (cross) return cross;
  const body = await readJson(request);
  if (!body || typeof body.character !== "string" || typeof body.boss !== "string") return denied("요청 형식이 올바르지 않습니다.", 400);
  const characterId = body.character;
  try {
    const account = await sessionAccount(request); if (!account) return denied(LOGIN_REQUIRED, 401);
    if (!await prisma.character.findFirst({ where: { id: characterId, accountId: account.id }, select: { id: true } })) return denied("캐릭터를 찾을 수 없습니다.", 404);
    const boss = findIn(await eventCatalog(), body.boss); if (!boss) return denied("보스가 올바르지 않습니다.", 400);
    if (!isLootPeriod(boss, body.period, Date.now())) return denied("얻은 주가 올바르지 않습니다.", 400);
    const form = lootInput(boss, body.difficulty, body); if (typeof form === "string") return denied(form, 400);
    const row = await prisma.lootRecord.create({ data: { characterId, period: body.period, boss: boss.key, difficulty: body.difficulty as string, ...stored(form) } });
    return json({ loot: lootView(row) }, { status: 201 });
  } catch { return denied("저장소에 연결할 수 없습니다.", 503); }
}

/** ?id=<기록> 물욕템·인원·판매가·수수료를 고친다. 캐릭터·보스·난이도·주는 바꾸지 않는다. 보스 분배에서 넣은 기록은 받은 금액({ amount })만 고친다. */
export async function PATCH(request: Request) {
  const cross = sameSite(request); if (cross) return cross;
  const body = await readJson(request); if (!body) return denied("요청 형식이 올바르지 않습니다.", 400);
  try {
    const account = await sessionAccount(request); if (!account) return denied(LOGIN_REQUIRED, 401);
    const row = await own(account.id, request); if (!row) return denied("물욕템 기록을 찾을 수 없습니다.", 404);
    if (row.raidId !== null) {
      const { amount } = body; if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 1 || amount > LOOT_PRICE_MAX) return denied(`받은 금액은 1~${LOOT_PRICE_MAX.toLocaleString("ko-KR")} 메소입니다.`, 400);
      return json({ loot: lootView(await prisma.lootRecord.update({ where: { id: row.id }, data: { amount: BigInt(amount) } })) });
    }
    const boss = findIn(await eventCatalog(), row.boss); if (!boss) return denied("보스가 올바르지 않습니다.", 400);
    const form = lootInput(boss, row.difficulty, body, row.item); if (typeof form === "string") return denied(form, 400);
    return json({ loot: lootView(await prisma.lootRecord.update({ where: { id: row.id }, data: stored(form) })) });
  } catch { return denied("저장소에 연결할 수 없습니다.", 503); }
}

/** ?id=<기록> 물욕템 기록을 지운다. */
export async function DELETE(request: Request) {
  const cross = sameSite(request); if (cross) return cross;
  try {
    const account = await sessionAccount(request); if (!account) return denied(LOGIN_REQUIRED, 401);
    const row = await own(account.id, request); if (!row) return denied("물욕템 기록을 찾을 수 없습니다.", 404);
    await prisma.lootRecord.delete({ where: { id: row.id } });
    return json({ ok: true });
  } catch { return denied("저장소에 연결할 수 없습니다.", 503); }
}
