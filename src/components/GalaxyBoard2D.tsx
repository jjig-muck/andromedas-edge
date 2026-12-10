import React, { useState } from 'react';
import { FACTIONS, TRACK_META } from '../data/factions';
import { RAIDERS } from '../data/raiders';
import { SHIPS } from '../data/ships';
import { axialToPixel, getAdjacentRegionIds } from '../engine/hex';
import type { GameState } from '../types/game';
import type { GalaxyVfxBurst } from '../utils/galaxyEffects';

interface GalaxyBoard2DProps {
  state: GameState;
  reachableRegionIds: number[];
  selectedRegionId: number | null;
  vfxBurst?: GalaxyVfxBurst | null;
  onSelectRegion: (regionId: number) => void;
}

const HEX_R = 112;
const VB_X = -560;
const VB_Y = -470;
const VB_W = 1120;
const VB_H = 940;

const MUTED_2D_COLORS = {
  science: '#3d7a5f',
  industry: '#87603c',
  commerce: '#8a733b',
  civilization: '#3f6d8c',
  supremacy: '#874449',
  nebula: '#5b4175',
  alliance: '#39627d',
} as const;

function hexPolygonPoints(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const ang = (Math.PI / 180) * (60 * i - 30);
    pts.push(`${(cx + r * Math.cos(ang)).toFixed(1)},${(cy + r * Math.sin(ang)).toFixed(1)}`);
  }
  return pts.join(' ');
}

