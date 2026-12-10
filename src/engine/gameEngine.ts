import {
  MAX_TRACK_STEP,
  TRACK_DEVELOPMENT_MAP,
  TRACK_TIERS,
  createInitialRegions,
} from '../data/board';
import {
  EVENT_CARDS,
  STATION_MODULES,
  TACTICS_CARDS,
  UNITY_ACTION_CARDS,
  createInitialTacticsDeck,
} from '../data/cards';
import { FACTIONS, TRACK_META } from '../data/factions';
import { RAIDERS, getRaiderDefByClass } from '../data/raiders';
import { SHIPS } from '../data/ships';
import type {
  GameLogEntry,
  GameSetupConfig,
  GameState,
  HexRegionState,
  PlayerState,
  RaiderInstance,
  ShipInstance,
  ShipType,
  TrackType,
} from '../types/game';
import {
  addResources,
  calculatePlayerScoreBreakdown,
  calculateUnityScoreBreakdown,
  canAffordCost,
  clonePlayer,
  cloneRegions,
  getAdjacentDevDiceBonus,
  getShipBuildCost,
  getTotalResourcesCount,
  spendAnyResources,
  spendCost,
} from './helpers';
import {
  getAdjacentRegionIds,
  getReachableLaunchRegions,
  isRegionOccupiedByHostile,
} from './hex';
import { executeUnityTurn } from './unityAi';

let uidCounter = 1;
function nextUid(prefix: string): string {
  uidCounter += 1;
  return `${prefix}_${uidCounter}`;
}

export function addLog(
  state: GameState,
  message: string,
  tone: GameLogEntry['tone'] = 'info',
  detail?: string
): GameState {
  const entry: GameLogEntry = {
    id: nextUid('log'),
    round: state.round,
    message,
    detail,
    tone,
  };
  return {
    ...state,
    logs: [entry, ...state.logs].slice(0, 60),
  };
}

function createInitialShipsForPlayer(ownerId: string): ShipInstance[] {
  const ships: ShipInstance[] = [];
  const addType = (type: ShipType, count: number) => {
    for (let i = 0; i < count; i++) {
      ships.push({
        id: nextUid(`ship_${ownerId}_${type}`),
        type,
        ownerId,
        regionId: null,
        location: 'bay',
        hasShield: type === 'cruiser',
      });
    }
  };
  addType('transport', SHIPS.transport.startInBay);
  addType('fighter', SHIPS.fighter.startInBay);
  addType('science', SHIPS.science.startInBay);
  return ships;
}

function createPlayerState(
  id: string,
  name: string,
  factionId: GameSetupConfig['faction1'],
  tacticsDeck: string[]
): PlayerState {
  const f = FACTIONS[factionId];
  const initialHand: string[] = [];
  for (let i = 0; i < 2; i++) {
    const drawn = tacticsDeck.shift();
    if (drawn) initialHand.push(drawn);
  }
  return {
    id,
    name,
    factionId,
    vp: 0,
    resources: {
      energy: f.startingResources.energy ?? 1,
      titanium: f.startingResources.titanium ?? 1,
      nanocarbon: f.startingResources.nanocarbon ?? 1,
      ice: f.startingResources.ice ?? 1,
      credits: f.startingResources.credits ?? 1,
    },
    leadersAvailable: 4,
    leadersTotal: 4,
    tracks: {
      science: f.startingTracks.science ?? 0,
      industry: f.startingTracks.industry ?? 0,
      commerce: f.startingTracks.commerce ?? 0,
      civilization: f.startingTracks.civilization ?? 0,
      supremacy: f.startingTracks.supremacy ?? 0,
    },
    ships: createInitialShipsForPlayer(id),
    modules: [],
    tacticsHand: initialHand,
    builtDevelopmentCount: 0,
  };
}

export function createInitialGameState(
  config: GameSetupConfig = {
    mode: 'solo',
    faction1: 'arkanoan',
    faction2: 'wolfguardian',
    unityDifficulty: 'normal',
    targetVp: 50,
  }
): GameState {
  const tacticsDeck = createInitialTacticsDeck();
  const players: PlayerState[] = [
    createPlayerState('p0', '사령관 (나)', config.faction1, tacticsDeck),
  ];

  if (config.mode === 'hotseat2p') {
    const secondFaction =
      config.faction2 === config.faction1 ? 'wolfguardian' : config.faction2;
    players.push(
      createPlayerState('p1', '플레이어 2', secondFaction, tacticsDeck)
    );
  }

  const diffOffset =
    config.unityDifficulty === 'hard'
      ? 1
      : config.unityDifficulty === 'normal'
        ? 0
        : 0;

  const unityShips: ShipInstance[] = [
    { id: nextUid('u_tr1'), type: 'transport', ownerId: 'unity', regionId: null, location: 'bay' },
    { id: nextUid('u_tr2'), type: 'transport', ownerId: 'unity', regionId: null, location: 'bay' },
    { id: nextUid('u_ft1'), type: 'fighter', ownerId: 'unity', regionId: null, location: 'bay' },
    { id: nextUid('u_sc1'), type: 'science', ownerId: 'unity', regionId: null, location: 'bay' },
    {
      id: nextUid('u_cr1'),
      type: 'cruiser',
      ownerId: 'unity',
      regionId: null,
      location: 'bay',
      hasShield: true,
    },
  ];

  const allModules = STATION_MODULES.map((m) => ({ ...m }));
  const market = allModules.slice(0, 4);
  const deck = allModules.slice(4);

  const initialRaiders: RaiderInstance[] = [
    { id: nextUid('rd_init1'), defId: 'raider_vorticon', regionId: 13 },
    { id: nextUid('rd_init2'), defId: 'raider_pulse', regionId: 15 },
  ];

  const state: GameState = {
    round: 1,
    mode: config.mode,
    phase: 'player_turn',
    targetVp: config.targetVp,
    finalRoundTriggeredBy: null,
    finalTurnsRemaining: 0,
    activePlayerIndex: 0,
    players,
    unity: {
      enabled: config.mode === 'solo',
      difficulty: config.unityDifficulty,
      name: '유니티 오토마',
      vp: config.unityDifficulty === 'hard' ? 4 : 0,
      commandWheelPos: 0,
      probeRegionId: 1,
      tracks: {
        science: diffOffset,
        industry: diffOffset,
        commerce: diffOffset,
        civilization: diffOffset,
        supremacy: config.unityDifficulty === 'hard' ? 2 : diffOffset,
      },
      ships: unityShips,
      developmentsCount: 0,
      damagedModulesPenalty: 0,
      lastActionCardId: null,
    },
    regions: createInitialRegions(),
    raiders: initialRaiders,
    moduleMarket: market,
    moduleDeck: deck,
    tacticsDeck,
    tacticsDiscard: [],
    eventTrackPos: 0,
    eventTrackMax: 4,
    eventDeck: [...EVENT_CARDS],
    unityDeck: [...UNITY_ACTION_CARDS],
    pendingInteraction: null,
    lastCombatRegionId: null,
    gameResult: { status: 'playing', reason: '' },
    logs: [],
  };

  return addLog(
    state,
    `[게임 시작] 목표 승점 ${config.targetVp}점 · ${FACTIONS[config.faction1].name} 함대가 발진 대기 중입니다.`,
    'good'
  );
}

