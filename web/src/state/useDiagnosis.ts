import { useCallback, useReducer, useRef } from 'react';
import type { AgentStepEvent, ComponentState, ComponentStateEvent, DiagnosisEvent, PropagationEvent, VerdictEvent } from '../types';
import { startDiagnosis } from '../api/diagnose';

export interface DiagnosisState {
  running: boolean;
  steps: AgentStepEvent[];                       // seq 별 최신 상태
  components: Record<string, ComponentStateEvent>;
  propagation: PropagationEvent | null;
  verdict: VerdictEvent | null;
}

const initial: DiagnosisState = { running: false, steps: [], components: {}, propagation: null, verdict: null };

type Action = { type: 'reset' } | { type: 'clear' } | { type: 'event'; e: DiagnosisEvent };

function reducer(s: DiagnosisState, a: Action): DiagnosisState {
  if (a.type === 'reset') return { ...initial, running: true };
  if (a.type === 'clear') return initial;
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
    case 'run.complete':
      return { ...s, running: false };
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

  const run = useCallback((testId: string) => {
    cancel.current?.();
    dispatch({ type: 'reset' });
    cancel.current = startDiagnosis(testId, e => dispatch({ type: 'event', e }));
  }, []);

  /** 기체를 바꿀 때: 진행 중인 진단 취소 + 화면 초기화 */
  const clear = useCallback(() => {
    cancel.current?.();
    cancel.current = null;
    dispatch({ type: 'clear' });
  }, []);

  return { state, run, clear };
}
