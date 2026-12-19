"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { DIFFICULTY_LABEL, type Boss, type Difficulty } from "@/data/bosses";
import { bossLoot, type LootItem } from "@/data/boss-loot";
import styles from "./LootPreview.module.css";

const POSITIONS = { auto: "자동 배치", row: "행 위아래", bar: "하단 바" };
type Position = keyof typeof POSITIONS;
const storageKey = "scheduler-loot-position";
function savedPosition(): Position {
  try {
    const value = localStorage.getItem(storageKey);
    if (value === "row" || value === "bar") return value;
  } catch { /* 저장 공간을 사용할 수 없으면 기본 배치 */ }
  return "auto";
}

type Preview = { anchor: HTMLButtonElement; level?: Difficulty; boss: Boss; difficulty?: Difficulty; items: LootItem[] };

function LootList({ preview }: { preview: Preview }) {
  const { boss, difficulty, items } = preview;
  const combined = !difficulty && boss.levels.length > 1 && boss.cycle !== "season";
  const levelCount = new Set(items.flatMap(item => item.difficulties)).size;
  return <>
    <div className="sticky top-0 flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line bg-surface-2 px-3 py-2">
      <span className="font-bold">{boss.name}</span>
      {difficulty && <span className="text-xs font-semibold text-accent">{DIFFICULTY_LABEL[difficulty]}</span>}
      <span className="ml-auto text-xs font-semibold text-ink-muted">물욕템 {items.length}종</span>
    </div>
    {boss.cycle === "season" && <p className="px-4 pt-2 text-xs text-ink-muted">시즌 주요 보상 · 난이도별 획득 여부는 다를 수 있습니다.</p>}
    <ul className={styles.list}>
      {items.map(item => <li key={item.name}>
        <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-surface-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- 분배 사이트와 넥슨의 원본 픽셀 아이콘 */}
          <img src={item.icon} alt="" width={32} height={32} referrerPolicy="no-referrer"
            className="size-7 object-contain [image-rendering:pixelated]"
            onError={event => {
              const image = event.currentTarget;
              if (item.icon.startsWith("/boss-loot-icons/") && image.getAttribute("src") === item.icon) {
                image.src = "https://open.api.nexon.com/static/maplestory/item/icon/" + item.icon.split("/").pop()!.slice(0, -4);
              } else image.hidden = true;
            }} />
        </span>
        <span className={styles.description}>
          <span className="break-keep text-[13px] font-medium">{item.name}</span>
          {combined && <span className="break-keep text-[11px] font-semibold text-ink-muted">
            {item.difficulties.length === levelCount ? "전 난이도" : item.difficulties.map(level => DIFFICULTY_LABEL[level]).join(" · ")}
          </span>}
        </span>
      </li>)}
    </ul>
  </>;
}

/** 가격 열과 선택한 행을 피한다. 자동 배치는 넓은 화면에서 메뉴 아래 빈 공간을 쓴다. */
function placePreview(box: HTMLDivElement, anchor: HTMLButtonElement, mode: Position) {
  const rect = anchor.getBoundingClientRect();
  const sidebar = anchor.closest("main")?.querySelector("aside")?.getBoundingClientRect();
  const w = window.innerWidth, h = window.innerHeight;
  const margin = 10, gap = 8, top = 60;
  if (mode === "auto" && sidebar && sidebar.right < rect.left && h - sidebar.bottom >= 240) {
    box.dataset.layout = "side";
    Object.assign(box.style, {
      left: sidebar.left + "px", top: sidebar.bottom + gap + "px", width: sidebar.width + "px",
      maxHeight: h - sidebar.bottom - gap - margin + "px",
    });
    return;
  }
  const row = mode === "row";
  const group = anchor.closest(anchor.closest("th") ? "tbody" : "tr")?.getBoundingClientRect() ?? rect;
  const target = group.height < h * 0.4 ? group : rect;
  const above = target.top - top - gap, below = h - margin - target.bottom - gap;
  const width = Math.min(w - 2 * margin, row ? 364 : 940);
  const left = row ? Math.min(rect.left, w - width - margin) : (w - width) / 2;
  box.dataset.layout = row ? "row" : "bar";
  box.style.width = width + "px";
  box.style.left = Math.max(margin, left) + "px";
  box.style.maxHeight = Math.max(100, Math.min(h * 0.46, Math.max(above, below))) + "px";
  const useBottom = box.offsetHeight <= below || below >= above;
  const y = useBottom ? (row ? target.bottom + gap : h - margin - box.offsetHeight)
    : (row ? target.top - gap - box.offsetHeight : top);
  box.style.top = Math.max(margin, Math.min(y, h - margin - box.offsetHeight)) + "px";
}

