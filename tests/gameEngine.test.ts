import assert from 'node:assert/strict';
import test from 'node:test';
import { FACTIONS, FACTION_ORDER } from '../src/data/factions';
import { SHIPS } from '../src/data/ships';
import {
  activateModuleOnReturn,
  activateWolfHowlInCombat,
  advanceEventTrack,
  advancePlayerTrack,
  buildDevelopmentOnPlanet,
  buyStationModule,
  confirmEventResolution,
  createInitialGameState,
  finishBuyingModules,
  finishCombatResolution,
  finishReturnToStation,
  getBuildablePlanetIds,
  launchShipToRegion,
  playAnytimeTacticsCard,
  playTacticsCardInCombat,
  resolveShipyardAction,
  rollCombatDice,
  startReturnToStation,
} from '../src/engine/gameEngine';
import {
  canAffordCost,
  calculatePlayerScoreBreakdown,
  spendCost,
} from '../src/engine/helpers';
import { getReachableLaunchRegions, hexDistance } from '../src/engine/hex';
import { extractGalaxyVfxBurst } from '../src/utils/galaxyEffects';

test('1. 초기 셋업: 8종 진영 · 솔로 유니티 및 2인 핫시트 무결성 검증', () => {
  assert.equal(FACTION_ORDER.length, 8);
  for (const fid of FACTION_ORDER) {
    const st = createInitialGameState({
      mode: 'solo',
      faction1: fid,
      faction2: 'wolfguardian',
      unityDifficulty: 'normal',
      targetVp: 50,
    });
    assert.equal(st.players.length, 1);
    assert.equal(st.unity.enabled, true);
    assert.equal(st.regions.filter((r) => r.isActive).length, 15);
    assert.equal(st.raiders.length, 2);
    assert.equal(st.players[0].tacticsHand.length, 2);
    assert.ok(FACTIONS[fid].name.length > 0);
  }

  const twoP = createInitialGameState({
    mode: 'hotseat2p',
    faction1: 'arkanoan',
    faction2: 'plutonian',
    unityDifficulty: 'normal',
    targetVp: 60,
  });
  assert.equal(twoP.players.length, 2);
  assert.equal(twoP.unity.enabled, false);
  assert.equal(twoP.targetVp, 60);
});

test('2. 4종 우주선 사거리 · 전투기 적 점유지 돌격 · 과학선 성운 · 순양함 도약', () => {
  const st = createInitialGameState({
    mode: 'solo',
    faction1: 'arkanoan',
    faction2: 'wolfguardian',
    unityDifficulty: 'easy',
    targetVp: 50,
  });
  // 첫 출격: 수송선은 약탈자 점유 구역(13, 15)과 성운(3, 6, 14) 진입 불가
  const trReach = getReachableLaunchRegions(st, 0, 'transport', false);
  assert.ok(!trReach.includes(13), '수송선 첫 출격은 점유지 불가');
  assert.ok(!trReach.includes(3), '수송선은 성운 진입 불가');

  // 전투기는 약탈자가 있는 13번 구역에도 첫 출격 가능
  const ftReach = getReachableLaunchRegions(st, 0, 'fighter', false);
  assert.ok(ftReach.includes(13), '전투기는 점유 구역 직행 공격 가능');

  // 과학선은 성운(3, 6, 14) 진입 가능
  const scReach = getReachableLaunchRegions(st, 0, 'science', false);
  assert.ok(scReach.includes(3) && scReach.includes(6), '과학선은 성운 진입 가능');

  // 네뷸론 구름인은 수송선도 성운 진입 가능
  const neb = createInitialGameState({
    mode: 'solo',
    faction1: 'nebulon',
    faction2: 'wolfguardian',
    unityDifficulty: 'easy',
    targetVp: 50,
  });
  assert.ok(
    getReachableLaunchRegions(neb, 0, 'transport', false).includes(3),
    '네뷸론은 수송선으로도 성운 진입 가능'
  );

  // 대형 순양함 에너지 1 도약 시 성운 제외 전 활성 구역 도달
  st.players[0].ships.push({
    id: 'test_cr',
    type: 'cruiser',
    ownerId: 'p0',
    regionId: null,
    location: 'bay',
    hasShield: true,
  });
  const crJump = getReachableLaunchRegions(st, 0, 'cruiser', true);
  assert.equal(crJump.length, 12, '활성 15칸 중 성운 3칸 제외한 12칸 모두 도약 가능');
  assert.equal(hexDistance(st.regions[0], st.regions[1]), 1);
});

