"use client";

import { DIFFICULTY_LABEL, type Boss } from "@/data/bosses";
import type { LootItem } from "@/data/boss-loot";
import LootIcon from "./LootIcon";

/** 난이도 한 줄의 물욕템 아이콘. 마우스를 올리면 바로 위에 이름을 띄운다. 이름은 화면 낭독기에도 읽힌다. */
export function LootRow({ items }: { items: LootItem[] }) {
  if (!items.length) return null;
  return <ul className="flex gap-1">{items.map(item => <li key={item.name} className="group/loot relative">
    <LootIcon icon={item.icon} /><span className="sr-only">{item.name}</span>
    <span aria-hidden className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1 hidden -translate-x-1/2 rounded-lg bg-ink px-2 py-1 text-xs font-semibold text-surface-1 shadow-lg group-hover/loot:block">{item.name}</span>
  </li>)}</ul>;
}

/** 보스 행 아래에 펼치는 이름 목록. 표가 가로로 넘쳐도(@container) 보이는 폭에 맞추고 왼쪽에 붙어 있는다. */
export function LootDetails({ boss, items }: { boss: Boss; items: LootItem[] }) {
  const levelCount = new Set(items.flatMap(item => item.difficulties)).size;
  return <div className="sticky left-0 w-[100cqw] pb-3"><div className="whitespace-normal rounded-xl border border-line bg-surface-2 px-3 py-2">
    <p className="pb-1 text-xs font-semibold text-ink-muted">물욕템 {items.length}종{boss.cycle === "season" && " · 시즌 주요 보상이며 난이도별 획득 여부는 다를 수 있습니다."}</p>
    <ul className="grid gap-x-4 sm:grid-cols-2 xl:grid-cols-3">{items.map(item => <li key={item.name} className="flex min-w-0 items-center gap-2 py-1">
      <LootIcon icon={item.icon} />
      <span className="min-w-0 break-keep text-[13px] font-medium leading-snug">{item.name}
        {item.difficulties.length > 0 && boss.levels.length > 1 && <span className="block text-[11px] font-semibold text-ink-muted">
          {item.difficulties.length === levelCount ? "전 난이도" : item.difficulties.map(level => DIFFICULTY_LABEL[level]).join(" · ")}</span>}
      </span>
    </li>)}</ul>
  </div></div>;
}
