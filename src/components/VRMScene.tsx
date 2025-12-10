import { useEffect, useRef, useCallback, forwardRef, useImperativeHandle } from 'react';
import * as THREE from 'three';
import { VRM } from '@pixiv/three-vrm';
import { VRMAnimator } from '../utils/VRMAnimator';
import { setupBodyAsOcclusionMask, restoreOriginalMaterials } from '../utils/OcclusionMask';
import type { FaceTrackingData } from '../utils/FaceTracker';

export interface VRMSceneHandle {
  updateTracking: (data: FaceTrackingData | null) => void;
  setVRM: (vrm: VRM) => void;
  resize: () => void;
}

interface VRMSceneProps {
  className?: string;
}

const VRMScene = forwardRef<VRMSceneHandle, VRMSceneProps>(({ className }, ref) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const vrmRef = useRef<VRM | null>(null);
  const animatorRef = useRef<VRMAnimator | null>(null);
  const clockRef = useRef<THREE.Clock>(new THREE.Clock());
  const animationFrameRef = useRef<number | null>(null);
  const trackingDataRef = useRef<FaceTrackingData | null>(null);

  // シーンの初期化
  const initScene = useCallback(() => {
    if (!containerRef.current) return;

    const container = containerRef.current;
    const width = container.clientWidth;
    const height = container.clientHeight;

    // シーン
    const scene = new THREE.Scene();
    sceneRef.current = scene;

    // カメラ
    const camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 100);
    camera.position.set(0, 1.5, 1.5);
    camera.lookAt(0, 1.4, 0);
    cameraRef.current = camera;

    // レンダラー（透明背景）
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      premultipliedAlpha: false,
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // ライティング
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 1.2);
    directionalLight.position.set(0, 2, 2);
    scene.add(directionalLight);

    const fillLight = new THREE.DirectionalLight(0xffffff, 0.4);
    fillLight.position.set(-2, 1, 0);
    scene.add(fillLight);

    // アニメーションループ
    const animate = () => {
      animationFrameRef.current = requestAnimationFrame(animate);
      const deltaTime = clockRef.current.getDelta();

      // VRMの更新
      if (animatorRef.current && trackingDataRef.current) {
        animatorRef.current.update(trackingDataRef.current, deltaTime);

        // 頭の位置に応じてカメラを調整
        const headPos = animatorRef.current.getHeadPosition();
        if (cameraRef.current && vrmRef.current) {
          // VRMの頭の位置を取得してカメラターゲットを調整
          const headBone = vrmRef.current.humanoid?.getNormalizedBoneNode('head');
          if (headBone) {
            const worldPos = new THREE.Vector3();
            headBone.getWorldPosition(worldPos);

            // カメラを頭に向ける（滑らかに）
            const targetLookAt = worldPos.clone();
            targetLookAt.x += headPos.x * 0.3;
            targetLookAt.y += headPos.y * 0.2;
            cameraRef.current.lookAt(targetLookAt);
          }
        }
      } else if (vrmRef.current) {
        vrmRef.current.update(deltaTime);
      }

      // レンダリング
      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current);
      }
    };

    animate();
  }, []);

  // VRMをセット
  const setVRM = useCallback((vrm: VRM) => {
    if (vrmRef.current && sceneRef.current) {
      sceneRef.current.remove(vrmRef.current.scene);
      animatorRef.current = null;
    }

    vrmRef.current = vrm;

    if (sceneRef.current) {
      // VRMをシーンに追加
      sceneRef.current.add(vrm.scene);

      // 体をオクルージョンマスクとして設定
      setupBodyAsOcclusionMask(vrm);

      // アニメーターを作成
      animatorRef.current = new VRMAnimator(vrm);

      // カメラ位置を調整
      if (cameraRef.current) {
        const headBone = vrm.humanoid?.getNormalizedBoneNode('head');
        if (headBone) {
          const worldPos = new THREE.Vector3();
          headBone.getWorldPosition(worldPos);
          cameraRef.current.position.set(0, worldPos.y, 1.5);
          cameraRef.current.lookAt(worldPos);
        }
      }
    }
  }, []);

  // トラッキングデータを更新
  const updateTracking = useCallback((data: FaceTrackingData | null) => {
    trackingDataRef.current = data;
  }, []);

  // リサイズ処理
  const resize = useCallback(() => {
    if (!containerRef.current || !rendererRef.current || !cameraRef.current) return;

    const width = containerRef.current.clientWidth;
    const height = containerRef.current.clientHeight;

    cameraRef.current.aspect = width / height;
    cameraRef.current.updateProjectionMatrix();

    rendererRef.current.setSize(width, height);
  }, []);

  // RefをImperativeHandleで公開
  useImperativeHandle(ref, () => ({
    updateTracking,
    setVRM,
    resize,
  }), [updateTracking, setVRM, resize]);

  // 初期化
  useEffect(() => {
    initScene();

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }

      if (vrmRef.current) {
        restoreOriginalMaterials(vrmRef.current);
      }

      if (rendererRef.current && containerRef.current) {
        containerRef.current.removeChild(rendererRef.current.domElement);
        rendererRef.current.dispose();
      }
    };
  }, [initScene]);

  // リサイズイベント
  useEffect(() => {
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [resize]);

  return <div ref={containerRef} className={className} />;
});

VRMScene.displayName = 'VRMScene';

export default VRMScene;
