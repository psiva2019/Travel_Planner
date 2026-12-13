#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

PORT="${PORT:-3000}"
INSPECT_PORT="${INSPECT_PORT:-9229}"

echo "=== Crypto AI Predictor — Debug Launcher ==="
echo "Workspace : $ROOT_DIR"
echo "Node      : $(node -v)"
echo "URL       : http://localhost:$PORT"
echo "Inspector : 127.0.0.1:$INSPECT_PORT"
echo "Env check :"
echo "  BINANCE_API_KEY          : $([ -n "${BINANCE_API_KEY:-}" ] && echo 'set' || echo 'not set')"
echo "  BINANCE_API_SECRET       : $([ -n "${BINANCE_API_SECRET:-}" ] && echo 'set' || echo 'not set')"
echo "  AI_PROVIDER              : ${AI_PROVIDER:-auto}"
echo "  AI_BASE_URL              : ${AI_BASE_URL:-not set}"
echo "  AI_API_KEY               : $([ -n "${AI_API_KEY:-}" ] && echo 'set' || echo 'not set')"
echo "  AI_PREDICT_MODEL         : ${AI_PREDICT_MODEL:-not set}"
echo "  AI_ASSESS_MODEL          : ${AI_ASSESS_MODEL:-not set}"
echo "  GEMINI_API_KEY           : $([ -n "${GEMINI_API_KEY:-}" ] && echo 'set' || echo 'not set')"
echo "  OPENAI_API_KEY           : $([ -n "${OPENAI_API_KEY:-}" ] && echo 'set' || echo 'not set')"
echo "  NEXT_PUBLIC_ONNX_MODEL_URL: ${NEXT_PUBLIC_ONNX_MODEL_URL:-not set}"
echo "============================================"

export NODE_OPTIONS="--inspect=127.0.0.1:${INSPECT_PORT} ${NODE_OPTIONS:-}"
exec npx next dev -p "$PORT"