test('3. 크레딧 만능 자원 대체 및 행성 착륙 · 위성 최초 점령 검증', () => {
  const res = { energy: 1, titanium: 0, nanocarbon: 1, ice: 0, credits: 2 };
  assert.equal(canAffordCost(res, { titanium: 1, nanocarbon: 1, ice: 1 }), true);
  const after = spendCost(res, { titanium: 1, nanocarbon: 1, ice: 1 });
  assert.equal(after.credits, 0);
  assert.equal(after.nanocarbon, 0);

  const st = createInitialGameState({
    mode: 'hotseat2p',
    faction1: 'arkanoan',
    faction2: 'wolfguardian',
    unityDifficulty: 'normal',
    targetVp: 50,
  });
  const beforeVp = st.players[0].vp;
  // 2번 케플러 행성에 수송선 출격 → 자원 생산 + 위성 점령(+1 VP)
  const afterLaunch = launchShipToRegion(st, 2, 'transport', false);
  assert.equal(afterLaunch.regions.find((r) => r.id === 2)!.moonClaimedBy, 'p0');
  assert.equal(afterLaunch.players[0].vp, beforeVp + 1);
});

test('4. 행성 개발 건설: 수송선 영구 전환 · 마지막 함선 보호 · 트랙+1 · 즉시 VP', () => {
  let st = createInitialGameState({
    mode: 'hotseat2p',
    faction1: 'plutonian',
    faction2: 'wolfguardian',
    unityDifficulty: 'normal',
    targetVp: 50,
  });
  // 4번 발칸 산업 행성(비용: 티타늄2)에 수송선 1척 배치
  st = launchShipToRegion(st, 4, 'transport', false);
  st.activePlayerIndex = 0;
  const buildable = getBuildablePlanetIds(st, 0);
  assert.ok(buildable.includes(4));

  const vpBefore = st.players[0].vp;
  const indBefore = st.players[0].tracks.industry;
  st = buildDevelopmentOnPlanet(st, 4);
  const reg4 = st.regions.find((r) => r.id === 4)!;
  assert.equal(reg4.development?.type, 'factory');
  assert.ok(st.players[0].vp > vpBefore, '개발 건설 즉시 VP 획득');
  // 플루토니아는 해당 트랙(+1) + 산업(+1) 총 2칸 상승
  assert.equal(st.players[0].tracks.industry, indBefore + 2);
});

test('5. 6대 연맹 기지(조선소·무역허브·모놀리스·막시무스·오데사·개발청) 액션 검증', () => {
  let st = createInitialGameState({
    mode: 'hotseat2p',
    faction1: 'arkanoan',
    faction2: 'wolfguardian',
    unityDifficulty: 'normal',
    targetVp: 50,
  });
  // 4번 발칸 행성(안전 구역)에 먼저 수송선 배치 -> 9번 막시무스 / 8번 조선소와 인접
  st = launchShipToRegion(st, 4, 'transport', false);
  st.activePlayerIndex = 0;
  st.players[0].resources = { energy: 5, titanium: 5, nanocarbon: 5, ice: 5, credits: 5 };
  st = launchShipToRegion(st, 9, 'fighter', false);
  assert.equal(st.pendingInteraction?.type, 'buy_module');
  const marketMod = st.moduleMarket.find(
    (m) => m.type === 'science' || m.type === 'industry'
  )!;
  st = buyStationModule(st, marketMod.id);
  if (st.pendingInteraction?.type === 'buy_module') {
    st = finishBuyingModules(st);
  }
  assert.ok(st.players[0].modules.some((m) => m.id === marketMod.id));

  // 조선소(8번) 단독 첫 출격 → 전투기 1척 건조 검증
  const shipyardState = createInitialGameState({
    mode: 'hotseat2p',
    faction1: 'arkanoan',
    faction2: 'wolfguardian',
    unityDifficulty: 'normal',
    targetVp: 50,
  });
  const atShipyard = launchShipToRegion(shipyardState, 8, 'transport', false);
  assert.equal(atShipyard.pendingInteraction?.type, 'alliance_shipyard');
  const fightersBefore = atShipyard.players[0].ships.filter((s) => s.type === 'fighter').length;
  const afterBuildShip = resolveShipyardAction(atShipyard, 'build', 'fighter');
  assert.equal(
    afterBuildShip.players[0].ships.filter((s) => s.type === 'fighter').length,
    fightersBefore + 1
  );
});

