import { HILDE_KEY, type Difficulty } from "./bosses";
import { apiUrl } from "../base-path";

// 분배 화면과 같은 이름·아이콘 코드. 출처와 갱신 방법은 docs/boss-loot.md 참고.
const shared: Record<string, string> = {
  "루즈 컨트롤 머신 마크": "KEPDJBND",
  "백옥의 보스 반지 상자": "KHPADDPB",
  "컴플리트 언더컨트롤": "KEJFJHHE",
  "마력이 깃든 안대": "KEPAJFJJ",
  "몽환의 벨트": "KEOBJEOJ",
  "저주받은 마도서 선택 상자": "KHJBIOMH",
  "거대한 공포": "KEODIEOH",
  "고통의 근원": "KEOAJDNB",
  "커맨더 포스 이어링": "KEPBJEPH",
  "창세의 뱃지": "KEOKJFGE",
  "익셉셔널 해머 (벨트)": "KHJGPFOF",
  "미트라의 분노 선택 상자": "KHJBIOMG",
  "익셉셔널 해머 (얼굴장식)": "KHJGPFOE",
  "생명의 연마석": "KHKBCHOA",
  "남겨진 칼로스의 의지 조각": "KHJBNBOH",
  "생명의 보스 반지 상자": "KHPADDNB",
  "의지의 에테르넬 방어구 상자": "KHJBDHIF",
  "남겨진 칼로스의 의지": "KHJBPDJD",
  "익셉셔널 해머 (눈장식)": "KHJGPFOH",
  "이어진 고대의 결의 조각": "KHHBLEOE",
  "고대의 에테르넬 방어구 상자": "KHHBLEOH",
  "불멸의 유산": "KEOGIDJA",
  "이어진 고대의 결의": "KHHBLEOF",
  "익셉셔널 해머 (훈장)": "KHJGPFOJ",
  "뒤엉킨 흉수의 고리 조각": "KHJBNBOG",
  "혼돈의 칠흑 장신구 상자": "KHHBLENJ",
  "신념의 연마석": "KHKBCHOC",
  "흉수의 에테르넬 방어구 상자": "KHJBDHIE",
  "뒤엉킨 흉수의 고리": "KHJBOAKG",
  "익셉셔널 해머 (귀고리)": "KHJGPFOG",
  "황홀한 환상의 단편 조각": "KHHBKDOJ",
  "환상의 에테르넬 방어구 상자": "KHHBKGOE",
  "황홀한 악몽": "KEODIEIB",
  "황홀한 환상의 단편": "KHHBKGOC",
  "저주받은 원혼의 잔재": "KHHBJOIG",
  "광기의 에테르넬 방어구 상자": "KHHBJOII",
  "굶주리는 핏빛 원혼": "KEPAJEHG",
  "왜곡된 욕망의 결정": "KHJBDHIC",
  "근원의 속삭임": "KEODIEKA",
  "욕망의 에테르넬 방어구 상자": "KHJBDHIH",
  "익셉셔널 해머 (포켓)": "KHJGPFOI",
  "영원한 충성의 흔적": "KHJBCFLD",
  "맹세의 에테르넬 방어구 상자": "KHJBCFLC",
  "죽음의 맹세": "KEOAJDKG",
  "익셉셔널 해머 (펜던트)": "KHJGPFPB",
  "뒤틀린 갈망의 편린": "KHHBKGOF",
  "갈망의 에테르넬 방어구 상자": "KHHBKGOH",
  "오만의 원죄": "KEPDJOPA"
};

const nexon: Record<string, string> = {
  "분노한 자쿰의 벨트": "KEOBJFHH",
  "분노한 자쿰의 투구": "KEPCPBNG",
  "응축된 힘의 결정석": "KEPDJDJJ",
  "아쿠아틱 레터 눈장식": "KEPAJFNA",
  "저주받은 카이세리움": "KELCJGJI",
  "크리스탈 웬투스 뱃지": "KEOKJHGG",
  "로얄 블랙메탈 숄더": "KEOHJGJB",
  "파풀라투스 마크": "KEPAJFJG",
  "파풀라투스의 시계 의자": "KGPDNFOH",
  "카오스 반반 투구": "KEPCIAMB",
  "시간의 조각 (150제 이글아이 상의)": "KHLBPCGF",
  "반반과 함께": "KGPDLCPD",
  "카오스 피에르 모자": "KEPCIAPI",
  "조롱의 조각 (150제 트릭스터 하의)": "KHLBPCGE",
  "즐거운 피에르": "KGPDLCPC",
  "카오스 퀸의 티아라": "KEPCIAMA",
  "절규의 조각 (150제 하이네스 모자)": "KHLBPCGH",
  "무서워요 퀸": "KGPDLCPF",
  "카오스 벨룸의 헬름": "KEPCIAMD",
  "파멸의 조각 (150제 파프니르 무기)": "KHLBPCGG",
  "기암괴석 의자": "KGPDLCPE",
  "녹옥의 보스 반지 상자": "KHPADDOG",
  "홍옥의 보스 반지 상자": "KHPADDOJ",
  "루인 포스실드": "KEPLCHPE",
  "흑옥의 보스 반지 상자": "KHPADDOI",
};

