// 안드로메다의 엣지 (Andromeda's Edge) 핵심 게임 타입 정의

export type ResourceType = 'energy' | 'titanium' | 'nanocarbon' | 'ice' | 'credits';

export type ShipType = 'transport' | 'fighter' | 'science' | 'cruiser';

export type TrackType =
  | 'science'
  | 'industry'
  | 'commerce'
  | 'civilization'
  | 'supremacy';

export type DevelopmentType =
  | 'observatory'
  | 'factory'
  | 'spaceport'
  | 'city'
  | 'obelisk';

export type RegionKind = 'planet' | 'alliance_base' | 'nebula';

export type AllianceBaseId =
  | 'shipyard'
  | 'trade_hub'
  | 'monolith'
  | 'maximus_field'
  | 'odessa_field'
  | 'dev_office';

export type ModuleType = 'science' | 'industry' | 'commerce' | 'civilization';

export type FactionId =
  | 'arkanoan'
  | 'krawln'
  | 'nebulon'
  | 'wolfguardian'
  | 'plutonian'
  | 'spacepirates'
  | 'darkstar'
  | 'flamekeepers';

export type RaiderClass = 'A' | 'B' | 'C' | 'D' | 'S';

export type GameMode = 'solo' | 'hotseat2p';

export type UnityDifficulty = 'easy' | 'normal' | 'hard';

export type GamePhase =
  | 'player_turn'
  | 'unity_turn'
  | 'final_round'
  | 'game_over';

export type ResourceBundle = Partial<Record<ResourceType, number>>;

// 우주선 정의 스펙
export interface ShipDefinition {
  id: ShipType;
  name: string;
  englishName: string;
  range: number;
  weapons: number; // 전투 주사위 개수
  cost: ResourceBundle;
  maxStock: number;
  startInBay: number;
  abilityName: string;
  abilitySummary: string;
  colorAccent: string;
}

// 보드 위 또는 격납고의 우주선 개체
export interface ShipInstance {
  id: string;
  type: ShipType;
  ownerId: string; // 'p0' | 'p1' | 'unity'
  regionId: number | null; // null이면 정거장 발진 격납고 또는 수리 바지선
  location: 'bay' | 'board' | 'repair' | 'populated';
  hasShield?: boolean;
}

// 진영 정의
export interface FactionDefinition {
  id: FactionId;
  name: string;
  englishName: string;
  rank: 1 | 2;
  themeColor: string;
  secondaryColor: string;
  summary: string;
  abilityTitle: string;
  abilityDescription: string;
  upgradeTitle: string;
  upgradeDescription: string;
  startingResources: ResourceBundle;
  startingTracks: Partial<Record<TrackType, number>>;
}

// 약탈자(우주괴물) 정의
export interface RaiderDefinition {
  id: string;
  raiderClass: RaiderClass;
  name: string;
  englishName: string;
  weapons: number; // 주사위 수
  shieldBonus: number; // 최고 주사위 보정
  patrolRange: number; // 요격 사거리
  abilityText: string;
  rewardVp: number;
  rewardResources: ResourceBundle;
  rewardTrack?: TrackType;
  color: string;
}

export interface RaiderInstance {
  id: string;
  defId: string;
  regionId: number;
}

// 개발 건물
export interface DevelopmentInstance {
  id: string;
  type: DevelopmentType;
  ownerId: string; // 'p0' | 'p1' | 'unity'
  regionId: number;
}

// 헥스 성계 구역
export interface HexRegionState {
  id: number;
  q: number;
  r: number;
  name: string;
  kind: RegionKind;
  isActive: boolean; // 초기 15칸 활성 + 사건 시 외곽 4칸 순차 개방
  isOuterRim?: boolean;
  // 행성 전용 속성
  planetColor?: TrackType; // 5대 트랙/개발 매칭
  produceResources?: ResourceBundle;
  moonResource?: ResourceType;
  moonClaimedBy?: string | null;
  devCost?: ResourceBundle;
  devLeadersRequired?: number;
  // 연맹 기지 전용 속성
  allianceBaseId?: AllianceBaseId;
  allianceActionText?: string;
  // 성운 전용 속성
  nebulaBonusText?: string;
  // 현재 배치된 개발 건물(최대 1개)
  development: DevelopmentInstance | null;
}

// 정거장 모듈 카드
export interface StationModule {
  id: string;
  name: string;
  type: ModuleType;
  tier: 1 | 2;
  cost: ResourceBundle;
  effectText: string;
  endGameVp: number;
  damaged: boolean;
  // 구조화된 효과
  gainResources?: ResourceBundle;
  advanceTrack?: TrackType;
  gainVp?: number;
  drawTactics?: number;
  repairShips?: number;
}

// 전술 카드
export interface TacticsCard {
  id: string;
  name: string;
  timing: 'combat' | 'anytime';
  description: string;
  diceBonus?: number; // 최고 주사위 결과에 가산
  extraDice?: number; // 추가 전투 주사위 수
  rerollAllBelow?: number;
  shieldProtect?: boolean;
  gainResources?: ResourceBundle;
  gainVp?: number;
}

