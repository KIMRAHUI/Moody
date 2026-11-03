# Moody

> 카메라 실시간 표정 감지 기반 음원 추천 플레이어

Moody는 카메라로 표정을 읽어 지금 기분에 맞는 음악을 틀어 주는 웹 플레이어입니다.
표정을 7가지 감정(happy, sad, angry, neutral, surprise, fear, disgust)으로 분류하는 모델을 직접 학습해 ONNX로 변환했고, 추론은 서버가 아니라 사용자의 브라우저 안에서 실행됩니다. 여기에 조명이 나쁘거나 미세한 표정을 위해 외부 판단 모델(TypeSafe Jev)을 사용자가 고르는 옵션으로 붙였고, 화면에서는 기기 내 모델을 **Beta**, 외부 모델을 **Moody**로 표시합니다.

![Moody 데모](docs/Moody_demo.gif)

| 항목 | 내용 |
|---|---|
| 배포 주소 | https://moody-blond-seven.vercel.app |
| 형태 | 개인 프로젝트 (기획, 모델 학습, 프론트엔드, DB, 배포) |
| 기간 | 2026.08 – 2026.10 (이후 유지보수 중) |
| 핵심 기술 | PyTorch, ONNX Runtime Web, MediaPipe FaceMesh, Next.js 14, Supabase, TypeSafe Jev (옵션) |
| 이전 이름 | MoodTurntable. 개발 중 Moody로 변경했으며, W&B 프로젝트와 모델 폴더 이름에는 이전 이름이 남아 있습니다. |

## 한눈에 보기

| 지표 | 값 |
|---|---|
| 표정 분류 정확도 (FER-2013 test, 7클래스) | 67.11% |
| 모델 | MobileNetV3-Small, 약 152만 파라미터 |
| 배포 모델 크기 | 5.82 MiB (양자화본 1.56 MiB) |
| 추론 위치 | 브라우저 (WebAssembly), 서버 GPU 없음 |
| 추론 주기 | 표정 분류 약 300 ms, 얼굴 탐지 약 700 ms |
| 추론 시간 (모델 1회, WASM 단일 스레드) | 중앙값 14.6 ms (평균 15.6 ms, p95 17.7 ms). 데스크톱 1대에서 100회 측정 |
| 서버로 전송되는 영상 | 기본(Beta) 모드에서는 없음. 사용자가 동의하고 Moody 모드를 켠 경우에만 얼굴 크롭(320px)을 약 1.5초마다 전송 |
| 조명 변화 강건성 (같은 얼굴 7명 × 합성 조명 4조건) | 예측이 바뀐 얼굴: Beta 3명, Moody 0명 |

## 핵심 설계 결정과 근거

### 표정 인식 · 모델

| 질문 | 결정 | 근거 |
|---|---|---|
| 왜 브라우저에서 추론하나? | 모델을 ONNX로 변환해 onnxruntime-web(WASM)으로 사용자 브라우저에서 실행 | 기본(Beta) 모드에서는 영상이 서버로 가지 않고, 서버 GPU가 필요 없습니다. 배포 모델은 5.82 MiB |
| 어떤 모델로 시작했나? | ImageNet 사전학습 MobileNetV3-Small의 마지막 분류층을 7클래스로 교체하고 전체를 학습 | 약 152만 파라미터로 브라우저에서 실행할 수 있는 크기 |
| 클래스 불균형은? | 역빈도 가중치 Cross-Entropy, 가중치 상한 5.0 | happy 7,215장 대 disgust 436장. 상한이 없으면 disgust 가중치가 9.41까지 올라갑니다 |
| 평가는 믿을 수 있나? | test는 학습에 쓰지 않고 최종 평가에만 사용, 체크포인트는 val 기준으로 선택 | val 66.44%, test 67.11% |
| 약한 클래스는? | 클래스별 F1을 그대로 공개 | fear 0.50이 가장 낮고, 비교 실험에서도 sad를 fear로 보는 경향이 나타났습니다 |
| 학습과 서비스의 입력이 같은가? | 224 리사이즈와 ImageNet 정규화를 동일하게 적용하고, 얼굴 크롭 여백은 1.6배에서 1.25배로 줄이고, Softmax 중복 적용을 제거 | 아래 학습과 서비스 입력 일치 점검, 문제 해결 기록 참고 |
| 프레임마다 결과가 흔들리지 않나? | 확률 분포에 EMA(α = 0.35)를 적용하고, 추천은 3곡 단위로만 갱신 | 브라우저 추론 파이프라인 5단계 |
| 로컬 모델의 약점은 어떻게 다뤘나? | 외부 모델(Moody 모드)을 사용자가 고르는 옵션으로 추가. 동의 후에만 전송하고, 실패하면 Beta로 되돌림 | 합성 조명 4조건에서 예측이 바뀐 얼굴: Beta 3명, Moody 0명 (얼굴 7명 규모, 한계 명시) |
| 비교 실험을 얼마나 믿을 수 있나? | 표본 규모와 합성 조명이라는 한계를 문서에 직접 적음 | 비교 실험의 한계 항목 |

### 서비스 · 보안

