"""Diagnosis → web/src/types/index.ts 의 SSE 이벤트 계약으로 변환."""
from __future__ import annotations
from datetime import date
from aeroscope_engine.diagnose import Diagnosis
from aeroscope_engine.topology import NAMES, UNITS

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


def report_markdown(dg: Diagnosis, test_id: str, report_no: str) -> str:
    V = {'pass': '합격', 'fail': '불합격', 'hold': '판정 보류 (측정 확인 필요)'}[dg.verdict]
    L = [f'# 통합시험 검사성적서 {report_no}', '',
         f'- 기체: **{test_id}** · 시험: 비상전원계통 통합시험 · 시험 데이터 `{dg.file_id}`',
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


def build_events(dg: Diagnosis, test_id: str, timings: dict) -> list[tuple[int, dict]]:
    """(지연 ms, 이벤트) 목록. 지연은 화면 연출용."""
    ev: list[tuple[int, dict]] = []
    step = lambda seq, status, summary=None, ms=None: {'type': 'agent.step', 'seq': seq, 'tool': TOOLS[seq - 1],
                                                     'status': status, **({'summary': summary} if summary else {}),
                                                     **({'elapsed_ms': ms} if ms is not None else {})}
    info = dg.info
    ev += [(0, step(1, 'running')),
           (350, step(1, 'done', f"{int(info['duration_s'])} s · {info['channels']} ch · 결측 채널 {info['missing_channels']}", timings['load']))]
    ev += [(200, step(2, 'running'))]
    det = '이상 없음 · 전 채널 기준 범위 내' if dg.onset is None and dg.method == 'gate' else \
          f"{dg.onset:.1f} s · {_dev_text(dg)}" if dg.onset is not None else _dev_text(dg) or '노이즈 소실 감지'
    ev += [(600, step(2, 'done', det, timings['detect']))]

    ev += [(200, step(3, 'running'))]
    if dg.verdict == 'pass':
        iso = '원인 후보 없음'
    else:
        cands = ' · '.join(f'{c} ({p:.2f})' for c, p in dg.candidates[:3])
        iso = f"{METHOD_KO[dg.method]} → {cands}"
    ev += [(700, step(3, 'done', iso, timings['isolate']))]
    for c in dg.cause:
        conf = next((p for k, p in dg.candidates if k == c), 0.5)
        reason = f"{METHOD_KO[dg.method]}" + (' · 구분 불가 후보' if dg.ambiguous else '')
        if dg.fault_mode_hint:
            reason += f' · {dg.fault_mode_hint}'
        ev += [(100, {'type': 'component.state', 'component_id': c, 'state': 'cause', 'confidence': round(conf, 2),
                      'evidence': _evidence(dg, c), 'reason': reason})]

    ev += [(200, step(4, 'running'))]
    if dg.path:
        ev += [(300, {'type': 'propagation', 'cause': dg.cause[0], 'path': [list(e) for e in dg.path], 'affected': dg.affected})]
        ev += [(1200, step(4, 'done', f"하류 {' · '.join(dg.affected)} → 영향", timings['propagate']))]
        for a in dg.affected:
            ev += [(80, {'type': 'component.state', 'component_id': a, 'state': 'affect', 'confidence': 0.05,
                         'evidence': [], 'reason': f"{dg.cause[0]} 하류, 전원 상실"})]
    else:
        ev += [(300, step(4, 'done', '영향 전파 없음' if dg.verdict != 'fail' else '말단 부품 → 하류 영향 없음', timings['propagate']))]

    ev += [(200, step(5, 'running'))]
    if dg.suspect:
        s = dg.suspect
        cc = f"{s}만 변화 · 연결된 전압·전류 정상 → 측정 이상"
        ev += [(500, step(5, 'done', cc, timings['consistency']))]
        ev += [(100, {'type': 'component.state', 'component_id': s, 'state': 'suspect', 'confidence': round(dg.candidates[0][1], 2),
                      'evidence': _evidence(dg, s), 'reason': f"{METHOD_KO[dg.method]} · 계측 채널 이상"})]
    else:
        cc = dg.consistency_note or ('측정 이상 아님 · 여러 센서가 계통 경로대로 함께 변화' if dg.verdict == 'fail' else '전 채널 일관')
        ev += [(500, step(5, 'done', cc, timings['consistency']))]

    if dg.ambiguous:
        rec = f"{'·'.join(dg.cause)} 구분 불가 → " + ' → '.join(INSPECT_FIRST.get(tuple(dg.cause), dg.cause))
    elif dg.suspect:
        rec = f"{dg.suspect} 신호선·커넥터·교정 확인 후 재측정"
    else:
        rec = '후보 명확 → 점검 순서 생략' if dg.verdict == 'fail' else '점검 불필요'
    ev += [(200, step(6, 'done', rec, 30))]

    no = f"ATR-{date.today():%Y-%m%d}-{test_id.split('-')[-1]}"
    ev += [(200, step(7, 'running'))]
    ev += [(900, {'type': 'report.draft', 'report_no': no, 'markdown': report_markdown(dg, test_id, no)})]
    ev += [(100, step(7, 'done', f'{no} 초안', timings['report']))]
    text = {'pass': '합격', 'fail': '불합격', 'hold': '판정 보류'}[dg.verdict]
    ev += [(100, {'type': 'verdict', 'result': dg.verdict, 'text': text}), (100, {'type': 'run.complete'})]
    return ev
