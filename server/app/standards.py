"""FAA AC 43.13-1B 11장(항공기 전기계통) 조항 검색 — BM25 + 한→영 용어 사전.
- search(query)        : 한국어/영어 질의 → 관련 조항 조각 (점수순)
- cite_for(dg)         : 진단 결과(원인·측정 이상 부품 종류)에 맞는 근거 조항 (결정론)
데이터: data/standards/ac43_13_ch11.json (scripts/build_standards.py 로 생성). 없으면 available=False."""
from __future__ import annotations
import json, math, os, re
from collections import Counter
from functools import lru_cache
from pathlib import Path

PATH = Path(os.environ.get('STANDARDS_PATH') or Path(__file__).resolve().parent.parent / 'data' / 'standards' / 'ac43_13_ch11.json')
SOURCE = 'FAA AC 43.13-1B'

KO2EN = {
    '차단기': 'circuit breaker breakers', '서킷브레이커': 'circuit breaker', '접촉기': 'relay relays contactor', '릴레이': 'relay relays',
    '인버터': 'static power converter inverter', '변환기': 'power converter', '팬': 'fan motor', '모터': 'motor', '배터리': 'battery',
    '버스': 'bus bar', '커넥터': 'connector connectors', '단자': 'terminal terminals', '압착': 'crimp crimping', '배선': 'wire wiring',
    '전선': 'wire wires', '접지': 'ground grounding', '본딩': 'bonding', '스위치': 'switch switches', '퓨즈': 'fuse fuses',
    '전압': 'voltage', '전류': 'current', '부하': 'load loads', '과열': 'overheat heat temperature', '온도': 'temperature',
    '트립': 'trip tripped reason', '교체': 'replace replacement', '점검': 'inspect inspection check', '저항': 'resistance',
    '접점': 'contacts contact', '코일': 'coil', '절연': 'insulation', '차폐': 'shield shielding', '진동': 'vibration',
    '부식': 'corrosion', '정격': 'rating rated', '단선': 'open circuit broken', '단락': 'short circuit', '센서': 'sensor',
    '계측': 'instrument', '설치': 'installation install', '리셋': 'reset', '재장착': 'reinstall install', '납땜': 'solder',
    '케이블': 'cable', '하네스': 'harness bundle', '보호': 'protection protective', '용량': 'capacity rating', '여유': 'margin',
    '조임': 'tight torque', '토크': 'torque', '헐거': 'loose', '느슨': 'loose', '아크': 'arcing arc', '수분': 'moisture',
}
KIND_QUERY = {        # 부품 종류 → (근거 조항 검색어, 우선 조항, 인용할 문장 단서)
    'breaker': ('circuit breaker trip investigate reason replacement', '11-104', 'investigate the reason'),
    'relay':   ('relay contactor dropout low voltage contacts coil', '11-54', 'dropout under low system voltage'),
    'inverter': ('static power converter inverter cooling ventilation', '11-34', 'adequate ventilation'),
    'motor':   ('circuit breaker rating load wire', '11-48', 'cumulative rating of all loads'),
    'load':    ('circuit breaker rating load wire', '11-48', 'cumulative rating of all loads'),
    'battery': ('battery installation grounding lead', None, None),
    'sensor':  ('crimp terminal resistance corrosion', '11-178', 'not tight enough'),
}
KIND_KO = {
    'breaker': '차단기는 교체하기 전에 개방(트립) 원인부터 조사해야 함',
    'relay': '릴레이·접촉기는 전기로 동작하는 스위치라 계통 전압이 낮으면 떨어질(개방) 수 있음 → 코일 전압·접점 확인',
    'inverter': '정지형 전력변환기(인버터)는 냉각 통풍이 충분한 위치에 장착해야 함',
    'motor': '부하 회로 보호장치는 배선 허용 전류와 연결 부하 합계 중 낮은 쪽보다 먼저 열리도록 정격을 정해야 함',
    'load': '부하 회로 보호장치는 배선 허용 전류와 연결 부하 합계 중 낮은 쪽보다 먼저 열리도록 정격을 정해야 함',
    'battery': '배터리 장착 기준',
    'sensor': '압착이 충분히 조이지 않은 단자는 부식으로 저항이 커짐 → 계측 신호선·단자 결합 확인',
}
STOP = set('the a an of to and or in on for be is are as by with that this it at from should not may can which when if any all must'.split())


def kind_of(comp: str) -> str:
    if comp.startswith('CB'):
        return 'breaker'
    if comp.startswith('EY'):
        return 'relay'
    if comp.startswith('INV'):
        return 'inverter'
    if comp.startswith('FAN'):
        return 'motor'
    if comp.startswith(('AC', 'DC')):
        return 'load'
    if comp.startswith('BAT'):
        return 'battery'
    return 'sensor'


def _stem(w: str) -> str:
    for suf in ('ings', 'ing', 'ed', 'es', 's'):
        if len(w) > len(suf) + 3 and w.endswith(suf):
            return w[:-len(suf)]
    return w


def tokens(text: str) -> list[str]:
    return [_stem(w) for w in re.findall(r'[a-z][a-z0-9]+', text.lower()) if w not in STOP]


