import { bossKeyOfName, DIFFICULTIES, DIFFICULTY_LABEL, findBoss, type Difficulty } from "@/data/bosses";
import { isLootPeriod, lootShare, type LootView } from "./loot";
import { periodOf } from "./period";

/** 보스 분배(maple-market /boss-loot)의 파티격 기록 중 추천에 쓰는 값. */
export type SplitRaid = { id: string; version: number; date: string; boss: string; level: string; seller: string;
  members: { name: string; /** 판매자와 다른 서버 */ other: boolean; /** 분배 완료 체크 */ paid: boolean }[];
  drops: { name: string; /** 상자에서 나온 것 */ result: string; price: number | null }[] };
export type SplitState = { raids: SplitRaid[]; fee: number; /** 다른 서버 관세를 판매자가 내는지 */ sellerPays: boolean };

/** 분배받은 물욕템을 기록에 넣자는 추천 하나. 캐릭터와 파티격마다 하나다. */
export type SplitSuggestion = { characterId: string; raid: string; version: number; date: string; period: string; boss: string; difficulty: Difficulty;
  /** 기록에 남길 이름("몽환의 벨트 외 1개")과 팔린 물욕템 전체. */ item: string; items: string[];
  price: number; fee: number; partySize: number; /** 추천하는 내 몫. */ amount: number; role: "seller" | "same" | "other";
  /** 이미 추가한 분배의 금액이 바뀌었으면 지금 기록의 내 몫. */ recorded: number | null;
  /** 직접 넣은 기록 중 같은 물욕템으로 보이는 것. */ same: { id: string; item: string; amount: number | null }[] };

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object";
const nameKey = (name: string) => name.normalize("NFC").trim().toLowerCase();
const isPrice = (value: unknown) => value === null || typeof value === "number" && Number.isSafeInteger(value) && value > 0;

/** 분배 사이트 응답을 확인한다. 형식이 다르면 null, 읽을 수 없는 파티격은 뺀다. */
export function readSplitState(value: unknown): SplitState | null {
  if (!object(value) || !Array.isArray(value.raids) || !object(value.settings)) return null;
  const { fee, sellerPays } = value.settings; if (typeof fee !== "number" || !Number.isInteger(fee) || fee < 0 || fee > 100) return null;
  const raids = value.raids.filter((raid): raid is SplitRaid => object(raid) && typeof raid.id === "string" && typeof raid.version === "number" && typeof raid.date === "string" && typeof raid.boss === "string" && typeof raid.level === "string" && typeof raid.seller === "string"
    && Array.isArray(raid.members) && raid.members.length > 0 && raid.members.every(member => object(member) && typeof member.name === "string")
    && Array.isArray(raid.drops) && raid.drops.every(drop => object(drop) && typeof drop.name === "string" && isPrice(drop.price)));
  return { raids, fee, sellerPays: sellerPays === true };
}

/**
 * 분배 한 번에서 한 사람이 실제로 받는 메소. 분배 사이트와 같이 물욕템마다 수수료를 빼고(버림) 더한 뒤 인원으로 나눈다(버림).
 * 다른 서버는 옥션 등록가(판매자가 관세를 내지 않으면 줄 금액 ÷ 1.1)로 팔아서 받으므로 그 판매 수수료를 한 번 더 뺀다.
 * 판매자가 관세(메포)를 내는 대신 남기는 메소는 넣지 않는다.
 */
export function splitAmount(raid: Pick<SplitRaid, "drops" | "members">, state: Pick<SplitState, "fee" | "sellerPays">, other: boolean) {
  const cut = (price: number) => Math.floor(price * (100 - state.fee) / 100);
  const share = Math.floor(raid.drops.reduce((sum, drop) => sum + cut(drop.price ?? 0), 0) / raid.members.length);
  return other ? cut(state.sellerPays ? share : Number(BigInt(share) * 10n / 11n)) : share;
}

/** 파티원은 자기 분배가 체크됐을 때, 판매자는 모두에게 나눠 줬을 때 받은 것으로 본다. */
const settled = (raid: SplitRaid, name: string) => name === raid.seller ? raid.members.every(member => member.name === raid.seller || member.paid) : raid.members.some(member => member.name === name && member.paid);

/**
 * 추천 목록(최근 것부터). 등록한 캐릭터와 닉네임이 같은 파티원의 분배 완료 금액이다.
 * 이미 추가한 분배는 그 뒤 분배 기록이 바뀌어 금액이 달라졌을 때만 다시 보인다(분배 사이트의 수수료 설정만 바뀐 것은 지난 금액에 영향이 없다).
 */
export function splitSuggestions(state: SplitState, characters: { id: string; name: string }[], records: (LootView & { raidId: string | null; raidVersion: number | null; raidAmount: number | null })[],
  ignored: { characterId: string; raidId: string }[], now: number): { suggestions: SplitSuggestion[]; ignored: number } {
  const suggestions: SplitSuggestion[] = []; let hidden = 0;
  for (const raid of state.raids) {
    const boss = findBoss(bossKeyOfName(raid.boss)); const difficulty = DIFFICULTIES.find(value => DIFFICULTY_LABEL[value] === raid.level); const at = Date.parse(`${raid.date}T00:00:00+09:00`);
    if (!boss || !difficulty || !Number.isFinite(at)) continue;
    const period = periodOf(boss.cycle, at); const sold = raid.drops.filter(drop => drop.price !== null); if (!sold.length || !isLootPeriod(boss, period, now)) continue;
    const items = sold.map(drop => drop.result || drop.name);
    for (const character of characters) {
      const member = raid.members.find(row => nameKey(row.name) === nameKey(character.name)); if (!member || !settled(raid, member.name)) continue;
      const role = member.name === raid.seller ? "seller" : member.other ? "other" : "same"; const amount = splitAmount(raid, state, role === "other"); if (amount <= 0) continue;
      const mine = records.filter(row => row.characterId === character.id); const linked = mine.find(row => row.raidId === raid.id);
      if (linked && (linked.raidVersion === raid.version || linked.raidAmount === amount)) continue;
      if (!linked && ignored.some(row => row.characterId === character.id && row.raidId === raid.id)) { hidden += 1; continue; }
      const names = new Set(sold.flatMap(drop => [drop.name, drop.result]));
      suggestions.push({ characterId: character.id, raid: raid.id, version: raid.version, date: raid.date, period, boss: boss.key, difficulty, item: items.length > 1 ? `${items[0]} 외 ${items.length - 1}개` : items[0], items,
        price: sold.reduce((sum, drop) => sum + drop.price!, 0), fee: state.fee, partySize: raid.members.length, amount, role, recorded: linked ? lootShare(linked) : null,
        same: linked ? [] : mine.filter(row => row.raidId === null && row.boss === boss.key && row.period === period && names.has(row.item)).map(row => ({ id: row.id, item: row.item, amount: row.price === null ? null : lootShare(row) })) });
    }
  }
  return { suggestions: suggestions.sort((a, b) => b.date.localeCompare(a.date)), ignored: hidden };
}
