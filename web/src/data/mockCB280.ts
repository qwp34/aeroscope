import type { DiagnosisEvent } from '../types';

/* 목업 시나리오: DXC'11 Exp_1316 (CB280 FailedOpen @135.0 s)
   수치는 실제 데이터에서 가져옴. delay = 직전 이벤트로부터 ms */
export const MOCK_CB280: { delay: number; event: DiagnosisEvent }[] = [
  { delay: 0,    event: { type: 'agent.step', seq: 1, tool: 'load_test_data', status: 'running' } },
  { delay: 400,  event: { type: 'agent.step', seq: 1, tool: 'load_test_data', status: 'done', elapsed_ms: 310, summary: '240 s · 11 ch · 결측 채널 0' } },
  { delay: 200,  event: { type: 'agent.step', seq: 2, tool: 'detect_anomaly', status: 'running' } },
  { delay: 700,  event: { type: 'agent.step', seq: 2, tool: 'detect_anomaly', status: 'done', elapsed_ms: 640, summary: '135.1 s · E281 23.2→0.0 V · IT281 2.44→0.00 A · IT240 17.0→14.5 A' } },
  { delay: 200,  event: { type: 'agent.step', seq: 3, tool: 'isolate_fault', status: 'running' } },
  { delay: 800,  event: { type: 'agent.step', seq: 3, tool: 'isolate_fault', status: 'done', elapsed_ms: 820, summary: '상류 E240 정상 · 하류 E281 0 V → 경계 CB280 (0.93)' } },
  { delay: 100,  event: {
      type: 'component.state', component_id: 'CB280', state: 'cause', confidence: 0.93,
      evidence: [
        { sensor: 'E281', t: 135.1, from: 23.2, to: 0.0, unit: 'V' },
        { sensor: 'E240', t: 135.1, from: 23.8, to: 23.8, unit: 'V', note: '상류 정상' },
      ],
      reason: '상류 E240 정상, 하류 E281 0 V → 경계 부품 개방',
  } },
  { delay: 200,  event: { type: 'agent.step', seq: 4, tool: 'propagate_effect', status: 'running' } },
  { delay: 300,  event: { type: 'propagation', cause: 'CB280', path: [['CB280', 'EY284'], ['EY284', 'DC485']], affected: ['EY284', 'DC485'] } },
  { delay: 1400, event: { type: 'agent.step', seq: 4, tool: 'propagate_effect', status: 'done', elapsed_ms: 180, summary: '하류 EY284 · DC485 → 영향' } },
  { delay: 100,  event: { type: 'component.state', component_id: 'EY284', state: 'affect', confidence: 0.06, evidence: [], reason: 'CB280 하류, 전원 상실' } },
  { delay: 50,   event: { type: 'component.state', component_id: 'DC485', state: 'affect', confidence: 0.01, evidence: [], reason: 'CB280 하류, 전원 상실' } },
  { delay: 200,  event: { type: 'agent.step', seq: 5, tool: 'check_sensor_consistency', status: 'running' } },
  { delay: 500,  event: { type: 'agent.step', seq: 5, tool: 'check_sensor_consistency', status: 'done', elapsed_ms: 410, summary: 'IT240 −2.5 A = DC 부하 상실량 · 측정 이상 아님' } },
  { delay: 200,  event: { type: 'agent.step', seq: 6, tool: 'recommend_inspection', status: 'done', elapsed_ms: 90, summary: '후보 명확 → 점검 순서 생략' } },
  { delay: 200,  event: { type: 'agent.step', seq: 7, tool: 'generate_report', status: 'running' } },
  { delay: 1200, event: { type: 'agent.step', seq: 7, tool: 'generate_report', status: 'done', elapsed_ms: 1420, summary: 'ATR-2026-1001-017 초안' } },
  { delay: 100,  event: { type: 'verdict', result: 'fail', text: '불합격' } },
  { delay: 100,  event: { type: 'run.complete' } },
];
