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

TOOL_DESC = {
    'load_test_data': '시험 데이터를 적재하고 길이·채널 수·결측 채널을 확인한다.',
    'detect_anomaly': '시험 초기 기준 대비 이상이 생긴 시각과 변한 센서(기준값→이후값)를 찾는다.',
    'isolate_fault': '고장 지문·물리 규칙·ML로 원인 부품 후보와 신뢰도를 구한다. 판정의 근거.',
    'propagate_effect': '전력 계통 그래프에서 원인 부품 하류의 영향 부품을 구한다.',
    'check_sensor_consistency': '변화가 제품 불량인지 센서(계측) 이상인지 물리적 일관성으로 판별한다.',
    'recommend_inspection': '센서로 구분되지 않는 후보가 있으면 검사자 점검 순서를 제시한다.',
}
TOOLS = [{'type': 'function', 'function': {'name': n, 'description': d,
                                           'parameters': {'type': 'object', 'properties': {}, 'required': []}}}
         for n, d in TOOL_DESC.items()]

SYSTEM = """너는 전투기 최종조립 라인의 비상전원계통 통합시험 검사 Agent다.
- 판단은 반드시 도구 결과만 근거로 한다. 도구를 순서대로 호출해 필요한 정보를 모은다: load_test_data → detect_anomaly → isolate_fault → propagate_effect → check_sensor_consistency → recommend_inspection.
- 도구 결과에 없는 숫자·부품·원인을 지어내지 않는다. 숫자는 도구 결과에 적힌 값을 그대로 쓴다.
- 모든 도구 결과를 받은 뒤, 검사자가 읽을 검사성적서를 한국어 마크다운으로 작성한다. 형식:
# 통합시험 검사성적서 {report_no}
## 종합 판정: (합격/불합격/판정 보류)
## 판정 근거  (이상 발생 시각, 변한 센서와 값, 판단 방법)
## 원인 부품 / 영향 부품 / 측정 이상 (해당하는 것만)
## 조치 (번호 목록)
- 영향 부품은 '부품 자체 결함 근거 없음, 원인 조치 후 재시험'임을 밝힌다. 측정 이상은 '제품 판정 보류, 계측 채널 확인'으로 쓴다.
- 문장은 간결한 보고서체로 쓴다."""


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


def run_agent(dg: Diagnosis, test_id: str, hcx: HCX, emit) -> tuple[str, str]:
    """HCX 에이전트 루프. emit(tool_name, note)로 도구 실행을 화면에 알린다.
    반환: (성적서 markdown, 성적서 출처 설명)."""
    no = report_no(test_id)
    msgs = [{'role': 'system', 'content': SYSTEM.replace('{report_no}', no)},
            {'role': 'user', 'content': f'기체 {test_id} 비상전원계통 통합시험 데이터를 판정하고 검사성적서를 작성해줘. 발행일 {date.today().isoformat()}.'}]
    called, results_text, final = [], '', ''
    for _ in range(10):
        m = hcx.chat(msgs, TOOLS)
        calls = m.get('toolCalls') or []
        if not calls:
            final = (m.get('content') or '').strip()
            break
        msgs.append({'role': 'assistant', 'content': m.get('content') or '', 'toolCalls': calls})
        for c in calls:
            name = c['function']['name']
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
    allowed = results_text + f' {no} {date.today().isoformat()} {test_id} 240 25'
    if not final:
        return report_markdown(dg, test_id, no), 'HCX 응답 없음 → 템플릿'
    bad = validate_report(final, allowed)
    if bad:
        return report_markdown(dg, test_id, no), f"수치 검증 실패({', '.join(bad[:3])}) → 템플릿"
    return final, f'HCX 작성 · 수치 {len(set(_nums(final)))}개 원데이터 대조 통과'


CHAT_SYSTEM = """너는 통합시험 검사 Agent다. 아래 진단 결과와 검사성적서만 근거로 검사자 질문에 한국어로 짧게(3문장 이내) 답한다.
근거에 없는 내용은 '시험 데이터로는 확인되지 않습니다'라고 말한다. 판정을 바꾸지 않는다."""


def chat_answer(hcx: HCX, dg: Diagnosis, report: str, question: str) -> str:
    ctx = {t: tool_result(dg, t) for t in CORE}
    msgs = [{'role': 'system', 'content': CHAT_SYSTEM},
            {'role': 'user', 'content': f'[진단 결과]\n{json.dumps(ctx, ensure_ascii=False)}\n\n[검사성적서]\n{report}\n\n[질문] {question}'}]
    return (hcx.chat(msgs, max_tokens=512).get('content') or '').strip()
