import * as THREE from 'three';
import type { BoneRigHandles, CycleState } from '../types';

/**
 * Drives the rigged 14-bone Blender armature using living contrapposto breathing
 * plus analytical 2-bone IK for the right smoking arm (UpperArm_R -> Forearm_R -> Hand_R)
 * so the hand naturally lifts from its serene side pose straight to the lips.
 */
export class ArmPoseAnimator {
  private readonly handles: BoneRigHandles;

  private readonly restUpperDir = new THREE.Vector3();
  private readonly restForeDir = new THREE.Vector3();
  private readonly upperLen: number;
  private readonly foreLen: number;

  // Scratch vectors & quaternions (zero per-frame allocations)
  private readonly tmpShoulderW = new THREE.Vector3();
  private readonly tmpElbowW = new THREE.Vector3();
  private readonly tmpWristW = new THREE.Vector3();
  private readonly tmpMouthW = new THREE.Vector3();
  private readonly tmpTargetW = new THREE.Vector3();
  private readonly tmpRestTargetW = new THREE.Vector3();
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
  private readonly tmpDesiredElbow = new THREE.Vector3();
  private readonly tmpForeDir = new THREE.Vector3();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpQ = new THREE.Quaternion();

  private readonly armBaseOffset = new THREE.Vector3();
  private readonly smokeRestLocal = new THREE.Vector3(-0.27, 1.09, 0.24);
  private currentArmTarget = new THREE.Vector3();
  private initialized = false;

  constructor(handles: BoneRigHandles) {
    this.handles = handles;
    handles.armatureRoot.updateMatrixWorld(true);

    handles.upperArmR.getWorldPosition(this.tmpShoulderW);
    handles.forearmR.getWorldPosition(this.tmpElbowW);
    handles.handR.getWorldPosition(this.tmpWristW);

    this.upperLen = this.tmpShoulderW.distanceTo(this.tmpElbowW);
    this.foreLen = this.tmpElbowW.distanceTo(this.tmpWristW);

    this.restUpperDir.copy(this.tmpElbowW).sub(this.tmpShoulderW).normalize();
    this.restForeDir.copy(this.tmpWristW).sub(this.tmpElbowW).normalize();
    this.armBaseOffset.copy(this.tmpWristW);
  }

  private resetToRest(name: string, bone: THREE.Bone): void {
    const rq = this.handles.restLocalQuats.get(name);
    if (rq) bone.quaternion.copy(rq);
  }

  /**
   * Aligns bone's rest world direction toward `desiredWorldDir` without mutating
   * sibling/parent bone scales.
   */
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

    // 1. Subtle living breathing & euphoric head tilt on torso/head chain
    this.resetToRest('Spine', h.spineBone);
    this.resetToRest('Chest', h.chestBone);
    this.resetToRest('Neck', h.neckBone);
    this.resetToRest('Head', h.headBone);
    this.resetToRest('UpperArm_L', h.upperArmL);
    this.resetToRest('Forearm_L', h.forearmL);
    this.resetToRest('UpperArm_R', h.upperArmR);
    this.resetToRest('Forearm_R', h.forearmR);
    this.resetToRest('Hand_R', h.handR);

    // Gentle living breathing curve
    this.tmpEuler.set(-state.breath * 0.045, 0, Math.sin(elapsed * 0.55) * 0.012);
    this.tmpQ.setFromEuler(this.tmpEuler);
    h.chestBone.quaternion.multiply(this.tmpQ);

    // Subtle dreamy neck + head tilt (plus slight forward nod while drawing)
    this.tmpEuler.set(state.headTiltX * 0.45, 0, state.headTiltZ * 0.35);
    this.tmpQ.setFromEuler(this.tmpEuler);
    h.neckBone.quaternion.multiply(this.tmpQ);

    this.tmpEuler.set(state.headTiltX * 0.72, Math.sin(elapsed * 0.42) * 0.025, state.headTiltZ * 0.52);
    this.tmpQ.setFromEuler(this.tmpEuler);
    h.headBone.quaternion.multiply(this.tmpQ);

