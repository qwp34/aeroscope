#!/usr/bin/env bash
# AeroScope 백엔드 + 웹 한 번에 실행.  사용: ./run.sh   (종료: Ctrl+C → 둘 다 꺼짐)
set -e
ROOT="$(cd "$(dirname "$0")" && pwd)"
PORT=8000
WEB_PORT=5173

# 1) 8000번 포트 정리: 예전에 띄운 우리 서버면 끄고, 다른 프로그램이면 멈춤
if command -v lsof >/dev/null; then
  for pid in $(lsof -nP -tiTCP:$PORT -sTCP:LISTEN 2>/dev/null); do
    if ps -o command= -p "$pid" | grep -q "app.main:app"; then
      echo "· 예전 AeroScope 서버(PID $pid) 종료"; kill "$pid"; sleep 1
    else
      echo "✕ 포트 $PORT 를 다른 프로그램이 쓰는 중:"; ps -o pid=,command= -p "$pid"
      echo "  끄려면: kill $pid  후 다시 ./run.sh"; exit 1
    fi
  done
fi

# 2) 백엔드
cd "$ROOT/server"
PY=python3; [ -x .venv/bin/python ] && PY=.venv/bin/python
[ -f artifacts/model.joblib ] || { echo "· 모델 파일 없음 → 학습 (1~2분)"; $PY build_model.py; }
echo "· 백엔드 시작 → http://127.0.0.1:$PORT"
$PY -m uvicorn app.main:app --host 127.0.0.1 --port $PORT --log-level warning &
API_PID=$!
trap 'echo; echo "· 종료"; kill $API_PID 2>/dev/null' EXIT INT TERM
for i in $(seq 1 30); do
  curl -s "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1 && break
  kill -0 $API_PID 2>/dev/null || { echo "✕ 백엔드 실행 실패 (위 오류 확인)"; exit 1; }
  sleep 1
done
echo "  $(curl -s http://127.0.0.1:$PORT/api/health)"

# 3) 웹
cd "$ROOT/web"
grep -qs "VITE_API_URL=http://127.0.0.1:$PORT" .env.local || echo "VITE_API_URL=http://127.0.0.1:$PORT" > .env.local
[ -d node_modules ] || { echo "· npm install (처음 한 번)"; npm install; }
( sleep 3; command -v open >/dev/null && open "http://localhost:$WEB_PORT" ) &
echo "· 웹 시작 → http://localhost:$WEB_PORT"
npm run dev -- --port $WEB_PORT --strictPort
