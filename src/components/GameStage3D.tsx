import React, { useState } from 'react';
import { TRACK_TIERS } from '../data/board';
import {
  FACTIONS,
  RESOURCE_META,
  TRACK_META,
  TRACK_ORDER,
} from '../data/factions';
import { SHIPS, SHIP_ORDER } from '../data/ships';
import { getBuildablePlanetIds } from '../engine/gameEngine';
import { getReachableLaunchRegions } from '../engine/hex';
import type {
  GameState,
  ResourceType,
  ShipType,
} from '../types/game';
import type { GalaxyVfxBurst } from '../utils/galaxyEffects';
import { type Camera3DMode, GalaxyBoard3D } from './GalaxyBoard3D';
import { InteractionOverlay } from './InteractionOverlay';
import { TacticsFanDock } from './TacticsFanDock';

interface GameStage3DProps {
  state: GameState;
  selectedRegionId: number | null;
  vfxBurst?: GalaxyVfxBurst | null;
  canUndo: boolean;
  useCruiserJump: boolean;
  onToggleCruiserJump: (v: boolean) => void;
  onSelectRegion: (regionId: number) => void;
  onUndo: () => void;
  onOpenRulebook: () => void;
  onOpenSetup: () => void;
  onSwitchToClassic2D: () => void;
  onLaunchShip: (regionId: number, shipType: ShipType) => void;
  onCancelInteraction: () => void;
  onShipyardAction: (action: 'build' | 'repair' | 'skip', shipType?: ShipType) => void;
  onBuyModule: (moduleId: string) => void;
  onFinishBuyModules: () => void;
  onBuildDevelopment: (regionId: number) => void;
  onOpenBuildDevPicker: () => void;
  onPlayCombatTactics: (cardId: string) => void;
  onPlayAnytimeTactics: (cardId: string) => void;
  onActivateWolfHowl: (cardId: string) => void;
  onRollCombat: () => void;
  onFinishCombat: () => void;
  onStartReturn: () => void;
  onActivateModuleOnReturn: (moduleId: string) => void;
  onFinishReturn: () => void;
  onConfirmEvent: () => void;
}

