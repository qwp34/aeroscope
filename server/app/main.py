"""AeroScope 백엔드 — web/src/types/index.ts 계약 + 되묻기·질의응답 확장.
  GET  /api/tests                       시험 목록 (라벨 없음)
  POST /api/tests/{test_id}/diagnose    SSE 진단 (HCX 에이전트, 키 없으면 결정론 경로)
  POST /api/tests/{test_id}/answer      SSE 되묻기 응답 → 재판정   (계약 확장안)
  POST /api/tests/{test_id}/chat        SSE 질의응답 (AC 43.13 조항 검색·인용). 대기 중인 되묻기에 대한 답("EY275 정상이야")이면 재판정
실행: uvicorn app.main:app --port 8000"""
from __future__ import annotations
import asyncio, dataclasses, json, os, re, time, uuid
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

ROOT = Path(__file__).resolve().parent.parent


def _load_env(p: Path):
    """server/.env → 환경변수 (이미 설정된 값은 덮지 않음)."""
    if p.exists():
        for line in p.read_text(encoding='utf-8').splitlines():
            if '=' in line and not line.lstrip().startswith('#'):
                k, v = line.split('=', 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_env(ROOT / '.env')

from aeroscope_engine.diagnose import diagnose, Diagnosis           # noqa: E402
from aeroscope_engine.model import Classifier                        # noqa: E402
from aeroscope_engine.topology import downstream_path, HARDWARE, NAMES  # noqa: E402
from .events import (build_events, tool_events, closing_events, report_markdown, report_no, _step,  # noqa: E402
                     CORE, INSPECT_FIRST, report_event, search_events)
from .agent import (run_agent, chat_answer, chat_fallback, validate_report, tool_result, check_semantics,  # noqa: E402
                    _fix_header, ensure_verdict, tidy_sections, COMP_ID)
from . import standards                                                # noqa: E402
from .hcx import HCX, HCXError                                         # noqa: E402

RAW = Path(os.environ.get('ADAPT_RAW', ROOT.parent / 'data' / 'dxc13_sample_dxc11_comp_dp1_20110819'))
SPEED = float(os.environ.get('AEROSCOPE_SPEED', '1.0'))   # 연출 지연 배속 (0 = 즉시)
DEMO_ALIAS = {'A-017': 'Exp_1316_pb_ADAPT-Lite'}           # 프론트 기본 기체 = CB280 개방 시나리오

app = FastAPI(title='AeroScope API')
app.add_middleware(CORSMiddleware, allow_origins=['*'], allow_methods=['*'], allow_headers=['*'])
clf = Classifier(ROOT / 'artifacts' / 'model.joblib')
hcx = HCX()
SESSIONS: dict[str, dict] = {}     # test_id → {dg, report, ask}


def catalog() -> dict[str, str]:
    files = sorted(p.stem for p in RAW.glob('Exp_*.txt'))
    ids = {f'A-{i:03d}': f for i, f in enumerate(files, 1)}
    for alias, f in DEMO_ALIAS.items():
        if f in ids.values():
            old, swap = ids.get(alias), next(k for k, v in ids.items() if v == f)
            ids[alias], ids[swap] = f, old
    return dict(sorted(ids.items()))


CATALOG = catalog()


def sse(events_iter):
    async def gen():
        async for delay, e in events_iter:
            if SPEED > 0 and delay:
                await asyncio.sleep(delay / 1000 / SPEED)
            yield f'data: {json.dumps(e, ensure_ascii=False)}\n\n'
    return StreamingResponse(gen(), media_type='text/event-stream',
                             headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'})


async def _from_list(lst):
    for x in lst:
        yield x


def _ask_event(dg: Diagnosis) -> tuple[dict, dict]:
    a, b = dg.cause[0], dg.cause[1]
    first = INSPECT_FIRST.get(tuple(dg.cause), [a])[0]
    ask = {'type': 'agent.ask', 'ask_id': uuid.uuid4().hex[:8], 'check': a, 'candidates': dg.cause,
           'question': f'{a}({NAMES[a]})와 {b}({NAMES[b]})는 센서 반응이 같아 구분할 수 없습니다. 먼저 {a} 점검({first}) 결과를 알려 주세요.',
           'options': [{'value': 'ok', 'label': f'{a} 정상'}, {'value': 'fault', 'label': f'{a} 이상'}]}
    return ask, {'ask_id': ask['ask_id'], 'check': a, 'other': b}


def _report_step(dg, test_id, md, note, seq=7):
    no = report_no(test_id)
    ev = report_event(dg, test_id, md)
    return [(900, ev), (100, _step(seq, 'generate_report', 'done', f'{no} · {note}', dg.timings.get('report', 20)))], ev['markdown']


@app.get('/api/tests')
def list_tests():
    return [{'id': k, 'file': v} for k, v in CATALOG.items()]


@app.get('/api/health')
def health():
    return {'tests': len(CATALOG), 'llm': f'{hcx.model}' if hcx.enabled else None,
            'standards': len(standards._index().chunks) if standards.available() else 0}


class DiagnoseReq(BaseModel):
    label: str | None = None        # 화면 표시 이름 (예: 'KF-21 17호기'). 성적서 기체 표기에 사용


HEARTBEAT_S = 5.0                   # HCX 대기 중 이 간격으로 agent.heartbeat → 프론트 무응답 타이머(20 s) 방지


@app.post('/api/tests/{test_id}/diagnose')
async def run(test_id: str, agent: str = 'auto', body: DiagnoseReq | None = None):
    label = (body.label if body else None) or None
    f = CATALOG.get(test_id) or (test_id if (RAW / f'{test_id}.txt').exists() else None)
    if not f:
        raise HTTPException(404, f'unknown test {test_id}')
    dg = await asyncio.to_thread(diagnose, RAW / f'{f}.txt', clf, f)
    sess = SESSIONS[test_id] = {'dg': dg, 'report': '', 'ask': None, 'label': label}
    use_llm = hcx.enabled and agent != 'off'

    async def events():
        if not use_llm:
            evs = build_events(dg, test_id, label=label)
            sess['report'] = next(e['markdown'] for _, e in evs if e['type'] == 'report.draft')
            sess['seq'] = max(e['seq'] for _, e in evs if e['type'] == 'agent.step')
            for x in evs[:-2]:
                yield x
        else:
            q: asyncio.Queue = asyncio.Queue()
            loop = asyncio.get_running_loop()
            st = {'seq': 0, 'gen': None, 'core': set(), 'search': False}

            def put(x):
                loop.call_soon_threadsafe(q.put_nowait, x)

            def emit(tool, note):
                if st['gen'] is not None:                  # 성적서 작성 단계가 이미 떴으면 그 앞 순번으로 끼움
                    st['frac'] = st.get('frac', 0) + 1
                    seq = st['gen'] - 1 + st['frac'] / (st['frac'] + 1)
                else:
                    st['seq'] += 1
                    seq = st['seq']
                st['search'] |= tool == 'search_standard'
                for x in tool_events(dg, tool, seq, note):
                    put(x)
                st['core'].add(tool)
                if st['gen'] is None and st['core'] >= set(CORE):
                    if not st['search'] and standards.cite_for(dg):      # HCX가 기준 검색을 안 했으면 진단 부품 조항을 보여 줌
                        st['seq'] += 1
                        for x in search_events(dg, st['seq'], standards.cite_for(dg)):
                            put(x)
                    st['seq'] += 1
                    st['gen'] = st['seq']
                    put((200, _step(st['gen'], 'generate_report', 'running')))

            def work():
                try:
                    md, note = run_agent(dg, test_id, hcx, emit, label)
                except HCXError as e:
                    for t in CORE:
                        if t not in st['core']:
                            emit(t, '(HCX 장애 → 엔진 직접 실행)')
                    md, note = report_markdown(dg, test_id, report_no(test_id), label), f'HCX 장애 → 템플릿 ({str(e)[:60]})'
                put(('__report__', md, note))

            task = loop.run_in_executor(None, work)
            while True:
                try:
                    item = await asyncio.wait_for(q.get(), HEARTBEAT_S)
                except asyncio.TimeoutError:
                    yield (0, {'type': 'agent.heartbeat'})
                    continue
                if item[0] == '__report__':
                    _, md, note = item
                    break
                yield item
            await task
            gen = st['gen'] or st['seq'] + 1
            sess['seq'] = gen
            evs, sess['report'] = _report_step(dg, test_id, md, note, gen)
            for x in evs:
                yield x
        if dg.ambiguous:
            ask, meta = _ask_event(dg)
            sess['ask'] = meta
            yield (300, ask)
            yield (100, {'type': 'chat.message', 'role': 'assistant', 'text': ask['question'] + ' (예: "' + meta['check'] + ' 정상이야")',
                         'ask_id': ask['ask_id']})
        for x in closing_events(dg):
            yield x
    return sse(events())


class Answer(BaseModel):
    ask_id: str
    value: str          # 'ok' | 'fault'  (질문한 부품 check 의 점검 결과)


OK_WORDS = re.compile(r'정상|이상\s*(없|무)|문제\s*(없|무)|괜찮|양호|멀쩡|이상\s*안|\bok\b|\bOK\b')
BAD_WORDS = re.compile(r'불량|고장|이상\s*(있|발견|이야|임|함|해)|이상$|문제\s*(있|가\s*있)|안\s*(돼|됨|되|붙|들어)|끊|단선|탔|타\s*있|트립|열려|떨어져|안\s*돌')


def parse_answer(msg: str, meta: dict) -> str | None:
    """챗 메시지가 대기 중인 되묻기의 답이면 'ok'/'fault'(check 부품 기준), 아니면 None.
    예) check=EY275, other=FAN416: 'EY275 정상이야'→ok · 'EY275 접점 탔어'→fault · 'FAN416은 멀쩡해'→fault · '정상'→ok"""
    m = msg.strip()
    if m.endswith('?') or re.search(r'(이면|라면|하면|되면)\b|어떻게|왜|뭐', m):
        return None                                        # 가정·질문은 답이 아님
    ids = set(COMP_ID.findall(m.upper()))
    if ids and not ids & {meta['check'], meta['other']}:
        return None
    ok = bool(OK_WORDS.search(m))
    bad = bool(BAD_WORDS.search(m)) and not ok
    if not (ok or bad):
        return None
    target = meta['other'] if meta['other'] in ids and meta['check'] not in ids else meta['check']
    if target == meta['check']:
        return 'ok' if ok else 'fault'
    return 'fault' if ok else 'ok'                        # 다른 후보가 정상 → 질문한 부품이 원인


async def _rejudge(test_id: str, sess: dict, value: str):
    dg0: Diagnosis = sess['dg']
    meta = sess['ask']
    chosen, cleared = (meta['other'], meta['check']) if value == 'ok' else (meta['check'], meta['other'])
    affected, path = [], []
    for a, b in downstream_path(chosen):
        if b in HARDWARE:
            path.append((a, b)); affected.append(b)
    dg = dataclasses.replace(dg0, cause=[chosen], candidates=[(chosen, 0.95)], affected=affected, path=path,
                             consistency_note=f"검사자 확인: {meta['check']} {'정상' if value == 'ok' else '이상'}")
    sess.update(dg=dg, ask=None)
    seq = sess.get('seq', 7)
    s = f"검사자 확인: {meta['check']} {'정상' if value == 'ok' else '이상'} → {chosen} 확정"
    yield (0, _step(seq + 1, 'isolate_fault', 'running'))
    yield (500, _step(seq + 1, 'isolate_fault', 'done', s, 5))
    if cleared not in affected:
        yield (100, {'type': 'component.state', 'component_id': cleared, 'state': 'ok', 'confidence': 0.02,
                     'evidence': [], 'reason': f"검사자 점검 결과 {'정상' if value == 'ok' else '이상 없음(타 부품 확정)'}"})
    yield (100, {'type': 'component.state', 'component_id': chosen, 'state': 'cause', 'confidence': 0.95,
                 'evidence': [], 'reason': s})
    for x in tool_events(dg, 'propagate_effect', seq + 2):
        yield x
    no = report_no(test_id)
    md, note = report_markdown(dg, test_id, no, sess.get('label')), '검사자 확인 반영 (템플릿)'
    yield (200, _step(seq + 3, 'generate_report', 'running'))
    if hcx.enabled:
        try:
            md2, _ = await asyncio.to_thread(chat_answer, hcx, dg, sess['report'],
                                             f'검사자 확인 결과({s})를 반영해 검사성적서 전체를 같은 형식으로 다시 써줘. 숫자는 기존 성적서 값만 사용. 근거 조항 섹션은 쓰지 마.', False)
            allowed = sess['report'] + json.dumps([tool_result(dg, t) for t in CORE], ensure_ascii=False) + f' {no}'
            md2 = tidy_sections(ensure_verdict(_fix_header(md2, no, sess.get('label')), dg), dg)
            bad = validate_report(md2, allowed) + check_semantics(md2, dg, extra_ok=(cleared, meta['check'], meta['other']))
            if not bad:
                md, note = md2, '검사자 확인 반영 (HCX · 수치 대조 통과)'
            else:
                note = f"HCX 재작성 검증 실패({', '.join(bad[:3])}) → 템플릿"
        except HCXError:
            pass
    evs, sess['report'] = _report_step(dg, test_id, md, note, seq + 3)
    sess['seq'] = seq + 3
    for x in evs:
        yield x
    c = standards.cite_for(dg)
    tip = f" 근거: AC 43.13-1B {c[0]['id']} — {c[0]['summary_ko']}." if c else ''
    yield (100, {'type': 'chat.message', 'role': 'assistant',
                 'text': f"{s}. 하류 영향 부품: {', '.join(affected) or '없음'}. 성적서를 갱신했습니다.{tip}", 'citations': c[:1]})
    for x in closing_events(dg):
        yield x


@app.post('/api/tests/{test_id}/answer')
async def answer(test_id: str, body: Answer):
    sess = SESSIONS.get(test_id)
    if not sess or not sess.get('ask') or sess['ask']['ask_id'] != body.ask_id:
        raise HTTPException(409, '대기 중인 질문 없음')
    return sse(_rejudge(test_id, sess, body.value))


class Chat(BaseModel):
    message: str


@app.post('/api/tests/{test_id}/chat')
async def chat(test_id: str, body: Chat):
    sess = SESSIONS.get(test_id)
    if not sess:
        raise HTTPException(409, '먼저 진단을 실행하세요')
    value = parse_answer(body.message, sess['ask']) if sess.get('ask') else None
    if value:
        async def rejudge():
            meta = sess['ask']
            yield (0, {'type': 'chat.message', 'role': 'assistant',
                       'text': f"{meta['check']} {'정상' if value == 'ok' else '이상'}으로 반영해 재판정합니다."})
            async for x in _rejudge(test_id, sess, value):
                yield x
        return sse(rejudge())
    cites: list[dict] = []
    if not hcx.enabled:
        text, cites = chat_fallback(sess['dg'], body.message)
    else:
        try:
            text, cites = await asyncio.to_thread(chat_answer, hcx, sess['dg'], sess['report'], body.message)
        except HCXError as e:
            text, cites = chat_fallback(sess['dg'], body.message)
            text = f'(HCX 호출 실패 → 기준 문서 검색 결과) {text}'
    return sse(_from_list([(0, {'type': 'chat.message', 'role': 'assistant', 'text': text, 'citations': cites}),
                           (0, {'type': 'run.complete'})]))
