"""HCX가 진단 도구를 스스로 골라 호출하는 에이전트 루프.
원칙: 판정(어느 부품이 불량인가)은 진단 엔진 결과만 쓴다. HCX는 도구 호출 순서 판단, 성적서 서술, 되묻기, 질의응답 담당.
성적서의 모든 숫자는 도구 결과와 대조하고, 하나라도 없는 숫자면 템플릿 성적서로 바꾼다."""
from __future__ import annotations
import json, re
from datetime import date
from aeroscope_engine.diagnose import Diagnosis
from aeroscope_engine.topology import NAMES
from .events import CORE, METHOD_KO, INSPECT_FIRST, summary_of, report_markdown, report_no
from .hcx import HCX, HCXError
from . import standards

TOOL_DESC = {
    'load_test_data': '시험 데이터를 적재하고 길이·채널 수·결측 채널을 확인한다.',
    'detect_anomaly': '시험 초기 기준 대비 이상이 생긴 시각과 변한 센서(기준값→이후값)를 찾는다.',
    'isolate_fault': '고장 지문·물리 규칙·ML로 원인 부품 후보와 신뢰도를 구한다. 판정의 근거.',
    'propagate_effect': '전력 계통 그래프에서 원인 부품 하류의 영향 부품을 구한다.',
    'check_sensor_consistency': '변화가 제품 불량인지 센서(계측) 이상인지 물리적 일관성으로 판별한다.',
    'recommend_inspection': '센서로 구분되지 않는 후보가 있으면 검사자 점검 순서를 제시한다.',
}
SEARCH_DESC = ('FAA AC 43.13-1B 11장(항공기 전기계통 정비·장착 기준)에서 관련 조항을 검색한다. '
               '원인 부품의 조치 근거나 검사자 질문의 기준을 찾을 때 쓴다. query는 영어 키워드 권장 (예: circuit breaker trip reason).')
SEARCH_TOOL = {'type': 'function', 'function': {'name': 'search_standard', 'description': SEARCH_DESC,
               'parameters': {'type': 'object', 'properties': {'query': {'type': 'string', 'description': '검색어'}}, 'required': ['query']}}}
TOOLS = [{'type': 'function', 'function': {'name': n, 'description': d,
                                           'parameters': {'type': 'object', 'properties': {}, 'required': []}}}
         for n, d in TOOL_DESC.items()] + ([SEARCH_TOOL] if standards.available() else [])


def search_result(query: str) -> dict:
    hits = standards.search(query or '', 3)
    return {'검색어': query, '조항': [{'조항': h['id'], '제목': h['title'], '내용': standards.quote(h, query, 400)} for h in hits]}


def _args(c: dict) -> dict:
    a = c['function'].get('arguments') or {}
    if isinstance(a, str):
        try:
            a = json.loads(a)
        except ValueError:
            a = {'query': a}
    return a

SYSTEM = """너는 전투기 최종조립 라인의 비상전원계통 통합시험 검사 Agent다.
- 도구를 순서대로 호출해 정보를 모은다: load_test_data → detect_anomaly → isolate_fault → propagate_effect → check_sensor_consistency → recommend_inspection.
- 판단은 도구 결과만 근거로 한다. 도구 결과에 없는 숫자·부품·원인을 쓰지 않는다. 숫자는 도구 결과 값을 그대로 쓴다.
- 모든 도구 결과를 받은 뒤 아래 형식 그대로 검사성적서를 한국어 마크다운으로 쓴다. 제목 줄은 정확히 그대로 쓴다.
- 원인 부품이 있으면 search_standard로 그 부품 종류의 정비 기준 조항을 한 번 찾아 판정 근거·조치 서술에 참고해도 된다 (선택).
- '근거 조항' 섹션은 서버가 붙이므로 쓰지 않는다.
- '해당 시' 섹션은 도구 결과에 그 내용이 있을 때만 쓰고, 없으면 섹션 자체를 생략한다. (예: 측정이상센서가 null이면 '측정 이상' 섹션을 쓰지 않는다)

# 통합시험 검사성적서 {report_no}
- 기체: {label} · 시험: 비상전원계통 통합시험

## 종합 판정: (합격/불합격/판정 보류 중 하나 — 반드시 쓴다)

## 판정 근거
- 이상 발생 시각 (초)
- 변화 센서마다 한 줄: 센서 ID(측정 대상) 기준값 → 이후값 단위
- 판단 방법과 그 의미 1~2문장

## 원인 부품 (해당 시)
## 영향 부품 (해당 시) — 부품 자체 결함 근거 없음, 원인 조치 후 재시험
## 측정 이상 (해당 시) — 제품 판정 보류, 계측 채널 확인
## 점검 순서 (구분불가가 true일 때만)
## 조치 (번호 목록 — recommend_inspection 결과의 점검순서와 재시험만. 그 외 작업을 추가하지 않는다)
"""