export const GameStage3D: React.FC<GameStage3DProps> = (props) => {
  const { state, selectedRegionId, vfxBurst } = props;
  const [cameraMode, setCameraMode] = useState<Camera3DMode>('3d');
  const [resetSignal, setResetSignal] = useState(0);
  const [hoveredRegionId, setHoveredRegionId] = useState<number | null>(null);
  const [showLogDrawer, setShowLogDrawer] = useState(false);

  const player = state.players[state.activePlayerIndex];
  const faction = FACTIONS[player.factionId];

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
              st === 'cruiser' && props.useCruiserJump
            );
          })
        )
      )
    : [];

  const bayCount = player.ships.filter((s) => s.location === 'bay').length;
  const repairCount = player.ships.filter((s) => s.location === 'repair').length;
  const buildableIds = getBuildablePlanetIds(state, state.activePlayerIndex);

  const focusReg =
    state.regions.find((r) => r.id === (hoveredRegionId ?? selectedRegionId)) ??
    null;

  return (
    <div className="stage-3d-shell space-shell">
      <GalaxyBoard3D
        state={state}
        reachableRegionIds={reachableIds}
        selectedRegionId={selectedRegionId}
        hoveredRegionId={hoveredRegionId}
        cameraMode={cameraMode}
        resetSignal={resetSignal}
        vfxBurst={vfxBurst}
        onSelectRegion={props.onSelectRegion}
        onHoverRegion={setHoveredRegionId}
      />

      {/* 최상단 플로팅 HUD */}
      <header className="stage3d-top-bar">
        <div className="stage3d-top-left">
          <span className="stage3d-turn-badge">🌌 {state.round}라운드</span>
          <span className="status-chip chip-fear">
            🏆 목표 {state.targetVp} VP
          </span>
          <span className="status-chip">
            🌠 사건 {state.eventTrackPos}/{state.eventTrackMax}
          </span>
          {state.finalRoundTriggeredBy && (
            <span className="status-chip chip-hot">
              ⏳ 마지막 라운드! ({state.finalRoundTriggeredBy} 도달)
            </span>
          )}
        </div>

        <div className="stage3d-top-right">
          <div className="board-view-segments">
            <button
              onClick={() => setCameraMode('3d')}
              className={`view-seg-btn ${cameraMode === '3d' ? 'active' : ''}`}
            >
              🎲 3D 우주
            </button>
            <button
              onClick={() => setCameraMode('topdown')}
              className={`view-seg-btn ${cameraMode === 'topdown' ? 'active' : ''}`}
            >
              🗺️ 2D 탑다운
            </button>
          </div>
          <button onClick={props.onSwitchToClassic2D} className="hud-icon-btn">
            📋 클래식 2D
          </button>
          <button
            disabled={!props.canUndo}
            onClick={props.onUndo}
            className="hud-icon-btn"
            title="직전 행동 되돌리기"
          >
            ↩️
          </button>
          <button onClick={props.onOpenRulebook} className="hud-icon-btn" title="규칙 요약서">
            📖
          </button>
          <button onClick={props.onOpenSetup} className="hud-icon-btn" title="새 게임">
            🔄
          </button>
        </div>
      </header>

      {/* 좌측 진영 · 자원 · 격납고 · 정거장 모듈 패널 */}
      <aside className="stage3d-left-panel ornate-panel space-panel">
        <div className="stage3d-spirit-header">
          <div
            className="faction-color-orb"
            style={{ backgroundColor: faction.themeColor }}
          >
            🚀
          </div>
          <div className="stage3d-spirit-title-col">
            <div className="stage3d-spirit-name" style={{ color: faction.themeColor }}>
              {faction.name}
            </div>
            <div className="stage3d-spirit-stats">
              <span>🏆 {player.vp} VP</span>
              <span> · 👤 리더 {player.leadersAvailable}/{player.leadersTotal}</span>
            </div>
          </div>
        </div>

        {/* 5종 자원 그리드 */}
        <div className="space-resources-grid">
          {(Object.keys(RESOURCE_META) as ResourceType[]).map((rk) => (
            <div key={rk} className="res-pill-box">
              <span>
                {RESOURCE_META[rk].emoji} {RESOURCE_META[rk].label}
              </span>
              <strong style={{ color: RESOURCE_META[rk].color }}>
                {player.resources[rk]}
              </strong>
            </div>
          ))}
        </div>

        {/* 발진 격납고 & 수리 바지선 */}
        <div className="hangar-box">
          <div className="hangar-title">
            🛸 발진 격납고 ({bayCount}척 대기) · 🔧 수리 {repairCount}
          </div>
          <div className="hangar-ships-row">
            {SHIP_ORDER.map((st) => {
              const cnt = player.ships.filter(
                (s) => s.location === 'bay' && s.type === st
              ).length;
              const onBoard = player.ships.filter(
                (s) => s.location === 'board' && s.type === st
              ).length;
              return (
                <div key={st} className="hangar-ship-chip">
                  <span style={{ color: SHIPS[st].colorAccent, fontWeight: 800 }}>
                    {SHIPS[st].name}
                  </span>
                  <span>
                    대기 {cnt} · 보드 {onBoard}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* 진영 고유 능력 & 개발 버튼 */}
        <div className="innate-mini-card">
          <strong style={{ color: faction.themeColor }}>{faction.abilityTitle}</strong>
          <div style={{ fontSize: '11px', color: '#cbd5e1', marginTop: '2px', lineHeight: 1.4 }}>
            {faction.abilityDescription}
          </div>
        </div>

        {buildableIds.length > 0 && !state.pendingInteraction && (
          <button
            onClick={props.onOpenBuildDevPicker}
            className="action-primary-btn btn-amber"
            style={{ width: '100%' }}
          >
            🏗️ 행성 개발 건설 ({buildableIds.length}곳 가능)
          </button>
        )}

        {/* 장착된 정거장 모듈 */}
        <div className="hangar-box">
          <div className="hangar-title">🧩 정거장 모듈 ({player.modules.length}개)</div>
          {player.modules.length === 0 ? (
            <div style={{ fontSize: '11px', color: '#94a3b8' }}>
              막시무스/오데사 기지에서 모듈을 구매해 정거장 엔진을 만드세요.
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
      </aside>

      {/* 우측 상단 — 5대 진척 트랙 & 유니티 현황 위젯 */}
      <aside className="stage3d-right-top ornate-panel space-tracks-card">
        <div className="tracks-head-row">
          <strong style={{ color: '#f8fafc', fontSize: '12.5px' }}>
            📊 5대 진척 트랙
          </strong>
          {state.unity.enabled && (
            <span className="unity-vp-badge">
              🤖 유니티 {state.unity.vp} VP (휠 {state.unity.commandWheelPos + 1})
            </span>
          )}
        </div>
        <div className="tracks-list">
          {TRACK_ORDER.map((tr) => {
            const myStep = player.tracks[tr];
            const uStep = state.unity.enabled ? state.unity.tracks[tr] : 0;
            const meta = TRACK_META[tr];
            const tier = TRACK_TIERS[myStep];
            return (
              <div key={tr} className="track-bar-item">
                <div className="track-bar-top">
                  <span style={{ color: meta.color, fontWeight: 800 }}>
                    {meta.emoji} {meta.label}
                  </span>
                  <span style={{ color: '#e2e8f0', fontSize: '11px' }}>
                    {myStep}/10 (종료+{tier.baseEndVp}·×{tier.devMultiplier})
                    {state.unity.enabled && ` · 🤖${uStep}`}
                  </span>
                </div>
                <div className="track-progress-bg">
                  <div
                    className="track-progress-fill"
                    style={{
                      width: `${myStep * 10}%`,
                      backgroundColor: meta.color,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* 중앙 상단 플로팅 가이드 · VFX 콜아웃 배너 · 인터랙션 모달 */}
      <section className="stage3d-center-overlay">
        {vfxBurst?.banner && (
          <div
            key={vfxBurst.id}
            className="vfx-callout-banner"
            style={{ borderColor: vfxBurst.banner.accentColor }}
          >
            <div className="vfx-callout-text">
              <div className="vfx-callout-title">{vfxBurst.banner.title}</div>
              <div className="vfx-callout-sub">{vfxBurst.banner.subtitle}</div>
            </div>
          </div>
        )}

        {state.phase === 'game_over' && (
          <div
            className={`game-over-banner ${
              state.gameResult.status === 'victory' ? 'victory' : 'defeat'
            }`}
            style={{ pointerEvents: 'auto' }}
          >
            <div>
              <div style={{ fontSize: '18px', fontWeight: 800 }}>
                {state.gameResult.status === 'victory'
                  ? `🏆 승리! (${state.gameResult.winnerName})`
                  : `🤖 ${state.gameResult.winnerName} 승리 (패배)`}
              </div>
              <div style={{ fontSize: '13px', color: '#f1f5f9', marginTop: '4px' }}>
                {state.gameResult.reason}
              </div>
              {state.gameResult.playerBreakdown && (
                <div style={{ fontSize: '11.5px', color: '#fde68a', marginTop: '6px' }}>
                  내 점수 구성 — 진행 {state.gameResult.playerBreakdown.inGameVp} + 트랙{' '}
                  {state.gameResult.playerBreakdown.trackVp} + 개발배수{' '}
                  {state.gameResult.playerBreakdown.developmentMultiplierVp} + 모듈{' '}
                  {state.gameResult.playerBreakdown.moduleVp} + 자원{' '}
                  {state.gameResult.playerBreakdown.resourceBonusVp} ={' '}
                  <strong>{state.gameResult.playerBreakdown.totalVp}점</strong>
                </div>
              )}
            </div>
            <button onClick={props.onOpenSetup} className="action-primary-btn btn-sky">
              새 게임 시작
            </button>
          </div>
        )}

        {state.phase !== 'game_over' && !state.pendingInteraction && (
          <div className="stage3d-phase-banner">
            <strong style={{ color: '#38bdf8' }}>{player.name} 차례</strong>
            <span>
              {bayCount > 0
                ? ' — 노란 헥스를 클릭해 우주선을 출격시키거나 우하단 [정거장 귀환]을 누르세요.'
                : ' — 격납고가 비었습니다! 우하단 [정거장 귀환]으로 함대를 회수하고 모듈 엔진을 가동하세요.'}
            </span>
          </div>
        )}

        {state.pendingInteraction && (
          <div className="stage3d-interaction-wrap">
            <InteractionOverlay
              state={state}
              useCruiserJump={props.useCruiserJump}
              onToggleCruiserJump={props.onToggleCruiserJump}
              onLaunchShip={props.onLaunchShip}
              onCancelInteraction={props.onCancelInteraction}
              onShipyardAction={props.onShipyardAction}
              onBuyModule={props.onBuyModule}
              onFinishBuyModules={props.onFinishBuyModules}
              onBuildDevelopment={props.onBuildDevelopment}
              onPlayCombatTactics={props.onPlayCombatTactics}
              onActivateWolfHowl={props.onActivateWolfHowl}
              onRollCombat={props.onRollCombat}
              onFinishCombat={props.onFinishCombat}
              onActivateModuleOnReturn={props.onActivateModuleOnReturn}
              onFinishReturn={props.onFinishReturn}
              onConfirmEvent={props.onConfirmEvent}
            />
          </div>
        )}
      </section>

      {/* 우측 하단 원형 메인 액션(정거장 귀환) & 로그/시점 */}
      <aside className="stage3d-right-bottom">
        {state.logs.length > 0 && (
          <div className="stage3d-toast-stack">
            {state.logs.slice(0, 2).map((log) => (
              <div key={log.id} className={`stage3d-toast tone-${log.tone}`}>
                <strong>[{log.round}R]</strong> {log.message}
              </div>
            ))}
          </div>
        )}

        {focusReg && (
          <div className="stage3d-land-readout">
            <strong style={{ color: '#fde047' }}>
              {focusReg.id}. {focusReg.name}
            </strong>
            <span>
              {' · '}
              {focusReg.kind === 'planet'
                ? `${TRACK_META[focusReg.planetColor ?? 'industry'].label} 행성`
                : focusReg.kind === 'alliance_base'
                  ? '연맹 기지'
                  : '성운'}
            </span>
          </div>
        )}

        <div className="stage3d-orb-controls-row">
          <div className="stage3d-aux-btns">
            <button
              onClick={() => setResetSignal((n) => n + 1)}
              className="aux-round-btn"
            >
              🎯 시점
            </button>
            <button
              onClick={() => setShowLogDrawer((v) => !v)}
              className={`aux-round-btn ${showLogDrawer ? 'active' : ''}`}
            >
              📜 기록({state.logs.length})
            </button>
          </div>

          {state.phase !== 'game_over' && !state.pendingInteraction && (
            <button
              onClick={props.onStartReturn}
              className={`orb-action-btn ${bayCount === 0 ? 'orb-green' : 'orb-amber'}`}
            >
              <span className="orb-emoji">🔋</span>
              <span className="orb-main">정거장 귀환</span>
              <span className="orb-sub">엔진 발동</span>
            </button>
          )}
        </div>

        {showLogDrawer && (
          <div className="stage3d-log-popover ornate-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
              <strong style={{ color: '#7dd3fc', fontSize: '12.5px' }}>📜 진행 기록</strong>
              <button onClick={() => setShowLogDrawer(false)} className="mini-action-btn">
                ✕
              </button>
            </div>
            <div className="logs-scroll-list" style={{ maxHeight: '220px' }}>
              {state.logs.map((log) => (
                <div key={log.id} className={`log-row tone-${log.tone}`}>
                  <strong>[{log.round}R]</strong> {log.message}
                  {log.detail && <div className="log-detail">↳ {log.detail}</div>}
                </div>
              ))}
            </div>
          </div>
        )}
      </aside>

      {/* 하단 중앙 — 부채꼴 전술 카드 손패 */}
      <TacticsFanDock
        state={state}
        onPlayAnytimeTactics={props.onPlayAnytimeTactics}
        onPlayCombatTactics={props.onPlayCombatTactics}
      />
    </div>
  );
};
