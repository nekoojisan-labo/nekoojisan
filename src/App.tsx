import { useState, useRef, useCallback, useEffect } from 'react';
import VRMScene, { type VRMSceneHandle } from './components/VRMScene';
import { FaceTracker } from './utils/FaceTracker';
import { loadVRMFromFile } from './utils/VRMLoader';
import './App.css';

function App() {
  const [isLoading, setIsLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState('');
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isVRMLoaded, setIsVRMLoaded] = useState(false);
  const [status, setStatus] = useState('VRMファイルを選択してください');

  const videoRef = useRef<HTMLVideoElement>(null);
  const vrmSceneRef = useRef<VRMSceneHandle>(null);
  const faceTrackerRef = useRef<FaceTracker | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // VRMファイルを読み込む
  const handleVRMFileSelect = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsLoading(true);
    setLoadingMessage('VRMモデルを読み込み中...');

    try {
      const vrm = await loadVRMFromFile(file);
      vrmSceneRef.current?.setVRM(vrm);
      setIsVRMLoaded(true);
      setStatus('VRM読み込み完了。カメラを起動してください');
    } catch (error) {
      console.error('VRM読み込みエラー:', error);
      setStatus(`エラー: ${error instanceof Error ? error.message : 'VRMの読み込みに失敗しました'}`);
    } finally {
      setIsLoading(false);
      setLoadingMessage('');
    }
  }, []);

  // カメラを起動
  const startCamera = useCallback(async () => {
    if (!videoRef.current) return;

    setIsLoading(true);
    setLoadingMessage('カメラを起動中...');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user',
        },
      });

      videoRef.current.srcObject = stream;
      streamRef.current = stream;

      await new Promise<void>((resolve) => {
        if (videoRef.current) {
          videoRef.current.onloadedmetadata = () => {
            videoRef.current?.play();
            resolve();
          };
        }
      });

      setIsCameraActive(true);
      setStatus('フェイストラッキングを初期化中...');

      // FaceTrackerを初期化
      setLoadingMessage('フェイストラッキングを初期化中...');
      faceTrackerRef.current = new FaceTracker();
      await faceTrackerRef.current.initialize();

      setStatus('トラッキング中');
      setIsLoading(false);
      setLoadingMessage('');

      // トラッキングループを開始
      startTrackingLoop();
    } catch (error) {
      console.error('カメラ起動エラー:', error);
      setStatus(`エラー: ${error instanceof Error ? error.message : 'カメラの起動に失敗しました'}`);
      setIsLoading(false);
      setLoadingMessage('');
    }
  }, []);

  // カメラを停止
  const stopCamera = useCallback(() => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    if (faceTrackerRef.current) {
      faceTrackerRef.current.dispose();
      faceTrackerRef.current = null;
    }

    setIsCameraActive(false);
    setStatus(isVRMLoaded ? 'カメラ停止。再度起動できます' : 'VRMファイルを選択してください');
  }, [isVRMLoaded]);

  // トラッキングループ
  const startTrackingLoop = useCallback(() => {
    const track = () => {
      if (!videoRef.current || !faceTrackerRef.current || !vrmSceneRef.current) {
        animationFrameRef.current = requestAnimationFrame(track);
        return;
      }

      const timestamp = performance.now();
      const trackingData = faceTrackerRef.current.detect(videoRef.current, timestamp);

      vrmSceneRef.current.updateTracking(trackingData);

      animationFrameRef.current = requestAnimationFrame(track);
    };

    track();
  }, []);

  // クリーンアップ
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  return (
    <div className="app-container">
      {/* カメラ映像（背景） */}
      <div className="video-container">
        <video ref={videoRef} playsInline muted />
      </div>

      {/* VRMシーン（前景、透明背景） */}
      <div className="canvas-container">
        <VRMScene ref={vrmSceneRef} />
      </div>

      {/* コントロール */}
      <div className="controls">
        <label className="file-input-label">
          VRMを読み込む
          <input
            type="file"
            accept=".vrm"
            onChange={handleVRMFileSelect}
            disabled={isLoading}
          />
        </label>

        {isVRMLoaded && !isCameraActive && (
          <button onClick={startCamera} disabled={isLoading}>
            カメラを起動
          </button>
        )}

        {isCameraActive && (
          <button onClick={stopCamera}>
            カメラを停止
          </button>
        )}
      </div>

      {/* ステータス */}
      <div className="status">
        {status}
      </div>

      {/* ローディングオーバーレイ */}
      {isLoading && (
        <div className="loading-overlay">
          {loadingMessage}
        </div>
      )}
    </div>
  );
}

export default App;
