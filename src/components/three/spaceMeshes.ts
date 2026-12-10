import * as THREE from 'three';
import type {
  DevelopmentType,
  HexRegionState,
  RaiderClass,
  ShipType,
} from '../../types/game';

const shipMatCache = new Map<string, THREE.MeshStandardMaterial>();

// 눈이 편안한 저채도(뮤트) 성계 타일 · 천체 팔레트
const MUTED_TRACK_COLORS = {
  science: '#3d7a5f',
  industry: '#87603c',
  commerce: '#8a733b',
  civilization: '#3f6d8c',
  supremacy: '#874449',
  nebula: '#5b4175',
  alliance: '#39627d',
} as const;

function getShipMaterial(color: string): THREE.MeshStandardMaterial {
  const existing = shipMatCache.get(color);
  if (existing) return existing;
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    emissive: new THREE.Color(color),
    emissiveIntensity: 0.28,
    roughness: 0.32,
    metalness: 0.52,
  });
  shipMatCache.set(color, mat);
  return mat;
}

function markDynamic<T extends THREE.Object3D>(obj: T): T {
  obj.userData.disposeDynamic = true;
  return obj;
}

// 3D 육각 성계 섹터 타일 생성
export function createHexTileMesh(
  region: HexRegionState,
  hexRadius = 1.48
): THREE.Group {
  const group = new THREE.Group();

  const shape = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30); // Pointy-top
    const px = hexRadius * Math.cos(angle);
    const py = hexRadius * Math.sin(angle);
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();

  const baseGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.04,
    bevelThickness: 0.04,
  });
  baseGeo.rotateX(Math.PI * 0.5);

  const trackColor = region.planetColor
    ? MUTED_TRACK_COLORS[region.planetColor]
    : region.kind === 'nebula'
      ? MUTED_TRACK_COLORS.nebula
      : MUTED_TRACK_COLORS.alliance;

  const tileColor = !region.isActive
    ? '#090d1a'
    : region.kind === 'nebula'
      ? '#171127'
      : region.kind === 'alliance_base'
        ? '#0d1929'
        : '#0f1626';

  const baseMat = new THREE.MeshStandardMaterial({
    color: tileColor,
    emissive: trackColor,
    emissiveIntensity: region.isActive ? 0.04 : 0.01,
    roughness: 0.72,
    metalness: 0.22,
    transparent: !region.isActive,
    opacity: region.isActive ? 1 : 0.38,
  });

  const baseMesh = markDynamic(new THREE.Mesh(baseGeo, baseMat));
  baseMesh.position.y = 0;
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  // 차분한 헥스 테두리 라인
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 6; i++) {
    const angle = (Math.PI / 180) * (60 * (i % 6) - 30);
    pts.push(
      new THREE.Vector3(
        (hexRadius + 0.02) * Math.cos(angle),
        0.04,
        (hexRadius + 0.02) * Math.sin(angle)
      )
    );
  }
  const edgeGeo = new THREE.BufferGeometry().setFromPoints(pts);
  const edgeMat = new THREE.LineBasicMaterial({
    color: region.isActive ? trackColor : '#273449',
    transparent: true,
    opacity: region.isActive ? 0.45 : 0.24,
  });
  group.add(markDynamic(new THREE.Line(edgeGeo, edgeMat)));

  if (!region.isActive) return group;

  // 구역 타입별 중앙 3D 천체/정거장 장식
  if (region.kind === 'planet') {
    const pGeo = new THREE.SphereGeometry(0.36, 20, 16);
    const pMat = new THREE.MeshStandardMaterial({
      color: trackColor,
      emissive: trackColor,
      emissiveIntensity: 0.12,
      roughness: 0.62,
      metalness: 0.14,
    });
    const planet = markDynamic(new THREE.Mesh(pGeo, pMat));
    planet.position.set(-0.42, 0.28, -0.35);
    planet.castShadow = true;
    group.add(planet);

    // 행성 고리
    const ringGeo = new THREE.TorusGeometry(0.52, 0.022, 8, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#cbd5e1',
      transparent: true,
      opacity: 0.3,
    });
    const ring = markDynamic(new THREE.Mesh(ringGeo, ringMat));
    ring.position.copy(planet.position);
    ring.rotation.set(Math.PI * 0.36, 0.2, 0.15);
    group.add(ring);

    // 위성 구슬 (미점유면 은은한 금빛, 점유됐으면 회색)
    if (region.moonResource) {
      const mGeo = new THREE.SphereGeometry(0.11, 12, 10);
      const mMat = new THREE.MeshStandardMaterial({
        color: region.moonClaimedBy ? '#475569' : '#d4b86a',
        emissive: region.moonClaimedBy ? '#1e293b' : '#9a7b35',
        emissiveIntensity: region.moonClaimedBy ? 0.08 : 0.28,
      });
      const moon = markDynamic(new THREE.Mesh(mGeo, mMat));
      moon.position.set(0.02, 0.45, -0.58);
      group.add(moon);
    }
  } else if (region.kind === 'alliance_base') {
    const hubGeo = new THREE.TorusGeometry(0.34, 0.052, 10, 24);
    hubGeo.rotateX(Math.PI * 0.5);
    const hubMat = new THREE.MeshStandardMaterial({
      color: '#4c82a8',
      emissive: '#274d68',
      emissiveIntensity: 0.2,
      metalness: 0.55,
      roughness: 0.35,
    });
    const hub = markDynamic(new THREE.Mesh(hubGeo, hubMat));
    hub.position.set(-0.35, 0.26, -0.38);
    group.add(hub);

    const coreGeo = new THREE.OctahedronGeometry(0.15, 0);
    const coreMat = new THREE.MeshStandardMaterial({
      color: '#cbb16b',
      emissive: '#8f7535',
      emissiveIntensity: 0.28,
    });
    const core = markDynamic(new THREE.Mesh(coreGeo, coreMat));
    core.position.set(-0.35, 0.34, -0.38);
    group.add(core);
  } else if (region.kind === 'nebula') {
    for (let i = 0; i < 4; i++) {
      const nGeo = new THREE.SphereGeometry(0.24 + (i % 2) * 0.08, 12, 10);
      const nMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? '#7c4da8' : '#9c4c83',
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      });
      const puff = markDynamic(new THREE.Mesh(nGeo, nMat));
      puff.position.set(
        -0.3 + Math.cos(i * 1.5) * 0.24,
        0.22 + (i % 2) * 0.08,
        -0.28 + Math.sin(i * 1.5) * 0.22
      );
      group.add(puff);
    }
  }

  return group;
}

