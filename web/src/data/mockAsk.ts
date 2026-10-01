import type { DiagnosisEvent } from '../types';

/* 되묻기 흐름 목업 (화면 틀 확인용)
   CB262 와 INV2 는 센서 반응이 같아 구분이 안 되는 경우 → 검사자에게 CB262 점검 결과를 물어봄
   실데이터가 아니라 센서 수치는 넣지 않았고, 후보 신뢰도만 표시함 */

const REPORT_MD = (cause: string, name: string) => `# 통합시험 검사성적서 ATR-2026-1001-018

- 기체: **KF21-018** · 시험: 비상전원계통 통합시험
- 작성: AeroScope 검사 Agent (검사자 승인 전 초안)

## 종합 판정: 불합격

- 판단 방법: 고장 지문 일치 + 검사자 확인

### 원인 부품: ${cause} ${name}

### 영향 부품: CB266 AC 부하 차단기, EY272 인버터 부하 릴레이, AC483 레이더, EY275 냉각 송풍기 릴레이, FAN416 냉각 송풍기
원인 부품 하류에서 전원을 잃어 정지한 것으로, 부품 자체 결함 근거는 없습니다. 원인 조치 후 재시험으로 확인합니다.

### 조치
1. ${cause} 점검 후 재장착 또는 교체
2. 비상전원계통 통합시험 재수행

---
*본 성적서의 부품 배치는 가상 매핑입니다. (되묻기 데모)*`;

const AC_DOWN = ['CB266', 'EY272', 'AC483', 'EY275', 'FAN416'];
const PATH: [string, string][] = [['INV2', 'CB266'], ['CB266', 'EY272'], ['EY272', 'AC483'], ['CB266', 'EY275'], ['EY275', 'FAN416']];

export const MOCK_ASK: { delay: number; event: DiagnosisEvent }[] = [
  { delay: 0,    event: { type: 'agent.step', seq: 1, tool: 'load_test_data', status: 'running' } },
  { delay: 400,  event: { type: 'agent.step', seq: 1, tool: 'load_test_data', status: 'done', elapsed_ms: 300, summary: '240 s · 11 ch · 결측 채널 0' } },
  { delay: 200,  event: { type: 'agent.step', seq: 2, tool: 'detect_anomaly', status: 'running' } },
  { delay: 700,  event: { type: 'agent.step', seq: 2, tool: 'detect_anomaly', status: 'done', elapsed_ms: 610, summary: 'AC 계통 전압·전류 동시 소실 (E265 · IT267)' } },
  { delay: 200,  event: { type: 'agent.step', seq: 3, tool: 'isolate_fault', status: 'running' } },
  { delay: 800,  event: { type: 'agent.step', seq: 3, tool: 'isolate_fault', status: 'done', elapsed_ms: 790, summary: '고장 지문 일치 → CB262 (0.48) · INV2 (0.47)' } },
  { delay: 100,  event: { type: 'component.state', component_id: 'CB262', state: 'cause', confidence: 0.48, evidence: [], reason: '고장 지문 일치 · 구분 불가 후보' } },
  { delay: 50,   event: { type: 'component.state', component_id: 'INV2', state: 'cause', confidence: 0.47, evidence: [], reason: '고장 지문 일치 · 구분 불가 후보' } },
  { delay: 200,  event: { type: 'agent.step', seq: 4, tool: 'propagate_effect', status: 'running' } },
  { delay: 300,  event: { type: 'propagation', cause: 'CB262', path: [['CB262', 'INV2'], ...PATH], affected: ['INV2', ...AC_DOWN] } },
  { delay: 1200, event: { type: 'agent.step', seq: 4, tool: 'propagate_effect', status: 'done', elapsed_ms: 170, summary: '하류 CB266 · EY272 · AC483 · EY275 · FAN416 → 영향' } },
  ...AC_DOWN.map(id => ({ delay: 50, event: { type: 'component.state', component_id: id, state: 'affect', confidence: 0.03, evidence: [], reason: 'CB262/INV2 하류, 전원 상실' } as DiagnosisEvent })),
  { delay: 200,  event: { type: 'agent.step', seq: 5, tool: 'check_sensor_consistency', status: 'running' } },
  { delay: 500,  event: { type: 'agent.step', seq: 5, tool: 'check_sensor_consistency', status: 'done', elapsed_ms: 390, summary: '측정 이상 아님 · 여러 센서가 계통 경로대로 함께 변화' } },
  { delay: 200,  event: { type: 'agent.step', seq: 6, tool: 'recommend_inspection', status: 'done', elapsed_ms: 80, summary: 'CB262·INV2 구분 불가 → CB262 트립 버튼·접점 → INV2 입력/출력 전압' } },
  { delay: 200,  event: { type: 'agent.step', seq: 7, tool: 'generate_report', status: 'running' } },
  { delay: 900,  event: { type: 'report.draft', report_no: 'ATR-2026-1001-018', markdown: REPORT_MD('CB262 또는 INV2', '(검사자 확인 전)') } },
  { delay: 100,  event: { type: 'agent.step', seq: 7, tool: 'generate_report', status: 'done', elapsed_ms: 1300, summary: 'ATR-2026-1001-018 초안 (템플릿)' } },
  { delay: 300,  event: {
      type: 'agent.ask', ask_id: 'demo-ask', check: 'CB262', candidates: ['CB262', 'INV2'],
      question: 'CB262(인버터 입력 차단기)와 INV2(인버터)는 센서 반응이 같아 구분할 수 없습니다. 먼저 CB262 점검(CB262 트립 버튼·접점) 결과를 알려 주세요.',
      options: [{ value: 'ok', label: 'CB262 정상' }, { value: 'fault', label: 'CB262 이상' }],
  } },
  { delay: 100,  event: { type: 'verdict', result: 'fail', text: '불합격' } },
  { delay: 100,  event: { type: 'run.complete' } },
];

