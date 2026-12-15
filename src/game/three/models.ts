import * as THREE from 'three';
import { FacilityMaterials } from './materials';

export interface OperativeRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  boostRing: THREE.Mesh;
  visorMat: THREE.MeshStandardMaterial;
}

export interface GuardRig {
  root: THREE.Group;
  chassis: THREE.Group;
  beaconMat: THREE.MeshStandardMaterial;
  visorMat: THREE.MeshStandardMaterial;
}

export interface ResearcherRig {
  root: THREE.Group;
  body: THREE.Group;
  statusRingMat: THREE.MeshBasicMaterial;
  suspiciousHalo: THREE.Mesh;
}

export interface CameraRig {
  root: THREE.Group;
  gimbal: THREE.Group;
  ledMat: THREE.MeshStandardMaterial;
}

export interface DoorRig {
  root: THREE.Group;
  leftLeaf: THREE.Mesh;
  rightLeaf: THREE.Mesh;
  statusMat: THREE.MeshStandardMaterial;
}

export interface InteractableRig {
  root: THREE.Group;
  beacon?: THREE.Mesh;
  ring?: THREE.Mesh;
  accentMat?: THREE.MeshStandardMaterial;
}

export function createOperativeModel(mats: FacilityMaterials): OperativeRig {
  const root = new THREE.Group();

  // Ground contact shadow
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), mats.contactShadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  root.add(shadow);

  // Kinetic boost energy ring (hidden unless active)
  const boostRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.55, 0.04, 8, 28),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.8 })
  );
  boostRing.rotation.x = Math.PI / 2;
  boostRing.position.y = 0.08;
  boostRing.visible = false;
  root.add(boostRing);

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Legs (articulated stride)
  const legGeo = new THREE.BoxGeometry(0.18, 0.56, 0.22);
  const leftLeg = new THREE.Mesh(legGeo, mats.matteClothMat);
  leftLeg.position.set(-0.14, 0.28, 0);
  leftLeg.castShadow = true;
  bodyGroup.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, mats.matteClothMat);
  rightLeg.position.set(0.14, 0.28, 0);
  rightLeg.castShadow = true;
  bodyGroup.add(rightLeg);

  // Torso armor
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.62, 8), mats.darkArmorMat);
  torso.position.y = 0.85;
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Chest tactical rig + suit trim
  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.32), mats.matteClothMat);
  chestPlate.position.set(0, 0.92, 0.03);
  chestPlate.castShadow = true;
  bodyGroup.add(chestPlate);

  const chestCore = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.06), mats.suitAccentMat);
  chestCore.position.set(0, 0.94, 0.19);
  bodyGroup.add(chestCore);

  // Shoulder pauldrons
  const pauldronGeo = new THREE.BoxGeometry(0.16, 0.14, 0.26);
  const leftPauldron = new THREE.Mesh(pauldronGeo, mats.suitAccentMat);
  leftPauldron.position.set(-0.28, 1.07, 0);
  bodyGroup.add(leftPauldron);

  const rightPauldron = new THREE.Mesh(pauldronGeo, mats.suitAccentMat);
  rightPauldron.position.set(0.28, 1.07, 0);
  bodyGroup.add(rightPauldron);

  // Arms
  const armGeo = new THREE.BoxGeometry(0.13, 0.48, 0.16);
  const leftArm = new THREE.Mesh(armGeo, mats.darkArmorMat);
  leftArm.position.set(-0.3, 0.8, 0);
  leftArm.castShadow = true;
  bodyGroup.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, mats.darkArmorMat);
  rightArm.position.set(0.3, 0.8, 0);
  rightArm.castShadow = true;
  bodyGroup.add(rightArm);

  // Stealth backpack module
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.16), mats.chromeMetalMat);
  pack.position.set(0, 0.9, -0.2);
  pack.castShadow = true;
  bodyGroup.add(pack);

  // Helmet + glowing forward visor (+Z is forward)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), mats.darkArmorMat);
  head.position.set(0, 1.34, 0);
  head.castShadow = true;
  bodyGroup.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.14), mats.suitVisorMat);
  visor.position.set(0, 1.35, 0.14);
  bodyGroup.add(visor);

  return {
    root,
    bodyGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    boostRing,
    visorMat: mats.suitVisorMat,
  };
}