// 전술 카드 1장 뽑기 헬퍼
function drawTacticsCardsToPlayer(
  state: GameState,
  playerIndex: number,
  count: number
): GameState {
  const deck = [...state.tacticsDeck];
  const discard = [...state.tacticsDiscard];
  const players = state.players.map(clonePlayer);
  const p = players[playerIndex];

  for (let i = 0; i < count; i++) {
    if (deck.length === 0 && discard.length > 0) {
      deck.push(...discard.splice(0, discard.length));
    }
    const card = deck.shift();
    if (card) p.tacticsHand.push(card);
  }
  return {
    ...state,
    players,
    tacticsDeck: deck,
    tacticsDiscard: discard,
  };
}

// 진척 트랙 1칸 전진 (+ 즉시 보상 및 사건 마커 트리거)
export function advancePlayerTrack(
  state: GameState,
  playerIndex: number,
  track: TrackType,
  steps = 1
): GameState {
  let next = state;
  let eventSteps = 0;

  for (let s = 0; s < steps; s++) {
    const players = next.players.map(clonePlayer);
    const p = players[playerIndex];
    if (p.tracks[track] >= MAX_TRACK_STEP) break;

    p.tracks[track] += 1;
    const step = p.tracks[track];
    const tier = TRACK_TIERS[step];

    // 칸별 즉시 보상
    if (step === 1) p.resources.credits += 1;
    else if (step === 2) {
      next = { ...next, players };
      next = drawTacticsCardsToPlayer(next, playerIndex, 1);
      if (tier.eventTrigger) eventSteps += 1;
      next = addLog(
        next,
        `[${p.name}] ${TRACK_META[track].label} 트랙 ${step}단계! (${tier.instantReward})`,
        'good'
      );
      continue;
    } else if (step === 3) p.resources.energy += 2;
    else if (step === 4) p.vp += 2;
    else if (step === 5) p.resources.credits += 2;
    else if (step === 6) p.vp += 3;
    else if (step === 7) p.resources.credits += 2;
    else if (step === 8) {
      next = { ...next, players };
      next = drawTacticsCardsToPlayer(next, playerIndex, 2);
      if (tier.eventTrigger) eventSteps += 1;
      next = addLog(
        next,
        `[${p.name}] ${TRACK_META[track].label} 트랙 ${step}단계! (${tier.instantReward})`,
        'good'
      );
      continue;
    } else if (step === 9) p.vp += 4;
    else if (step === 10) p.vp += 5;

    if (tier.eventTrigger) eventSteps += 1;

    next = addLog(
      { ...next, players },
      `[${p.name}] ${TRACK_META[track].label} 트랙 ${step}단계 도달! (${tier.instantReward ?? ''})`,
      'good'
    );
  }

  if (eventSteps > 0) {
    next = advanceEventTrack(next, eventSteps);
  }
  return next;
}

// 사건 트랙 전진 & 사건 카드 발동
export function advanceEventTrack(state: GameState, steps = 1): GameState {
  if (state.finalRoundTriggeredBy || state.phase === 'game_over') {
    return state;
  }

  let next = { ...state, eventTrackPos: state.eventTrackPos + steps };
  if (next.eventTrackPos < next.eventTrackMax) {
    return next;
  }

  // 사건 발동! 마커 리셋
  next.eventTrackPos = 0;
  const deck = [...next.eventDeck];
  const eventCard = deck.shift() ?? EVENT_CARDS[0];
  deck.push(eventCard);
  next.eventDeck = deck;

  const track = eventCard.scoringTrack;
  const players = next.players.map(clonePlayer);
  const scoreChunks: string[] = [];

  for (const p of players) {
    const damagedCount = p.modules.filter((m) => m.damaged).length;
    const raw = p.tracks[track];
    const gained = Math.max(0, raw - damagedCount);
    p.vp += gained;
    scoreChunks.push(`${p.name} +${gained}VP`);
  }

  let unity = { ...next.unity };
  if (unity.enabled) {
    const uGained = Math.max(0, unity.tracks[track] - unity.damagedModulesPenalty);
    unity.vp += uGained;
    scoreChunks.push(`${unity.name} +${uGained}VP`);
  }

  let regions = cloneRegions(next.regions);
  let raiders = [...next.raiders];

  if (eventCard.openOuterPlanet) {
    const locked = regions.find((r) => !r.isActive);
    if (locked) {
      locked.isActive = true;
      next = addLog(
        next,
        `[신세계 개방] 외곽 행성 [${locked.name}]이 성계에 합류했습니다!`,
        'info'
      );
    }
  }

  if (eventCard.spawnRaiderClass) {
    const def = getRaiderDefByClass(eventCard.spawnRaiderClass);
    const activePlanets = regions.filter((r) => r.isActive && r.kind === 'planet');
    const spawnTarget =
      activePlanets.find((pl) => !raiders.some((rd) => rd.regionId === pl.id)) ??
      activePlanets[0];
    if (spawnTarget) {
      raiders.push({
        id: nextUid('rd_evt'),
        defId: def.id,
        regionId: spawnTarget.id,
      });
      next = addLog(
        next,
        `[약탈자 출현] ${def.raiderClass}급 ${def.name}이(가) [${spawnTarget.name}]에 출몰했습니다!`,
        'danger'
      );
    }
  }

  const summary = `${TRACK_META[track].label} 트랙 결산 → ${scoreChunks.join(' / ')}`;
  next = {
    ...next,
    players,
    unity,
    regions,
    raiders,
    pendingInteraction: {
      type: 'resolve_event',
      eventCard,
      scoresSummary: summary,
    },
  };
  return addLog(next, `[사건 발생] ${eventCard.name}: ${summary}`, 'warn');
}

export function confirmEventResolution(state: GameState): GameState {
  if (state.pendingInteraction?.type !== 'resolve_event') return state;
  const next: GameState = { ...state, pendingInteraction: null };
  if (next.phase === 'unity_turn') {
    return finishTurnAfterUnity(next);
  }
  return completeActivePlayerTurn(next);
}

// =====================================================================
// 발사 턴 (Launch Ship) & 구역 액션
// =====================================================================

export function openLaunchShipPicker(
  state: GameState,
  regionId: number
): GameState {
  if (state.phase !== 'player_turn' && state.phase !== 'final_round') return state;
  if (state.pendingInteraction) return state;
  return {
    ...state,
    pendingInteraction: {
      type: 'choose_ship_to_launch',
      regionId,
    },
  };
}

