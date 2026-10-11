/* ─────────────────────────────────────────────────────────────
   Aeroscope 공용 타입
   - 계통 매핑(mapping.json)과 백엔드 SSE 이벤트 계약을 한곳에 정의
   - 오빠(백엔드)와 맞춘 API 계약이 바뀌면 여기만 고치면 됨
   ───────────────────────────────────────────────────────────── */

/** 부품 판정 상태 = 화면 색 */
export type ComponentState =
  | 'cause'    // 🔴 원인 부품 (불량)
  | 'affect'   // 🟡 영향 부품 (부품 자체는 정상, 재시험 필요)
  | 'suspect'  // 🔵 측정 이상 의심 (제품 판정 보류)
  | 'ok'       // 🟢 정상
  | 'off';     // ⚫ 미연동 계통

/** 화면에 보여주는 상태 = 판정 상태 + '미점검'
    'pending' 은 백엔드가 보내는 값이 아니라 화면 전용 (진단 전, 또는 스캔이 아직 안 지나간 부품) */
export type ViewState = ComponentState | 'pending';

/** 부품 종류 = 3D 형상 */
export type PartKind =
  | 'battery' | 'breaker' | 'relay' | 'inverter' | 'fan' | 'load' | 'sensor';

/** 계통 매핑의 부품 하나 */
export interface MappingNode {
  id: string;                          // ADAPT 부품 ID (예: CB280)
  name: string;                        // 한글 이름
  kind: PartKind;
  zone?: string;                       // 배치 구역 (예: 전자장비 베이)
  pos: [number, number, number];       // 기체 좌표 (미터, +z = 기수, +y = 위)
  sensors?: string[];                  // 이 부품을 보는 센서 ID
  placeholder?: boolean;               // true = 좌표 아직 임시값 (배치 도구로 확정 필요)
}

/** 배선 한 줄 (전기가 from → to 로 흐름) */
export interface MappingEdge {
  from: string;
  to: string;
  verified: boolean;                   // false = ADAPT 계통도로 아직 확인 안 됨
}

export interface Mapping {
  aircraft: string;
  units: 'm';
  note: string;
  nodes: MappingNode[];
  edges: MappingEdge[];
}

/* ───────── 백엔드 SSE 이벤트 (POST /api/tests/:testId/diagnose) ───────── */

export interface AgentStepEvent {
  type: 'agent.step';
  seq: number;
  tool:
    | 'load_test_data' | 'detect_anomaly' | 'isolate_fault' | 'propagate_effect'
    | 'check_sensor_consistency' | 'recommend_inspection' | 'search_standard' | 'generate_report';   // search_standard: FAA AC 43.13-1B 기준 조항 검색
  status: 'running' | 'done' | 'failed';
  elapsed_ms?: number;
  summary?: string;
}

export interface Evidence {
  sensor: string;
  t: number;          // 초
  from: number;
  to: number;
  unit: string;
  note?: string;
}

export interface ComponentStateEvent {
  type: 'component.state';
  component_id: string;
  state: ComponentState;
  confidence: number;   // 이 부품이 불량 원인일 확률 (0~1). 영향 부품은 낮게 나옴
  evidence: Evidence[];
  reason: string;
}

export interface PropagationEvent {
  type: 'propagation';
  cause: string;
  path: [string, string][];   // 전파 순서대로의 배선
  affected: string[];
}

export interface VerdictEvent {
  type: 'verdict';
  result: 'pass' | 'fail' | 'hold';
  text: string;
}

export interface ReportDraftEvent {
  type: 'report.draft';
  report_no: string;
  markdown: string;
}

export interface RunCompleteEvent {
  type: 'run.complete';
}

/* ───────── 계약 확장: 질의응답 (웹에서 먼저 틀을 잡음, 백엔드가 맞춰 붙임) ───────── */

/** 서버 되묻기: 센서로 구분 안 되는 부품 쌍이면 verdict 직전에 옴. 웹은 질문을 챗 말풍선으로 보여 주고, 답은 /chat 으로 보냄 */
export interface AgentAskEvent {
  type: 'agent.ask';
  ask_id: string;
  check: string;
  candidates: string[];
  question: string;
  options?: { value: string; label: string }[];
}

/** 질의응답 답변. POST /api/tests/:testId/chat { message } → SSE 로 chat.message 뒤 run.complete */
export interface ChatMessageEvent {
  type: 'chat.message';
  role: 'assistant';
  text: string;
}

export type DiagnosisEvent =
  | AgentStepEvent | ComponentStateEvent | PropagationEvent
  | VerdictEvent | ReportDraftEvent | RunCompleteEvent
  | ChatMessageEvent | AgentAskEvent;