export function createGuardModel(mats: FacilityMaterials): GuardRig {
  const root = new THREE.Group();

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), mats.contactShadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  root.add(shadow);

  const chassis = new THREE.Group();
  root.add(chassis);

  // Hover base skirt
  const baseSkirt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.42, 0.24, 10),
    mats.guardDarkMat
  );
  baseSkirt.position.y = 0.2;
  baseSkirt.castShadow = true;
  chassis.add(baseSkirt);

  // Armored core pillar
  const spine = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.28, 0.52, 8),
    mats.guardHullMat
  );
  spine.position.y = 0.58;
  spine.castShadow = true;
  chassis.add(spine);

  // Broad shoulder housing
  const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.28, 0.42), mats.guardHullMat);
  shoulders.position.y = 0.96;
  shoulders.castShadow = true;
  chassis.add(shoulders);

  // Twin side stabilizer pods
  const podGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.34, 8);
  const leftPod = new THREE.Mesh(podGeo, mats.chromeMetalMat);
  leftPod.position.set(-0.42, 0.88, 0.05);
  chassis.add(leftPod);

  const rightPod = new THREE.Mesh(podGeo, mats.chromeMetalMat);
  rightPod.position.set(0.42, 0.88, 0.05);
  chassis.add(rightPod);

  // Optical head unit
  const headPod = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.34), mats.guardDarkMat);
  headPod.position.set(0, 1.24, 0.04);
  headPod.castShadow = true;
  chassis.add(headPod);

  const visorMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xf43f5e,
    emissiveIntensity: 1.4,
    roughness: 0.12,
    metalness: 0.85,
  });
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.08), visorMat);
  visor.position.set(0, 1.24, 0.2);
  chassis.add(visor);

  // Dorsal alert antenna + status beacon
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.32, 6), mats.chromeMetalMat);
  antenna.position.set(-0.12, 1.48, -0.05);
  chassis.add(antenna);

  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xf43f5e,
    emissiveIntensity: 1.2,
    roughness: 0.2,
    metalness: 0.5,
  });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), beaconMat);
  beacon.position.set(-0.12, 1.66, -0.05);
  chassis.add(beacon);

  return { root, chassis, beaconMat, visorMat };
}

export function createResearcherModel(mats: FacilityMaterials): ResearcherRig {
  const root = new THREE.Group();

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05), mats.contactShadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  root.add(shadow);

  const statusRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.75,
  });
  const statusRing = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.48, 24), statusRingMat);
  statusRing.rotation.x = -Math.PI / 2;
  statusRing.position.y = 0.03;
  root.add(statusRing);

  const suspiciousHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.56, 0.035, 8, 28),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.85 })
  );
  suspiciousHalo.rotation.x = Math.PI / 2;
  suspiciousHalo.position.y = 0.14;
  suspiciousHalo.visible = false;
  root.add(suspiciousHalo);

  const body = new THREE.Group();
  root.add(body);

  // Lab coat lower skirt + torso
  const coat = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.3, 0.86, 10),
    mats.researcherCoatMat
  );
  coat.position.y = 0.56;
  coat.castShadow = true;
  body.add(coat);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.16, 10), mats.matteClothMat);
  collar.position.y = 1.04;
  body.add(collar);

  // Arms holding glowing datapad
  const armGeo = new THREE.BoxGeometry(0.11, 0.38, 0.12);
  const leftArm = new THREE.Mesh(armGeo, mats.researcherCoatMat);
  leftArm.position.set(-0.24, 0.82, 0.12);
  leftArm.rotation.x = -0.65;
  body.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, mats.researcherCoatMat);
  rightArm.position.set(0.24, 0.82, 0.12);
  rightArm.rotation.x = -0.65;
  body.add(rightArm);

  const tablet = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.03, 0.2),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    })
  );
  tablet.position.set(0, 0.78, 0.28);
  tablet.rotation.x = 0.45;
  body.add(tablet);

  // Head + neural comms earpiece
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 14, 12),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6, metalness: 0.15 })
  );
  head.position.y = 1.26;
  head.castShadow = true;
  body.add(head);

  const earpiece = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.06, 0.1),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    })
  );
  earpiece.position.set(0, 1.27, 0.08);
  body.add(earpiece);

  return { root, body, statusRingMat, suspiciousHalo };
}

export function createCameraUnitModel(mats: FacilityMaterials): CameraRig {
  const root = new THREE.Group();

  // Ceiling pylon mount
  const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.65, 8), mats.chromeMetalMat);
  strut.position.y = 2.15;
  root.add(strut);

  const mountPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 12), mats.guardHullMat);
  mountPlate.position.y = 2.45;
  root.add(mountPlate);

  // Rotating gimbal housing
  const gimbal = new THREE.Group();
  gimbal.position.y = 1.85;
  root.add(gimbal);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.42), mats.guardHullMat);
  body.position.set(0, 0, 0.08);
  body.rotation.x = 0.38;
  body.castShadow = true;
  gimbal.add(body);

  const lensHood = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.14, 12), mats.guardDarkMat);
  lensHood.rotation.x = Math.PI / 2 + 0.38;
  lensHood.position.set(0, -0.09, 0.3);
  gimbal.add(lensHood);

  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xf43f5e,
    emissiveIntensity: 1.5,
    roughness: 0.15,
  });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), ledMat);
  led.position.set(0, 0.08, 0.26);
  gimbal.add(led);

  return { root, gimbal, ledMat };
}