export function cancelPendingInteraction(state: GameState): GameState {
  if (!state.pendingInteraction) return state;
  if (state.pendingInteraction.type === 'resolve_combat') return state;
  if (state.pendingInteraction.type === 'resolve_event') return state;
  if (state.pendingInteraction.type === 'return_activate_modules') return state;
  return { ...state, pendingInteraction: null };
}

export function launchShipToRegion(
  state: GameState,
  regionId: number,
  shipType: ShipType,
  useCruiserJump = false
): GameState {
  if (state.phase !== 'player_turn' && state.phase !== 'final_round') return state;
  const idx = state.activePlayerIndex;
  const player = state.players[idx];
  const region = state.regions.find((r) => r.id === regionId && r.isActive);
  if (!player || !region) return state;

  const reachable = getReachableLaunchRegions(
    state,
    idx,
    shipType,
    useCruiserJump
  );
  if (!reachable.includes(regionId)) {
    return addLog(
      state,
      `[${region.name}]은(는) ${SHIPS[shipType].name}의 출격 사거리/조건 밖입니다.`,
      'warn'
    );
  }

  const bayShip = player.ships.find(
    (s) => s.location === 'bay' && s.type === shipType
  );
  if (!bayShip) {
    return addLog(
      state,
      `발진 격납고에 ${SHIPS[shipType].name}이(가) 남아 있지 않습니다.`,
      'warn'
    );
  }

  const players = state.players.map(clonePlayer);
  const curP = players[idx];
  if (shipType === 'cruiser' && useCruiserJump) {
    curP.resources.energy -= 1;
  }

  const movedShip = curP.ships.find((s) => s.id === bayShip.id)!;
  movedShip.location = 'board';
  movedShip.regionId = regionId;

  let next: GameState = {
    ...state,
    players,
    pendingInteraction: null,
  };

  next = addLog(
    next,
    `[${curP.name}] ${SHIPS[shipType].name}을(를) [${region.name}] 구역으로 출격!`,
    'info'
  );

  // 구역 효과 처리
  if (region.kind === 'planet') {
    const pPlayers = next.players.map(clonePlayer);
    const pReg = cloneRegions(next.regions);
    const targetP = pPlayers[idx];
    const targetReg = pReg.find((r) => r.id === regionId)!;

    targetP.resources = addResources(targetP.resources, targetReg.produceResources);
    let moonMsg = '';
    if (targetReg.moonResource && !targetReg.moonClaimedBy) {
      targetReg.moonClaimedBy = targetP.id;
      targetP.resources[targetReg.moonResource] += 1;
      targetP.vp += 1;
      moonMsg = ` · 위성 최초 점령(+1 VP & 자원+1)!`;
    }
    next = { ...next, players: pPlayers, regions: pReg };
    next = addLog(
      next,
      `[${targetReg.name}] 자원 채집 완료${moonMsg}`,
      'good'
    );
  } else if (region.kind === 'nebula') {
    const nPlayers = next.players.map(clonePlayer);
    const targetP = nPlayers[idx];
    targetP.resources.energy += 2;
    if (targetP.factionId === 'nebulon') {
      targetP.resources.energy += 1;
      targetP.resources.ice += 1;
    }
    next = drawTacticsCardsToPlayer({ ...next, players: nPlayers }, idx, 1);
    next = addLog(
      next,
      `[${region.name}] 성운 항해 보상: 에너지 +${targetP.factionId === 'nebulon' ? 3 : 2} & 전술 카드 1장!`,
      'good'
    );
  } else if (region.kind === 'alliance_base' && region.allianceBaseId) {
    next = enterAllianceBaseAction(next, idx, region);
  }

  // 전투 발생 여부 확인 (해당 구역 적 함선/약탈자 또는 인접 약탈자 요격)
  if (!next.pendingInteraction) {
    const combatState = checkAndTriggerCombatAfterLaunch(next, idx, regionId);
    if (combatState) return combatState;
    return completeActivePlayerTurn(next);
  }

  // 기지/구매 인터랙션이 끝난 뒤 전투를 확인하도록 lastCombatRegionId에 기록
  if (isRegionOccupiedByHostile(next, regionId, curP.id) || findInterceptingRaider(next, regionId)) {
    next.lastCombatRegionId = regionId;
  }
  return next;
}

function enterAllianceBaseAction(
  state: GameState,
  playerIndex: number,
  region: HexRegionState
): GameState {
  const baseId = region.allianceBaseId!;
  if (baseId === 'shipyard') {
    return {
      ...state,
      pendingInteraction: {
        type: 'alliance_shipyard',
        playerIndex,
        regionId: region.id,
      },
    };
  }
  if (baseId === 'trade_hub') {
    const p = state.players[playerIndex];
    if (getTotalResourcesCount(p.resources) < 2) {
      return addLog(state, '[무역 허브] 자원이 2개 미만이라 거래를 건너뜁니다.', 'warn');
    }
    const players = state.players.map(clonePlayer);
    players[playerIndex].resources = spendAnyResources(players[playerIndex].resources, 2);
    players[playerIndex].resources.credits += 2;
    return addLog(
      { ...state, players },
      `[무역 허브] 자원 2개를 만능 크레딧 2개로 환전했습니다!`,
      'good'
    );
  }
  if (baseId === 'monolith') {
    const p = state.players[playerIndex];
    if (getTotalResourcesCount(p.resources) < 2) {
      return addLog(state, '[모놀리스] 자원이 2개 미만이라 전술 카드 뽑기를 건너뜁니다.', 'warn');
    }
    const players = state.players.map(clonePlayer);
    players[playerIndex].resources = spendAnyResources(players[playerIndex].resources, 2);
    let next = drawTacticsCardsToPlayer({ ...state, players }, playerIndex, 3);
    return addLog(next, '[고대인의 모놀리스] 자원 2개로 전술 카드 3장을 획득했습니다!', 'good');
  }
  if (baseId === 'maximus_field') {
    const next = advanceEventTrack(state, 1);
    if (next.pendingInteraction?.type === 'resolve_event') return next;
    return {
      ...next,
      pendingInteraction: {
        type: 'buy_module',
        playerIndex,
        allowedTypes: ['science', 'industry'],
        remainingBuys: 2,
        regionId: region.id,
      },
    };
  }
  if (baseId === 'odessa_field') {
    const next = advanceEventTrack(state, 1);
    if (next.pendingInteraction?.type === 'resolve_event') return next;
    return {
      ...next,
      pendingInteraction: {
        type: 'buy_module',
        playerIndex,
        allowedTypes: ['commerce', 'civilization'],
        remainingBuys: 2,
        regionId: region.id,
      },
    };
  }
  if (baseId === 'dev_office') {
    const candidates = getBuildablePlanetIds(state, playerIndex);
    if (candidates.length === 0) {
      return addLog(
        state,
        '[개발청] 현재 개발 가능한(수송선·자원·리더 충족) 행성이 없습니다.',
        'warn'
      );
    }
    return {
      ...state,
      pendingInteraction: {
        type: 'build_development',
        playerIndex,
        candidateRegionIds: candidates,
      },
    };
  }
  return state;
}

