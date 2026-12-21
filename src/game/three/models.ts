import * as THREE from 'three';
import { FacilityMaterials } from './materials';
import { createHologramBeamShaderMaterial } from './shaders';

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
  thrusterMat?: THREE.MeshBasicMaterial;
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
  outerRing?: THREE.Mesh;
  accentMat?: THREE.MeshStandardMaterial;
  holoMat?: THREE.ShaderMaterial;
}

export function createOperativeModel(mats: FacilityMaterials): OperativeRig {
  const root = new THREE.Group();

  // Ground contact shadow
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), mats.contactShadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  root.add(shadow);

  // Kinetic boost energy ring (hidden unless active)
  const boostRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.56, 0.042, 8, 32),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x38bdf8).multiplyScalar(1.6),
      transparent: true,
      opacity: 0.85,
      toneMapped: false,
    })
  );
  boostRing.rotation.x = Math.PI / 2;
  boostRing.position.y = 0.08;
  boostRing.visible = false;
  root.add(boostRing);

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Legs (articulated stride with armored boots & knee guards attached as children)
  const legGeo = new THREE.BoxGeometry(0.17, 0.54, 0.21);
  const bootGeo = new THREE.BoxGeometry(0.2, 0.14, 0.28);
  const kneeGeo = new THREE.BoxGeometry(0.14, 0.1, 0.08);

  const buildLeg = (xOff: number): THREE.Mesh => {
    const leg = new THREE.Mesh(legGeo, mats.matteClothMat);
    leg.position.set(xOff, 0.27, 0);
    leg.castShadow = true;

    const boot = new THREE.Mesh(bootGeo, mats.darkArmorMat);
    boot.position.set(0, -0.2, 0.03);
    leg.add(boot);

    const knee = new THREE.Mesh(kneeGeo, mats.chromeMetalMat);
    knee.position.set(0, 0.02, 0.11);
    leg.add(knee);
    return leg;
  };

  const leftLeg = buildLeg(-0.14);
  const rightLeg = buildLeg(0.14);
  bodyGroup.add(leftLeg, rightLeg);

  // Utility belt
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 0.3), mats.darkArmorMat);
  belt.position.y = 0.58;
  bodyGroup.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.07, 0.04), mats.chromeMetalMat);
  buckle.position.set(0, 0.58, 0.155);
  bodyGroup.add(buckle);

  // Torso armor
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.62, 10), mats.darkArmorMat);
  torso.position.y = 0.86;
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Chest tactical rig + glowing suit core
  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.34, 0.33), mats.matteClothMat);
  chestPlate.position.set(0, 0.93, 0.03);
  chestPlate.castShadow = true;
  bodyGroup.add(chestPlate);

  const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), mats.suitAccentMat);
  chestCore.position.set(0, 0.94, 0.21);
  chestCore.scale.set(1.1, 1.0, 0.45);
  bodyGroup.add(chestCore);

  // Armored shoulder pauldrons
  const pauldronGeo = new THREE.BoxGeometry(0.18, 0.15, 0.28);
  const leftPauldron = new THREE.Mesh(pauldronGeo, mats.suitAccentMat);
  leftPauldron.position.set(-0.3, 1.09, 0);
  leftPauldron.rotation.z = 0.18;
  bodyGroup.add(leftPauldron);

  const rightPauldron = new THREE.Mesh(pauldronGeo, mats.suitAccentMat);
  rightPauldron.position.set(0.3, 1.09, 0);
  rightPauldron.rotation.z = -0.18;
  bodyGroup.add(rightPauldron);

  // Arms + forearm bracers
  const armGeo = new THREE.BoxGeometry(0.13, 0.48, 0.16);
  const bracerGeo = new THREE.BoxGeometry(0.15, 0.16, 0.19);
  const buildArm = (xOff: number): THREE.Mesh => {
    const arm = new THREE.Mesh(armGeo, mats.darkArmorMat);
    arm.position.set(xOff, 0.81, 0);
    arm.castShadow = true;
    const bracer = new THREE.Mesh(bracerGeo, mats.chromeMetalMat);
    bracer.position.set(0, -0.12, 0.01);
    arm.add(bracer);
    return arm;
  };
  const leftArm = buildArm(-0.31);
  const rightArm = buildArm(0.31);
  bodyGroup.add(leftArm, rightArm);

  // Stealth backpack module + dorsal stealth fins + comms antenna
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.18), mats.chromeMetalMat);
  pack.position.set(0, 0.91, -0.21);
  pack.castShadow = true;
  bodyGroup.add(pack);

  const packSpine = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.04), mats.suitAccentMat);
  packSpine.position.set(0, 0.92, -0.31);
  bodyGroup.add(packSpine);

  const finGeo = new THREE.BoxGeometry(0.035, 0.22, 0.1);
  const leftFin = new THREE.Mesh(finGeo, mats.darkArmorMat);
  leftFin.position.set(-0.11, 1.15, -0.24);
  leftFin.rotation.x = -0.3;
  const rightFin = new THREE.Mesh(finGeo, mats.darkArmorMat);
  rightFin.position.set(0.11, 1.15, -0.24);
  rightFin.rotation.x = -0.3;
  bodyGroup.add(leftFin, rightFin);

  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.28, 6), mats.chromeMetalMat);
  antenna.position.set(0.12, 1.32, -0.2);
  bodyGroup.add(antenna);

  // Helmet + crest + iridescent forward visor (+Z is forward)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.205, 18, 14), mats.darkArmorMat);
  head.position.set(0, 1.36, 0);
  head.castShadow = true;
  bodyGroup.add(head);

  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.3), mats.chromeMetalMat);
  crest.position.set(0, 1.54, -0.02);
  bodyGroup.add(crest);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.095, 0.15), mats.suitVisorMat);
  visor.position.set(0, 1.36, 0.145);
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