| 질문 | 결정 | 근거 |
|---|---|---|
| 쓰기 권한은 어떻게 나눴나? | 브라우저는 공개 키로 조회만 하고, 쓰기와 관리자 작업은 서버 Route Handler가 서명된 세션 쿠키로 요청자를 확인한 뒤 서버 전용 키로 처리 | 초기에는 브라우저가 DB에 직접 써서 누구나 다른 사람의 데이터를 수정할 수 있었고, 이를 고쳤습니다 |
| 로그인과 세션은? | 카카오 · 네이버 인가 코드를 서버에서 토큰으로 교환하고, 고유 회원번호(`provider_user_id`)로 식별. HMAC 서명과 만료 시각을 담은 httpOnly 쿠키(30일) 사용 | 재로그인 시 닉네임과 보관함이 복원됩니다. 관리자 쿠키는 2시간 |
| 민감 정보는 어떻게 막았나? | 관리자 PIN은 서버에서만 비교, `provider_user_id`는 컬럼 단위 권한으로 공개 키 조회에서 제외, 비밀 키는 서버 전용 환경 변수로 분리 | 환경 변수 표의 노출 범위 열 |
| 데이터 정합성은? | 그룹 인원 제한(방장 포함 최대 3명)은 INSERT 트리거(`enforce_mood_group_limit`)로, 방장이 나갈 때의 승계는 참여 시각이 가장 빠른 멤버에게 넘기는 DB 함수(`transfer_group_host_on_leave`)로 처리. 좋아요는 행을 추가 · 삭제한 뒤 개수를 다시 세어 반영 | 읽고 더해 다시 쓰는 방식에서 동시에 누르면 좋아요가 누락되던 문제 |
| 외부 API 남용 · 장애는? | 감정 분석 호출은 IP당 분당 40회로 제한(서버 인스턴스별 메모리 방식). 연속 2회 실패하면 30초간 Beta로 전환. 키가 없으면 Moody 탭을 숨김 | 호출 제한이 엄격한 전역 제한이 아니라는 점은 한계에 명시 |
| 음원 소스를 바꿀 수 있나? | `MusicAdapter` 인터페이스 뒤에 iTunes 구현을 둠 | 어댑터만 교체하면 됩니다 |
| 개인정보는? | 기본 모드는 영상 미전송. 외부 전송은 동의 후 얼굴 크롭만 보내고 이미지는 저장하지 않음. 로그인 후 회원 ID는 주소창 대신 5분짜리 쿠키로 전달하고 읽은 직후 삭제 | 시스템 구조, Moody 모드 안전장치 |

## 시스템 구조

기본(Beta) 모드의 표정 인식은 전부 브라우저에서 끝납니다. Moody 모드에서만 얼굴 크롭이 서버 라우트를 거쳐 외부 모델로 전달되고, 결과 확률은 같은 스무딩·합산 단계로 들어갑니다. 브라우저는 Supabase 공개 키로 **조회만** 하고, 데이터 쓰기와 관리자 작업은 모두 서버 Route Handler가 서명된 세션 쿠키로 요청자를 확인한 뒤 서버 전용 키로 처리합니다.

```mermaid
flowchart TD
    subgraph Browser["브라우저"]
        Cam["웹캠 프레임"] --> FM["MediaPipe FaceMesh<br/>얼굴 위치 탐지"]
        FM --> Crop["얼굴 기준 정사각형 크롭<br/>224x224, ImageNet 정규화"]
        Crop -->|"Beta (기본)"| ORT["ONNX Runtime Web (WASM)<br/>MobileNetV3-Small"]
        ORT --> EMA["EMA 스무딩"]
        Quiz["보조 질문 3개"] --> Blend
        EMA --> Blend["캠 55 : 질문 45 합산"]
        Blend --> Mood["감정, Valence, Energy"]
        Mood --> Player["플레이어"]
    end

    subgraph Server["Vercel (Next.js Route Handlers)"]
        JevAPI["/api/jev-emotion<br/>키 보관 · IP당 분당 40회"]
        Search["/api/search-tracks"]
        Comment["/api/generate-comment"]
        OAuth["/api/v1/auth/kakao/callback<br/>/api/v1/auth/naver/callback"]
        Write["/api/playlists · /api/groups · /api/users<br/>세션 쿠키로 요청자 · 소유자 확인"]
        Admin["/api/admin/*<br/>관리자 쿠키 확인"]
    end

    Crop -->|"Moody (동의 시)<br/>320px JPEG, 1.5초"| JevAPI
    JevAPI -->|"얼굴 크롭"| Jev["TypeSafe Jev"]
    JevAPI -->|"7감정 확률"| EMA
    Mood --> Search
    Search --> iTunes["iTunes Search API"]
    Mood --> Comment
    OAuth -->|"service role"| DB[("Supabase PostgreSQL<br/>RLS: 공개 키는 조회만")]
    Player -->|"저장 · 좋아요 · 그룹"| Write
    Write -->|"service role"| DB
    Admin -->|"service role"| DB
    Player -.->|"조회 (anon)"| DB
```

## 표정 인식 모델

### 학습 설정

| 항목 | 내용 |
|---|---|
| 데이터셋 | Kaggle FER-2013 (48x48 얼굴 이미지, 7클래스) |
| 데이터 분할 | train 24,403 / val 4,306 / test 7,178. test는 학습에 쓰지 않고 최종 평가에만 사용 |
| 백본 | MobileNetV3-Small (ImageNet 사전학습) |
| 분류 헤드 | Linear(576→1024) → Hardswish → Dropout(0.2) → Linear(1024→7) |
| 전처리 | Resize(224) → ToTensor → ImageNet 정규화 |
| 손실 함수 | 클래스 가중 Cross-Entropy (역빈도 가중치, 상한 5.0) |
| 옵티마이저 | AdamW (lr 3e-4, weight decay 1e-4), CosineAnnealingLR |
| 학습 환경 | Google Colab T4, 10 epoch, 16분 33초 |
| 실험 기록 | Weights & Biases |

FER-2013은 클래스 편중이 큽니다. happy가 7,215장인 데 비해 disgust는 436장뿐이라, 역빈도 가중치를 그대로 쓰면 disgust 가중치가 9.41까지 올라갑니다. 손실이 한 클래스에 끌려가지 않도록 상한을 5.0으로 잘랐습니다.

### 결과

| 구분 | 정확도 |
|---|---|
| 검증 (val, best) | 66.44% |
| 테스트 (test) | 67.11% |

| 클래스 | F1 (val) |
|---|---|
| happy | 0.86 |
| surprise | 0.77 |
| disgust | 0.63 |
| neutral | 0.63 |
| angry | 0.57 |
| sad | 0.55 |
| fear | 0.50 |

happy와 surprise는 잘 구분하지만 fear, sad, angry, neutral처럼 표정 변화가 작은 부정 감정끼리는 자주 섞입니다. 마지막 epoch에서 학습 정확도는 78%까지 올랐는데 검증 정확도는 66% 근처에 머물러, 과적합이 시작되는 구간에서 학습을 끝냈습니다.

### 모델 파일

