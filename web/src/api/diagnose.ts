import type { DiagnosisEvent } from '../types';
import { SCENARIOS, scenarioOf } from '../data/scenarios';

/* 진단 실행 → 이벤트 스트림.
   - .env.local 에 VITE_API_URL 이 있으면 실제 백엔드(SSE over fetch)
   - 없으면 목업 재생
   반환값은 취소 함수 */
const API_URL = import.meta.env.VITE_API_URL as string | undefined;
type OnEvent = (e: DiagnosisEvent) => void;

/** 화면은 KF21-0xx 로 보여 주고, 서버엔 DXC 원본 파일 이름으로 요청 (서버가 그대로 받음) */
const apiIdOf = (testId: string) => SCENARIOS.find(s => s.testId === testId)?.apiId ?? testId;

export function startDiagnosis(testId: string, onEvent: OnEvent): () => void {
  return API_URL
    ? streamSSE(`/api/tests/${encodeURIComponent(apiIdOf(testId))}/diagnose`, undefined, onEvent)
    : replay(scenarioOf(testId).events, onEvent);
}

/** 질의응답 (챗봇). 백엔드가 없으면 안내 문구만 돌려줌 */
const mockChatReply = (q: string) =>
  `(목업) "${q}" — 백엔드가 연결되면 진단 결과와 성적서를 근거로 답변합니다. web/.env.local 에 VITE_API_URL 을 설정하세요.`;

export function sendChat(testId: string, message: string, onEvent: OnEvent): () => void {
  return API_URL
    ? streamSSE(`/api/tests/${encodeURIComponent(apiIdOf(testId))}/chat`, { message }, onEvent)
    : replay([{ delay: 600, event: { type: 'chat.message', role: 'assistant', text: mockChatReply(message) } },
              { delay: 0, event: { type: 'run.complete' } }], onEvent);
}

function replay(events: { delay: number; event: DiagnosisEvent }[], onEvent: OnEvent): () => void {
  const timers: number[] = [];
  let t = 0;
  for (const { delay, event } of events) {
    t += delay;
    timers.push(window.setTimeout(() => onEvent(event), t));
  }
  return () => timers.forEach(clearTimeout);
}

/* POST 요청이라 EventSource(GET 전용) 대신 fetch 스트림을 직접 읽음 */
function streamSSE(path: string, body: object | undefined, onEvent: OnEvent): () => void {
  const ctrl = new AbortController();
  (async () => {
    const res = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { Accept: 'text/event-stream', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    if (!res.ok || !res.body) throw new Error(`요청 실패: HTTP ${res.status} (${path})`);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      let cut: number;
      while ((cut = buf.indexOf('\n\n')) >= 0) {           // SSE 메시지 구분자
        const chunk = buf.slice(0, cut); buf = buf.slice(cut + 2);
        const data = chunk.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join('\n');
        if (data) onEvent(JSON.parse(data) as DiagnosisEvent);
      }
    }
  })().catch(err => { if (err.name !== 'AbortError') console.error(err); });
  return () => ctrl.abort();
}
