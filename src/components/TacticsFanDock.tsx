import React, { useState } from 'react';
import { TACTICS_CARDS } from '../data/cards';
import type { GameState } from '../types/game';

interface TacticsFanDockProps {
  state: GameState;
  onPlayAnytimeTactics: (cardId: string) => void;
  onPlayCombatTactics: (cardId: string) => void;
}

export const TacticsFanDock: React.FC<TacticsFanDockProps> = ({
  state,
  onPlayAnytimeTactics,
  onPlayCombatTactics,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [zoomCardId, setZoomCardId] = useState<string | null>(null);

  const player = state.players[state.activePlayerIndex];
  if (!player) return null;

  const isCombatPrepare =
    state.pendingInteraction?.type === 'resolve_combat' &&
    state.pendingInteraction.phase === 'prepare';
  const canUseAnytime =
    !state.pendingInteraction &&
    (state.phase === 'player_turn' || state.phase === 'final_round');

  const cards = player.tacticsHand
    .map((id) => TACTICS_CARDS[id])
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  const zoomCard = zoomCardId ? TACTICS_CARDS[zoomCardId] : null;

  return (
    <>
      <div className="fan-hand-dock" aria-label="전술 카드 손패">
        <div className="fan-dock-header">
          <span className="fan-dock-badge">
            🃏 전술 카드 {cards.length}장
            {isCombatPrepare && ' · ⚔️ 전투 카드 투입 가능'}
          </span>
        </div>

        <div className="fan-cards-arc">
          {cards.length === 0 ? (
            <div className="fan-empty-pill">
              손에 전술 카드가 없습니다 (모놀리스 기지 · 성운 · 트랙으로 획득)
            </div>
          ) : (
            cards.map((card, idx) => {
              const total = cards.length;
              const center = (total - 1) / 2;
              const norm = total > 1 ? (idx - center) / Math.max(1, center) : 0;
              const angleDeg = norm * Math.min(22, Math.max(6, total * 4.5));
              const archY = Math.abs(norm) * Math.abs(norm) * 16;
              const isHover = hoveredIdx === idx;

              const usableNow =
                (card.timing === 'combat' && isCombatPrepare) ||
                (card.timing === 'anytime' && canUseAnytime);

              return (
                <div
                  key={`${card.id}-${idx}`}
                  className={`fan-card-slot tactics-card-visual ${
                    isHover ? 'is-hovered' : ''
                  } ${usableNow ? 'is-playable' : 'is-dimmed'} ${
                    card.timing === 'combat' ? 'timing-combat' : 'timing-anytime'
                  }`}
                  style={{
                    transform: isHover
                      ? 'translateY(-44px) scale(1.2) rotate(0deg)'
                      : `translateY(${archY}px) rotate(${angleDeg}deg)`,
                    zIndex: isHover ? 60 : 12 + idx,
                  }}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onClick={() => {
                    if (card.timing === 'combat' && isCombatPrepare) {
                      onPlayCombatTactics(card.id);
                    } else if (card.timing === 'anytime' && canUseAnytime) {
                      onPlayAnytimeTactics(card.id);
                    } else {
                      setZoomCardId(card.id);
                    }
                  }}
                >
                  <div className="tactics-card-top">
                    <span className={`tactics-timing-tag ${card.timing}`}>
                      {card.timing === 'combat' ? '⚔️ 전투' : '⚡ 언제든'}
                    </span>
                    <button
                      type="button"
                      className="card-zoom-btn"
                      title="카드 자세히 보기"
                      onClick={(e) => {
                        e.stopPropagation();
                        setZoomCardId(card.id);
                      }}
                    >
                      🔍
                    </button>
                  </div>
                  <div className="tactics-card-title">{card.name}</div>
                  <div className="tactics-card-desc">{card.description}</div>

                  {usableNow && (
                    <span className="fan-status-badge run">
                      {card.timing === 'combat' ? '클릭 투입' : '클릭 발동'}
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {zoomCard && (
        <div className="modal-backdrop" onClick={() => setZoomCardId(null)}>
          <div
            className="modal-card"
            style={{ maxWidth: '420px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-head">
              <strong>{zoomCard.name}</strong>
              <button
                onClick={() => setZoomCardId(null)}
                className="mini-action-btn"
              >
                닫기 ✕
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13.5px' }}>
              <span className={`tactics-timing-tag ${zoomCard.timing}`} style={{ alignSelf: 'flex-start' }}>
                {zoomCard.timing === 'combat' ? '⚔️ 전투 중 사용' : '⚡ 언제든 사용 가능'}
              </span>
              <p style={{ margin: 0, lineHeight: 1.55, color: '#e2e8f0' }}>
                {zoomCard.description}
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
