#!/bin/zsh
# serve-local.sh gemma|qwen4 -> one local judge on 127.0.0.1:8771 via llama-server
# (LM Studio runtime 2.86.1), with a memory watchdog that kills it below 8% free.
# One model at a time on 24 GB: stop the previous judge (kill $(cat runs/server.pid)) first.
set -eu
J=${1:?usage: serve-local.sh gemma|qwen4}
ROOT=$(cd "$(dirname "$0")/.." && pwd); R=$ROOT/runs; mkdir -p $R
BIN=~/.lmstudio/extensions/backends/llama.cpp-mac-arm64-apple-metal-advsimd-2.86.1/llama-server
if curl -s -m 2 localhost:1234/v1/models >/dev/null 2>&1; then
  echo "LM Studio's server is answering on :1234. Quit LM Studio first (one model in memory at a time)." >&2; exit 1
fi
COMMON=(-c 8192 -fa on --jinja --load-mode mmap --host 127.0.0.1 --port 8771 --alias $J)
case $J in
  gemma) ARGS=(-m ~/.lmstudio/models/lmstudio-community/gemma-4-12B-it-QAT-GGUF/gemma-4-12B-it-QAT-Q4_0.gguf -ngl 99 --reasoning off) ;;
  qwen4) ARGS=(-m ~/.lmstudio/models/unsloth/Qwen4-35B-A3B-GGUF/Qwen4-35B-A3B-UD-Q3_K_XL-00001-of-00002.gguf
               -ngl 34 -ot per_layer_token_embd=CPU --reasoning off) ;;
  *) echo "unknown judge: $J" >&2; exit 2 ;;
esac
$BIN "${ARGS[@]}" "${COMMON[@]}" > $R/serve-$J.log 2>&1 &
echo $! > $R/server.pid
( while kill -0 $(cat $R/server.pid) 2>/dev/null; do
    f=$(memory_pressure | awk '/free percentage/{gsub("%","",$5);print $5}')
    if [ "$f" -lt 8 ]; then echo "$(date) WATCHDOG kill at $f% free" >> $R/watchdog.log; kill $(cat $R/server.pid); fi
    sleep 1
  done ) &
for i in $(seq 1 120); do curl -s -m 2 127.0.0.1:8771/health | grep -q ok && { echo "$J ready on :8771 (pid $(cat $R/server.pid))"; exit 0; }; sleep 2; done
echo "$J did not become ready; see runs/serve-$J.log" >&2; exit 1