/** 답변 뒤 재판정 (서버 /answer 흐름과 같은 순서) */
export const MOCK_ANSWER = (value: 'ok' | 'fault'): { delay: number; event: DiagnosisEvent }[] => {
  const [chosen, cleared] = value === 'ok' ? ['INV2', 'CB262'] : ['CB262', 'INV2'];
  const s = `검사자 확인: ${cleared} ${value === 'ok' ? '정상' : '이상'} → ${chosen} 확정`;
  const name = chosen === 'INV2' ? '인버터' : '인버터 입력 차단기';
  const affected = chosen === 'CB262' ? ['INV2', ...AC_DOWN] : AC_DOWN;
  return [
    { delay: 0,    event: { type: 'agent.step', seq: 8, tool: 'isolate_fault', status: 'running' } },
    { delay: 500,  event: { type: 'agent.step', seq: 8, tool: 'isolate_fault', status: 'done', elapsed_ms: 5, summary: s } },
    { delay: 100,  event: { type: 'component.state', component_id: cleared, state: chosen === 'CB262' ? 'affect' : 'ok', confidence: 0.02, evidence: [],
                            reason: chosen === 'CB262' ? 'CB262 하류, 전원 상실' : '검사자 점검 결과 정상' } },
    { delay: 100,  event: { type: 'component.state', component_id: chosen, state: 'cause', confidence: 0.95, evidence: [], reason: s } },
    { delay: 200,  event: { type: 'agent.step', seq: 9, tool: 'propagate_effect', status: 'running' } },
    { delay: 300,  event: { type: 'propagation', cause: chosen, path: chosen === 'CB262' ? [['CB262', 'INV2'], ...PATH] : PATH, affected } },
    { delay: 400,  event: { type: 'agent.step', seq: 9, tool: 'propagate_effect', status: 'done', elapsed_ms: 160, summary: `하류 ${affected.join(' · ')} → 영향` } },
    { delay: 200,  event: { type: 'agent.step', seq: 10, tool: 'generate_report', status: 'running' } },
    { delay: 900,  event: { type: 'report.draft', report_no: 'ATR-2026-1001-018', markdown: REPORT_MD(chosen, name) } },
    { delay: 100,  event: { type: 'agent.step', seq: 10, tool: 'generate_report', status: 'done', elapsed_ms: 20, summary: 'ATR-2026-1001-018 · 검사자 확인 반영 (템플릿)' } },
    { delay: 100,  event: { type: 'verdict', result: 'fail', text: '불합격' } },
    { delay: 100,  event: { type: 'run.complete' } },
  ];
};

/** 목업 질의응답: 서버(HCX) 없이 틀만 보여 줌 */
export const mockChatReply = (q: string) =>
  `(목업) "${q}"에 대한 답변은 백엔드(HCX)가 연결되면 성적서 내용을 근거로 생성됩니다. .env.local 에 VITE_API_URL 을 설정하세요.`;