export function createGuardModel(
  mats: FacilityMaterials,
  botType: 'PATROL' | 'HUNTER' | 'SWEEPER' | 'SCOUT' = 'PATROL'
): GuardRig {
  const root = new THREE.Group();

  const shadowScale = botType === 'SWEEPER' ? 1.7 : botType === 'SCOUT' ? 1.05 : 1.38;
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(shadowScale, shadowScale),
    mats.contactShadowMat
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  root.add(shadow);

  const chassis = new THREE.Group();
  root.add(chassis);

  const accentHex =
    botType === 'HUNTER'
      ? 0xef4444
      : botType === 'SWEEPER'
      ? 0xa855f7
      : botType === 'SCOUT'
      ? 0x10b981
      : 0xf43f5e;

  const thrusterMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(botType === 'HUNTER' ? 0xf97316 : botType === 'SWEEPER' ? 0xc084fc : botType === 'SCOUT' ? 0x34d399 : 0x38bdf8).multiplyScalar(1.4),
    transparent: true,
    opacity: 0.78,
    toneMapped: false,
  });

  const visorMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.85,
    roughness: 0.1,
    metalness: 0.88,
  });

  const beaconMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.7,
    roughness: 0.18,
    metalness: 0.5,
  });

  if (botType === 'SCOUT') {
    // Sleek emerald hovering recon orb with dual gyro rings
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 1), mats.chromeMetalMat);
    orb.position.y = 1.08;
    orb.castShadow = true;
    chassis.add(orb);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), visorMat);
    eye.position.set(0, 1.08, 0.28);
    chassis.add(eye);

    const gyro1 = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.028, 8, 24), thrusterMat);
    gyro1.rotation.x = Math.PI / 2;
    gyro1.position.y = 1.08;
    chassis.add(gyro1);

    const gyro2 = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.02, 8, 20), mats.guardDarkMat);
    gyro2.rotation.z = Math.PI / 3;
    gyro2.position.y = 1.08;
    chassis.add(gyro2);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), beaconMat);
    beacon.position.set(0, 1.52, 0);
    chassis.add(beacon);

    return { root, chassis, beaconMat, visorMat, thrusterMat };
  }

  if (botType === 'HUNTER') {
    // Aggressive crimson tri-blade interceptor leaning forward
    const thrusterRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.036, 8, 20), thrusterMat);
    thrusterRing.rotation.x = Math.PI / 2;
    thrusterRing.position.y = 0.16;
    chassis.add(thrusterRing);

    const core = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.05, 6), mats.guardDarkMat);
    core.rotation.x = Math.PI;
    core.position.y = 0.78;
    core.castShadow = true;
    chassis.add(core);

    const bladeGeo = new THREE.BoxGeometry(0.08, 0.22, 0.92);
    const leftBlade = new THREE.Mesh(bladeGeo, mats.guardHullMat);
    leftBlade.position.set(-0.46, 0.85, -0.06);
    leftBlade.rotation.y = 0.26;
    leftBlade.rotation.z = -0.35;
    leftBlade.castShadow = true;
    const rightBlade = new THREE.Mesh(bladeGeo, mats.guardHullMat);
    rightBlade.position.set(0.46, 0.85, -0.06);
    rightBlade.rotation.y = -0.26;
    rightBlade.rotation.z = 0.35;
    rightBlade.castShadow = true;
    chassis.add(leftBlade, rightBlade);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.56), mats.guardDarkMat);
    head.position.set(0, 1.24, 0.12);
    head.castShadow = true;
    chassis.add(head);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.075, 0.1), visorMat);
    visor.position.set(0, 1.23, 0.38);
    chassis.add(visor);

    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.32, 0.4), beaconMat);
    crest.position.set(0, 1.44, -0.08);
    crest.rotation.x = -0.38;
    chassis.add(crest);

    return { root, chassis, beaconMat, visorMat, thrusterMat };
  }

  if (botType === 'SWEEPER') {
    // Bulky violet heavy sentry mech with wide armor chassis & radial emitter ring
    const baseSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.62, 0.3, 12), mats.guardDarkMat);
    baseSkirt.position.y = 0.24;
    baseSkirt.castShadow = true;
    chassis.add(baseSkirt);

    const thrusterRing = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.045, 8, 28), thrusterMat);
    thrusterRing.rotation.x = Math.PI / 2;
    thrusterRing.position.y = 0.14;
    chassis.add(thrusterRing);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.66, 0.68), mats.guardHullMat);
    torso.position.y = 0.78;
    torso.castShadow = true;
    chassis.add(torso);

    const cannonGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.56, 10);
    const leftCannon = new THREE.Mesh(cannonGeo, mats.guardDarkMat);
    leftCannon.rotation.x = Math.PI / 2;
    leftCannon.position.set(-0.62, 0.94, 0.18);
    const rightCannon = new THREE.Mesh(cannonGeo, mats.guardDarkMat);
    rightCannon.rotation.x = Math.PI / 2;
    rightCannon.position.set(0.62, 0.94, 0.18);
    chassis.add(leftCannon, rightCannon);

    const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 0.28, 10), mats.guardDarkMat);
    dome.position.set(0, 1.28, 0.02);
    chassis.add(dome);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.1, 0.1), visorMat);
    visor.position.set(0, 1.28, 0.32);
    chassis.add(visor);

    const beacon = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.048, 8, 20), beaconMat);
    beacon.rotation.x = Math.PI / 2;
    beacon.position.set(0, 1.5, 0);
    chassis.add(beacon);

    return { root, chassis, beaconMat, visorMat, thrusterMat };
  }

  // Standard PATROL Sentry Drone
  const baseSkirt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.45, 0.24, 12),
    mats.guardDarkMat
  );
  baseSkirt.position.y = 0.22;
  baseSkirt.castShadow = true;
  chassis.add(baseSkirt);

  const thrusterRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.032, 8, 24), thrusterMat);
  thrusterRing.rotation.x = Math.PI / 2;
  thrusterRing.position.y = 0.1;
  chassis.add(thrusterRing);

  const spine = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.29, 0.54, 10),
    mats.guardHullMat
  );
  spine.position.y = 0.6;
  spine.castShadow = true;
  chassis.add(spine);

  const flankGeo = new THREE.BoxGeometry(0.1, 0.36, 0.34);
  const leftFlank = new THREE.Mesh(flankGeo, mats.guardDarkMat);
  leftFlank.position.set(-0.3, 0.6, 0.02);
  leftFlank.rotation.z = 0.22;
  const rightFlank = new THREE.Mesh(flankGeo, mats.guardDarkMat);
  rightFlank.position.set(0.3, 0.6, 0.02);
  rightFlank.rotation.z = -0.22;
  chassis.add(leftFlank, rightFlank);

  const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.3, 0.44), mats.guardHullMat);
  shoulders.position.y = 0.98;
  shoulders.castShadow = true;
  chassis.add(shoulders);

  const podGeo = new THREE.CylinderGeometry(0.085, 0.1, 0.38, 10);
  const leftPod = new THREE.Mesh(podGeo, mats.chromeMetalMat);
  leftPod.position.set(-0.46, 0.89, 0.06);
  chassis.add(leftPod);

  const rightPod = new THREE.Mesh(podGeo, mats.chromeMetalMat);
  rightPod.position.set(0.46, 0.89, 0.06);
  chassis.add(rightPod);

  const headPod = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.25, 0.36), mats.guardDarkMat);
  headPod.position.set(0, 1.26, 0.04);
  headPod.castShadow = true;
  chassis.add(headPod);

  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.2), mats.chromeMetalMat);
  brow.position.set(0, 1.36, 0.16);
  chassis.add(brow);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.085, 0.08), visorMat);
  visor.position.set(0, 1.25, 0.21);
  chassis.add(visor);

  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.34, 6), mats.chromeMetalMat);
  antenna.position.set(-0.13, 1.5, -0.05);
  chassis.add(antenna);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), beaconMat);
  beacon.position.set(-0.13, 1.69, -0.05);
  chassis.add(beacon);

  return { root, chassis, beaconMat, visorMat, thrusterMat };
}

