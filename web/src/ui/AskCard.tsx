import { useEffect, useRef } from 'react';
import type { AgentAskEvent } from '../types';

/* 되묻기 카드: 원인 후보가 둘이라 센서로 구분이 안 될 때 Agent가 검사자에게 점검 결과를 물어봄
   버튼을 누르면 서버 /answer 로 보내고 재판정 이벤트가 트레이스에 이어짐 */

interface Props {
  ask: AgentAskEvent;
  onAnswer: (askId: string, value: 'ok' | 'fault', label: string) => void;
  onSelect: (id: string | null) => void;
}

export function AskCard({ ask, onAnswer, onSelect }: Props) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [ask.ask_id]);   // 질문이 뜨면 보이게
  return (
    <section className="ask" aria-live="polite" ref={ref}>
      <p className="section-label">검사자 확인 필요</p>
      <p className="ask-q">{ask.question}</p>
      <p className="ask-cands">
        후보:{' '}
        {ask.candidates.map((c, i) => (
          <span key={c}>{i > 0 && ' · '}<button className="link-id mono" onClick={() => onSelect(c)}>{c}</button></span>
        ))}
      </p>
      <div className="ask-btns">
        {ask.options.map(o => (
          <button key={o.value} className={`btn ${o.value === 'fault' ? 'btn-fault' : 'btn-ok'}`}
            onClick={() => onAnswer(ask.ask_id, o.value, o.label)}>
            {o.value === 'fault' ? '✕' : '✓'} {o.label}
          </button>
        ))}
      </div>
    </section>
  );
}