| 파일 | 크기 | 설명 |
|---|---|---|
| `best_model.pth` | 5.95 MiB | 검증 정확도 최고 시점의 PyTorch 체크포인트 |
| `emotion_mobilenetv3.onnx` | 6.11 MiB | ONNX 변환본 (opset 18). Softmax를 그래프에 포함 |
| `emotion_mobilenetv3_preprocessed.onnx` | 5.82 MiB | 그래프 최적화를 거친 FP32 모델. 현재 배포본 |
| `emotion_mobilenetv3_quant.onnx` | 1.56 MiB | 동적 양자화(QUInt8)본. 원본 대비 74.5% 축소 |

배포 모델의 입력은 `[1, 3, 224, 224]`, 출력은 `[1, 7]` 확률입니다. 저장소에는 배포본만 `public/model/`에 포함되어 있습니다.

## 브라우저 추론 파이프라인

| 단계 | 처리 | 구현 |
|---|---|---|
| 1. 얼굴 탐지 | FaceMesh 랜드마크 468개의 경계 상자를 약 700 ms마다 갱신 | `src/lib/cv/faceDetection.ts` |
| 2. 크롭 | 얼굴 상자의 1.25배 정사각형. 얼굴을 놓치면 직전 위치 유지 | `src/lib/cv/useWebcamEmotion.ts` |
| 3. 전처리 | 224x224 리사이즈, ImageNet mean/std 정규화, NCHW 텐서 변환 | `src/lib/cv/onnxInference.ts` |
| 4. 추론 | ONNX Runtime Web WASM 백엔드, 약 300 ms 간격으로 제한 | `src/lib/cv/onnxInference.ts` |
| 5. 스무딩 | 확률 분포에 EMA 적용 (α = 0.35) | `src/lib/cv/onnxInference.ts` |
| 6. 합산 | 보조 질문 결과와 확률 단위로 가중 합산 (캠 0.55, 질문 0.45) | `src/lib/cv/moodQuiz.ts` |
| 7. 지표 계산 | 확률 분포에서 Valence(-1~1), Energy(0~1) 산출 | `src/lib/cv/onnxInference.ts` |

모델을 불러오지 못하면 밝기와 움직임 기반의 간단한 휴리스틱으로 대체하고, 화면에 현재 모드와 오류 원문을 표시합니다.

Valence와 Energy는 감정 확률의 가중합입니다.

| 감정 | Valence 가중치 | Energy 가중치 |
|---|---|---|
| happy | +1.0 | 0.7 |
| surprise | +0.5 | 0.9 |
| neutral | 0.0 | 0.2 |
| disgust | -0.5 | 0.5 |
| fear | -0.6 | 0.6 |
| sad | -0.7 | 0.1 |
| angry | -0.8 | 0.9 |

### 추론 시간 측정

배포 사이트에서 받은 배포 모델(`emotion_mobilenetv3_preprocessed.onnx`)을 앱과 같은 WASM 실행 방식(스레드 1)으로 돌렸습니다. 워밍업 10회 뒤 100회 실행한 `session.run` 시간입니다.

| 구간 | 중앙값 | 평균 | p95 | 최대 |
|---|---|---|---|---|
| 모델 추론 1회 | 14.6 ms | 15.6 ms | 17.7 ms | 48.5 ms |
| 전처리 (캔버스 읽기 + 정규화, 224x224) | 2.0 ms | 2.2 ms | 2.5 ms | 9.8 ms |

- 추론 1회(약 15 ms)는 호출 간격(약 300 ms)의 5% 정도라, 간격 안에 충분히 끝납니다.
- 모델을 불러와 세션을 만드는 데는 약 374 ms가 걸렸고, 이는 첫 로딩 때 한 번만 듭니다.
- 출력 확률의 합이 1.0으로 나와, Softmax가 그래프에 포함돼 있다는 점도 다시 확인했습니다.
- 측정 환경: Windows 데스크톱, Chromium 기반 브라우저, 논리 코어 20개. 한 대에서만 쟀기 때문에 휴대폰이나 저사양 기기에서는 더 느릴 수 있고, 그 환경은 측정하지 않았습니다.
- 측정용 코드는 ONNX Runtime Web 1.29.0의 WASM 빌드를 CDN에서 불러왔고(앱이 쓰는 JSEP 빌드와 다름), 입력은 합성 이미지입니다. 얼굴 탐지(FaceMesh)와 화면 렌더링 시간은 포함하지 않았습니다.

### 학습과 서비스 입력 일치 점검

| 항목 | 학습 · 변환 | 서비스 |
|---|---|---|
| 입력 크기 | Resize(224) | 224x224 리사이즈 |
| 정규화 | ImageNet mean/std | ImageNet mean/std |
| 얼굴 범위 | FER-2013은 얼굴이 꽉 찬 이미지 | 얼굴 상자의 1.25배 정사각형 크롭 (처음 1.6배는 여백이 커서 오분류가 많았음) |
| 출력 | Softmax를 그래프에 포함해 변환 | 출력을 확률로 그대로 사용 (Softmax를 한 번 더 적용하면 분포가 평평해짐) |
| 입력 형태 | 학습 해상도 48x48 흑백 | 컬러 웹캠 크롭을 224x224로 리사이즈. 이 차이가 알려진 한계입니다 |

### 옵션 모델: Moody 모드 (TypeSafe Jev)

로컬 모델(FER-2013, MobileNetV3)은 무료이고 오프라인으로 동작하지만, 조명 변화와 sad·neutral 같은 미세 표정에 약합니다. 그래서 외부 판단 모델인 TypeSafe Jev를 **사용자가 선택하는 옵션**으로 추가했습니다. 기본값은 로컬 모델이고, 화면에서는 외부 업체명을 드러내지 않고 로컬 모델을 **Beta**, 외부 모델을 **Moody** 탭으로 표시합니다.

