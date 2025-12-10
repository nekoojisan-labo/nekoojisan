import {
  FaceLandmarker,
  FilesetResolver,
  type FaceLandmarkerResult,
} from '@mediapipe/tasks-vision';

export interface FaceTrackingData {
  // 頭の回転（ラジアン）
  headRotation: {
    pitch: number; // 上下
    yaw: number;   // 左右
    roll: number;  // 傾き
  };
  // 頭の位置（正規化座標）
  headPosition: {
    x: number;
    y: number;
    z: number;
  };
  // 表情のブレンドシェイプ
  blendShapes: {
    // 目
    eyeBlinkLeft: number;
    eyeBlinkRight: number;
    eyeLookUpLeft: number;
    eyeLookUpRight: number;
    eyeLookDownLeft: number;
    eyeLookDownRight: number;
    eyeLookInLeft: number;
    eyeLookInRight: number;
    eyeLookOutLeft: number;
    eyeLookOutRight: number;
    eyeSquintLeft: number;
    eyeSquintRight: number;
    eyeWideLeft: number;
    eyeWideRight: number;
    // 眉
    browDownLeft: number;
    browDownRight: number;
    browInnerUp: number;
    browOuterUpLeft: number;
    browOuterUpRight: number;
    // 口
    mouthOpen: number;
    mouthSmileLeft: number;
    mouthSmileRight: number;
    mouthFrownLeft: number;
    mouthFrownRight: number;
    mouthPucker: number;
    mouthShrugLower: number;
    mouthShrugUpper: number;
    jawOpen: number;
    jawForward: number;
    jawLeft: number;
    jawRight: number;
    // 頬
    cheekPuff: number;
    cheekSquintLeft: number;
    cheekSquintRight: number;
    // 鼻
    noseSneerLeft: number;
    noseSneerRight: number;
  };
  // 顔のランドマーク
  landmarks: Array<{ x: number; y: number; z: number }>;
}

