import { useCallback, useReducer, useRef } from 'react';
import type {
  AgentStepEvent, ComponentState, ComponentStateEvent, DiagnosisEvent,
  PropagationEvent, ReportDraftEvent, VerdictEvent,
} from '../types';
import { sendChat, startDiagnosis } from '../api/diagnose';

export interface ChatLine { role: 'user' | 'assistant'; text: string }

export interface DiagnosisState {
  running: boolean;
  steps: AgentStepEvent[];                       // seq 별 최신 상태
  components: Record<string, ComponentStateEvent>;
  propagation: PropagationEvent | null;
  verdict: VerdictEvent | null;
  report: ReportDraftEvent | null;               // 검사성적서 초안 (마크다운)
  chat: ChatLine[];                              // 챗봇 대화
  chatBusy: boolean;
}

const initial: DiagnosisState = {
  running: false, steps: [], components: {}, propagation: null, verdict: null,
  report: null, chat: [], chatBusy: false,
};

type Action = { type: 'reset' } | { type: 'clear' } | { type: 'event'; e: DiagnosisEvent } | { type: 'chat.user'; text: string };

function reducer(s: DiagnosisState, a: Action): DiagnosisState {
  if (a.type === 'reset') return { ...initial, running: true, chat: s.chat };   // 대화는 유지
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
      return { ...s, report: e };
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

  const run = useCallback((testId: string) => {
    cancel.current?.();
    testRef.current = testId;
    dispatch({ type: 'reset' });
    cancel.current = startDiagnosis(testId, onEvent);
  }, [onEvent]);

  /** 챗봇 질문 → chat.message 로 답이 옴 */
  const chat = useCallback((message: string) => {
    cancelChat.current?.();
    dispatch({ type: 'chat.user', text: message });
    cancelChat.current = sendChat(testRef.current, message, onEvent);
  }, [onEvent]);

  /** 기체를 바꿀 때: 진행 중인 진단 취소 + 화면 초기화 */
  const clear = useCallback(() => {
    cancel.current?.(); cancelChat.current?.();
    cancel.current = cancelChat.current = null;
    dispatch({ type: 'clear' });
  }, []);

  return { state, run, chat, clear };
}
