import * as THREE from 'three';
import { VRM, VRMExpressionPresetName, VRMHumanBoneName } from '@pixiv/three-vrm';
import type { FaceTrackingData } from './FaceTracker';

export class VRMAnimator {
  private vrm: VRM;
  private smoothedRotation = { pitch: 0, yaw: 0, roll: 0 };
  private smoothedPosition = { x: 0, y: 0, z: 0 };
  private smoothedBlendShapes: Record<string, number> = {};
  private smoothingFactor = 0.3; // スムージング係数（0-1、小さいほど滑らか）

  constructor(vrm: VRM) {
    this.vrm = vrm;
  }

  update(trackingData: FaceTrackingData | null, deltaTime: number): void {
    if (!trackingData) return;

    // スムージングを適用
    this.smoothedRotation.pitch = this.lerp(
      this.smoothedRotation.pitch,
      trackingData.headRotation.pitch,
      this.smoothingFactor
    );
    this.smoothedRotation.yaw = this.lerp(
      this.smoothedRotation.yaw,
      trackingData.headRotation.yaw,
      this.smoothingFactor
    );
    this.smoothedRotation.roll = this.lerp(
      this.smoothedRotation.roll,
      trackingData.headRotation.roll,
      this.smoothingFactor
    );

    this.smoothedPosition.x = this.lerp(
      this.smoothedPosition.x,
      trackingData.headPosition.x,
      this.smoothingFactor
    );
    this.smoothedPosition.y = this.lerp(
      this.smoothedPosition.y,
      trackingData.headPosition.y,
      this.smoothingFactor
    );
    this.smoothedPosition.z = this.lerp(
      this.smoothedPosition.z,
      trackingData.headPosition.z,
      this.smoothingFactor
    );

    // 頭の回転を適用
    this.applyHeadRotation();

    // 表情を適用
    this.applyBlendShapes(trackingData.blendShapes);

    // VRMの更新
    this.vrm.update(deltaTime);
  }

  private applyHeadRotation(): void {
    const head = this.vrm.humanoid?.getNormalizedBoneNode(VRMHumanBoneName.Head);
    const neck = this.vrm.humanoid?.getNormalizedBoneNode(VRMHumanBoneName.Neck);

    if (head) {
      // 頭の回転（70%を頭に適用）
      const euler = new THREE.Euler(
        this.smoothedRotation.pitch * 0.7,
        this.smoothedRotation.yaw * 0.7,
        this.smoothedRotation.roll * 0.7,
        'YXZ'
      );
      head.quaternion.setFromEuler(euler);
    }

    if (neck) {
      // 残りの30%を首に適用
      const euler = new THREE.Euler(
        this.smoothedRotation.pitch * 0.3,
        this.smoothedRotation.yaw * 0.3,
        this.smoothedRotation.roll * 0.3,
        'YXZ'
      );
      neck.quaternion.setFromEuler(euler);
    }
  }

  private applyBlendShapes(blendShapes: FaceTrackingData['blendShapes']): void {
    const expressionManager = this.vrm.expressionManager;
    if (!expressionManager) return;

    // 目の瞬き
    const blinkLeft = this.smoothBlendShape('eyeBlinkLeft', blendShapes.eyeBlinkLeft);
    const blinkRight = this.smoothBlendShape('eyeBlinkRight', blendShapes.eyeBlinkRight);
    expressionManager.setValue(VRMExpressionPresetName.BlinkLeft, blinkLeft);
    expressionManager.setValue(VRMExpressionPresetName.BlinkRight, blinkRight);

    // 口を開く
    const mouthOpen = this.smoothBlendShape('jawOpen', blendShapes.jawOpen);
    expressionManager.setValue(VRMExpressionPresetName.Aa, mouthOpen);

    // 笑顔
    const smileLeft = this.smoothBlendShape('mouthSmileLeft', blendShapes.mouthSmileLeft);
    const smileRight = this.smoothBlendShape('mouthSmileRight', blendShapes.mouthSmileRight);
    const smile = (smileLeft + smileRight) / 2;
    expressionManager.setValue(VRMExpressionPresetName.Happy, smile);

    // 口をすぼめる（お）
    const pucker = this.smoothBlendShape('mouthPucker', blendShapes.mouthPucker);
    expressionManager.setValue(VRMExpressionPresetName.Oh, pucker);

    // 怒り / 眉をしかめる
    const browDown = (blendShapes.browDownLeft + blendShapes.browDownRight) / 2;
    const angry = this.smoothBlendShape('browDown', browDown);
    expressionManager.setValue(VRMExpressionPresetName.Angry, angry * 0.5);

    // 驚き
    const eyeWide = (blendShapes.eyeWideLeft + blendShapes.eyeWideRight) / 2;
    const surprised = this.smoothBlendShape('eyeWide', eyeWide);
    expressionManager.setValue(VRMExpressionPresetName.Surprised, surprised);

    // 悲しみ（口の両端が下がる）
    const frownLeft = this.smoothBlendShape('mouthFrownLeft', blendShapes.mouthFrownLeft);
    const frownRight = this.smoothBlendShape('mouthFrownRight', blendShapes.mouthFrownRight);
    const sad = (frownLeft + frownRight) / 2;
    expressionManager.setValue(VRMExpressionPresetName.Sad, sad);

    // 目の視線（ルックアット）
    if (this.vrm.lookAt) {
      const lookX = (blendShapes.eyeLookOutLeft - blendShapes.eyeLookInLeft +
                     blendShapes.eyeLookInRight - blendShapes.eyeLookOutRight) / 2;
      const lookY = (blendShapes.eyeLookUpLeft + blendShapes.eyeLookUpRight -
                     blendShapes.eyeLookDownLeft - blendShapes.eyeLookDownRight) / 2;

      // VRMLookAtのターゲットを設定
      this.vrm.lookAt.target = new THREE.Object3D();
      this.vrm.lookAt.target.position.set(lookX * 5, lookY * 5, 10);
    }
  }

  private smoothBlendShape(name: string, targetValue: number): number {
    const currentValue = this.smoothedBlendShapes[name] || 0;
    const smoothedValue = this.lerp(currentValue, targetValue, this.smoothingFactor);
    this.smoothedBlendShapes[name] = smoothedValue;
    return smoothedValue;
  }

  private lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
  }

  // 頭の位置を取得（カメラ追従用）
  getHeadPosition(): THREE.Vector3 {
    return new THREE.Vector3(
      this.smoothedPosition.x,
      this.smoothedPosition.y,
      this.smoothedPosition.z
    );
  }

  setSmoothingFactor(factor: number): void {
    this.smoothingFactor = Math.max(0.05, Math.min(1, factor));
  }
}