// 연맹 기지 - 조선소 (우주선 건조 또는 수리)
export function resolveShipyardAction(
  state: GameState,
  action: 'build' | 'repair' | 'skip',
  shipType?: ShipType
): GameState {
  if (state.pendingInteraction?.type !== 'alliance_shipyard') return state;
  const { playerIndex, regionId } = state.pendingInteraction;
  let next: GameState = { ...state, pendingInteraction: null };

  if (action === 'build' && shipType) {
    const players = next.players.map(clonePlayer);
    const p = players[playerIndex];
    const currentCount = p.ships.filter((s) => s.type === shipType).length;
    if (currentCount >= SHIPS[shipType].maxStock) {
      return addLog(state, `${SHIPS[shipType].name} 보유 최대 한도에 도달했습니다.`, 'warn');
    }
    const cost = getShipBuildCost(shipType, p.factionId);
    if (!canAffordCost(p.resources, cost)) {
      return addLog(state, `${SHIPS[shipType].name} 건조 자원이 부족합니다.`, 'warn');
    }
    p.resources = spendCost(p.resources, cost);

    // 크롤른: 아군 함선이 있는 보드 구역 합류 가능 (기본 첫 보드 아군 구역 합류, 없으면 격납고)
    const allyBoardRegion =
      p.factionId === 'krawln'
        ? p.ships.find((s) => s.location === 'board' && s.regionId !== null)?.regionId ?? null
        : null;

    const newShip: ShipInstance = {
      id: nextUid(`ship_${p.id}_${shipType}`),
      type: shipType,
      ownerId: p.id,
      regionId: allyBoardRegion,
      location: allyBoardRegion !== null ? 'board' : 'bay',
      hasShield: shipType === 'cruiser',
    };
    p.ships.push(newShip);
    next = addLog(
      { ...next, players },
      `[연맹 조선소] ${SHIPS[shipType].name} 1척 건조 완료! (${
        allyBoardRegion !== null ? '크롤른 부화로 전선 즉시 배치' : '발진 격납고 배치'
      })`,
      'good'
    );
  } else if (action === 'repair') {
    const players = next.players.map(clonePlayer);
    const p = players[playerIndex];
    const damagedShip = p.ships.find((s) => s.location === 'repair');
    if (damagedShip) {
      damagedShip.location = 'bay';
      damagedShip.regionId = null;
      next = addLog(
        { ...next, players },
        `[연맹 조선소] 수리 바지선의 ${SHIPS[damagedShip.type].name}을(를) 즉시 수리했습니다!`,
        'good'
      );
    }
  }

  return finishAllianceAndCheckCombat(next, playerIndex, regionId);
}

// 연맹 기지 - 모듈 구매
export function buyStationModule(
  state: GameState,
  moduleId: string
): GameState {
  if (state.pendingInteraction?.type !== 'buy_module') return state;
  const { playerIndex, allowedTypes, remainingBuys, regionId } =
    state.pendingInteraction;
  const mod = state.moduleMarket.find((m) => m.id === moduleId);
  if (!mod || !allowedTypes.includes(mod.type)) return state;

  const players = state.players.map(clonePlayer);
  const p = players[playerIndex];
  const discount = p.factionId === 'darkstar' ? 1 : 0;
  if (!canAffordCost(p.resources, mod.cost, discount)) {
    return addLog(state, `[${mod.name}] 구매 자원이 부족합니다.`, 'warn');
  }

  p.resources = spendCost(p.resources, mod.cost, discount);
  p.modules.push({ ...mod });

  const market = state.moduleMarket.filter((m) => m.id !== moduleId);
  const deck = [...state.moduleDeck];
  const refill = deck.shift();
  if (refill) market.push(refill);

  let next: GameState = {
    ...state,
    players,
    moduleMarket: market,
    moduleDeck: deck,
  };
  next = addLog(next, `[모듈 장착] ${mod.name} 구매 및 정거장 장착 완료!`, 'good');

  if (remainingBuys > 1) {
    next.pendingInteraction = {
      type: 'buy_module',
      playerIndex,
      allowedTypes,
      remainingBuys: remainingBuys - 1,
      regionId,
    };
    return next;
  }

  next.pendingInteraction = null;
  return finishAllianceAndCheckCombat(next, playerIndex, regionId);
}

export function finishBuyingModules(state: GameState): GameState {
  if (state.pendingInteraction?.type !== 'buy_module') return state;
  const { playerIndex, regionId } = state.pendingInteraction;
  const next: GameState = { ...state, pendingInteraction: null };
  return finishAllianceAndCheckCombat(next, playerIndex, regionId);
}

// 수송선 + 자원 + 리더 조건으로 개발 건설 가능한 행성 구역 ID 계산
export function getBuildablePlanetIds(
  state: GameState,
  playerIndex: number
): number[] {
  const p = state.players[playerIndex];
  if (!p || p.leadersAvailable < 1) return [];

  // 규칙: 마지막 남은 이동 가능 우주선으로는 개발 건설 불가
  const movableShips = p.ships.filter(
    (s) => s.location === 'bay' || s.location === 'board'
  );
  if (movableShips.length <= 1) return [];

  return state.regions
    .filter((r) => {
      if (!r.isActive || r.kind !== 'planet' || r.development) return false;
      const hasTransport = p.ships.some(
        (s) =>
          s.type === 'transport' &&
          s.location === 'board' &&
          s.regionId === r.id
      );
      if (!hasTransport) return false;
      if (p.leadersAvailable < (r.devLeadersRequired ?? 1)) return false;
      if (r.devCost && !canAffordCost(p.resources, r.devCost)) return false;
      return true;
    })
    .map((r) => r.id);
}