const drops: Record<string, Partial<Record<Difficulty, string[]>>> = {
  zakum: {
    chaos: ["분노한 자쿰의 벨트", "분노한 자쿰의 투구", "응축된 힘의 결정석", "아쿠아틱 레터 눈장식"],
  },
  magnus: {
    hard: ["저주받은 카이세리움", "크리스탈 웬투스 뱃지", "로얄 블랙메탈 숄더"],
  },
  papulatus: {
    chaos: ["파풀라투스 마크", "파풀라투스의 시계 의자"],
  },
  von_bon: {
    chaos: ["카오스 반반 투구", "시간의 조각 (150제 이글아이 상의)", "반반과 함께"],
  },
  pierre: {
    chaos: ["카오스 피에르 모자", "조롱의 조각 (150제 트릭스터 하의)", "즐거운 피에르"],
  },
  crimson_queen: {
    chaos: ["카오스 퀸의 티아라", "절규의 조각 (150제 하이네스 모자)", "무서워요 퀸"],
  },
  vellum: {
    chaos: ["카오스 벨룸의 헬름", "파멸의 조각 (150제 파프니르 무기)", "기암괴석 의자"],
  },
  lotus: {
    normal: ["녹옥의 보스 반지 상자"],
    hard: ["루즈 컨트롤 머신 마크", "홍옥의 보스 반지 상자"],
    extreme: ["루즈 컨트롤 머신 마크", "백옥의 보스 반지 상자", "컴플리트 언더컨트롤"],
  },
  damien: {
    normal: ["루인 포스실드", "녹옥의 보스 반지 상자"],
    hard: ["마력이 깃든 안대", "루인 포스실드", "홍옥의 보스 반지 상자"],
  },
  guardian_angel_slime: {
    normal: ["녹옥의 보스 반지 상자"],
    chaos: ["흑옥의 보스 반지 상자"],
  },
  lucid: {
    easy: ["녹옥의 보스 반지 상자"],
    normal: ["녹옥의 보스 반지 상자"],
    hard: ["몽환의 벨트", "홍옥의 보스 반지 상자"],
  },
  will: {
    easy: ["녹옥의 보스 반지 상자"],
    normal: ["녹옥의 보스 반지 상자"],
    hard: ["저주받은 마도서 선택 상자", "홍옥의 보스 반지 상자"],
  },
  gloom: {
    normal: ["녹옥의 보스 반지 상자"],
    chaos: ["거대한 공포", "흑옥의 보스 반지 상자"],
  },
  verus_hilla: {
    normal: ["홍옥의 보스 반지 상자"],
    hard: ["고통의 근원", "흑옥의 보스 반지 상자"],
  },
  darknell: {
    normal: ["녹옥의 보스 반지 상자"],
    hard: ["커맨더 포스 이어링", "흑옥의 보스 반지 상자"],
  },
  black_mage: {
    hard: ["창세의 뱃지", "백옥의 보스 반지 상자"],
    extreme: ["백옥의 보스 반지 상자", "익셉셔널 해머 (벨트)", "창세의 뱃지"],
  },
  chosen_seren: {
    normal: ["흑옥의 보스 반지 상자"],
    hard: ["미트라의 분노 선택 상자", "백옥의 보스 반지 상자"],
    extreme: ["미트라의 분노 선택 상자", "백옥의 보스 반지 상자", "익셉셔널 해머 (얼굴장식)"],
  },
  guardian_kalos: {
    easy: ["백옥의 보스 반지 상자"],
    normal: ["백옥의 보스 반지 상자", "생명의 연마석", "남겨진 칼로스의 의지 조각"],
    chaos: ["생명의 보스 반지 상자", "생명의 연마석", "의지의 에테르넬 방어구 상자", "남겨진 칼로스의 의지"],
    extreme: ["생명의 보스 반지 상자", "생명의 연마석", "의지의 에테르넬 방어구 상자", "익셉셔널 해머 (눈장식)", "남겨진 칼로스의 의지"],
  },
  first_adversary: {
    easy: ["백옥의 보스 반지 상자"],
    normal: ["백옥의 보스 반지 상자", "생명의 연마석", "이어진 고대의 결의 조각"],
    hard: ["고대의 에테르넬 방어구 상자", "불멸의 유산", "생명의 보스 반지 상자", "생명의 연마석", "이어진 고대의 결의"],
    extreme: ["고대의 에테르넬 방어구 상자", "불멸의 유산", "생명의 보스 반지 상자", "생명의 연마석", "익셉셔널 해머 (훈장)", "이어진 고대의 결의"],
  },
  kaling: {
    easy: ["백옥의 보스 반지 상자", "뒤엉킨 흉수의 고리 조각"],
    normal: ["백옥의 보스 반지 상자", "생명의 연마석", "혼돈의 칠흑 장신구 상자", "뒤엉킨 흉수의 고리 조각"],
    hard: ["생명의 보스 반지 상자", "신념의 연마석", "혼돈의 칠흑 장신구 상자", "흉수의 에테르넬 방어구 상자", "뒤엉킨 흉수의 고리"],
    extreme: ["생명의 보스 반지 상자", "신념의 연마석", "익셉셔널 해머 (귀고리)", "혼돈의 칠흑 장신구 상자", "흉수의 에테르넬 방어구 상자", "뒤엉킨 흉수의 고리"],
  },
  radiant_malefic_star: {
    normal: ["백옥의 보스 반지 상자", "생명의 연마석", "혼돈의 칠흑 장신구 상자", "황홀한 환상의 단편 조각"],
    hard: ["생명의 보스 반지 상자", "신념의 연마석", "혼돈의 칠흑 장신구 상자", "환상의 에테르넬 방어구 상자", "황홀한 악몽", "황홀한 환상의 단편"],
  },
  bellona: {
    easy: ["백옥의 보스 반지 상자"],
    normal: ["백옥의 보스 반지 상자", "생명의 연마석", "혼돈의 칠흑 장신구 상자", "저주받은 원혼의 잔재"],
    hard: ["광기의 에테르넬 방어구 상자", "굶주리는 핏빛 원혼", "생명의 보스 반지 상자", "신념의 연마석", "혼돈의 칠흑 장신구 상자", "저주받은 원혼의 잔재"],
  },
  limbo: {
    normal: ["생명의 보스 반지 상자", "신념의 연마석", "혼돈의 칠흑 장신구 상자", "왜곡된 욕망의 결정"],
    hard: ["근원의 속삭임", "생명의 보스 반지 상자", "신념의 연마석", "욕망의 에테르넬 방어구 상자", "혼돈의 칠흑 장신구 상자", "왜곡된 욕망의 결정"],
    extreme: ["근원의 속삭임", "생명의 보스 반지 상자", "신념의 연마석", "욕망의 에테르넬 방어구 상자", "익셉셔널 해머 (포켓)", "혼돈의 칠흑 장신구 상자", "왜곡된 욕망의 결정"],
  },
  bardrix: {
    normal: ["생명의 보스 반지 상자", "신념의 연마석", "혼돈의 칠흑 장신구 상자", "영원한 충성의 흔적"],
    hard: ["맹세의 에테르넬 방어구 상자", "생명의 보스 반지 상자", "신념의 연마석", "죽음의 맹세", "혼돈의 칠흑 장신구 상자", "영원한 충성의 흔적"],
    extreme: ["맹세의 에테르넬 방어구 상자", "생명의 보스 반지 상자", "신념의 연마석", "익셉셔널 해머 (펜던트)", "죽음의 맹세", "혼돈의 칠흑 장신구 상자"],
  },
  jupiter: {
    normal: ["생명의 보스 반지 상자", "신념의 연마석", "혼돈의 칠흑 장신구 상자", "뒤틀린 갈망의 편린"],
    hard: ["갈망의 에테르넬 방어구 상자", "생명의 보스 반지 상자", "신념의 연마석", "오만의 원죄", "혼돈의 칠흑 장신구 상자", "뒤틀린 갈망의 편린"],
  },
};