// 사건 카드
export interface EventCard {
  id: string;
  name: string;
  description: string;
  scoringTrack: TrackType;
  spawnRaiderClass?: RaiderClass;
  openOuterPlanet?: boolean;
  bonusPerSupremacy?: boolean;
}

// 유니티 솔로 AI 액션 카드
export interface UnityActionCard {
  id: string;
  name: string;
  wheelStep: 1 | 2;
  focusTrack: TrackType;
  shipToLaunch: ShipType;
  advanceEvent: boolean;
  buildDevIfPossible: boolean;
  moveProbeSteps: number;
  description: string;
}

// 플레이어 상태
export interface PlayerState {
  id: string; // 'p0' | 'p1'
  name: string;
  factionId: FactionId;
  vp: number;
  resources: Record<ResourceType, number>;
  leadersAvailable: number;
  leadersTotal: number;
  tracks: Record<TrackType, number>;
  ships: ShipInstance[];
  modules: StationModule[];
  tacticsHand: string[]; // TacticsCard ID 목록
  builtDevelopmentCount: number;
  usedFreeForgeThisTurn?: boolean;
}

// 솔로 모드 유니티 AI 상태
export interface UnityState {
  enabled: boolean;
  difficulty: UnityDifficulty;
  name: string;
  vp: number;
  commandWheelPos: number; // 0 ~ 5
  probeRegionId: number;
  tracks: Record<TrackType, number>;
  ships: ShipInstance[];
  developmentsCount: number;
  damagedModulesPenalty: number;
  lastActionCardId: string | null;
}

// 대기 중 인터랙션 (전투 / 기지 / 모듈 시장 / 위성 / 개발 / 귀환)
export type PendingInteraction =
  | {
      type: 'choose_ship_to_launch';
      regionId: number;
    }
  | {
      type: 'alliance_shipyard';
      playerIndex: number;
      regionId: number;
    }
  | {
      type: 'alliance_trade_hub';
      playerIndex: number;
      regionId: number;
    }
  | {
      type: 'alliance_monolith';
      playerIndex: number;
      regionId: number;
    }
  | {
      type: 'buy_module';
      playerIndex: number;
      allowedTypes: ModuleType[];
      remainingBuys: number;
      regionId: number;
    }
  | {
      type: 'build_development';
      playerIndex: number;
      candidateRegionIds: number[];
    }
  | {
      type: 'claim_moon';
      playerIndex: number;
      regionId: number;
      moonResource: ResourceType;
    }
  | {
      type: 'resolve_combat';
      regionId: number;
      attackerPlayerIndex: number; // -1이면 유니티 공격
      defenderType: 'player' | 'unity' | 'raider';
      defenderPlayerIndex?: number;
      raiderId?: string;
      phase: 'prepare' | 'rolled' | 'finished';
      attackerDiceRaw: number[];
      attackerDiceFinal: number[];
      attackerRerolled: boolean;
      attackerBonus: number;
      attackerTargeting: number;
      defenderDiceRaw: number[];
      defenderDiceFinal: number[];
      defenderBonus: number;
      defenderTargeting: number;
      playedTacticsIds: string[];
      wolfHowlUsed: boolean;
      winner?: 'attacker' | 'defender' | 'tie';
      summaryText?: string;
    }
  | {
      type: 'return_activate_modules';
      playerIndex: number;
      maxActivations: number;
      activatedModuleIds: string[];
    }
  | {
      type: 'resolve_event';
      eventCard: EventCard;
      scoresSummary: string;
    };

export interface GameLogEntry {
  id: string;
  round: number;
  message: string;
  detail?: string;
  tone: 'info' | 'good' | 'warn' | 'danger' | 'unity';
}

export interface GameSetupConfig {
  mode: GameMode;
  faction1: FactionId;
  faction2: FactionId;
  unityDifficulty: UnityDifficulty;
  targetVp: 50 | 60 | 70;
}

export interface ScoreBreakdown {
  inGameVp: number;
  trackVp: number;
  developmentMultiplierVp: number;
  moduleVp: number;
  resourceBonusVp: number;
  totalVp: number;
}

export interface GameState {
  round: number;
  mode: GameMode;
  phase: GamePhase;
  targetVp: 50 | 60 | 70;
  finalRoundTriggeredBy: string | null;
  finalTurnsRemaining: number;
  activePlayerIndex: number;
  players: PlayerState[];
  unity: UnityState;
  regions: HexRegionState[];
  raiders: RaiderInstance[];
  moduleMarket: StationModule[];
  moduleDeck: StationModule[];
  tacticsDeck: string[];
  tacticsDiscard: string[];
  eventTrackPos: number;
  eventTrackMax: number;
  eventDeck: EventCard[];
  unityDeck: UnityActionCard[];
  pendingInteraction: PendingInteraction | null;
  lastCombatRegionId: number | null;
  gameResult: {
    status: 'playing' | 'victory' | 'defeat';
    winnerName?: string;
    reason: string;
    playerBreakdown?: ScoreBreakdown;
    unityBreakdown?: ScoreBreakdown;
    player2Breakdown?: ScoreBreakdown;
  };
  logs: GameLogEntry[];
}
