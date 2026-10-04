import type { DiagnosisEvent } from '../types';
import { SCENARIOS, scenarioOf } from '../data/scenarios';

/* 진단 실행 → 이벤트 스트림.
   - .env.local 에 VITE_API_URL 이 있으면 실제 백엔드(SSE over fetch)
   - 없으면 목업 재생
   반환값은 취소 함수 */
const API_URL = import.meta.env.VITE_API_URL as string | undefined;
type OnEvent = (e: DiagnosisEvent) => void;
type OnError = (message: string) => void;
export const HAS_SERVER = !!API_URL;
/* 응답 없음 판정: 두 단계
   - 연결 전(첫 이벤트 오기 전): 20초 — 서버가 아예 없거나 주소가 틀린 경우
   - 연결 후: 150초 — HCX가 성적서를 쓰는 마지막 호출은 이벤트 없이 수십 초 걸릴 수 있음 (그 사이에 끊으면 시연 중 에러 화면) */
const CONNECT_MS = 20000;
const STALL_MS = 150000;

/** 화면은 KF21-0xx 로 보여 주고, 서버엔 DXC 원본 파일 이름으로 요청 (서버가 그대로 받음) */
const apiIdOf = (testId: string) => SCENARIOS.find(s => s.testId === testId)?.apiId ?? testId;

/** 서버가 만든 성적서는 원본 파일 이름(Exp_1316_pb_ADAPT-Lite)으로 기체를 적음 → 화면 이름(KF21-017 · 17호기)으로 바꿔서 보여 줌.
    `시험 데이터` 칸의 파일 이름은 출처니까 그대로 둠 */
export function localizeReport(md: string, testId: string): string {
  const sc = SCENARIOS.find(s => s.testId === testId);
  if (!sc) return md;
  return md.replace(`**${sc.apiId}**`, `**${sc.testId} (${sc.label})**`);
}

/** mock=true 면 서버가 있어도 목업 재생 (서버 장애 때 "목업으로 보기") */
export function startDiagnosis(testId: string, onEvent: OnEvent, onError?: OnError, mock = false): () => void {
  return API_URL && !mock
    ? streamSSE(`/api/tests/${encodeURIComponent(apiIdOf(testId))}/diagnose`, undefined, onEvent, onError)
    : replay(scenarioOf(testId).events, onEvent);
}

/** 질의응답 (챗봇). 백엔드가 없으면 안내 문구만 돌려줌 */
const mockChatReply = (q: string) =>
  `(목업) "${q}" — 백엔드가 연결되면 진단 결과와 성적서를 근거로 답변합니다. web/.env.local 에 VITE_API_URL 을 설정하세요.`;

export function sendChat(testId: string, message: string, onEvent: OnEvent, onError?: OnError): () => void {
  return API_URL
    ? streamSSE(`/api/tests/${encodeURIComponent(apiIdOf(testId))}/chat`, { message }, onEvent, onError)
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
function streamSSE(path: string, body: object | undefined, onEvent: OnEvent, onError?: OnError): () => void {
  const ctrl = new AbortController();
  let stall = 0, got = false;
  const arm = () => { window.clearTimeout(stall); stall = window.setTimeout(() => ctrl.abort(new Error('stall')), got ? STALL_MS : CONNECT_MS); };
  (async () => {
    arm();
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
        if (data) { got = true; arm(); onEvent(JSON.parse(data) as DiagnosisEvent); }
      }
    }
    window.clearTimeout(stall);
  })().catch(err => {
    window.clearTimeout(stall);
    if (err?.name === 'AbortError' && ctrl.signal.reason?.message !== 'stall') return;   // 사용자가 취소한 것
    console.error(err);
    const why = ctrl.signal.reason?.message === 'stall' ? `${(got ? STALL_MS : CONNECT_MS) / 1000}초 동안 서버 응답이 없습니다`
      : err instanceof TypeError ? `서버에 연결할 수 없습니다 (${API_URL})` : String(err?.message ?? err);
    onError?.(why);
  });
  return () => ctrl.abort();
}
