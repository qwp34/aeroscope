"""Diagnosis → web/src/types/index.ts 의 SSE 이벤트 계약으로 변환."""
from __future__ import annotations
from datetime import date
from aeroscope_engine.diagnose import Diagnosis
from aeroscope_engine.topology import NAMES, UNITS
from . import standards

TOOLS = ['load_test_data', 'detect_anomaly', 'isolate_fault', 'propagate_effect',
         'check_sensor_consistency', 'recommend_inspection', 'generate_report']
METHOD_KO = {'fingerprint': '고장 지문 일치', 'position': '위치 센서 불일치', 'stuck': '센서 고착(노이즈 소실)',
             'fan_rule': '회전수·AC 전류 동반 변화', 'ml': 'ML 분류', 'gate': '변화 없음'}
UPSTREAM_V = {'EY244': 'E240', 'EY260': 'E242', 'CB262': 'E242', 'INV2': 'E242', 'CB266': 'E265',
              'EY272': 'E265', 'AC483': 'E265', 'EY275': 'E265', 'FAN416': 'E265', 'CB280': 'E242',
              'EY284': 'E281', 'DC485': 'E281'}
INSPECT_FIRST = {('CB262', 'INV2'): ['CB262 트립 버튼·접점', 'INV2 입력/출력 전압'],
                 ('EY275', 'FAN416'): ['EY275 코일 전압·접점 도통', 'FAN416 전원 인가·회전 방해물'],
                 ('EY272', 'AC483'): ['EY272 코일 전압·접점 도통', 'AC483 부하 배선 도통'],
                 ('EY284', 'DC485'): ['EY284 코일 전압·접점 도통', 'DC485 부하 배선 도통']}


def _fmt(v: float) -> str:
    return f'{v:.2f}'.rstrip('0').rstrip('.') if abs(v) < 100 else f'{v:.0f}'


def _dev_text(dg: Diagnosis, n=3) -> str:
    return ' · '.join(f'{d.sensor} {_fmt(d.frm)}→{_fmt(d.to)} {d.unit}'.strip() for d in dg.deviations[:n])


def _evidence(dg: Diagnosis, comp: str) -> list[dict]:
    ev = [dict(sensor=d.sensor, t=d.t, **{'from': d.frm}, to=d.to, unit=d.unit) for d in dg.deviations[:3]]
    up = UPSTREAM_V.get(comp)
    if up and all(e['sensor'] != up for e in ev) and dg.baseline.get(up) is not None:
        v = round(dg.baseline[up], 2)
        ev.append(dict(sensor=up, t=dg.onset or 0, **{'from': v}, to=v, unit=UNITS[up], note='상류 정상'))
    return ev


def report_markdown(dg: Diagnosis, test_id: str, report_no: str, label: str | None = None) -> str:
    V = {'pass': '합격', 'fail': '불합격', 'hold': '판정 보류 (측정 확인 필요)'}[dg.verdict]
    L = [f'# 통합시험 검사성적서 {report_no}', '',
         f'- 기체: **{label or test_id}** · 시험: 비상전원계통 통합시험 · 시험 데이터 `{dg.file_id}`',
         f'- 발행일: {date.today().isoformat()} · 작성: AeroScope 검사 Agent (검사자 승인 전 초안)', '',
         f'## 종합 판정: {V}', '']
    if dg.verdict == 'pass':
        L += ['240초 시험 동안 모든 센서가 시험 초기 기준 범위 안에 있었고, 스위치 위치 변화도 없었습니다.']
    else:
        L += [f'- 이상 발생 시각: **{dg.onset:.1f} s**' if dg.onset is not None else '- 이상 발생: 평균 변화 없이 신호 흔들림이 사라짐 (고착)', f'- 판단 방법: {METHOD_KO[dg.method]}', '',
              '| 센서 | 측정 대상 | 기준 | 이상 후 | 단위 |', '|---|---|---|---|---|']
        L += [f'| {d.sensor} | {NAMES.get(d.sensor, "")} | {_fmt(d.frm)} | {_fmt(d.to)} | {d.unit} |' for d in dg.deviations[:6]]
        L += ['']
        if dg.cause:
            names = ', '.join(f'{c} {NAMES[c]}' for c in dg.cause)
            L += [f'### 원인 부품: {names}']
            if dg.ambiguous:
                L += ['센서 반응만으로는 두 부품을 구분할 수 없습니다. 아래 순서로 점검해 확정하십시오.']
                L += [f'{i}. {s}' for i, s in enumerate(INSPECT_FIRST.get(tuple(dg.cause), dg.cause), 1)]
            if dg.affected:
                L += ['', f'### 영향 부품: {", ".join(f"{a} {NAMES[a]}" for a in dg.affected)}',
                      '원인 부품 하류에서 전원을 잃어 정지한 것으로, 부품 자체 결함 근거는 없습니다. 원인 조치 후 재시험으로 확인합니다.']
            L += ['', '### 조치', f'1. {dg.cause[0]} 점검 후 재장착 또는 교체', '2. 비상전원계통 통합시험 재수행']
        if dg.suspect:
            s = dg.suspect
            L += [f'### 측정 이상: {s} {NAMES.get(s, "")}',
                  '해당 센서만 변했고 물리적으로 연결된 다른 센서는 정상입니다. 제품 결함이 아니라 계측 채널 문제로 판단해 제품 판정을 보류합니다.',
                  '', '### 조치', f'1. {s} 신호선·커넥터 결합 및 교정 상태 확인', '2. 재측정 후 재판정']
    if dg.consistency_note:
        L += ['', f'> 일관성 검사: {dg.consistency_note}']
    L += ['', '---', '*본 성적서의 부품 배치는 가상 매핑이며, 데이터는 NASA ADAPT(DXC\'11) 시험 기록입니다.*']
    return '\n'.join(L)