// 시즌 보스의 공지는 지급 난이도를 구분하지 않아 보스별로만 안내한다.
const seasonDrops: Record<string, Record<string, number>> = {
  meirin: {
    "메이린의 칠흑 장신구 상자": 2832347,
    "메이린의 에테르넬 방어구 상자": 2832346,
    "운명의 에테르넬 방어구 상자": 2832345,
    "변화하는 운명의 파편": 2832344,
  },
  [HILDE_KEY]: {
    "힐데의 찬란한 칠흑 장신구 상자": 2834048,
    "힐데의 칠흑 장신구 상자": 2834047,
    "힐데의 에테르넬 방어구 상자": 2834049,
    "단절의 에테르넬 방어구 상자": 2834052,
    "단절된 인연의 흔적": 2834050,
  },
};

export type LootItem = { name: string; icon: string; difficulties: Difficulty[] };

export function bossLoot(key: string, difficulty?: Difficulty): LootItem[] {
  const season = seasonDrops[key];
  if (season) return Object.entries(season).map(([name, id]) => ({
    name, icon: apiUrl(`/season-loot/${id}.png`), difficulties: [],
  }));
  const items = new Map<string, LootItem>();
  const levels = drops[key];
  if (!levels) return [];
  for (const level of Object.keys(levels) as Difficulty[]) {
    if (difficulty && difficulty !== level) continue;
    for (const name of levels[level] ?? []) {
      const item = items.get(name);
      if (item) item.difficulties.push(level);
      else items.set(name, {
        name, difficulties: [level],
        icon: shared[name] ? `/boss-loot-icons/${shared[name]}.png`
          : `https://open.api.nexon.com/static/maplestory/item/icon/${nexon[name]}`,
      });
    }
  }
  return [...items.values()];
}