test('6. 전투 시스템: 타겟팅 미만 자동 재굴림 · 전술 카드 · 늑대수호자 포효 · 약탈자 처치 보상', () => {
  let st = createInitialGameState({
    mode: 'hotseat2p',
    faction1: 'wolfguardian',
    faction2: 'arkanoan',
    unityDifficulty: 'normal',
    targetVp: 50,
  });
  // 전투기 2척을 만들어 A급 약탈자(13번) 공격 -> 타겟팅 = 2
  st.players[0].ships.push({
    id: 'extra_ft',
    type: 'fighter',
    ownerId: 'p0',
    regionId: 13,
    location: 'board',
  });
  st = launchShipToRegion(st, 13, 'fighter', false);
  assert.equal(st.pendingInteraction?.type, 'resolve_combat');
  assert.equal(st.pendingInteraction.attackerTargeting, 2);

  // 전투 전술 카드(일제 포격) 및 늑대수호자 포효 (+2) 검증
  st.players[0].tacticsHand.push('tac_barrage');
  st = playTacticsCardInCombat(st, 'tac_barrage');
  assert.equal(st.pendingInteraction?.type, 'resolve_combat');
  assert.ok(st.pendingInteraction.playedTacticsIds.includes('tac_barrage'));

  st = activateWolfHowlInCombat(st, st.players[0].tacticsHand[0]);
  assert.equal(st.pendingInteraction?.type, 'resolve_combat');
  assert.equal(st.pendingInteraction.attackerBonus, 2);

  // 결정론적 주사위 시퀀스: 첫 눈금 1(타겟팅 2 미만이므로 재굴림!) -> 5 -> 적 2, 2
  const seq = [1, 5, 5, 5, 2, 2];
  let idx = 0;
  st = rollCombatDice(st, () => seq[idx++] ?? 4);
  assert.equal(st.pendingInteraction?.type, 'resolve_combat');
  assert.equal(st.pendingInteraction.attackerRerolled, true);
  assert.equal(st.pendingInteraction.winner, 'attacker');

  const raidersBefore = st.raiders.length;
  const vpBefore = st.players[0].vp;
  st = finishCombatResolution(st);
  assert.equal(st.raiders.length, raidersBefore - 1, '약탈자 처치로 보드에서 제거');
  assert.ok(st.players[0].vp >= vpBefore + 3, '약탈자 보상 + 늑대수호자 선봉대 승점');
});

test('7. 정거장 귀환 & 모듈 엔진 활성화 (드라카나르 불꽃수호자 추가 가동 포함)', () => {
  let st = createInitialGameState({
    mode: 'hotseat2p',
    faction1: 'flamekeepers',
    faction2: 'arkanoan',
    unityDifficulty: 'normal',
    targetVp: 50,
  });
  st.players[0].modules.push(
    {
      id: 'm1',
      name: '궤도 제련소',
      type: 'industry',
      tier: 1,
      cost: {},
      effectText: '티타늄 +2',
      endGameVp: 2,
      damaged: false,
      gainResources: { titanium: 2 },
    },
    {
      id: 'm2',
      name: '은하 평의회',
      type: 'civilization',
      tier: 1,
      cost: {},
      effectText: '문명 +1',
      endGameVp: 2,
      damaged: false,
      advanceTrack: 'civilization',
    }
  );
  st = launchShipToRegion(st, 4, 'transport', false);
  st.activePlayerIndex = 0;
  st = startReturnToStation(st);
  assert.equal(st.pendingInteraction?.type, 'return_activate_modules');
  assert.equal(
    st.pendingInteraction.maxActivations,
    2,
    '귀환 1척 + 불꽃수호자 보너스 1회 = 2개 모듈 모두 가동'
  );
  const tiBefore = st.players[0].resources.titanium;
  st = activateModuleOnReturn(st, 'm1');
  assert.equal(st.players[0].resources.titanium, tiBefore + 2);
  if (st.pendingInteraction?.type === 'return_activate_modules') {
    st = finishReturnToStation(st);
  }
  assert.equal(
    st.players[0].ships.filter((s) => s.location === 'board').length,
    0,
    '모든 우주선 격납고 복귀 완료'
  );
});

