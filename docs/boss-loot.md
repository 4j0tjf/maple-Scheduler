# 결정석 가격표의 물욕템

보스 초상화나 이름 위에 마우스를 올리면 난이도별 주요 보상을 한 번씩 보여 준다. 난이도 배지에서는 해당 난이도로 좁힌다. 터치와 키보드 포커스로도 열 수 있다. Esc를 누르거나 바깥을 탭하면 닫힌다.

## 자료와 갱신

림보와 발드릭스의 익스트림 보상은 분배 목록에 있으므로 보스 전체 목록에 포함한다. 가격표에 없는 난이도의 판매가는 추가하지 않는다.

목록은 주요 장비와 상자, 보스 고유 보상을 선별한 자료다. 확률, 일반 소모품, 확정 지급 여부와 상자 내용물은 표시하지 않는다. 입력 데이터는 src/data/boss-loot.ts에 있으며 보스 키와 난이도는 src/data/bosses.ts를 따른다.

- 분배 화면의 11개 보스는 maple-market에 설치된 maple-boss-loot/public/rewards.json의 bosses와 icons를 기준으로 등록했다. 분배 목록 변경 시 해당 난이도의 drops와 shared를 갱신한다. 이미지는 같은 도메인의 /boss-loot-icons/ 경로에서 공유한다.
- 분배 화면이 다루지 않는 보스·난이도는 [난이도별 보상표](https://maple-info.com/bosses/rewards)와 시세 사이트 아이템 목록을 참고했다. nexon에 넥슨 아이콘 코드를 등록한다.
- [메이린](https://maplestory.nexon.com/News/Update/805)과 [힐데](https://maplestory.nexon.com/News/Update/819)는 공지의 주요 시즌 아이템만 모아 보여 준다. 난이도별 지급 내역을 단정하지 않는다. seasonDrops의 번호는 아이템 ID다. public/season-loot의 PNG는 설치본 Item/Consume/_Canvas/0283.img의 info/iconRaw와 Character/Android/_Canvas/01662358.img의 info/icon에서 추출했다. 게임 이미지 저작권은 NEXON에 있다.
- 신규 자동 감지 보스에는 목록을 임의로 붙이지 않는다. 정식 등록 뒤 npm test로 각 난이도의 항목, 아이콘 경로, 중복 여부를 검사한다.
