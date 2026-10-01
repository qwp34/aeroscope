import { useMemo, useState } from 'react';
import type { ReportDraftEvent } from '../types';

/* 검사성적서 초안 (서버가 보내는 마크다운). 접었다 펼 수 있음
   간단한 마크다운만 그림: #/##/### 제목, - 목록, 1. 목록, | 표 |, **굵게**, `코드`, > 인용, --- 구분선 */

function inline(s: string) {
  const parts = s.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((p, i) =>
    p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b>
    : p.startsWith('*') ? <i key={i}>{p.slice(1, -1)}</i>
    : p.startsWith('`') ? <code key={i} className="mono">{p.slice(1, -1)}</code>
    : p);
}

function render(md: string) {
  const lines = md.split('\n');
  const out: React.ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.trim()) continue;
    if (l.startsWith('|')) {                                  // 표: 연속된 | 줄
      const rows: string[][] = [];
      while (i < lines.length && lines[i].startsWith('|')) {
        const cells = lines[i].split('|').slice(1, -1).map(c => c.trim());
        if (!cells.every(c => /^-+$/.test(c))) rows.push(cells);
        i++;
      }
      i--;
      out.push(
        <table key={i} className="ev-table">
          <thead><tr>{rows[0].map((c, k) => <th key={k}>{c}</th>)}</tr></thead>
          <tbody>{rows.slice(1).map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j} className={j > 1 ? 'mono' : ''}>{inline(c)}</td>)}</tr>)}</tbody>
        </table>);
      continue;
    }
    const h = /^(#{1,3}) (.*)/.exec(l);
    if (h) { const T = (`h${h[1].length + 1}`) as 'h2' | 'h3' | 'h4'; out.push(<T key={i}>{inline(h[2])}</T>); continue; }
    if (/^---+$/.test(l)) { out.push(<hr key={i} />); continue; }
    if (l.startsWith('> ')) { out.push(<blockquote key={i}>{inline(l.slice(2))}</blockquote>); continue; }
    if (/^(- |\d+\. )/.test(l)) {
      const ordered = /^\d/.test(l);
      const items: string[] = [];
      while (i < lines.length && /^(- |\d+\. )/.test(lines[i])) { items.push(lines[i].replace(/^(- |\d+\. )/, '')); i++; }
      i--;
      const L = ordered ? 'ol' : 'ul';
      out.push(<L key={i}>{items.map((t, k) => <li key={k}>{inline(t)}</li>)}</L>);
      continue;
    }
    out.push(<p key={i}>{inline(l)}</p>);
  }
  return out;
}

export function ReportView({ report }: { report: ReportDraftEvent }) {
  const [open, setOpen] = useState(true);
  const body = useMemo(() => render(report.markdown), [report.markdown]);
  return (
    <section className="report">
      <header className="report-head">
        <div>
          <p className="section-label">검사성적서 초안</p>
          <span className="mono report-no">{report.report_no}</span>
        </div>
        <div className="report-btns">
          <button className="icon-btn" title="마크다운 복사" onClick={() => navigator.clipboard?.writeText(report.markdown)}>⧉</button>
          <button className="icon-btn" title={open ? '접기' : '펼치기'} onClick={() => setOpen(o => !o)}>{open ? '▾' : '▸'}</button>
        </div>
      </header>
      {open && <div className="report-body">{body}</div>}
    </section>
  );
}