export function createResearcherModel(mats: FacilityMaterials): ResearcherRig {
  const root = new THREE.Group();

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 1.08), mats.contactShadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  root.add(shadow);

  const statusRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.78,
  });
  const statusRing = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.48, 28), statusRingMat);
  statusRing.rotation.x = -Math.PI / 2;
  statusRing.position.y = 0.03;
  root.add(statusRing);

  const suspiciousHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.56, 0.038, 8, 28),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xf59e0b).multiplyScalar(1.5),
      transparent: true,
      opacity: 0.9,
      toneMapped: false,
    })
  );
  suspiciousHalo.rotation.x = Math.PI / 2;
  suspiciousHalo.position.y = 0.14;
  suspiciousHalo.visible = false;
  root.add(suspiciousHalo);

  const body = new THREE.Group();
  root.add(body);

  // Lab coat lower skirt + torso
  const coat = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.31, 0.88, 12),
    mats.researcherCoatMat
  );
  coat.position.y = 0.56;
  coat.castShadow = true;
  body.add(coat);

  // Shoulder mantle
  const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.26), mats.researcherCoatMat);
  shoulders.position.y = 0.98;
  body.add(shoulders);

  // ID badge lanyard on chest
  const badge = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.11, 0.025),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.15,
      roughness: 0.2,
    })
  );
  badge.position.set(0.09, 0.88, 0.21);
  body.add(badge);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.16, 10), mats.matteClothMat);
  collar.position.y = 1.07;
  body.add(collar);

  // Arms holding glowing datapad
  const armGeo = new THREE.BoxGeometry(0.11, 0.38, 0.12);
  const leftArm = new THREE.Mesh(armGeo, mats.researcherCoatMat);
  leftArm.position.set(-0.25, 0.83, 0.12);
  leftArm.rotation.x = -0.65;
  body.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, mats.researcherCoatMat);
  rightArm.position.set(0.25, 0.83, 0.12);
  rightArm.rotation.x = -0.65;
  body.add(rightArm);

  const tablet = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.03, 0.21),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.25,
      roughness: 0.18,
    })
  );
  tablet.position.set(0, 0.79, 0.29);
  tablet.rotation.x = 0.45;
  body.add(tablet);

  // Head + neural comms earpiece
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.185, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.56, metalness: 0.18 })
  );
  head.position.y = 1.28;
  head.castShadow = true;
  body.add(head);

  const earpiece = new THREE.Mesh(
    new THREE.BoxGeometry(0.39, 0.06, 0.11),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.2,
      roughness: 0.18,
    })
  );
  earpiece.position.set(0, 1.29, 0.08);
  body.add(earpiece);

  return { root, body, statusRingMat, suspiciousHalo };
}

