"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, errorText, type Account, type CharacterView } from "@/services/client";
import AuthCard from "./AuthCard";
import BossPanel, { type BossPanelHandle } from "./BossPanel";
import CrystalPanel from "./CrystalPanel";
import HuntingDashboard from "./HuntingDashboard";
import NexonKey from "./NexonKey";
import PasswordChange from "./PasswordChange";
import ProfitPanel from "./ProfitPanel";
import { card, smallButton } from "./ui";

/**
 * 왼쪽 탭. 주소 끝(#bosses 등)으로 바로 열 수 있다.
 * 사냥 기록은 한 번 열면 숨기기만 해서 다른 탭을 보는 동안에도 화면 스캔·기록이 계속된다.
 */
const TABS = [
  { key: "bosses", label: "주간 보스", login: true, icon: "M4 20h16M6 20V9l6-5 6 5v11M10 20v-5h4v5" },
  { key: "crystals", label: "결정석 가격", login: false, icon: "M12 3 4 9l8 12 8-12-8-6ZM4 9h16M9 9l3 12 3-12" },
  { key: "hunting", label: "사냥 기록", login: true, icon: "M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM12 9v4l2.5 2.5M9 2h6" },
  { key: "profit", label: "사냥 수익", login: true, icon: "M4 20V10M10 20V4M16 20v-7M22 20H2" },
] as const;
const menuItem = "flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm font-medium hover:bg-surface-3 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-accent";
type Tab = (typeof TABS)[number]["key"];
const tabOf = (hash: string): Tab => {
  const key = hash.replace(/^#/, "").split("-")[0];
  return (TABS.find(tab => tab.key === key)?.key ?? "bosses") as Tab;
};

export default function SchedulerApp() {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [characters, setCharacters] = useState<CharacterView[]>([]); const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("bosses"); const [huntOpened, setHuntOpened] = useState(false); const [scanning, setScanning] = useState(false);
  // 계정 메뉴에서 연 설정(비밀번호 변경·넥슨 API 키). 넥슨 키를 바꾸면 nexonVersion을 올려 주간 보스를 다시 받는다.
  const [panel, setPanel] = useState<"password" | "nexon" | null>(null); const [notice, setNotice] = useState("");
  const [nexonVersion, setNexonVersion] = useState(0);
  // 휴대폰의 ⋮ 메뉴. 넓은 화면에서는 같은 버튼이 왼쪽과 화면 위에 늘 보인다.
  const [menu, setMenu] = useState(false); const menuBox = useRef<HTMLDivElement>(null); const bossPanel = useRef<BossPanelHandle>(null);

  const loadCharacters = useCallback(async () => {
    try { setCharacters((await api<{ characters: CharacterView[] }>("/api/characters")).characters); setError(""); }
    catch (failure) { if (failure instanceof ApiError && failure.status === 401) setAccount(null); else setError(errorText(failure, "캐릭터 목록을 불러오지 못했습니다.")); }
  }, []);
  useEffect(() => {
    const read = () => { const next = tabOf(window.location.hash); setTab(next); if (next === "hunting") setHuntOpened(true); };
    read(); window.addEventListener("hashchange", read);
    api<{ account: Account | null }>("/api/session").then(data => { setAccount(data.account); if (data.account) void loadCharacters(); })
      .catch(failure => { setAccount(null); setError(errorText(failure, "계정 저장소에 연결할 수 없습니다.")); });
    return () => window.removeEventListener("hashchange", read);
  }, [loadCharacters]);

  useEffect(() => {
    if (!menu) return;
    const close = (event: PointerEvent) => { if (!menuBox.current?.contains(event.target as Node)) setMenu(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setMenu(false); };
    document.addEventListener("pointerdown", close); document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", escape); };
  }, [menu]);

  function choose(next: Tab) {
    if (next !== tab) window.scrollTo(0, 0); // 휴대폰에서는 아래로 내린 채 탭을 바꾸므로 새 탭을 위에서부터 보인다.
    setTab(next); setMenu(false); if (next === "hunting") setHuntOpened(true);
    try { window.history.replaceState(null, "", `#${next}`); } catch { /* 주소만 그대로 */ }
  }
  function login(next: Account) { setAccount(next); setCharacters([]); void loadCharacters(); }
  async function logout() {
    if (scanning) return;
    await api("/api/session", null, { method: "DELETE" }).catch(() => {});
    setAccount(null); setCharacters([]); setHuntOpened(false); setPanel(null); setNotice("");
  }
  const unauthorized = useCallback(() => setAccount(null), []);
  const nexonChanged = useCallback(() => { setNexonVersion(version => version + 1); void loadCharacters(); }, [loadCharacters]);
  const togglePanel = (next: "password" | "nexon") => { setPanel(panel === next ? null : next); setNotice(""); };
  const updateCharacter = useCallback((id: string, patch: Partial<CharacterView>) => {
    setCharacters(list => {
      const index = list.findIndex(row => row.id === id); if (index < 0) return list;
      const merged = { ...list[index], ...patch };
      if ((Object.keys(patch) as (keyof CharacterView)[]).every(key => list[index][key] === merged[key])) return list;
      const next = [...list]; next[index] = merged; return next;
    });
  }, []);
  const reorder = useCallback((ids: string[]) => setCharacters(list => {
    const place = new Map(ids.map((id, index) => [id, index]));
    return [...list].sort((a, b) => (place.get(a.id) ?? list.length) - (place.get(b.id) ?? list.length));
  }), []);
  const onScanning = useCallback((running: boolean) => setScanning(running), []);
  const current = TABS.find(item => item.key === tab)!;
  const loggedIn = !!account;

  return <main className="mx-auto w-full min-w-0 max-w-[1500px] px-4 pb-24 pt-4 max-lg:relative sm:px-6 sm:pt-6 lg:px-8 lg:pb-12">
    <div className="grid items-start lg:gap-6 lg:grid-cols-[208px_minmax(0,1fr)]">
      {/* 넓은 화면: 왼쪽 세로 탭과 계정 버튼. 좁은 화면: 화면 아래 탭 막대와 오른쪽 위 ⋮ 메뉴. */}
      <aside className="min-w-0 lg:sticky lg:top-[67px]">
        <div className="max-lg:hidden">
          <p className="text-lg font-bold tracking-tight">스케줄러</p>
          {account && <div className="mt-2 min-w-0">
            <p className="truncate text-xs text-ink-muted" title="로그인한 아이디">{account.username}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <button className={`${smallButton} shrink-0`} aria-expanded={panel === "nexon"} onClick={() => togglePanel("nexon")}>넥슨 API 키</button>
              <button className={`${smallButton} shrink-0`} aria-expanded={panel === "password"} onClick={() => togglePanel("password")}>비밀번호 변경</button>
              <button className={`${smallButton} shrink-0`} disabled={scanning} title={scanning ? "스캔을 중지한 뒤 로그아웃하세요." : undefined} onClick={() => void logout()}>로그아웃</button>
            </div>
          </div>}
        </div>
        {account && <div ref={menuBox} className="absolute right-1.5 top-3 z-[25] sm:right-3.5 sm:top-6 lg:hidden">
          <button type="button" aria-label="계정·캐릭터 메뉴" aria-expanded={menu} aria-controls="account-menu" onClick={() => setMenu(!menu)}
            className="ml-auto grid size-11 place-items-center rounded-lg text-ink-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">
            <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" className="size-5"><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></svg>
          </button>
          {menu && <div id="account-menu" className="mr-2.5 w-52 rounded-xl border border-line-strong bg-surface-1 p-1.5 shadow-lg">
            <p className="truncate px-3 py-1.5 text-xs text-ink-muted">{account.username}</p>
            {tab === "bosses" && <div className="border-b border-line pb-1 sm:hidden">
              <button type="button" className={menuItem} disabled={!characters.length} onClick={() => { setMenu(false); bossPanel.current?.refresh(); }}>넥슨 새로고침</button>
              <button type="button" className={menuItem} onClick={() => { setMenu(false); bossPanel.current?.register(); }}>캐릭터 등록</button>
            </div>}
            <button type="button" className={menuItem} onClick={() => { setMenu(false); togglePanel("nexon"); }}>넥슨 API 키</button>
            <button type="button" className={menuItem} onClick={() => { setMenu(false); togglePanel("password"); }}>비밀번호 변경</button>
            <button type="button" className={menuItem} disabled={scanning} title={scanning ? "스캔을 중지한 뒤 로그아웃하세요." : undefined} onClick={() => { setMenu(false); void logout(); }}>로그아웃</button>
          </div>}
        </div>}
        <div className="max-lg:pr-12 max-lg:[&:not(:empty)]:mb-4">
        {account && panel === "password" && <PasswordChange onClose={changed => { setPanel(null); if (changed) setNotice("비밀번호를 바꿨습니다. 다른 기기에서는 새 비밀번호로 다시 로그인하세요."); }} />}
        {account && panel === "nexon" && <NexonKey onChanged={nexonChanged} onClose={() => setPanel(null)} onUnauthorized={unauthorized} />}
        {notice && <p role="status" className="mt-2 text-xs text-success">{notice}</p>}
        </div>
        <nav aria-label="스케줄러 메뉴" className="max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:border-t max-lg:border-line max-lg:bg-surface-1 max-lg:pb-[env(safe-area-inset-bottom)] lg:mt-5">
          <ul role="tablist" className="flex lg:flex-col lg:gap-1">
            {TABS.map(item => <li key={item.key} role="presentation" className="min-w-0 max-lg:flex-1">
              <button type="button" role="tab" id={`tab-${item.key}`} aria-selected={tab === item.key} aria-controls={`panel-${item.key}`} onClick={() => choose(item.key)}
                onKeyDown={event => {
                  const move = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]; if (!move) return;
                  event.preventDefault(); const index = TABS.findIndex(entry => entry.key === tab);
                  const next = TABS[(index + move + TABS.length) % TABS.length].key; choose(next); document.getElementById(`tab-${next}`)?.focus();
                }}
                tabIndex={tab === item.key ? 0 : -1}
                className={`flex w-full items-center whitespace-nowrap font-semibold max-lg:min-h-14 max-lg:flex-col max-lg:justify-center max-lg:gap-0.5 max-lg:text-xs lg:gap-2.5 lg:rounded-xl lg:px-3 lg:py-2.5 lg:text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${tab === item.key
                  ? "text-accent lg:bg-accent/10 lg:ring-1 lg:ring-accent/30" : "text-ink-muted hover:text-ink lg:hover:bg-surface-1"}`}>
                <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-[18px] shrink-0"><path d={item.icon} /></svg>
                {item.label}
                {item.key === "hunting" && scanning && <span aria-label="스캔 중" className="inline-block size-2 animate-pulse rounded-full bg-accent max-lg:absolute max-lg:mb-7 max-lg:ml-8 lg:ml-auto" />}
              </button>
            </li>)}
          </ul>
        </nav>
        {loggedIn && <p className="mt-4 hidden text-xs leading-relaxed text-ink-faint lg:block">캐릭터 {characters.length}명 등록<br />Data based on NEXON Open API</p>}
      </aside>

      <div className="min-w-0">
        {error && <p role="alert" className="mb-4 text-sm text-warning">{error}</p>}
        {account === undefined ? <section className={`${card} text-center text-sm text-ink-muted`}>불러오는 중…</section> : <>
          {current.login && !loggedIn && <div role="tabpanel" aria-labelledby={`tab-${tab}`} className="space-y-6">
            <header>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{current.label}</h1>
              <p className="mt-1 text-sm text-ink-muted">로그인하면 등록한 캐릭터별 주간 보스·사냥 기록·수익을 볼 수 있습니다. 결정석 가격은 로그인 없이 볼 수 있습니다.</p>
            </header>
            <AuthCard onLogin={login} />
          </div>}
          {loggedIn && <div id="panel-bosses" role="tabpanel" aria-labelledby="tab-bosses" hidden={tab !== "bosses"}>
            {tab === "bosses" && <BossPanel ref={bossPanel} characters={characters} onReorder={reorder} nexonVersion={nexonVersion} onCharactersChanged={() => void loadCharacters()} onCharacterUpdated={updateCharacter}
              onUnauthorized={unauthorized} onNexonKeyChanged={nexonChanged} />}
          </div>}
          <div id="panel-crystals" role="tabpanel" aria-labelledby="tab-crystals" hidden={tab !== "crystals"}>{tab === "crystals" && <CrystalPanel />}</div>
          {loggedIn && huntOpened && <div id="panel-hunting" role="tabpanel" aria-labelledby="tab-hunting" hidden={tab !== "hunting"}>
            <HuntingDashboard characters={characters} onUnauthorized={unauthorized} onRunning={onScanning} onCharactersChanged={() => void loadCharacters()} />
          </div>}
          {loggedIn && <div id="panel-profit" role="tabpanel" aria-labelledby="tab-profit" hidden={tab !== "profit"}>
            <ProfitPanel active={tab === "profit"} onUnauthorized={unauthorized} />
          </div>}
        </>}
      </div>
    </div>
  </main>;
}