// 4종 우주선 3D 미니어처
export function createShipMesh(
  shipType: ShipType,
  color: string
): THREE.Group {
  const group = new THREE.Group();
  const mat = getShipMaterial(color);
  const engineMat = new THREE.MeshBasicMaterial({ color: '#7dd3fc' });

  if (shipType === 'transport') {
    // 수송선: 화물 쌍동 선체
    const hull = markDynamic(
      new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.28), mat)
    );
    hull.position.y = 0.07;
    group.add(hull);

    const podL = markDynamic(
      new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.22, 10), mat)
    );
    podL.rotation.x = Math.PI * 0.5;
    podL.position.set(-0.11, 0.06, 0);
    group.add(podL);

    const podR = podL.clone();
    podR.position.x = 0.11;
    group.add(markDynamic(podR));

    const thr = markDynamic(
      new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), engineMat)
    );
    thr.position.set(0, 0.07, 0.15);
    group.add(thr);
  } else if (shipType === 'fighter') {
    // 전투기: 날렵한 델타윙 콘
    const coneGeo = new THREE.ConeGeometry(0.11, 0.34, 4);
    coneGeo.rotateX(-Math.PI * 0.5);
    const body = markDynamic(new THREE.Mesh(coneGeo, mat));
    body.position.y = 0.1;
    body.scale.set(1.35, 0.45, 1);
    group.add(body);

    const thr = markDynamic(
      new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), engineMat)
    );
    thr.position.set(0, 0.1, 0.16);
    group.add(thr);
  } else if (shipType === 'science') {
    // 과학선: 원반 센서 링 + 중앙 타워
    const ringGeo = new THREE.TorusGeometry(0.14, 0.028, 8, 22);
    ringGeo.rotateX(Math.PI * 0.5);
    const ring = markDynamic(new THREE.Mesh(ringGeo, mat));
    ring.position.y = 0.1;
    group.add(ring);

    const spire = markDynamic(
      new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.055, 0.18, 10), mat)
    );
    spire.position.y = 0.13;
    group.add(spire);
  } else {
    // 대형 순양함: 거대 주함체 + 쌍포탑 + 금빛 방어막 아크
    const hull = markDynamic(
      new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.44), mat)
    );
    hull.position.y = 0.11;
    group.add(hull);

    const bridge = markDynamic(
      new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.11, 0.16), mat)
    );
    bridge.position.set(0, 0.21, 0.04);
    group.add(bridge);

    const shieldMat = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0.45,
      wireframe: true,
    });
    const shield = markDynamic(
      new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8), shieldMat)
    );
    shield.position.y = 0.12;
    shield.scale.set(0.95, 0.65, 1.2);
    group.add(shield);
  }

  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) obj.castShadow = true;
  });
  return group;
}

