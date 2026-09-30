import type { DiagnosisEvent } from '../types';

/* 목업 시나리오: DXC'11 Exp_1127_001f (IT240 센서 Offset +5.4 A @72.0 s)
   수치는 실제 데이터 구간 평균 (고장 전 60~71.5 s / 후 73~84 s).
   핵심: 배터리 전류만 +5.4 A 튀고 버스 전압·부하 전류는 그대로
        → 전기가 더 흐를 곳이 없음 = 부품 불량이 아니라 측정 이상 → 판정 보류 */
export const MOCK_IT240: { delay: number; event: DiagnosisEvent }[] = [
  { delay: 0,    event: { type: 'agent.step', seq: 1, tool: 'load_test_data', status: 'running' } },
  { delay: 400,  event: { type: 'agent.step', seq: 1, tool: 'load_test_data', status: 'done', elapsed_ms: 300, summary: '240 s · 11 ch · 결측 채널 0' } },
  { delay: 200,  event: { type: 'agent.step', seq: 2, tool: 'detect_anomaly', status: 'running' } },
  { delay: 700,  event: { type: 'agent.step', seq: 2, tool: 'detect_anomaly', status: 'done', elapsed_ms: 610, summary: '72.0 s · IT240 16.8→22.2 A (+5.4 A) · 나머지 10 ch 변화 없음' } },
  { delay: 200,  event: { type: 'agent.step', seq: 3, tool: 'isolate_fault', status: 'running' } },
  { delay: 800,  event: { type: 'agent.step', seq: 3, tool: 'isolate_fault', status: 'done', elapsed_ms: 780, summary: '후보 2개: BAT2 방전 증가 / IT240 측정 오류' } },
  { delay: 200,  event: { type: 'agent.step', seq: 4, tool: 'propagate_effect', status: 'running' } },
  { delay: 600,  event: { type: 'agent.step', seq: 4, tool: 'propagate_effect', status: 'done', elapsed_ms: 160, summary: '하류 부하 전류 IT267 · IT281 그대로 → 전파 없음' } },
  { delay: 200,  event: { type: 'agent.step', seq: 5, tool: 'check_sensor_consistency', status: 'running' } },
  { delay: 900,  event: { type: 'agent.step', seq: 5, tool: 'check_sensor_consistency', status: 'done', elapsed_ms: 450, summary: '+5.4 A가 갈 곳 없음 (전압·부하 전류 불변) → IT240 측정 이상' } },
  { delay: 100,  event: {
      type: 'component.state', component_id: 'IT240', state: 'suspect', confidence: 0.91,
      evidence: [
        { sensor: 'IT240', t: 72.0, from: 16.8, to: 22.2, unit: 'A', note: '단독 계단 변화' },
        { sensor: 'E240', t: 72.0, from: 24.09, to: 24.09, unit: 'V', note: '버스 전압 그대로' },
        { sensor: 'IT267', t: 72.0, from: 2.36, to: 2.35, unit: 'A', note: 'AC 부하 전류 그대로' },
        { sensor: 'IT281', t: 72.0, from: 2.42, to: 2.42, unit: 'A', note: 'DC 부하 전류 그대로' },
      ],
      reason: '배터리 전류만 +5.4 A, 버스 전압·부하 전류 불변 → 에너지 수지 불일치 = 측정 이상',
  } },
  { delay: 100,  event: {
      type: 'component.state', component_id: 'BAT2', state: 'ok', confidence: 0.04,
      evidence: [{ sensor: 'TE228', t: 72.0, from: 74.1, to: 74.1, unit: '°C', note: '온도 그대로' }],
      reason: '방전이 늘었다면 전압 강하·발열이 따라와야 하는데 없음 → 배터리 정상',
  } },
  { delay: 200,  event: { type: 'agent.step', seq: 6, tool: 'recommend_inspection', status: 'done', elapsed_ms: 110, summary: 'IT240 커넥터 → 신호선 도통 → 교정값 확인 후 재측정' } },
  { delay: 200,  event: { type: 'agent.step', seq: 7, tool: 'generate_report', status: 'running' } },
  { delay: 1200, event: { type: 'agent.step', seq: 7, tool: 'generate_report', status: 'done', elapsed_ms: 1380, summary: 'ATR-2026-1001-016 초안 (판정 보류)' } },
  { delay: 100,  event: { type: 'verdict', result: 'hold', text: '판정 보류' } },
  { delay: 100,  event: { type: 'run.complete' } },
];
