import * as THREE from 'three';

export interface ActiveSpaceVfx {
  group: THREE.Group;
  elapsed: number;
  duration: number;
  update: (progress: number, dt: number) => void;
}

function markDynamic<T extends THREE.Object3D>(obj: T): T {
  obj.userData.disposeDynamic = true;
  return obj;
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

function createVfxTextSprite(text: string, borderColor: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 420;
  canvas.height = 88;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(7, 13, 28, 0.94)';
    roundRect(ctx, 14, 12, canvas.width - 28, canvas.height - 24, 30);
    ctx.fill();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = borderColor;
    ctx.stroke();

    ctx.font = '800 30px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1, canvas.width - 52);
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
  const s = markDynamic(new THREE.Sprite(mat));
  s.scale.set(1.75, 0.37, 1);
  s.renderOrder = 40;
  return s;
}

function createSparkPoints(
  count: number,
  color: string,
  size = 0.11
): {
  points: THREE.Points;
  mat: THREE.PointsMaterial;
  velocities: Float32Array;
} {
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    positions[i * 3] = Math.cos(ang) * 0.12;
    positions[i * 3 + 1] = 0.18;
    positions[i * 3 + 2] = Math.sin(ang) * 0.12;

    const spd = 0.8 + Math.random() * 1.4;
    velocities[i * 3] = Math.cos(ang) * spd * 0.65;
    velocities[i * 3 + 1] = 0.9 + Math.random() * 1.5;
    velocities[i * 3 + 2] = Math.sin(ang) * spd * 0.65;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color,
    size,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return { points: markDynamic(new THREE.Points(geo, mat)), mat, velocities };
}

// 1. 구역 펄스 + 비콘 빛기둥 + 떠오르는 한국어 라벨
export function createSpacePulseVfx(
  pos: { x: number; z: number },
  label: string,
  color: string,
  stackIdx: number,
  isMajor = false
): ActiveSpaceVfx {
  const group = new THREE.Group();
  group.position.set(pos.x, 0.04, pos.z);
  const duration = isMajor ? 2.5 : 2.1;

  const beamH = isMajor ? 2.8 : 2.0;
  const beamGeo = new THREE.CylinderGeometry(0.16, 0.46, beamH, 20, 1, true);
  beamGeo.translate(0, beamH * 0.5, 0);
  const beamMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.38,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beam = markDynamic(new THREE.Mesh(beamGeo, beamMat));
  group.add(beam);

  const ringGeo = new THREE.RingGeometry(0.35, 0.48, 30);
  ringGeo.rotateX(-Math.PI * 0.5);
  const ringMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = markDynamic(new THREE.Mesh(ringGeo, ringMat));
  ring.position.y = 0.04;
  group.add(ring);

  const sparks = createSparkPoints(isMajor ? 24 : 12, color);
  group.add(sparks.points);

  const badge = createVfxTextSprite(label, color);
  const baseY = 1.05 + stackIdx * 0.4;
  badge.position.set(0, baseY, 0);
  group.add(badge);

  return {
    group,
    elapsed: 0,
    duration,
    update: (p, dt) => {
      beamMat.opacity = 0.38 * Math.pow(1 - p, 1.3);
      const s = 0.7 + p * 2.2;
      ring.scale.set(s, s, 1);
      ringMat.opacity = 0.9 * Math.max(0, 1 - p * 1.15);

      const posAttr = sparks.points.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        sparks.velocities[i * 3 + 1] -= dt * 2.0;
        posAttr.setXYZ(
          i,
          posAttr.getX(i) + sparks.velocities[i * 3] * dt,
          Math.max(0.05, posAttr.getY(i) + sparks.velocities[i * 3 + 1] * dt),
          posAttr.getZ(i) + sparks.velocities[i * 3 + 2] * dt
        );
      }
      posAttr.needsUpdate = true;
      sparks.mat.opacity = Math.max(0, 1 - p * 1.2);

      badge.position.y = baseY + p * 0.8;
      (badge.material as THREE.SpriteMaterial).opacity =
        p > 0.72 ? Math.max(0, 1 - (p - 0.72) / 0.28) : 1;
    },
  };
}

// 2. 워프 출격 포물선 광선
export function createWarpLaunchVfx(
  targetPos: { x: number; z: number },
  color: string
): ActiveSpaceVfx {
  const group = new THREE.Group();
  const duration = 1.35;

  // 정거장 외곽(카메라 아래쪽)에서 목표 헥스로 날아드는 워프 궤적
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(targetPos.x * 0.35, 2.2, targetPos.z + 5.2),
    new THREE.Vector3(targetPos.x * 0.7, 2.8, targetPos.z + 2.4),
    new THREE.Vector3(targetPos.x, 0.2, targetPos.z)
  );
  const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.045, 8, false);
  const tubeMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  group.add(markDynamic(new THREE.Mesh(tubeGeo, tubeMat)));

  const orbMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const orb = markDynamic(new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), orbMat));
  group.add(orb);

  return {
    group,
    elapsed: 0,
    duration,
    update: (p) => {
      const tp = Math.min(1, p / 0.55);
      orb.position.copy(curve.getPoint(tp));
      orb.visible = p < 0.62;
      tubeMat.opacity = 0.85 * Math.max(0, 1 - p * 1.25);
    },
  };
}

// 3. 전투 폭발 + 교차 레이저 3D 이펙트
export function createCombatExplosionVfx(pos: {
  x: number;
  z: number;
}): ActiveSpaceVfx {
  const group = new THREE.Group();
  group.position.set(pos.x, 0.18, pos.z);
  const duration = 1.65;

  const lasers: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    const beamGeo = new THREE.CylinderGeometry(0.025, 0.025, 1.35, 8);
    beamGeo.rotateZ(Math.PI * 0.5);
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? '#ef4444' : '#38bdf8',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
    });
    const m = markDynamic(new THREE.Mesh(beamGeo, mat));
    m.rotation.y = ang;
    m.position.y = 0.25 + (i % 2) * 0.14;
    group.add(m);
    lasers.push(mat);
  }

  const sparks = createSparkPoints(36, '#facc15', 0.14);
  group.add(sparks.points);

  return {
    group,
    elapsed: 0,
    duration,
    update: (p, dt) => {
      const flicker = p < 0.45 ? (Math.sin(p * 65) > 0 ? 1 : 0.3) : Math.max(0, 1 - p);
      lasers.forEach((m) => {
        m.opacity = 0.92 * flicker;
      });
      const posAttr = sparks.points.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        sparks.velocities[i * 3 + 1] -= dt * 1.8;
        posAttr.setXYZ(
          i,
          posAttr.getX(i) + sparks.velocities[i * 3] * dt * 1.35,
          Math.max(0.05, posAttr.getY(i) + sparks.velocities[i * 3 + 1] * dt),
          posAttr.getZ(i) + sparks.velocities[i * 3 + 2] * dt * 1.35
        );
      }
      posAttr.needsUpdate = true;
      sparks.mat.opacity = Math.max(0, 1 - p);
    },
  };
}