// 5종 약탈자(우주괴물) 3D 모델
export function createRaiderMesh(
  raiderClass: RaiderClass,
  color: string
): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.42,
    roughness: 0.28,
    metalness: 0.45,
  });

  if (raiderClass === 'D' || raiderClass === 'C') {
    // 크라켄 / 공허 비룡: 유기체 우주괴물 조형
    const core = markDynamic(
      new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), bodyMat)
    );
    core.position.y = 0.24;
    group.add(core);

    const tentacleCount = raiderClass === 'D' ? 6 : 4;
    for (let i = 0; i < tentacleCount; i++) {
      const ang = (i / tentacleCount) * Math.PI * 2;
      const limb = markDynamic(
        new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.28, 6), bodyMat)
      );
      limb.position.set(Math.cos(ang) * 0.17, 0.14, Math.sin(ang) * 0.17);
      limb.rotation.z = -Math.cos(ang) * 0.7;
      limb.rotation.x = Math.sin(ang) * 0.7;
      group.add(limb);
    }
  } else if (raiderClass === 'S') {
    // 고대 드레드노트: 거대 가시 요새
    const core = markDynamic(
      new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), bodyMat)
    );
    core.position.y = 0.26;
    core.scale.set(1.2, 0.85, 1.4);
    group.add(core);
  } else {
    // 보르티콘 / 펄스 군체
    const shard = markDynamic(
      new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.34, 5), bodyMat)
    );
    shard.position.y = 0.22;
    shard.rotation.x = Math.PI * 0.35;
    group.add(shard);
  }

  // 바닥 적대 위험 링
  const auraGeo = new THREE.RingGeometry(0.24, 0.3, 20);
  auraGeo.rotateX(-Math.PI * 0.5);
  const auraMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.75,
    side: THREE.DoubleSide,
  });
  const aura = markDynamic(new THREE.Mesh(auraGeo, auraMat));
  aura.position.y = 0.03;
  group.add(aura);

  return group;
}