def tool_result(dg: Diagnosis, tool: str) -> dict:
    if tool == 'load_test_data':
        return dict(dg.info)
    if tool == 'detect_anomaly':
        return {'이상여부': dg.verdict != 'pass', '이상발생시각_s': dg.onset,
                '변화센서': [{'센서': d.sensor, '측정대상': NAMES.get(d.sensor, ''), '기준': d.frm, '이후': d.to, '단위': d.unit}
                          for d in dg.deviations[:6]]}
    if tool == 'isolate_fault':
        return {'판단방법': METHOD_KO[dg.method],
                '후보': [{'부품': c, '이름': NAMES.get(c, '정상' if c == 'NOMINAL' else ''), '신뢰도': round(p, 2)} for c, p in dg.candidates[:3]],
                '원인부품': dg.cause, '측정이상센서': dg.suspect, '구분불가': dg.ambiguous, '고장양상': dg.fault_mode_hint,
                '판정': {'pass': '합격', 'fail': '불합격', 'hold': '판정 보류'}[dg.verdict]}
    if tool == 'propagate_effect':
        return {'원인': dg.cause, '영향부품': [{'부품': a, '이름': NAMES[a]} for a in dg.affected]}
    if tool == 'check_sensor_consistency':
        return {'측정이상센서': dg.suspect, '설명': summary_of(dg, tool)}
    if tool == 'recommend_inspection':
        order = INSPECT_FIRST.get(tuple(dg.cause), []) if dg.ambiguous else (
            [f'{dg.suspect} 신호선·커넥터·교정 확인'] if dg.suspect else [f'{c} 점검 후 재장착 또는 교체' for c in dg.cause])
        return {'점검순서': order, '재시험': dg.verdict != 'pass'}
    return {}


# ---------- 성적서 수치 교차검증 ----------
NUM = re.compile(r'(?<![A-Za-z0-9_.])-?\d+(?:\.\d+)?(?![A-Za-z0-9_])')


def _nums(text: str) -> list[str]:
    return NUM.findall(text)


def validate_report(md: str, allowed_text: str) -> list[str]:
    """성적서의 숫자 중 도구 결과(allowed_text)에 없는 것 목록. 반올림 표기는 허용."""
    allowed = [float(x) for x in _nums(allowed_text)]
    bad = []
    for s in set(_nums(md)):
        v = float(s)
        if v.is_integer() and 0 <= v <= 20:          # 목록 번호·섹션 번호
            continue
        dec = len(s.split('.')[1]) if '.' in s else 0
        if not any(abs(round(a, dec) - v) < 1e-9 or abs(a - v) < 1e-6 for a in allowed):
            bad.append(s)
    return sorted(bad)


COMP_ID = re.compile(r'(?<![A-Za-z0-9])(' + '|'.join(sorted(NAMES, key=len, reverse=True)) + r')(?![A-Za-z0-9])')
VERDICT_KO = {'pass': '합격', 'fail': '불합격', 'hold': '판정 보류'}