def _step(seq, tool, status, summary=None, ms=None) -> dict:
    return {'type': 'agent.step', 'seq': seq, 'tool': tool, 'status': status,
            **({'summary': summary} if summary else {}), **({'elapsed_ms': ms} if ms is not None else {})}


def summary_of(dg: Diagnosis, tool: str) -> str:
    """도구 실행 결과 한 줄 (화면 트레이스용)."""
    info = dg.info
    if tool == 'load_test_data':
        return f"{int(info['duration_s'])} s · {info['channels']} ch · 결측 채널 {info['missing_channels']}"
    if tool == 'detect_anomaly':
        if dg.onset is None and dg.method == 'gate':
            return '이상 없음 · 전 채널 기준 범위 내'
        return f"{dg.onset:.1f} s · {_dev_text(dg)}" if dg.onset is not None else (_dev_text(dg) or '노이즈 소실 감지')
    if tool == 'isolate_fault':
        if dg.verdict == 'pass':
            return '원인 후보 없음'
        return f"{METHOD_KO[dg.method]} → " + ' · '.join(f'{c} ({p:.2f})' for c, p in dg.candidates[:3])
    if tool == 'propagate_effect':
        if dg.path:
            return f"하류 {' · '.join(dg.affected)} → 영향"
        return '영향 전파 없음' if dg.verdict != 'fail' else '말단 부품 → 하류 영향 없음'
    if tool == 'check_sensor_consistency':
        if dg.suspect:
            return f"{dg.suspect}만 변화 · 연결된 전압·전류 정상 → 측정 이상"
        return dg.consistency_note or ('측정 이상 아님 · 여러 센서가 계통 경로대로 함께 변화' if dg.verdict == 'fail' else '전 채널 일관')
    if tool == 'recommend_inspection':
        if dg.ambiguous:
            return f"{'·'.join(dg.cause)} 구분 불가 → " + ' → '.join(INSPECT_FIRST.get(tuple(dg.cause), dg.cause))
        if dg.suspect:
            return f"{dg.suspect} 신호선·커넥터·교정 확인 후 재측정"
        return '후보 명확 → 점검 순서 생략' if dg.verdict == 'fail' else '점검 불필요'
    return ''


