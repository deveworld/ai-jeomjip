# 🔮 AI 점집 — 디지털 도사

> 2026 SW·AI 체험전 부스용 인터랙티브 웹앱. 카메라 앞에 서면 도사가 그대의 얼굴을 보고 운명을 풀어드립니다.

**라이브:** https://ai-jeomjip.worldsw.workers.dev

| 화면 | 흐름 |
|---|---|
| `idle` | 시작 버튼 |
| `mirror` | 카메라 + 얼굴 분석 패널 + 3 모드 카드 (왼/위/오른) |
| `birth` | (필요 시) 생년월일 스피너 |
| `aim` | 정면 응시 0.7초 → 자동 촬영 |
| `loading` | 도사가 점치는 중 (FakeReadout) |
| `result` | 크롭된 얼굴 사진 + 한지 두루마리 + 붓글씨 타이핑 + 인쇄 |

---

## 무엇을 하나

세 가지 점이 있어요:

| 모드 | 입력 | 도사가 봐주는 것 |
|---|---|---|
| 🧧 관상 | 사진만 | 얼굴(이마/코/입꼬리/대칭 등)에서 본 **성격** |
| ✨ 별자리 | 사진 + 생년월일 | 별자리에 깃든 **오늘의 운세** |
| 🪔 사주 | 사진 + 생년월일 (+ 생시) | 사주에 깃든 **운명의 큰 결** |

도사 톤은 "외모 평가 금지·차별 금지·무조건 길운·옛 도사 말투" 가드레일이 잡힘 (`app/lib/modes.ts`의 `SYSTEM_PROMPT`).

## 부스 특화 UX

- **시선 제스처 메뉴** — 머리 1.5초 응시로 모드 선택 (왼쪽=관상, 위=별자리, 오른쪽=사주)
- **정면 응시 트리거** — 머리 돌린 채로 안 찍히게, 모드 선택 후 정면 0.7초 유지하면 자동 캡처
- **3D 머리 자세 측정** — MediaPipe `facialTransformationMatrixes` 의 4×4 변환행렬에서 실제 yaw/pitch 추출 (위치 무관)
- **다인원 락온** — `numFaces: 5` 검출 후 **바운딩박스 가장 큰(=가까운)** 얼굴만 락온. 뒤에 친구 있어도 안 흔들림
- **얼굴 메트릭 → LLM** — 6개 정규화 비율(얼굴 형태/이마/입/코/눈간격/대칭)을 자연어로 변환해 Gemini에 같이 전송 → 관상 풀이가 더 구체적
- **A4 인쇄** — 결과 페이지에서 "점괘 인쇄 🖨" → 이름 입력(선택) → 사진 포함/제외 토글 → A4 한 장에 한지·占 스탬프·붉은 도장 디자인
- **자동 idle 복귀** — 단계별 30~60초 무입력 시 처음으로

## 기술 스택

| 영역 | 사용 |
|---|---|
| Framework | **Next.js 16** (App Router) + React 19 + TypeScript 5 |
| Styling | Tailwind CSS 4 + 한지/먹 질감 (custom CSS) |
| Vision | **MediaPipe Tasks Vision** (FaceLandmarker, 478 랜드마크 + 3D 변환행렬) |
| LLM | **Gemini 3 flash preview** via `@google/genai` (Vertex Express API key) |
| Deploy | **Cloudflare Workers** via `@opennextjs/cloudflare` |
| 폰트 | Noto Serif KR · Nanum Brush Script · Gowun Dodum (next/font) |

---

## 빠른 시작 (로컬 개발)

```bash
git clone https://github.com/deveworld/ai-jeomjip
cd ai-jeomjip
npm install
cp .env.local.example .env.local
# .env.local 의 GOOGLE_CLOUD_API_KEY 채우기 (Vertex Express API 키)
npm run dev    # http://localhost:3000
```

### 환경 변수

세 가지 인증 옵션 중 하나만 채우면 됨 (`app/lib/gemini.ts` 우선순위):

```dotenv
# (A) Vertex Express — API 키 한 줄 (추천)
GOOGLE_CLOUD_API_KEY=AQ.Ab8RN6...

# (B) Gemini Dev API (AI Studio)
# GEMINI_API_KEY=...

# (C) Vertex ADC — 서비스계정 + gcloud auth application-default login
# GCP_PROJECT=...
# GCP_LOCATION=us-central1

# 선택
# GEMINI_MODEL=gemini-3-flash-preview     # 기본
# GEMINI_THINKING_LEVEL=low               # low(부스 속도) | high(품질)
```