export function buildDevelopmentOnPlanet(
  state: GameState,
  regionId: number
): GameState {
  const idx =
    state.pendingInteraction?.type === 'build_development'
      ? state.pendingInteraction.playerIndex
      : state.activePlayerIndex;
  const buildable = getBuildablePlanetIds(state, idx);
  if (!buildable.includes(regionId)) {
    return addLog(state, '해당 행성에 개발 건물을 건설할 수 없습니다.', 'warn');
  }

  const players = state.players.map(clonePlayer);
  const regions = cloneRegions(state.regions);
  const p = players[idx];
  const reg = regions.find((r) => r.id === regionId)!;

  if (reg.devCost) {
    p.resources = spendCost(p.resources, reg.devCost);
  }
  const reqLeaders = reg.devLeadersRequired ?? 1;
  p.leadersAvailable = Math.max(0, p.leadersAvailable - reqLeaders);

  // 수송선 1척을 영구 개발 건물로 전환
  const trShip = p.ships.find(
    (s) =>
      s.type === 'transport' &&
      s.location === 'board' &&
      s.regionId === regionId
  )!;
  trShip.location = 'populated';
  trShip.regionId = regionId;

  const track = reg.planetColor ?? 'industry';
  const devType = TRACK_DEVELOPMENT_MAP[track];
  reg.development = {
    id: nextUid('dev'),
    type: devType,
    ownerId: p.id,
    regionId,
  };
  p.builtDevelopmentCount += 1;

  // 인접 구역 포함 리더/개발 밀집도 기반 즉시 VP (기본 2 + 인접 개발/리더당 1, 최대 10)
  const adjIds = getAdjacentRegionIds(regions, regionId);
  const nearbyDevs = regions.filter(
    (r) => adjIds.includes(r.id) && r.development !== null
  ).length;
  const immediateVp = Math.min(10, reqLeaders + 2 + nearbyDevs);
  p.vp += immediateVp;

  // 플루토니아 제국 보너스: 크레딧 +1 & 산업 트랙 +1 추가
  const isPlutonian = p.factionId === 'plutonian';
  if (isPlutonian) {
    p.resources.credits += 1;
  }

  let next: GameState = {
    ...state,
    players,
    regions,
    pendingInteraction: null,
  };

  next = addLog(
    next,
    `[개발 완성] ${reg.name}에 ${TRACK_META[track].devName}(${TRACK_META[track].label}) 건설! (+${immediateVp} VP)`,
    'good'
  );

  next = advancePlayerTrack(next, idx, track, 1);
  if (isPlutonian) {
    next = advancePlayerTrack(next, idx, 'industry', 1);
  }

  return finishAllianceAndCheckCombat(next, idx, regionId);
}

function finishAllianceAndCheckCombat(
  state: GameState,
  playerIndex: number,
  regionId: number
): GameState {
  if (state.pendingInteraction) return state;
  const checkId = state.lastCombatRegionId ?? regionId;
  const next = { ...state, lastCombatRegionId: null };
  const combat = checkAndTriggerCombatAfterLaunch(next, playerIndex, checkId);
  if (combat) return combat;
  return completeActivePlayerTurn(next);
}

// =====================================================================
// 전투 시스템 (타겟팅 자동 재굴림 · 전술 카드 · 약탈자 보상)
// =====================================================================

function findInterceptingRaider(
  state: GameState,
  regionId: number
): RaiderInstance | undefined {
  const adjIds = getAdjacentRegionIds(state.regions, regionId);
  return state.raiders.find((rd) => {
    if (rd.regionId === regionId) return true;
    const def = RAIDERS[rd.defId];
    return def && def.patrolRange >= 1 && adjIds.includes(rd.regionId);
  });
}

function checkAndTriggerCombatAfterLaunch(
  state: GameState,
  playerIndex: number,
  regionId: number
): GameState | null {
  const p = state.players[playerIndex];
  const hasMyShip = p.ships.some(
    (s) => s.location === 'board' && s.regionId === regionId
  );
  if (!hasMyShip) return null;

  // 1) 같은 구역 약탈자
  const sameRaider = state.raiders.find((rd) => rd.regionId === regionId);
  if (sameRaider) {
    return openCombatState(state, regionId, playerIndex, 'raider', undefined, sameRaider.id);
  }

  // 2) 상대 플레이어 함선
  const enemyPlayerIdx = state.players.findIndex(
    (other, oIdx) =>
      oIdx !== playerIndex &&
      other.ships.some((s) => s.location === 'board' && s.regionId === regionId)
  );
  if (enemyPlayerIdx >= 0) {
    return openCombatState(state, regionId, playerIndex, 'player', enemyPlayerIdx);
  }

  // 3) 유니티 함선
  if (
    state.unity.enabled &&
    state.unity.ships.some(
      (s) => s.location === 'board' && s.regionId === regionId
    )
  ) {
    return openCombatState(state, regionId, playerIndex, 'unity');
  }

  // 4) 인접 구역 약탈자 요격 (해당 약탈자가 구역으로 돌입!)
  const adjIds = getAdjacentRegionIds(state.regions, regionId);
  const intercept = state.raiders.find((rd) => adjIds.includes(rd.regionId));
  if (intercept) {
    const raiders = state.raiders.map((rd) =>
      rd.id === intercept.id ? { ...rd, regionId } : rd
    );
    const reg = state.regions.find((r) => r.id === regionId);
    const logged = addLog(
      { ...state, raiders },
      `[약탈자 요격] ${RAIDERS[intercept.defId].name}이(가) [${reg?.name ?? ''}] 구역으로 돌입해 교전이 발생합니다!`,
      'danger'
    );
    return openCombatState(logged, regionId, playerIndex, 'raider', undefined, intercept.id);
  }

  return null;
}

function openCombatState(
  state: GameState,
  regionId: number,
  attackerPlayerIndex: number,
  defenderType: 'player' | 'unity' | 'raider',
  defenderPlayerIndex?: number,
  raiderId?: string
): GameState {
  const attackerTargeting = computePlayerTargeting(state, attackerPlayerIndex, regionId);
  const defenderTargeting =
    defenderType === 'player' && defenderPlayerIndex !== undefined
      ? computePlayerTargeting(state, defenderPlayerIndex, regionId)
      : 1;

  return {
    ...state,
    pendingInteraction: {
      type: 'resolve_combat',
      regionId,
      attackerPlayerIndex,
      defenderType,
      defenderPlayerIndex,
      raiderId,
      phase: 'prepare',
      attackerDiceRaw: [],
      attackerDiceFinal: [],
      attackerRerolled: false,
      attackerBonus: 0,
      attackerTargeting,
      defenderDiceRaw: [],
      defenderDiceFinal: [],
      defenderBonus: 0,
      defenderTargeting,
      playedTacticsIds: [],
      wolfHowlUsed: false,
    },
  };
}

function computePlayerTargeting(
  state: GameState,
  playerIndex: number,
  regionId: number
): number {
  const p = state.players[playerIndex];
  const shipsInRegion = p.ships.filter(
    (s) => s.location === 'board' && s.regionId === regionId
  );
  let t = Math.max(1, shipsInRegion.length);
  if (
    p.factionId === 'krawln' &&
    shipsInRegion.some((s) => s.type === 'fighter')
  ) {
    t += 1;
  }
  return Math.min(6, t);
}

function countPlayerCombatDice(
  state: GameState,
  playerIndex: number,
  regionId: number,
  extraDiceFromCards: number
): { diceCount: number; cruiserBonus: number } {
  const p = state.players[playerIndex];
  const shipsInRegion = p.ships.filter(
    (s) => s.location === 'board' && s.regionId === regionId
  );
  let weapons = shipsInRegion.reduce((sum, s) => {
    let w = SHIPS[s.type].weapons;
    if (p.factionId === 'plutonian' && s.type === 'cruiser') w += 1;
    return sum + w;
  }, 0);

  if (
    p.factionId === 'nebulon' &&
    shipsInRegion.some((s) => s.type === 'science')
  ) {
    weapons += 1;
  }

  const devBonus = getAdjacentDevDiceBonus(state, regionId, p.id);
  const cruiserBonus = shipsInRegion.some((s) => s.type === 'cruiser') ? 1 : 0;

  return {
    diceCount: Math.max(1, weapons + devBonus + extraDiceFromCards),
    cruiserBonus,
  };
}

