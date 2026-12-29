import type { BossRow } from "./boss-plan";

/**
 * 강렬한 힘의 결정(결정석) 주간 판매 한도. 메이플ID마다 한 주에 90개까지 팔 수 있다(2026-11-19 전에는 월드당 90개).
 * - 주간 보스 결정석만 센다. 월간 보스(검은 마법사)는 다른 결정이고, 시즌·자동 감지 보스는 결정석이 아니라 세지 않는다.
 * - 챌린저스·스페셜 월드는 일반 월드와 따로 센다.
 * 근거(공식 공지): maplestory.nexon.com/news/update/816 (메이플ID 단위 90개, 월드 구분), /813 (한도에 걸리면 팔 수 없는 것은 "주간" 결정).
 * - 실제 한도는 판 주를 기준으로 하지만, 이 앱은 판매를 알 수 없어 잡은 주에 판 것으로 본다.
 */
export const CRYSTAL_LIMIT = 90;
/** 메이플ID당 한도가 시작된 주(목요일). 그 전 주의 기록에는 한도를 적용하지 않는다. */
export const CAP_SINCE = "2026-11-19";
/** 고를 수 있는 메이플ID 구분 수. */
export const MAPLE_IDS = 6;
export const mapleIdLabel = (id: number) => id <= 0 ? "본계정" : id === 1 ? "부계정" : `부계정 ${id}`;
export const isMapleId = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < MAPLE_IDS;

type Owner = { mapleId: number; world: string | null };
/** 한도를 같이 쓰는 묶음. */
export function capGroup({ mapleId, world }: Owner): { key: string; label: string } {
  const special = /^(챌린저스|스페셜)/.exec(world ?? "")?.[1];
  return { key: `${mapleId}|${special ?? ""}`, label: `${mapleIdLabel(mapleId)}${special ? ` · ${special} 월드` : ""}` };
}

/** 한도를 넘겨 팔 수 없는 항목. 이미 잡은 것을 먼저, 그다음 몫이 큰 것부터 한도까지 판다고 본다. */
export function overCap<T extends { share: number; cleared: boolean }>(items: T[], limit = CRYSTAL_LIMIT): T[] {
  return [...items].sort((a, b) => Number(b.cleared) - Number(a.cleared) || b.share - a.share).slice(limit);
}

export type CapGroup = { key: string; label: string; ids: string[]; /** 목록 전체와 이미 잡은 결정석 수. */ count: number; clearedCount: number; /** 한도를 넘은 수와 그 몫. */ over: number; overAmount: number };
/**
 * 이번 주 보스 목록에 판매 한도를 적용한다. 캐릭터당 12마리를 넘겨 이미 수익에서 뺀 보스(overLimit)는 세지 않는다.
 * excluded는 "캐릭터|보스", clearedCut·plannedCut은 계정 합계(처치 수익·예상 수익)에서 뺄 금액이다.
 */
export function capWeek(entries: { id: string; owner: Owner; rows: BossRow[] }[], limit = CRYSTAL_LIMIT) {
  const groups = new Map<string, CapGroup & { items: { token: string; share: number; cleared: boolean }[] }>();
  for (const { id, owner, rows } of entries) {
    const { key, label } = capGroup(owner);
    let group = groups.get(key);
    if (!group) groups.set(key, group = { key, label, ids: [], count: 0, clearedCount: 0, over: 0, overAmount: 0, items: [] });
    group.ids.push(id);
    for (const row of rows) if (row.boss.cycle === "weekly" && !row.overLimit) group.items.push({ token: `${id}|${row.boss.key}`, share: row.share, cleared: row.cleared });
  }
  const excluded = new Set<string>(); let clearedCut = 0, plannedCut = 0;
  const list = [...groups.values()].map(({ items, ...group }): CapGroup => {
    const over = overCap(items, limit);
    for (const item of over) { excluded.add(item.token); plannedCut += item.share; if (item.cleared) clearedCut += item.share; }
    return { ...group, count: items.length, clearedCount: items.filter(item => item.cleared).length, over: over.length, overAmount: over.reduce((sum, item) => sum + item.share, 0) };
  });
  return { groups: list.sort((a, b) => a.key.localeCompare(b.key)), excluded, clearedCut, plannedCut };
}
