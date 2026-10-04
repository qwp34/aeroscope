import { useEffect, useState } from 'react';

/* 조작법 안내
   - 처음 열면 3D 화면 위 가운데에 카드가 떠서 몇 번 은은하게 깜빡인 뒤 사라짐 (7초, 또는 화면을 만지면 바로)
   - 왼쪽 위 ? 버튼으로 언제든 다시 볼 수 있음 */

/* 아이콘: 마우스(좌·우·휠 강조), 방향키, 더블클릭 */
const SVG = { width: 18, height: 18, viewBox: '0 0 24 24', 'aria-hidden': true } as const;
function Mouse({ part }: { part: 'left' | 'right' | 'wheel' }) {
  return (
    <svg {...SVG} className="ic">
      <rect x="5" y="2" width="14" height="20" rx="7" className="ic-line" />
      <path d="M12 2v8M5 10h14" className="ic-line" />
      {part === 'left' && <path d="M12 2a7 7 0 0 0-7 7v1h7z" className="ic-fill" />}
      {part === 'right' && <path d="M12 2a7 7 0 0 1 7 7v1h-7z" className="ic-fill" />}
      {part === 'wheel' && <rect x="10.5" y="4.5" width="3" height="5" rx="1.5" className="ic-fill" />}
    </svg>
  );
}
function Keys() {
  return (
    <svg {...SVG} className="ic">
      {[[9, 3], [2, 12], [9, 12], [16, 12]].map(([x, y]) => <rect key={`${x}${y}`} x={x} y={y} width="6.5" height="6.5" rx="1.5" className="ic-line" />)}
      <path d="M12.25 4.6l-1.6 2h3.2zM4.1 15.25l2-1.6v3.2zM12.25 17.9l-1.6-2h3.2zM20.4 15.25l-2-1.6v3.2z" className="ic-fill" />
    </svg>
  );
}
function Dbl() {
  return (
    <svg {...SVG} className="ic">
      <circle cx="12" cy="12" r="2.2" className="ic-fill" />
      <circle cx="12" cy="12" r="5.5" className="ic-line" />
      <circle cx="12" cy="12" r="9" className="ic-line" opacity=".5" />
    </svg>
  );
}

interface Row { label: string; ways: { icon: React.ReactNode; text: string }[] }
const ROWS: Row[] = [
  { label: '회전', ways: [{ icon: <Mouse part="left" />, text: '좌클릭 드래그' }] },
  { label: '이동', ways: [{ icon: <Mouse part="right" />, text: '우클릭 드래그' }, { icon: <Keys />, text: '방향키' }] },
  { label: '확대', ways: [{ icon: <Mouse part="wheel" />, text: '휠 스크롤 (커서 쪽으로)' }] },
  { label: '포커스', ways: [{ icon: <Dbl />, text: '부품 더블클릭 → 그 부품으로 줌인' }] },
  { label: '전체 뷰', ways: [{ icon: <Dbl />, text: '빈 곳 더블클릭 (미니맵 ⌂ 도 같음)' }] },
];
/** 키보드 단축키 (키캡으로 표시) */
const KEYS: [string, string][] = [['Space', '진단 실행'], ['R', '전체 뷰'], ['1 2 3', '호기 선택'], ['F', '발표 모드 (크게)'], ['Esc', '선택·필터 해제']];
const AUTO_HIDE_MS = 7000;

export function ControlsHint({ viewport }: { viewport: React.RefObject<HTMLElement | null> }) {
  const [show, setShow] = useState(true);
  const [intro, setIntro] = useState(true);              // 처음 자동으로 뜬 상태 (깜빡임 + 자동 닫힘)

  useEffect(() => {
    if (!show || !intro) return;
    const t = window.setTimeout(() => setShow(false), AUTO_HIDE_MS);
    const el = viewport.current;
    const dismiss = () => setShow(false);                // 화면을 만지기 시작하면 바로 치움
    el?.addEventListener('pointerdown', dismiss);
    el?.addEventListener('wheel', dismiss, { passive: true });
    return () => { window.clearTimeout(t); el?.removeEventListener('pointerdown', dismiss); el?.removeEventListener('wheel', dismiss); };
  }, [show, intro, viewport]);

  const toggle = () => { setIntro(false); setShow(s => !s); };
  const close = () => { setIntro(false); setShow(false); };

  // ? 버튼은 항상 같은 자리. 카드가 열리면 버튼을 감싸면서 펼쳐짐 (버튼이 카드 머리글의 일부가 됨)
  const help = (
    <button className={`ctrl-help${show ? ' is-on' : ''}`} onClick={toggle} title="조작법" aria-label="조작법 보기" aria-expanded={show}>?</button>
  );
  if (!show) return help;
  return (
    <div className={`ctrl-toast${intro ? ' is-intro' : ''}`} role="dialog" aria-label="조작법">
      <div className="ctrl-toast-head">
        {help}
        <span className="ctrl-toast-title">조작법</span>
        <button className="icon-btn" onClick={close} aria-label="닫기">✕</button>
      </div>
      <div className="ctrl-keys">
        {KEYS.map(([k, v]) => <span key={k} className="way"><kbd>{k}</kbd>{v}</span>)}
      </div>
      <dl>
        {ROWS.map(r => (
          <div key={r.label}>
            <dt>{r.label}</dt>
            <dd>{r.ways.map((w, i) => <span key={i} className="way">{w.icon}{w.text}</span>)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