export function playTacticsCardInCombat(
  state: GameState,
  cardId: string
): GameState {
  if (state.pendingInteraction?.type !== 'resolve_combat') return state;
  const combat = state.pendingInteraction;
  if (combat.phase !== 'prepare') return state;

  const card = TACTICS_CARDS[cardId];
  if (!card || card.timing !== 'combat') return state;

  const pIdx =
    combat.attackerPlayerIndex >= 0 ? combat.attackerPlayerIndex : 0;
  const players = state.players.map(clonePlayer);
  const p = players[pIdx];
  const handIdx = p.tacticsHand.indexOf(cardId);
  if (handIdx < 0) return state;

  p.tacticsHand.splice(handIdx, 1);

  return {
    ...state,
    players,
    tacticsDiscard: [...state.tacticsDiscard, cardId],
    pendingInteraction: {
      ...combat,
      attackerBonus: combat.attackerBonus + (card.diceBonus ?? 0),
      playedTacticsIds: [...combat.playedTacticsIds, cardId],
    },
  };
}

// 늑대수호자 하울러 전용: 전술 카드 1장 버려 포효 (+2)
export function activateWolfHowlInCombat(
  state: GameState,
  discardCardId: string
): GameState {
  if (state.pendingInteraction?.type !== 'resolve_combat') return state;
  const combat = state.pendingInteraction;
  if (combat.phase !== 'prepare' || combat.wolfHowlUsed) return state;
  const pIdx =
    combat.attackerPlayerIndex >= 0 ? combat.attackerPlayerIndex : 0;
  const p = state.players[pIdx];
  if (p.factionId !== 'wolfguardian') return state;
  if (!p.tacticsHand.includes(discardCardId)) return state;

  const players = state.players.map(clonePlayer);
  const hp = players[pIdx];
  hp.tacticsHand.splice(hp.tacticsHand.indexOf(discardCardId), 1);

  return addLog(
    {
      ...state,
      players,
      tacticsDiscard: [...state.tacticsDiscard, discardCardId],
      pendingInteraction: {
        ...combat,
        attackerBonus: combat.attackerBonus + 2,
        wolfHowlUsed: true,
      },
    },
    `[전투의 포효] 전술 카드 1장을 버려 최고 주사위 수치 +2 보너스!`,
    'good'
  );
}

function defaultDieRoll(): number {
  return Math.floor(Math.random() * 6) + 1;
}

// 전투 주사위 굴림 & 타겟팅 자동 재굴림 실행
export function rollCombatDice(
  state: GameState,
  rollDie: () => number = defaultDieRoll
): GameState {
  if (state.pendingInteraction?.type !== 'resolve_combat') return state;
  const combat = state.pendingInteraction;
  if (combat.phase !== 'prepare') return state;

  const pIdx =
    combat.attackerPlayerIndex >= 0 ? combat.attackerPlayerIndex : 0;
  const extraDice = combat.playedTacticsIds.reduce(
    (sum, cid) => sum + (TACTICS_CARDS[cid]?.extraDice ?? 0),
    0
  );
  const minRerollFloor = combat.playedTacticsIds.reduce(
    (m, cid) => Math.max(m, TACTICS_CARDS[cid]?.rerollAllBelow ?? 1),
    combat.attackerTargeting
  );

  const { diceCount, cruiserBonus } = countPlayerCombatDice(
    state,
    pIdx,
    combat.regionId,
    extraDice
  );

  const raw: number[] = [];
  const final: number[] = [];
  let rerolled = false;

  for (let i = 0; i < diceCount; i++) {
    let val = rollDie();
    raw.push(val);
    let safety = 0;
    while (val < minRerollFloor && safety < 12) {
      rerolled = true;
      val = rollDie();
      safety += 1;
    }
    final.push(val);
  }
  final.sort((a, b) => b - a);
  const attackerBonus = combat.attackerBonus + cruiserBonus;

  // 수비측 주사위 굴림
  let defDiceCount = 2;
  let defBonus = 0;
  const defRaw: number[] = [];
  const defFinal: number[] = [];

  if (combat.defenderType === 'raider' && combat.raiderId) {
    const rInst = state.raiders.find((r) => r.id === combat.raiderId);
    const rDef = rInst ? RAIDERS[rInst.defId] : undefined;
    if (rDef) {
      defDiceCount = rDef.weapons;
      defBonus = rDef.shieldBonus;
    }
  } else if (
    combat.defenderType === 'player' &&
    combat.defenderPlayerIndex !== undefined
  ) {
    const defStats = countPlayerCombatDice(
      state,
      combat.defenderPlayerIndex,
      combat.regionId,
      0
    );
    defDiceCount = defStats.diceCount;
    defBonus = defStats.cruiserBonus;
  } else if (combat.defenderType === 'unity') {
    const uShips = state.unity.ships.filter(
      (s) => s.location === 'board' && s.regionId === combat.regionId
    );
    defDiceCount = Math.max(
      2,
      uShips.reduce((sum, s) => sum + SHIPS[s.type].weapons, 0) +
        (state.unity.difficulty === 'hard' ? 1 : 0)
    );
    defBonus = uShips.some((s) => s.type === 'cruiser') ? 1 : 0;
  }

  for (let i = 0; i < defDiceCount; i++) {
    let val = rollDie();
    defRaw.push(val);
    let safety = 0;
    while (val < combat.defenderTargeting && safety < 12) {
      val = rollDie();
      safety += 1;
    }
    defFinal.push(val);
  }
  defFinal.sort((a, b) => b - a);

  // 최고 주사위(+보정) 비교, 동률이면 차순위 비교
  const attBest = (final[0] ?? 0) + attackerBonus;
  const defBest = (defFinal[0] ?? 0) + defBonus;
  let winner: 'attacker' | 'defender' | 'tie' = 'tie';
  if (attBest > defBest) winner = 'attacker';
  else if (defBest > attBest) winner = 'defender';
  else {
    const len = Math.max(final.length, defFinal.length);
    for (let i = 1; i < len; i++) {
      const av = final[i] ?? 0;
      const dv = defFinal[i] ?? 0;
      if (av > dv) {
        winner = 'attacker';
        break;
      }
      if (dv > av) {
        winner = 'defender';
        break;
      }
    }
  }

  const summaryText =
    winner === 'attacker'
      ? `승리! 내 최고 (${attBest}) vs 적 (${defBest})`
      : winner === 'defender'
        ? `패배... 내 최고 (${attBest}) vs 적 (${defBest})`
        : `무승부 (${attBest} vs ${defBest}) — 방어측 우위 없음, 후퇴 처리`;

  return {
    ...state,
    pendingInteraction: {
      ...combat,
      phase: 'rolled',
      attackerDiceRaw: raw,
      attackerDiceFinal: final,
      attackerRerolled: rerolled,
      attackerBonus,
      defenderDiceRaw: defRaw,
      defenderDiceFinal: defFinal,
      defenderBonus: defBonus,
      winner,
      summaryText,
    },
  };
}

