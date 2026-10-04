"""HyperCLOVA X (CLOVA Studio Chat Completions v3) 최소 클라이언트. 표준 라이브러리만 사용."""
from __future__ import annotations
import json, os, ssl, urllib.error, urllib.request, uuid

try:  # macOS python.org 설치본은 시스템 인증서를 못 찾음 → certifi 번들 사용
    import certifi
    _SSL = ssl.create_default_context(cafile=certifi.where())
except ImportError:
    _SSL = ssl.create_default_context()

BASE = 'https://clovastudio.stream.ntruss.com'


class HCXError(RuntimeError):
    pass


class HCX:
    def __init__(self, api_key: str | None = None, model: str | None = None, base_url: str | None = None, timeout: float | None = None):
        self.key = api_key or os.environ.get('HCX_API_KEY')
        self.model = model or os.environ.get('HCX_MODEL', 'HCX-005')
        self.base = (base_url or os.environ.get('HCX_BASE_URL') or BASE).rstrip('/')
        self.timeout = timeout or float(os.environ.get('HCX_TIMEOUT', '25'))   # 초과 시 템플릿으로 폴백

    @property
    def enabled(self) -> bool:
        return bool(self.key)

    def chat(self, messages: list[dict], tools: list[dict] | None = None, tool_choice='auto',
             max_tokens=2048, temperature=0.2) -> dict:
        """assistant 메시지 dict 반환 (content, toolCalls?)."""
        body = {'messages': messages, 'maxTokens': max_tokens, 'temperature': temperature}
        if tools:   # Function calling 은 maxTokens ≥ 1024 필수 (미만이면 400)
            body |= {'tools': tools, 'toolChoice': tool_choice, 'maxTokens': max(max_tokens, 1024)}
        req = urllib.request.Request(
            f'{self.base}/v3/chat-completions/{self.model}', data=json.dumps(body, ensure_ascii=False).encode(),
            headers={'Authorization': f'Bearer {self.key}', 'Content-Type': 'application/json',
                     'X-NCP-CLOVASTUDIO-REQUEST-ID': uuid.uuid4().hex}, method='POST')
        try:
            with urllib.request.urlopen(req, timeout=self.timeout, context=_SSL) as r:
                data = json.loads(r.read().decode())
        except urllib.error.HTTPError as e:   # 400 등: 응답 본문의 사유를 같이 보여 줌
            detail = e.read().decode(errors='replace')[:200]
            raise HCXError(f'HCX 호출 실패: {e} {detail}') from e
        except Exception as e:  # 네트워크·인증 오류 → 호출부에서 폴백
            raise HCXError(f'HCX 호출 실패: {e}') from e
        if str(data.get('status', {}).get('code')) != '20000':
            raise HCXError(f"HCX 오류: {data.get('status')}")
        return data['result']['message']