// 개발 건물 5종 3D 모델
export function createDevelopmentMesh(
  devType: DevelopmentType,
  color: string
): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.22,
    roughness: 0.35,
    metalness: 0.4,
  });

  if (devType === 'observatory') {
    const dome = markDynamic(
      new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
        mat
      )
    );
    dome.position.y = 0.08;
    group.add(dome);
  } else if (devType === 'factory') {
    const b = markDynamic(
      new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.18), mat)
    );
    b.position.y = 0.07;
    group.add(b);
    const stack = markDynamic(
      new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.22, 8), mat)
    );
    stack.position.set(0.05, 0.18, -0.03);
    group.add(stack);
  } else if (devType === 'spaceport') {
    const ringGeo = new THREE.TorusGeometry(0.18, 0.035, 8, 22);
    ringGeo.rotateX(Math.PI * 0.5);
    const r = markDynamic(new THREE.Mesh(ringGeo, mat));
    r.position.y = 0.09;
    group.add(r);
  } else if (devType === 'city') {
    for (let i = -1; i <= 1; i++) {
      const h = i === 0 ? 0.28 : 0.18;
      const t = markDynamic(
        new THREE.Mesh(new THREE.BoxGeometry(0.08, h, 0.08), mat)
      );
      t.position.set(i * 0.085, h * 0.5, 0);
      group.add(t);
    }
  } else {
    // obelisk
    const ob = markDynamic(
      new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.38, 4), mat)
    );
    ob.position.y = 0.19;
    group.add(ob);
  }

  return group;
}

// 유니티 솔로 탐사선 3D 모델
export function createUnityProbeMesh(): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: '#f43f5e',
    emissive: '#e11d48',
    emissiveIntensity: 0.6,
    metalness: 0.7,
    roughness: 0.2,
  });
  const orb = markDynamic(new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 1), mat));
  orb.position.y = 0.36;
  group.add(orb);

  const ringGeo = new THREE.TorusGeometry(0.22, 0.02, 8, 20);
  ringGeo.rotateX(Math.PI * 0.4);
  const ring = markDynamic(
    new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#fda4af' }))
  );
  ring.position.y = 0.36;
  group.add(ring);

  return group;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// 3D 구역 상단 한국어 빌보드 라벨
export function createRegionLabelSprite(opts: {
  title: string;
  subtitle: string;
  accentColor: string;
  isReachable: boolean;
  isSelected: boolean;
  isDimmed: boolean;
}): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 400;
  canvas.height = 104;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = opts.isReachable
      ? 'rgba(12, 42, 72, 0.94)'
      : opts.isSelected
        ? 'rgba(15, 58, 92, 0.95)'
        : opts.isDimmed
          ? 'rgba(9, 14, 24, 0.65)'
          : 'rgba(10, 16, 30, 0.88)';
    roundRect(ctx, 18, 10, canvas.width - 36, canvas.height - 20, 20);
    ctx.fill();

    ctx.lineWidth = opts.isReachable || opts.isSelected ? 3 : 2;
    ctx.strokeStyle = opts.isReachable
      ? '#bfa76a'
      : opts.isSelected
        ? '#60a5fa'
        : opts.accentColor;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 25px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillStyle = opts.isDimmed ? '#94a3b8' : '#f1f5f9';
    ctx.fillText(opts.title, canvas.width / 2, 39, canvas.width - 56);

    ctx.font = '700 18px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillStyle = opts.isReachable ? '#d6c28b' : '#cbd5e1';
    ctx.fillText(opts.subtitle, canvas.width / 2, 71, canvas.width - 56);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = markDynamic(new THREE.Sprite(mat));
  sprite.scale.set(1.9, 0.49, 1);
  sprite.renderOrder = 25;
  return sprite;
}

export function disposeDynamicGroup(group: THREE.Group): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.Sprite && obj.userData.disposeDynamic) {
      obj.material.map?.dispose();
      obj.material.dispose();
    } else if (
      (obj instanceof THREE.Mesh ||
        obj instanceof THREE.Line ||
        obj instanceof THREE.Points) &&
      obj.userData.disposeDynamic
    ) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m.dispose());
      } else {
        obj.material.dispose();
      }
    }
  });
  group.clear();
}