---

## 폰을 웹캠으로 (scrcpy + v4l2loopback)

부스 노트북 카메라 화질이 안 좋으면 스마트폰을 USB로 연결해 웹캠처럼 씁니다 (Linux).

```bash
# 1) v4l2loopback 가상 디바이스 생성 (한 번만)
sudo modprobe v4l2loopback devices=1 video_nr=99 card_label="Phone Cam" exclusive_caps=1

# 2) 안드로이드 USB 디버깅 켜고 폰 연결 후
adb devices                  # 폰이 잡히는지 확인

# 3) scrcpy 로 폰 카메라 → /dev/video99 로 스트림
scrcpy --video-source=camera --camera-id=1 --camera-size=1280x720 \
       --max-fps=30 --v4l2-sink=/dev/video99 --no-playback --no-audio
```

브라우저에서 처음 카메라 권한 허용 시 "Phone Cam" 선택. `localStorage.swai.cameraDeviceId` 에 deviceId 캐시됨 (`MagicMirror.tsx`).

> 카메라 자동 선호: 라벨에 `phone|droid|webcam|usb|external|iriun` 매치되면 우선, `ipu|isys|raw|bayer` 는 제외.

---

## 부스 운영 가이드

### 화면 설정
- 노트북 → TV (HDMI). 풀스크린 또는 Chrome 키오스크:
  ```bash
  google-chrome --kiosk https://ai-jeomjip.worldsw.workers.dev
  ```
- 키오스크에서 커서 숨기기: `app/globals.css` 의 `body.kiosk` 클래스 적용 (`document.body.classList.add('kiosk')` 또는 Chrome `--kiosk` 사용)

### 인쇄 자동화
- 결과 화면 "점괘 인쇄" → 브라우저 인쇄 다이얼로그 (A4 세로, 여백 없음, 배경 그래픽 ON)
- 다이얼로그 스킵하고 즉시 인쇄하려면 Chrome 플래그:
  ```bash
  google-chrome --kiosk --kiosk-printing https://ai-jeomjip.worldsw.workers.dev
  ```
- 기본 프린터를 부스 프린터로 지정해두면 종이만 보충

### 개인정보
- 사진은 **로컬 브라우저에서만** 캡처되어 Gemini API 로 한 번 전송. 서버에 디스크 저장 없음.
- `/r/[id]` 공유 페이지는 인메모리 저장소(`app/lib/store.ts`)에 6시간 TTL 로 둠. Cloudflare Workers 환경에선 isolate 재시작 시 휘발.
- 부스 안내문 권장: "사진은 저장되지 않습니다 · 결과만 인쇄해 가져가세요"

### 안전성
- `SYSTEM_PROMPT` 가드: 외모 평가·차별 금지, 무조건 긍정·유머
- Safety setting 은 OFF (학생 부스라 출력 안정성 우선, 시스템 프롬프트로 톤 잡음). 문제 시 `app/lib/gemini.ts`의 `SAFETY` 를 `BLOCK_ONLY_HIGH` 로 변경

---

## Cloudflare 배포

OpenNext for Cloudflare 어댑터로 Workers 에 올림.

### 처음 한 번
```bash
npm install                              # @opennextjs/cloudflare, wrangler 포함
npx wrangler login                       # Cloudflare 계정 로그인
npm run cf:deploy                        # 빌드 + 배포 → worker 생성
echo "$GOOGLE_CLOUD_API_KEY" | npx wrangler secret put GOOGLE_CLOUD_API_KEY
```

### 이후 재배포
```bash
npm run cf:deploy
```

### 로컬 미리보기 (Workers runtime)
```bash
npm run cf:preview
```

### 설정 파일
- `wrangler.jsonc` — worker 이름 `ai-jeomjip`, `nodejs_compat` 플래그, ASSETS 바인딩
- `open-next.config.ts` — 단순 설정 (ISR 캐시 없음)
- `package.json` 스크립트: `cf:build` · `cf:preview` · `cf:deploy`

배포 결과:
- URL: `https://ai-jeomjip.<account>.workers.dev`
- Bundle: ~5.8 MiB / gzip 1.2 MiB
- Worker startup: ~27 ms

