import {
  MAX_TRACK_STEP,
  TRACK_DEVELOPMENT_MAP,
  TRACK_TIERS,
} from '../data/board';
import { TRACK_META } from '../data/factions';
import { SHIPS } from '../data/ships';
import type {
  GameState,
  ShipInstance,
  TrackType,
} from '../types/game';
import { cloneRegions } from './helpers';
import { getAdjacentRegionIds } from './hex';

export interface UnityStepHooks {
  onAdvanceEvent: (state: GameState, steps: number) => GameState;
  onStartUnityCombat: (state: GameState, regionId: number) => GameState;
  onFinishTurnAfterUnity: (state: GameState) => GameState;
  onAddLog: (
    state: GameState,
    message: string,
    tone?: 'info' | 'good' | 'warn' | 'danger' | 'unity',
    detail?: string
  ) => GameState;
}

// 유니티 솔로 AI 1턴 실행
export function executeUnityTurn(
  state: GameState,
  hooks: UnityStepHooks
): GameState {
  if (!state.unity.enabled || state.phase === 'game_over') {
    return hooks.onFinishTurnAfterUnity(state);
  }

  let next: GameState = {
    ...state,
    unity: {
      ...state.unity,
      tracks: { ...state.unity.tracks },
      ships: state.unity.ships.map((s) => ({ ...s })),
    },
    regions: cloneRegions(state.regions),
  };

  // 액션 카드 1장 뽑기 (없으면 셔플 순환)
  const deck = [...next.unityDeck];
  const card = deck.shift() ?? next.unityDeck[0];
  if (card) deck.push(card);
  next.unityDeck = deck;
  next.unity.lastActionCardId = card.id;

  // 명령 휠 회전
  next.unity.commandWheelPos =
    (next.unity.commandWheelPos + card.wheelStep) % 6;

  next = hooks.onAddLog(
    next,
    `[유니티 명령] ${card.name} (휠 ${next.unity.commandWheelPos + 1}번 칸)`,
    'unity',
    card.description
  );

  // 1) 유니티 탐사선 기동
  const activeRegions = next.regions.filter((r) => r.isActive);
  for (let s = 0; s < card.moveProbeSteps; s++) {
    const adjIds = getAdjacentRegionIds(activeRegions, next.unity.probeRegionId);
    if (adjIds.length > 0) {
      // 아직 유니티가 없는 활성 행성/기지를 우선 탐색
      const preferred =
        adjIds.find((id) => {
          const r = next.regions.find((reg) => reg.id === id);
          return r && r.kind !== 'nebula' && !r.development;
        }) ?? adjIds[0];
      next.unity.probeRegionId = preferred;
    }
  }

  // 2) 함대 출격 또는 격납고가 비었으면 귀환
  const bayShips = next.unity.ships.filter((s) => s.location === 'bay');
  if (bayShips.length === 0) {
    // 유니티 함선 전체 귀환 + 엔진 점수
    next.unity.ships = next.unity.ships.map((s) => ({
      ...s,
      location: 'bay',
      regionId: null,
    }));
    const returnVp =
      next.unity.difficulty === 'hard'
        ? 3
        : next.unity.difficulty === 'normal'
          ? 2
          : 1;
    next.unity.vp += returnVp;
    next = hooks.onAddLog(
      next,
      `[유니티 귀환] 모든 유니티 함대가 정거장으로 귀환하며 +${returnVp} VP를 얻었습니다.`,
      'unity'
    );
  } else {
    const chosenShip: ShipInstance =
      bayShips.find((s) => s.type === card.shipToLaunch) ?? bayShips[0];

    // 목표 구역 선정: 탐사선 구역 또는 미개발 행성 우선 (어려움은 플레이어 함선 견제 포함)
    const candidateRegions = activeRegions.filter((r) =>
      chosenShip.type === 'science' ? true : r.kind !== 'nebula'
    );

    let targetRegion = candidateRegions.find(
      (r) => r.id === next.unity.probeRegionId
    );
    if (!targetRegion || chosenShip.type === 'fighter') {
      const playerOccupied = candidateRegions.find((r) =>
        next.players.some((p) =>
          p.ships.some((sh) => sh.location === 'board' && sh.regionId === r.id)
        )
      );
      if (chosenShip.type === 'fighter' && playerOccupied) {
        targetRegion = playerOccupied;
      } else {
        targetRegion =
          candidateRegions.find(
            (r) => r.kind === 'planet' && !r.development
          ) ??
          candidateRegions[0] ??
          activeRegions[0];
      }
    }

    if (targetRegion) {
      chosenShip.location = 'board';
      chosenShip.regionId = targetRegion.id;
      next = hooks.onAddLog(
        next,
        `[유니티 출격] ${SHIPS[chosenShip.type].name} 1척이 [${targetRegion.name}] 구역에 배치되었습니다.`,
        'unity'
      );

      // 개발 건설 시도
      if (
        card.buildDevIfPossible &&
        targetRegion.kind === 'planet' &&
        !targetRegion.development &&
        targetRegion.planetColor
      ) {
        const devType = TRACK_DEVELOPMENT_MAP[targetRegion.planetColor];
        chosenShip.location = 'populated';
        chosenShip.regionId = targetRegion.id;
        targetRegion.development = {
          id: `uni_dev_${Date.now()}_${targetRegion.id}`,
          type: devType,
          ownerId: 'unity',
          regionId: targetRegion.id,
        };
        next.unity.developmentsCount += 1;
        const devTrack: TrackType = targetRegion.planetColor;
        next.unity.tracks[devTrack] = Math.min(
          MAX_TRACK_STEP,
          next.unity.tracks[devTrack] + 1
        );
        const buildVp = next.unity.difficulty === 'easy' ? 2 : 3;
        next.unity.vp += buildVp;
        next = hooks.onAddLog(
          next,
          `[유니티 개발] [${targetRegion.name}]에 ${TRACK_META[devTrack].devName} 건설 (+${buildVp} VP · ${TRACK_META[devTrack].label} +1)`,
          'unity'
        );
      }

      // 플레이어 함선이 같은 구역에 있으면 유니티 vs 플레이어 전투 발생!
      const hasPlayerShip = next.players.some((p) =>
        p.ships.some(
          (sh) => sh.location === 'board' && sh.regionId === targetRegion.id
        )
      );
      if (hasPlayerShip) {
        next = hooks.onStartUnityCombat(next, targetRegion.id);
      }
    }
  }

  // 3) 유니티 진척 트랙 전진 (난이도 반영)
  const tr = card.focusTrack;
  if (next.unity.tracks[tr] < MAX_TRACK_STEP) {
    next.unity.tracks[tr] += 1;
    const bonusVp =
      TRACK_TIERS[next.unity.tracks[tr]].eventTrigger ||
      next.unity.difficulty === 'hard'
        ? 2
        : 1;
    next.unity.vp += bonusVp;
    next = hooks.onAddLog(
      next,
      `[유니티 트랙] ${TRACK_META[tr].label} 트랙 ${next.unity.tracks[tr]}단계 도달 (+${bonusVp} VP)`,
      'unity'
    );
  }

  if (next.unity.difficulty === 'hard' && next.round % 2 === 1) {
    const extraTrack: TrackType = 'supremacy';
    if (next.unity.tracks[extraTrack] < MAX_TRACK_STEP) {
      next.unity.tracks[extraTrack] += 1;
      next.unity.vp += 1;
    }
  }

  // 4) 사건 마커 전진 (아직 대기 중 인터랙션이 없을 때)
  if (card.advanceEvent && !next.pendingInteraction) {
    next = hooks.onAdvanceEvent(next, 1);
  }

  // 전투나 사건 모달이 열려 있다면 사용자가 해결한 뒤 턴 마무리
  if (next.pendingInteraction) {
    return next;
  }

  return hooks.onFinishTurnAfterUnity(next);
}