| 항목 | 처리 |
|---|---|
| 입력 | Beta와 같은 1.25배 얼굴 크롭을 320x320 JPEG로 전송 (Jev는 280px 미만 이미지를 거절) |
| 주기 | 약 1.5초 간격, 응답 대기 중에는 새 요청을 보내지 않음 |
| 키 관리 | `TYPESAFE_API_KEY`는 서버 라우트 `/api/jev-emotion`에서만 사용. 브라우저는 TypeSafe를 직접 호출하지 않음 |
| 출력 | 7감정 확률(로컬 모델과 같은 순서) → 같은 EMA, 보조 질문 합산, Valence/Energy 계산을 그대로 사용 |
| 폴백 | 연속 2회 실패(429, 502, 타임아웃)하면 30초 동안 Beta로 전환 후 재시도. 서버에 키가 없으면 Moody 탭을 숨김 |
| 안전장치 | 엔진 전환 시 EMA 초기화, IP당 분당 40회 호출 제한, 첫 사용 시 외부 전송 동의, 이미지 미저장, 업스트림 응답 본문 미노출 |
| 비용 · 지연 | 320px 크롭 1장 약 800 토큰(호출 1회 약 0.05원). 응답은 로컬 테스트 약 200 ms, 배포 환경 약 460 ms |

### 비교 실험: Beta vs Moody

Moody 모드를 붙이기 전에 "조명이 나쁠 때 정말 덜 흔들리는가"를 먼저 확인했습니다.

**방법**

- 감정별 표정 사진 7장(face-api.js 오픈소스 예제, 감정당 1명)을 조명 조건 5가지로 변형해 35장을 만들었습니다.
- 앱과 같은 방식으로 얼굴을 1.25배 정사각형으로 크롭해 두 모델에 **같은 이미지**를 넣었습니다. 조명 변형에는 원본에서 찾은 크롭 위치를 그대로 써서, 얼굴 검출 차이 없이 모델 차이만 보이게 했습니다.
- 로컬 모델은 앱과 같은 전처리(224px, ImageNet 정규화, Softmax 포함 출력)로 실행했습니다.

| 조건 | 만든 방법 | 흉내 낸 상황 |
|---|---|---|
| original | 원본 | 기준 |
| dark | 밝기 35% + 약한 블러 | 어두운 방 |
| backlight | 얼굴 쪽은 40%, 가장자리는 160% 밝기 | 창문을 등진 역광 |
| lowcontrast | 대비 45% | 뿌연 화면, 형광등 |
| fer48 | 48px 흑백으로 줄였다가 다시 확대 | FER-2013 학습 데이터 형태 |

**조건별 결과**

| 조건 | Beta 정답 | Beta 정답 평균확률 | Moody 정답 | Moody 정답 평균확률 |
|---|---|---|---|---|
| original | 3/7 | 42.0% | 5/7 | 74.4% |
| dark | 4/7 | 48.7% | 5/7 | 75.7% |
| backlight | 3/7 | 40.0% | 5/7 | 74.4% |
| lowcontrast | 3/7 | 42.2% | 5/7 | 73.6% |
| fer48 | 4/7 | 52.7% | 5/7 | 53.0% |
| **합계** | **17/35** | | **25/35** | |

**감정별 결과 (5개 조건 합계)**

| 감정 | Beta | Moody |
|---|---|---|
| angry | 5/5 | 5/5 |
| happy | 5/5 | 5/5 |
| surprise | 5/5 | 5/5 |
| neutral | 0/5 | 5/5 |
| sad | 0/5 (모두 fear로 예측) | 5/5 |
| fear | 2/5 | 0/5 (모두 surprise로 예측) |
| disgust | 0/5 | 0/5 (sad로 예측) |

**조명만 바꿨을 때의 예측 (original, dark, backlight, lowcontrast)**

| 얼굴 | Beta 예측 | Moody 예측 |
|---|---|---|
| neutral | fear, angry, angry, happy | neutral × 4 |
| fear | sad, fear, sad, angry | surprise × 4 |
| disgust | happy, neutral, neutral, neutral | sad × 4 |
| sad | fear × 4 | sad × 4 |

**해석**

- Moody는 조명 4조건에서 정답 수와 확률이 사실상 같았고, 틀릴 때도 **항상 같은 답으로** 틀렸습니다. 오류의 원인이 조명이 아니라 fear↔surprise처럼 사람도 헷갈리는 표정 조합이라는 뜻입니다.
- Beta는 같은 neutral 얼굴을 조명에 따라 fear, angry, happy로 바꿔 봤습니다. sad를 fear로 보는 약점은 위 F1 결과와도 일치합니다.
- 48px 흑백 입력에서는 Beta가 가장 잘했고 Moody의 확신도는 크게 떨어졌습니다. 학습 데이터와 같은 형태라 Beta에 유리한 조건이며, 그래서 Moody에는 320px 크롭을 보냅니다.
- 두 모델의 강점이 달라 기본은 Beta, 필요할 때 Moody를 고르는 **옵션 구조**로 결정했습니다.
- 배포 후 실제 웹캠에서도 같은 무표정을 Beta는 fear로, Moody는 neutral로 인식하는 것을 확인했습니다(1명 관찰).

**한계**

- 서로 다른 얼굴이 7명(감정당 1명)뿐이라 35장은 독립 표본이 아니며, 정답 수를 일반적인 정확도로 해석할 수 없습니다. 이 실험에서 말할 수 있는 것은 "같은 얼굴에서 조명만 바꿨을 때 Moody의 결과는 그대로였고 Beta는 흔들렸다"까지입니다.
- 연출된 과장 표정이고, 조명은 합성 변형이라 실제 저조도 노이즈를 반영하지 못합니다. 안경 조건도 없습니다.
- 실험의 얼굴 검출은 FaceMesh 대신 OpenCV 검출기로 근사했습니다.
- Jev의 이미지 입력은 TypeSafe 문서상 실험 기능이라 버전에 따라 결과가 달라질 수 있습니다.

비교에 쓴 호출 스크립트는 `scripts/jev-ping.mjs`(연결 확인), `scripts/jev-image.mjs`(이미지 폴더 일괄 평가, 조건별·정답별 집계)입니다. 테스트 사진은 저작권 문제로 저장소에 포함하지 않았습니다.

## 문제 해결 기록: 표정 인식 · 모델 · 추론

