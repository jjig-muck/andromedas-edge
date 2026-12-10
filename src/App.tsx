import { useEffect, useRef, useState } from 'react';
import { GalaxyBoard2D } from './components/GalaxyBoard2D';
import { GameStage3D } from './components/GameStage3D';
import { InteractionOverlay } from './components/InteractionOverlay';
import { RulebookModal } from './components/RulebookModal';
import { TRACK_TIERS } from './data/board';
import { TACTICS_CARDS } from './data/cards';
import {
  FACTION_ORDER,
  FACTIONS,
  RESOURCE_META,
  TRACK_META,
  TRACK_ORDER,
} from './data/factions';
import { SHIPS, SHIP_ORDER } from './data/ships';
import {
  activateModuleOnReturn,
  activateWolfHowlInCombat,
  buildDevelopmentOnPlanet,
  buyStationModule,
  cancelPendingInteraction,
  confirmEventResolution,
  createInitialGameState,
  finishBuyingModules,
  finishCombatResolution,
  finishReturnToStation,
  getBuildablePlanetIds,
  launchShipToRegion,
  openLaunchShipPicker,
  playAnytimeTacticsCard,
  playTacticsCardInCombat,
  resolveShipyardAction,
  rollCombatDice,
  startReturnToStation,
} from './engine/gameEngine';
import { getReachableLaunchRegions } from './engine/hex';
import type {
  FactionId,
  GameMode,
  GameState,
  ResourceType,
  ShipType,
  UnityDifficulty,
} from './types/game';
import {
  extractGalaxyVfxBurst,
  type GalaxyVfxBurst,
} from './utils/galaxyEffects';

type MobileTab = 'map' | 'station' | 'cards';

