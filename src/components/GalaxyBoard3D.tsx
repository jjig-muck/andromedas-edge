import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FACTIONS, TRACK_META } from '../data/factions';
import { RAIDERS } from '../data/raiders';
import { axialToPixel, getAdjacentRegionIds } from '../engine/hex';
import type { GameState, HexRegionState } from '../types/game';
import type { GalaxyVfxBurst } from '../utils/galaxyEffects';
import { GalaxyBoard2D } from './GalaxyBoard2D';
import {
  createDevelopmentMesh,
  createHexTileMesh,
  createRaiderMesh,
  createRegionLabelSprite,
  createShipMesh,
  createUnityProbeMesh,
  disposeDynamicGroup,
} from './three/spaceMeshes';
import {
  type ActiveSpaceVfx,
  createCombatExplosionVfx,
  createSpacePulseVfx,
  createWarpLaunchVfx,
} from './three/spaceVfx';

export type Camera3DMode = '3d' | 'topdown';

interface GalaxyBoard3DProps {
  state: GameState;
  reachableRegionIds: number[];
  selectedRegionId: number | null;
  hoveredRegionId: number | null;
  cameraMode: Camera3DMode;
  resetSignal: number;
  vfxBurst?: GalaxyVfxBurst | null;
  onSelectRegion: (regionId: number) => void;
  onHoverRegion: (regionId: number | null) => void;
}

const HEX_WORLD_R = 1.52;

function toWorldPos(reg: HexRegionState): { x: number; z: number } {
  const { x, y } = axialToPixel(reg.q, reg.r, HEX_WORLD_R);
  return { x, z: y };
}

function getCameraPreset(mode: Camera3DMode): {
  pos: THREE.Vector3;
  target: THREE.Vector3;
} {
  if (mode === 'topdown') {
    return {
      pos: new THREE.Vector3(0, 17.5, 0.3),
      target: new THREE.Vector3(0, 0, 0.3),
    };
  }
  return {
    pos: new THREE.Vector3(0, 10.6, 11.4),
    target: new THREE.Vector3(0, 0, 0.65),
  };
}