| 증상 | 원인 | 해결 |
|---|---|---|
| 웃어도 neutral이나 sad로 분류됨 | ONNX 그래프에 Softmax가 이미 있는데 앱에서 한 번 더 적용해 분포가 평평해짐 | 모델 출력을 확률로 그대로 쓰는 경로를 분리 |
| 앉은 위치에 따라 결과가 크게 흔들림 | 화면 중앙을 고정 비율로 잘라 얼굴이 벗어나거나 배경이 섞임 | FaceMesh로 얼굴 위치를 찾아 그 기준으로 크롭 |
| 얼굴을 잡아도 오분류가 많음 | 학습 데이터는 얼굴이 꽉 찬 이미지인데 크롭 여백을 1.6배로 둠 | 학습 노트북의 전처리를 확인하고 1.25배로 축소 |
| 모델이 계속 로딩 중에 머무름 | 멀티스레드 WASM은 SharedArrayBuffer가 필요한데 COOP/COEP 헤더가 없음 | 스레드 수를 1로 고정하고 25초 타임아웃 추가 |
| `no available backend found` 오류 | 실제로 로드된 런타임(JSEP 빌드)과 주입한 wasm 바이너리의 빌드가 다름 | 런타임과 같은 빌드의 wasm을 직접 fetch해 주입 |
| `import { FaceMesh }`가 undefined | npm 번들이 export 없이 전역 변수만 설정하는 스크립트 | 스크립트 태그로 로드한 뒤 `window.FaceMesh`에서 읽음 |
| 배포 환경에서 wasm 파일 404 | `.gitignore`의 `model/` 규칙이 `public/model/`까지 제외 | 규칙을 `/model/`로 좁혀 루트 폴더만 제외 |
| 휴대폰에서 얼굴이 확대돼 보임 | 미리보기가 16:9 가로 상자에 `object-cover`라, 휴대폰 세로 영상은 세로 방향으로 약 42%만 보임. 640x480 요청 시 일부 기기는 센서 중앙을 잘라 화각도 좁아짐 | 미리보기 상자를 실제 영상 비율에 맞추고, 1280x720 요청과 지원 기기 최소 줌 적용. 너무 가까우면 거리 안내 표시 |
| 무표정이 조명에 따라 fear · angry로 분류됨 | 저해상도 흑백 데이터로 학습한 로컬 모델이 조명 변화와 미세 표정에 약함 | 비교 실험으로 확인한 뒤, 조명 변화에 강한 외부 모델을 사용자가 고르는 Moody 모드로 추가 |
| 외부 모델이 224px 크롭을 거절 | Jev는 가로·세로 280px 미만 이미지를 받지 않음 | 같은 크롭을 Moody용으로는 320px로 따로 만들어 전송 |
| 배포 직후 Moody 모드가 바로 연결 불가로 전환 | Vercel 환경 변수의 키 값이 잘못 입력됨. 탭 노출은 키 존재 여부만 확인해 탭은 보였음 | 서버가 업스트림 상태 코드(401)를 응답에 남기도록 해 둔 덕분에 Network 탭에서 바로 원인 확인. 키를 다시 입력하고 재배포 |

## 주요 기능

| 기능 | 설명 |
|---|---|
| 표정 기반 추천 | 카메라 프레임에서 얼굴을 찾아 7가지 감정으로 분류하고, 그 결과로 곡을 검색해 플레이리스트를 만듭니다. |
| 3곡 단위 재탐지 | 표정이 바뀔 때마다 곡을 갈아 끼우지 않고, 3곡을 다 들은 시점의 표정으로만 다음 추천을 갱신합니다. |
| 아티스트 다채율 믹스 | 특정 가수의 곡이 도배되지 않도록 가수당 최대 1곡 제한 필터를 적용하여 다채로운 6명의 아티스트 곡으로 플레이리스트를 구성합니다. |
| 보조 질문 | 캠만으로 판단하기 어려운 경우를 위해 객관식 질문 3개의 답을 캠 결과와 55:45로 합산합니다. |
| 분석 모델 선택 (Beta / Moody) | 기본은 브라우저 안에서 도는 Beta 모델입니다. 사용자가 외부 전송에 동의하면 Moody 모드로 전환해 조명 변화에 강한 외부 판단 모델로 분석하고, 연결이 불안정하면 자동으로 Beta로 돌아갑니다. |
| 모바일 카메라 대응 | 미리보기를 실제 영상 비율(세로/가로)에 맞추고, 지원 기기에서는 가장 넓은 화각을 사용하며, 얼굴이 너무 가까우면 거리 안내를 띄웁니다. |
| 음원 검색 & 실시간 차트 | iTunes 30초 미리듣기 기반 검색, 한글 초성 검색(예: `ㄴㅈㅅ`), 실시간 인기 음원 랭킹 TOP 10 보기를 지원합니다. |
| 내 플레이리스트 · 둘러보기 | 플레이리스트 저장, 공개 여부 설정, 좋아요·스크랩 수 기준 정렬을 지원합니다. |
| 그룹 룸 | 초대 코드나 링크로 참여해 함께 곡을 담는 공용 플레이리스트입니다. 방장이 나가면 방장이 자동 승계되고, 탈퇴할 때 내가 담은 곡을 남길지 함께 뺄지 고를 수 있습니다. 마지막 멤버가 나가면 방이 삭제되며, 이 경우 먼저 안내합니다. |
| 소셜 로그인 & 세션 복원 | 카카오·네이버 로그인 인가 코드를 서버에서 토큰으로 교환해 고유 회원번호로 식별하며, 재로그인 시 닉네임과 내 보관함이 자동 복원됩니다. |
| 관리자 | 신고 처리, 닉네임·플레이리스트 제목 변경 요청 기능이 있는 관리자 페이지입니다. |

## 음악 추천 방식

| 단계 | 처리 |
|---|---|
| 1. 키워드 풀 | 감정마다 아티스트 키워드 풀을 두고, 가입할 때 고른 취향 키워드가 있으면 섞습니다 |
| 2. 동시 검색 | 여러 가수 · 장르를 동시에 검색합니다. 한국 스토어에서 먼저 찾고, 결과가 없을 때만 글로벌 스토어로 넘어갑니다 |
| 3. 중복 제거 | 가수당 최대 1곡만 남깁니다 |
| 4. 구성 | 남은 곡을 섞어 6곡으로 만듭니다 |
| 5. 갱신 | 표정이 바뀔 때마다 갈아 끼우지 않고, 3곡을 다 들은 시점의 표정으로만 다음 추천을 갱신합니다 |