export function useLootPreview() {
  const [mode, setMode] = useState<Position>(savedPosition);
  const [active, setActive] = useState<Preview | null>(null);
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const dismissed = useRef<HTMLButtonElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancel = () => clearTimeout(timer.current);
  const close = useCallback(() => { clearTimeout(timer.current); setActive(null); }, []);
  const leave = () => { cancel(); timer.current = setTimeout(() => setActive(null), 150); };

  useLayoutEffect(() => {
    const box = panel.current;
    if (!box || !active) return;
    const position = () => placePreview(box, active.anchor, mode);
    position();
    box.scrollTop = 0;
    const scroll = (event: Event) => {
      if (event.target instanceof Node && box.contains(event.target)) return;
      // 키보드 포커스나 스크롤로 새 버튼이 포인터 아래에 온 직후에는 위치만 갱신한다.
      const rect = active.anchor.getBoundingClientRect();
      if (rect.bottom > 0 && rect.top < window.innerHeight && active.anchor.matches(":hover, :focus-visible")) position();
      else close();
    };
    document.addEventListener("scroll", scroll, true);
    return () => document.removeEventListener("scroll", scroll, true);
  }, [active, close, mode]);

  useEffect(() => {
    if (!active) return;
    const outside = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && (panel.current?.contains(target) || active.anchor.contains(target))) return;
      close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { dismissed.current = active.anchor; close(); }
    };
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    window.addEventListener("resize", close);
    return () => {
      cancel();
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      window.removeEventListener("resize", close);
    };
  }, [active, close]);

  function trigger(boss: Boss, level?: Difficulty): ButtonHTMLAttributes<HTMLButtonElement> {
    const difficulty = boss.cycle === "season" ? undefined : level;
    const available = !boss.auto;
    const open = (anchor: HTMLButtonElement) => {
      cancel();
      if (!available || anchor === active?.anchor) return;
      const items = bossLoot(boss.key, difficulty);
      if (items.length) setActive({ boss, level, difficulty, anchor, items });
    };
    return {
      type: "button", disabled: !available,
      "aria-label": [boss.name, level && DIFFICULTY_LABEL[level], available && "물욕템"].filter(Boolean).join(" "),
      "aria-describedby": active?.boss.key === boss.key && active.level === level ? id : undefined,
      onPointerEnter: event => {
        dismissed.current = null;
        if (event.pointerType === "mouse") open(event.currentTarget);
      },
      onPointerMove: event => {
        if (event.pointerType === "mouse" && event.currentTarget !== dismissed.current && event.currentTarget !== active?.anchor) open(event.currentTarget);
      },
      onPointerLeave: event => { if (event.pointerType === "mouse") leave(); },
      onFocus: event => { if (event.currentTarget.matches(":focus-visible")) open(event.currentTarget); },
      onClick: event => {
        if (event.currentTarget === active?.anchor && event.detail > 0) { dismissed.current = active.anchor; close(); }
        else open(event.currentTarget);
      },
    };
  }

  const popup = active && createPortal(
    <div ref={panel} role="tooltip" id={id} onPointerEnter={cancel} onPointerLeave={event => { if (event.pointerType === "mouse") leave(); }}
      className="fixed z-[100] overflow-y-auto overscroll-contain rounded-xl border border-line-strong bg-surface-1 text-sm text-ink shadow-lg">
      <LootList preview={active} />
    </div>, document.body);
  const positionControl = <label className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
    물욕템 위치
    <select className="rounded-lg border border-line-strong bg-surface-1 px-2 py-1.5 text-ink" value={mode}
      onChange={event => {
        const next = event.currentTarget.value as Position;
        close();
        setMode(next);
        try { localStorage.setItem(storageKey, next); } catch { /* 현재 화면에만 적용 */ }
      }}>
      {Object.entries(POSITIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
  </label>;
  return { trigger, popup, positionControl };
}
