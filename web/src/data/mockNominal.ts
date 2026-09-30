import type { DiagnosisEvent } from '../types';

/* 목업 시나리오: DXC'11 Exp_1127_003 (고장 없음)
   수치는 실제 데이터. 이상 없으면 격리·전파 단계는 건너뛰고 바로 합격 */
export const MOCK_NOMINAL: { delay: number; event: DiagnosisEvent }[] = [
  { delay: 0,    event: { type: 'agent.step', seq: 1, tool: 'load_test_data', status: 'running' } },
  { delay: 400,  event: { type: 'agent.step', seq: 1, tool: 'load_test_data', status: 'done', elapsed_ms: 290, summary: '240 s · 11 ch · 결측 채널 0' } },
  { delay: 200,  event: { type: 'agent.step', seq: 2, tool: 'detect_anomaly', status: 'running' } },
  { delay: 700,  event: { type: 'agent.step', seq: 2, tool: 'detect_anomaly', status: 'done', elapsed_ms: 590, summary: '이상 없음 · E240 24.0 V · IT240 16.8 A · E265 120.4 V · ST516 900 RPM' } },
  { delay: 200,  event: { type: 'agent.step', seq: 3, tool: 'check_sensor_consistency', status: 'running' } },
  { delay: 600,  event: { type: 'agent.step', seq: 3, tool: 'check_sensor_consistency', status: 'done', elapsed_ms: 380, summary: '센서 간 값 일치 · 측정 이상 없음' } },
  { delay: 200,  event: { type: 'agent.step', seq: 4, tool: 'generate_report', status: 'running' } },
  { delay: 1000, event: { type: 'agent.step', seq: 4, tool: 'generate_report', status: 'done', elapsed_ms: 1100, summary: 'ATR-2026-1001-015 초안' } },
  { delay: 100,  event: { type: 'verdict', result: 'pass', text: '합격' } },
  { delay: 100,  event: { type: 'run.complete' } },
];
