# Aeroscope Web

최종조립 전력계통 통합시험 AI 검사 Agent — 3D X-ray 프론트엔드

## 실행

```bash
npm install
npm run dev          # http://localhost:5173
```

- 배치 도구: `http://localhost:5173/?place`
- 부품 **호버** → 커서 옆 툴팁(이름·상태) + 윤곽선 하이라이트
- 부품 **클릭** → 오른쪽 사이드바에 상세 정보 바로 표시 + 부품 위 선택 마커 (Esc / ✕ / 배경 클릭으로 해제)
- 줌인: 부품 **더블클릭** → 카메라가 그 부품으로 이동. 왼쪽 위 **⌂ 전체 뷰**(항상 표시) 또는 배경 더블클릭 → 처음 시점으로
- 미점검(회색): 진단 전엔 전부 회색. 스캔 빛이 지나간 부품부터 정상(초록)·이상(🔴🟡🔵)으로 바뀜 (`ViewState`의 `pending`, 화면 전용 값)
- 고스팅: 판정 난 부품 + 선택한 부품만 선명하고, 나머지는 45%로 흐려짐
- 점검 스캔: 진단 실행 → 레이더에서 흰 빛이 출발해 기체 뒤쪽으로 내려가다, 바로 아래 층에 부품이 여러 개면 그 개수만큼 갈라짐 (지금은 배터리에서 3갈래). 닿는 순간 판정 난 부품에 불이 켜짐 (`scene/ScanSweep.tsx`: `SCAN_SEC`, `LEVEL`, `ENTRY`)
- 미니맵(오른쪽 아래): 기체 평면도 + 부품 점 + 지금 보이는 영역(항상 반듯한 사각형) + 바라보는 방향 화살표. 클릭하면 그 위치로 이동, 드래그하면 따라 이동, 부품 점을 누르면 선택
  - 아래 버튼: 좌우 45° 회전 / 축소 / 확대 / 처음 시점. 미니맵 위에서 휠 = 확대·축소
- Node 20.19 이상 필요 (`node -v`로 확인)

## 백엔드 연결

지금은 목업 시나리오 3개(상단 기체 선택)를 재생해. 수치는 전부 DXC'11 실제 데이터. 백엔드가 준비되면 `web/.env.local` 파일을 만들고:

```
VITE_API_URL=http://localhost:8000
```

`POST {VITE_API_URL}/api/tests/:testId/diagnose` 가 SSE로 이벤트를 보내면 화면이 그대로 따라 움직여.
이벤트 형식은 `src/types/index.ts` 참고.

계약 확장 (서버 `main.py`와 맞춤):

- `report.draft` → 성적서 초안 패널 (마크다운 그대로 표시, 복사 버튼)
- 챗봇(사이드바 오른쪽 아래): `POST /api/tests/:testId/chat { message }` → SSE 로 `chat.message` 한 번, 그다음 `run.complete`. 웹이 먼저 틀을 잡았고 백엔드가 여기에 맞춰 붙임. 백엔드 없으면 안내 문구만 돌려줌

서버 응답 대기: 첫 이벤트까지 20초, 그 뒤로는 이벤트 사이 150초까지 기다림 (HCX 성적서 작성은 이벤트 없이 수십 초 걸릴 수 있어서). 넘으면 "백엔드 연결 실패" 카드 + 목업 전환 버튼.

성적서의 `기체:` 칸은 서버가 원본 파일 이름으로 적어 보내므로 웹에서 화면 이름(KF21-017 (17호기))으로 바꿔 표시함 (`localizeReport`). 서버가 표시 이름을 받게 되면 이 치환은 빼도 됨.

화면의 호기 번호(KF21-015~017)는 요청할 때 `scenarios.ts`의 `apiId`(DXC 원본 파일 이름, 예: `Exp_1316_pb_ADAPT-Lite`)로 바뀌어. 서버가 원본 파일 이름을 그대로 받아서 서버 수정 없이 동작해.

## 폴더 구조