---

## 구조

```
app/
  page.tsx                    상태머신 (idle→mirror→birth→aim→loading→result)
  layout.tsx                  폰트 (붓글씨/명조/돋움)
  globals.css                 한지·먹·네온·인쇄용 CSS
  poster/page.tsx             A4 홍보 포스터 (인쇄용 라우트)
  lib/
    modes.ts                  3 모드 정의 + SYSTEM_PROMPT + 별자리 산출
    gemini.ts                 Gemini 클라이언트 + 얼굴 측정값 자연어 변환
    store.ts                  결과 인메모리 저장 (QR 공유용, TTL 6h)
  api/
    fortune/route.ts          사진+모드+측정값 → Gemini → 결과 + 공유 id
    result/[id]/route.ts      공유 결과 조회
  r/[id]/page.tsx             폰에서 여는 공유 결과 페이지 (인메모리 TTL 한정)
components/
  MagicMirror.tsx             웹캠 + MediaPipe + Canvas 이펙트 + 캡처 (clean/effect/face)
  BirthPicker.tsx             스피너식 생년월일 입력
  Scroll.tsx                  한지 두루마리 + 붓글씨 타이핑
  Qr.tsx                      QR 코드 (현재 미사용, 보존)
public/mediapipe/             FaceLandmarker .task + WASM (오프라인 번들)
wrangler.jsonc                Cloudflare Worker 설정
open-next.config.ts           OpenNext 어댑터 설정
```

### 상태머신 (app/page.tsx)

```
       시작
idle ────────► mirror ────► birth ───► aim ────► loading ───► result
                  │                      ▲                       │
                  └──── 모드 선택 ────────┘                       │
                       (생년월일 불필요)                          │
                                                                  │
                  ◄──── 처음으로 / 60s idle ───────────────────────┘
```

### MagicMirror 핵심
- `numFaces: 5` → 바운딩박스 가장 큰 얼굴 락온
- `outputFacialTransformationMatrixes: true` → 4×4 행렬에서 실제 yaw/pitch
- EMA 스무딩 (랜드마크 α=0.45, head pose α=0.25) + 12프레임(0.4s) hysteresis
- 캡처 종류 3가지: `captureClean()` (원본) · `captureEffect()` (이펙트 합성) · `captureFace()` (얼굴 크롭 4:5)

---

## 커스터마이즈 (자주 만질 곳)

| 무엇 | 어디 |
|---|---|
| 점 종류 추가/문구 | `app/lib/modes.ts` MODES |
| 도사 말투/안전 규칙 | `app/lib/modes.ts` SYSTEM_PROMPT |
| 시선 응시 임계값 | `app/page.tsx` `YAW_TH`, `PITCH_TH_UP`, `AIM_*` (라디안) |
| dwell 시간 | `app/page.tsx` `DWELL_MS`, `AIM_HOLD_MS` |
| 자동 idle 시간 | `app/page.tsx` `IDLE_TIMEOUTS` |
| 이펙트 강도 | `components/MagicMirror.tsx` (메시 알파, 파티클 수, 글로우) |
| 타이핑 속도 | `components/Scroll.tsx` `speed` |
| 인쇄 디자인 | `app/globals.css` `.receipt-*` |
| 포스터 디자인 | `app/poster/page.tsx` + 인라인 PrintStyle |
| 응답 속도 vs 품질 | `.env.local` 의 `GEMINI_THINKING_LEVEL` (low/high) |

---

## 알려진 한계

- **인메모리 store는 Workers 에서 휘발성** — isolate cold start 시 기존 `/r/<id>` 링크 만료. 부스 운영 중엔 일반적으로 한 isolate 가 따뜻하게 유지되지만, 트래픽 적으면 빨리 재시작. 영속 필요하면 KV/R2/D1 로 교체
- **얼굴 메시 모델은 항상 로컬 번들** (`public/mediapipe/`) — 오프라인에서도 카메라/메시 동작. Gemini 호출만 인터넷 필요
- **MediaPipe 로드 실패 시 degraded 모드** — 메시·랜드마크 없이 카메라만 + 사진 분석은 정상
- **카메라 권한** — 처음 한 번 허용 필요. `https://` 또는 `localhost` 에서만 가능 (브라우저 정책)

---

## 라이선스 / 제작

심기현 (deveworld) · 2026 SW·AI 체험전 부스용.