def side_events(dg: Diagnosis, tool: str) -> list[tuple[int, dict]]:
    """도구가 끝났을 때 화면에 반영할 부품 상태·전파 이벤트."""
    ev: list[tuple[int, dict]] = []
    if tool == 'isolate_fault':
        for c in dg.cause:
            conf = next((p for k, p in dg.candidates if k == c), 0.5)
            reason = METHOD_KO[dg.method] + (' · 구분 불가 후보' if dg.ambiguous else '')
            if dg.fault_mode_hint:
                reason += f' · {dg.fault_mode_hint}'
            ev.append((100, {'type': 'component.state', 'component_id': c, 'state': 'cause',
                             'confidence': round(conf, 2), 'evidence': _evidence(dg, c), 'reason': reason}))
    elif tool == 'propagate_effect' and dg.path:
        ev.append((300, {'type': 'propagation', 'cause': dg.cause[0], 'path': [list(e) for e in dg.path], 'affected': dg.affected}))
        for a in dg.affected:
            ev.append((80, {'type': 'component.state', 'component_id': a, 'state': 'affect', 'confidence': 0.05,
                            'evidence': [], 'reason': f"{dg.cause[0]} 하류, 전원 상실"}))
    elif tool == 'check_sensor_consistency' and dg.suspect:
        ev.append((100, {'type': 'component.state', 'component_id': dg.suspect, 'state': 'suspect',
                         'confidence': round(dg.candidates[0][1], 2), 'evidence': _evidence(dg, dg.suspect),
                         'reason': f"{METHOD_KO[dg.method]} · 계측 채널 이상"}))
    return ev


DELAY = {'load_test_data': 350, 'detect_anomaly': 600, 'isolate_fault': 700, 'propagate_effect': 400,
         'check_sensor_consistency': 500, 'recommend_inspection': 200, 'search_standard': 300}
TIMING_KEY = {'load_test_data': 'load', 'detect_anomaly': 'detect', 'isolate_fault': 'isolate',
              'propagate_effect': 'propagate', 'check_sensor_consistency': 'consistency'}


def tool_events(dg: Diagnosis, tool: str, seq: int, note: str = '') -> list[tuple[int, dict]]:
    ms = dg.timings.get(TIMING_KEY.get(tool, ''), 30)
    summ = (summary_of(dg, tool) + (f' {note}' if note else '')).strip()
    return [(200, _step(seq, tool, 'running')), (DELAY[tool], _step(seq, tool, 'done', summ, ms))] + side_events(dg, tool)


def report_no(test_id: str) -> str:
    """A-017 → 017, 원본 파일명(Exp_1127_003f_pb_ADAPT-Lite) → 1127-003F"""
    import re
    m = re.match(r'Exp_(\d+)(?:_(\w+?))?_pb', test_id)
    tail = '-'.join(x for x in m.groups() if x).upper() if m else test_id.split('-')[-1]
    return f"ATR-{date.today():%Y-%m%d}-{tail}"


def closing_events(dg: Diagnosis) -> list[tuple[int, dict]]:
    text = {'pass': '합격', 'fail': '불합격', 'hold': '판정 보류'}[dg.verdict]
    return [(100, {'type': 'verdict', 'result': dg.verdict, 'text': text}), (100, {'type': 'run.complete'})]


CORE = ['load_test_data', 'detect_anomaly', 'isolate_fault', 'propagate_effect',
        'check_sensor_consistency', 'recommend_inspection']


def search_events(dg: Diagnosis, seq: int, cites: list[dict]) -> list[tuple[int, dict]]:
    """근거 조항 검색 단계 (결정론 경로·자동 보완용)."""
    s = ' · '.join(f"{c['for']} → {c['id']} {c['title']}" for c in cites)
    return [(200, _step(seq, 'search_standard', 'running')), (300, _step(seq, 'search_standard', 'done', s, 15))]


def report_event(dg: Diagnosis, test_id: str, md: str) -> dict:
    """report.draft: 성적서 끝에 근거 조항 섹션을 붙이고 citations 필드로도 보낸다."""
    cites = standards.cite_for(dg)
    return {'type': 'report.draft', 'report_no': report_no(test_id), 'markdown': standards.with_citations(md, cites),
            'citations': cites}


def build_events(dg: Diagnosis, test_id: str, timings: dict | None = None, label: str | None = None) -> list[tuple[int, dict]]:
    """LLM 없이 고정 순서로 진행하는 결정론 경로 (키 없음·HCX 장애 시 폴백)."""
    ev: list[tuple[int, dict]] = []
    for i, t in enumerate(CORE, 1):
        ev += tool_events(dg, t, i)
    seq = len(CORE) + 1
    cites = standards.cite_for(dg)
    if cites:
        ev += search_events(dg, seq, cites)
        seq += 1
    no = report_no(test_id)
    ev += [(200, _step(seq, 'generate_report', 'running')),
           (900, report_event(dg, test_id, report_markdown(dg, test_id, no, label))),
           (100, _step(seq, 'generate_report', 'done', f'{no} 초안 (템플릿)', dg.timings.get('report', 20)))]
    return ev + closing_events(dg)
