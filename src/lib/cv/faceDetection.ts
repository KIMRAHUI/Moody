'use client';

/**
 * @mediapipe/face_mesh 기반 실제 얼굴 위치 탐지.
 *
 * 그동안 감정 모델 입력 크롭을 "화면 정중앙을 고정 비율로 잘라내는" 방식으로
 * 처리해왔는데, 앉은 위치/카메라 거리가 달라지면 얼굴이 크롭 밖으로 밀려나거나
 * 옷/배경이 너무 많이 섞여 들어가 예측이 계속 흔들렸다. package.json에 이미
 * 설치돼 있었지만 실제로는 쓰이지 않던 @mediapipe/face_mesh로 매 프레임 진짜
 * 얼굴 랜드마크를 찾아 그 위치 기준으로 정사각형 크롭을 계산한다.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FaceMeshInstance = any;

// 0~1로 정규화된(비디오 가로/세로 각각 기준) 얼굴 랜드마크의 경계 상자.
// 가로/세로 스케일이 다를 수 있어(예: 640x480) 정규화 값을 그대로 정사각형
// 크기로 쓰면 안 되고, 호출부에서 실제 비디오 픽셀 크기로 변환해야 한다.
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
 * [중요] @mediapipe/face_mesh npm 패키지의 실제 번들(face_mesh.js)을 직접 열어봤더니
 * module.exports도 ESM export도 전혀 없고, <script> 태그로 실행되면서
 * window.FaceMesh 전역 변수만 부작용으로 설정하는 순수 브라우저 전역 스크립트였다.
 * 즉 `import { FaceMesh } from '@mediapipe/face_mesh'`로는 번들러가 뭘 하든
 * 항상 undefined가 나온다(바로 이 실수로 한 번 삽질할 뻔해서 직접 파일을 까본 것).
 * 그래서 onnxruntime-web의 wasm 에셋처럼 CDN 스크립트를 직접 주입해서 로드하고,
 * 로드가 끝난 뒤 window.FaceMesh 전역에서 생성자를 읽어온다.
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
 * FaceMesh 인스턴스를 최초 1회만 생성해 재사용한다(싱글턴 lazy-load).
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
 * 얼굴을 못 찾거나(카메라 밖, 조명 문제 등) 타임아웃되면 null을 반환해서
 * 호출부가 이전 크롭이나 고정 비율 크롭으로 자연스럽게 폴백하게 한다.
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

    // FaceMesh는 인스턴스당 콜백이 하나라, 호출마다 새로 등록해서 이번 결과만 받는다.
    // (이 함수는 항상 이전 호출이 끝난 뒤에만 다시 불리도록 호출부에서 순차 실행한다)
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

    // 내부 로드가 멈추는 등의 이유로 결과가 영영 안 올 경우를 대비한 안전장치.
    setTimeout(() => finish(null), 2000);
  });
}