export class FaceTracker {
  private faceLandmarker: FaceLandmarker | null = null;
  private isInitialized = false;

  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    const filesetResolver = await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
    );

    this.faceLandmarker = await FaceLandmarker.createFromOptions(filesetResolver, {
      baseOptions: {
        modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    });

    this.isInitialized = true;
  }

  detect(video: HTMLVideoElement, timestamp: number): FaceTrackingData | null {
    if (!this.faceLandmarker || !this.isInitialized) return null;

    const result: FaceLandmarkerResult = this.faceLandmarker.detectForVideo(video, timestamp);

    if (!result.faceLandmarks || result.faceLandmarks.length === 0) {
      return null;
    }

    const landmarks = result.faceLandmarks[0];
    const blendshapes = result.faceBlendshapes?.[0]?.categories || [];
    const transformMatrix = result.facialTransformationMatrixes?.[0]?.data;

    // ランドマークから頭の位置を計算（鼻の先端を基準）
    const noseTip = landmarks[1]; // 鼻の先端
    const headPosition = {
      x: (noseTip.x - 0.5) * 2,  // -1 to 1
      y: -(noseTip.y - 0.5) * 2, // -1 to 1 (Y軸反転)
      z: noseTip.z * 2,
    };

    // 変換行列から回転を抽出
    let headRotation = { pitch: 0, yaw: 0, roll: 0 };
    if (transformMatrix) {
      headRotation = this.extractRotationFromMatrix(transformMatrix);
    } else {
      // フォールバック: ランドマークから回転を推定
      headRotation = this.estimateRotationFromLandmarks(landmarks);
    }

    // ブレンドシェイプの値を取得
    const getBlendshapeValue = (name: string): number => {
      const shape = blendshapes.find((s) => s.categoryName === name);
      return shape?.score || 0;
    };

    return {
      headRotation,
      headPosition,
      blendShapes: {
        eyeBlinkLeft: getBlendshapeValue('eyeBlinkLeft'),
        eyeBlinkRight: getBlendshapeValue('eyeBlinkRight'),
        eyeLookUpLeft: getBlendshapeValue('eyeLookUpLeft'),
        eyeLookUpRight: getBlendshapeValue('eyeLookUpRight'),
        eyeLookDownLeft: getBlendshapeValue('eyeLookDownLeft'),
        eyeLookDownRight: getBlendshapeValue('eyeLookDownRight'),
        eyeLookInLeft: getBlendshapeValue('eyeLookInLeft'),
        eyeLookInRight: getBlendshapeValue('eyeLookInRight'),
        eyeLookOutLeft: getBlendshapeValue('eyeLookOutLeft'),
        eyeLookOutRight: getBlendshapeValue('eyeLookOutRight'),
        eyeSquintLeft: getBlendshapeValue('eyeSquintLeft'),
        eyeSquintRight: getBlendshapeValue('eyeSquintRight'),
        eyeWideLeft: getBlendshapeValue('eyeWideLeft'),
        eyeWideRight: getBlendshapeValue('eyeWideRight'),
        browDownLeft: getBlendshapeValue('browDownLeft'),
        browDownRight: getBlendshapeValue('browDownRight'),
        browInnerUp: getBlendshapeValue('browInnerUp'),
        browOuterUpLeft: getBlendshapeValue('browOuterUpLeft'),
        browOuterUpRight: getBlendshapeValue('browOuterUpRight'),
        mouthOpen: getBlendshapeValue('mouthOpen') || getBlendshapeValue('jawOpen'),
        mouthSmileLeft: getBlendshapeValue('mouthSmileLeft'),
        mouthSmileRight: getBlendshapeValue('mouthSmileRight'),
        mouthFrownLeft: getBlendshapeValue('mouthFrownLeft'),
        mouthFrownRight: getBlendshapeValue('mouthFrownRight'),
        mouthPucker: getBlendshapeValue('mouthPucker'),
        mouthShrugLower: getBlendshapeValue('mouthShrugLower'),
        mouthShrugUpper: getBlendshapeValue('mouthShrugUpper'),
        jawOpen: getBlendshapeValue('jawOpen'),
        jawForward: getBlendshapeValue('jawForward'),
        jawLeft: getBlendshapeValue('jawLeft'),
        jawRight: getBlendshapeValue('jawRight'),
        cheekPuff: getBlendshapeValue('cheekPuff'),
        cheekSquintLeft: getBlendshapeValue('cheekSquintLeft'),
        cheekSquintRight: getBlendshapeValue('cheekSquintRight'),
        noseSneerLeft: getBlendshapeValue('noseSneerLeft'),
        noseSneerRight: getBlendshapeValue('noseSneerRight'),
      },
      landmarks: landmarks.map((l) => ({ x: l.x, y: l.y, z: l.z })),
    };
  }

  private extractRotationFromMatrix(matrix: Float32Array | number[]): { pitch: number; yaw: number; roll: number } {
    // 4x4変換行列から回転を抽出
    const m00 = matrix[0];
    const m10 = matrix[4];
    const m11 = matrix[5];
    const m12 = matrix[6];
    const m20 = matrix[8];
    const m21 = matrix[9];
    const m22 = matrix[10];

    // オイラー角を抽出（XYZ順）
    let pitch: number, yaw: number, roll: number;

    if (Math.abs(m20) < 0.99999) {
      pitch = Math.asin(-m20);
      yaw = Math.atan2(m21, m22);
      roll = Math.atan2(m10, m00);
    } else {
      pitch = m20 < 0 ? Math.PI / 2 : -Math.PI / 2;
      yaw = Math.atan2(-m12, m11);
      roll = 0;
    }

    return { pitch, yaw: -yaw, roll }; // yawを反転（ミラー表示のため）
  }

  private estimateRotationFromLandmarks(
    landmarks: Array<{ x: number; y: number; z: number }>
  ): { pitch: number; yaw: number; roll: number } {
    // 主要なランドマークポイント
    const noseTip = landmarks[1];
    const leftEye = landmarks[33];
    const rightEye = landmarks[263];
    const chin = landmarks[152];
    const forehead = landmarks[10];

    // Yaw（左右の回転）: 両目の中心と鼻の水平位置の差
    const eyeCenter = {
      x: (leftEye.x + rightEye.x) / 2,
      y: (leftEye.y + rightEye.y) / 2,
    };
    const yaw = (noseTip.x - eyeCenter.x) * Math.PI;

    // Pitch（上下の回転）: 額と顎の垂直方向の角度
    const faceCenterY = (forehead.y + chin.y) / 2;
    const pitch = (noseTip.y - faceCenterY) * Math.PI * 0.5;

    // Roll（傾き）: 両目の角度
    const roll = Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x);

    return { pitch, yaw: -yaw, roll }; // yawを反転（ミラー表示のため）
  }

  dispose(): void {
    if (this.faceLandmarker) {
      this.faceLandmarker.close();
      this.faceLandmarker = null;
    }
    this.isInitialized = false;
  }
}
