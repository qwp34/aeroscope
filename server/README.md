# Aeroscope Server

최종조립 전력계통 통합시험 **진단 엔진 + API**. `web/src/types/index.ts`의 SSE 계약을 그대로 따른다.

## 실행

```bash
cd server
pip install -r requirements.txt
# 원본 데이터(DXC'11 DP-I, git에 없음) 위치 지정. 기본값: ../data/dxc13_sample_dxc11_comp_dp1_20110819
export ADAPT_RAW=/path/to/dxc13_sample_dxc11_comp_dp1_20110819
python build_model.py                       # 피처 추출 + 분류기 학습 → artifacts/model.joblib (약 20초)
python evaluate.py                          # 227건 전체 평가 → artifacts/metrics.json
uvicorn app.main:app --port 8000            # API
```

프론트 연결: `web/.env.local`에 `VITE_API_URL=http://localhost:8000`

| 환경변수 | 기본 | 설명 |
|---|---|---|
| `ADAPT_RAW` | `../data/dxc13_…` | 원본 폴더 (.txt·.xls만 읽음, **.scn은 정답 포함이라 절대 안 읽음**) |
| `AEROSCOPE_SPEED` | `1.0` | 화면 연출용 이벤트 간격 배속. `0`이면 즉시 |
| `HCX_API_KEY` | — | CLOVA Studio 키. **`server/.env`에 넣기 (git 제외)**. 없으면 LLM 없이 결정론 경로 |
| `HCX_MODEL` | `HCX-005` | Function calling 지원 모델 |
| `HCX_TIMEOUT` | `25` | HCX 호출 1회 제한(초). 넘으면 템플릿 성적서로 폴백 |

HCX 연결 점검: `python scripts/hcx_check.py A-017` → 실제 HCX가 도구를 호출하고 성적서를 쓰는 과정을 출력

## API

| | |
|---|---|
| `GET /api/tests` | 시험 목록 `[{id, file}]` (정답 라벨 없음). `A-017` = CB280 개방 데모 시나리오 |
| `POST /api/tests/{id}/diagnose` | body(선택) `{"label":"KF-21 17호기"}` → 성적서 기체 표기. SSE: `agent.step` → `component.state` → `propagation` → `report.draft` → `verdict` → `run.complete` |

### 계약 확장안 (프론트 합의 필요 · 서버는 구현 완료)

**① 되묻기** — 센서로 구분 안 되는 쌍이면 `verdict` 직전에 옴
```json
{"type":"agent.ask","ask_id":"a1b2c3d4","check":"EY275","candidates":["EY275","FAN416"],
 "question":"EY275(냉각 송풍기 릴레이)와 FAN416(냉각 송풍기)는 센서 반응이 같아 구분할 수 없습니다. 먼저 EY275 점검(...) 결과를 알려 주세요.",
 "options":[{"value":"ok","label":"EY275 정상"},{"value":"fault","label":"EY275 이상"}]}
```
`POST /api/tests/{id}/answer` body `{"ask_id":"a1b2c3d4","value":"ok"}` → SSE로 이어서
`agent.step`(seq 8~) · `component.state`(확정 부품 cause, 해제 부품 ok) · `propagation` · `report.draft`(갱신) · `verdict` · `run.complete`

**② 질의응답** — `POST /api/tests/{id}/chat` body `{"message":"DC485도 교체해야 해?"}` → SSE
```json
{"type":"chat.message","role":"assistant","text":"..."}
{"type":"run.complete"}
```

## LLM(HCX) 에이전트 (`app/agent.py`)

- HCX가 Function calling으로 도구를 **스스로 골라 호출** → 호출할 때마다 화면 트레이스에 표시
- **판정은 진단 엔진 결과만 사용**. HCX는 호출 순서 판단·성적서 서술·되묻기 응답 반영·질의응답 담당
- HCX 대기 중 5초마다 `{"type":"agent.heartbeat"}` 전송 (프론트 20초 무응답 타이머 방지, 화면 처리 불필요)
- 성적서 **사실 검증**: 판정어 일치, 도구 결과에 없는 부품 언급 금지, 원인 부품 누락 금지, 없는 `측정 이상`/`영향 부품` 섹션 금지
- 성적서의 **모든 숫자를 도구 결과와 자동 대조** — 없는 숫자가 하나라도 있으면 템플릿 성적서로 교체 (트레이스에 `수치 검증 실패` 표시)
- HCX가 도구를 건너뛰면 `(자동 보완)`, HCX 장애 시 엔진이 직접 진행 → 시연 중 끊기지 않음

## 진단 흐름 (`aeroscope_engine/`)

1. `io.py` 원본 파싱, 10/2/1 Hz → 0.5 s 격자
2. `features.py` 시험 초반 25 s를 자기 기준으로 변화 시점·센서별 변화 피처 (라벨 미사용)
3. 원인 격리 — **규칙 우선, ML 보조** (`rules.py`, `model.py`)
   - 고장 지문: 차단기·릴레이·인버터 개방 (하류가 0이 되는 범위)
   - 위치 센서 불일치, 센서 고착(노이즈 소실), 팬 과속·저속
   - 나머지 미세 고장 → ExtraTrees. 전류 센서↔부하 혼동은 배터리 전류 일관성으로 재검사
4. `topology.py` 영향 전파 — 배선은 NASA 논문 Fig.3 + 데이터 고장 지문으로 교차 확인
5. 판정: 불량 원인 → `fail`, 센서만 이상 → `hold`(측정 이상), 변화 없음 → `pass`

데모 정직성: 각 시험은 **자기 원본 실험이 학습에서 빠진 fold 모델**로 판정한다 (외워서 맞히지 않음).

## 성능 (227건, `python evaluate.py`)

| 지표 | 값 |
|---|---|
| 원인 부품 정답 (구분 불가 쌍 인정) | **96.5%** |
| 엄격 Top-1 | 91.2% |
| 정상 시험 오판정 | **0%** |
| 범주별 | 부하 100% · 스위치 100% · 정상 100% · 센서 92.2% |

놓치는 8건은 모두 탐지 하한 이하 미세 센서 고장(팬 회전수 1~4% 오프셋 등).

## 구분 불가 쌍 (센서로 물리적으로 구분 불가 → 점검 순서 권고)

`CB262·INV2` · `EY275·FAN416` · `EY272·AC483` · `EY284·DC485`