export function App() {
  // 초기 설정 상태
  const [playMode, setPlayMode] = useState<GameMode>('solo');
  const [faction1, setFaction1] = useState<FactionId>('arkanoan');
  const [faction2, setFaction2] = useState<FactionId>('wolfguardian');
  const [unityDifficulty, setUnityDifficulty] = useState<UnityDifficulty>('normal');
  const [targetVp, setTargetVp] = useState<50 | 60 | 70>(50);
  const [viewLayout, setViewLayout] = useState<'stage3d' | 'classic2d'>('stage3d');
  const [inSetupScreen, setInSetupScreen] = useState(true);

  const [state, setState] = useState<GameState>(() =>
    createInitialGameState({
      mode: 'solo',
      faction1: 'arkanoan',
      faction2: 'wolfguardian',
      unityDifficulty: 'normal',
      targetVp: 50,
    })
  );
  const stateRef = useRef<GameState>(state);
  const vfxCounterRef = useRef<number>(0);
  const [vfxBurst, setVfxBurst] = useState<GalaxyVfxBurst | null>(null);
  const [history, setHistory] = useState<GameState[]>([]);
  const [selectedRegionId, setSelectedRegionId] = useState<number | null>(null);
  const [useCruiserJump, setUseCruiserJump] = useState(false);
  const [showRulebook, setShowRulebook] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>('map');
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 900 : false
  );

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const onResize = () => setIsMobileViewport(window.innerWidth <= 900);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const commitState = (updater: (prev: GameState) => GameState) => {
    const prev = stateRef.current;
    const next = updater(prev);
    if (next === prev) return;
    stateRef.current = next;
    setState(next);
    setHistory((h) => [...h.slice(-29), prev]);

    if (next.pendingInteraction?.type === 'resolve_combat') {
      setMobileTab('map');
    }

    const burst = extractGalaxyVfxBurst(prev, next, vfxCounterRef.current + 1);
    if (burst) {
      vfxCounterRef.current += 1;
      setVfxBurst(burst);
    }
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    stateRef.current = prev;
    setState(prev);
    setVfxBurst(null);
  };

  const startNewGame = () => {
    const init = createInitialGameState({
      mode: playMode,
      faction1,
      faction2: faction2 === faction1 ? 'wolfguardian' : faction2,
      unityDifficulty,
      targetVp,
    });
    stateRef.current = init;
    setState(init);
    setHistory([]);
    setSelectedRegionId(null);
    setUseCruiserJump(false);
    setVfxBurst(null);
    setMobileTab('map');
    setInSetupScreen(false);
  };

  const handleSelectRegion = (regionId: number) => {
    setSelectedRegionId(regionId);
    const cur = stateRef.current;
    if (cur.pendingInteraction) return;
    if (cur.phase !== 'player_turn' && cur.phase !== 'final_round') return;

    const p = cur.players[cur.activePlayerIndex];
    const hasShipInBay = p.ships.some((s) => s.location === 'bay');
    if (hasShipInBay) {
      commitState((s) => openLaunchShipPicker(s, regionId));
    }
  };

  const handleOpenBuildDevPicker = () => {
    commitState((s) => {
      const candidates = getBuildablePlanetIds(s, s.activePlayerIndex);
      if (candidates.length === 0) return s;
      return {
        ...s,
        pendingInteraction: {
          type: 'build_development',
          playerIndex: s.activePlayerIndex,
          candidateRegionIds: candidates,
        },
      };
    });
  };

  // ================= 초기 셋업 화면 =================
  if (inSetupScreen) {
    return (
      <div className="setup-container">
        <div className="setup-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h1 style={{ margin: 0, fontSize: '22px', color: '#38bdf8' }}>
                🌌 안드로메다의 엣지 (Andromeda&apos;s Edge)
              </h1>
              <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#cbd5e1' }}>
                기본판 비대칭 8대 진영 · 4종 우주선 · 5종 우주괴물 · 5대 진척 트랙 · 유니티(Unity) 솔로 오토마 지원
              </p>
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {!isMobileViewport && (
                <button
                  onClick={() =>
                    setViewLayout((v) => (v === 'stage3d' ? 'classic2d' : 'stage3d'))
                  }
                  className="hud-icon-btn"
                  style={{
                    background: viewLayout === 'stage3d' ? 'rgba(14, 116, 144, 0.42)' : undefined,
                    borderColor: viewLayout === 'stage3d' ? '#38bdf8' : undefined,
                  }}
                >
                  {viewLayout === 'stage3d' ? '🎲 3D 우주 디오라마' : '📋 클래식 2D'}
                </button>
              )}
              <button onClick={() => setShowRulebook(true)} className="hud-icon-btn">
                📖 핵심 규칙 1분 요약
              </button>
            </div>
          </div>

          {/* 1. 플레이 모드 & 목표 점수 */}
          <h2 className="setup-sec-title">1. 모드 및 목표 설정</h2>
          <div className="mode-switch-grid">
            <button
              onClick={() => setPlayMode('solo')}
              className={`mode-btn ${playMode === 'solo' ? 'active' : ''}`}
            >
              <strong style={{ color: '#fde047', fontSize: '14px' }}>
                🤖 솔로 모드 (유니티 AI 대전)
              </strong>
              <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '3px' }}>
                공식 확장 솔로 오토마 &apos;유니티(Unity)&apos;와 구역 점령·트랙 경쟁을 펼칩니다.
              </div>
            </button>
            <button
              onClick={() => setPlayMode('hotseat2p')}
              className={`mode-btn ${playMode === 'hotseat2p' ? 'active' : ''}`}
            >
              <strong style={{ color: '#7dd3fc', fontSize: '14px' }}>
                👥 2인 핫시트 대전
              </strong>
              <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '3px' }}>
                한 화면에서 번갈아 함대를 지휘하며 은하 변방을 정복합니다.
              </div>
            </button>
          </div>

          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '12px', alignItems: 'center' }}>
            <div className="setup-inline-group">
              <span className="setup-inline-label">목표 승점:</span>
              {([50, 60, 70] as const).map((vp) => (
                <button
                  key={vp}
                  onClick={() => setTargetVp(vp)}
                  className={`choice-btn ${targetVp === vp ? 'active' : ''}`}
                >
                  {vp}점 {vp === 50 ? '(단축)' : vp === 60 ? '(표준)' : '(장기)'}
                </button>
              ))}
            </div>

            {playMode === 'solo' && (
              <div className="setup-inline-group">
                <span className="setup-inline-label">유니티 난이도:</span>
                {(
                  [
                    { id: 'easy', label: '쉬움' },
                    { id: 'normal', label: '보통' },
                    { id: 'hard', label: '어려움' },
                  ] as const
                ).map((d) => (
                  <button
                    key={d.id}
                    onClick={() => setUnityDifficulty(d.id)}
                    className={`choice-btn ${unityDifficulty === d.id ? 'active' : ''}`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 2. 비대칭 진영 선택 */}
          <h2 className="setup-sec-title">2. 내 진영 선택 (비대칭 8종)</h2>
          <div className="spirits-setup-grid">
            {FACTION_ORDER.map((fid) => {
              const f = FACTIONS[fid];
              const active = faction1 === fid;
              return (
                <button
                  key={fid}
                  onClick={() => setFaction1(fid)}
                  className={`mode-btn ${active ? 'active' : ''}`}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                    <strong style={{ color: f.themeColor, fontSize: '13.5px' }}>
                      {f.name}
                    </strong>
                    <span className="rank-chip">Rank {f.rank}</span>
                  </div>
                  <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '2px' }}>
                    {f.englishName}
                  </div>
                  <div style={{ fontSize: '11.5px', color: '#e2e8f0', marginTop: '5px', lineHeight: 1.4 }}>
                    {f.summary}
                  </div>
                  <div style={{ fontSize: '11px', color: '#fde68a', marginTop: '5px' }}>
                    ✦ {f.abilityTitle}: {f.upgradeTitle}
                  </div>
                </button>
              );
            })}
          </div>

          {playMode === 'hotseat2p' && (
            <>
              <h2 className="setup-sec-title">3. 플레이어 2 진영 선택</h2>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {FACTION_ORDER.filter((fid) => fid !== faction1).map((fid) => (
                  <button
                    key={fid}
                    onClick={() => setFaction2(fid)}
                    className={`choice-btn ${faction2 === fid ? 'active' : ''}`}
                  >
                    {FACTIONS[fid].name}
                  </button>
                ))}
              </div>
            </>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '18px' }}>
            <button
              onClick={startNewGame}
              className="action-primary-btn btn-sky"
              style={{ padding: '12px 26px', fontSize: '15px' }}
            >
              성계 출격 시작하기 →
            </button>
          </div>
        </div>
        {showRulebook && <RulebookModal onClose={() => setShowRulebook(false)} />}
      </div>
    );
  }

  // ================= 데스크톱 3D 스테이지 =================
  if (!isMobileViewport && viewLayout === 'stage3d') {
    return (
      <>
        <GameStage3D
          state={state}
          selectedRegionId={selectedRegionId}
          vfxBurst={vfxBurst}
          canUndo={history.length > 0}
          useCruiserJump={useCruiserJump}
          onToggleCruiserJump={setUseCruiserJump}
          onSelectRegion={handleSelectRegion}
          onUndo={handleUndo}
          onOpenRulebook={() => setShowRulebook(true)}
          onOpenSetup={() => setInSetupScreen(true)}
          onSwitchToClassic2D={() => setViewLayout('classic2d')}
          onLaunchShip={(rid, st: ShipType) =>
            commitState((s) => launchShipToRegion(s, rid, st, st === 'cruiser' && useCruiserJump))
          }
          onCancelInteraction={() => commitState(cancelPendingInteraction)}
          onShipyardAction={(act, st) =>
            commitState((s) => resolveShipyardAction(s, act, st))
          }
          onBuyModule={(mid) => commitState((s) => buyStationModule(s, mid))}
          onFinishBuyModules={() => commitState(finishBuyingModules)}
          onBuildDevelopment={(rid) =>
            commitState((s) => buildDevelopmentOnPlanet(s, rid))
          }
          onOpenBuildDevPicker={handleOpenBuildDevPicker}
          onPlayCombatTactics={(cid) =>
            commitState((s) => playTacticsCardInCombat(s, cid))
          }
          onPlayAnytimeTactics={(cid) =>
            commitState((s) => playAnytimeTacticsCard(s, cid))
          }
          onActivateWolfHowl={(cid) =>
            commitState((s) => activateWolfHowlInCombat(s, cid))
          }
          onRollCombat={() => commitState((s) => rollCombatDice(s))}
          onFinishCombat={() => commitState(finishCombatResolution)}
          onStartReturn={() => commitState(startReturnToStation)}
          onActivateModuleOnReturn={(mid) =>
            commitState((s) => activateModuleOnReturn(s, mid))
          }
          onFinishReturn={() => commitState(finishReturnToStation)}
          onConfirmEvent={() => commitState(confirmEventResolution)}
        />
        {showRulebook && <RulebookModal onClose={() => setShowRulebook(false)} />}
      </>
    );
  }

  // ================= 클래식 2D & 모바일 3탭 화면 =================
  const player = state.players[state.activePlayerIndex];
  const faction = FACTIONS[player.factionId];
  const bayCount = player.ships.filter((s) => s.location === 'bay').length;
  const repairCount = player.ships.filter((s) => s.location === 'repair').length;
  const buildableIds = getBuildablePlanetIds(state, state.activePlayerIndex);

  const reachableIds = !state.pendingInteraction
    ? Array.from(
        new Set(
          SHIP_ORDER.flatMap((st) => {
            const hasInBay = player.ships.some(
              (s) => s.location === 'bay' && s.type === st
            );
            if (!hasInBay) return [];
            return getReachableLaunchRegions(
              state,
              state.activePlayerIndex,
              st,
              st === 'cruiser' && useCruiserJump
            );
          })
        )
      )
    : [];

  return (
    <div className="app-shell">
      <header className="top-hud">
        <div className="hud-row-main">
          <div className="hud-title-group">
            <strong style={{ color: '#38bdf8', fontSize: '15px' }}>
              🌌 {state.round}R
            </strong>
            <span className="status-chip chip-fear">🏆 목표 {state.targetVp}</span>
            <span className="status-chip">
              🌠 사건 {state.eventTrackPos}/{state.eventTrackMax}
            </span>
          </div>
          <div className="hud-actions">
            {!isMobileViewport && (
              <button
                onClick={() => setViewLayout('stage3d')}
                className="hud-icon-btn"
                style={{ borderColor: '#38bdf8', color: '#7dd3fc' }}
              >
                🎲 3D 우주
              </button>
            )}
            <button disabled={!history.length} onClick={handleUndo} className="hud-icon-btn">
              ↩️
            </button>
            <button onClick={() => setShowRulebook(true)} className="hud-icon-btn">
              📖
            </button>
            <button onClick={() => setInSetupScreen(true)} className="hud-icon-btn">
              🔄
            </button>
          </div>
        </div>

        <div className="hud-chip-strip">
          <span className="status-chip" style={{ borderColor: faction.themeColor }}>
            🚀 {faction.name}: <strong style={{ color: '#fde047' }}>{player.vp} VP</strong>
          </span>
          {state.unity.enabled && (
            <span className="status-chip chip-danger">
              🤖 유니티: {state.unity.vp} VP (휠{state.unity.commandWheelPos + 1})
            </span>
          )}
          {(Object.keys(RESOURCE_META) as ResourceType[]).map((rk) => (
            <span key={rk} className="status-chip">
              {RESOURCE_META[rk].emoji} {player.resources[rk]}
            </span>
          ))}
        </div>
      </header>

      {state.phase === 'game_over' && (
        <div
          className={`game-over-banner ${
            state.gameResult.status === 'victory' ? 'victory' : 'defeat'
          }`}
        >
          <div>
            <div style={{ fontSize: '17px', fontWeight: 800 }}>
              {state.gameResult.status === 'victory'
                ? `🏆 승리! (${state.gameResult.winnerName})`
                : `🤖 ${state.gameResult.winnerName} 승리`}
            </div>
            <div style={{ fontSize: '13px', color: '#f1f5f9', marginTop: '3px' }}>
              {state.gameResult.reason}
            </div>
          </div>
          <button onClick={() => setInSetupScreen(true)} className="action-primary-btn btn-sky">
            새 게임
          </button>
        </div>
      )}

      {state.phase !== 'game_over' && !state.pendingInteraction && (
        <section className="action-banner">
          <div className="action-banner-top">
            <div className="action-banner-text">
              <div className="action-banner-title">
                {player.name} 차례 (대기 우주선 {bayCount}척)
              </div>
              <div className="action-banner-desc">
                {bayCount > 0
                  ? '성계 헥스를 눌러 우주선을 출격시키거나 정거장 귀환으로 모듈을 가동하세요.'
                  : '격납고가 비었습니다. [정거장 귀환] 버튼을 눌러 함선을 회수하세요!'}
              </div>
            </div>
            <div className="action-banner-cta" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {buildableIds.length > 0 && (
                <button onClick={handleOpenBuildDevPicker} className="action-primary-btn btn-amber">
                  🏗️ 개발 건설 ({buildableIds.length})
                </button>
              )}
              <button
                onClick={() => commitState(startReturnToStation)}
                className={`action-primary-btn ${bayCount === 0 ? 'btn-green' : 'btn-sky'}`}
              >
                🔋 정거장 귀환
              </button>
            </div>
          </div>
        </section>
      )}

      <InteractionOverlay
        state={state}
        useCruiserJump={useCruiserJump}
        onToggleCruiserJump={setUseCruiserJump}
        onLaunchShip={(rid, st) =>
          commitState((s) => launchShipToRegion(s, rid, st, st === 'cruiser' && useCruiserJump))
        }
        onCancelInteraction={() => commitState(cancelPendingInteraction)}
        onShipyardAction={(act, st) =>
          commitState((s) => resolveShipyardAction(s, act, st))
        }
        onBuyModule={(mid) => commitState((s) => buyStationModule(s, mid))}
        onFinishBuyModules={() => commitState(finishBuyingModules)}
        onBuildDevelopment={(rid) =>
          commitState((s) => buildDevelopmentOnPlanet(s, rid))
        }
        onPlayCombatTactics={(cid) =>
          commitState((s) => playTacticsCardInCombat(s, cid))
        }
        onActivateWolfHowl={(cid) =>
          commitState((s) => activateWolfHowlInCombat(s, cid))
        }
        onRollCombat={() => commitState((s) => rollCombatDice(s))}
        onFinishCombat={() => commitState(finishCombatResolution)}
        onActivateModuleOnReturn={(mid) =>
          commitState((s) => activateModuleOnReturn(s, mid))
        }
        onFinishReturn={() => commitState(finishReturnToStation)}
        onConfirmEvent={() => commitState(confirmEventResolution)}
      />

      <div className="main-board-grid">
        <div className={mobileTab !== 'map' ? 'hide-on-mobile-pane' : ''}>
          <GalaxyBoard2D
            state={state}
            reachableRegionIds={reachableIds}
            selectedRegionId={selectedRegionId}
            vfxBurst={vfxBurst}
            onSelectRegion={handleSelectRegion}
          />
        </div>

        <div className={mobileTab === 'map' ? 'hide-on-mobile-pane' : ''}>
          <div className="spirit-panel-shell">
            {(!isMobileViewport || mobileTab === 'station') && (
              <div className="panel-card">
                <h3 className="panel-sec-title">🛸 {faction.name} 정거장 · 5대 트랙</h3>
                <div style={{ fontSize: '12px', color: '#cbd5e1', marginBottom: '8px' }}>
                  대기 {bayCount}척 · 수리 바지선 {repairCount}척 · 리더 {player.leadersAvailable}/{player.leadersTotal}
                </div>
                <div className="hangar-ships-row" style={{ marginBottom: '10px' }}>
                  {SHIP_ORDER.map((st) => {
                    const cnt = player.ships.filter(
                      (s) => s.location === 'bay' && s.type === st
                    ).length;
                    return (
                      <div key={st} className="hangar-ship-chip">
                        <strong style={{ color: SHIPS[st].colorAccent }}>{SHIPS[st].name}</strong>
                        <span>대기 {cnt}척</span>
                      </div>
                    );
                  })}
                </div>
                <div className="tracks-list">
                  {TRACK_ORDER.map((tr) => {
                    const step = player.tracks[tr];
                    const uStep = state.unity.enabled ? state.unity.tracks[tr] : 0;
                    const meta = TRACK_META[tr];
                    const tier = TRACK_TIERS[step];
                    return (
                      <div key={tr} className="track-bar-item">
                        <div className="track-bar-top">
                          <span style={{ color: meta.color, fontWeight: 800 }}>
                            {meta.emoji} {meta.label}
                          </span>
                          <span style={{ fontSize: '11.5px', color: '#e2e8f0' }}>
                            {step}/10 (×{tier.devMultiplier}배)
                            {state.unity.enabled && ` · 🤖${uStep}`}
                          </span>
                        </div>
                        <div className="track-progress-bg">
                          <div
                            className="track-progress-fill"
                            style={{ width: `${step * 10}%`, backgroundColor: meta.color }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <h4 style={{ margin: '12px 0 6px', fontSize: '13px', color: '#7dd3fc' }}>
                  🧩 장착 모듈 ({player.modules.length}개)
                </h4>
                {player.modules.length === 0 ? (
                  <div style={{ fontSize: '12px', color: '#94a3b8' }}>
                    아직 장착된 모듈이 없습니다.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {player.modules.map((m) => (
                      <div key={m.id} className="mini-module-row">
                        <strong style={{ color: TRACK_META[m.type].color }}>
                          {TRACK_META[m.type].emoji} {m.name}
                        </strong>
                        <span>{m.effectText}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {(!isMobileViewport || mobileTab === 'cards') && (
              <>
                <div className="panel-card">
                  <h3 className="panel-sec-title">
                    🃏 전술 카드 손패 ({player.tacticsHand.length}장)
                  </h3>
                  {player.tacticsHand.length === 0 ? (
                    <div style={{ fontSize: '12px', color: '#94a3b8' }}>
                      손패가 비어 있습니다.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {player.tacticsHand.map((cid, idx) => {
                        const c = TACTICS_CARDS[cid];
                        if (!c) return null;
                        return (
                          <div key={`${cid}-${idx}`} className="mobile-tactics-row">
                            <div>
                              <strong>{c.name}</strong>
                              <div style={{ fontSize: '11.5px', color: '#cbd5e1' }}>
                                {c.description}
                              </div>
                            </div>
                            {c.timing === 'anytime' && !state.pendingInteraction && (
                              <button
                                onClick={() =>
                                  commitState((s) => playAnytimeTacticsCard(s, cid))
                                }
                                className="mini-action-btn"
                              >
                                사용
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="panel-card">
                  <h3 className="panel-sec-title">📜 진행 기록 ({state.logs.length})</h3>
                  <div className="logs-scroll-list">
                    {state.logs.map((log) => (
                      <div key={log.id} className={`log-row tone-${log.tone}`}>
                        <strong>[{log.round}R]</strong> {log.message}
                        {log.detail && <div className="log-detail">↳ {log.detail}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 모바일 하단 고정 3탭 네비게이션 */}
      <nav className="mobile-bottom-nav">
        <button
          onClick={() => setMobileTab('map')}
          className={`mobile-nav-btn ${mobileTab === 'map' ? 'active' : ''}`}
        >
          🌌 성계 보드
        </button>
        <button
          onClick={() => setMobileTab('station')}
          className={`mobile-nav-btn ${mobileTab === 'station' ? 'active' : ''}`}
        >
          🛸 정거장·트랙
        </button>
        <button
          onClick={() => setMobileTab('cards')}
          className={`mobile-nav-btn ${mobileTab === 'cards' ? 'active' : ''}`}
        >
          🃏 전술·기록
          {player.tacticsHand.length > 0 && (
            <span className="badge-mini badge-info">{player.tacticsHand.length}</span>
          )}
        </button>
      </nav>

      {showRulebook && <RulebookModal onClose={() => setShowRulebook(false)} />}
    </div>
  );
}

export default App;
