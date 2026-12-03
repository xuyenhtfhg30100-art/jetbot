import * as THREE from 'three';
import { TechSector, DataCoreItem, HazardItem, XpOrbItem } from '../../types/game';
import { createMonolithGlyphTexture, createEarthSphereTexture } from '../materials';
import { MapId, MapThemeColors } from '../../data/maps';
import { MISSION_WAYPOINTS } from '../../data/missionCourse';
import { ObstacleBox } from '../../utils/pathfinder';

export function disposeObjectTree(root: THREE.Object3D) {
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = (mesh as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => m.dispose());
    } else if (mat) {
      mat.dispose();
    }
  });
}

export interface TechMonolithObject {
  sector: TechSector;
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  glyphRing: THREE.Mesh;
  beaconLight: THREE.PointLight;
  skyBeam: THREE.Mesh;
  update: (time: number) => void;
}

export function createTechMonolith(sector: TechSector): TechMonolithObject {
  const group = new THREE.Group();
  group.position.set(...sector.worldPos);

  const baseSlateMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.9,
    roughness: 0.25,
  });

  const coreEmissiveMat = new THREE.MeshStandardMaterial({
    color: sector.color,
    emissive: sector.color,
    emissiveIntensity: 0.8,
    metalness: 0.2,
    roughness: 0.1,
  });

  // 1. Pedestal Base
  const baseGeo = new THREE.CylinderGeometry(3.2, 4.0, 1.2, 8);
  const baseMesh = new THREE.Mesh(baseGeo, baseSlateMat);
  baseMesh.position.y = 0.6;
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  // 2. Outer Tiered Pylons (4 Quadrant Columns)
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    const pylonGeo = new THREE.BoxGeometry(0.8, 12, 0.8);
    const pylon = new THREE.Mesh(pylonGeo, baseSlateMat);
    pylon.position.set(Math.cos(angle) * 2.2, 6.6, Math.sin(angle) * 2.2);
    pylon.castShadow = true;
    group.add(pylon);
  }

  // 3. Central Crystalline Data Core
  const coreGeo = new THREE.OctahedronGeometry(1.5, 2);
  const coreMesh = new THREE.Mesh(coreGeo, coreEmissiveMat);
  coreMesh.position.y = 6.5;
  group.add(coreMesh);

  // 4. Floating Glyph Ring with Procedural Canvas Texture
  const ringGeo = new THREE.CylinderGeometry(2.6, 2.6, 1.4, 24, 1, true);
  const glyphTex = createMonolithGlyphTexture(sector.hexColor);
  const ringMat = new THREE.MeshBasicMaterial({
    map: glyphTex,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const glyphRing = new THREE.Mesh(ringGeo, ringMat);
  glyphRing.position.y = 6.5;
  group.add(glyphRing);

  // 5. Sky Beacon & Point Light
  const skyBeamGeo = new THREE.CylinderGeometry(0.08, 0.4, 60, 8);
  const skyBeamMat = new THREE.MeshBasicMaterial({
    color: sector.color,
    transparent: true,
    opacity: 0.35,
    blending: THREE.AdditiveBlending,
  });
  const skyBeam = new THREE.Mesh(skyBeamGeo, skyBeamMat);
  skyBeam.position.y = 35;
  group.add(skyBeam);

  const beaconLight = new THREE.PointLight(sector.color, 4, 25);
  beaconLight.position.y = 7.5;
  group.add(beaconLight);

  return {
    sector,
    group,
    coreMesh,
    glyphRing,
    beaconLight,
    skyBeam,
    update: (time: number) => {
      coreMesh.rotation.y = time * 0.8;
      coreMesh.rotation.x = Math.sin(time * 0.5) * 0.3;
      coreMesh.position.y = 6.5 + Math.sin(time * 1.5) * 0.4;
      glyphRing.rotation.y = -time * 0.4;
      skyBeamMat.opacity = 0.25 + Math.sin(time * 3) * 0.15;
    },
  };
}

export function createDataCores(items: DataCoreItem[]): {
  group: THREE.Group;
  items: Array<{ id: number; mesh: THREE.Mesh; item: DataCoreItem }>;
  update: (time: number) => void;
} {
  const group = new THREE.Group();
  const instances: Array<{ id: number; mesh: THREE.Mesh; item: DataCoreItem }> = [];

  const matQuantum = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.9,
    metalness: 0.1,
    roughness: 0.1,
  });

  const matNeural = new THREE.MeshStandardMaterial({
    color: 0xa855f7,
    emissive: 0x7e22ce,
    emissiveIntensity: 0.9,
    metalness: 0.1,
    roughness: 0.1,
  });

  const matEnergy = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xeab308,
    emissiveIntensity: 0.9,
    metalness: 0.1,
    roughness: 0.1,
  });

  items.forEach((item) => {
    const geo = new THREE.IcosahedronGeometry(0.55, 0);
    const mat = item.type === 'quantum' ? matQuantum : item.type === 'neural' ? matNeural : matEnergy;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(item.x, item.y, item.z);
    mesh.castShadow = true;

    // Soft mini contact shadow
    const ringGeo = new THREE.RingGeometry(0.3, 0.6, 12);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.55;
    mesh.add(ring);

    group.add(mesh);
    instances.push({ id: item.id, mesh, item });
  });

  return {
    group,
    items: instances,
    update: (time: number) => {
      instances.forEach((inst, idx) => {
        if (!inst.item.collected) {
          inst.mesh.rotation.y = time * 2.2 + idx;
          inst.mesh.rotation.x = Math.sin(time * 1.8 + idx) * 0.4;
          inst.mesh.position.y = inst.item.y + Math.sin(time * 3 + idx) * 0.25;
        } else {
          inst.mesh.visible = false;
        }
      });
    },
  };
}

export function createHazards(
  items: HazardItem[],
  theme?: Partial<MapThemeColors>
): {
  group: THREE.Group;
  hazards: Array<{ item: HazardItem; group: THREE.Group; beam?: THREE.Mesh }>;
  update: (time: number) => void;
} {
  const group = new THREE.Group();
  const instances: Array<{ item: HazardItem; group: THREE.Group; beam?: THREE.Mesh }> = [];

  const blockBodyMat = new THREE.MeshStandardMaterial({
    color: theme?.bodyColor ?? 0x162032,
    metalness: 0.35,
    roughness: 0.62,
  });

  const plinthMat = new THREE.MeshStandardMaterial({
    color: theme?.plinthColor ?? 0x090f1d,
    metalness: 0.72,
    roughness: 0.35,
  });

  const capPlateMat = new THREE.MeshStandardMaterial({
    color: theme?.capColor ?? 0x1e293b,
    metalness: 0.55,
    roughness: 0.4,
  });

  const accentMats = new Map<number, THREE.MeshBasicMaterial>();
  const getAccentMat = (hex: number) => {
    let mat = accentMats.get(hex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.85,
      });
      accentMats.set(hex, mat);
    }
    return mat;
  };

  items.forEach((item) => {
    const hGroup = new THREE.Group();
    hGroup.position.set(item.x, item.y, item.z);

    const w = item.sizeX ?? item.radius * 1.6;
    const h = item.sizeY ?? 2.6;
    const d = item.sizeZ ?? item.radius * 1.6;
    const accentHex = item.color ?? theme?.accentColor ?? 0x38bdf8;
    const accentMat = getAccentMat(accentHex);

    // 1. Grounded plinth base (bottom-center flush at y = 0)
    const plinthH = 0.22;
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.34, plinthH, d + 0.34),
      plinthMat
    );
    plinth.position.y = plinthH * 0.5;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    hGroup.add(plinth);

    // 2. Primary architectural cube body
    const bodyH = Math.max(0.8, h - plinthH);
    const bodyGeo = new THREE.BoxGeometry(w, bodyH, d);
    const body = new THREE.Mesh(bodyGeo, blockBodyMat);
    body.position.y = plinthH + bodyH * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    hGroup.add(body);

    // Crisp edge outline around main cube
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(bodyGeo),
      new THREE.LineBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.45,
      })
    );
    edges.position.copy(body.position);
    hGroup.add(edges);

    // 3. Recessed glowing accent collar band near top
    const bandH = 0.08;
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.04, bandH, d + 0.04),
      accentMat
    );
    band.position.y = h - 0.24;
    hGroup.add(band);

    // 4. Stepped top cap plate
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.84, 0.14, d * 0.84),
      capPlateMat
    );
    cap.position.y = h + 0.07;
    cap.castShadow = true;
    cap.receiveShadow = true;
    hGroup.add(cap);

    // 5. Optional upper stacked smaller cube
    if (item.stacked) {
      const topW = w * 0.58;
      const topH = h * 0.52;
      const topD = d * 0.58;
      const topGeo = new THREE.BoxGeometry(topW, topH, topD);
      const topCube = new THREE.Mesh(topGeo, blockBodyMat);
      topCube.position.y = h + 0.14 + topH * 0.5;
      topCube.castShadow = true;
      topCube.receiveShadow = true;
      hGroup.add(topCube);

      const topEdges = new THREE.LineSegments(
        new THREE.EdgesGeometry(topGeo),
        new THREE.LineBasicMaterial({
          color: accentHex,
          transparent: true,
          opacity: 0.55,
        })
      );
      topEdges.position.copy(topCube.position);
      hGroup.add(topEdges);

      const topStripe = new THREE.Mesh(
        new THREE.BoxGeometry(topW + 0.03, 0.06, topD + 0.03),
        accentMat
      );
      topStripe.position.y = h + 0.14 + topH - 0.14;
      hGroup.add(topStripe);
    }

    group.add(hGroup);
    instances.push({ item, group: hGroup });
  });

  return {
    group,
    hazards: instances,
    update: (_time: number) => {},
  };
}