export function finishCombatResolution(state: GameState): GameState {
  if (state.pendingInteraction?.type !== 'resolve_combat') return state;
  const combat = state.pendingInteraction;
  if (combat.phase !== 'rolled') return state;

  const pIdx =
    combat.attackerPlayerIndex >= 0 ? combat.attackerPlayerIndex : 0;
  let next: GameState = { ...state, pendingInteraction: null };
  const players = next.players.map(clonePlayer);
  const attackerP = players[pIdx];

  const shieldProtected =
    combat.playedTacticsIds.some((cid) => TACTICS_CARDS[cid]?.shieldProtect) ||
    attackerP.ships.some(
      (s) =>
        s.location === 'board' &&
        s.regionId === combat.regionId &&
        s.type === 'cruiser'
    );

  if (combat.winner === 'attacker') {
    // 약탈자 처치 보상
    if (combat.defenderType === 'raider' && combat.raiderId) {
      const targetRaider = next.raiders.find((r) => r.id === combat.raiderId);
      const rDef = targetRaider ? RAIDERS[targetRaider.defId] : undefined;
      const remainingRaiders = next.raiders.filter((r) => r.id !== combat.raiderId);
      if (rDef) {
        attackerP.vp += rDef.rewardVp;
        attackerP.resources = addResources(attackerP.resources, rDef.rewardResources);
        if (attackerP.factionId === 'spacepirates') {
          attackerP.vp += 2;
        }
        next = { ...next, players, raiders: remainingRaiders };
        next = addLog(
          next,
          `[약탈자 격파] ${rDef.name}을(를) 물리쳐 +${rDef.rewardVp} VP & 전리품 획득!`,
          'good'
        );
        if (rDef.rewardTrack) {
          next = advancePlayerTrack(next, pIdx, rDef.rewardTrack, 1);
        }
      }
    } else if (
      combat.defenderType === 'player' &&
      combat.defenderPlayerIndex !== undefined
    ) {
      const defP = players[combat.defenderPlayerIndex];
      const lostShip = defP.ships.find(
        (s) => s.location === 'board' && s.regionId === combat.regionId
      );
      if (lostShip) {
        lostShip.location = 'repair';
        lostShip.regionId = null;
      }
      next = { ...next, players };
    } else if (combat.defenderType === 'unity') {
      const uShips = next.unity.ships.map((s) => ({ ...s }));
      const lost = uShips.find(
        (s) => s.location === 'board' && s.regionId === combat.regionId
      );
      if (lost) {
        lost.location = 'repair';
        lost.regionId = null;
      }
      attackerP.vp += 2;
      next = {
        ...next,
        players,
        unity: { ...next.unity, ships: uShips },
      };
    }

    // 승자 공통 보너스: 우월 트랙 +1, 진영별 전리품
    const latestPlayers = next.players.map(clonePlayer);
    const ap = latestPlayers[pIdx];
    if (ap.factionId === 'wolfguardian') ap.vp += 1;
    if (ap.factionId === 'spacepirates') {
      ap.resources.credits += 1;
      ap.resources.energy += 1;
    }
    next = advancePlayerTrack({ ...next, players: latestPlayers }, pIdx, 'supremacy', 1);
  } else {
    // 패배 또는 무승부
    if (!shieldProtected || combat.winner === 'defender') {
      const damaged = attackerP.ships.find(
        (s) => s.location === 'board' && s.regionId === combat.regionId
      );
      if (damaged && (!shieldProtected || damaged.type !== 'cruiser')) {
        damaged.location = 'repair';
        damaged.regionId = null;
        next = addLog(
          { ...next, players },
          `[전투 손상] ${attackerP.name}의 ${SHIPS[damaged.type].name} 1척이 수리 바지선으로 이동했습니다.`,
          'warn'
        );
      } else {
        next = addLog(
          { ...next, players },
          `[방어막 작동] 순양함/전술 방어막 덕분에 함선 파손을 막아냈습니다!`,
          'info'
        );
      }
    }
  }

  if (next.pendingInteraction) return next;
  if (next.phase === 'unity_turn') {
    return finishTurnAfterUnity(next);
  }
  return completeActivePlayerTurn(next);
}

// =====================================================================
// 언제든 사용하는 전술 카드 (자원/승점)
// =====================================================================

export function playAnytimeTacticsCard(
  state: GameState,
  cardId: string
): GameState {
  if (state.phase !== 'player_turn' && state.phase !== 'final_round') return state;
  const card = TACTICS_CARDS[cardId];
  if (!card || card.timing !== 'anytime') return state;

  const idx = state.activePlayerIndex;
  const players = state.players.map(clonePlayer);
  const p = players[idx];
  const pos = p.tacticsHand.indexOf(cardId);
  if (pos < 0) return state;

  p.tacticsHand.splice(pos, 1);
  p.resources = addResources(p.resources, card.gainResources);
  if (card.gainVp) p.vp += card.gainVp;

  return addLog(
    { ...state, players, tacticsDiscard: [...state.tacticsDiscard, cardId] },
    `[전술 카드] ${card.name} 발동! (${card.description})`,
    'good'
  );
}

// =====================================================================
// 정거장 귀환 (Return to Station & 모듈 엔진 활성화)
// =====================================================================

export function startReturnToStation(state: GameState): GameState {
  if (state.phase !== 'player_turn' && state.phase !== 'final_round') return state;
  if (state.pendingInteraction) return state;

  const idx = state.activePlayerIndex;
  const players = state.players.map(clonePlayer);
  const p = players[idx];

  const returningCount = p.ships.filter(
    (s) => s.location === 'board' || s.location === 'repair'
  ).length;

  for (const s of p.ships) {
    if (s.location === 'board' || s.location === 'repair') {
      s.location = 'bay';
      s.regionId = null;
    }
  }

  if (p.factionId === 'darkstar') {
    p.resources.energy += 2;
  }

  let next = addLog(
    { ...state, players },
    `[${p.name}] 정거장 귀환: 우주선 ${returningCount}척을 수리·회수했습니다.`,
    'info'
  );

  const usableModules = p.modules.filter((m) => !m.damaged);
  const maxActivations = Math.min(
    usableModules.length,
    Math.max(1, returningCount) + (p.factionId === 'flamekeepers' ? 1 : 0)
  );

  if (usableModules.length === 0) {
    // 장착 모듈이 없으면 즉시 기본 보급(에너지 +1) 후 턴 종료
    const supplyPlayers = next.players.map(clonePlayer);
    supplyPlayers[idx].resources.energy += 1;
    next = addLog(
      { ...next, players: supplyPlayers },
      `[${p.name}] 기본 반응로 가동: 에너지 +1`,
      'info'
    );
    return completeActivePlayerTurn(next);
  }

  return {
    ...next,
    pendingInteraction: {
      type: 'return_activate_modules',
      playerIndex: idx,
      maxActivations,
      activatedModuleIds: [],
    },
  };
}

