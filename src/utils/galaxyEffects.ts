import { FACTIONS, RESOURCE_META, TRACK_META } from '../data/factions';
import { SHIPS } from '../data/ships';
import type {
  GameState,
  ResourceType,
  ShipType,
  TrackType,
} from '../types/game';

export interface GalaxyPulse {
  regionId: number;
  label: string;
  color: string;
  isMajor?: boolean;
}

export interface GalaxyLaunchTrail {
  regionId: number;
  shipType: ShipType;
  color: string;
}

export interface GalaxyVfxBanner {
  title: string;
  subtitle: string;
  accentColor: string;
  tone: 'player' | 'combat' | 'unity' | 'event';
}

export interface GalaxyVfxBurst {
  id: number;
  pulses: GalaxyPulse[];
  trails: GalaxyLaunchTrail[];
  combatRegionId: number | null;
  banner: GalaxyVfxBanner | null;
}

// 상태 전이를 비교해 3D/2D 성계 보드에 띄울 이펙트 추출
export function extractGalaxyVfxBurst(
  prev: GameState,
  next: GameState,
  burstId: number
): GalaxyVfxBurst | null {
  if (prev === next) return null;

  const pulses: GalaxyPulse[] = [];
  const trails: GalaxyLaunchTrail[] = [];

  // 1) 플레이어 우주선 신규 보드 배치(출격 궤적) 감지
  next.players.forEach((nP, idx) => {
    const pP = prev.players[idx];
    if (!pP) return;
    const fColor = FACTIONS[nP.factionId].themeColor;

    for (const nShip of nP.ships) {
      if (nShip.location !== 'board' || nShip.regionId === null) continue;
      const pShip = pP.ships.find((s) => s.id === nShip.id);
      if (!pShip || pShip.location !== 'board' || pShip.regionId !== nShip.regionId) {
        trails.push({
          regionId: nShip.regionId,
          shipType: nShip.type,
          color: fColor,
        });
        pulses.push({
          regionId: nShip.regionId,
          label: `🚀 ${SHIPS[nShip.type].name} 출격`,
          color: fColor,
        });
      }
    }

    // 자원 증가 요약
    const gainedRes: string[] = [];
    (Object.keys(nP.resources) as ResourceType[]).forEach((rk) => {
      const diff = nP.resources[rk] - pP.resources[rk];
      if (diff > 0) gainedRes.push(`${RESOURCE_META[rk].emoji}+${diff}`);
    });
    if (gainedRes.length > 0 && trails.length > 0) {
      pulses.push({
        regionId: trails[0].regionId,
        label: gainedRes.slice(0, 3).join(' '),
        color: '#fde047',
      });
    }

    // 트랙 상승 요약
    (Object.keys(nP.tracks) as TrackType[]).forEach((tr) => {
      const diff = nP.tracks[tr] - pP.tracks[tr];
      if (diff > 0 && trails[0]) {
        pulses.push({
          regionId: trails[0].regionId,
          label: `${TRACK_META[tr].emoji} ${TRACK_META[tr].label} +${diff}`,
          color: TRACK_META[tr].color,
        });
      }
    });
  });

  // 2) 개발 건물 신규 건설 감지
  for (const nReg of next.regions) {
    const pReg = prev.regions.find((r) => r.id === nReg.id);
    if (pReg && !pReg.development && nReg.development) {
      const track = nReg.planetColor ?? 'industry';
      pulses.push({
        regionId: nReg.id,
        label: `${TRACK_META[track].devEmoji} ${TRACK_META[track].devName} 완공!`,
        color: '#facc15',
        isMajor: true,
      });
    }
  }

  // 3) 약탈자 격파 / 출현 감지
  for (const pRd of prev.raiders) {
    if (!next.raiders.some((r) => r.id === pRd.id)) {
      pulses.push({
        regionId: pRd.regionId,
        label: '💥 우주괴물 격파!',
        color: '#f97316',
        isMajor: true,
      });
    }
  }
  for (const nRd of next.raiders) {
    if (!prev.raiders.some((r) => r.id === nRd.id)) {
      pulses.push({
        regionId: nRd.regionId,
        label: '👾 약탈자 출몰!',
        color: '#ef4444',
        isMajor: true,
      });
    }
  }

  // 4) 전투 결과 또는 진입 감지
  let combatRegionId: number | null = null;
  if (
    prev.pendingInteraction?.type === 'resolve_combat' &&
    prev.pendingInteraction.phase === 'prepare' &&
    next.pendingInteraction?.type === 'resolve_combat' &&
    next.pendingInteraction.phase === 'rolled'
  ) {
    combatRegionId = next.pendingInteraction.regionId;
    pulses.push({
      regionId: combatRegionId,
      label:
        next.pendingInteraction.winner === 'attacker'
          ? '⚔️ 전투 승리!'
          : next.pendingInteraction.winner === 'defender'
            ? '🛡️ 전투 패배'
            : '⚔️ 교전 무승부',
      color:
        next.pendingInteraction.winner === 'attacker' ? '#4ade80' : '#f87171',
      isMajor: true,
    });
  }

  // 5) 유니티 탐사선/함선 이동 감지
  if (
    prev.unity.enabled &&
    prev.unity.probeRegionId !== next.unity.probeRegionId
  ) {
    pulses.push({
      regionId: next.unity.probeRegionId,
      label: '🤖 유니티 탐사선 이동',
      color: '#f43f5e',
    });
  }

  if (pulses.length === 0 && trails.length === 0 && !combatRegionId) {
    return null;
  }

  // 상단 콜아웃 배너 조립
  const latestLog = next.logs[0];
  let banner: GalaxyVfxBanner | null = null;
  if (combatRegionId !== null && next.pendingInteraction?.type === 'resolve_combat') {
    banner = {
      title: '⚔️ 성계 함대 교전 결과',
      subtitle: next.pendingInteraction.summaryText ?? '',
      accentColor:
        next.pendingInteraction.winner === 'attacker' ? '#22c55e' : '#ef4444',
      tone: 'combat',
    };
  } else if (latestLog) {
    banner = {
      title: latestLog.message,
      subtitle: latestLog.detail ?? `${next.round}라운드 진행 중`,
      accentColor:
        latestLog.tone === 'unity'
          ? '#f43f5e'
          : latestLog.tone === 'danger'
            ? '#ef4444'
            : '#38bdf8',
      tone:
        latestLog.tone === 'unity'
          ? 'unity'
          : latestLog.tone === 'danger'
            ? 'combat'
            : 'player',
    };
  }

  return {
    id: burstId,
    pulses,
    trails,
    combatRegionId,
    banner,
  };
}
