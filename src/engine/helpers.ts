import {
  DEVELOPMENT_TRACK_MAP,
  MAX_TRACK_STEP,
  TRACK_TIERS,
} from '../data/board';
import { SHIPS } from '../data/ships';
import type {
  FactionId,
  GameState,
  HexRegionState,
  PlayerState,
  ResourceBundle,
  ResourceType,
  ScoreBreakdown,
  ShipType,
  TrackType,
} from '../types/game';
import { getAdjacentRegionIds } from './hex';

export function cloneRegions(regions: HexRegionState[]): HexRegionState[] {
  return regions.map((r) => ({
    ...r,
    produceResources: r.produceResources ? { ...r.produceResources } : undefined,
    devCost: r.devCost ? { ...r.devCost } : undefined,
    development: r.development ? { ...r.development } : null,
  }));
}

export function clonePlayer(p: PlayerState): PlayerState {
  return {
    ...p,
    resources: { ...p.resources },
    tracks: { ...p.tracks },
    ships: p.ships.map((s) => ({ ...s })),
    modules: p.modules.map((m) => ({
      ...m,
      cost: { ...m.cost },
      gainResources: m.gainResources ? { ...m.gainResources } : undefined,
    })),
    tacticsHand: [...p.tacticsHand],
  };
}

// 크레딧으로 티타늄/나노카본/얼음을 만능 대체할 수 있는지 확인
export function canAffordCost(
  resources: Record<ResourceType, number>,
  cost: ResourceBundle,
  genericDiscount = 0
): boolean {
  let neededWildCredits = 0;
  let remainingDiscount = genericDiscount;

  // 할인 먼저 적용 (티타늄 -> 나노카본 -> 얼음 -> 에너지 -> 크레딧 순)
  const keys: ResourceType[] = [
    'titanium',
    'nanocarbon',
    'ice',
    'energy',
    'credits',
  ];
  const adjusted: ResourceBundle = { ...cost };
  for (const k of keys) {
    if (remainingDiscount <= 0) break;
    const amt = adjusted[k] ?? 0;
    if (amt > 0) {
      const cut = Math.min(amt, remainingDiscount);
      adjusted[k] = amt - cut;
      remainingDiscount -= cut;
    }
  }

  const reqEnergy = adjusted.energy ?? 0;
  if (resources.energy < reqEnergy) return false;

  const wildEligible: ('titanium' | 'nanocarbon' | 'ice')[] = [
    'titanium',
    'nanocarbon',
    'ice',
  ];
  for (const k of wildEligible) {
    const req = adjusted[k] ?? 0;
    if (resources[k] < req) {
      neededWildCredits += req - resources[k];
    }
  }

  const reqCredits = adjusted.credits ?? 0;
  return resources.credits >= reqCredits + neededWildCredits;
}

// 비용 차감 (모자라는 티타늄/나노카본/얼음은 크레딧으로 자동 대체)
export function spendCost(
  resources: Record<ResourceType, number>,
  cost: ResourceBundle,
  genericDiscount = 0
): Record<ResourceType, number> {
  const next = { ...resources };
  let remainingDiscount = genericDiscount;
  const keys: ResourceType[] = [
    'titanium',
    'nanocarbon',
    'ice',
    'energy',
    'credits',
  ];
  const adjusted: ResourceBundle = { ...cost };

  for (const k of keys) {
    if (remainingDiscount <= 0) break;
    const amt = adjusted[k] ?? 0;
    if (amt > 0) {
      const cut = Math.min(amt, remainingDiscount);
      adjusted[k] = amt - cut;
      remainingDiscount -= cut;
    }
  }

  next.energy -= adjusted.energy ?? 0;
  next.credits -= adjusted.credits ?? 0;

  const wildEligible: ('titanium' | 'nanocarbon' | 'ice')[] = [
    'titanium',
    'nanocarbon',
    'ice',
  ];
  for (const k of wildEligible) {
    const req = adjusted[k] ?? 0;
    if (next[k] >= req) {
      next[k] -= req;
    } else {
      const deficit = req - next[k];
      next[k] = 0;
      next.credits = Math.max(0, next.credits - deficit);
    }
  }
  return next;
}

export function addResources(
  resources: Record<ResourceType, number>,
  gain?: ResourceBundle
): Record<ResourceType, number> {
  if (!gain) return resources;
  const next = { ...resources };
  (Object.entries(gain) as [ResourceType, number | undefined][]).forEach(
    ([k, v]) => {
      if (v) next[k] += v;
    }
  );
  return next;
}