// 28 Perimeter Security Pylons with Laser Fence
export function createPerimeterPylons(
  radius = 112,
  count = 28,
  theme?: { pylonColor?: number; accentColor?: number }
): {
  group: THREE.Group;
  update: (time: number) => void;
} {
  const group = new THREE.Group();

  const pylonMat = new THREE.MeshStandardMaterial({
    color: theme?.pylonColor ?? 0x090d16,
    metalness: 0.85,
    roughness: 0.25,
  });

  const accentHex = theme?.accentColor ?? 0x00f0ff;

  const neonMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.85,
  });

  const fenceLaserMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const crystals: THREE.Mesh[] = [];

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const nextAngle = ((i + 1) / count) * Math.PI * 2;

    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;

    const nextX = Math.cos(nextAngle) * radius;
    const nextZ = Math.sin(nextAngle) * radius;

    const pylon = new THREE.Group();
    pylon.position.set(x, 0, z);

    const footGeo = new THREE.CylinderGeometry(1.2, 1.6, 0.8, 6);
    const foot = new THREE.Mesh(footGeo, pylonMat);
    foot.position.y = 0.4;
    pylon.add(foot);

    const mastGeo = new THREE.BoxGeometry(0.6, 4.5, 0.6);
    const mast = new THREE.Mesh(mastGeo, pylonMat);
    mast.position.y = 2.8;
    pylon.add(mast);

    const stripeGeo = new THREE.BoxGeometry(0.12, 3.6, 0.62);
    const stripe = new THREE.Mesh(stripeGeo, neonMat);
    stripe.position.y = 2.8;
    pylon.add(stripe);

    const crystalGeo = new THREE.OctahedronGeometry(0.4, 0);
    const crystal = new THREE.Mesh(crystalGeo, neonMat);
    crystal.position.y = 5.2;
    pylon.add(crystal);
    crystals.push(crystal);

    group.add(pylon);

    const dist = Math.hypot(nextX - x, nextZ - z);
    const midX = (x + nextX) / 2;
    const midZ = (z + nextZ) / 2;

    const fenceGeo = new THREE.PlaneGeometry(dist, 1.2);
    const fence = new THREE.Mesh(fenceGeo, fenceLaserMat);
    fence.position.set(midX, 2.5, midZ);
    fence.rotation.y = -Math.atan2(nextZ - z, nextX - x);
    group.add(fence);
  }

  return {
    group,
    update: (time: number) => {
      crystals.forEach((c, idx) => {
        c.rotation.y = time * 1.5 + idx * 0.2;
        c.position.y = 5.2 + Math.sin(time * 3 + idx) * 0.12;
      });
      fenceLaserMat.opacity = 0.3 + Math.sin(time * 2.5) * 0.12;
    },
  };
}

// Directional Runway Guide Beacons connecting Central Pad to Monoliths
export function createRunwayBeacons(accentColor = 0x00f0ff): {
  group: THREE.Group;
  update: (time: number) => void;
} {
  const group = new THREE.Group();

  const baseColor = new THREE.Color(accentColor);
  const beaconGeo = new THREE.CylinderGeometry(0.2, 0.28, 0.15, 8);
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.85,
    roughness: 0.35,
  });

  const lensGeo = new THREE.SphereGeometry(0.09, 8, 8);
  const lensMat = new THREE.MeshBasicMaterial({
    color: accentColor,
  });

  const directions = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];

  directions.forEach(([dx, dz]) => {
    for (let dist = 10; dist <= 55; dist += 5) {
      const b = new THREE.Group();
      b.position.set(dx * dist, 0.08, dz * dist);

      const base = new THREE.Mesh(beaconGeo, beaconMat);
      b.add(base);

      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.position.y = 0.12;
      b.add(lens);

      group.add(b);
    }
  });

  return {
    group,
    update: (time: number) => {
      const pulse = 0.72 + Math.sin(time * 4) * 0.28;
      lensMat.color.copy(baseColor).multiplyScalar(pulse);
    },
  };
}