export function createSecurityDoorModel(mats: FacilityMaterials, tileWorld: number): DoorRig {
  const root = new THREE.Group();

  // Heavy side frame pillars
  const pillarGeo = new THREE.BoxGeometry(0.24, 2.25, tileWorld * 0.44);
  const leftPillar = new THREE.Mesh(pillarGeo, mats.wallCapMat);
  leftPillar.position.set(-tileWorld * 0.42, 1.125, 0);
  leftPillar.castShadow = true;
  root.add(leftPillar);

  const rightPillar = new THREE.Mesh(pillarGeo, mats.wallCapMat);
  rightPillar.position.set(tileWorld * 0.42, 1.125, 0);
  rightPillar.castShadow = true;
  root.add(rightPillar);

  const lintel = new THREE.Mesh(
    new THREE.BoxGeometry(tileWorld, 0.24, tileWorld * 0.44),
    mats.wallCapMat
  );
  lintel.position.set(0, 2.15, 0);
  root.add(lintel);

  const statusMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xf43f5e,
    emissiveIntensity: 1.2,
    roughness: 0.2,
  });
  const statusBar = new THREE.Mesh(new THREE.BoxGeometry(tileWorld * 0.72, 0.08, 0.48), statusMat);
  statusBar.position.set(0, 2.02, 0);
  root.add(statusBar);

  const leafGeo = new THREE.BoxGeometry(tileWorld * 0.38, 1.95, 0.16);
  const leftLeaf = new THREE.Mesh(leafGeo, mats.guardHullMat);
  leftLeaf.position.set(-tileWorld * 0.19, 0.98, 0);
  leftLeaf.castShadow = true;
  root.add(leftLeaf);

  const rightLeaf = new THREE.Mesh(leafGeo, mats.guardHullMat);
  rightLeaf.position.set(tileWorld * 0.19, 0.98, 0);
  rightLeaf.castShadow = true;
  root.add(rightLeaf);

  return { root, leftLeaf, rightLeaf, statusMat };
}

export function createInteractableModel(
  type: string,
  isSecondary: boolean | undefined,
  mats: FacilityMaterials
): InteractableRig {
  const root = new THREE.Group();

  if (type === 'extract') {
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.86, 0.94, 0.08, 8),
      mats.wallCapMat
    );
    base.position.y = 0.04;
    base.receiveShadow = true;
    root.add(base);

    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      emissive: 0x334155,
      emissiveIntensity: 0.8,
      roughness: 0.2,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.05, 8, 24), accentMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.1;
    root.add(ring);

    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.62, 2.2, 16, 1, true), beamMat);
    beacon.position.y = 1.15;
    root.add(beacon);

    // 4 corner emitter pylons
    for (const [px, pz] of [
      [-0.65, -0.65],
      [0.65, -0.65],
      [-0.65, 0.65],
      [0.65, 0.65],
    ]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.36, 0.12), mats.chromeMetalMat);
      pylon.position.set(px, 0.22, pz);
      root.add(pylon);
    }

    return { root, ring, beacon, accentMat };
  }

  if (type === 'fragment') {
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.1, 8), mats.wallCapMat);
    plinth.position.y = 0.05;
    root.add(plinth);

    const col = isSecondary ? 0xa78bfa : 0x22d3ee;
    const accentMat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 1.25,
      roughness: 0.12,
      metalness: 0.75,
    });
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), accentMat);
    crystal.position.y = 0.72;
    crystal.castShadow = true;
    root.add(crystal);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.025, 8, 24),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.75 })
    );
    ring.position.y = 0.72;
    root.add(ring);

    return { root, beacon: crystal, ring, accentMat };
  }

  if (type === 'switch') {
    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.85, 0.42), mats.guardHullMat);
    pedestal.position.y = 0.425;
    pedestal.castShadow = true;
    root.add(pedestal);

    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.1,
      roughness: 0.2,
    });
    const leverOrb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), accentMat);
    leverOrb.position.y = 1.02;
    root.add(leverOrb);

    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.5), mats.chromeMetalMat);
    collar.position.y = 0.86;
    root.add(collar);

    return { root, beacon: leverOrb, accentMat };
  }

  // terminal / puzzle_terminal / clue
  const color =
    type === 'puzzle_terminal' ? 0x8b5cf6 : type === 'clue' ? 0xf59e0b : 0x3b82f6;
  const accentMat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 1.05,
    roughness: 0.18,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.12, 0.58), mats.guardDarkMat);
  base.position.y = 0.06;
  base.receiveShadow = true;
  root.add(base);

  const column = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.78, 0.34), mats.guardHullMat);
  column.position.y = 0.48;
  column.castShadow = true;
  root.add(column);

  const desk = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.1, 0.5), mats.chromeMetalMat);
  desk.position.set(0, 0.9, 0.04);
  desk.rotation.x = 0.28;
  root.add(desk);

  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.06), accentMat);
  screen.position.set(0, 1.18, -0.08);
  screen.rotation.x = -0.22;
  root.add(screen);

  const holoMarker = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), accentMat);
  holoMarker.position.set(0, 1.68, 0);
  root.add(holoMarker);

  return { root, beacon: holoMarker, accentMat };
}