export function getTotalResourcesCount(
  resources: Record<ResourceType, number>
): number {
  return (
    resources.energy +
    resources.titanium +
    resources.nanocarbon +
    resources.ice +
    resources.credits
  );
}

// 아무 자원 2개 소모 (에너지/티타늄/나노카본/얼음/크레딧 중 가장 많은 순)
export function spendAnyResources(
  resources: Record<ResourceType, number>,
  count: number
): Record<ResourceType, number> {
  const next = { ...resources };
  for (let i = 0; i < count; i++) {
    const order: ResourceType[] = [
      'ice',
      'nanocarbon',
      'titanium',
      'energy',
      'credits',
    ];
    order.sort((a, b) => next[b] - next[a]);
    const best = order[0];
    if (next[best] > 0) next[best] -= 1;
  }
  return next;
}

export function getShipBuildCost(
  shipType: ShipType,
  factionId: FactionId
): ResourceBundle {
  const base = { ...SHIPS[shipType].cost };
  if (factionId === 'arkanoan' && (base.titanium ?? 0) > 0) {
    base.titanium = (base.titanium ?? 0) - 1;
  }
  return base;
}

// 특정 구역 및 인접 구역에 소유한 개발 건물 보너스 주사위 수
export function getAdjacentDevDiceBonus(
  state: GameState,
  regionId: number,
  ownerId: string
): number {
  const adjIds = getAdjacentRegionIds(state.regions, regionId);
  const checkIds = [regionId, ...adjIds];
  return state.regions.filter(
    (r) =>
      checkIds.includes(r.id) && r.development && r.development.ownerId === ownerId
  ).length;
}

// 5대 진척 트랙 + 개발 건물 배수 + 모듈 + 자원 보너스 최종 점수 계산
export function calculatePlayerScoreBreakdown(
  state: GameState,
  player: PlayerState
): ScoreBreakdown {
  let trackVp = 0;
  let developmentMultiplierVp = 0;

  const devCounts: Record<TrackType, number> = {
    science: 0,
    industry: 0,
    commerce: 0,
    civilization: 0,
    supremacy: 0,
  };
  for (const r of state.regions) {
    if (r.development && r.development.ownerId === player.id) {
      const tr = DEVELOPMENT_TRACK_MAP[r.development.type];
      devCounts[tr] += 1;
    }
  }

  (Object.keys(player.tracks) as TrackType[]).forEach((tr) => {
    const step = Math.min(MAX_TRACK_STEP, player.tracks[tr]);
    const tier = TRACK_TIERS[step];
    trackVp += tier.baseEndVp;
    developmentMultiplierVp += devCounts[tr] * tier.devMultiplier;
  });

  const moduleVp = player.modules
    .filter((m) => !m.damaged)
    .reduce((sum, m) => sum + m.endGameVp, 0);

  // 남은 자원 3개당 +1 VP (상업 3단계 이상이면 2개당 +1 VP)
  const divisor = player.tracks.commerce >= 3 ? 2 : 3;
  const resourceBonusVp = Math.floor(
    getTotalResourcesCount(player.resources) / divisor
  );

  return {
    inGameVp: player.vp,
    trackVp,
    developmentMultiplierVp,
    moduleVp,
    resourceBonusVp,
    totalVp:
      player.vp +
      trackVp +
      developmentMultiplierVp +
      moduleVp +
      resourceBonusVp,
  };
}

export function calculateUnityScoreBreakdown(state: GameState): ScoreBreakdown {
  const u = state.unity;
  let trackVp = 0;
  let developmentMultiplierVp = 0;

  const devCounts: Record<TrackType, number> = {
    science: 0,
    industry: 0,
    commerce: 0,
    civilization: 0,
    supremacy: 0,
  };
  for (const r of state.regions) {
    if (r.development && r.development.ownerId === 'unity') {
      const tr = DEVELOPMENT_TRACK_MAP[r.development.type];
      devCounts[tr] += 1;
    }
  }

  (Object.keys(u.tracks) as TrackType[]).forEach((tr) => {
    const step = Math.min(MAX_TRACK_STEP, u.tracks[tr]);
    const tier = TRACK_TIERS[step];
    trackVp += tier.baseEndVp;
    developmentMultiplierVp += devCounts[tr] * tier.devMultiplier;
  });

  return {
    inGameVp: u.vp,
    trackVp,
    developmentMultiplierVp,
    moduleVp: 0,
    resourceBonusVp: 0,
    totalVp: u.vp + trackVp + developmentMultiplierVp,
  };
}
