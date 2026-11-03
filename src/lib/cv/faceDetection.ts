'use client';

/**
 * @mediapipe/face_mesh 기반 얼굴 위치 탐지.
 *
 * 처음에는 감정 모델 입력을 화면 중앙에서 고정 비율로 잘라 사용했다. 이 방식은
 * 앉은 위치나 카메라 거리가 달라지면 얼굴이 크롭 밖으로 벗어나거나 옷과 배경이
 * 많이 섞여, 예측이 계속 흔들렸다. 그래서 FaceMesh로 얼굴 랜드마크를 주기적으로
 * 찾고, 그 위치를 기준으로 정사각형 크롭을 계산하도록 바꿨다.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FaceMeshInstance = any;

// 얼굴 랜드마크의 경계 상자. 비디오 가로·세로를 각각 기준으로 0~1로 정규화된 값이다.
// 가로와 세로의 스케일이 다를 수 있으므로(예: 640x480), 정규화된 값을 그대로
// 정사각형 크기로 쓰면 안 된다. 호출부에서 실제 비디오 픽셀 크기로 변환해야 한다.
export interface FaceLandmarkBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

const FACE_MESH_CDN_BASE =
  'https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh@0.4.1633559619/';

let faceMeshPromise: Promise<FaceMeshInstance> | null = null;

/**
 * [중요] @mediapipe/face_mesh 패키지의 번들(face_mesh.js)을 직접 열어 확인한 결과,
 * module.exports도 ESM export도 없고, <script> 태그로 실행되면서
 * window.FaceMesh 전역 변수만 설정하는 브라우저 전역 스크립트였다.
 * 따라서 `import { FaceMesh } from '@mediapipe/face_mesh'`는 번들러 설정과 무관하게
 * 항상 undefined가 된다.
 * 그래서 onnxruntime-web의 wasm 에셋과 같은 방식으로 CDN 스크립트를 직접 주입해
 * 로드하고, 로드가 끝난 뒤 window.FaceMesh 전역에서 생성자를 읽어온다.
 */
function loadScriptOnce(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[data-face-mesh-src="${src}"]`)) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.dataset.faceMeshSrc = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`FaceMesh 스크립트 로드 실패: ${src}`));
    document.head.appendChild(script);
  });
}

/**
 * FaceMesh 인스턴스를 처음 필요할 때 한 번만 생성하고 이후에는 재사용한다.
 */
export async function loadFaceMesh(): Promise<FaceMeshInstance> {
  if (!faceMeshPromise) {
    faceMeshPromise = (async () => {
      await loadScriptOnce(`${FACE_MESH_CDN_BASE}face_mesh.js`);
      const FaceMeshCtor = (window as any).FaceMesh;
      if (!FaceMeshCtor) {
        throw new Error(
          'window.FaceMesh를 찾을 수 없습니다 (스크립트는 로드됐지만 전역이 비어있음)'
        );
      }
      const faceMesh = new FaceMeshCtor({
        locateFile: (file: string) => `${FACE_MESH_CDN_BASE}${file}`,
      });
      faceMesh.setOptions({
        maxNumFaces: 1,
        refineLandmarks: false,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      return faceMesh;
    })().catch((err) => {
      console.error('FaceMesh 로드 실패 — 고정 비율 크롭으로 폴백합니다:', err);
      faceMeshPromise = null;
      throw err;
    });
  }
  return faceMeshPromise;
}

/**
 * 랜드마크 468개 중 x/y 최소·최대값으로 경계 상자를 계산한다.
 */
function landmarksToBounds(
  landmarks: Array<{ x: number; y: number }>
): FaceLandmarkBounds {
  let minX = 1;
  let maxX = 0;
  let minY = 1;
  let maxY = 0;
  for (const lm of landmarks) {
    if (lm.x < minX) minX = lm.x;
    if (lm.x > maxX) maxX = lm.x;
    if (lm.y < minY) minY = lm.y;
    if (lm.y > maxY) maxY = lm.y;
  }
  return { minX, maxX, minY, maxY };
}

/**
 * 현재 비디오 프레임 한 장을 FaceMesh에 넣어 얼굴 경계 상자를 구한다.
 * 얼굴을 찾지 못하거나(카메라 밖, 조명 문제 등) 시간이 초과되면 null을 반환한다.
 * 호출부는 이 경우 이전 크롭이나 고정 비율 크롭으로 대체한다.
 */
export function detectFaceBounds(
  faceMesh: FaceMeshInstance,
  video: HTMLVideoElement
): Promise<FaceLandmarkBounds | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: FaceLandmarkBounds | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    // FaceMesh는 인스턴스당 콜백을 하나만 가지므로, 호출마다 새로 등록해 이번 결과만 받는다.
    // 이 함수는 이전 호출이 끝난 뒤에만 다시 호출되도록 호출부에서 순차 실행한다.
    faceMesh.onResults((results: any) => {
      const landmarks = results?.multiFaceLandmarks?.[0];
      if (!landmarks || landmarks.length === 0) {
        finish(null);
        return;
      }
      finish(landmarksToBounds(landmarks));
    });

    faceMesh.send({ image: video }).catch((err: unknown) => {
      console.warn('FaceMesh 프레임 분석 예외:', err);
      finish(null);
    });

    // 내부 로드가 멈추는 등의 이유로 결과가 오지 않는 경우를 대비한 안전장치.
    setTimeout(() => finish(null), 2000);
  });
}