def check_semantics(md: str, dg: Diagnosis, extra_ok: tuple = ()) -> list[str]:
    """숫자 외 사실 검증: 판정어, 언급 부품, 있지도 않은 측정 이상/영향 섹션."""
    bad = []
    md = re.sub(r'\n#+\s*근거\s*조항[\s\S]*?(?=\n#|\n---|$)', '\n', md)     # 서버가 붙이는 섹션은 검사 대상 아님
    lines = md.splitlines()
    k = next((i for i, l in enumerate(lines) if re.search(r'종합\s*판정', l)), None)
    head = ' '.join(lines[k:k + 2]) if k is not None else ''          # 판정어가 다음 줄에 오는 경우 포함
    found = {'fail': '불합격' in head,
             'pass': bool(re.search(r'(?<!불)합격', head)),
             'hold': '보류' in head}
    if not found[dg.verdict] or any(v for kk, v in found.items() if kk != dg.verdict):
        bad.append(f'판정어({head.strip()[:24]})')
    allowed = set(dg.cause) | set(dg.affected) | {d.sensor for d in dg.deviations} | {c for c, _ in dg.candidates[:3]}
    if dg.suspect:
        allowed.add(dg.suspect)
    allowed |= set(extra_ok)
    extra = sorted(set(COMP_ID.findall(md)) - allowed)
    if extra:
        bad.append('없는 부품 ' + ','.join(extra[:3]))
    for c in dg.cause:
        if c not in md:
            bad.append(f'원인 {c} 누락')
    NEG = r'(없|않|아님|아니|해당\s*없|N/?A)'
    if not dg.suspect and any(re.search(r'측정\s*이상', l) and not re.search(NEG, l) for l in md.splitlines()):
        bad.append('측정 이상 섹션')
    if not dg.affected:
        for m in re.finditer(r'영향\s*부품[^\n]*(?:\n(?!\s*(?:#|\*\*))[^\n]*)?', md):
            if not re.search(r'없|해당\s*없|N/?A|-\s*$', m.group(0)):
                bad.append('영향 부품 섹션'); break
    return bad


HEAD = re.compile(r'^\s*(#{1,6}\s|\*\*[^*]+\*\*\s*:?|-{3,}\s*$)')
SECTIONS = {'측정 이상': re.compile(r'측정\s*이상'), '영향 부품': re.compile(r'영향\s*부품'), '점검 순서': re.compile(r'점검\s*순서')}


def tidy_sections(md: str, dg: Diagnosis | None = None) -> str:
    """엔진 결과상 해당 없는 선택 섹션(측정 이상·영향 부품·점검 순서)은 제목+내용째 지운다.
    판정은 엔진 몫이라, HCX가 '해당 없음'이라 쓰든 잘못 채우든 서버가 정리. 남은 본문의 거짓 주장은 check_semantics가 거부."""
    if dg is None:
        return md
    drop = {k for k, on in (('측정 이상', bool(dg.suspect)), ('영향 부품', bool(dg.affected)), ('점검 순서', dg.ambiguous)) if not on}
    out, skipping = [], False
    for l in md.splitlines():
        if HEAD.match(l):
            name = next((k for k, rx in SECTIONS.items() if rx.search(l.split(':')[0] if ':' in l else l)), None)
            skipping = name in drop
            if skipping:
                continue
        elif skipping:
            continue
        out.append(l)
    md2 = '\n'.join(out)
    md2 = re.sub(r'\s*[:：]?\s*\(?구분\s*불가\s*\(?\s*(true|false)\s*\)?\)?', '', md2, flags=re.I)   # 내부 값 누출
    L = md2.splitlines()                                     # 내용 없는 선택 섹션 제목 제거
    L = [l for i, l in enumerate(L) if not (re.match(r'^#{1,6}\s', l) and any(rx.search(l) for rx in SECTIONS.values())
                                            and next((x for x in L[i + 1:] if x.strip()), '#').startswith('#'))]
    return re.sub(r'\n{3,}', '\n\n', '\n'.join(L))


def _fix_header(md: str, no: str, label: str | None = None) -> str:
    """제목 줄을 성적서 번호로 고정하고, 기체 표기 줄이 없으면 넣는다."""
    lines = md.strip().splitlines()
    i = next((k for k, l in enumerate(lines) if l.startswith('#')), None)
    body = lines[i + 1:] if i is not None else lines
    while body and (not body[0].strip() or '검사성적서' in body[0] or body[0].strip().strip('-') == ''):
        body = body[1:]                                   # HCX가 덧붙인 중복 제목·구분선 제거
    head = [f'# 통합시험 검사성적서 {no}']
    if label and not any('기체' in l for l in body[:3]):
        head.append(f'- 기체: **{label}** · 시험: 비상전원계통 통합시험')
    return '\n'.join(head + body)