def translate(query: str) -> str:
    """한국어 용어·부품 ID를 영어 검색어로 보강."""
    extra = [en for ko, en in KO2EN.items() if ko in query]
    for comp in re.findall(r'\b(CB\d+|EY\d+|INV\d|FAN\d+|AC\d+|DC\d+|BAT\d)\b', query.upper()):
        extra.append(KIND_QUERY[kind_of(comp)][0])
    return query + ' ' + ' '.join(extra)


class Index:
    def __init__(self, chunks: list[dict], k1=1.5, b=0.75):
        self.chunks, self.k1, self.b = chunks, k1, b
        self.docs = [Counter(tokens(c['title'] + ' ' + c['title'] + ' ' + c['text'])) for c in chunks]
        self.len = [sum(d.values()) for d in self.docs]
        self.avg = sum(self.len) / max(len(self.len), 1)
        df = Counter(t for d in self.docs for t in d)
        n = len(chunks)
        self.idf = {t: math.log(1 + (n - f + 0.5) / (f + 0.5)) for t, f in df.items()}

    def search(self, query: str, k=3) -> list[dict]:
        q = tokens(translate(query))
        scores = []
        for i, d in enumerate(self.docs):
            s = 0.0
            for t in set(q):
                f = d.get(t)
                if f:
                    s += self.idf[t] * f * (self.k1 + 1) / (f + self.k1 * (1 - self.b + self.b * self.len[i] / self.avg))
            if s > 0:
                scores.append((s, i))
        out, seen = [], set()
        for s, i in sorted(scores, reverse=True):
            c = self.chunks[i]
            if c['id'] in seen:
                continue
            seen.add(c['id'])
            out.append({**c, 'score': round(s, 2)})
            if len(out) == k:
                break
        return out


@lru_cache(maxsize=1)
def _index(path: str = str(PATH)) -> Index | None:
    p = Path(path)
    if not p.exists():
        return None
    return Index(json.loads(p.read_text(encoding='utf-8'))['chunks'])


def available() -> bool:
    return _index() is not None


def search(query: str, k=3) -> list[dict]:
    ix = _index()
    return ix.search(query, k) if ix else []


def quote(chunk: dict, query: str, n=240, hint: str | None = None) -> str:
    """조각에서 인용할 문장: hint가 들어간 문장, 없으면 질의와 가장 많이 겹치는 문장 (최대 n자)."""
    q = set(tokens(translate(query)))
    sents = [re.sub(r'\s+[a-z0-9]{1,2}\.$', '', s.strip()) for s in re.split(r'(?<=[.;])\s+(?=[A-Z(])', chunk['text'])]
    sents = [s for s in sents if len(s) > 25]
    if not sents:
        return chunk['text'][:n]
    hinted = [s for s in sents if hint and hint.lower() in s.lower()]
    best = hinted[0] if hinted else max(sents, key=lambda s: (len(q & set(tokens(s))), -abs(len(s) - 150)))
    return best if len(best) <= n else best[:n].rsplit(' ', 1)[0] + ' …'


def by_id(cid: str) -> dict | None:
    """조항 번호의 조각들을 하나로 합쳐 반환."""
    ix = _index()
    parts = [c for c in ix.chunks if c['id'] == cid] if ix else []
    return {**parts[0], 'text': ' '.join(p['text'] for p in parts)} if parts else None


def cite(comp: str) -> dict | None:
    kind = kind_of(comp)
    q, pref, hint = KIND_QUERY[kind]
    hit = (by_id(pref) if pref else None) or next(iter(search(q, 1)), None)
    if not hit:
        return None
    return {'id': hit['id'], 'title': hit['title'], 'page': hit.get('page'), 'source': SOURCE,
            'quote_en': quote(hit, q, hint=hint if hit['id'] == pref else None), 'summary_ko': KIND_KO[kind], 'for': comp}


def cite_for(dg) -> list[dict]:
    """원인 부품 → 해당 종류 조항, 측정 이상 → 커넥터·단자 조항. 같은 조항은 한 번만."""
    comps = list(dg.cause) + ([dg.suspect] if dg.suspect else [])
    out, seen = [], set()
    for c in comps:
        x = cite(c)
        if x and x['id'] not in seen:
            seen.add(x['id']); out.append(x)
    return out


def section_md(cites: list[dict]) -> str:
    if not cites:
        return ''
    L = ['## 근거 조항 (FAA AC 43.13-1B 11장)']
    for c in cites:
        L.append(f"- **{c['id']} {c['title']}** ({c['for']}) — {c['summary_ko']}")
        L.append(f"  > \"{c['quote_en']}\"")
    return '\n'.join(L)


def with_citations(md: str, cites: list[dict]) -> str:
    """성적서 끝(각주 앞)에 근거 조항 섹션을 붙인다. HCX가 쓴 근거 섹션은 서버 것으로 교체."""
    md = re.sub(r'\n#+\s*근거\s*조항[^\n]*\n(?:(?!\n#|\n---)[\s\S])*', '\n', md)
    sec = section_md(cites)
    if not sec:
        return md
    if '\n---\n' in md:
        a, b = md.rsplit('\n---\n', 1)
        return f'{a.rstrip()}\n\n{sec}\n\n---\n{b}'
    return f'{md.rstrip()}\n\n{sec}\n'