export function createCameraUnitModel(mats: FacilityMaterials): CameraRig {
  const root = new THREE.Group();

  // Ceiling pylon mount
  const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.65, 8), mats.chromeMetalMat);
  strut.position.y = 2.15;
  root.add(strut);

  const mountPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.07, 14), mats.guardHullMat);
  mountPlate.position.y = 2.45;
  root.add(mountPlate);

  // Rotating gimbal housing
  const gimbal = new THREE.Group();
  gimbal.position.y = 1.85;
  root.add(gimbal);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.44), mats.guardHullMat);
  body.position.set(0, 0, 0.08);
  body.rotation.x = 0.38;
  body.castShadow = true;
  gimbal.add(body);

  // Dual lens hood ring + glossy optical lens
  const lensHood = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 0.15, 14), mats.guardDarkMat);
  lensHood.rotation.x = Math.PI / 2 + 0.38;
  lensHood.position.set(0, -0.09, 0.31);
  gimbal.add(lensHood);

  const lensRing = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.014, 8, 16), mats.chromeMetalMat);
  lensRing.rotation.x = 0.38;
  lensRing.position.set(0, -0.115, 0.375);
  gimbal.add(lensRing);

  const lensGlass = new THREE.Mesh(
    new THREE.SphereGeometry(0.068, 12, 10),
    new THREE.MeshPhysicalMaterial({
      color: 0x0f172a,
      roughness: 0.04,
      metalness: 0.9,
      clearcoat: 1.0,
    })
  );
  lensGlass.position.set(0, -0.105, 0.34);
  lensGlass.scale.set(1, 1, 0.45);
  gimbal.add(lensGlass);

  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xf43f5e,
    emissiveIntensity: 1.85,
    roughness: 0.12,
  });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), ledMat);
  led.position.set(0, 0.09, 0.27);
  gimbal.add(led);

  return { root, gimbal, ledMat };
}

