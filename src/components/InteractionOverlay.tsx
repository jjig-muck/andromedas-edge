import React from 'react';
import { TACTICS_CARDS } from '../data/cards';
import { FACTIONS, RESOURCE_META, TRACK_META } from '../data/factions';
import { RAIDERS } from '../data/raiders';
import { SHIPS, SHIP_ORDER } from '../data/ships';
import {
  canAffordCost,
  getShipBuildCost,
} from '../engine/helpers';
import { getReachableLaunchRegions } from '../engine/hex';
import type {
  GameState,
  ResourceBundle,
  ResourceType,
  ShipType,
} from '../types/game';

interface InteractionOverlayProps {
  state: GameState;
  useCruiserJump: boolean;
  onToggleCruiserJump: (v: boolean) => void;
  onLaunchShip: (regionId: number, shipType: ShipType) => void;
  onCancelInteraction: () => void;
  onShipyardAction: (action: 'build' | 'repair' | 'skip', shipType?: ShipType) => void;
  onBuyModule: (moduleId: string) => void;
  onFinishBuyModules: () => void;
  onBuildDevelopment: (regionId: number) => void;
  onPlayCombatTactics: (cardId: string) => void;
  onActivateWolfHowl: (cardId: string) => void;
  onRollCombat: () => void;
  onFinishCombat: () => void;
  onActivateModuleOnReturn: (moduleId: string) => void;
  onFinishReturn: () => void;
  onConfirmEvent: () => void;
}

function formatCost(cost: ResourceBundle): string {
  const parts: string[] = [];
  (Object.entries(cost) as [ResourceType, number | undefined][]).forEach(([k, v]) => {
    if (v && v > 0) parts.push(`${RESOURCE_META[k].emoji}${RESOURCE_META[k].label}${v}`);
  });
  return parts.length > 0 ? parts.join(' + ') : '무료';
}

