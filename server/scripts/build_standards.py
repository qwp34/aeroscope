"""FAA AC 43.13-1B 11장 PDF → data/standards/ac43_13_ch11.json (조항 단위 검색 조각).
사용: python scripts/build_standards.py <AC43_13_ch11.pdf>      (pip install pdfplumber 필요 — 서버 실행에는 불필요)
- 2단 편집: 단어 좌표로 왼쪽 단 → 오른쪽 단 순서로 읽고, 가운데 걸친 SECTION 제목 줄은 구분점으로 처리
- 쪽 머리말·쪽 번호 제거, 하이픈 줄바꿈 복원
- 조항 번호 보정: 본문 11-48~50(RELAYS 등)이 중복 표기 → 앞 조항보다 작으면 +1 (쪽 머리말 'Par 11-54'와 일치)
- 제외: 정비 전용(11-1~7 일반 점검·청소, 11-15~21 배터리 충전·동결·전해액), Section 7(전선 표), Section 20(기호), 숫자 위주 표 조각"""
import json, re, sys
from pathlib import Path
import pdfplumber

SRC = 'https://www.faasafety.gov/files/events/SO/SO35/2020/SO35100907/AC_43.13_Chapter_11_Electrical.pdf'
OUT = Path(__file__).resolve().parent.parent / 'data' / 'standards' / 'ac43_13_ch11.json'
SEC = re.compile(r'^SECTION\s+(\d+)\.?\s*(.*)$', re.I)
PAR = re.compile(r'^(\d{1,2})-(\d{1,3})\.\s+([A-Z].{2,120})')
JUNK = [re.compile(p) for p in (r'^\d{1,2}/\d{1,2}/\d{2}\s+AC 43\.13-1B', r'^AC 43\.13-1B', r'^Par \d+-\d+', r'^Page \d+-\d+', r'\[RESERVED\.?\]')]


def fix(t: str) -> str:
    t = re.sub(r'[\uf000-\uf8ff]', ' ', t)                       # PDF 기호 글꼴의 사용자 정의 문자 (점선 등)
    t = re.sub(r'\b\d{1,2}/\d{1,2}/\d{2}\b|\b11-\d+\.\s*(?:through\s*)?11-\d+\.(?=\s|$)', ' ', t)   # 날짜 머리말·[RESERVED] 번호
    return re.sub(r'\s+', ' ', re.sub(r'(\w)-\s+([a-z])', r'\1\2', t)).strip()


def page_lines(page) -> list[str]:
    """2단 페이지를 읽는 순서대로 줄 목록으로."""
    mid = page.width / 2
    rows: dict[int, list] = {}
    for w in page.extract_words(keep_blank_chars=False, use_text_flow=False):
        rows.setdefault(round(w['top'] / 3), []).append(w)
    out, left, right = [], [], []
    for k in sorted(rows):
        ws = sorted(rows[k], key=lambda w: w['x0'])
        text = ' '.join(w['text'] for w in ws)
        full = any(w['x0'] < mid - 4 < mid + 4 < w['x1'] for w in ws) or SEC.match(text) or text.startswith('CHAPTER')
        if full:
            out += left + right + [text]; left, right = [], []
        else:
            l = ' '.join(w['text'] for w in ws if w['x1'] <= mid + 4)
            r = ' '.join(w['text'] for w in ws if w['x1'] > mid + 4)
            if l: left.append(l)
            if r: right.append(r)
    return out + left + right


def parse(pdf: str) -> list[dict]:
    paras, sec_no, sec_title, prev = [], 0, '', 0
    with pdfplumber.open(pdf) as doc:
        pages = [page_lines(p) for p in doc.pages]
    for pi, lines in enumerate(pages, 1):
        for raw in lines:
            l = raw.strip()
            if not l or any(j.search(l) for j in JUNK):
                continue
            if (m := SEC.match(l)):
                sec_no, sec_title = int(m[1]), m[2].strip()
                continue
            if (m := PAR.match(l)) and int(m[1]) == 11:
                n = int(m[2]); orig = n
                if n <= prev:
                    n = prev + 1
                prev = n
                paras.append({'id': f'11-{n}', 'orig': f'11-{orig}' if orig != n else None, 'section': sec_no,
                              'section_title': sec_title, 'page': pi, 'lines': [re.sub(r'^\d{1,2}-\d{1,3}\.\s+', '', l)]})
                continue
            if paras:
                paras[-1]['lines'].append(l)
    for p in paras:
        p['title'], p['text'] = split_title(fix(' '.join(p.pop('lines'))))
        p['title'] = TITLE_FIX.get(p['id'], re.sub(r'\s*\d{1,2}/\d{1,2}/\d{2}\s*', ' ', p['title']).strip())
    return paras


TITLE_FIX = {'11-178': 'CRIMP ON TERMINAL LUGS AND SPLICES (pre-insulated crimp type)', '11-234': 'SPARE CONTACTS (Future Wiring)'}


def split_title(text: str) -> tuple[str, str]:
    """조항 제목(대문자)과 본문 분리. 제목 옆 칸에 본문이 먼저 끼어든 경우(11-34)도 대문자 토큰만 모아 제목으로."""
    toks = text.split(' ')
    cap = lambda t: re.fullmatch(r"[A-Z0-9(][A-Z0-9,\-/()&'.]*", t) is not None
    title, body, end = [], [], None
    for i, t in enumerate(toks[:25]):
        (title if cap(t) else body).append(t)
        if cap(t) and t.endswith('.') and len(t) > 2 and not re.fullmatch(r'[A-Z]\.', t):
            end = i; break
    if end is None or not title:
        return text[:40], text
    t = re.sub(r'(\w)- (\w)', r'\1\2', ' '.join(title)).rstrip('.')
    rest = re.sub(r'(\w)- ([a-z])', r'\1\2', ' '.join(body + toks[end + 1:]))
    return t, f'{t}. {rest}'


def chunk(paras: list[dict]) -> list[dict]:
    out = []
    for p in paras:
        n = int(p['id'].split('-')[1])
        if 1 <= n <= 7 or 15 <= n <= 21 or p['section'] in (7, 20):
            continue
        parts, buf, k = re.split(r'(?=\s[a-z]\.\s[A-Z])', p['text']), '', 0
        def push(t):
            nonlocal k
            t = t.strip()
            if len(t) < 60 or sum(c.isdigit() for c in t) / len(t) > 0.18:
                return
            out.append({'cid': p['id'] + (f'#{k}' if k else ''), 'id': p['id'], 'title': p['title'], 'section': p['section'],
                        'section_title': p['section_title'], 'page': p['page'], 'text': t})
            k += 1
        for s in parts:
            if len(buf + s) > 1300 and buf:
                push(buf); buf = s
            else:
                buf += s
        if buf:
            push(buf)
    return out


if __name__ == '__main__':
    paras = parse(sys.argv[1])
    chunks = chunk(paras)
    renum = [f"{p['orig']}→{p['id']} {p['title']}" for p in paras if p['orig']]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    json.dump({'source': 'FAA AC 43.13-1B (CHG 1), Chapter 11 Aircraft Electrical Systems', 'url': SRC,
               'note': '조항 번호 보정: ' + '; '.join(renum),
               'excluded': '정비 전용 11-1~7, 11-15~21, Section 7(전선 표), Section 20(기호), 숫자 위주 표 조각',
               'chunks': chunks}, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    print(f'조항 {len(paras)}개 → 검색 조각 {len(chunks)}개 저장: {OUT}\n번호 보정: {renum}')