    // Soft poised sway on free left arm
    this.tmpEuler.set(
      Math.sin(elapsed * 0.85) * 0.028,
      0,
      Math.cos(elapsed * 0.72) * 0.025 + state.breath * 0.02
    );
    this.tmpQ.setFromEuler(this.tmpEuler);
    h.upperArmL.quaternion.multiply(this.tmpQ);

    rootObj.updateMatrixWorld(true);

    // 2. Compute world-space IK target for Right Smoking Hand:
    //    - During 'opening': serene pure contrapposto arm hanging gracefully at side
    //    - After reveal: poised smokingRest near waist/chest -> lifts cleanly to MouthTarget!
    h.upperArmR.getWorldPosition(this.tmpShoulderW);
    h.handR.getWorldPosition(this.tmpRestTargetW);
    h.mouthTarget.getWorldPosition(this.tmpMouthW);

    // Transform smoking rest point from root local space into world space
    this.tmpSmokeRestW.copy(this.smokeRestLocal).applyMatrix4(rootObj.matrixWorld);
    // Gentle resting breath sway
    this.tmpSmokeRestW.y += Math.sin(elapsed * 1.15) * 0.015;
    this.tmpSmokeRestW.x += Math.cos(elapsed * 0.8) * 0.012;

    // Slight graceful offset so wrist sits just below/front-right of lips while PropSocket hits MouthTarget
    const drawOffsetLocal = new THREE.Vector3(-0.09, -0.095, 0.095);
    drawOffsetLocal.applyQuaternion(rootObj.quaternion).multiplyScalar(rootObj.scale.x);
    this.tmpMouthW.add(drawOffsetLocal);

    // Blend: opening (rest) -> smokingRest -> mouth lift
    const postOpeningWeight = state.phase === 'opening' ? 0 : Math.min(1, Math.max(0, state.propReveal * 1.15));
    const liftT = THREE.MathUtils.clamp(state.armLift, 0, 1);

    this.tmpTargetW.copy(this.tmpRestTargetW).lerp(this.tmpSmokeRestW, postOpeningWeight);
    this.tmpTargetW.lerp(this.tmpMouthW, liftT);

    if (!this.initialized) {
      this.currentArmTarget.copy(this.tmpTargetW);
      this.initialized = true;
    } else {
      const followSpeed = state.phase === 'opening' ? 5.0 : 12.0;
      this.currentArmTarget.lerp(this.tmpTargetW, 1 - Math.exp(-followSpeed * dt));
    }

    // Skip IK deformation completely during pure opening frame for exact sculpture rest perfection!
    if (state.phase === 'opening' && liftT < 0.005) {
      return;
    }

    // 3. Analytical 2-Bone IK (Law of Cosines) with natural downward-outward-forward elbow pole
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

    // Pole vector guides elbow naturally DOWNWARD (-Y), gently OUT (-X) & FORWARD (+Z)
    this.tmpPole.set(-0.48, -0.82, 0.36).applyQuaternion(rootObj.quaternion).normalize();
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

    // Solve forearm vector using dedicated tmpForeDir so aimBoneWorldDir never aliases it!
    h.forearmR.getWorldPosition(this.tmpElbowW);
    const foreDir = this.tmpForeDir.copy(this.currentArmTarget).sub(this.tmpElbowW).normalize();
    this.aimBoneWorldDir(h.forearmR, restFaQ, foreDir, h.handR);

    // Graceful wrist tilt bringing fingertips smoothly toward face when drawing
    const wristRestQ = h.restLocalQuats.get('Hand_R')!;
    h.handR.quaternion.copy(wristRestQ);
    this.tmpEuler.set(-liftT * 0.25, liftT * 0.18, -liftT * 0.15);
    this.tmpQ.setFromEuler(this.tmpEuler);
    h.handR.quaternion.multiply(this.tmpQ);
  }
}
