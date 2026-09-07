# claude-statusline

Claude Code 용 2줄 statusline — 디렉토리 · 모델 · **effort** · 버전 · output-style · **컨텍스트 잔량** · **비용/시간당** · **플랜 사용량(5h·7d)**.
Windows · macOS · Ubuntu 공용. 경로 하드코딩 없음(홈 자동 인식).

```
📁 ~/nqvm-ais   🤖 Opus 5   ⚡ ultracode   📦 v2.1.260   🍔 default
🧠 29% [===-------]   💰 $43.39 ($11.83/h)   📊 5h 4% ↻4h50m · 7d 20% ↻18h50m
```

## 설치 (원라인)

**Windows (PowerShell)**
```powershell
irm https://raw.githubusercontent.com/imtelloper/claude-statusline/main/install.ps1 | iex
```

**macOS / Ubuntu / Linux**
```sh
curl -fsSL https://raw.githubusercontent.com/imtelloper/claude-statusline/main/install.sh | sh
```

설치 후 **Claude Code 를 재시작**(또는 새 세션)하면 하단에 나타납니다.

## 전제 조건
- **Node.js** 설치 + PATH 등록 (`node -v` 되면 OK)
- Claude Code (statusLine 기능 지원 버전)

## 무엇을 하나
설치 스크립트는:
1. `~/.claude/statusline.js` 다운로드
2. `~/.claude/settings.json` 의 `statusLine` 항목을 **병합**(기존 설정은 보존)
   ```json
   "statusLine": {
     "type": "command",
     "command": "node -e \"require(require('os').homedir()+'/.claude/statusline.js')\"",
     "padding": 0,
     "refreshInterval": 3
   }
   ```

`refreshInterval` (초) 은 이벤트 기반 갱신에 **더해** N 초마다 statusline 을 재실행합니다. 없으면 Claude 가 응답·툴 실행 중일 때만 갱신되어 유휴 상태에서 값이 멈춰 보입니다. 더 촘촘하게 원하면 `1`, 프로세스 스폰이 부담되면 `10` 으로 조정하세요.

`command` 가 실행 시 `os.homedir()` 로 홈을 스스로 찾으므로 **사용자명·OS 무관**하게 동작합니다.

## 표시 항목
| | 소스 |
|--|--|
| 📁 디렉토리 | `workspace.current_dir` (홈상대 `~`) |
| 🤖 모델 | `model.display_name` |
| ⚡ effort | `effort.level` (low/medium/high/xhigh/max). ultracode 면 `ultracode` 로 표시 |
| 📦 버전 | `version` |
| 🍔 output-style | `output_style.name` |
| 🧠 컨텍스트 잔량 | `context_window.remaining_percentage` (없으면 트랜스크립트 추정) |
| 💰 비용 / 시간당 | `cost.total_cost_usd`, wall-clock 기반 `$/h` |
| 📊 플랜 사용량 | `rate_limits.five_hour` / `seven_day` 사용됨 % + 리셋 카운트다운 |

> 📊 플랜 사용량(`rate_limits`)은 **Claude Pro/Max 로그인 + 세션 첫 응답 이후**에만 옵니다. 무료 플랜이면 그 항목만 자동으로 숨겨집니다. 모델별(per-model) 주간 한도는 Claude Code 가 statusLine 에 노출하지 않아 표시할 수 없습니다.

## 안정성

- **폭**: CC 가 넘겨주는 `COLUMNS` 안에 스스로 맞춘다. 좁아지면 L1 은 🍔→📦→⚡, L2 는 📊→💰 순으로 세그먼트를 버리고 경로는 앞에서 자른다. 잘라낼 곳을 Ink 의 `wrap="truncate"` 가 아니라 스크립트가 고른다.
- **트랜스크립트**: 90MB 까지 커지므로 전체를 읽지 않고 끝 256KB 만 읽는다. 컨텍스트 폴백과 ultracode 마커가 이 버퍼를 공유한다.
- **입력**: 빈 입력·깨진 JSON·숫자 자리의 문자열에도 죽지 않고 항상 정확히 2줄을 낸다.

`node test.js` — 19개 케이스(빈 입력, 40칸 터미널, 60MB 폴백, ultracode 전환 등) 검증.

> ⚠️ 터미널이 xterm.js 를 Unicode v6 로 쓰면(예: `@xterm/addon-unicode11` 미로드) astral emoji 를 1칸으로 계산해
> CC 의 계산(2칸)과 어긋나 글자가 번진다. 터미널 쪽에서 unicode11 애드온을 켜면 해결된다.

## 제거
`~/.claude/settings.json` 에서 `statusLine` 키를 지우고 `~/.claude/statusline.js` 를 삭제하면 됩니다.

## 라이선스
MIT