export const InteractionOverlay: React.FC<InteractionOverlayProps> = ({
  state,
  useCruiserJump,
  onToggleCruiserJump,
  onLaunchShip,
  onCancelInteraction,
  onShipyardAction,
  onBuyModule,
  onFinishBuyModules,
  onBuildDevelopment,
  onPlayCombatTactics,
  onActivateWolfHowl,
  onRollCombat,
  onFinishCombat,
  onActivateModuleOnReturn,
  onFinishReturn,
  onConfirmEvent,
}) => {
  const inter = state.pendingInteraction;
  if (!inter) return null;

  // 1. 출격 우주선 선택
  if (inter.type === 'choose_ship_to_launch') {
    const pIdx = state.activePlayerIndex;
    const p = state.players[pIdx];
    const reg = state.regions.find((r) => r.id === inter.regionId);
    if (!reg || !p) return null;

    return (
      <div className="interaction-card border-sky">
        <div className="interaction-title">
          🚀 [{reg.id}. {reg.name}] 출격할 우주선 선택
        </div>
        <div className="interaction-sub">
          {reg.kind === 'planet'
            ? `생산 자원: ${formatCost(reg.produceResources ?? {})} · ${
                reg.moonClaimedBy ? '위성 점령됨' : `미점유 위성 (${RESOURCE_META[reg.moonResource ?? 'credits'].emoji}+1 & +1 VP)`
              }`
            : reg.kind === 'alliance_base'
              ? `연맹 기지 효과: ${reg.allianceActionText}`
              : reg.nebulaBonusText}
        </div>

        <label className="jump-toggle-label">
          <input
            type="checkbox"
            checked={useCruiserJump}
            onChange={(e) => onToggleCruiserJump(e.target.checked)}
          />
          <span>⚡ 대형 순양함 에너지 1 도약 사용 (보유 에너지: {p.resources.energy})</span>
        </label>

        <div className="interaction-row-btns">
          {SHIP_ORDER.map((st) => {
            const countInBay = p.ships.filter(
              (s) => s.location === 'bay' && s.type === st
            ).length;
            const reachable = getReachableLaunchRegions(
              state,
              pIdx,
              st,
              st === 'cruiser' && useCruiserJump
            ).includes(reg.id);
            const def = SHIPS[st];
            return (
              <button
                key={st}
                disabled={countInBay === 0 || !reachable}
                onClick={() => onLaunchShip(reg.id, st)}
                className="choice-btn active"
              >
                <strong>
                  {def.name} ({countInBay}척)
                </strong>
                <div style={{ fontSize: '11px', color: '#cbd5e1', marginTop: '2px' }}>
                  무장 {def.weapons} · 사거리 {def.range}
                  {!reachable && ' (사거리/조건 불가)'}
                </div>
              </button>
            );
          })}
          <button onClick={onCancelInteraction} className="mini-action-btn">
            취소
          </button>
        </div>
      </div>
    );
  }

  // 2. 연맹 조선소 (건조 / 수리)
  if (inter.type === 'alliance_shipyard') {
    const p = state.players[inter.playerIndex];
    const repairCount = p.ships.filter((s) => s.location === 'repair').length;

    return (
      <div className="interaction-card border-sky">
        <div className="interaction-title">🛠️ [연맹 조선소] 우주선 건조 또는 수리</div>
        <div className="interaction-sub">
          크레딧은 부족한 티타늄·나노카본·얼음을 자동으로 대신 지불합니다.
        </div>
        <div className="interaction-row-btns">
          {SHIP_ORDER.map((st) => {
            const def = SHIPS[st];
            const owned = p.ships.filter((s) => s.type === st).length;
            const cost = getShipBuildCost(st, p.factionId);
            const affordable =
              owned < def.maxStock && canAffordCost(p.resources, cost);
            return (
              <button
                key={st}
                disabled={!affordable}
                onClick={() => onShipyardAction('build', st)}
                className="choice-btn active"
              >
                <strong>
                  {def.name} 건조 ({owned}/{def.maxStock})
                </strong>
                <div style={{ fontSize: '11px', color: '#fde68a' }}>
                  비용: {formatCost(cost)}
                </div>
              </button>
            );
          })}
          <button
            disabled={repairCount === 0}
            onClick={() => onShipyardAction('repair')}
            className="choice-btn"
          >
            🔧 수리 바지선 함선 1척 수리 ({repairCount}척 대기)
          </button>
          <button onClick={() => onShipyardAction('skip')} className="mini-action-btn">
            건너뛰기
          </button>
        </div>
      </div>
    );
  }

  // 3. 정거장 모듈 구매
  if (inter.type === 'buy_module') {
    const p = state.players[inter.playerIndex];
    const discount = p.factionId === 'darkstar' ? 1 : 0;
    const candidates = state.moduleMarket.filter((m) =>
      inter.allowedTypes.includes(m.type)
    );

    return (
      <div className="interaction-card border-purple">
        <div className="interaction-title">
          🧩 정거장 모듈 구매 (남은 구매 가능: {inter.remainingBuys}개)
        </div>
        <div className="interaction-sub">
          구매 가능 계열: {inter.allowedTypes.map((t) => TRACK_META[t].label).join(' / ')}
          {discount > 0 && ' · 다크스타 할인 -1 적용'}
        </div>
        <div className="interaction-row-btns">
          {candidates.length === 0 ? (
            <span style={{ fontSize: '12px', color: '#94a3b8' }}>
              현재 시장에 해당 계열 모듈이 없습니다.
            </span>
          ) : (
            candidates.map((m) => {
              const ok = canAffordCost(p.resources, m.cost, discount);
              return (
                <button
                  key={m.id}
                  disabled={!ok}
                  onClick={() => onBuyModule(m.id)}
                  className="choice-btn active"
                  style={{ textAlign: 'left', minWidth: '175px' }}
                >
                  <div style={{ fontWeight: 800, color: TRACK_META[m.type].color }}>
                    {TRACK_META[m.type].emoji} {m.name} (종료+{m.endGameVp}VP)
                  </div>
                  <div style={{ fontSize: '11px', color: '#e2e8f0', marginTop: '2px' }}>
                    {m.effectText}
                  </div>
                  <div style={{ fontSize: '11px', color: '#fde047', marginTop: '3px' }}>
                    비용: {formatCost(m.cost)}
                  </div>
                </button>
              );
            })
          )}
        </div>
        <div style={{ marginTop: '8px' }}>
          <button onClick={onFinishBuyModules} className="action-primary-btn btn-sky">
            구매 완료 → 계속 진행
          </button>
        </div>
      </div>
    );
  }

  // 4. 개발 건물 건설 선택
  if (inter.type === 'build_development') {
    return (
      <div className="interaction-card border-amber">
        <div className="interaction-title">
          🏗️ [연맹 개발청] 개발 건물을 세울 행성을 고르세요
        </div>
        <div className="interaction-row-btns">
          {inter.candidateRegionIds.map((rid) => {
            const reg = state.regions.find((r) => r.id === rid);
            if (!reg) return null;
            const tr = reg.planetColor ?? 'industry';
            return (
              <button
                key={rid}
                onClick={() => onBuildDevelopment(rid)}
                className="choice-btn active"
              >
                <strong>
                  {reg.id}. {reg.name} → {TRACK_META[tr].devEmoji} {TRACK_META[tr].devName}
                </strong>
                <div style={{ fontSize: '11px', color: '#fde047' }}>
                  비용: {formatCost(reg.devCost ?? {})} + 리더 1명
                </div>
              </button>
            );
          })}
          <button onClick={onCancelInteraction} className="mini-action-btn">
            건너뛰기
          </button>
        </div>
      </div>
    );
  }

  // 5. 전투 해결 (주사위 · 타겟팅 재굴림 · 전술 카드)
  if (inter.type === 'resolve_combat') {
    const reg = state.regions.find((r) => r.id === inter.regionId);
    const pIdx = inter.attackerPlayerIndex >= 0 ? inter.attackerPlayerIndex : 0;
    const p = state.players[pIdx];
    const raiderInst = inter.raiderId
      ? state.raiders.find((r) => r.id === inter.raiderId)
      : undefined;
    const raiderDef = raiderInst ? RAIDERS[raiderInst.defId] : undefined;

    const enemyTitle =
      inter.defenderType === 'raider' && raiderDef
        ? `👾 ${raiderDef.raiderClass}급 ${raiderDef.name} (보상 +${raiderDef.rewardVp}VP)`
        : inter.defenderType === 'unity'
          ? '🤖 유니티 오토마 함대'
          : `🚀 ${state.players[inter.defenderPlayerIndex ?? 1]?.name ?? '상대'} 함대`;

    const combatHandCards = p.tacticsHand
      .map((cid) => TACTICS_CARDS[cid])
      .filter((c) => c && c.timing === 'combat');

    return (
      <div className="interaction-card border-red">
        <div className="interaction-title">
          ⚔️ 성계 교전 — [{reg?.name ?? ''}] ({p.name} vs {enemyTitle})
        </div>

        {inter.phase === 'prepare' && (
          <>
            <div className="interaction-sub">
              내 타겟팅 최저 눈금: <strong style={{ color: '#fde047' }}>{inter.attackerTargeting}</strong> (미만 눈금은 자동 재굴림!) · 전술 카드를 투입하거나 바로 주사위를 굴리세요.
            </div>
            <div className="interaction-row-btns">
              {combatHandCards.map((c, i) => (
                <button
                  key={`${c.id}-${i}`}
                  onClick={() => onPlayCombatTactics(c.id)}
                  className="choice-btn"
                >
                  🃏 {c.name} ({c.description})
                </button>
              ))}
              {p.factionId === 'wolfguardian' &&
                !inter.wolfHowlUsed &&
                p.tacticsHand.length > 0 && (
                  <button
                    onClick={() => onActivateWolfHowl(p.tacticsHand[0])}
                    className="choice-btn"
                    style={{ borderColor: '#ef4444' }}
                  >
                    🐺 포효 발동 (아무 전술카드 1장 버리고 주사위 +2)
                  </button>
                )}
            </div>
            <div style={{ marginTop: '8px', display: 'flex', gap: '8px', alignItems: 'center' }}>
              <button onClick={onRollCombat} className="action-primary-btn btn-red">
                🎲 전투 주사위 굴리기!
              </button>
              {inter.attackerBonus > 0 && (
                <span style={{ fontSize: '12px', color: '#4ade80', fontWeight: 700 }}>
                  현재 주사위 보정: +{inter.attackerBonus}
                </span>
              )}
            </div>
          </>
        )}

        {inter.phase === 'rolled' && (
          <>
            <div className="combat-dice-grid">
              <div className="combat-side-box mine">
                <div style={{ fontWeight: 800, color: FACTIONS[p.factionId].themeColor }}>
                  내 함대 주사위 (+보정 {inter.attackerBonus})
                </div>
                <div className="dice-row">
                  {inter.attackerDiceFinal.map((d, i) => (
                    <span key={i} className="die-chip mine">
                      {d}
                    </span>
                  ))}
                </div>
                <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                  초기 눈금: [{inter.attackerDiceRaw.join(', ')}]
                  {inter.attackerRerolled && ` → 타겟팅(${inter.attackerTargeting}) 미만 자동 재굴림!`}
                </div>
              </div>

              <div className="combat-side-box enemy">
                <div style={{ fontWeight: 800, color: '#fda4af' }}>
                  적 주사위 (+보정 {inter.defenderBonus})
                </div>
                <div className="dice-row">
                  {inter.defenderDiceFinal.map((d, i) => (
                    <span key={i} className="die-chip enemy">
                      {d}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="combat-result-banner">{inter.summaryText}</div>
            <button onClick={onFinishCombat} className="action-primary-btn btn-sky">
              전투 결과 적용 → 진행
            </button>
          </>
        )}
      </div>
    );
  }

  // 6. 정거장 귀환 모듈 활성화
  if (inter.type === 'return_activate_modules') {
    const p = state.players[inter.playerIndex];
    const usable = p.modules.filter((m) => !m.damaged);

    return (
      <div className="interaction-card border-sky">
        <div className="interaction-title">
          🔋 정거장 귀환 엔진 가동 ({inter.activatedModuleIds.length}/{inter.maxActivations}개 발동)
        </div>
        <div className="interaction-sub">
          함선들이 귀환하며 정거장 모듈을 활성화합니다. 원하는 모듈을 순서대로 눌러 실행하세요.
        </div>
        <div className="interaction-row-btns">
          {usable.map((m) => {
            const done = inter.activatedModuleIds.includes(m.id);
            return (
              <button
                key={m.id}
                disabled={done}
                onClick={() => onActivateModuleOnReturn(m.id)}
                className={`choice-btn ${done ? '' : 'active'}`}
                style={{ textAlign: 'left', opacity: done ? 0.5 : 1 }}
              >
                <strong style={{ color: TRACK_META[m.type].color }}>
                  {done ? '✅ ' : '⚡ '}
                  {m.name}
                </strong>
                <div style={{ fontSize: '11px', color: '#e2e8f0' }}>{m.effectText}</div>
              </button>
            );
          })}
        </div>
        <div style={{ marginTop: '8px' }}>
          <button onClick={onFinishReturn} className="action-primary-btn btn-green">
            엔진 가동 완료 → 턴 넘기기
          </button>
        </div>
      </div>
    );
  }

  // 7. 사건 카드 결산 확인
  if (inter.type === 'resolve_event') {
    return (
      <div className="interaction-card border-amber">
        <div className="interaction-title">🌠 [사건 발생] {inter.eventCard.name}</div>
        <div className="interaction-sub">{inter.eventCard.description}</div>
        <div style={{ fontSize: '13px', fontWeight: 700, color: '#fde047', margin: '6px 0' }}>
          {inter.scoresSummary}
        </div>
        <button onClick={onConfirmEvent} className="action-primary-btn btn-amber">
          사건 결과 확인 → 계속
        </button>
      </div>
    );
  }

  return null;
};
