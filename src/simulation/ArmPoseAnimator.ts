import * as THREE from 'three';
import type { BoneRigHandles, CycleState } from '../types';

/**
 * Drives the rigged 14-bone Blender Seraph armature with natural relaxed human
 * breathing/contrapposto sway and analytical 2-bone right-arm IK from a casual
 * tucked-elbow smoker's rest straight to the lips.
 */
export class ArmPoseAnimator {
  private readonly handles: BoneRigHandles;

  private readonly upperLen: number;
  private readonly foreLen: number;

  // Scratch vectors & quaternions (zero per-frame allocations)
  private readonly tmpShoulderW = new THREE.Vector3();
  private readonly tmpElbowW = new THREE.Vector3();
  private readonly tmpWristW = new THREE.Vector3();
  private readonly tmpMouthW = new THREE.Vector3();
  private readonly tmpTargetW = new THREE.Vector3();
  private readonly tmpSmokeRestW = new THREE.Vector3();
  private readonly tmpParentInvQ = new THREE.Quaternion();
  private readonly tmpParentWorldQ = new THREE.Quaternion();
  private readonly tmpTargetWorldQ = new THREE.Quaternion();
  private readonly tmpDeltaQ = new THREE.Quaternion();
  private readonly tmpFrom = new THREE.Vector3();
  private readonly tmpTo = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpBendAxis = new THREE.Vector3();
  private readonly tmpPole = new THREE.Vector3();
  private readonly tmpPoleRest = new THREE.Vector3(-0.2, -0.94, -0.16);
  private readonly tmpPoleDraw = new THREE.Vector3(-0.34, -0.86, 0.26);
  private readonly tmpDesiredElbow = new THREE.Vector3();
  private readonly tmpForeDir = new THREE.Vector3();
  private readonly tmpDrawOffset = new THREE.Vector3();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpQ = new THREE.Quaternion();

  // Casual natural human lower-chest / waist rest instead of flared outward wing
  private readonly smokeRestLocal = new THREE.Vector3(-0.19, 1.03, 0.21);
  private readonly currentArmTarget = new THREE.Vector3();
  private initialized = false;

  constructor(handles: BoneRigHandles) {
    this.handles = handles;
    handles.armatureRoot.updateMatrixWorld(true);

    handles.upperArmR.getWorldPosition(this.tmpShoulderW);
    handles.forearmR.getWorldPosition(this.tmpElbowW);
    handles.handR.getWorldPosition(this.tmpWristW);

    this.upperLen = this.tmpShoulderW.distanceTo(this.tmpElbowW);
    this.foreLen = this.tmpElbowW.distanceTo(this.tmpWristW);
  }

  private resetToRest(name: string, bone: THREE.Bone): void {
    const rq = this.handles.restLocalQuats.get(name);
    if (rq) bone.quaternion.copy(rq);
  }

  private aimBoneWorldDir(
    bone: THREE.Bone,
    restLocalQ: THREE.Quaternion,
    desiredWorldDir: THREE.Vector3,
    childBone: THREE.Bone
  ): void {
    bone.quaternion.copy(restLocalQ);
    bone.parent?.updateMatrixWorld(true);
    bone.updateMatrixWorld(true);

    bone.getWorldPosition(this.tmpFrom);
    childBone.getWorldPosition(this.tmpTo);
    this.tmpTo.sub(this.tmpFrom).normalize();

    this.tmpDeltaQ.setFromUnitVectors(this.tmpTo, desiredWorldDir);
    bone.getWorldQuaternion(this.tmpTargetWorldQ);
    this.tmpTargetWorldQ.premultiply(this.tmpDeltaQ);

    if (bone.parent) {
      bone.parent.getWorldQuaternion(this.tmpParentWorldQ);
      this.tmpParentInvQ.copy(this.tmpParentWorldQ).invert();
      bone.quaternion.copy(this.tmpParentInvQ).multiply(this.tmpTargetWorldQ);
    } else {
      bone.quaternion.copy(this.tmpTargetWorldQ);
    }
    bone.updateMatrixWorld(true);
  }