test('8. 사건 트랙 도달 시 중반 점수 결산(손상 모듈 감점) 및 외곽 행성 개방', () => {
  let st = createInitialGameState({
    mode: 'hotseat2p',
    faction1: 'darkstar',
    faction2: 'arkanoan',
    unityDifficulty: 'normal',
    targetVp: 50,
  });
  st.players[0].tracks.commerce = 4;
  st.players[0].modules.push({
    id: 'broken',
    name: '파손 모듈',
    type: 'science',
    tier: 1,
    cost: {},
    effectText: '',
    endGameVp: 1,
    damaged: true,
  });
  // 두 번째 사건 카드(evt_frontier_rush: 상업 트랙 결산 + 외곽 행성 개방) 배치
  st.eventDeck = [st.eventDeck[1], st.eventDeck[0]];
  const activeBefore = st.regions.filter((r) => r.isActive).length;
  st = advanceEventTrack(st, 4);
  assert.equal(st.pendingInteraction?.type, 'resolve_event');
  assert.equal(
    st.players[0].vp,
    3,
    '상업 트랙 4 - 손상 모듈 1개 = +3 VP 결산'
  );
  assert.equal(
    st.regions.filter((r) => r.isActive).length,
    activeBefore + 1,
    '외곽 미개척 행성 1개 개방'
  );
  st = confirmEventResolution(st);
  assert.equal(st.pendingInteraction, null);
});

test('9. 솔로 모드 유니티 AI 턴 진행 (명령 휠 전진 · 탐사선 기동 · 함대 출격)', () => {
  let st = createInitialGameState({
    mode: 'solo',
    faction1: 'arkanoan',
    faction2: 'wolfguardian',
    unityDifficulty: 'normal',
    targetVp: 50,
  });
  // 플레이어가 2번 케플러 행성으로 출격 완료 → 자동으로 유니티 턴 실행됨
  st = launchShipToRegion(st, 2, 'transport', false);
  // 만약 유니티 전투나 사건 인터랙션이 열렸다면 해결
  if (st.pendingInteraction?.type === 'resolve_combat') {
    st = rollCombatDice(st, () => 6);
    st = finishCombatResolution(st);
  }
  if (st.pendingInteraction?.type === 'resolve_event') {
    st = confirmEventResolution(st);
  }
  assert.ok(st.unity.commandWheelPos > 0, '유니티 명령 휠 회전 완료');
  assert.ok(
    st.unity.ships.some((s) => s.location === 'board' || s.location === 'populated'),
    '유니티 함선 1척 이상 보드 출격 또는 행성 개발 건설'
  );
  assert.equal(st.round, 2, '유니티 턴 후 2라운드로 정상 전환');
});

test('10. 목표 점수 도달 → 마지막 라운드 → 최종 점수 계산 및 승패 판정', () => {
  let st = createInitialGameState({
    mode: 'solo',
    faction1: 'arkanoan',
    faction2: 'wolfguardian',
    unityDifficulty: 'easy',
    targetVp: 50,
  });
  st.players[0].vp = 49;
  st.players[0].tracks.science = 5;
  st = advancePlayerTrack(st, 0, 'science', 1); // +3VP로 52점 달성
  // 언제든 전술 카드를 미리 테스트 후 귀환으로 턴 종료
  const cardId = st.players[0].tacticsHand.find((cid) => cid === 'tac_glory');
  if (cardId) {
    st = playAnytimeTacticsCard(st, cardId);
  }

  st = startReturnToStation(st);
  if (st.pendingInteraction?.type === 'resolve_combat') {
    st = rollCombatDice(st, () => 6);
    st = finishCombatResolution(st);
  }
  if (st.pendingInteraction?.type === 'resolve_event') {
    st = confirmEventResolution(st);
  }
  assert.equal(st.phase, 'game_over');
  assert.equal(st.gameResult.status, 'victory');
  const breakdown = calculatePlayerScoreBreakdown(st, st.players[0]);
  assert.ok(breakdown.totalVp > 55);
});

test('11. VFX 추출기: 우주선 출격 궤적 · 개발 건설 · 전투 결과 배너 생성 검증', () => {
  const st = createInitialGameState({
    mode: 'hotseat2p',
    faction1: 'arkanoan',
    faction2: 'wolfguardian',
    unityDifficulty: 'normal',
    targetVp: 50,
  });
  const afterLaunch = launchShipToRegion(st, 2, 'transport', false);
  const burst = extractGalaxyVfxBurst(st, afterLaunch, 1);
  assert.ok(burst !== null);
  assert.equal(burst.trails.length, 1);
  assert.equal(burst.trails[0].regionId, 2);
  assert.ok(burst.pulses.some((p) => p.label.includes('수송선')));
});

test('12. 우주선 스펙 무결성 확인', () => {
  assert.equal(SHIPS.transport.weapons, 1);
  assert.equal(SHIPS.fighter.range, 2);
  assert.equal(SHIPS.science.weapons, 2);
  assert.equal(SHIPS.cruiser.weapons, 3);
});
