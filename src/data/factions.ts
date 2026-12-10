import type { FactionDefinition, FactionId, ResourceType, TrackType } from '../types/game';

export const RESOURCE_META: Record<
  ResourceType,
  { label: string; short: string; emoji: string; color: string }
> = {
  energy: { label: '에너지', short: '에', emoji: '⚡', color: '#a855f7' },
  titanium: { label: '티타늄', short: '티', emoji: '🔩', color: '#94a3b8' },
  nanocarbon: { label: '나노카본', short: '나', emoji: '🧬', color: '#f97316' },
  ice: { label: '얼음', short: '얼', emoji: '❄️', color: '#38bdf8' },
  credits: { label: '크레딧', short: '크', emoji: '🪙', color: '#facc15' },
};

export const TRACK_META: Record<
  TrackType,
  {
    label: string;
    short: string;
    emoji: string;
    color: string;
    devName: string;
    devEmoji: string;
  }
> = {
  science: {
    label: '과학',
    short: '과학',
    emoji: '🔬',
    color: '#22c55e',
    devName: '천문대',
    devEmoji: '🔭',
  },
  industry: {
    label: '산업',
    short: '산업',
    emoji: '⚙️',
    color: '#d97706',
    devName: '공장',
    devEmoji: '🏭',
  },
  commerce: {
    label: '상업',
    short: '상업',
    emoji: '💰',
    color: '#eab308',
    devName: '우주공항',
    devEmoji: '🛰️',
  },
  civilization: {
    label: '문명',
    short: '문명',
    emoji: '🏛️',
    color: '#38bdf8',
    devName: '도시',
    devEmoji: '🏙️',
  },
  supremacy: {
    label: '우월',
    short: '우월',
    emoji: '⚔️',
    color: '#ef4444',
    devName: '오벨리스크',
    devEmoji: '🗿',
  },
};

export const TRACK_ORDER: TrackType[] = [
  'science',
  'industry',
  'commerce',
  'civilization',
  'supremacy',
];