export const GalaxyBoard2D: React.FC<GalaxyBoard2DProps> = ({
  state,
  reachableRegionIds,
  selectedRegionId,
  vfxBurst,
  onSelectRegion,
}) => {
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const [showLegend, setShowLegend] = useState(false);

  const focusId = hoveredId ?? selectedRegionId;
  const focusReg = state.regions.find((r) => r.id === focusId && r.isActive) ?? null;
  const adjIds = focusReg ? getAdjacentRegionIds(state.regions, focusReg.id) : [];

  const toPctX = (x: number) => ((x - VB_X) / VB_W) * 100;
  const toPctY = (y: number) => ((y - VB_Y) / VB_H) * 100;

  return (
    <div className="galaxy-2d-wrap">
      {/* iOS Safari 호환을 위해 순수 벡터 SVG + 표준 HTML 오버레이로 분리 */}
      <div
        className="galaxy-2d-stage"
        style={{ aspectRatio: `${VB_W} / ${VB_H}` }}
      >
        {/* Layer 1: 순수 벡터 육각형 그리드 · 인접선 · VFX 파동 (<image>/<foreignObject> 미사용) */}
        <svg
          viewBox={`${VB_X} ${VB_Y} ${VB_W} ${VB_H}`}
          className="galaxy-2d-svg"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {state.regions.map((reg) => {
            const { x, y } = axialToPixel(reg.q, reg.r, HEX_R);
            const isReachable = reachableRegionIds.includes(reg.id);
            const isSelected = selectedRegionId === reg.id;
            const isAdj = adjIds.includes(reg.id);
            const trackColor = reg.planetColor
              ? MUTED_2D_COLORS[reg.planetColor]
              : reg.kind === 'nebula'
                ? MUTED_2D_COLORS.nebula
                : MUTED_2D_COLORS.alliance;

            const fill = !reg.isActive
              ? 'rgba(9, 13, 24, 0.5)'
              : reg.kind === 'nebula'
                ? 'rgba(32, 20, 54, 0.72)'
                : reg.kind === 'alliance_base'
                  ? 'rgba(13, 26, 44, 0.86)'
                  : 'rgba(15, 22, 38, 0.88)';

            const stroke = !reg.isActive
              ? 'rgba(71, 85, 105, 0.3)'
              : isReachable
                ? '#bfa76a'
                : isSelected
                  ? '#60a5fa'
                  : isAdj
                    ? '#d6c28b'
                    : trackColor;

            return (
              <polygon
                key={`hex_${reg.id}`}
                points={hexPolygonPoints(x, y, HEX_R - 4)}
                fill={fill}
                stroke={stroke}
                strokeWidth={isSelected ? 3.6 : isReachable ? 2.6 : 2.0}
                strokeDasharray={!reg.isActive ? '8 6' : isAdj ? '9 5' : undefined}
              />
            );
          })}

          {focusReg &&
            adjIds.map((aid) => {
              const adj = state.regions.find((r) => r.id === aid);
              if (!adj) return null;
              const p1 = axialToPixel(focusReg.q, focusReg.r, HEX_R);
              const p2 = axialToPixel(adj.q, adj.r, HEX_R);
              return (
                <line
                  key={`line_${focusReg.id}_${aid}`}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke="#d6c28b"
                  strokeWidth="3"
                  strokeDasharray="10 7"
                  opacity="0.65"
                />
              );
            })}

          {vfxBurst && (
            <g key={`vec_${vfxBurst.id}`}>
              {vfxBurst.pulses.map((p, idx) => {
                const reg = state.regions.find((r) => r.id === p.regionId);
                if (!reg) return null;
                const pt = axialToPixel(reg.q, reg.r, HEX_R);
                return (
                  <circle
                    key={`ring_${idx}`}
                    cx={pt.x}
                    cy={pt.y}
                    r="68"
                    fill="none"
                    stroke={p.color}
                    strokeWidth="6"
                    className="svg-vfx-ring"
                  />
                );
              })}
            </g>
          )}
        </svg>

        {/* Layer 2: 각 헥스 구역 클릭 노드 · 함선/약탈자/개발 배지 */}
        <div className="galaxy-2d-nodes">
          {state.regions.map((reg) => {
            const pt = axialToPixel(reg.q, reg.r, HEX_R);
            const leftPct = toPctX(pt.x);
            const topPct = toPctY(pt.y);
            const isReachable = reachableRegionIds.includes(reg.id);
            const isSelected = selectedRegionId === reg.id;

            const raidersHere = state.raiders.filter((r) => r.regionId === reg.id);
            const hasUnityProbe =
              state.unity.enabled && state.unity.probeRegionId === reg.id;
            const unityShipsHere = state.unity.enabled
              ? state.unity.ships.filter(
                  (s) => s.location === 'board' && s.regionId === reg.id
                )
              : [];

            return (
              <button
                key={`node_${reg.id}`}
                type="button"
                disabled={!reg.isActive}
                onClick={() => onSelectRegion(reg.id)}
                onMouseEnter={() => setHoveredId(reg.id)}
                onMouseLeave={() => setHoveredId(null)}
                className={`hex-html-node ${!reg.isActive ? 'is-locked' : ''} ${
                  isReachable ? 'is-reachable' : ''
                } ${isSelected ? 'is-selected' : ''}`}
                style={{ left: `${leftPct}%`, top: `${topPct}%` }}
              >
                <div className="hex-title-pill">
                  {reg.kind === 'planet' && reg.planetColor && (
                    <span>{TRACK_META[reg.planetColor].emoji}</span>
                  )}
                  {reg.kind === 'alliance_base' && <span>🛰️</span>}
                  {reg.kind === 'nebula' && <span>🌌</span>}
                  <span className="hex-title-text">
                    {reg.id}.{reg.name.replace(' 행성', '').replace('신세계 ', '')}
                  </span>
                </div>

                {!reg.isActive ? (
                  <span className="hex-locked-tag">🔒 사건 개방</span>
                ) : (
                  <div className="hex-pieces-wrap">
                    {/* 개발 건물 */}
                    {reg.development && (
                      <span
                        className="hex-piece-chip"
                        style={{
                          backgroundColor:
                            TRACK_META[reg.planetColor ?? 'industry'].color,
                        }}
                      >
                        {TRACK_META[reg.planetColor ?? 'industry'].devEmoji}
                        {reg.development.ownerId === 'unity' ? 'U' : ''}
                      </span>
                    )}

                    {/* 미점유 위성 표시 */}
                    {reg.kind === 'planet' &&
                      reg.moonResource &&
                      !reg.moonClaimedBy && (
                        <span className="hex-piece-chip moon">🌙위성</span>
                      )}

                    {/* 플레이어 함선 */}
                    {state.players.map((p) => {
                      const pShips = p.ships.filter(
                        (s) => s.location === 'board' && s.regionId === reg.id
                      );
                      if (pShips.length === 0) return null;
                      return (
                        <span
                          key={p.id}
                          className="hex-piece-chip"
                          style={{ backgroundColor: FACTIONS[p.factionId].themeColor }}
                        >
                          🚀{pShips.map((s) => SHIPS[s.type].name[0]).join('')}
                        </span>
                      );
                    })}

                    {/* 유니티 함대/탐사선 */}
                    {(hasUnityProbe || unityShipsHere.length > 0) && (
                      <span className="hex-piece-chip unity">
                        🤖{hasUnityProbe ? '탐사' : ''}
                        {unityShipsHere.length > 0
                          ? `×${unityShipsHere.length}`
                          : ''}
                      </span>
                    )}

                    {/* 약탈자 */}
                    {raidersHere.map((rd) => {
                      const def = RAIDERS[rd.defId];
                      return (
                        <span
                          key={rd.id}
                          className="hex-piece-chip raider"
                          style={{ backgroundColor: def.color }}
                        >
                          👾{def.raiderClass}
                        </span>
                      );
                    })}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Layer 3: 떠오르는 VFX 라벨 */}
        {vfxBurst && (
          <div key={`vfx2d_${vfxBurst.id}`} className="galaxy-vfx-layer">
            {vfxBurst.pulses.map((p, idx) => {
              const reg = state.regions.find((r) => r.id === p.regionId);
              if (!reg) return null;
              const pt = axialToPixel(reg.q, reg.r, HEX_R);
              const stackIdx = vfxBurst.pulses
                .slice(0, idx)
                .filter((x) => x.regionId === p.regionId).length;
              return (
                <div
                  key={`vp_${idx}`}
                  className="land-vfx-anchor"
                  style={{ left: `${toPctX(pt.x)}%`, top: `${toPctY(pt.y)}%` }}
                >
                  <div
                    className="land-vfx-badge svg-vfx-float"
                    style={{
                      borderColor: p.color,
                      marginTop: `${-stackIdx * 24}px`,
                    }}
                  >
                    {p.label}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 하단 1줄 성계 정보 + 범례 토글 */}
      <div className="board-footer-bar">
        {focusReg ? (
          <span>
            <strong style={{ color: '#fde047' }}>
              {focusReg.id}. {focusReg.name}
            </strong>
            {' · '}
            {focusReg.kind === 'planet'
              ? `행성(${TRACK_META[focusReg.planetColor ?? 'industry'].label}) · 위성 ${
                  focusReg.moonClaimedBy ? '점령됨' : '미점유(+1VP)'
                }`
              : focusReg.kind === 'alliance_base'
                ? focusReg.allianceActionText
                : focusReg.nebulaBonusText}
          </span>
        ) : (
          <span>💡 헥스 성계 타일을 클릭해 우주선을 출격시키거나 정보를 확인하세요.</span>
        )}
        <button
          onClick={() => setShowLegend((v) => !v)}
          className="tip-toggle-btn"
        >
          {showLegend ? '아이콘 닫기' : '? 기호 안내'}
        </button>
      </div>

      {showLegend && (
        <div className="board-legend-drawer">
          <div className="legend-chips-grid">
            <span className="legend-chip">🚀 수/전/과/대 = 내 우주선</span>
            <span className="legend-chip">👾 A~S = 우주괴물(약탈자)</span>
            <span className="legend-chip">🤖 = 유니티 솔로 탐사선/함대</span>
            <span className="legend-chip">🌙 = 미점유 위성(+1VP)</span>
            <span className="legend-chip">🔭🏭🛰️🏙️🗿 = 개발 건물(+1 전투 주사위)</span>
          </div>
        </div>
      )}
    </div>
  );
};
