import type { ReactNode } from 'react';
import type { ComponentState } from '../types';

/* 에이전트 로그 한 줄에서 핵심만 색으로 띄우기
   - 부품 ID       → 그 부품 판정 색 (원인 빨강 / 영향 노랑 / 측정 이상 파랑 / 그 외 흰색 굵게)
   - 값 변화 a→b    → 0으로 떨어지면 빨강, 바뀌면 노랑, 그대로면 흰색
   - 증감 (+5.4 A)  → 노랑
   - 판단 문구      → '측정 이상'은 파랑, '영향'은 노랑, '이상 없음·전파 없음' 등은 초록
   - 그 밖의 숫자   → 흰색 */

const UNIT = String.raw`(?:\s?(?:V|A|°[CF]|RPM|s|ch))?`;
const NUM = String.raw`[+\-−]?\d+(?:\.\d+)?`;
const EDGE = String.raw`(?<![\w\-.])`;           // 문서번호(ATR-2026-...)·ID 속 숫자는 건드리지 않게
const END = String.raw`(?![\w\-])`;
const RE = new RegExp(
  [
    String.raw`(측정 이상 아님|측정 이상 없음|이상 없음|전파 없음|변화 없음|값 일치|측정 이상|측정 오류|판정 보류|영향)`,  // 1 문구
    String.raw`${EDGE}(${NUM}\s?→\s?${NUM}${UNIT})`,                                                                     // 2 변화
    String.raw`(\([+\-−]\d+(?:\.\d+)?${UNIT}\)|${EDGE}[+\-−]\d+(?:\.\d+)?\s?(?:V|A|°[CF]|RPM)${END})`,                        // 3 증감
    String.raw`\b(AC483|BAT2|INV2|DC485|FAN416|CB\d{3}|EY\d{3}|ESH\d{3}A?|ISH\d{3}|IT\d{3}|ST\d{3}|TE\d{3}|E\d{3})\b`,   // 4 부품 ID
    String.raw`${EDGE}(\d+(?:\.\d+)?${UNIT})${END}`,                                                                    // 5 숫자
  ].join('|'),
  'g',
);

const PHRASE: Record<string, string> = {
  '측정 이상 아님': 'hl-ok', '측정 이상 없음': 'hl-ok', '이상 없음': 'hl-ok', '전파 없음': 'hl-ok', '변화 없음': 'hl-ok', '값 일치': 'hl-ok',
  '측정 이상': 'hl-suspect', '측정 오류': 'hl-suspect', '판정 보류': 'hl-suspect', '영향': 'hl-affect',
};
const num = (s: string) => parseFloat(s.replace('−', '-'));

/** 한 줄에서 가장 심각한 결과: cause(원인·0으로 떨어짐) > suspect(측정 이상) > affect(영향·값 변화) > ok(이상 없음) > 없음
    트레이스 왼쪽 띠 색에 씀 — 어느 단계에서 문제가 드러났는지 스캔 중에도 보이게 */
export type Severity = 'cause' | 'suspect' | 'affect' | 'ok' | null;
export function severityOf(text: string, stateOf: (id: string) => ComponentState | undefined): Severity {
  const rank: Record<string, number> = { 'hl-cause': 4, 'hl-suspect': 3, 'hl-affect': 2, 'hl-change': 2, 'hl-ok': 1 };
  let best = 0;
  for (const cls of classesOf(text, stateOf)) best = Math.max(best, rank[cls] ?? 0);
  return best === 4 ? 'cause' : best === 3 ? 'suspect' : best === 2 ? 'affect' : best === 1 ? 'ok' : null;
}

function classesOf(text: string, stateOf: (id: string) => ComponentState | undefined): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(RE)) {
    const [, phrase, change, delta, id] = m;
    if (phrase) out.push(PHRASE[phrase]);
    else if (change) { const [a, b] = change.split('→').map(num); out.push(b === 0 ? 'hl-cause' : a === b ? 'hl-num' : 'hl-change'); }
    else if (delta) out.push('hl-change');
    else if (id) { const st = stateOf(id); out.push(st === 'cause' ? 'hl-cause' : st === 'affect' ? 'hl-affect' : st === 'suspect' ? 'hl-suspect' : 'hl-id'); }
  }
  return out;
}

export function highlight(text: string, stateOf: (id: string) => ComponentState | undefined): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(RE)) {
    const i = m.index ?? 0;
    if (i > last) out.push(text.slice(last, i));
    const [all, phrase, change, delta, id, plain] = m;
    let cls = 'hl-num';
    if (phrase) cls = PHRASE[phrase];
    else if (change) {
      const [a, b] = change.split('→').map(num);
      cls = b === 0 ? 'hl-cause' : a === b ? 'hl-num' : 'hl-change';
    } else if (delta) cls = 'hl-change';
    else if (id) {
      const st = stateOf(id);
      cls = st === 'cause' ? 'hl-cause' : st === 'affect' ? 'hl-affect' : st === 'suspect' ? 'hl-suspect' : 'hl-id';
    } else if (plain) cls = 'hl-num';
    out.push(<b key={i} className={`hl ${cls}`}>{all}</b>);
    last = i + all.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