// Atmospheric Dust / Snow / Telemetry Motes
export function createAmbientDust(count = 140): {
  group: THREE.Group;
  setColor: (hex: number) => void;
  update: (time: number, dt: number) => void;
} {
  const group = new THREE.Group();
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const r = Math.random() * 85;
    const theta = Math.random() * Math.PI * 2;
    positions[i * 3] = Math.cos(theta) * r;
    positions[i * 3 + 1] = 0.4 + Math.random() * 6.5;
    positions[i * 3 + 2] = Math.sin(theta) * r;

    velocities[i * 3] = (Math.random() - 0.5) * 0.8;
    velocities[i * 3 + 1] = (Math.random() - 0.5) * 0.4;
    velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.8;
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const mat = new THREE.PointsMaterial({
    color: 0x38bdf8,
    size: 0.18,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, mat);
  group.add(points);

  return {
    group,
    setColor: (hex: number) => {
      mat.color.setHex(hex);
    },
    update: (_time: number, dt: number) => {
      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      const posArr = posAttr.array as Float32Array;

      for (let i = 0; i < count; i++) {
        posArr[i * 3] += velocities[i * 3] * dt;
        posArr[i * 3 + 1] += velocities[i * 3 + 1] * dt;
        posArr[i * 3 + 2] += velocities[i * 3 + 2] * dt;

        if (posArr[i * 3 + 1] > 7.0) posArr[i * 3 + 1] = 0.4;
        if (posArr[i * 3 + 1] < 0.4) posArr[i * 3 + 1] = 7.0;

        const d = Math.hypot(posArr[i * 3], posArr[i * 3 + 2]);
        if (d > 88) {
          posArr[i * 3] *= 0.1;
          posArr[i * 3 + 2] *= 0.1;
        }
      }
      posAttr.needsUpdate = true;
    },
  };
}

// Thematic 3D Horizon & Landmarks per Map (Moon, Desert, Arctic)
export function createMapBackdrop(mapId: MapId): {
  group: THREE.Group;
  update: (time: number) => void;
} {
  const group = new THREE.Group();

  if (mapId === 'moon') {
    // 1. Starfield Dome
    const starCount = 420;
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = ((i * 137.5) % 360) * (Math.PI / 180);
      const phi = (0.12 + ((i * 29) % 100) / 130) * (Math.PI * 0.46);
      const r = 170 + (i % 5) * 10;
      starPos[i * 3] = Math.cos(theta) * Math.cos(phi) * r;
      starPos[i * 3 + 1] = Math.sin(phi) * r;
      starPos[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xf8fafc,
      size: 0.95,
      transparent: true,
      opacity: 0.9,
      fog: false,
    });
    group.add(new THREE.Points(starGeo, starMat));

    // 2. Earth Globe hanging in the Lunar Sky
    const earthTex = createEarthSphereTexture();
    const earthGeo = new THREE.SphereGeometry(14, 32, 24);
    const earthMat = new THREE.MeshStandardMaterial({
      map: earthTex,
      roughness: 0.75,
      metalness: 0.05,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.35,
      fog: false,
    });
    const earth = new THREE.Mesh(earthGeo, earthMat);
    earth.position.set(78, 52, -138);
    group.add(earth);

    // Subtle blue atmospheric halo around Earth
    const haloGeo = new THREE.RingGeometry(14.3, 15.8, 36);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
      fog: false,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.copy(earth.position);
    halo.lookAt(0, 2, 0);
    group.add(halo);

    // 3. Grounded Lunar Crater Rim Rings (flat, drivable, y = 0.04)
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.92,
      metalness: 0.04,
    });
    const bowlMat = new THREE.MeshBasicMaterial({
      color: 0x1e293b,
      transparent: true,
      opacity: 0.55,
    });
    const craterCoords: Array<[number, number, number]> = [
      [-58, -56, 7.5],
      [62, -54, 6.2],
      [-74, 48, 8.4],
      [68, 56, 7.0],
      [-86, -18, 5.5],
      [84, -22, 6.0],
      [-16, -86, 6.8],
      [20, 86, 7.2],
      [-48, 76, 5.8],
      [54, -78, 6.4],
    ];
    craterCoords.forEach(([cx, cz, rad]) => {
      const crater = new THREE.Group();
      crater.position.set(cx, 0.03, cz);

      const bowl = new THREE.Mesh(new THREE.CircleGeometry(rad * 0.85, 24), bowlMat);
      bowl.rotation.x = -Math.PI / 2;
      crater.add(bowl);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.42, 8, 28), rimMat);
      rim.rotation.x = Math.PI / 2;
      rim.scale.set(1, 1, 0.45);
      crater.add(rim);

      group.add(crater);
    });

    // 4. Distant Lunar Mountain Ridges outside arena perimeter
    const ridgeMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.95,
      metalness: 0.04,
      flatShading: true,
    });
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + 0.15;
      const dist = 134 + (i % 3) * 14;
      const h = 14 + (i % 4) * 6;
      const r = 12 + (i % 3) * 5;
      const peak = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), ridgeMat);
      peak.position.set(Math.cos(ang) * dist, h * 0.5 - 0.2, Math.sin(ang) * dist);
      peak.rotation.y = ang;
      group.add(peak);
    }

    return {
      group,
      update: (time: number) => {
        earth.rotation.y = time * 0.04;
      },
    };
  }

  if (mapId === 'desert') {
    // 1. Warm Desert Sun Disc
    const sunGeo = new THREE.CircleGeometry(14, 32);
    const sunMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.92,
      fog: false,
    });
    const sun = new THREE.Mesh(sunGeo, sunMat);
    sun.position.set(72, 48, -142);
    sun.lookAt(0, 4, 0);
    group.add(sun);

    // 2. Terraced Sandstone Mesas / Buttes outside arena perimeter
    const sandstoneBaseMat = new THREE.MeshStandardMaterial({
      color: 0x9a4a24,
      roughness: 0.92,
      metalness: 0.03,
      flatShading: true,
    });
    const sandstoneCapMat = new THREE.MeshStandardMaterial({
      color: 0xc26d38,
      roughness: 0.88,
      metalness: 0.04,
      flatShading: true,
    });

    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + 0.1;
      const dist = 132 + (i % 3) * 12;
      const mesa = new THREE.Group();
      mesa.position.set(Math.cos(ang) * dist, 0, Math.sin(ang) * dist);
      mesa.rotation.y = ang * 1.7;

      const h1 = 10 + (i % 4) * 4;
      const r1 = 13 + (i % 3) * 4;
      const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(r1 * 0.72, r1, h1, 7), sandstoneBaseMat);
      tier1.position.y = h1 * 0.5;
      mesa.add(tier1);

      const h2 = 6 + (i % 3) * 3;
      const tier2 = new THREE.Mesh(
        new THREE.CylinderGeometry(r1 * 0.48, r1 * 0.68, h2, 7),
        sandstoneCapMat
      );
      tier2.position.y = h1 + h2 * 0.5;
      mesa.add(tier2);

      group.add(mesa);
    }

    // 3. Low desert sand-dune mounds inside outer ring (non-blocking near edge)
    const duneMat = new THREE.MeshStandardMaterial({
      color: 0xd48b4b,
      roughness: 0.95,
      metalness: 0.02,
    });
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + 0.38;
      const d = 94;
      const dune = new THREE.Mesh(new THREE.SphereGeometry(9, 14, 8), duneMat);
      dune.scale.set(1.8, 0.22, 0.9);
      dune.position.set(Math.cos(ang) * d, -0.3, Math.sin(ang) * d);
      dune.rotation.y = ang;
      group.add(dune);
    }

    return {
      group,
      update: (_time: number) => {},
    };
  }

  if (mapId === 'arctic') {
    // 1. Faceted Glacial Ice Peaks around perimeter
    const glacierMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      roughness: 0.28,
      metalness: 0.15,
      flatShading: true,
    });
    const deepIceMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.32,
      metalness: 0.2,
      flatShading: true,
    });

    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + 0.12;
      const dist = 128 + (i % 3) * 14;
      const h = 16 + (i % 4) * 6;
      const rad = 9 + (i % 3) * 4;
      const spire = new THREE.Mesh(
        new THREE.ConeGeometry(rad, h, 5),
        i % 2 === 0 ? glacierMat : deepIceMat
      );
      spire.position.set(Math.cos(ang) * dist, h * 0.5 - 0.4, Math.sin(ang) * dist);
      spire.rotation.y = ang;
      group.add(spire);
    }

    // 2. Shimmering Northern Lights (Aurora Ribbons in Polar Sky)
    const auroraMat1 = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const auroraMat2 = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      fog: false,
    });

    const aurora1 = new THREE.Mesh(
      new THREE.CylinderGeometry(115, 115, 22, 32, 1, true, 0.2, Math.PI * 0.9),
      auroraMat1
    );
    aurora1.position.y = 58;
    group.add(aurora1);

    const aurora2 = new THREE.Mesh(
      new THREE.CylinderGeometry(108, 108, 16, 32, 1, true, Math.PI * 1.1, Math.PI * 0.8),
      auroraMat2
    );
    aurora2.position.y = 64;
    group.add(aurora2);

    return {
      group,
      update: (time: number) => {
        aurora1.rotation.y = Math.sin(time * 0.12) * 0.12;
        auroraMat1.opacity = 0.18 + Math.sin(time * 0.9) * 0.06;
        auroraMat2.opacity = 0.15 + Math.cos(time * 0.7) * 0.05;
      },
    };
  }

  // Fallback empty backdrop
  return {
    group,
    update: (_time: number) => {},
  };
}

