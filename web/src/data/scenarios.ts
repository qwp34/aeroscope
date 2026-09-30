import type { DiagnosisEvent } from '../types';
import { MOCK_NOMINAL } from './mockNominal';
import { MOCK_IT240 } from './mockIT240';
import { MOCK_CB280 } from './mockCB280';

/* 시험 대기 기체 목록 (목업). 백엔드 붙으면 GET /api/tests 로 대체.
   목록에는 정답(고장 종류)을 안 보여줌 → Agent가 찾아내는 걸 보여주려고 */
export interface Scenario {
  testId: string;
  source: string;                                   // 원본 DXC 시나리오 (발표·디버그용)
  events: { delay: number; event: DiagnosisEvent }[];
}

export const SCENARIOS: Scenario[] = [
  { testId: 'A-015', source: "DXC'11 Exp_1127_003", events: MOCK_NOMINAL },
  { testId: 'A-016', source: "DXC'11 Exp_1127_001f", events: MOCK_IT240 },
  { testId: 'A-017', source: "DXC'11 Exp_1316", events: MOCK_CB280 },
];

export const scenarioOf = (testId: string) => SCENARIOS.find(s => s.testId === testId) ?? SCENARIOS[0];
