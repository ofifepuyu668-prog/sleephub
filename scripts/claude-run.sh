#!/usr/bin/env bash
# Запуск Claude Code по файлу-промту (без истории, каждая сессия новая).
# bash scripts/claude-run.sh docs/prompts/<файл>.md [max_turns]
# Результат: .hermes-runs/<время>.json (итог) и .log (stderr). PID - в .hermes-runs/last.pid
set -uo pipefail
cd "$(dirname "$0")/.."
PROMPT="$1"; TURNS="${2:-200}"
[ -f "$PROMPT" ] || { echo "нет файла $PROMPT" >&2; exit 1; }
mkdir -p .hermes-runs
TS=$(date +%Y%m%d-%H%M%S)
echo $$ > .hermes-runs/last.pid
echo "$TS $PROMPT" > .hermes-runs/last.run
claude -p \
  --model opus \
  --permission-mode acceptEdits \
  --max-turns "$TURNS" \
  --output-format json \
  --allowedTools "Read,Edit,Write,Glob,Grep,TodoWrite,WebFetch,WebSearch,Bash(git:*),Bash(npm:*),Bash(npx:*),Bash(node:*),Bash(pnpm:*),Bash(python:*),Bash(py:*),Bash(pip:*),Bash(uv:*),Bash(pytest:*),Bash(ls:*),Bash(mkdir:*),Bash(cat:*),Bash(cp:*),Bash(mv:*),Bash(rm:*),Bash(curl:*),Bash(grep:*),Bash(find:*),Bash(head:*),Bash(tail:*),Bash(wc:*),Bash(sed:*),Bash(echo:*),Bash(cd:*)" \
  --disallowedTools "Bash(ssh:*),Bash(scp:*),Bash(git push:*),Bash(docker compose config:*)" \
  < "$PROMPT" > ".hermes-runs/$TS.json" 2> ".hermes-runs/$TS.log"
echo "exit=$?" >> ".hermes-runs/$TS.log"
echo "done $TS" > .hermes-runs/last.done
