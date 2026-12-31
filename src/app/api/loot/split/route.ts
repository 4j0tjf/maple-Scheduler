import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { denied, json, LOGIN_REQUIRED, readJson, sameSite, sessionAccount } from "@/services/access";
import { lootView } from "@/services/loot";
import { readSplit } from "@/services/market";
import { splitSuggestions, type SplitSuggestion } from "@/services/split";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STALE = "분배 기록이 그사이 바뀌었습니다. 새로 불러온 추천을 확인하세요.";
const ACTIONS = ["add", "replace", "update", "keep", "ignore"] as const;
const itemKey = (row: { characterId: string; raid: string }) => `${row.characterId}|${row.raid}`;

/** 이 계정의 추천과 물욕템 기록 전체. 분배 사이트에 연결할 수 없으면 추천만 비우고 available이 false다. */
async function overview(accountId: string) {
  const mine = { character: { accountId } };
  const [split, characters, records, ignores] = await Promise.all([readSplit(), prisma.character.findMany({ where: { accountId }, select: { id: true, name: true } }),
    prisma.lootRecord.findMany({ where: mine, orderBy: { createdAt: "asc" } }), prisma.lootIgnore.findMany({ where: mine })]);
  const rows = records.map(row => ({ ...lootView(row), raidId: row.raidId, raidVersion: row.raidVersion, raidAmount: row.raidAmount === null ? null : Number(row.raidAmount) }));
  return { available: !!split, ...(split ? splitSuggestions(split, characters, rows, ignores, Date.now()) : { suggestions: [], ignored: 0 }), loot: records.map(lootView) };
}

/** 보스 분배에서 받은 물욕템 추천. 등록한 캐릭터와 닉네임이 같은 파티원만 본다. */
export async function GET(request: Request) {
  try {
    const account = await sessionAccount(request); if (!account) return denied(LOGIN_REQUIRED, 401);
    return json(await overview(account.id));
  } catch { return denied("저장소에 연결할 수 없습니다.", 503); }
}

/**
 * 추천 처리. { action, items: [{ characterId, raid, version }] } → 바뀐 추천과 기록 전체
 * add 추가, replace 직접 넣은 같은 물욕템 기록을 분배 기록으로 바꾸기, update 바뀐 금액 반영, keep 바뀐 금액 무시, ignore 추천 숨기기.
 * 금액은 화면이 보낸 값을 쓰지 않고 분배 사이트에서 다시 받아 계산한다. 화면에서 본 뒤 분배 기록이 바뀌었으면 409로 거절한다.
 */
export async function POST(request: Request) {
  const cross = sameSite(request); if (cross) return cross;
  const body = await readJson(request); const action = ACTIONS.find(value => value === body?.action);
  const items = Array.isArray(body?.items) ? body.items as unknown[] : [];
  const valid = items.every((row): row is { characterId: string; raid: string; version: number } => { const item = row as Record<string, unknown> | null; return typeof item?.characterId === "string" && typeof item.raid === "string" && typeof item.version === "number"; });
  if (!action || !valid || !items.length || items.length > 500 || new Set(items.map(itemKey)).size !== items.length) return denied("요청 형식이 올바르지 않습니다.", 400);
  try {
    const account = await sessionAccount(request); if (!account) return denied(LOGIN_REQUIRED, 401);
    const before = await overview(account.id); if (!before.available) return denied("보스 분배에 연결할 수 없습니다. 잠시 뒤 다시 시도하세요.", 503);
    const known = new Map(before.suggestions.map(row => [itemKey(row), row]));
    const rows = items.map(item => known.get(itemKey(item))).filter((row): row is SplitSuggestion => !!row);
    // 추가·무시는 새 추천에만, 금액 변경은 이미 추가한 분배에만 쓴다.
    const change = action === "update" || action === "keep";
    if (rows.length !== items.length || rows.some((row, index) => row.version !== items[index].version || (row.recorded !== null) !== change || action === "replace" && !row.same.length)) return denied(STALE, 409);
    await prisma.$transaction(rows.flatMap((row): Prisma.PrismaPromise<unknown>[] => {
      const where = { characterId_raidId: { characterId: row.characterId, raidId: row.raid } };
      const seen = { raidVersion: row.version, raidAmount: BigInt(row.amount) };
      const values = { ...seen, item: row.item, partySize: row.partySize, price: BigInt(row.price), fee: row.fee, amount: BigInt(row.amount) };
      if (action === "ignore") return [prisma.lootIgnore.create({ data: { characterId: row.characterId, raidId: row.raid } })];
      if (action === "keep") return [prisma.lootRecord.update({ where, data: seen })];
      if (action === "update") return [prisma.lootRecord.update({ where, data: values })];
      return [...(action === "replace" ? [prisma.lootRecord.deleteMany({ where: { id: { in: row.same.map(item => item.id) }, raidId: null } })] : []),
        prisma.lootRecord.create({ data: { characterId: row.characterId, period: row.period, boss: row.boss, difficulty: row.difficulty, raidId: row.raid, ...values } })];
    }));
    return json(await overview(account.id));
  } catch (error) {
    // 다른 창에서 먼저 처리했다(같은 분배는 한 번만 들어간다).
    const code = (error as { code?: unknown } | null)?.code; if (code === "P2002" || code === "P2025") return denied(STALE, 409);
    return denied("저장소에 연결할 수 없습니다.", 503);
  }
}

/** 숨긴 추천을 모두 다시 보인다. */
export async function DELETE(request: Request) {
  const cross = sameSite(request); if (cross) return cross;
  try {
    const account = await sessionAccount(request); if (!account) return denied(LOGIN_REQUIRED, 401);
    await prisma.lootIgnore.deleteMany({ where: { character: { accountId: account.id } } });
    return json(await overview(account.id));
  } catch { return denied("저장소에 연결할 수 없습니다.", 503); }
}