음원 소스는 `MusicAdapter` 인터페이스 뒤에 두어, iTunes 외의 소스로 바꿀 때 어댑터만 교체하면 되도록 했습니다.

<details>
<summary>감정별 아티스트 키워드 예시</summary>

| 감정 | 아티스트 키워드 예시 |
|---|---|
| happy | NewJeans, AKMU, 아이유, 에스파, IVE |
| sad | 성시경, 폴킴, 박효신, 태연, DAY6 |
| angry | 윤도현, 국카스텐, 자우림, SEVENTEEN |
| neutral | 잔나비, 데이식스, 이무진, 검정치마, Zion.T |
| surprise | NMIXX, LE SSERAFIM, RIIZE, STAYC |

</details>

## 서비스 · 보안 설계

### 인증 · 권한 흐름

| 단계 | 처리 |
|---|---|
| 1. 로그인 | 카카오 · 네이버 로그인 후 인가 코드가 `/api/v1/auth/kakao/callback` 또는 `/api/v1/auth/naver/callback`으로 전달됩니다 |
| 2. 회원 식별 | 서버가 인가 코드를 토큰으로 교환하고, 고유 회원번호(`provider_user_id`)로 사용자를 식별합니다 |
| 3. 세션 발급 | HMAC 서명과 만료 시각을 담은 httpOnly 세션 쿠키(30일)를 발급합니다. 앱이 프로필을 읽을 수 있도록 5분짜리 쿠키(`mood_oauth_profile_id`)를 함께 내리고, 읽은 직후 삭제합니다 |
| 4. 쓰기 요청 | 서버가 쿠키의 서명과 만료를 검증하고, 소유자 또는 그룹 멤버인지 확인한 뒤 서버 전용 키로 DB에 씁니다 |
| 5. 관리자 | `/api/admin/verify-pin`이 PIN을 서버에서 비교하고 관리자 쿠키(2시간)를 발급합니다. `/api/admin/*`는 이 쿠키를 확인합니다 |

### 배포 · 운영

| 항목 | 내용 |
|---|---|
| 호스팅 | Vercel. 서버 코드는 Next.js Route Handlers |
| 비밀 값 | 서버 전용 키는 Vercel 환경 변수로 관리하고, 저장소에는 값이 없는 `.env.example`만 포함합니다 |
| 모델 파일 | `public/model/`에서 정적으로 제공합니다. 캐시 헤더가 1일(+7일 stale-while-revalidate)이라, 모델을 교체할 때는 파일명을 바꿔 이전 모델이 캐시에서 쓰이지 않게 해야 합니다 |
| 장애 추적 | 서버가 업스트림 상태 코드를 응답에 남겨, 배포 직후 키 입력 오류(401)를 브라우저 Network 탭에서 바로 찾았습니다 |

### 문제 해결 기록: 서비스 · 보안

| 증상 | 원인 | 해결 |
|---|---|---|
| 카카오 로그인 KOE205 | Supabase 카카오 연동이 비즈 앱 심사가 필요한 이메일 항목을 항상 요청 | 인가 요청을 직접 구성해 닉네임·프로필 사진만 요청 |
| 로그아웃 후 재로그인 시 닉네임 창 다시 뜸 | 서버 단 인가 코드 토큰 교환 및 회원 고유 번호 식별 부재 | 서버 Callback API에서 토큰 교환 후 `provider_user_id`로 DB 세션 자동 복원 |
| 로그인 후 주소창에 회원 ID가 남음 | OAuth 콜백이 `profile_id`를 URL 쿼리로 넘겨 주소창과 방문 기록에 남음 | 5분 만료 쿠키(`mood_oauth_profile_id`, `SameSite=Lax`)로 넘기고, 앱이 읽은 직후 바로 삭제 |
| 특정 1개 가수의 곡으로 플레이리스트 도배됨 | 검색 키워드 1개에서 6곡을 한꺼번에 가져옴 | 아티스트당 최대 1곡 제한 필터(`artistCountMap < 1`)로 다채율 보장 |
| 탭을 옮기면 음악이 끊김 | 조건부 렌더링으로 `<audio>`가 언마운트됨 | 플레이어를 항상 마운트해 두고 CSS로만 숨김 |
| 동시에 누르면 좋아요 수가 누락됨 | 값을 읽어 1을 더해 다시 쓰는 구조 | 좋아요 행을 추가·삭제한 뒤 행 개수를 다시 세어 반영 |
| 관리자 PIN이 클라이언트 번들에 노출됨 | `NEXT_PUBLIC_` 환경 변수를 클라이언트에서 비교 | 서버 Route Handler에서만 비교하고 결과만 반환 |
| 누구나 다른 사람의 데이터를 수정 · 삭제할 수 있었음 | 브라우저가 공개 키로 DB에 직접 쓰고, 요청자도 브라우저가 보낸 회원 ID로 판단. RLS 정책도 전부 허용 | 쓰기 · 관리자 작업을 서버 Route Handler로 이전. HMAC 서명 · 만료 시각을 담은 httpOnly 세션 쿠키로 요청자를 확인하고 서버에서 소유자를 비교. RLS는 공개 키에 조회만 허용 |
| 공개 키로 소셜 회원번호를 조회할 수 있었음 | `mood_profiles`의 모든 컬럼에 조회 권한이 열려 있음 | 컬럼 단위 권한으로 `provider_user_id`를 공개 키 조회에서 제외 |
| 틀린 초대 코드로 다른 사람의 그룹에 참여됨 | 초대 코드로 그룹을 못 찾으면 "가장 최근에 만든 그룹"으로 대체해 참여시켰고, 방장 본인이나 이미 참여 중인 사용자 검사도 없었음 | 대체 로직을 삭제하고 못 찾으면 404를 응답. 코드 문자 검증, 방장 · 중복 참여 차단(409), 정원 초과 시 `group_full`(409) 처리. 초대 미리보기의 같은 대체 로직도 삭제 |
| 그룹 룸 탈퇴 시 "내가 담은 곡" 선택창이 뜨지 않고 그대로 탈퇴됨 | 곡을 담을 때 담은 사람을 기록하지 않아 화면이 내 곡을 알 수 없었음. 탈퇴 시 곡 정리 코드도 방을 구분하지 않고 내 기록 전체를 대상으로 했고, 존재하지 않는 컬럼을 참조하고 있었음 | 방 생성과 곡 추가 때 서버가 세션의 회원 ID로 담은 사람을 기록하고, 조회에 포함해 화면에 전달. 탈퇴 정리는 해당 방의 곡만 대상으로 한정하고 잘못된 컬럼 참조는 삭제. 혼자 남은 방장에게는 선택지 대신 방 삭제 안내를 표시. 새 방에서 직접 확인함 |

