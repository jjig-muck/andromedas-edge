import { SHIPS } from '../data/ships';
import type {
  FactionId,
  GameState,
  HexRegionState,
  ShipType,
} from '../types/game';

export function hexDistance(
  a: Pick<HexRegionState, 'q' | 'r'>,
  b: Pick<HexRegionState, 'q' | 'r'>
): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  const ds = -a.q - a.r - (-b.q - b.r);
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(ds)) / 2;
}

// Pointy-top 육각형 픽셀/월드 좌표 변환
export function axialToPixel(
  q: number,
  r: number,
  size: number
): { x: number; y: number } {
  const x = size * Math.sqrt(3) * (q + r * 0.5);
  const y = size * 1.5 * r;
  return { x, y };
}

export function getAdjacentRegionIds(
  regions: HexRegionState[],
  regionId: number
): number[] {
  const center = regions.find((r) => r.id === regionId);
  if (!center) return [];
  return regions
    .filter((r) => r.isActive && r.id !== regionId && hexDistance(center, r) === 1)
    .map((r) => r.id);
}

export function getEffectiveShipRange(
  shipType: ShipType,
  factionId: FactionId
): number {
  let range = SHIPS[shipType].range;
  if (factionId === 'arkanoan' && shipType === 'transport') {
    range += 1;
  }
  if (factionId === 'spacepirates' && shipType === 'fighter') {
    range += 1;
  }
  return range;
}

export function canEnterNebula(shipType: ShipType, factionId: FactionId): boolean {
  return shipType === 'science' || factionId === 'nebulon';
}

export function isRegionOccupiedByHostile(
  state: GameState,
  regionId: number,
  myOwnerId: string
): boolean {
  if (state.raiders.some((rd) => rd.regionId === regionId)) return true;
  for (const p of state.players) {
    if (
      p.id !== myOwnerId &&
      p.ships.some((s) => s.location === 'board' && s.regionId === regionId)
    ) {
      return true;
    }
  }
  if (
    state.unity.enabled &&
    myOwnerId !== 'unity' &&
    (state.unity.probeRegionId === regionId ||
      state.unity.ships.some(
        (s) => s.location === 'board' && s.regionId === regionId
      ))
  ) {
    return true;
  }
  return false;
}

export function isRegionOccupiedByAnyPiece(
  state: GameState,
  regionId: number
): boolean {
  if (state.raiders.some((rd) => rd.regionId === regionId)) return true;
  if (
    state.players.some((p) =>
      p.ships.some((s) => s.location === 'board' && s.regionId === regionId)
    )
  ) {
    return true;
  }
  if (
    state.unity.enabled &&
    (state.unity.probeRegionId === regionId ||
      state.unity.ships.some(
        (s) => s.location === 'board' && s.regionId === regionId
      ))
  ) {
    return true;
  }
  return false;
}

// 발사 가능한 헥스 구역 ID 목록 계산
export function getReachableLaunchRegions(
  state: GameState,
  playerIndex: number,
  shipType: ShipType,
  useCruiserJump = false
): number[] {
  const player = state.players[playerIndex];
  if (!player) return [];

  const activeRegions = state.regions.filter((r) => r.isActive);
  const allowNebula = canEnterNebula(shipType, player.factionId);

  // 대형 순양함 에너지 1 도약: 성운 제외(네뷸론이면 포함) 전 활성 구역 진입
  if (shipType === 'cruiser' && useCruiserJump && player.resources.energy >= 1) {
    return activeRegions
      .filter((r) => r.kind !== 'nebula' || allowNebula)
      .map((r) => r.id);
  }

  const myBoardShips = player.ships.filter(
    (s) => s.location === 'board' && s.regionId !== null
  );

  // 보드 위 아군 함선이 없는 첫 출격
  if (myBoardShips.length === 0) {
    return activeRegions
      .filter((r) => {
        if (r.kind === 'nebula' && !allowNebula) return false;
        // 전투기는 적 점유 구역으로 첫 출격 직행 가능, 그 외 함선은 비어 있는 구역 우선
        if (shipType !== 'fighter' && isRegionOccupiedByAnyPiece(state, r.id)) {
          return false;
        }
        return true;
      })
      .map((r) => r.id);
  }

  // 후속 출격: 보드 위 아군 함선 위치에서 사거리 내 구역 탐색
  const range = getEffectiveShipRange(shipType, player.factionId);
  const originIds = Array.from(
    new Set(
      myBoardShips
        .map((s) => s.regionId)
        .filter((id): id is number => id !== null)
    )
  );

  const visited = new Set<number>(originIds);
  let frontier = [...originIds];
  for (let step = 0; step < range; step++) {
    const nextFrontier: number[] = [];
    for (const id of frontier) {
      for (const adjId of getAdjacentRegionIds(activeRegions, id)) {
        const adj = activeRegions.find((r) => r.id === adjId);
        if (!adj || visited.has(adjId)) continue;
        if (adj.kind === 'nebula' && !allowNebula) continue;
        visited.add(adjId);
        nextFrontier.push(adjId);
      }
    }
    frontier = nextFrontier;
  }

  return Array.from(visited).filter((id) => {
    const r = activeRegions.find((reg) => reg.id === id);
    if (!r) return false;
    return r.kind !== 'nebula' || allowNebula;
  });
}