```
src/
├─ types/index.ts         부품·매핑·SSE 이벤트 타입 (API 계약)
├─ data/mapping.json      부품 25개 좌표 + 배선 (기체 교체 = 이 파일 교체)
├─ data/scenarios.ts      시험 기체 목록 KF-21 보라매 (15호기 정상 / 16호기 측정 이상 / 17호기 불량, 호기 번호는 가상)
├─ data/mockNominal.ts    목업: Exp_1127_003 (고장 없음 → 합격)
├─ data/mockIT240.ts      목업: Exp_1127_001f (IT240 센서 오프셋 → 판정 보류)
├─ data/mockCB280.ts      목업: Exp_1316 (CB280 개방 → 불합격)
├─ data/partInfo.ts       부품 상세 문구 (부품 종류 설명, 점검 항목, 상태별 권장 조치)
├─ api/diagnose.ts        진단 실행 → 목업 또는 백엔드 SSE
├─ state/useDiagnosis.ts  이벤트 → 화면 상태
├─ scene/
│  ├─ Viewer.tsx          Canvas, 카메라, 회전 컨트롤
│  ├─ CameraRig.tsx       더블클릭 줌인 / 원래 뷰 복귀 애니메이션
│  ├─ MinimapBridge.tsx   카메라 ↔ 미니맵 연결 (보이는 영역 계산, 이동 명령)
│  ├─ minimapStore.ts     미니맵 공유 상태
│  ├─ ScanSweep.tsx       점검 스캔 (흰 선이 부품을 훑고 이상 부품에 불 켜짐)
│  ├─ Airframe.tsx        KF-21 X-ray (굵은 외피 / 가는 내부 / 옅은 면)
│  ├─ Parts.tsx           부품 25개, 상태 색, 글로우, 호버 하이라이트, 선택 마커, 고스팅
│  ├─ PartPreview.tsx     사이드바 상세의 회전 미리보기
│  ├─ partShapes.ts       부품 7종 형상 (코드로 조립)
│  ├─ Wires.tsx           배선 + 원인→영향 전파 펄스
│  └─ xray.ts             Fresnel 셰이더, 선 재질
└─ ui/
   ├─ DiagnosisPanel.tsx  사이드바: 선택 부품 상세 + 에이전트 트레이스
   ├─ PartDetail.tsx      부품 상세 (판정 근거, 권장 조치, 상류/하류 연결, 상태별 배경 톤)
   ├─ ReportView.tsx      검사성적서 초안 (report.draft 마크다운)
   ├─ ChatBox.tsx         챗봇 도크 (사이드바 오른쪽 아래)
   ├─ HoverTip.tsx        호버 툴팁
   ├─ highlight.tsx       에이전트 로그 하이라이트 (부품 ID·수치 변화·판단 문구 색)
   ├─ Minimap.tsx         미니맵 (LoL 미니맵처럼 클릭·드래그로 화면 이동)
   └─ PlacementPanel.tsx  배치 도구
```

## 할 일 표시

- `mapping.json`의 `placeholder: true` → 좌표가 임시값. 배치 도구로 확정
- `mapping.json`의 `verified: false` → 배선이 ADAPT 계통도로 아직 확인 안 됨 (화면에서 점선). 지금은 13개 전부 확인됨

## 계통 (배선)

`mapping.json`의 `edges`는 `server/aeroscope_engine/topology.py`와 똑같이 맞춰 둠. 계통을 바꿀 땐 서버 쪽을 먼저 고치고 여기를 따라 고치기.

```
BAT2 → CB236 → EY244 → EY260 ┬→ CB262 → INV2 → CB266 ┬→ EY272 → AC483
                             │                       └→ EY275 → FAN416
                             └→ CB280 → EY284 → DC485
```

- 확인 방법: 스위치 고장 6종의 지문(어떤 센서가 0으로 떨어지는지)이 이 계통과 모두 맞음, 실데이터 Exp_1316(CB280 트립)에서 E281·IT281만 0, IT240 감소량 2.46 A ≈ IT281 2.44 A
- 온도 센서 TE228 단위는 원본 그대로 화씨(°F) (74 °F ≈ 23 °C)

## 출처

- 기체 모델: "KF-21A Boramae Fighter Jet" by Muhamad Mirza Arrafi, CC BY 4.0, Sketchfab (형상 변환·텍스처 제거)
- 센서 데이터: NASA DXC'11 ADAPT-Lite
- 부품 배치와 형상은 가상 매핑 (실제 KF-21 부품·배치 아님)