function createZoneSignTexture(
  zoneLabel: string,
  taskLabel: string,
  accentHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Dark rounded placard
  const r = 18;
  const x = 10;
  const y = 10;
  const w = canvas.width - 20;
  const h = canvas.height - 20;

  ctx.fillStyle = 'rgba(7, 13, 25, 0.92)';
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();

  ctx.lineWidth = 5;
  ctx.strokeStyle = accentHex;
  ctx.stroke();

  // Status dot on left
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.arc(48, 56, 12, 0, Math.PI * 2);
  ctx.fill();

  // Zone Title
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 34px Inter, system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(zoneLabel, 76, 56);

  // Task Subtitle
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '500 24px Inter, system-ui, sans-serif';
  ctx.fillText(taskLabel, 34, 110);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createMissionCourse(): {
  group: THREE.Group;
  setActiveStage: (stageIdx: number, completed: boolean) => void;
  update: (time: number) => void;
} {
  const group = new THREE.Group();

  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.78,
    roughness: 0.3,
  });

  const stageMaterials: THREE.MeshBasicMaterial[] = [];
  const chevrons: Array<{ mesh: THREE.Mesh; phase: number; mat: THREE.MeshBasicMaterial }> = [];

  const createGate = (
    x: number,
    z: number,
    rotY: number,
    zoneLabel: string,
    taskLabel: string,
    colorHex: number,
    cssHex: string,
    width = 7.4
  ) => {
    const gate = new THREE.Group();
    gate.position.set(x, 0, z);
    gate.rotation.y = rotY;

    const accentMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
    });
    stageMaterials.push(accentMat);

    const postGeo = new THREE.BoxGeometry(0.32, 4.1, 0.32);
    const leftPost = new THREE.Mesh(postGeo, pillarMat);
    leftPost.position.set(-width * 0.5, 2.05, 0);
    gate.add(leftPost);

    const rightPost = new THREE.Mesh(postGeo, pillarMat);
    rightPost.position.set(width * 0.5, 2.05, 0);
    gate.add(rightPost);

    const stripGeo = new THREE.BoxGeometry(0.1, 3.6, 0.36);
    const leftStrip = new THREE.Mesh(stripGeo, accentMat);
    leftStrip.position.set(-width * 0.5, 2.0, 0);
    gate.add(leftStrip);

    const rightStrip = new THREE.Mesh(stripGeo, accentMat);
    rightStrip.position.set(width * 0.5, 2.0, 0);
    gate.add(rightStrip);

    const beam = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, 0.28, 0.36), pillarMat);
    beam.position.set(0, 4.15, 0);
    gate.add(beam);

    const signTex = createZoneSignTexture(zoneLabel, taskLabel, cssHex);
    const signMat = new THREE.MeshBasicMaterial({
      map: signTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const signBoard = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.75), signMat);
    signBoard.position.set(0, 3.2, 0);
    gate.add(signBoard);

    group.add(gate);
    return accentMat;
  };

  const addTrackPath = (
    points: Array<[number, number]>,
    colorHex: number,
    mat: THREE.MeshBasicMaterial
  ) => {
    for (let i = 0; i < points.length - 1; i++) {
      const [x1, z1] = points[i];
      const [x2, z2] = points[i + 1];
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      const midX = (x1 + x2) * 0.5;
      const midZ = (z1 + z2) * 0.5;
      const angle = Math.atan2(dx, dz);

      const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(1.1, len), mat);
      ribbon.rotation.x = -Math.PI / 2;
      ribbon.rotation.z = angle;
      ribbon.position.set(midX, 0.04, midZ);
      group.add(ribbon);

      const stepCount = Math.max(1, Math.floor(len / 6));
      for (let s = 1; s <= stepCount; s++) {
        const t = s / (stepCount + 1);
        const cx = x1 + dx * t;
        const cz = z1 + dz * t;
        const chevMat = new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.75,
          side: THREE.DoubleSide,
        });
        const chev = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.9, 3), chevMat);
        chev.rotation.x = Math.PI / 2;
        chev.rotation.z = -angle;
        chev.scale.set(1, 1, 0.25);
        chev.position.set(cx, 0.08, cz);
        group.add(chev);
        chevrons.push({ mesh: chev, phase: i * 1.4 + s * 0.65, mat: chevMat });
      }
    }
  };

  // 1. START (Green, [0, 0] & Gate [0, -8])
  const startMat = createGate(0, -8, 0, 'START', 'JetBot bắt đầu', 0x22c55e, '#22c55e', 7.4);
  const startPadRing = new THREE.Mesh(new THREE.RingGeometry(3.1, 3.6, 36), startMat);
  startPadRing.rotation.x = -Math.PI / 2;
  startPadRing.position.set(0, 0.045, 0);
  group.add(startPadRing);

  // 2. NAVIGATION (Blue curved track + gate near [34, -53])
  const navMat = createGate(
    34,
    -53,
    Math.PI * 0.5,
    'NAVIGATION',
    'Tự di chuyển theo đường',
    0x3b82f6,
    '#3b82f6',
    7.6
  );
  const navTrackMat = new THREE.MeshBasicMaterial({
    color: 0x3b82f6,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
  });
  addTrackPath(MISSION_WAYPOINTS.navigationPath, 0x60a5fa, navTrackMat);

  // 3. OBSTACLE ZONE (Red boundary rectangle x: 68..88, z: -24..27 + entry gate [76, -24])
  const obsMat = createGate(
    76,
    -24,
    0,
    'OBSTACLE ZONE',
    'Tự né vật cản',
    0xef4444,
    '#ef4444',
    8.2
  );
  const redZoneMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
  });

  // Red perimeter frame lines around x: 68..88, z: -24..27
  const zoneEdges: Array<[number, number, number, number]> = [
    [68, -24, 68, 27],
    [88, -24, 88, 27],
    [68, 27, 88, 27],
  ];
  zoneEdges.forEach(([x1, z1, x2, z2]) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.42, len), redZoneMat);
    line.rotation.x = -Math.PI / 2;
    line.rotation.z = Math.atan2(x2 - x1, z2 - z1);
    line.position.set((x1 + x2) * 0.5, 0.045, (z1 + z2) * 0.5);
    group.add(line);
  });

  // Corner warning bollards outside the drive path
  [
    [68, -24],
    [88, -24],
    [88, 27],
    [68, 27],
  ].forEach(([bx, bz]) => {
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.5, 8), pillarMat);
    bollard.position.set(bx, 0.75, bz);
    group.add(bollard);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.25, 8), obsMat);
    cap.position.set(bx, 1.55, bz);
    group.add(cap);
  });

  // 4. MISSION POINT (Golden target pad + rotating diamond beacon at [36, 62])
  const [mx, mz] = MISSION_WAYPOINTS.missionPoint;
  const missionMat = createGate(
    mx + 5.5,
    mz - 4.5,
    Math.PI * 0.25,
    'MISSION POINT',
    'Tìm điểm nhiệm vụ',
    0xeab308,
    '#eab308',
    7.2
  );
  const missionPadMat = new THREE.MeshBasicMaterial({
    color: 0xeab308,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
  });
  const missionOuterRing = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.8, 36), missionPadMat);
  missionOuterRing.rotation.x = -Math.PI / 2;
  missionOuterRing.position.set(mx, 0.05, mz);
  group.add(missionOuterRing);

  const missionInnerPad = new THREE.Mesh(
    new THREE.CircleGeometry(2.4, 32),
    new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
    })
  );
  missionInnerPad.rotation.x = -Math.PI / 2;
  missionInnerPad.position.set(mx, 0.04, mz);
  group.add(missionInnerPad);

  const missionCrystalMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xeab308,
    emissiveIntensity: 0.9,
    metalness: 0.2,
    roughness: 0.15,
  });
  const missionCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), missionCrystalMat);
  missionCrystal.position.set(mx, 2.8, mz);
  group.add(missionCrystal);

  const missionBeamMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const missionBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.9, 18, 12), missionBeamMat);
  missionBeam.position.set(mx, 9, mz);
  group.add(missionBeam);

  // 5. FINISH (Return lane + South finish gate at [0, 8])
  const finishMat = createGate(
    0,
    8,
    0,
    'FINISH',
    'Hoàn thành và quay về',
    0x22c55e,
    '#22c55e',
    7.4
  );
  const returnTrackMat = new THREE.MeshBasicMaterial({
    color: 0x22c55e,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
  });
  addTrackPath([MISSION_WAYPOINTS.missionPoint, ...MISSION_WAYPOINTS.finishReturnPath], 0x4ade80, returnTrackMat);

  let currentStageIdx = 0;
  let isCompleted = false;

  return {
    group,
    setActiveStage: (stageIdx: number, completed: boolean) => {
      currentStageIdx = stageIdx;
      isCompleted = completed;

      // Emphasize active stage gate & tracks
      stageMaterials.forEach((mat, idx) => {
        if (completed) {
          mat.opacity = 0.95;
        } else if (idx === stageIdx) {
          mat.opacity = 1.0;
        } else if (idx < stageIdx) {
          mat.opacity = 0.55;
        } else {
          mat.opacity = 0.72;
        }
      });

      navTrackMat.opacity = stageIdx === 1 ? 0.55 : 0.28;
      redZoneMat.opacity = stageIdx === 2 ? 0.65 : 0.35;
      returnTrackMat.opacity = stageIdx >= 4 ? 0.52 : 0.24;

      if (stageIdx >= 4 || completed) {
        missionCrystalMat.color.setHex(0x4ade80);
        missionCrystalMat.emissive.setHex(0x22c55e);
        missionBeamMat.color.setHex(0x4ade80);
      } else {
        missionCrystalMat.color.setHex(0xfacc15);
        missionCrystalMat.emissive.setHex(0xeab308);
        missionBeamMat.color.setHex(0xfacc15);
      }

      // Keep unused ref explicit for TS strictness
      void startMat;
      void navMat;
      void obsMat;
      void missionMat;
      void finishMat;
    },
    update: (time: number) => {
      missionCrystal.rotation.y = time * 1.8;
      missionCrystal.position.y = 2.7 + Math.sin(time * 2.5) * 0.3;
      missionOuterRing.rotation.z = time * 0.45;
      missionBeamMat.opacity = isCompleted
        ? 0.32
        : currentStageIdx === 3
        ? 0.26 + Math.sin(time * 4) * 0.1
        : 0.16;

      chevrons.forEach((c) => {
        const wave = 0.4 + 0.55 * (0.5 + 0.5 * Math.sin(time * 3.6 - c.phase));
        c.mat.opacity = wave;
      });
    },
  };
}

export interface ObstacleHighlightSpec {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
}

