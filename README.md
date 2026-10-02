# Moody (무디) 🎵

> **웹캠 실시간 표정 감지 AI 감성 음원 추천 턴테이블 플랫폼**

Moody는 사용자의 실시간 표정을 컴퓨터 비전(MobileNetV3 + ONNX Runtime Web)으로 분석하여 현재 감정(Happy, Sad, Angry, Neutral, Surprise, Fear, Disgust)에 부합하는 K-Pop 및 다양한 음원을 추천해 주는 레트로 감성의 웹 어플리케이션입니다.

---

## 🌟 주요 기능

- **📷 실시간 표정 감지 & 감정 분석**: MediaPipe FaceMesh로 얼굴을 추적하고, ONNX Runtime Web 기반 경량화 MobileNetV3 모델을 웹 브라우저 상에서 직접 실행하여 사용자의 표정을 실시간 분류합니다.
- **📻 레트로 턴테이블 플레이어**: LP판 애니메이션, 이퀄라이저, 셔플/반복 재생, 시각적 음원 재생 제어 기능을 제공합니다.
- **👥 그룹 룸 & 음원 공유**: 소셜 로그인 사용자는 초대 링크 또는 초대 코드를 통해 그룹 룸에 참여하고 내 플레이리스트를 공유할 수 있습니다.
- **🔐 소셜 로그인 & PIN 간이 인증**: 카카오 및 네이버 직접 OAuth 연동과 4자리 PIN 패스코드 간이 인증을 지원합니다.
- **📚 보관함 & 둘러보기**: 키워드 기반 음원 탐색과 내 보관함 저장 기능을 지원합니다.

---

## 🛠 기술 스택

| 구분 | 기술 스택 |
|---|---|
| **Frontend Framework** | Next.js 14 (App Router), React 18, TypeScript |
| **Styling** | Tailwind CSS, Framer Motion, Lucide Icons |
| **AI / Computer Vision** | ONNX Runtime Web, MediaPipe FaceMesh, MobileNetV3 |
| **Backend & Database** | Supabase (Database, Auth) |
| **Audio Source** | iTunes Search API Adapter |

---

## 📂 프로젝트 구조

```text
Moody
├── public/
│   └── model/              # ONNX 모델 파일 및 WASM 추론 엔진
├── src/
│   ├── app/                # Next.js App Router (페이지 및 API 엔드포인트)
│   ├── components/         # 모듈화된 UI 컴포넌트
│   │   ├── artist/         # 아티스트 음원 모달 컴포넌트 (ArtistHeaderModal)
│   │   ├── group/          # 그룹 룸 컴포넌트 (GroupRoomView)
│   │   ├── turntable/      # 레트로 턴테이블 컴포넌트 (RetroTurntable)
│   │   ├── explore/        # 둘러보기 컴포넌트 (ExploreView)
│   │   └── library/        # 내 보관함 컴포넌트 (LibraryView)
│   ├── lib/
│   │   ├── cv/             # 웹캠 표정 감지 및 ONNX 모델 추론 로직
│   │   ├── music/          # iTunes 음악 어댑터 및 아티스트 데이터
│   │   └── supabase/       # 도메인별 분리된 서비스 (playlist, group, user, admin)
│   └── context/            # 전역 상태 관리 Context (LoadingContext)
```

---

## 🚀 시작하기

### 1. 프로젝트 클론 및 의존성 설치

```bash
git clone https://github.com/KIMRAHUI/Moody.git
cd Moody
npm install
```

### 2. 환경 변수 설정

`.env.example` 파일을 복사하여 `.env.local` 파일을 생성하고 설정 값을 입력합니다.

```bash
cp .env.example .env.local
```

```env
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
NEXT_PUBLIC_KAKAO_CLIENT_ID=your_kakao_client_id
NEXT_PUBLIC_NAVER_CLIENT_ID=your_naver_client_id
ADMIN_PIN=your_admin_pin
LLM_API_KEY=your_llm_api_key
```

### 3. 개발 서버 실행

```bash
npm run dev
```

브라우저에서 `http://localhost:3000`에 접속합니다.

---

## 📄 라이선스

© 2026 Moody. All rights reserved.