## 기술 스택

| 구분 | 사용 기술 |
|---|---|
| 모델 학습 | PyTorch, torchvision, Weights & Biases, Google Colab |
| 모델 변환 | ONNX (opset 18), ONNX Runtime 양자화 도구 |
| 브라우저 추론 | onnxruntime-web 1.29 (WASM), MediaPipe FaceMesh |
| 프론트엔드 | Next.js 14 (App Router), React 18, TypeScript 5 |
| 스타일 | Tailwind CSS, Framer Motion, Lucide Icons |
| 데이터 | Supabase (PostgreSQL, Realtime) |
| 외부 API | iTunes Search API, Kakao·Naver OAuth, TypeSafe Jev (Moody 모드, 이미지 기반 감정 판단) |
| 배포 | Vercel |

## 서버 API

| 경로 | 메서드 | 역할 |
|---|---|---|
| `/api/search-tracks` | GET | iTunes 검색 프록시. 초성 검색 처리, `limit`을 1~25로 제한 |
| `/api/generate-comment` | POST | 감정과 닉네임으로 플레이리스트 코멘트 생성 |
| `/api/jev-emotion` | GET · POST | GET은 Moody 모드 사용 가능 여부(키 설정) 확인, POST는 얼굴 크롭을 TypeSafe Jev로 보내 7감정 확률 반환 (IP당 분당 40회 제한) |
| `/api/v1/auth/kakao/callback` | GET | 카카오 인가 코드 토큰 교환, 회원 식별 후 서명된 httpOnly 세션 쿠키(30일) 발급 |
| `/api/v1/auth/naver/callback` | GET | 네이버 인가 코드 토큰 교환, 회원 식별 후 서명된 httpOnly 세션 쿠키(30일) 발급 |
| `/api/v1/auth/logout` | POST | 인증 쿠키 삭제 |
| `/api/playlists` · `/api/playlists/[id]` | POST · PATCH · DELETE | 플레이리스트 생성 · 수정 · 삭제 (소유자 확인) |
| `/api/playlists/[id]/tracks` | POST · DELETE | 곡 추가 · 삭제 (소유자 또는 그룹 멤버 확인) |
| `/api/playlists/[id]/like` · `save` · `report` | POST | 좋아요 · 보관함 담기 · 신고 |
| `/api/groups/invite-code` · `join` · `leave` | POST | 그룹 생성 · 참여 · 탈퇴. 참여 시 코드 검증, 방장 · 중복 참여 · 정원 초과를 구분해 응답. 탈퇴 시 내가 담은 곡 처리 선택은 그 방의 곡만 대상으로 하고, 남은 멤버가 없으면 방 삭제, 방장이 나가면 자동 승계 |
| `/api/users/profile` | POST | 본인 닉네임 · 취향 키워드 수정 |
| `/api/admin/verify-pin` | POST | 관리자 PIN 확인 후 서명된 관리자 쿠키(2시간) 발급 |
| `/api/admin/*` | GET · POST · DELETE | 회원 · 신고 관리, 경고, 좋아요 초기화 (관리자 쿠키 확인) |

## 데이터베이스

| 테이블 | 역할 |
|---|---|
| `mood_profiles` | 사용자 프로필, 로그인 방식, 고유 회원번호(`provider_user_id`), 취향 키워드, 닉네임 상태 |
| `mood_playlists` | 플레이리스트 (감정 태그, 공개 여부, 좋아요·스크랩 수) |
| `mood_playlist_tracks` | 플레이리스트에 담긴 곡과 순서 |
| `mood_track_contributors` | 곡별로 누가 담았는지 기록. 방을 만들 때와 곡을 추가할 때 서버가 세션의 회원 ID로 남기며, 탈퇴 시 "내 곡도 같이 빼고 나가기"의 대상을 가리는 데 씁니다 |
| `mood_groups` | 그룹 룸, 초대 코드, 방장 |
| `mood_group_members` | 그룹 멤버와 참여 시각 |
| `mood_user_saved_playlists` | 내 플레이리스트에 저장한 목록 |
| `mood_playlist_likes` | 좋아요 |
| `mood_playlist_reports` | 신고 내역과 처리 상태 |

그룹 인원 제한(방장 포함 최대 3명)은 INSERT 트리거(`enforce_mood_group_limit`)로, 방장이 나갈 때의 승계는 참여 시각이 가장 빠른 멤버에게 넘기는 DB 함수(`transfer_group_host_on_leave`)로 처리합니다. 정원이 차면 트리거가 예외를 던지고, 서버는 이를 `group_full`(409)로 응답합니다. 트리거 동작은 변경을 롤백하는 SQL 테스트로 확인했습니다.

9개 테이블 모두 RLS가 켜져 있고, 공개 키에는 조회 정책만 있습니다. 신고 내역(`mood_playlist_reports`)은 공개 키 정책이 없어 조회도 할 수 없고, `mood_profiles`의 `provider_user_id` 등 민감 컬럼은 컬럼 단위 권한으로 공개 키 조회에서 제외했습니다.

## 프로젝트 구조