def ensure_verdict(md: str, dg: Diagnosis) -> str:
    """HCX가 종합 판정 줄을 빼먹으면 엔진 판정으로 넣는다 (판정은 원래 엔진 몫). 틀리게 쓴 경우는 검증에서 거부."""
    if re.search(r'종합\s*판정', md):
        return md
    lines = md.splitlines()
    at = next((i + 1 for i, l in enumerate(lines[:3]) if '기체' in l), 1)
    return '\n'.join(lines[:at] + ['', f'## 종합 판정: {VERDICT_KO[dg.verdict]}', ''] + lines[at:])


def run_agent(dg: Diagnosis, test_id: str, hcx: HCX, emit, label: str | None = None) -> tuple[str, str]:
    """HCX 에이전트 루프. emit(tool_name, note)로 도구 실행을 화면에 알린다.
    반환: (성적서 markdown, 성적서 출처 설명)."""
    no = report_no(test_id)
    label = label or test_id
    sysmsg = SYSTEM.replace('{report_no}', no).replace('{label}', label).replace('{verdict}', '(합격/불합격/판정 보류 중 도구 결과의 판정)')
    msgs = [{'role': 'system', 'content': sysmsg},
            {'role': 'user', 'content': f'기체 {label} 비상전원계통 통합시험 데이터를 판정하고 검사성적서를 작성해줘. 발행일 {date.today().isoformat()}.'}]
    called, results_text, final, final_retry = [], '', '', False
    for _ in range(10):
        m = hcx.chat(msgs, TOOLS)
        calls = m.get('toolCalls') or []
        if not calls:
            missing = [t for t in CORE if t not in called]
            if missing and not final_retry:
                final_retry = True                        # 건너뛴 도구 결과를 넣어 주고 한 번 더 작성시킴
                fake = [{'id': f'auto_{t}', 'type': 'function', 'function': {'name': t, 'arguments': {}}} for t in missing]
                msgs.append({'role': 'assistant', 'content': '', 'toolCalls': fake})
                for t in missing:
                    called.append(t)
                    emit(t, '(자동 보완)')
                    txt = json.dumps(tool_result(dg, t), ensure_ascii=False)
                    results_text += txt + '\n'
                    msgs.append({'role': 'tool', 'toolCallId': f'auto_{t}', 'content': txt})
                continue
            final = (m.get('content') or '').strip()
            break
        msgs.append({'role': 'assistant', 'content': m.get('content') or '', 'toolCalls': calls})
        for c in calls:
            name = c['function']['name']
            if name == 'search_standard':
                res = search_result(_args(c).get('query', ''))
                emit(name, f"\"{res['검색어']}\" → " + (' · '.join(h['조항'] for h in res['조항']) or '해당 조항 없음'))
            else:
                res = tool_result(dg, name) if name in TOOL_DESC else {'오류': f'알 수 없는 도구 {name}'}
            if name in TOOL_DESC and name not in called:
                called.append(name)
                emit(name, '')
            txt = json.dumps(res, ensure_ascii=False)
            results_text += txt + '\n'
            msgs.append({'role': 'tool', 'toolCallId': c['id'], 'content': txt})
    for t in CORE:                               # HCX가 건너뛴 도구는 화면 일관성을 위해 보완
        if t not in called:
            emit(t, '(자동 보완)')
            results_text += json.dumps(tool_result(dg, t), ensure_ascii=False) + '\n'
    allowed = results_text + f' {no} {date.today().isoformat()} {test_id} {label} 240 25'
    if not final:
        return report_markdown(dg, test_id, no, label), 'HCX 응답 없음 → 템플릿'
    final = ensure_verdict(_fix_header(final, no, label), dg)
    tidied = tidy_sections(final, dg)
    cleaned = len(final.splitlines()) - len(tidied.splitlines())
    final = tidied
    run_agent.last_draft = final
    bad = validate_report(final, allowed)
    if bad:
        return report_markdown(dg, test_id, no, label), f"수치 검증 실패({', '.join(bad[:3])}) → 템플릿"
    sem = check_semantics(final, dg)
    if sem:
        return report_markdown(dg, test_id, no, label), f"사실 검증 실패({'; '.join(sem[:2])}) → 템플릿"
    return final, f'HCX 작성 · 수치 {len(set(_nums(final)))}개·부품·판정 원데이터 대조 통과' + (' · 해당 없는 섹션 정리' if cleaned > 0 else '')


