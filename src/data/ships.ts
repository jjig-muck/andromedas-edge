import type { ShipDefinition, ShipType } from '../types/game';

export const SHIPS: Record<ShipType, ShipDefinition> = {
  transport: {
    id: 'transport',
    name: '수송선',
    englishName: 'Transport',
    range: 1,
    weapons: 1,
    cost: { titanium: 1, nanocarbon: 1 },
    maxStock: 5,
    startInBay: 3,
    abilityName: '개척 (Populate)',
    abilitySummary:
      '행성에 착륙해 있으면 자원과 리더를 투입해 영구 개발 건물(천문대·공장·우주공항·도시·오벨리스크)을 건설할 수 있습니다.',
    colorAccent: '#38bdf8',
  },
  fighter: {
    id: 'fighter',
    name: '전투기',
    englishName: 'Fighter',
    range: 2,
    weapons: 2,
    cost: { titanium: 2 },
    maxStock: 4,
    startInBay: 1,
    abilityName: '공격 (Attack)',
    abilitySummary:
      '사거리 2로 기동하며, 격납고의 첫 출격에서도 상대 함선이나 약탈자(우주괴물)가 점유한 구역으로 곧바로 돌격할 수 있습니다.',
    colorAccent: '#f97316',
  },
  science: {
    id: 'science',
    name: '과학선',
    englishName: 'Science Vessel',
    range: 2,
    weapons: 2,
    cost: { ice: 1, nanocarbon: 1 },
    maxStock: 3,
    startInBay: 1,
    abilityName: '항해 (Voyage)',
    abilitySummary:
      '사거리 2로 이동하며, 일반 함선이 막히는 성운(Nebula) 구역을 안전하게 진입·통과해 에너지와 전술 카드를 확보합니다.',
    colorAccent: '#a855f7',
  },
  cruiser: {
    id: 'cruiser',
    name: '대형 순양함',
    englishName: 'Heavy Cruiser',
    range: 1,
    weapons: 3,
    cost: { titanium: 2, nanocarbon: 1, ice: 1 },
    maxStock: 2,
    startInBay: 0,
    abilityName: '도약 & 방어막 (Jump & Shields)',
    abilitySummary:
      '출격 시 에너지 1을 소모하면 거리에 상관없이 보드 전 구역으로 워프할 수 있으며, 전투 시 주사위 3개 + 자체 방어막(+1 보정·피해 1회 방어)을 제공합니다.',
    colorAccent: '#facc15',
  },
};

export const SHIP_ORDER: ShipType[] = [
  'transport',
  'fighter',
  'science',
  'cruiser',
];
