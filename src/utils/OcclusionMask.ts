import * as THREE from 'three';
import { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';

// オクルージョンマスク用のカスタムマテリアル
// このマテリアルは深度バッファにのみ書き込み、色は描画しない
export function createOcclusionMaterial(): THREE.Material {
  return new THREE.ShaderMaterial({
    vertexShader: `
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      void main() {
        // 色を出力しない（深度のみ）
        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
      }
    `,
    colorWrite: false,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
  });
}

// VRMの体のパーツを取得し、オクルージョンメッシュを作成
export function createBodyOcclusionMesh(vrm: VRM): THREE.Group {
  const occlusionGroup = new THREE.Group();
  occlusionGroup.name = 'OcclusionBody';

  const occlusionMaterial = createOcclusionMaterial();

  // VRMのメッシュからボディパーツを抽出
  vrm.scene.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh) {
      // 頭関連のメッシュかどうかをチェック
      const isHeadMesh = isHeadRelatedMesh(obj, vrm);

      if (!isHeadMesh) {
        // 体のメッシュをクローンしてオクルージョン用に設定
        const occlusionMesh = obj.clone();
        occlusionMesh.material = occlusionMaterial;
        occlusionMesh.renderOrder = -1; // 最初に描画
        occlusionMesh.name = `Occlusion_${obj.name}`;
        occlusionGroup.add(occlusionMesh);
      }
    }
  });

  return occlusionGroup;
}

// メッシュが頭関連かどうかを判定
function isHeadRelatedMesh(mesh: THREE.SkinnedMesh, vrm: VRM): boolean {
  const meshName = mesh.name.toLowerCase();

  // 名前で判定
  const headKeywords = ['head', 'face', 'hair', 'eye', 'brow', 'ear', 'nose', 'mouth', 'teeth', 'tongue'];
  if (headKeywords.some((keyword) => meshName.includes(keyword))) {
    return true;
  }

  // ボーンのウェイトで判定
  const headBone = vrm.humanoid?.getNormalizedBoneNode(VRMHumanBoneName.Head);
  if (!headBone || !mesh.skeleton) return false;

  const headBoneIndex = mesh.skeleton.bones.findIndex((bone) => bone === headBone);
  if (headBoneIndex === -1) return false;

  // スキンウェイトをチェック
  const skinWeights = mesh.geometry.getAttribute('skinWeight');
  const skinIndices = mesh.geometry.getAttribute('skinIndex');

  if (!skinWeights || !skinIndices) return false;

  let headWeightSum = 0;
  const vertexCount = skinWeights.count;

  for (let i = 0; i < vertexCount; i++) {
    for (let j = 0; j < 4; j++) {
      if (skinIndices.getComponent(i, j) === headBoneIndex) {
        headWeightSum += skinWeights.getComponent(i, j);
      }
    }
  }

  // 頭ボーンへのウェイトが50%以上なら頭関連とみなす
  const averageHeadWeight = headWeightSum / vertexCount;
  return averageHeadWeight > 0.5;
}

// 頭だけを表示するためにボディを非表示にする
export function setupHeadOnlyDisplay(vrm: VRM): void {
  const headBone = vrm.humanoid?.getNormalizedBoneNode(VRMHumanBoneName.Head);

  if (!headBone) return;

  vrm.scene.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh) {
      const isHead = isHeadRelatedMesh(obj, vrm);
      obj.visible = isHead;
    }
  });
}

// 体をオクルージョンマスクとして設定（深度のみ描画）
export function setupBodyAsOcclusionMask(vrm: VRM): void {
  const occlusionMaterial = createOcclusionMaterial();

  vrm.scene.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh) {
      const isHead = isHeadRelatedMesh(obj, vrm);

      if (!isHead) {
        // 元のマテリアルを保存
        obj.userData.originalMaterial = obj.material;
        // オクルージョンマテリアルに変更
        obj.material = occlusionMaterial;
        obj.renderOrder = -1;
      } else {
        // 頭は通常描画
        obj.renderOrder = 1;
      }
    }
  });
}

// オクルージョンマスクを解除して元に戻す
export function restoreOriginalMaterials(vrm: VRM): void {
  vrm.scene.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh && obj.userData.originalMaterial) {
      obj.material = obj.userData.originalMaterial;
      obj.renderOrder = 0;
      delete obj.userData.originalMaterial;
    }
  });
}