CHAT_SYSTEM = """너는 통합시험 검사 Agent다. 진단 결과·검사성적서·FAA AC 43.13-1B 조항만 근거로 검사자 질문에 한국어로 짧게(4문장 이내) 답한다.
- 정비·장착 기준을 묻거나 조치 근거가 필요하면 search_standard로 조항을 찾고, 답에 조항 번호를 (AC 43.13-1B 11-xx) 형식으로 밝힌다.
- 조항을 인용할 때는 그 조항 원문이 실제로 말하는 내용만 붙인다. 점검 순서·재시험은 '진단 결과 권고'로 구분해 말하고, 조항이 정한 절차인 것처럼 쓰지 않는다.
  예) "11-54는 릴레이가 계통 전압이 낮으면 떨어질 수 있다고 봅니다(AC 43.13-1B 11-54). 그래서 진단 결과 권고대로 코일 전압·접점 도통부터 확인하세요."
- 검색 결과에 없는 조항 번호를 만들지 않는다. 근거에 없는 내용은 '시험 데이터·기준 문서로는 확인되지 않습니다'라고 말한다.
- 판정을 바꾸지 않는다."""
CLAUSE = re.compile(r'11-\d{1,3}')


def chat_answer(hcx: HCX, dg: Diagnosis, report: str, question: str, rag: bool = True) -> tuple[str, list[dict]]:
    """반환: (답변, 인용 조항 목록). 답에 검색되지 않은 조항 번호가 있으면 그 문장은 근거 없는 것으로 보고 조항 표기를 지운다."""
    ctx = {t: tool_result(dg, t) for t in CORE}
    cites = standards.cite_for(dg)
    msgs = [{'role': 'system', 'content': CHAT_SYSTEM},
            {'role': 'user', 'content': f'[진단 결과]\n{json.dumps(ctx, ensure_ascii=False)}\n\n[진단 부품 관련 조항]\n'
                                        f'{json.dumps([{"조항": c["id"], "제목": c["title"], "내용": c["quote_en"]} for c in cites], ensure_ascii=False)}'
                                        f'\n\n[검사성적서]\n{report}\n\n[질문] {question}'}]
    tools = [SEARCH_TOOL] if rag and standards.available() else None
    seen = {c['id']: c for c in cites}
    text = ''
    for _ in range(3):
        m = hcx.chat(msgs, tools, max_tokens=600)
        calls = m.get('toolCalls') or []
        if not calls:
            text = (m.get('content') or '').strip()
            break
        msgs.append({'role': 'assistant', 'content': m.get('content') or '', 'toolCalls': calls})
        for c in calls:
            q = _args(c).get('query', '')
            res = search_result(q)
            for h in standards.search(q, 3):
                seen.setdefault(h['id'], {'id': h['id'], 'title': h['title'], 'page': h.get('page'), 'source': standards.SOURCE,
                                          'quote_en': standards.quote(h, q), 'summary_ko': '', 'for': ''})
            msgs.append({'role': 'tool', 'toolCallId': c['id'], 'content': json.dumps(res, ensure_ascii=False)})
    used = sorted(set(CLAUSE.findall(text)))
    fake = [u for u in used if u not in seen]
    for u in fake:
        text = re.sub(rf'\(?\s*(AC\s*43\.13-1B\s*)?{re.escape(u)}\s*\)?', '', text)
    text = re.sub(r'[ \t]{2,}', ' ', text)
    return text, [seen[u] for u in used if u in seen]


def chat_fallback(dg: Diagnosis, question: str) -> tuple[str, list[dict]]:
    """HCX 없이: 질문 BM25 검색 상위 조항을 그대로 제시."""
    hits = standards.search(question, 2)
    if not hits:
        return ('LLM(HCX)이 연결되지 않았고, 질문과 맞는 기준 조항도 찾지 못했습니다.' if standards.available()
                else 'LLM(HCX)이 연결되지 않았고 기준 문서도 없습니다.'), []
    cites = [{'id': h['id'], 'title': h['title'], 'page': h.get('page'), 'source': standards.SOURCE,
              'quote_en': standards.quote(h, question), 'summary_ko': '', 'for': ''} for h in hits]
    lines = ['관련 기준 조항입니다 (FAA AC 43.13-1B, 원문 발췌):'] + [f"- {c['id']} {c['title']}: \"{c['quote_en']}\"" for c in cites]
    return '\n'.join(lines), cites