export function createSecurityDoorModel(mats: FacilityMaterials, tileWorld: number): DoorRig {
  const root = new THREE.Group();

  // Floor hazard threshold strip
  const threshold = new THREE.Mesh(
    new THREE.PlaneGeometry(tileWorld * 0.96, tileWorld * 0.62),
    mats.hazardStripeMat
  );
  threshold.rotation.x = -Math.PI / 2;
  threshold.position.y = 0.012;
  threshold.receiveShadow = true;
  root.add(threshold);

  // Heavy side frame pillars + hydraulic piston rods
  const pillarGeo = new THREE.BoxGeometry(0.26, 2.28, tileWorld * 0.46);
  const leftPillar = new THREE.Mesh(pillarGeo, mats.wallCapMat);
  leftPillar.position.set(-tileWorld * 0.42, 1.14, 0);
  leftPillar.castShadow = true;
  root.add(leftPillar);

  const rightPillar = new THREE.Mesh(pillarGeo, mats.wallCapMat);
  rightPillar.position.set(tileWorld * 0.42, 1.14, 0);
  rightPillar.castShadow = true;
  root.add(rightPillar);

  const pistonGeo = new THREE.CylinderGeometry(0.045, 0.045, 1.85, 8);
  const leftPiston = new THREE.Mesh(pistonGeo, mats.chromeMetalMat);
  leftPiston.position.set(-tileWorld * 0.42, 1.0, tileWorld * 0.24);
  const rightPiston = new THREE.Mesh(pistonGeo, mats.chromeMetalMat);
  rightPiston.position.set(tileWorld * 0.42, 1.0, tileWorld * 0.24);
  root.add(leftPiston, rightPiston);

  const lintel = new THREE.Mesh(
    new THREE.BoxGeometry(tileWorld, 0.26, tileWorld * 0.46),
    mats.wallCapMat
  );
  lintel.position.set(0, 2.16, 0);
  root.add(lintel);

  const statusMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xf43f5e,
    emissiveIntensity: 1.65,
    roughness: 0.16,
  });
  const statusBar = new THREE.Mesh(new THREE.BoxGeometry(tileWorld * 0.74, 0.085, 0.5), statusMat);
  statusBar.position.set(0, 2.02, 0);
  root.add(statusBar);

  // Armored blast leaves with reinforcement ribs
  const leafGeo = new THREE.BoxGeometry(tileWorld * 0.38, 1.96, 0.18);
  const ribGeo = new THREE.BoxGeometry(tileWorld * 0.34, 0.1, 0.22);
  const buildLeaf = (xOff: number): THREE.Mesh => {
    const leaf = new THREE.Mesh(leafGeo, mats.guardHullMat);
    leaf.position.set(xOff, 0.98, 0);
    leaf.castShadow = true;
    for (const ry of [-0.48, 0, 0.48]) {
      const rib = new THREE.Mesh(ribGeo, mats.guardDarkMat);
      rib.position.y = ry;
      leaf.add(rib);
    }
    return leaf;
  };
  const leftLeaf = buildLeaf(-tileWorld * 0.19);
  const rightLeaf = buildLeaf(tileWorld * 0.19);
  root.add(leftLeaf, rightLeaf);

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
      new THREE.CylinderGeometry(0.9, 0.98, 0.09, 8),
      mats.wallCapMat
    );
    base.position.y = 0.045;
    base.receiveShadow = true;
    root.add(base);

    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      emissive: 0x334155,
      emissiveIntensity: 1.4,
      roughness: 0.16,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.048, 8, 32), accentMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.11;
    root.add(ring);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.84, 0.024, 6, 32),
      accentMat
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.16;
    root.add(outerRing);

    // Volumetric GLSL hologram extraction beam
    const holoMat = createHologramBeamShaderMaterial(0x10b981, 0.14);
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.64, 2.7, 24, 1, true), holoMat);
    beacon.position.y = 1.42;
    root.add(beacon);

    // 4 corner emitter pylons with emissive tips
    for (const [px, pz] of [
      [-0.68, -0.68],
      [0.68, -0.68],
      [-0.68, 0.68],
      [0.68, 0.68],
    ]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.42, 0.13), mats.chromeMetalMat);
      pylon.position.set(px, 0.24, pz);
      root.add(pylon);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.11), accentMat);
      tip.position.set(px, 0.48, pz);
      root.add(tip);
    }

    return { root, ring, outerRing, beacon, accentMat, holoMat };
  }

  if (type === 'fragment') {
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.1, 8), mats.wallCapMat);
    plinth.position.y = 0.05;
    root.add(plinth);

    const col = isSecondary ? 0xa78bfa : 0x22d3ee;
    const accentMat = new THREE.MeshPhysicalMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 1.55,
      roughness: 0.08,
      metalness: 0.72,
      clearcoat: 1.0,
      iridescence: 0.85,
      iridescenceIOR: 1.45,
    });
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), accentMat);
    crystal.position.y = 0.76;
    crystal.castShadow = true;
    root.add(crystal);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.026, 8, 28),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(col).multiplyScalar(1.4),
        transparent: true,
        opacity: 0.82,
        toneMapped: false,
      })
    );
    ring.position.y = 0.76;
    root.add(ring);

    return { root, beacon: crystal, ring, accentMat };
  }

  if (type === 'switch') {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 0.58), mats.wallCapMat);
    plinth.position.y = 0.04;
    root.add(plinth);

    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.84, 0.42), mats.guardHullMat);
    pedestal.position.y = 0.48;
    pedestal.castShadow = true;
    root.add(pedestal);

    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.45,
      roughness: 0.18,
    });
    const leverOrb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), accentMat);
    leverOrb.position.y = 1.08;
    root.add(leverOrb);

    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.09, 0.52), mats.chromeMetalMat);
    collar.position.y = 0.9;
    root.add(collar);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.018, 6, 20),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.7,
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 1.08;
    root.add(ring);

    return { root, beacon: leverOrb, ring, accentMat };
  }

  // terminal / puzzle_terminal / clue
  const color =
    type === 'puzzle_terminal' ? 0x8b5cf6 : type === 'clue' ? 0xf59e0b : 0x3b82f6;
  const accentMat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 1.42,
    roughness: 0.16,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.12, 0.62), mats.guardDarkMat);
  base.position.y = 0.06;
  base.receiveShadow = true;
  root.add(base);

  const column = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.78, 0.36), mats.guardHullMat);
  column.position.y = 0.48;
  column.castShadow = true;
  root.add(column);

  const desk = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.1, 0.52), mats.chromeMetalMat);
  desk.position.set(0, 0.9, 0.04);
  desk.rotation.x = 0.28;
  root.add(desk);

  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.42, 0.06), accentMat);
  screen.position.set(0, 1.18, -0.08);
  screen.rotation.x = -0.22;
  root.add(screen);

  // Floating angled translucent holo projection plane above terminal
  const holoMat = createHologramBeamShaderMaterial(color, 0.24);
  const holoPane = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.42), holoMat);
  holoPane.position.set(0, 1.56, 0.02);
  holoPane.rotation.x = -0.18;
  root.add(holoPane);

  const holoMarker = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), accentMat);
  holoMarker.position.set(0, 1.88, 0);
  root.add(holoMarker);

  return { root, beacon: holoMarker, accentMat, holoMat };
}
