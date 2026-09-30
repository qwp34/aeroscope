"""물리·계통 규칙. 데이터가 1~2건뿐인 고장(스위치류)과 ML이 헷갈리는 쌍을 규칙으로 판정한다."""
from __future__ import annotations

# 부하 전류 변화가 배터리 전류(IT240)에 얼마나 반영되는지 (정상 동작 시 비율)
#   DC 부하: 같은 24 V라 ΔIT240 ≈ ΔIT281,  AC 부하: 120 V→24 V 변환이라 ΔIT240 ≈ 5.7×ΔIT267
NOMINAL_CURRENT = {'IT240': 17.2, 'IT267': 2.36, 'IT281': 2.33}


def switch_rule(r: dict) -> list[str] | None:
    """차단기·릴레이·인버터 개방: 하류가 0으로 떨어지는 범위(고장 지문)로 부품 특정."""
    lost = lambda s: r[f'rel_{s}'] < -0.9
    ok = lambda s: abs(r[f'rel_{s}']) < 0.1
    if lost('E240') and lost('E242') and lost('E281') and lost('IT267'):
        return ['CB236']
    if ok('E240') and lost('E242') and lost('E281') and lost('IT267'):
        return ['EY244']
    if ok('E242') and lost('E265') and lost('E281') and lost('IT281'):
        return ['EY260']
    if lost('E265') and lost('IT267') and lost('ST516') and ok('E281'):
        return ['CB262', 'INV2']
    if ok('E265') and lost('IT267') and lost('ST516'):
        return ['CB266']
    if ok('E265') and lost('ST516') and -0.55 < r['rel_IT267'] < -0.2 and r['rel_IT240'] < -0.15:
        return ['EY275', 'FAN416']
    if ok('E265') and ok('ST516') and -0.75 < r['rel_IT267'] < -0.5 and r['rel_IT240'] < -0.3:
        return ['EY272', 'AC483']
    if lost('E281') and lost('IT281') and ok('E265'):
        return ['CB280']
    if ok('E281') and lost('IT281') and r['rel_IT240'] < -0.08:
        return ['EY284', 'DC485']
    return None


def position_rule(r: dict) -> str | None:
    """스위치 위치 센서만 '열림'으로 바뀌고 그 하류 전압은 정상 → 위치 센서 이상."""
    if r['rel_ESH244A'] <= -0.9 and abs(r['rel_E242']) < 0.05:
        return 'ESH244A'
    if r['rel_ISH236'] <= -0.9 and abs(r['rel_E240']) < 0.05:
        return 'ISH236'
    return None


STUCK_SENSORS = ['E240', 'E242', 'E265', 'E281', 'IT240', 'IT267', 'IT281']  # ST516·TE228은 양자화돼 제외


def stuck_rule(r: dict) -> str | None:
    """아날로그 센서 하나만 흔들림(노이즈)이 사라짐 → 그 센서 고착."""
    hit = [s for s in STUCK_SENSORS if r[f'vr_{s}'] < -3.0 and abs(r[f'rel_{s}']) < 0.9]
    return hit[0] if len(hit) == 1 else None


def fan_speed_rule(r: dict) -> str | None:
    """팬 회전수와 AC 전류가 같은 방향으로 함께 변함(인버터 전압 정상) → 팬 과속/저속.
    센서 고장이면 AC 전류가 그대로, AC 부하 고장이면 회전수가 그대로라 구분된다."""
    st, ac = r['rel_ST516'], r['rel_IT267']
    if -0.9 < st and abs(st) > 0.05 and abs(ac) > 0.04 and st * ac > 0 and abs(r['rel_E265']) < 0.01:
        return 'OverSpeed' if st > 0 else 'UnderSpeed'
    return None


def current_consistency(r: dict, pair: tuple[str, str]) -> str:
    """부하 고장이면 배터리 전류도 같이 변해야 한다. 안 변하면 전류 센서 이상."""
    sensor, load = pair
    d_load = abs(r[f'rel_{sensor}']) * NOMINAL_CURRENT[sensor]
    d_bat = abs(r['rel_IT240']) * NOMINAL_CURRENT['IT240']
    if d_load < 0.02:
        return 'unknown'
    ratio = d_bat / d_load
    expect = 1.0 if sensor == 'IT281' else 5.7
    return load if ratio > 0.4 * expect else sensor