export const GalaxyBoard3D: React.FC<GalaxyBoard3DProps> = ({
  state,
  reachableRegionIds,
  selectedRegionId,
  hoveredRegionId,
  cameraMode,
  resetSignal,
  vfxBurst,
  onSelectRegion,
  onHoverRegion,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const onSelectRef = useRef(onSelectRegion);
  const onHoverRef = useRef(onHoverRegion);
  useEffect(() => {
    onSelectRef.current = onSelectRegion;
    onHoverRef.current = onHoverRegion;
  }, [onSelectRegion, onHoverRegion]);

  const sceneRefs = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    regionsGroup: THREE.Group;
    arcGroup: THREE.Group;
    vfxGroup: THREE.Group;
    hitMeshes: THREE.Mesh[];
    pulsingRings: { mesh: THREE.Mesh; baseOpacity: number }[];
    activeVfx: ActiveSpaceVfx[];
    lastBurstId: number;
    cameraTween: {
      active: boolean;
      goalPos: THREE.Vector3;
      goalTarget: THREE.Vector3;
    };
  } | null>(null);

  // 1. WebGL 씬 1회 초기화
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      queueMicrotask(() => setWebglFailed(true));
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#040714');
    scene.fog = new THREE.FogExp2('#040714', 0.014);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.2, 95);
    const preset = getCameraPreset(cameraMode);
    camera.position.copy(preset.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(preset.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.45;
    controls.minPolarAngle = 0.05;
    controls.minDistance = 5.5;
    controls.maxDistance = 28;
    controls.panSpeed = 0.85;
    controls.rotateSpeed = 0.72;
    controls.update();

    // 심우주 성운 조명 (부드러운 뮤트 톤)
    scene.add(new THREE.HemisphereLight('#93c5fd', '#0f172a', 0.88));

    const dirLight = new THREE.DirectionalLight('#f1f5f9', 1.15);
    dirLight.position.set(8, 14, 9);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(2048, 2048);
    scene.add(dirLight);

    const purpleNebula = new THREE.PointLight('#8b5cf6', 11, 28, 1.4);
    purpleNebula.position.set(-7, 4, -5);
    scene.add(purpleNebula);

    const cyanNebula = new THREE.PointLight('#38bdf8', 10, 28, 1.4);
    cyanNebula.position.set(7, 4, 5);
    scene.add(cyanNebula);

    // 450개 우주 별빛 필드
    const starCount = 450;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 56;
      starPos[i * 3 + 1] = -6 + Math.random() * 18;
      starPos[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: '#e0f2fe',
      size: 0.11,
      transparent: true,
      opacity: 0.78,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    const regionsGroup = new THREE.Group();
    const arcGroup = new THREE.Group();
    const vfxGroup = new THREE.Group();
    scene.add(regionsGroup);
    scene.add(arcGroup);
    scene.add(vfxGroup);

    const cameraTween = {
      active: false,
      goalPos: preset.pos.clone(),
      goalTarget: preset.target.clone(),
    };
    const onControlStart = () => {
      cameraTween.active = false;
    };
    controls.addEventListener('start', onControlStart);

    sceneRefs.current = {
      scene,
      camera,
      controls,
      regionsGroup,
      arcGroup,
      vfxGroup,
      hitMeshes: [],
      pulsingRings: [],
      activeVfx: [],
      lastBurstId: 0,
      cameraTween,
    };

    // Raycaster 클릭 / 호버
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos: { x: number; y: number } | null = null;
    let lastHover: number | null = null;

    const hitRegionId = (cx: number, cy: number): number | null => {
      const refs = sceneRefs.current;
      if (!refs || refs.hitMeshes.length === 0) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((cx - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((cy - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(refs.hitMeshes, false);
      if (hits.length > 0 && typeof hits[0].object.userData.regionId === 'number') {
        return hits[0].object.userData.regionId as number;
      }
      return null;
    };

    const onDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      if (!downPos) return;
      const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      downPos = null;
      if (dist > 6) return;
      const id = hitRegionId(e.clientX, e.clientY);
      if (id !== null) onSelectRef.current(id);
    };
    const onMove = (e: PointerEvent) => {
      const id = hitRegionId(e.clientX, e.clientY);
      renderer.domElement.style.cursor = id !== null ? 'pointer' : 'grab';
      if (id !== lastHover) {
        lastHover = id;
        onHoverRef.current(id);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('pointermove', onMove);

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(1, entry.contentRect.width);
      const h = Math.max(1, entry.contentRect.height);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    // 애니메이션 루프 (Clock: getDelta()만 사용해 dt 정확도 보장)
    const clock = new THREE.Clock();
    let totalTime = 0;
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      totalTime += dt;

      stars.rotation.y += dt * 0.008;

      const refs = sceneRefs.current;
      if (refs) {
        if (refs.cameraTween.active) {
          camera.position.lerp(refs.cameraTween.goalPos, 0.16);
          controls.target.lerp(refs.cameraTween.goalTarget, 0.16);
          if (
            camera.position.distanceTo(refs.cameraTween.goalPos) < 0.06 &&
            controls.target.distanceTo(refs.cameraTween.goalTarget) < 0.06
          ) {
            refs.cameraTween.active = false;
          }
        }

        const pulse = 0.5 + 0.5 * Math.sin(totalTime * 3.4);
        for (const r of refs.pulsingRings) {
          const mat = r.mesh.material;
          if (mat instanceof THREE.MeshBasicMaterial) {
            mat.opacity = r.baseOpacity * (0.68 + 0.32 * pulse);
          }
          const s = 0.985 + 0.025 * pulse;
          r.mesh.scale.set(s, s, 1);
        }

        for (let i = refs.activeVfx.length - 1; i >= 0; i--) {
          const vfx = refs.activeVfx[i];
          vfx.elapsed += dt;
          vfx.update(Math.min(1, vfx.elapsed / vfx.duration), dt);
          if (vfx.elapsed >= vfx.duration) {
            refs.vfxGroup.remove(vfx.group);
            disposeDynamicGroup(vfx.group);
            refs.activeVfx.splice(i, 1);
          }
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointermove', onMove);

      const refs = sceneRefs.current;
      if (refs) {
        disposeDynamicGroup(refs.regionsGroup);
        disposeDynamicGroup(refs.arcGroup);
        disposeDynamicGroup(refs.vfxGroup);
        refs.activeVfx = [];
        sceneRefs.current = null;
      }
      starGeo.dispose();
      starMat.dispose();
      controls.dispose();
      renderer.dispose();
    };
    // 씬 1회 초기화 전용
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. 카메라 프리셋 부드러운 전환
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;
    const preset = getCameraPreset(cameraMode);
    refs.cameraTween.goalPos.copy(preset.pos);
    refs.cameraTween.goalTarget.copy(preset.target);
    refs.cameraTween.active = true;
  }, [cameraMode, resetSignal]);

  // 3. 성계 구역 · 우주선 · 약탈자 · 개발 건물 · 라벨 동기화
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;
    disposeDynamicGroup(refs.regionsGroup);
    refs.hitMeshes = [];
    refs.pulsingRings = [];

    const hasReachableMode = reachableRegionIds.length > 0;

    for (const reg of state.regions) {
      const world = toWorldPos(reg);
      const regGroup = new THREE.Group();
      regGroup.position.set(world.x, 0, world.z);

      regGroup.add(createHexTileMesh(reg, HEX_WORLD_R - 0.04));

      const isReachable = reachableRegionIds.includes(reg.id);
      const isSelected = selectedRegionId === reg.id;
      const isHovered = hoveredRegionId === reg.id;

      // 클릭 히트 판정 원반 (활성 구역만 클릭 허용)
      if (reg.isActive) {
        const hitGeo = new THREE.CylinderGeometry(
          HEX_WORLD_R * 0.85,
          HEX_WORLD_R * 0.85,
          0.08,
          6
        );
        const hitMat = new THREE.MeshBasicMaterial({
          color: '#ffffff',
          transparent: true,
          opacity: 0.001,
          depthWrite: false,
        });
        const hitMesh = new THREE.Mesh(hitGeo, hitMat);
        hitMesh.position.y = 0.06;
        hitMesh.userData.regionId = reg.id;
        hitMesh.userData.disposeDynamic = true;
        regGroup.add(hitMesh);
        refs.hitMeshes.push(hitMesh);
      }

      // 선택/출격 가능 하이라이트 링 (과한 발광 없이 은은하고 얇게 표시)
      let ringColor: string | null = null;
      let ringOpacity = 0.34;
      let shouldPulse = false;
      if (hasReachableMode && isReachable) {
        ringColor = '#c4ad70';
        ringOpacity = 0.34;
        shouldPulse = true;
      } else if (isSelected) {
        ringColor = '#60a5fa';
        ringOpacity = 0.78;
      } else if (isHovered && reg.isActive) {
        ringColor = '#cbd5e1';
        ringOpacity = 0.55;
      }

      if (ringColor) {
        const ringGeo = new THREE.RingGeometry(1.17, 1.24, 6);
        ringGeo.rotateX(-Math.PI * 0.5);
        ringGeo.rotateY(Math.PI / 6);
        const ringMat = new THREE.MeshBasicMaterial({
          color: ringColor,
          transparent: true,
          opacity: ringOpacity,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const rMesh = new THREE.Mesh(ringGeo, ringMat);
        rMesh.position.y = 0.065;
        rMesh.userData.disposeDynamic = true;
        regGroup.add(rMesh);
        if (shouldPulse) {
          refs.pulsingRings.push({ mesh: rMesh, baseOpacity: ringOpacity });
        }
      }

      // 구역 내 미니어처 배치 (개발 건물 · 플레이어 함선 · 유니티 · 약탈자)
      if (reg.isActive) {
        const pieces: THREE.Object3D[] = [];

        if (reg.development) {
          const track = reg.planetColor ?? 'industry';
          pieces.push(
            createDevelopmentMesh(reg.development.type, TRACK_META[track].color)
          );
        }

        for (const p of state.players) {
          const fColor = FACTIONS[p.factionId].themeColor;
          const pShips = p.ships.filter(
            (s) => s.location === 'board' && s.regionId === reg.id
          );
          for (const sh of pShips) {
            pieces.push(createShipMesh(sh.type, fColor));
          }
        }

        if (state.unity.enabled) {
          if (state.unity.probeRegionId === reg.id) {
            pieces.push(createUnityProbeMesh());
          }
          const uShips = state.unity.ships.filter(
            (s) => s.location === 'board' && s.regionId === reg.id
          );
          for (const sh of uShips) {
            pieces.push(createShipMesh(sh.type, '#f43f5e'));
          }
        }

        const raidersHere = state.raiders.filter((r) => r.regionId === reg.id);
        for (const rd of raidersHere) {
          const def = RAIDERS[rd.defId];
          pieces.push(createRaiderMesh(def.raiderClass, def.color));
        }

        pieces.forEach((mesh, idx) => {
          const ang = (idx / Math.max(1, pieces.length)) * Math.PI * 2 + 0.5;
          const rad = pieces.length === 1 ? 0.3 : 0.52;
          mesh.position.set(
            0.22 + Math.cos(ang) * rad,
            0.06,
            0.16 + Math.sin(ang) * rad
          );
          mesh.rotation.y = -ang;
          regGroup.add(mesh);
        });

        const accent = reg.planetColor
          ? TRACK_META[reg.planetColor].color
          : reg.kind === 'nebula'
            ? '#c084fc'
            : '#38bdf8';

        const sub =
          reg.kind === 'planet'
            ? `${TRACK_META[reg.planetColor ?? 'industry'].label}${
                reg.development
                  ? ` · ${TRACK_META[reg.planetColor ?? 'industry'].devName}`
                  : reg.moonResource && !reg.moonClaimedBy
                    ? ' · 🌙위성'
                    : ''
              }`
            : reg.kind === 'alliance_base'
              ? '연맹 기지'
              : '성운';

        const label = createRegionLabelSprite({
          title: `${reg.id}. ${reg.name}`,
          subtitle: isReachable ? '🚀 출격 가능 · ' + sub : sub,
          accentColor: accent,
          isReachable: hasReachableMode && isReachable,
          isSelected,
          isDimmed: hasReachableMode && !isReachable,
        });
        label.position.set(0, 0.98, -0.45);
        regGroup.add(label);
      } else {
        const label = createRegionLabelSprite({
          title: `🔒 ${reg.name}`,
          subtitle: '사건 발생 시 개방',
          accentColor: '#334155',
          isReachable: false,
          isSelected: false,
          isDimmed: true,
        });
        label.position.set(0, 0.72, 0);
        regGroup.add(label);
      }

      refs.regionsGroup.add(regGroup);
    }
  }, [state, reachableRegionIds, selectedRegionId, hoveredRegionId]);

  // 4. 포커스 구역 인접 3D 아치 선
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;
    disposeDynamicGroup(refs.arcGroup);

    const focusId = hoveredRegionId ?? selectedRegionId;
    if (!focusId) return;
    const focusReg = state.regions.find((r) => r.id === focusId && r.isActive);
    if (!focusReg) return;
    const startW = toWorldPos(focusReg);

    for (const adjId of getAdjacentRegionIds(state.regions, focusId)) {
      const adj = state.regions.find((r) => r.id === adjId);
      if (!adj) continue;
      const endW = toWorldPos(adj);
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(startW.x, 0.14, startW.z),
        new THREE.Vector3((startW.x + endW.x) * 0.5, 0.75, (startW.z + endW.z) * 0.5),
        new THREE.Vector3(endW.x, 0.14, endW.z)
      );
      const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(18));
      const mat = new THREE.LineBasicMaterial({
        color: '#fde047',
        transparent: true,
        opacity: 0.85,
      });
      const line = new THREE.Line(geo, mat);
      line.userData.disposeDynamic = true;
      refs.arcGroup.add(line);
    }
  }, [state.regions, hoveredRegionId, selectedRegionId]);

  // 5. 실시간 우주 VFX 재생
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs || !vfxBurst) return;
    if (vfxBurst.id === refs.lastBurstId) return;
    refs.lastBurstId = vfxBurst.id;

    const getPos = (id: number) => {
      const r = state.regions.find((reg) => reg.id === id);
      return r ? toWorldPos(r) : null;
    };

    for (const tr of vfxBurst.trails) {
      const p = getPos(tr.regionId);
      if (!p) continue;
      const vfx = createWarpLaunchVfx(p, tr.color);
      refs.vfxGroup.add(vfx.group);
      refs.activeVfx.push(vfx);
    }

    if (vfxBurst.combatRegionId !== null) {
      const p = getPos(vfxBurst.combatRegionId);
      if (p) {
        const vfx = createCombatExplosionVfx(p);
        refs.vfxGroup.add(vfx.group);
        refs.activeVfx.push(vfx);
      }
    }

    const stackCount = new Map<number, number>();
    for (const pulse of vfxBurst.pulses) {
      const p = getPos(pulse.regionId);
      if (!p) continue;
      const idx = stackCount.get(pulse.regionId) ?? 0;
      stackCount.set(pulse.regionId, idx + 1);
      const vfx = createSpacePulseVfx(p, pulse.label, pulse.color, idx, pulse.isMajor);
      refs.vfxGroup.add(vfx.group);
      refs.activeVfx.push(vfx);
    }
  }, [vfxBurst, state.regions]);

  if (webglFailed) {
    return (
      <div style={{ padding: '72px 16px 16px', maxWidth: '900px', margin: '0 auto' }}>
        <GalaxyBoard2D
          state={state}
          reachableRegionIds={reachableRegionIds}
          selectedRegionId={selectedRegionId}
          vfxBurst={vfxBurst}
          onSelectRegion={onSelectRegion}
        />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="galaxy-3d-viewport"
      aria-label="안드로메다의 엣지 3D 우주 디오라마"
    />
  );
};
