import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRM, VRMUtils } from '@pixiv/three-vrm';

export async function loadVRM(url: string): Promise<VRM> {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));

  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        const vrm = gltf.userData.vrm as VRM;
        if (!vrm) {
          reject(new Error('VRMデータが見つかりません'));
          return;
        }

        // VRMのセットアップ
        VRMUtils.removeUnnecessaryJoints(vrm.scene);
        VRMUtils.removeUnnecessaryVertices(vrm.scene);
        VRMUtils.rotateVRM0(vrm);

        // デフォルトで全身を表示し、T-Poseを解除
        vrm.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.frustumCulled = false;
          }
        });

        resolve(vrm);
      },
      (progress) => {
        console.log(`Loading VRM: ${(progress.loaded / progress.total * 100).toFixed(1)}%`);
      },
      reject
    );
  });
}

export async function loadVRMFromFile(file: File): Promise<VRM> {
  const url = URL.createObjectURL(file);
  try {
    const vrm = await loadVRM(url);
    return vrm;
  } finally {
    URL.revokeObjectURL(url);
  }
}
