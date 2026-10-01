import { useEffect, useRef, useState } from 'react';
import type { ChatLine } from '../state/useDiagnosis';

/* 챗봇 도크: 사이드바 오른쪽 아래에 고정
   - 접으면 입력줄만 남고, 펼치면 대화가 위로 보임
   - 질문을 보내면 서버 /chat 으로 가고 chat.message 로 답이 옴 (백엔드 없으면 안내 문구)
   - 백엔드가 붙기 전이라 틀만: 보내기 → 답변 말풍선 */

interface Props { lines: ChatLine[]; busy: boolean; ready: boolean; onSend: (text: string) => void }

const HELLO = '진단 결과나 검사성적서에 대해 물어보세요. 예: "왜 CB280이 원인인가요?", "재시험 전에 뭘 확인해야 하나요?"';

export function ChatBox({ lines, busy, ready, onSend }: Props) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(true);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest' }); }, [lines.length, busy, open]);

  const send = () => { const t = text.trim(); if (!t || busy) return; onSend(t); setText(''); setOpen(true); };

  return (
    <section className={`chat ${open ? 'chat-open' : ''}`} aria-label="검사 Agent 질의응답">
      <header className="chat-head">
        <span className="chat-title"><i className="chat-dot" />검사 Agent</span>
        <span className="chat-status mono">{busy ? '답변 중…' : ready ? '진단 완료' : '진단 전'}</span>
        <button className="chat-fold" onClick={() => setOpen(o => !o)} title={open ? '접기' : '펼치기'} aria-expanded={open}>
          {/* 펼쳐져 있으면 ∨ (접기), 접혀 있으면 ∧ (펼치기) */}
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            {open ? <path d="M3 6l5 5 5-5" /> : <path d="M3 10l5-5 5 5" />}
          </svg>
        </button>
      </header>
      {open && (ready || lines.length > 0) && (
        <div className="chat-lines">
          {(ready || lines.length > 0) && <div className="chat-line chat-assistant">{HELLO}</div>}
          {lines.map((l, i) => <div key={i} className={`chat-line chat-${l.role}`}>{l.text}</div>)}
          {busy && <div className="chat-line chat-assistant chat-wait"><i /><i /><i /></div>}
          <div ref={endRef} />
        </div>
      )}
      <form className="chat-form" onSubmit={e => { e.preventDefault(); send(); }}>
        <input value={text} onChange={e => setText(e.target.value)} onFocus={() => setOpen(true)}
          placeholder={ready ? '질문을 입력하세요' : '모델 진단 후 질문해 주세요'} disabled={busy || !ready} aria-label="질문" />
        <button className="chat-send" type="submit" disabled={busy || !ready || !text.trim()} aria-label="보내기">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
        </button>
      </form>
    </section>
  );
}
