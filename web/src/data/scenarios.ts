import type { DiagnosisEvent } from '../types';
import { MOCK_NOMINAL } from './mockNominal';
import { MOCK_IT240 } from './mockIT240';
import { MOCK_CB280 } from './mockCB280';

/* 시험 대기 기체 목록 (목업). 백엔드 붙으면 GET /api/tests 로 대체.
   - 기종은 KF-21 보라매, 호기 번호는 가상 (실제 시제기는 1~6호기)
   - 목록에는 정답(고장 종류)을 안 보여줌 → Agent가 찾아내는 걸 보여주려고 */
export const AIRCRAFT_TYPE = 'KF-21 보라매';
/** 시험 공통 정보 (ADAPT-Lite 시험 기록 형식) */
export const TEST_INFO = { name: '비상전원계통 통합시험', station: '최종조립 라인 · 전력계통 통합시험대', duration_s: 240, channels: 11, rate: '10 / 2 / 1 Hz' };

export interface Scenario {
  testId: string;                                   // API 경로에 쓰는 ID
  label: string;                                    // 화면 표시 (호기)
  source: string;                                   // 원본 DXC 시나리오 (발표·디버그용)
  apiId: string;                                    // 백엔드 요청 ID = DXC 원본 파일 이름 (서버가 그대로 받음, 정답 정보 없음)
  events: { delay: number; event: DiagnosisEvent }[];
}

export const SCENARIOS: Scenario[] = [
  { testId: 'KF21-015', label: '15호기', source: "DXC'11 Exp_1127_003", apiId: 'Exp_1127_003_pb_ADAPT-Lite', events: MOCK_NOMINAL },
  { testId: 'KF21-016', label: '16호기', source: "DXC'11 Exp_1127_001f", apiId: 'Exp_1127_001f_pb_ADAPT-Lite', events: MOCK_IT240 },
  { testId: 'KF21-017', label: '17호기', source: "DXC'11 Exp_1316", apiId: 'Exp_1316_pb_ADAPT-Lite', events: MOCK_CB280 },
  // 18호기: 센서로 구분 안 되는 고장 (EY275 vs FAN416) → 서버가 되묻고, 검사자가 챗으로 답하면 재판정. 목업은 임시로 17호기 것 재사용 (서버 붙으면 실제 결과)
  { testId: 'KF21-018', label: '18호기', source: "DXC'11 Exp_1323", apiId: 'Exp_1323_pb_ADAPT-Lite', events: MOCK_CB280 },
];

export const scenarioOf = (testId: string) => SCENARIOS.find(s => s.testId === testId) ?? SCENARIOS[0];