export const FACTIONS: Record<FactionId, FactionDefinition> = {
  arkanoan: {
    id: 'arkanoan',
    name: '아르카노아 조선공',
    englishName: 'Arkanoan Shipwrights',
    rank: 1,
    themeColor: '#38bdf8',
    secondaryColor: '#0284c7',
    summary: '신속한 함선 건조와 수송선 장거리 배치에 특화된 조선 명가입니다.',
    abilityTitle: '진수대 (Embark)',
    abilityDescription:
      '우주선 건조 비용이 티타늄 1만큼 할인되며, 새로 건조한 우주선이 즉시 출격 가능한 발진 격납고에 배치됩니다.',
    upgradeTitle: '추진체 개량 수송선',
    upgradeDescription: '모든 수송선의 출격 사거리가 +1(기본 1 → 2) 증가합니다.',
    startingResources: { energy: 2, titanium: 3, nanocarbon: 2, ice: 1, credits: 2 },
    startingTracks: { industry: 1 },
  },
  krawln: {
    id: 'krawln',
    name: '크롤른 군체',
    englishName: 'Krawln',
    rank: 1,
    themeColor: '#84cc16',
    secondaryColor: '#4d7c0f',
    summary: '이미 진출한 구역에서 새 함선을 즉시 부화시켜 물량전을 펼치는 곤충형 군체입니다.',
    abilityTitle: '군체 부화 (Hatch)',
    abilityDescription:
      '새 우주선을 건조할 때 격납고가 아닌 내 우주선이 이미 배치된 성계 구역으로 즉시 합류시킬 수 있습니다.',
    upgradeTitle: '군집 전투기',
    upgradeDescription: '전투기가 포함된 전투에서 타겟팅 값이 +1 보정되어 낮은 주사위를 재굴림합니다.',
    startingResources: { energy: 1, titanium: 2, nanocarbon: 2, ice: 2, credits: 2 },
    startingTracks: { supremacy: 1 },
  },
  nebulon: {
    id: 'nebulon',
    name: '네뷸론 구름인',
    englishName: 'Nebulon Cloudpeople',
    rank: 1,
    themeColor: '#c084fc',
    secondaryColor: '#7e22ce',
    summary: '험난한 성운을 안방처럼 드나들며 희귀 에너지와 얼음을 채취합니다.',
    abilityTitle: '성운 표류 (Drift & Condensers)',
    abilityDescription:
      '과학선뿐 아니라 수송선·전투기·순양함도 성운 구역에 자유롭게 진입할 수 있으며, 성운 방문 시 에너지 +1 · 얼음 +1을 추가 획득합니다.',
    upgradeTitle: '성운 집적기',
    upgradeDescription: '과학선이 포함된 전투에서 주사위 1개를 추가로 굴립니다.',
    startingResources: { energy: 3, titanium: 1, nanocarbon: 2, ice: 2, credits: 2 },
    startingTracks: { science: 1 },
  },
  wolfguardian: {
    id: 'wolfguardian',
    name: '늑대수호자 하울러',
    englishName: 'Wolfguardian Howlers',
    rank: 1,
    themeColor: '#ef4444',
    secondaryColor: '#991b1b',
    summary: '전술 카드 연계와 포효 능력으로 교전을 제압하는 전투 민족입니다.',
    abilityTitle: '전투의 포효 (Howl)',
    abilityDescription:
      '전투 중 손패의 전술 카드 1장을 버리면 이번 전투 최고 주사위 수치에 +2 보너스를 즉시 얻습니다.',
    upgradeTitle: '송곳니 선봉대',
    upgradeDescription: '전투 승리 시 우월 트랙 외에도 추가로 +1 VP를 획득합니다.',
    startingResources: { energy: 2, titanium: 2, nanocarbon: 2, ice: 1, credits: 2 },
    startingTracks: { supremacy: 1 },
  },
  plutonian: {
    id: 'plutonian',
    name: '플루토니아 제국',
    englishName: 'Plutonian Empire',
    rank: 2,
    themeColor: '#f59e0b',
    secondaryColor: '#b45309',
    summary: '행성 개발과 거대 순양함의 막강한 화력으로 은하 변방을 정복하는 제국입니다.',
    abilityTitle: '제국 확장령 (Imperial Mandate)',
    abilityDescription:
      '행성에 개발 건물을 건설할 때마다 크레딧 +1을 획득하고 산업 트랙을 1칸 추가 전진합니다.',
    upgradeTitle: '중장갑 순양함',
    upgradeDescription: '대형 순양함의 전투 무장(주사위 수)이 +1(3 → 4개) 증가합니다.',
    startingResources: { energy: 2, titanium: 2, nanocarbon: 2, ice: 2, credits: 3 },
    startingTracks: { industry: 1, commerce: 1 },
  },
  spacepirates: {
    id: 'spacepirates',
    name: '악몽만의 우주해적',
    englishName: 'Spacepirates of Nightmare Cove',
    rank: 2,
    themeColor: '#ec4899',
    secondaryColor: '#9d174d',
    summary: '약탈자와 경쟁자를 습격해 전리품과 승점을 챙기는 기동 해적단입니다.',
    abilityTitle: '약탈 전리품 (Plunder)',
    abilityDescription:
      '전투에서 승리할 때마다 크레딧 +1 · 에너지 +1을 약탈하며, 약탈자(우주괴물) 처치 시 추가로 +2 VP를 획득합니다.',
    upgradeTitle: '강습 사략선',
    upgradeDescription: '전투기의 사거리가 +1(기본 2 → 3) 증가합니다.',
    startingResources: { energy: 2, titanium: 3, nanocarbon: 1, ice: 1, credits: 3 },
    startingTracks: { commerce: 1 },
  },
  darkstar: {
    id: 'darkstar',
    name: '다크스타 수행자',
    englishName: 'Darkstar Acolytes',
    rank: 2,
    themeColor: '#818cf8',
    secondaryColor: '#3730a3',
    summary: '고대 유물과 정거장 모듈을 싼값에 대량 결합하는 신비주의 기술 집단입니다.',
    abilityTitle: '선구자 공명 (Precursor Attunement)',
    abilityDescription:
      '정거장 모듈을 구매할 때 크레딧을 내지 않아도 전체 자원 비용에서 1개를 자동 할인받습니다.',
    upgradeTitle: '차원 공명기',
    upgradeDescription: '정거장 귀환 시 모든 함선 회수 후 에너지 +2를 추가로 얻습니다.',
    startingResources: { energy: 4, titanium: 1, nanocarbon: 2, ice: 2, credits: 2 },
    startingTracks: { science: 1 },
  },
  flamekeepers: {
    id: 'flamekeepers',
    name: '드라카나르 불꽃수호자',
    englishName: 'Drakanaran Flamekeepers',
    rank: 2,
    themeColor: '#fb7185',
    secondaryColor: '#be123c',
    summary: '귀환 시 정거장 모듈 엔진을 폭발적으로 연쇄 가동하는 장인 세력입니다.',
    abilityTitle: '성화의 불꽃 (Flamecraft Engine)',
    abilityDescription:
      '정거장 귀환 시 기본 모듈 활성화 횟수 외에 무료로 모듈 1회를 추가로 활성화할 수 있습니다.',
    upgradeTitle: '용광로 반응로',
    upgradeDescription: '게임 시작 시 상업 · 문명 트랙 1칸씩 전진한 채로 출발합니다.',
    startingResources: { energy: 3, titanium: 2, nanocarbon: 2, ice: 1, credits: 2 },
    startingTracks: { commerce: 1, civilization: 1 },
  },
};

export const FACTION_ORDER: FactionId[] = [
  'arkanoan',
  'krawln',
  'nebulon',
  'wolfguardian',
  'plutonian',
  'spacepirates',
  'darkstar',
  'flamekeepers',
];