  public update(state: CycleState, dt: number, elapsed: number, rootObj: THREE.Object3D): void {
    const h = this.handles;

    this.resetToRest('Pelvis', h.pelvisBone);
    this.resetToRest('Spine', h.spineBone);
    this.resetToRest('Chest', h.chestBone);
    this.resetToRest('Neck', h.neckBone);
    this.resetToRest('Head', h.headBone);
    this.resetToRest('UpperArm_L', h.upperArmL);
    this.resetToRest('Forearm_L', h.forearmL);
    this.resetToRest('UpperArm_R', h.upperArmR);
    this.resetToRest('Forearm_R', h.forearmR);
    this.resetToRest('Hand_R', h.handR);

    // Subtle living human contrapposto weight shift on pelvis
    this.tmpEuler.set(0, Math.sin(elapsed * 0.34) * 0.018, Math.sin(elapsed * 0.42) * 0.012);
    this.tmpQ.setFromEuler(this.tmpEuler);
    h.pelvisBone.quaternion.multiply(this.tmpQ);

    // Organic ribcage breathing rise
    this.tmpEuler.set(-state.breath * 0.048, 0, Math.sin(elapsed * 0.52) * 0.014);
    this.tmpQ.setFromEuler(this.tmpEuler);
    h.chestBone.quaternion.multiply(this.tmpQ);

    // Subtle gaze drift + draw nod + euphoria tilt
    this.tmpEuler.set(
      state.headTiltX * 0.44 + Math.sin(elapsed * 0.62) * 0.012,
      Math.sin(elapsed * 0.31) * 0.024,
      state.headTiltZ * 0.35
    );
    this.tmpQ.setFromEuler(this.tmpEuler);
    h.neckBone.quaternion.multiply(this.tmpQ);

    this.tmpEuler.set(
      state.headTiltX * 0.72,
      Math.sin(elapsed * 0.42) * 0.032,
      state.headTiltZ * 0.52
    );
    this.tmpQ.setFromEuler(this.tmpEuler);
    h.headBone.quaternion.multiply(this.tmpQ);

    // Relaxed natural sway on free left arm & gentle resting elbow softness
    this.tmpEuler.set(
      Math.sin(elapsed * 0.78) * 0.024 + state.breath * 0.015,
      0,
      Math.cos(elapsed * 0.66) * 0.018 + state.breath * 0.014
    );
    this.tmpQ.setFromEuler(this.tmpEuler);
    h.upperArmL.quaternion.multiply(this.tmpQ);

    this.tmpEuler.set(-0.08 + Math.sin(elapsed * 0.78 - 0.5) * 0.022, 0, 0);
    this.tmpQ.setFromEuler(this.tmpEuler);
    h.forearmL.quaternion.multiply(this.tmpQ);

    rootObj.updateMatrixWorld(true);

    // Compute world-space IK target for Right Smoking Hand:
    // Smoothly glides between relaxed lower-chest smoking rest and lip draw!
    h.upperArmR.getWorldPosition(this.tmpShoulderW);
    h.mouthTarget.getWorldPosition(this.tmpMouthW);

    this.tmpSmokeRestW.copy(this.smokeRestLocal).applyMatrix4(rootObj.matrixWorld);
    this.tmpSmokeRestW.y += Math.sin(elapsed * 1.1) * 0.012 + state.breath * 0.01;
    this.tmpSmokeRestW.x += Math.cos(elapsed * 0.72) * 0.009;

    this.tmpDrawOffset.set(-0.085, -0.095, 0.095);
    this.tmpDrawOffset.applyQuaternion(rootObj.quaternion).multiplyScalar(rootObj.scale.x);
    this.tmpMouthW.add(this.tmpDrawOffset);

    const liftT = THREE.MathUtils.clamp(state.armLift, 0, 1);
    this.tmpTargetW.copy(this.tmpSmokeRestW).lerp(this.tmpMouthW, liftT);

    if (!this.initialized) {
      this.currentArmTarget.copy(this.tmpTargetW);
      this.initialized = true;
    } else {
      this.currentArmTarget.lerp(this.tmpTargetW, 1 - Math.exp(-10.5 * dt));
    }

    // Analytical 2-Bone IK with dynamically blended human elbow pole:
    // Tucked comfortably down & back at rest -> gently forward while drawing!
    const toTarget = this.tmpDir.copy(this.currentArmTarget).sub(this.tmpShoulderW);
    const maxReach = (this.upperLen + this.foreLen) * 0.992;
    const minReach = Math.abs(this.upperLen - this.foreLen) + 0.02;
    const d = THREE.MathUtils.clamp(toTarget.length(), minReach, maxReach);
    const dirN = toTarget.normalize();

    const cosAngle = THREE.MathUtils.clamp(
      (this.upperLen * this.upperLen + d * d - this.foreLen * this.foreLen) /
        (2 * this.upperLen * d),
      -1,
      1
    );
    const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));

    this.tmpPole
      .copy(this.tmpPoleRest)
      .lerp(this.tmpPoleDraw, liftT)
      .applyQuaternion(rootObj.quaternion)
      .normalize();
    this.tmpBendAxis.crossVectors(dirN, this.tmpPole).normalize();
    const perp = this.tmpFrom.crossVectors(this.tmpBendAxis, dirN).normalize();

    const upperDir = this.tmpDesiredElbow
      .copy(dirN)
      .multiplyScalar(cosAngle)
      .addScaledVector(perp, sinAngle)
      .normalize();

    const restUpQ = h.restLocalQuats.get('UpperArm_R')!;
    const restFaQ = h.restLocalQuats.get('Forearm_R')!;
    this.aimBoneWorldDir(h.upperArmR, restUpQ, upperDir, h.forearmR);

    h.forearmR.getWorldPosition(this.tmpElbowW);
    const foreDir = this.tmpForeDir.copy(this.currentArmTarget).sub(this.tmpElbowW).normalize();
    this.aimBoneWorldDir(h.forearmR, restFaQ, foreDir, h.handR);

    // Graceful relaxed wrist tilt turning fingers toward face when drawing
    const wristRestQ = h.restLocalQuats.get('Hand_R')!;
    h.handR.quaternion.copy(wristRestQ);
    this.tmpEuler.set(-0.08 - liftT * 0.2, 0.1 + liftT * 0.16, -0.06 - liftT * 0.12);
    this.tmpQ.setFromEuler(this.tmpEuler);
    h.handR.quaternion.multiply(this.tmpQ);
  }
}
