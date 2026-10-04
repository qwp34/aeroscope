import { useCallback, useReducer, useRef } from 'react';
import type {
  AgentStepEvent, ComponentState, ComponentStateEvent, DiagnosisEvent,
  PropagationEvent, ReportDraftEvent, VerdictEvent,
} from '../types';
import { HAS_SERVER, localizeReport, sendChat, startDiagnosis } from '../api/diagnose';

export interface ChatLine { role: 'user' | 'assistant'; text: string }

export interface DiagnosisState {
  running: boolean;
  steps: AgentStepEvent[];                       // seq 별 최신 상태
  components: Record<string, ComponentStateEvent>;
  propagation: PropagationEvent | null;
  verdict: VerdictEvent | null;
  report: ReportDraftEvent | null;               // 검사성적서 초안 (마크다운)
  testId: string;                                // 지금 진단 중인 호기 (성적서 표기 치환용)
  chat: ChatLine[];                              // 챗봇 대화
  chatBusy: boolean;
  error: string | null;                          // 서버 연결 실패 등 (트레이스에 표시)
  stopped: boolean;                              // 검사자가 중간에 중지함
  mock: boolean;                                 // 이번 실행이 목업인지 (서버 있는데 목업으로 돌릴 때 표시)
}

const initial: DiagnosisState = {
  running: false, steps: [], components: {}, propagation: null, verdict: null,
  report: null, chat: [], chatBusy: false, error: null, mock: !HAS_SERVER, testId: '', stopped: false,
};

type Action = { type: 'reset'; mock: boolean; testId: string } | { type: 'stop' } | { type: 'clear' } | { type: 'event'; e: DiagnosisEvent } | { type: 'chat.user'; text: string } | { type: 'error'; message: string };

function reducer(s: DiagnosisState, a: Action): DiagnosisState {
  if (a.type === 'reset') return { ...initial, running: true, chat: s.chat, mock: a.mock, testId: a.testId };   // 대화는 유지
  if (a.type === 'error') return { ...s, running: false, chatBusy: false, error: a.message };
  if (a.type === 'stop')                         // 사용자가 중지: 돌던 단계는 '중지됨'으로, 결과는 거기까지만
    return { ...s, running: false, chatBusy: false, stopped: true,
      steps: s.steps.map(st => st.status === 'running' ? { ...st, status: 'failed' as const, summary: '검사자가 중지함' } : st) };
  if (a.type === 'clear') return initial;
  if (a.type === 'chat.user') return { ...s, chat: [...s.chat, { role: 'user', text: a.text }], chatBusy: true };
  const e = a.e;
  switch (e.type) {
    case 'agent.step': {
      const steps = s.steps.filter(x => x.seq !== e.seq).concat(e).sort((x, y) => x.seq - y.seq);
      return { ...s, steps };
    }
    case 'component.state':
      return { ...s, components: { ...s.components, [e.component_id]: e } };
    case 'propagation':
      return { ...s, propagation: e };
    case 'verdict':
      return { ...s, verdict: e };
    case 'report.draft':
      return { ...s, report: { ...e, markdown: localizeReport(e.markdown, s.testId) } };
    case 'agent.ask':                              // 서버 질문 → 챗 말풍선 (검사자는 챗 입력으로 답함)
      return { ...s, chat: [...s.chat, { role: 'assistant', text: e.question }] };
    case 'chat.message':
      return { ...s, chat: [...s.chat, { role: 'assistant', text: e.text }], chatBusy: false };
    case 'run.complete':
      return { ...s, running: false, chatBusy: false };
    default:
      return s;
  }
}

/** 부품 ID → 화면 상태 (판정 없으면 ok) */
export function stateOf(d: DiagnosisState, id: string): ComponentState {
  return d.components[id]?.state ?? 'ok';
}

export function useDiagnosis() {
  const [state, dispatch] = useReducer(reducer, initial);
  const cancel = useRef<(() => void) | null>(null);
  const cancelChat = useRef<(() => void) | null>(null);
  const testRef = useRef<string>('');
  const onEvent = useCallback((e: DiagnosisEvent) => dispatch({ type: 'event', e }), []);

  const onError = useCallback((message: string) => dispatch({ type: 'error', message }), []);

  /** mock=true: 서버가 있어도 목업으로 (서버 장애 때 발표 이어 가기용) */
  const run = useCallback((testId: string, mock = false) => {
    cancel.current?.();
    testRef.current = testId;
    dispatch({ type: 'reset', mock: mock || !HAS_SERVER, testId });
    cancel.current = startDiagnosis(testId, onEvent, onError, mock);
  }, [onEvent, onError]);

  /** 챗봇 질문 → chat.message 로 답이 옴 */
  const chat = useCallback((message: string) => {
    cancelChat.current?.();
    dispatch({ type: 'chat.user', text: message });
    cancelChat.current = sendChat(testRef.current, message, onEvent, onError);
  }, [onEvent]);

  /** 진단 중지: 스트림(또는 목업 타이머)을 끊고 지금까지 결과는 남김 */
  const stop = useCallback(() => {
    cancel.current?.(); cancel.current = null;
    dispatch({ type: 'stop' });
  }, []);

  /** 기체를 바꿀 때: 진행 중인 진단 취소 + 화면 초기화 */
  const clear = useCallback(() => {
    cancel.current?.(); cancelChat.current?.();
    cancel.current = cancelChat.current = null;
    dispatch({ type: 'clear' });
  }, []);

  return { state, run, stop, chat, clear };
}