export function activateModuleOnReturn(
  state: GameState,
  moduleId: string
): GameState {
  if (state.pendingInteraction?.type !== 'return_activate_modules') return state;
  const { playerIndex, maxActivations, activatedModuleIds } =
    state.pendingInteraction;
  if (activatedModuleIds.includes(moduleId)) return state;
  if (activatedModuleIds.length >= maxActivations) return state;

  const players = state.players.map(clonePlayer);
  const p = players[playerIndex];
  const mod = p.modules.find((m) => m.id === moduleId && !m.damaged);
  if (!mod) return state;

  p.resources = addResources(p.resources, mod.gainResources);
  if (mod.gainVp) p.vp += mod.gainVp;

  let next: GameState = {
    ...state,
    players,
    pendingInteraction: {
      type: 'return_activate_modules',
      playerIndex,
      maxActivations,
      activatedModuleIds: [...activatedModuleIds, moduleId],
    },
  };

  if (mod.drawTactics) {
    next = drawTacticsCardsToPlayer(next, playerIndex, mod.drawTactics);
  }
  if (mod.advanceTrack) {
    next = advancePlayerTrack(next, playerIndex, mod.advanceTrack, 1);
  }

  next = addLog(
    next,
    `[모듈 가동] ${mod.name} 효과 적용 완료!`,
    'good'
  );

  if (
    next.pendingInteraction?.type === 'return_activate_modules' &&
    next.pendingInteraction.activatedModuleIds.length >= maxActivations
  ) {
    return finishReturnToStation(next);
  }
  return next;
}

export function finishReturnToStation(state: GameState): GameState {
  if (state.pendingInteraction?.type !== 'return_activate_modules') return state;
  const next: GameState = { ...state, pendingInteraction: null };
  return completeActivePlayerTurn(next);
}

// =====================================================================
// 턴 순환 · 유니티 호출 · 게임 종료 & 최종 점수 계산
// =====================================================================

function checkEndTriggerReached(state: GameState): {
  triggered: boolean;
  leaderName: string;
} {
  for (const p of state.players) {
    if (p.vp >= state.targetVp) return { triggered: true, leaderName: p.name };
  }
  if (state.unity.enabled && state.unity.vp >= state.targetVp) {
    return { triggered: true, leaderName: state.unity.name };
  }
  return { triggered: false, leaderName: '' };
}

function finalizeGame(state: GameState): GameState {
  const p1 = calculatePlayerScoreBreakdown(state, state.players[0]);
  const uBreak = state.unity.enabled
    ? calculateUnityScoreBreakdown(state)
    : undefined;
  const p2Break =
    state.players.length > 1
      ? calculatePlayerScoreBreakdown(state, state.players[1])
      : undefined;

  let winnerName = state.players[0].name;
  let bestScore = p1.totalVp;
  let playerWon = true;

  if (uBreak && uBreak.totalVp > bestScore) {
    bestScore = uBreak.totalVp;
    winnerName = state.unity.name;
    playerWon = false;
  }
  if (p2Break && p2Break.totalVp > bestScore) {
    bestScore = p2Break.totalVp;
    winnerName = state.players[1].name;
    playerWon = false;
  }

  const reason = state.unity.enabled
    ? `최종 합산 ${p1.totalVp}점 vs ${state.unity.name} ${uBreak?.totalVp ?? 0}점`
    : `${state.players[0].name} ${p1.totalVp}점 vs ${state.players[1]?.name ?? ''} ${p2Break?.totalVp ?? 0}점`;

  return addLog(
    {
      ...state,
      phase: 'game_over',
      pendingInteraction: null,
      gameResult: {
        status: playerWon ? 'victory' : 'defeat',
        winnerName,
        reason,
        playerBreakdown: p1,
        unityBreakdown: uBreak,
        player2Breakdown: p2Break,
      },
    },
    `[최종 결산] 승자: ${winnerName} (${reason})`,
    playerWon ? 'good' : 'danger'
  );
}

export function completeActivePlayerTurn(state: GameState): GameState {
  if (state.phase === 'game_over') return state;

  let next = { ...state };
  if (!next.finalRoundTriggeredBy) {
    const check = checkEndTriggerReached(next);
    if (check.triggered) {
      next.finalRoundTriggeredBy = check.leaderName;
      next.finalTurnsRemaining =
        next.mode === 'solo' ? 1 : next.players.length - 1;
      next.phase = 'final_round';
      next = addLog(
        next,
        `[종료 트리거 발동] ${check.leaderName}이(가) 목표 ${next.targetVp}점에 도달했습니다! 마지막 턴 진행 후 최종 점수를 결산합니다.`,
        'warn'
      );
    }
  } else if (next.phase === 'final_round') {
    if (next.finalTurnsRemaining <= 0) {
      return finalizeGame(next);
    }
    next.finalTurnsRemaining -= 1;
  }

  // 솔로 모드: 플레이어 턴 종료 → 유니티 턴 실행
  if (next.mode === 'solo' && next.unity.enabled) {
    const unityTurnState: GameState = { ...next, phase: 'unity_turn' };
    return executeUnityTurn(unityTurnState, {
      onAdvanceEvent: advanceEventTrack,
      onStartUnityCombat: (s, regionId) =>
        openCombatState(s, regionId, 0, 'unity'),
      onFinishTurnAfterUnity: finishTurnAfterUnity,
      onAddLog: addLog,
    });
  }

  // 2인 핫시트 모드: 다음 플레이어로 전환
  const nextIdx = (next.activePlayerIndex + 1) % next.players.length;
  const nextRound = nextIdx === 0 ? next.round + 1 : next.round;

  if (next.finalRoundTriggeredBy && next.finalTurnsRemaining <= 0 && nextIdx === 0) {
    return finalizeGame(next);
  }

  return {
    ...next,
    activePlayerIndex: nextIdx,
    round: nextRound,
    phase: next.finalRoundTriggeredBy ? 'final_round' : 'player_turn',
  };
}

export function finishTurnAfterUnity(state: GameState): GameState {
  if (state.phase === 'game_over') return state;

  if (!state.finalRoundTriggeredBy) {
    const check = checkEndTriggerReached(state);
    if (check.triggered) {
      return finalizeGame(state);
    }
  } else {
    return finalizeGame(state);
  }

  return {
    ...state,
    round: state.round + 1,
    activePlayerIndex: 0,
    phase: 'player_turn',
  };
}
