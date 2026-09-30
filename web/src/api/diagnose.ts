import type { DiagnosisEvent } from '../types';
import { SCENARIOS, scenarioOf } from '../data/scenarios';

/* 진단 실행 → 이벤트 스트림.
   - .env.local 에 VITE_API_URL 이 있으면 실제 백엔드(SSE over fetch)
   - 없으면 목업 재생
   반환값은 취소 함수 */
const API_URL = import.meta.env.VITE_API_URL as string | undefined;

export function startDiagnosis(testId: string, onEvent: (e: DiagnosisEvent) => void): () => void {
  return API_URL ? streamFromServer(testId, onEvent) : replayMock(testId, onEvent);
}

function replayMock(testId: string, onEvent: (e: DiagnosisEvent) => void): () => void {
  const timers: number[] = [];
  let t = 0;
  for (const { delay, event } of scenarioOf(testId).events) {
    t += delay;
    timers.push(window.setTimeout(() => onEvent(event), t));
  }
  return () => timers.forEach(clearTimeout);
}

/* POST 요청이라 EventSource(GET 전용) 대신 fetch 스트림을 직접 읽음 */
function streamFromServer(testId: string, onEvent: (e: DiagnosisEvent) => void): () => void {
  const ctrl = new AbortController();
  (async () => {
    // 화면은 KF21-0xx 로 보여 주고, 서버엔 DXC 원본 파일 이름으로 요청 (서버가 그대로 받음)
    const apiId = SCENARIOS.find(s => s.testId === testId)?.apiId ?? testId;   // 목록에 없으면 받은 ID 그대로
    const res = await fetch(`${API_URL}/api/tests/${encodeURIComponent(apiId)}/diagnose`, {
      method: 'POST',
      headers: { Accept: 'text/event-stream' },
      signal: ctrl.signal,
    });
    if (!res.ok || !res.body) throw new Error(`진단 요청 실패: HTTP ${res.status}`);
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
