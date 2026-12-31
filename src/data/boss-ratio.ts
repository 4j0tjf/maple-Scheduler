import { HILDE_KEY, type Difficulty } from "./bosses";

/**
 * '배율순' 정렬의 기준표(보스 key → 난이도 → 배율 %). 배율이 높을수록 쉬운 보스다.
 *
 * - 2026-12-29 환산 주스탯(maplescouter.com) 결과 화면 한 캐릭터의 값을 옮겨 적었다. 이 사이트는 자동 접속을 막아 실시간으로 받지 않는다.
 * - 배율은 캐릭터 스펙·레벨·포스에 따라 달라지므로 **순서를 정하는 데만 쓰고 화면에 숫자를 보이지 않는다.**
 * - 여기 없는 보스·난이도는 목록 뒤에 둔다. 값을 더할 때는 한 캐릭터의 같은 화면에서 표 전체를 다시 옮겨야 서로 비교할 수 있다.
 */
export const BOSS_RATIO: Record<string, Partial<Record<Difficulty, number>>> = {
  lotus: { extreme: 27.69 },
  guardian_angel_slime: { chaos: 411.4 },
  lucid: { hard: 285 },
  will: { hard: 607.3 },
  gloom: { chaos: 511.2 },
  verus_hilla: { normal: 848.6, hard: 424.3 },
  darknell: { hard: 485.2 },
  chosen_seren: { normal: 266.2, hard: 113.5 },
  guardian_kalos: { easy: 174.4, normal: 59.83 },
  first_adversary: { easy: 139.7, normal: 48.5 },
  kaling: { easy: 90.23, normal: 21.33 },
  radiant_malefic_star: { normal: 25.33 },
  bellona: { easy: 77.31 },
  [HILDE_KEY]: { normal: 358.3, hard: 70.03, extreme: 33.46 },
};
/** 기준표의 배율. 없으면 0(맨 뒤). */
export const ratioOf = (key: string, difficulty: Difficulty) => BOSS_RATIO[key]?.[difficulty] ?? 0;