export function createOptimalPathVisualizer(): {
  group: THREE.Group;
  setPath: (
    points: Array<[number, number]>,
    blockingObs: ObstacleHighlightSpec | null,
    active: boolean
  ) => void;
  update: (time: number) => void;
} {
  const group = new THREE.Group();
  group.visible = false;

  const MAX_SAMPLES = 96;
  const RIBBON_HALF_W = 0.48;
  const RIBBON_Y = 0.11;

  // 1. Pre-allocated ribbon mesh (outer soft glow + crisp inner core)
  const ribbonGeo = new THREE.BufferGeometry();
  const positions = new Float32Array(MAX_SAMPLES * 2 * 3);
  const uvs = new Float32Array(MAX_SAMPLES * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i < MAX_SAMPLES; i++) {
    const u = i / (MAX_SAMPLES - 1);
    uvs[i * 4] = u;
    uvs[i * 4 + 1] = 0;
    uvs[i * 4 + 2] = u;
    uvs[i * 4 + 3] = 1;
    if (i < MAX_SAMPLES - 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  ribbonGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  ribbonGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  ribbonGeo.setIndex(indices);
  ribbonGeo.setDrawRange(0, 0);

  const ribbonMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
  ribbonMesh.frustumCulled = false;
  group.add(ribbonMesh);

  // Center bright guide line above ribbon
  const lineGeo = new THREE.BufferGeometry();
  const linePositions = new Float32Array(MAX_SAMPLES * 3);
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  lineGeo.setDrawRange(0, 0);
  const lineMat = new THREE.LineBasicMaterial({
    color: 0x4ade80,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const centerLine = new THREE.Line(lineGeo, lineMat);
  centerLine.frustumCulled = false;
  group.add(centerLine);

  // 2. Instanced directional chevrons flowing along the optimal path
  const CHEVRON_COUNT = 18;
  const chevShape = new THREE.Shape();
  chevShape.moveTo(0, 0.55);
  chevShape.lineTo(0.46, -0.35);
  chevShape.lineTo(0, -0.1);
  chevShape.lineTo(-0.46, -0.35);
  chevShape.closePath();

  const chevGeo = new THREE.ShapeGeometry(chevShape);
  chevGeo.rotateX(-Math.PI / 2);
  const chevMat = new THREE.MeshBasicMaterial({
    color: 0x67e8f9,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const chevInstanced = new THREE.InstancedMesh(chevGeo, chevMat, CHEVRON_COUNT);
  chevInstanced.frustumCulled = false;
  chevInstanced.count = 0;
  group.add(chevInstanced);

  // 3. Target destination beacon ring
  const goalRingMat = new THREE.MeshBasicMaterial({
    color: 0x22c55e,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const goalRing = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.35, 24), goalRingMat);
  goalRing.rotation.x = -Math.PI / 2;
  goalRing.position.y = 0.13;
  goalRing.visible = false;
  group.add(goalRing);

  // 4. Detected Blocking Obstacle Caution Frame
  const obsFrameMat = new THREE.LineBasicMaterial({
    color: 0xf43f5e,
    transparent: true,
    opacity: 0.95,
  });
  const obsFramePts = new Float32Array(5 * 3);
  const obsFrameGeo = new THREE.BufferGeometry();
  obsFrameGeo.setAttribute('position', new THREE.BufferAttribute(obsFramePts, 3));
  const obsFrameLine = new THREE.Line(obsFrameGeo, obsFrameMat);
  obsFrameLine.frustumCulled = false;
  obsFrameLine.visible = false;
  group.add(obsFrameLine);

  // Cached resampled path for zero-GC chevron animation
  const sampledX = new Float32Array(MAX_SAMPLES);
  const sampledZ = new Float32Array(MAX_SAMPLES);
  let activeSampleCount = 0;
  let lastPathHash = '';

  const dummy = new THREE.Object3D();

  const resamplePolyline = (pts: Array<[number, number]>): number => {
    if (pts.length < 2) return 0;

    // Build smooth spline through corner points when >= 3 points
    let sourcePts = pts;
    if (pts.length >= 3) {
      const vecs = pts.map(([x, z]) => new THREE.Vector3(x, 0, z));
      const curve = new THREE.CatmullRomCurve3(vecs, false, 'centripetal', 0.35);
      const dense = curve.getSpacedPoints(Math.min(MAX_SAMPLES - 1, Math.max(16, pts.length * 10)));
      sourcePts = dense.map((v) => [v.x, v.z]);
    }

    // Compute cumulative arc length
    const segCount = Math.min(MAX_SAMPLES, sourcePts.length);
    if (segCount < 2) return 0;

    const cumLen = new Float32Array(sourcePts.length);
    for (let i = 1; i < sourcePts.length; i++) {
      cumLen[i] =
        cumLen[i - 1] +
        Math.hypot(sourcePts[i][0] - sourcePts[i - 1][0], sourcePts[i][1] - sourcePts[i - 1][1]);
    }
    const totalLen = cumLen[sourcePts.length - 1];
    if (totalLen < 0.5) return 0;

    const targetSamples = Math.min(MAX_SAMPLES, Math.max(12, Math.ceil(totalLen / 1.1)));
    let srcIdx = 0;
    for (let i = 0; i < targetSamples; i++) {
      const targetD = (i / (targetSamples - 1)) * totalLen;
      while (srcIdx < sourcePts.length - 2 && cumLen[srcIdx + 1] < targetD) {
        srcIdx++;
      }
      const segLen = Math.max(0.0001, cumLen[srcIdx + 1] - cumLen[srcIdx]);
      const t = Math.max(0, Math.min(1, (targetD - cumLen[srcIdx]) / segLen));
      sampledX[i] = sourcePts[srcIdx][0] + (sourcePts[srcIdx + 1][0] - sourcePts[srcIdx][0]) * t;
      sampledZ[i] = sourcePts[srcIdx][1] + (sourcePts[srcIdx + 1][1] - sourcePts[srcIdx][1]) * t;
    }
    return targetSamples;
  };

  return {
    group,
    setPath: (points, blockingObs, active) => {
      if (!active || points.length < 2) {
        group.visible = false;
        activeSampleCount = 0;
        lastPathHash = '';
        return;
      }

      group.visible = true;

      if (blockingObs) {
        const pad = 0.85;
        const x0 = blockingObs.x - blockingObs.halfW - pad;
        const x1 = blockingObs.x + blockingObs.halfW + pad;
        const z0 = blockingObs.z - blockingObs.halfD - pad;
        const z1 = blockingObs.z + blockingObs.halfD + pad;
        const y = 0.14;
        const arr = obsFrameGeo.attributes.position.array as Float32Array;
        arr[0] = x0; arr[1] = y; arr[2] = z0;
        arr[3] = x1; arr[4] = y; arr[5] = z0;
        arr[6] = x1; arr[7] = y; arr[8] = z1;
        arr[9] = x0; arr[10] = y; arr[11] = z1;
        arr[12] = x0; arr[13] = y; arr[14] = z0;
        obsFrameGeo.attributes.position.needsUpdate = true;
        obsFrameLine.visible = true;
      } else {
        obsFrameLine.visible = false;
      }

      const hash = points
        .map(([px, pz]) => `${Math.round(px * 4)},${Math.round(pz * 4)}`)
        .join('|');
      if (hash === lastPathHash) return;
      lastPathHash = hash;

      activeSampleCount = resamplePolyline(points);
      if (activeSampleCount < 2) {
        ribbonGeo.setDrawRange(0, 0);
        lineGeo.setDrawRange(0, 0);
        chevInstanced.count = 0;
        goalRing.visible = false;
        return;
      }

      const posAttr = ribbonGeo.attributes.position as THREE.BufferAttribute;
      const posArr = posAttr.array as Float32Array;
      const lineAttr = lineGeo.attributes.position as THREE.BufferAttribute;
      const lineArr = lineAttr.array as Float32Array;

      for (let i = 0; i < activeSampleCount; i++) {
        const x = sampledX[i];
        const z = sampledZ[i];
        const prevIdx = Math.max(0, i - 1);
        const nextIdx = Math.min(activeSampleCount - 1, i + 1);
        const tx = sampledX[nextIdx] - sampledX[prevIdx];
        const tz = sampledZ[nextIdx] - sampledZ[prevIdx];
        const len = Math.max(0.001, Math.hypot(tx, tz));
        // Perpendicular in XZ plane
        const nx = -tz / len;
        const nz = tx / len;

        posArr[i * 6] = x - nx * RIBBON_HALF_W;
        posArr[i * 6 + 1] = RIBBON_Y;
        posArr[i * 6 + 2] = z - nz * RIBBON_HALF_W;
        posArr[i * 6 + 3] = x + nx * RIBBON_HALF_W;
        posArr[i * 6 + 4] = RIBBON_Y;
        posArr[i * 6 + 5] = z + nz * RIBBON_HALF_W;

        lineArr[i * 3] = x;
        lineArr[i * 3 + 1] = RIBBON_Y + 0.04;
        lineArr[i * 3 + 2] = z;
      }

      posAttr.needsUpdate = true;
      lineAttr.needsUpdate = true;
      ribbonGeo.setDrawRange(0, (activeSampleCount - 1) * 6);
      lineGeo.setDrawRange(0, activeSampleCount);

      const gx = sampledX[activeSampleCount - 1];
      const gz = sampledZ[activeSampleCount - 1];
      goalRing.position.set(gx, 0.13, gz);
      goalRing.visible = true;
    },
    update: (time: number) => {
      if (!group.visible || activeSampleCount < 2) return;

      ribbonMat.opacity = 0.56 + Math.sin(time * 4.0) * 0.14;
      goalRing.rotation.z = time * 1.6;
      if (obsFrameLine.visible) {
        obsFrameMat.opacity = 0.65 + Math.sin(time * 6.5) * 0.3;
      }

      const flowOffset = (time * 0.38) % 1;
      const visibleChevs = Math.min(CHEVRON_COUNT, Math.max(3, Math.floor(activeSampleCount / 4)));
      chevInstanced.count = visibleChevs;

      for (let i = 0; i < visibleChevs; i++) {
        const frac = ((i / visibleChevs) + flowOffset) % 1;
        const floatIdx = frac * (activeSampleCount - 1);
        const idx0 = Math.floor(floatIdx);
        const idx1 = Math.min(activeSampleCount - 1, idx0 + 1);
        const alpha = floatIdx - idx0;

        const px = sampledX[idx0] + (sampledX[idx1] - sampledX[idx0]) * alpha;
        const pz = sampledZ[idx0] + (sampledZ[idx1] - sampledZ[idx0]) * alpha;

        const dIdx0 = Math.max(0, idx0 - 1);
        const dIdx1 = Math.min(activeSampleCount - 1, idx0 + 1);
        const dx = sampledX[dIdx1] - sampledX[dIdx0];
        const dz = sampledZ[dIdx1] - sampledZ[dIdx0];
        const yaw = Math.atan2(-dx, -dz);

        dummy.position.set(px, RIBBON_Y + 0.05, pz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.setScalar(0.95);
        dummy.updateMatrix();
        chevInstanced.setMatrixAt(i, dummy.matrix);
      }
      chevInstanced.instanceMatrix.needsUpdate = true;
    },
  };
}

export function createXpOrbsSystem(maxOrbs = 360): {
  group: THREE.Group;
  orbs: XpOrbItem[];
  addOrb: (orb: Omit<XpOrbItem, 'id'>) => void;
  clear: () => void;
  update: (
    time: number,
    dt: number,
    roverX: number,
    roverZ: number,
    magnetRadius: number,
    pickupRadius: number
  ) => { collectedCount: number; collectedXp: number; lastCollectPos: [number, number] | null };
} {
  const group = new THREE.Group();
  const orbs: XpOrbItem[] = [];
  let nextOrbId = 1;

  const orbGeo = new THREE.OctahedronGeometry(0.32, 0);
  const orbMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x22c55e,
    emissiveIntensity: 0.75,
    metalness: 0.15,
    roughness: 0.15,
  });
  const orbMesh = new THREE.InstancedMesh(orbGeo, orbMat, maxOrbs);
  orbMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  orbMesh.frustumCulled = false;
  orbMesh.count = 0;

  const ringGeo = new THREE.RingGeometry(0.22, 0.42, 12);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ringMesh = new THREE.InstancedMesh(ringGeo, ringMat, maxOrbs);
  ringMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  ringMesh.frustumCulled = false;
  ringMesh.count = 0;

  const colorCommon = new THREE.Color(0x22c55e);
  const colorRare = new THREE.Color(0x38bdf8);
  const colorEpic = new THREE.Color(0xfacc15);

  // Initialize instanceColor buffer on both meshes
  for (let i = 0; i < maxOrbs; i++) {
    orbMesh.setColorAt(i, colorCommon);
    ringMesh.setColorAt(i, colorCommon);
  }
  if (orbMesh.instanceColor) orbMesh.instanceColor.needsUpdate = true;
  if (ringMesh.instanceColor) ringMesh.instanceColor.needsUpdate = true;

  group.add(orbMesh);
  group.add(ringMesh);

  const dummy = new THREE.Object3D();

  return {
    group,
    orbs,
    addOrb: (orb) => {
      if (orbs.length >= maxOrbs) {
        orbs.shift(); // Recycle oldest orb smoothly when pool is full
      }
      orbs.push({ ...orb, id: nextOrbId++ });
    },
    clear: () => {
      orbs.length = 0;
      orbMesh.count = 0;
      ringMesh.count = 0;
    },
    update: (time, dt, roverX, roverZ, magnetRadius, pickupRadius) => {
      let collectedCount = 0;
      let collectedXp = 0;
      let lastCollectPos: [number, number] | null = null;

      for (let i = orbs.length - 1; i >= 0; i--) {
        const o = orbs[i];

        // Gravity & bounce settling onto hover plane y = 0.65
        if (o.y > 0.66 || o.vy > 0.05 || o.vy < -0.05) {
          o.vy -= 18 * dt;
          o.x += o.vx * dt;
          o.z += o.vz * dt;
          o.y += o.vy * dt;
          o.vx *= Math.pow(0.25, dt);
          o.vz *= Math.pow(0.25, dt);
          if (o.y <= 0.65) {
            o.y = 0.65;
            if (Math.abs(o.vy) > 2.2) {
              o.vy = -o.vy * 0.42;
            } else {
              o.vy = 0;
              o.vx = 0;
              o.vz = 0;
            }
          }
          // Keep inside arena bounds
          const rad = Math.hypot(o.x, o.z);
          if (rad > 95) {
            o.x *= 95 / rad;
            o.z *= 95 / rad;
          }
        }

        // Magnetic pull toward JetBot
        const dx = roverX - o.x;
        const dz = roverZ - o.z;
        const dist = Math.hypot(dx, dz);

        if (dist <= pickupRadius) {
          collectedCount++;
          collectedXp += o.value;
          lastCollectPos = [o.x, o.z];
          orbs.splice(i, 1);
          continue;
        }

        if (dist < magnetRadius && dist > 0.001) {
          const pullStrength = 14 + (1 - dist / magnetRadius) * 24;
          o.x += (dx / dist) * pullStrength * dt;
          o.z += (dz / dist) * pullStrength * dt;
        }
      }

      const count = orbs.length;
      orbMesh.count = count;
      ringMesh.count = count;

      for (let i = 0; i < count; i++) {
        const o = orbs[i];
        const hoverY = o.y + Math.sin(time * 4.2 + o.phase) * 0.16;
        const scale = o.tier === 'epic' ? 1.32 : o.tier === 'rare' ? 1.12 : 0.92;

        dummy.position.set(o.x, hoverY, o.z);
        dummy.rotation.set(Math.sin(time * 2.5 + o.phase) * 0.35, time * 3.1 + o.phase, 0);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        orbMesh.setMatrixAt(i, dummy.matrix);

        dummy.position.set(o.x, 0.06, o.z);
        dummy.rotation.set(0, time * 1.4 + o.phase, 0);
        dummy.scale.setScalar(scale * (0.95 + Math.sin(time * 5 + o.phase) * 0.15));
        dummy.updateMatrix();
        ringMesh.setMatrixAt(i, dummy.matrix);

        const col = o.tier === 'epic' ? colorEpic : o.tier === 'rare' ? colorRare : colorCommon;
        orbMesh.setColorAt(i, col);
        ringMesh.setColorAt(i, col);
      }

      if (count > 0) {
        orbMesh.instanceMatrix.needsUpdate = true;
        ringMesh.instanceMatrix.needsUpdate = true;
        if (orbMesh.instanceColor) orbMesh.instanceColor.needsUpdate = true;
        if (ringMesh.instanceColor) ringMesh.instanceColor.needsUpdate = true;
      }

      return { collectedCount, collectedXp, lastCollectPos };
    },
  };
}

// Fast analytical 2D AABB ray intersection in XZ plane (Zero GC)
function raycastBoxXZ(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  maxDist: number
): number {
  let tmin = 0;
  let tmax = maxDist;

  if (Math.abs(dx) < 1e-6) {
    if (ox < minX || ox > maxX) return maxDist;
  } else {
    const invD = 1 / dx;
    let t1 = (minX - ox) * invD;
    let t2 = (maxX - ox) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return maxDist;
  }

  if (Math.abs(dz) < 1e-6) {
    if (oz < minZ || oz > maxZ) return maxDist;
  } else {
    const invD = 1 / dz;
    let t1 = (minZ - oz) * invD;
    let t2 = (maxZ - oz) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return maxDist;
  }

  return tmin > 0.2 ? tmin : maxDist;
}

export function createLidar360ScannerRing(maxRange = 20): {
  group: THREE.Group;
  update: (
    time: number,
    roverX: number,
    roverZ: number,
    sweepYaw: number,
    obstacles: ObstacleBox[],
    cores: Array<{ item: DataCoreItem }>,
    scanBoost: boolean
  ) => void;
} {
  const group = new THREE.Group();
  const RAY_COUNT = 72;
  const RING_Y = 0.14;

  // 1. Concentric 360° Range Rings (6m, 12m, 20m)
  const ringRadii = [6, 12, maxRange];
  ringRadii.forEach((r, idx) => {
    const thick = idx === 2 ? 0.14 : 0.08;
    const rGeo = new THREE.RingGeometry(r - thick, r + thick, 72);
    rGeo.rotateX(-Math.PI / 2);
    const rMat = new THREE.MeshBasicMaterial({
      color: idx === 0 ? 0x38bdf8 : idx === 1 ? 0x22d3ee : 0x06b6d4,
      transparent: true,
      opacity: idx === 2 ? 0.42 : 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ringMesh = new THREE.Mesh(rGeo, rMat);
    ringMesh.position.y = RING_Y;
    ringMesh.raycast = () => {};
    group.add(ringMesh);
  });

  // Degree tick marks every 15° on outer perimeter
  const tickPts: THREE.Vector3[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const isCardinal = i % 6 === 0;
    const innerR = maxRange - (isCardinal ? 1.1 : 0.55);
    const outerR = maxRange + (isCardinal ? 0.35 : 0.15);
    tickPts.push(new THREE.Vector3(Math.cos(a) * innerR, RING_Y + 0.01, Math.sin(a) * innerR));
    tickPts.push(new THREE.Vector3(Math.cos(a) * outerR, RING_Y + 0.01, Math.sin(a) * outerR));
  }
  const tickGeo = new THREE.BufferGeometry().setFromPoints(tickPts);
  const tickMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const tickLines = new THREE.LineSegments(tickGeo, tickMat);
  tickLines.raycast = () => {};
  group.add(tickLines);

  // 2. Continuously Expanding 360° Radar Pulse Wave
  const pulseGeo = new THREE.RingGeometry(0.94, 1.04, 64);
  pulseGeo.rotateX(-Math.PI / 2);
  const pulseMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pulseRing = new THREE.Mesh(pulseGeo, pulseMat);
  pulseRing.position.y = RING_Y + 0.01;
  pulseRing.raycast = () => {};
  group.add(pulseRing);

  // 3. Synchronized 360° Rotating Sweep Wedge & Laser Beam
  const sweepGroup = new THREE.Group();
  const wedgeGeo = new THREE.CircleGeometry(maxRange, 28, Math.PI / 2 - 0.38, 0.76);
  const wedgeMat = new THREE.MeshBasicMaterial({
    color: 0xf43f5e,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const wedgeMesh = new THREE.Mesh(wedgeGeo, wedgeMat);
  wedgeMesh.rotation.x = -Math.PI / 2;
  wedgeMesh.position.y = RING_Y + 0.02;
  wedgeMesh.raycast = () => {};
  sweepGroup.add(wedgeMesh);

  const sweepBeamGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, RING_Y + 0.05, 0),
    new THREE.Vector3(0, RING_Y + 0.05, -maxRange),
  ]);
  const sweepBeamMat = new THREE.LineBasicMaterial({
    color: 0xff3355,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const sweepBeam = new THREE.Line(sweepBeamGeo, sweepBeamMat);
  sweepBeam.raycast = () => {};
  sweepGroup.add(sweepBeam);
  group.add(sweepGroup);

  // 4. Real-Time 360° Obstacle Contour Polygon (72 rays)
  const contourPositions = new Float32Array(RAY_COUNT * 3);
  const contourGeo = new THREE.BufferGeometry();
  contourGeo.setAttribute('position', new THREE.BufferAttribute(contourPositions, 3));
  const contourMat = new THREE.LineBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const contourLoop = new THREE.LineLoop(contourGeo, contourMat);
  contourLoop.frustumCulled = false;
  contourLoop.raycast = () => {};
  group.add(contourLoop);

  // 5. Radial Detection Lock-On Rays to Detected Obstacles
  const hitRayPositions = new Float32Array(RAY_COUNT * 2 * 3);
  const hitRayGeo = new THREE.BufferGeometry();
  hitRayGeo.setAttribute('position', new THREE.BufferAttribute(hitRayPositions, 3));
  hitRayGeo.setDrawRange(0, 0);
  const hitRayMat = new THREE.LineBasicMaterial({
    color: 0xf87171,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const hitRayLines = new THREE.LineSegments(hitRayGeo, hitRayMat);
  hitRayLines.frustumCulled = false;
  hitRayLines.raycast = () => {};
  group.add(hitRayLines);

  // 6. Instanced Obstacle Hit Dots (glowing red/orange where 360° rays strike obstacles)
  const hitDotGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.1, 10);
  const hitDotMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const hitDotMesh = new THREE.InstancedMesh(hitDotGeo, hitDotMat, RAY_COUNT);
  hitDotMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  hitDotMesh.frustumCulled = false;
  hitDotMesh.count = 0;
  hitDotMesh.raycast = () => {};
  const colDanger = new THREE.Color(0xef4444);
  const colWarn = new THREE.Color(0xf59e0b);
  for (let i = 0; i < RAY_COUNT; i++) {
    hitDotMesh.setColorAt(i, colWarn);
  }
  if (hitDotMesh.instanceColor) hitDotMesh.instanceColor.needsUpdate = true;
  group.add(hitDotMesh);

  // 7. Instanced Object Blips for Nearby Collectible Data Cores
  const MAX_CORE_BLIPS = 32;
  const blipGeo = new THREE.RingGeometry(0.55, 0.82, 16);
  blipGeo.rotateX(-Math.PI / 2);
  const blipMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const coreBlipMesh = new THREE.InstancedMesh(blipGeo, blipMat, MAX_CORE_BLIPS);
  coreBlipMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  coreBlipMesh.frustumCulled = false;
  coreBlipMesh.count = 0;
  coreBlipMesh.raycast = () => {};
  group.add(coreBlipMesh);

  // Precompute ray unit vectors
  const rayCos = new Float32Array(RAY_COUNT);
  const raySin = new Float32Array(RAY_COUNT);
  for (let i = 0; i < RAY_COUNT; i++) {
    const a = (i / RAY_COUNT) * Math.PI * 2;
    rayCos[i] = Math.cos(a);
    raySin[i] = Math.sin(a);
  }

  const dummy = new THREE.Object3D();

  return {
    group,
    update: (time, roverX, roverZ, sweepYaw, obstacles, cores, scanBoost) => {
      group.position.set(roverX, 0, roverZ);
      sweepGroup.rotation.y = sweepYaw;

      // Animate expanding 360° radar pulse
      const speed = scanBoost ? 1.55 : 0.62;
      const pulseFrac = (time * speed) % 1;
      const pulseR = 1.6 + pulseFrac * (maxRange - 1.6);
      pulseRing.scale.setScalar(pulseR);
      pulseMat.opacity = (1 - pulseFrac) * (scanBoost ? 0.72 : 0.42);
      pulseMat.color.setHex(scanBoost ? 0x34d399 : 0x22d3ee);
      wedgeMat.opacity = scanBoost ? 0.28 : 0.14;

      const contourAttr = contourGeo.attributes.position as THREE.BufferAttribute;
      const contourArr = contourAttr.array as Float32Array;
      const rayAttr = hitRayGeo.attributes.position as THREE.BufferAttribute;
      const rayArr = rayAttr.array as Float32Array;

      let hitDotCount = 0;
      let hitRayVerts = 0;
      const margin = 0.25;

      for (let i = 0; i < RAY_COUNT; i++) {
        const dx = rayCos[i];
        const dz = raySin[i];
        let minDist = maxRange;

        for (let b = 0; b < obstacles.length; b++) {
          const o = obstacles[b];
          // Quick bounding skip
          const cx = o.x - roverX;
          const cz = o.z - roverZ;
          if (Math.abs(cx) > maxRange + o.halfW + 1 || Math.abs(cz) > maxRange + o.halfD + 1) {
            continue;
          }
          const d = raycastBoxXZ(
            roverX,
            roverZ,
            dx,
            dz,
            o.x - o.halfW - margin,
            o.x + o.halfW + margin,
            o.z - o.halfD - margin,
            o.z + o.halfD + margin,
            minDist
          );
          if (d < minDist) {
            minDist = d;
          }
        }

        const lx = dx * minDist;
        const lz = dz * minDist;
        contourArr[i * 3] = lx;
        contourArr[i * 3 + 1] = RING_Y + 0.06;
        contourArr[i * 3 + 2] = lz;

        if (minDist < maxRange - 0.18) {
          // Draw hit marker on obstacle boundary
          dummy.position.set(lx, RING_Y + 0.08, lz);
          dummy.rotation.set(0, 0, 0);
          const s = minDist < 7 ? 1.35 : 0.95;
          dummy.scale.setScalar(s);
          dummy.updateMatrix();
          hitDotMesh.setMatrixAt(hitDotCount, dummy.matrix);
          hitDotMesh.setColorAt(hitDotCount, minDist < 7 ? colDanger : colWarn);
          hitDotCount++;

          // Draw subtle radial lock-on beam for obstacles within 16m (every second hit ray for clean look)
          if (minDist < 16.5 && i % 2 === 0) {
            rayArr[hitRayVerts * 3] = 0;
            rayArr[hitRayVerts * 3 + 1] = RING_Y + 0.04;
            rayArr[hitRayVerts * 3 + 2] = 0;
            hitRayVerts++;
            rayArr[hitRayVerts * 3] = lx;
            rayArr[hitRayVerts * 3 + 1] = RING_Y + 0.04;
            rayArr[hitRayVerts * 3 + 2] = lz;
            hitRayVerts++;
          }
        }
      }

      contourAttr.needsUpdate = true;
      rayAttr.needsUpdate = true;
      hitRayGeo.setDrawRange(0, hitRayVerts);
      hitDotMesh.count = hitDotCount;
      if (hitDotCount > 0) {
        hitDotMesh.instanceMatrix.needsUpdate = true;
        if (hitDotMesh.instanceColor) hitDotMesh.instanceColor.needsUpdate = true;
      }

      // Highlight nearby uncollected Data Cores inside the 360° scan ring
      let blipCount = 0;
      for (let c = 0; c < cores.length && blipCount < MAX_CORE_BLIPS; c++) {
        const core = cores[c].item;
        if (core.collected) continue;
        const cx = core.x - roverX;
        const cz = core.z - roverZ;
        if (cx * cx + cz * cz <= maxRange * maxRange) {
          const pulseScale = 0.9 + Math.sin(time * 6 + c) * 0.22;
          dummy.position.set(cx, RING_Y + 0.05, cz);
          dummy.rotation.set(0, time * 2, 0);
          dummy.scale.setScalar(pulseScale);
          dummy.updateMatrix();
          coreBlipMesh.setMatrixAt(blipCount, dummy.matrix);
          blipCount++;
        }
      }
      coreBlipMesh.count = blipCount;
      if (blipCount > 0) {
        coreBlipMesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}

export function createCodePathVisualizer(): {
  group: THREE.Group;
  startRecording: (x: number, z: number) => void;
  appendPoint: (x: number, z: number, force?: boolean) => void;
  stopRecording: () => void;
  clear: () => void;
  hasPath: () => boolean;
  update: (time: number) => void;
} {
  const group = new THREE.Group();
  group.visible = false;

  const MAX_POINTS = 1200;
  const RIBBON_HALF_W = 0.34;
  const RIBBON_Y = 0.085;
  const LINE_Y = 0.115;

  // 1. Pre-allocated Red Ribbon Mesh (glowing red path body)
  const ribbonGeo = new THREE.BufferGeometry();
  const ribbonPositions = new Float32Array(MAX_POINTS * 2 * 3);
  const ribbonIndices: number[] = [];
  for (let i = 0; i < MAX_POINTS - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    ribbonIndices.push(a, b, c, b, d, c);
  }
  ribbonGeo.setAttribute('position', new THREE.BufferAttribute(ribbonPositions, 3));
  ribbonGeo.setIndex(ribbonIndices);
  ribbonGeo.setDrawRange(0, 0);

  const ribbonMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
  ribbonMesh.frustumCulled = false;
  group.add(ribbonMesh);

  // 2. Crisp Bright Red Centerline on top of ribbon
  const lineGeo = new THREE.BufferGeometry();
  const linePositions = new Float32Array(MAX_POINTS * 3);
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  lineGeo.setDrawRange(0, 0);
  const lineMat = new THREE.LineBasicMaterial({
    color: 0xff4d4f,
    transparent: true,
    opacity: 0.98,
    depthWrite: false,
  });
  const centerLine = new THREE.Line(lineGeo, lineMat);
  centerLine.frustumCulled = false;
  group.add(centerLine);

  // 3. Red Start Marker Ring
  const startMat = new THREE.MeshBasicMaterial({
    color: 0xff2d2d,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const startRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.7, 24), startMat);
  startRing.rotation.x = -Math.PI / 2;
  startRing.position.y = LINE_Y;
  startRing.visible = false;
  group.add(startRing);

  // 4. Active Red Pen-Tip Ring (pulses under JetBot while code is running)
  const tipMat = new THREE.MeshBasicMaterial({
    color: 0xff6b6b,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const tipRing = new THREE.Mesh(new THREE.RingGeometry(0.26, 0.54, 24), tipMat);
  tipRing.rotation.x = -Math.PI / 2;
  tipRing.position.y = LINE_Y + 0.01;
  tipRing.visible = false;
  group.add(tipRing);

  const ptsX = new Float32Array(MAX_POINTS);
  const ptsZ = new Float32Array(MAX_POINTS);
  let pointCount = 0;
  let recording = false;

  const rebuildGeometry = () => {
    const posAttr = ribbonGeo.attributes.position as THREE.BufferAttribute;
    const lineAttr = lineGeo.attributes.position as THREE.BufferAttribute;
    const rArr = posAttr.array as Float32Array;
    const lArr = lineAttr.array as Float32Array;

    for (let i = 0; i < pointCount; i++) {
      const px = ptsX[i];
      const pz = ptsZ[i];

      lArr[i * 3] = px;
      lArr[i * 3 + 1] = LINE_Y;
      lArr[i * 3 + 2] = pz;

      const prevIdx = Math.max(0, i - 1);
      const nextIdx = Math.min(pointCount - 1, i + 1);
      let tx = ptsX[nextIdx] - ptsX[prevIdx];
      let tz = ptsZ[nextIdx] - ptsZ[prevIdx];
      const tLen = Math.hypot(tx, tz);
      if (tLen > 0.0001) {
        tx /= tLen;
        tz /= tLen;
      } else {
        tx = 0;
        tz = -1;
      }
      const nx = -tz * RIBBON_HALF_W;
      const nz = tx * RIBBON_HALF_W;

      rArr[i * 6] = px - nx;
      rArr[i * 6 + 1] = RIBBON_Y;
      rArr[i * 6 + 2] = pz - nz;
      rArr[i * 6 + 3] = px + nx;
      rArr[i * 6 + 4] = RIBBON_Y;
      rArr[i * 6 + 5] = pz + nz;
    }

    posAttr.needsUpdate = true;
    lineAttr.needsUpdate = true;

    if (pointCount >= 2) {
      ribbonGeo.setDrawRange(0, (pointCount - 1) * 6);
      lineGeo.setDrawRange(0, pointCount);
    } else {
      ribbonGeo.setDrawRange(0, 0);
      lineGeo.setDrawRange(0, 0);
    }
  };

  return {
    group,
    startRecording: (x: number, z: number) => {
      pointCount = 1;
      ptsX[0] = x;
      ptsZ[0] = z;
      recording = true;
      group.visible = true;
      startRing.position.set(x, LINE_Y, z);
      startRing.visible = true;
      tipRing.position.set(x, LINE_Y + 0.01, z);
      tipRing.visible = true;
      ribbonGeo.setDrawRange(0, 0);
      lineGeo.setDrawRange(0, 0);
    },
    appendPoint: (x: number, z: number, force = false) => {
      if (!recording) return;
      if (pointCount === 0) {
        pointCount = 1;
        ptsX[0] = x;
        ptsZ[0] = z;
        return;
      }
      const lx = ptsX[pointCount - 1];
      const lz = ptsZ[pointCount - 1];
      if (Math.hypot(x - lx, z - lz) < (force ? 0.02 : 0.22)) return;

      // Downsample older points by 2x if buffer fills up so long loops keep drawing smoothly
      if (pointCount >= MAX_POINTS) {
        let write = 0;
        for (let i = 0; i < pointCount; i += 2) {
          ptsX[write] = ptsX[i];
          ptsZ[write] = ptsZ[i];
          write++;
        }
        pointCount = write;
      }

      ptsX[pointCount] = x;
      ptsZ[pointCount] = z;
      pointCount++;
      tipRing.position.set(x, LINE_Y + 0.01, z);
      rebuildGeometry();
    },
    stopRecording: () => {
      recording = false;
      tipRing.visible = false;
      if (pointCount < 2) {
        group.visible = false;
        startRing.visible = false;
      } else {
        group.visible = true;
      }
    },
    clear: () => {
      recording = false;
      pointCount = 0;
      group.visible = false;
      startRing.visible = false;
      tipRing.visible = false;
      ribbonGeo.setDrawRange(0, 0);
      lineGeo.setDrawRange(0, 0);
    },
    hasPath: () => pointCount >= 2,
    update: (time: number) => {
      if (!group.visible) return;
      const pulse = 0.92 + Math.sin(time * 5.2) * 0.14;
      startRing.scale.setScalar(pulse);
      if (recording) {
        const tipPulse = 0.85 + Math.sin(time * 8.0) * 0.25;
        tipRing.scale.setScalar(tipPulse);
      }
    },
  };
}