```text
Moody
├── public/
│   └── model/                  배포용 ONNX 모델과 ONNX Runtime WASM
├── scripts/                    Moody 모드(TypeSafe Jev) 연결 확인 · 이미지 비교 스크립트
└── src/
    ├── app/                    Next.js App Router
    │   ├── page.tsx            메인 (홈, 둘러보기, 내 플레이리스트, 그룹)
    │   ├── admin/              관리자 페이지
    │   ├── group/[code]/       그룹 초대 링크
    │   └── api/                Route Handlers (검색, 코멘트, OAuth, 쓰기 · 관리자 API, 감정 분석 프록시)
    ├── components/
    │   ├── cam/                웹캠 뷰파인더와 보조 질문 (ViewfinderModal)
    │   ├── turntable/          턴테이블 플레이어 (RetroTurntable)
    │   ├── explore/            둘러보기 (ExploreView)
    │   ├── library/            내 플레이리스트 (LibraryView)
    │   ├── group/              그룹 룸 (GroupRoomView)
    │   ├── artist/             아티스트 음원 모달 (ArtistHeaderModal)
    │   ├── search/             음원 검색 모달 (DraggableSearchModal)
    │   ├── auth/               로그인, 닉네임·취향 설정
    │   └── common/             공용 모달, 신고, 로딩 표시
    ├── context/                전역 로딩 상태 (LoadingContext)
    └── lib/
        ├── cv/                 얼굴 탐지, ONNX 추론, Beta/Moody 엔진 전환, 감정 합산
        ├── music/              iTunes 어댑터, 초성 검색, 인기 아티스트 데이터
        ├── auth/               로그인 처리
        └── supabase/services/  playlist, group, user, admin 서비스
```

## 시작하기

Node.js 18.17 이상이 필요합니다. (Next.js 14 요구 사항)

### 1. 클론과 의존성 설치

```bash
git clone https://github.com/KIMRAHUI/Moody.git
cd Moody
npm install
```

### 2. 환경 변수 설정

`.env.example`을 복사해 `.env.local`을 만들고 값을 채웁니다.

```bash
cp .env.example .env.local
```

| 환경 변수 | 용도 | 노출 범위 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase 프로젝트 URL | 클라이언트 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase 공개 키 | 클라이언트 |
| `NEXT_PUBLIC_KAKAO_CLIENT_ID` | 카카오 REST API 키 | 클라이언트 |
| `NEXT_PUBLIC_NAVER_CLIENT_ID` | 네이버 Client ID | 클라이언트 |
| `NAVER_CLIENT_SECRET` | 네이버 Client Secret | 서버 전용 |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase 서버 전용 키 (RLS 우회, 쓰기 작업용) | 서버 전용 |
| `SESSION_SECRET` | 세션 · 관리자 쿠키 서명 키 (32자 이상) | 서버 전용 |
| `ADMIN_PIN` | 관리자 페이지 PIN | 서버 전용 |
| `LLM_API_KEY` | 코멘트 생성용 LLM 키 (선택) | 서버 전용 |
| `TYPESAFE_API_KEY` | 외부 모델(TypeSafe Jev)용 키 (선택, 없으면 Moody 탭이 숨겨지고 Beta만 사용) | 서버 전용 |

### 3. 개발 서버 실행

```bash
npm run dev
```

브라우저에서 `http://localhost:3000`으로 접속합니다. 카메라를 쓰려면 카메라 권한을 허용해야 합니다.

Moody 모드 연결을 따로 확인하려면 `.env.local`에 `TYPESAFE_API_KEY`를 넣고 아래를 실행합니다(Node.js 20.6 이상).

```bash
node --env-file=.env.local scripts/jev-ping.mjs                 # 텍스트 한 문장으로 연결 확인
node --env-file=.env.local scripts/jev-image.mjs <이미지 폴더>   # 파일명 규칙: <정답감정>__<조건>.jpg
```

## 한계와 다음 단계

**모델**

- 정확도 67.11%는 FER-2013에서 흔히 보고되는 60%대 후반 수준입니다. 저해상도 흑백 데이터로 학습해 실제 컬러 웹캠 환경과 차이가 있고, fear·sad·angry가 상대적으로 약합니다. 웹캠 이미지 추가, 데이터 증강, 혼동 행렬 기반 재학습으로 개선할 계획입니다.
- 양자화 모델(1.56 MiB)은 이미 만들어 두었고, 현재 배포는 FP32 모델입니다. 브라우저에서 정확도 차이를 확인한 뒤 교체할 계획입니다.
- 얼굴이 검출되지 않아도 직전 크롭 위치로 추론을 이어 가고, 확률이 낮은 결과를 걸러 내는 신뢰도 임계값이 없습니다. 얼굴 유무 확인과 신뢰도 임계값 도입이 다음 과제입니다.
- 추론 시간은 데스크톱 한 대에서만 측정했습니다. 휴대폰 등 다른 기기와 얼굴 탐지까지 합친 전체 지연은 측정하지 않았습니다.

**Moody 모드**

- 외부 서비스에 의존하는 옵션이며, 기본값은 외부 의존이 없는 Beta입니다. 이미지 입력이 공급자 문서상 실험 기능이고, 호출 제한은 서버 인스턴스별 메모리 방식이라 엄격한 전역 제한이 아닙니다.
- 비교 실험은 얼굴 7명 규모입니다. 직접 촬영한 웹캠 이미지(여러 사람, 안경, 실제 저조도)로 다시 검증할 계획입니다.

**서비스**

- 로그인은 카카오 · 네이버를 지원합니다. 게스트 모드는 DB에 저장되지 않는 임시 계정으로 설계해, 플레이리스트 저장 · 좋아요는 로그인 후 사용할 수 있습니다.
- 인원 제한 트리거는 멤버 수를 센 뒤 추가하는 방식이라, 두 사람이 정확히 동시에 참여하면 이론상 정원을 넘길 수 있습니다(재현해 보지는 않았습니다).
- 담은 사람 기록은 이 기능을 고친 이후에 담은 곡부터 남습니다. 그 전에 담은 곡은 기록이 없어 탈퇴 시 "내가 담은 곡" 선택 대상에 포함되지 않습니다.
- 플레이리스트 코멘트는 현재 감정별 템플릿 문장으로 제공합니다. CV가 추론한 감정 수치를 LLM 프롬프트로 넘겨 문장을 생성하는 연동은 인터페이스를 준비해 두었고, 아직 연결하지 않았습니다.

## 라이선스

© 2026 Moody. All rights reserved.
