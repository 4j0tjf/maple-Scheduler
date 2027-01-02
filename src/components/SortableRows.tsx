"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** 줄에 붙일 것. handle은 줄 맨 앞에, style·className은 li에 넣는다. */
export type SortSlot = { handle: React.ReactNode; style?: React.CSSProperties; className: string };
type Drag = { keys: string; from: number; to: number; dy: number; height: number };
type Live = { keys: string; from: number; to: number; startY: number; y: number; boxes: { top: number; height: number }[]; frame: number };
/** 화면 위아래 끝에서 이만큼 안으로 끌면 저절로 스크롤한다(위 메뉴와 휴대폰 아래 탭을 피할 만큼). */
const EDGE = 110; const SPEED = 14;
const Grip = () => <svg aria-hidden viewBox="0 0 12 20" fill="currentColor" className="h-5 w-3">{[4, 10, 16].flatMap(y => [3, 9].map(x => <circle key={`${x}-${y}`} cx={x} cy={y} r={1.5} />))}</svg>;
// 휴대폰에서는 카드 안쪽 여백을 빌려 이름 칸이 좁아지지 않게 한다.
const slot = "-ml-3 -mr-2 w-6 shrink-0 sm:-ml-2";

/**
 * 손잡이를 끌어 순서를 바꾸는 목록. 마우스·터치는 끌고, 키보드는 손잡이에서 ↑↓로 옮긴다.
 * 끄는 동안에는 줄을 화면에서만 움직이고 놓을 때 onMove를 한 번 부른다. Esc를 누르거나 그사이 목록이 바뀌면 취소한다.
 */
export default function SortableRows<T>({ rows, keyOf, nameOf, enabled, onMove, render }: { rows: T[]; keyOf: (row: T) => string; nameOf: (row: T) => string; enabled: boolean; onMove: (from: number, to: number) => void; render: (row: T, slot: SortSlot) => React.ReactNode }) {
  const list = useRef<HTMLUListElement>(null); const live = useRef<Live | null>(null); const refocus = useRef<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null); const [said, setSaid] = useState("");
  const keys = rows.map(keyOf).join("|"); const active = drag?.keys === keys ? drag : null;
  useEffect(() => () => { if (live.current) cancelAnimationFrame(live.current.frame); live.current = null; }, []);
  // 키보드로 옮기면 줄이 다시 놓이면서 초점이 풀리므로 손잡이로 돌려준다.
  useLayoutEffect(() => {
    const key = refocus.current; refocus.current = null;
    if (key) [...list.current?.querySelectorAll<HTMLElement>("[data-sort-handle]") ?? []].find(item => item.dataset.sortHandle === key)?.focus();
  }, [keys]);

  function update() {
    const now = live.current; if (!now) return;
    const own = now.boxes[now.from]; const end = now.boxes[now.boxes.length - 1];
    const wanted = now.y + window.scrollY - now.startY; const dy = Math.min(end.top + end.height - own.top - own.height, Math.max(now.boxes[0].top - own.top, wanted));
    const middle = (box: Live["boxes"][number]) => box.top + box.height / 2; const top = own.top + dy;
    now.to = now.from + now.boxes.filter((box, index) => index > now.from && middle(box) < top + own.height).length - now.boxes.filter((box, index) => index < now.from && middle(box) > top).length;
    setDrag({ keys: now.keys, from: now.from, to: now.to, dy, height: own.height });
    return Math.sign(wanted - dy);
  }
  function tick() {
    const now = live.current; if (!now) return;
    // 목록 끝을 넘겨 끌 때는 더 스크롤하지 않는다.
    const beyond = update(); const direction = now.y < EDGE ? -1 : now.y > window.innerHeight - EDGE ? 1 : 0;
    if (direction && direction !== beyond) window.scrollBy({ top: direction * SPEED, behavior: "instant" });
    now.frame = requestAnimationFrame(tick);
  }
  function start(event: React.PointerEvent<HTMLButtonElement>, from: number) {
    if (event.button !== 0 || live.current || !list.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const boxes = [...list.current.children].map(item => { const box = item.getBoundingClientRect(); return { top: box.top + window.scrollY, height: box.height }; });
    live.current = { keys, from, to: from, startY: event.clientY + window.scrollY, y: event.clientY, boxes, frame: 0 };
    live.current.frame = requestAnimationFrame(tick);
  }
  function stop(commit: boolean) {
    const now = live.current; if (!now) return;
    update(); cancelAnimationFrame(now.frame); live.current = null; setDrag(null);
    if (commit && now.keys === keys && now.to !== now.from) move(now.from, now.to);
  }
  function move(from: number, to: number) { setSaid(`${nameOf(rows[from])}, ${rows.length}개 중 ${to + 1}번째`); onMove(from, to); }
  function onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === "Escape") { stop(false); return; }
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key]; if (!step || live.current) return;
    event.preventDefault(); const to = index + step; if (to < 0 || to >= rows.length) return;
    refocus.current = keyOf(rows[index]); move(index, to);
  }
  const shift = (index: number) => !active || index === active.from ? 0 : index > active.from && index <= active.to ? -active.height : index < active.from && index >= active.to ? active.height : 0;
  return <>
    <ul ref={list} className={active ? "select-none" : undefined}>{rows.map((row, index) => {
      const held = active?.from === index;
      return render(row, {
        className: held ? "relative z-10 rounded-lg bg-surface-1 shadow-lg" : active ? "transition-transform duration-150 motion-reduce:transition-none" : "",
        style: active ? { transform: `translateY(${held ? active.dy : shift(index)}px)` } : undefined,
        handle: !enabled ? null : rows.length < 2 ? <span aria-hidden className={slot} />
          : <button type="button" data-sort-handle={keyOf(row)} aria-label={`${nameOf(row)} 순서 바꾸기. 위아래 화살표로 옮깁니다.`} title="끌어서 순서 바꾸기"
            className={`${slot} grid h-11 touch-none place-items-center rounded-md text-ink-faint hover:text-ink focus-visible:outline-2 focus-visible:outline-accent ${held ? "cursor-grabbing text-ink" : "cursor-grab"}`}
            onPointerDown={event => start(event, index)} onPointerMove={event => { if (live.current) live.current.y = event.clientY; }}
            onPointerUp={() => stop(true)} onPointerCancel={() => stop(false)} onLostPointerCapture={() => stop(false)} onKeyDown={event => onKeyDown(event, index)}><Grip /></button>,
      });
    })}</ul>
    <p role="status" className="sr-only">{said}</p>
  </>;
}
