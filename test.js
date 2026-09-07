#!/usr/bin/env node
/* node test.js — statusline.js 가 어떤 입력에도 정확히 2줄, 폭 안에, 안 죽고 나오는지 확인 */
'use strict';
const assert = require('assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SCRIPT = path.join(__dirname, 'statusline.js');

/** 스크립트가 CC 와 동일하게 재는 표시 폭 (astral emoji 와 ⚡ 만 2칸) */
const vw = (s) => {
  let w = 0;
  for (const ch of s.replace(/\x1b\[[0-9;]*m/g, '')) {
    const cp = ch.codePointAt(0);
    w += (cp > 0xffff || cp === 0x26a1) ? 2 : 1;
  }
  return w;
};

const run = (payload, cols) => {
  const env = Object.assign({}, process.env);
  if (cols) env.COLUMNS = String(cols); else delete env.COLUMNS;
  return execFileSync(process.execPath, [SCRIPT], {
    input: typeof payload === 'string' ? payload : JSON.stringify(payload),
    encoding: 'utf8',
    env,
  });
};

const base = {
  model: { display_name: 'Opus 5 (1M context)' },
  effort: { level: 'xhigh' },
  version: '2.1.260',
  output_style: { name: 'default' },
  workspace: { current_dir: 'D:\\DEVELOPMENT\\claude-statusline' },
  cost: { total_cost_usd: 1.5, total_duration_ms: 120000 },
  context_window: { remaining_percentage: 91 },
  rate_limits: {
    five_hour: { used_percentage: 78, resets_at: Math.floor(Date.now() / 1000) + 3600 },
    seven_day: { used_percentage: 37, resets_at: Math.floor(Date.now() / 1000) + 90000 },
  },
};

const cases = [
  ['정상', base, 171],
  ['빈 입력', '', 171],
  ['깨진 JSON', '{not json', 171],
  ['빈 객체', {}, 171],
  ['remaining_percentage=null', Object.assign({}, base, { context_window: { remaining_percentage: null } }), 171],
  ['cost/rate_limits 없음', { model: { display_name: 'X' } }, 171],
  ['숫자 자리에 문자열', Object.assign({}, base, { cost: { total_cost_usd: 'x', total_duration_ms: 'y' } }), 171],
  ['effort 미상 값', Object.assign({}, base, { effort: { level: 'weird' } }), 171],
  ['아주 긴 경로', Object.assign({}, base, {
    workspace: { current_dir: 'D:\\' + Array(40).fill('verylongsegment').join('\\') },
  }), 171],
  ['좁은 터미널 40', base, 40],
  ['극단적으로 좁은 20', base, 20],  // 20칸에는 모델명 하나도 안 들어간다 — 폭 검사 면제
  ['COLUMNS 없음', base, null],
];

let failed = 0;
for (const [name, payload, cols] of cases) {
  let out;
  try {
    out = run(payload, cols);
  } catch (e) {
    console.error(`FAIL ${name}: 프로세스가 죽음 — ${e.message}`);
    failed += 1;
    continue;
  }
  try {
    const lines = out.split('\n');
    assert.strictEqual(lines.length, 2, `줄 수가 2가 아님 (${lines.length})`);
    for (const l of lines) {
      assert.ok(!/[\x00-\x08\x0b-\x1a\x1c-\x1f\x7f]/.test(l), '제어문자가 섞임');
      // 40칸 미만은 모델명 하나도 안 들어가므로 Ink 의 truncate 에 맡긴다 (grapheme 단위라 안 깨짐)
      if (cols && cols >= 40) assert.ok(vw(l) <= cols, `폭 초과: ${vw(l)} > ${cols}`);
    }
    console.log(`ok   ${name}  (폭 ${lines.map(vw).join('/')})`);
  } catch (e) {
    console.error(`FAIL ${name}: ${e.message}\n     ${JSON.stringify(out)}`);
    failed += 1;
  }
}

// ultracode 재구성: 트랜스크립트 전환 마커 > settings 시드
{
  const NL = String.fromCharCode(10);
  const BS2 = String.fromCharCode(92);
  const tmp = path.join(os.tmpdir(), 'cc-statusline-test-ultra.jsonl');
  const rec = (type) => JSON.stringify({ attachment: { type }, timestamp: 'x' }) + NL;
  const noise = JSON.stringify({ type: 'noise' }) + NL;
  const probe = (lines) => {
    fs.writeFileSync(tmp, lines);
    return run(Object.assign({}, base, { transcript_path: tmp }), 171);
  };
  const cases2 = [
    ['enter 마커 → ultracode', noise + rec('ultra_effort_enter') + noise, true],
    ['enter 후 exit → 일반 effort', rec('ultra_effort_enter') + noise + rec('ultra_effort_exit'), false],
    ['exit 후 enter → ultracode', rec('ultra_effort_exit') + noise + rec('ultra_effort_enter'), true],
  ];
  for (const [name, body, wantUltra] of cases2) {
    const out = probe(body);
    const has = /ultracode/.test(out);
    if (has === wantUltra) console.log(`ok   ${name}`);
    else { console.error(`FAIL ${name}: ultracode 표시 ${has}, 기대 ${wantUltra}`); failed += 1; }
  }
  // 마커가 없으면 settings 시드로 폴백 — 임시 CLAUDE_CONFIG_DIR 로 양쪽 확인
  for (const [seed, want] of [[true, true], [false, false]]) {
    const cfg = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-cfg-'));
    fs.writeFileSync(path.join(cfg, 'settings.json'), JSON.stringify({ ultracode: seed }));
    fs.writeFileSync(tmp, noise + noise);
    const env = Object.assign({}, process.env, { COLUMNS: '171', CLAUDE_CONFIG_DIR: cfg.split(BS2).join(String.fromCharCode(47)) });
    const out = execFileSync(process.execPath, [SCRIPT], {
      input: JSON.stringify(Object.assign({}, base, { transcript_path: tmp })), encoding: 'utf8', env,
    });
    const has = /ultracode/.test(out);
    if (has === want) console.log(`ok   마커 없음 + settings 시드 ${seed}`);
    else { console.error(`FAIL 마커 없음 + settings 시드 ${seed}: ultracode 표시 ${has}`); failed += 1; }
    fs.rmSync(cfg, { recursive: true, force: true });
  }
  // ultracode 는 effort 가 xhigh 일 때만
  fs.writeFileSync(tmp, rec('ultra_effort_enter'));
  const notXhigh = run(Object.assign({}, base, { transcript_path: tmp, effort: { level: 'high' } }), 171);
  if (!/ultracode/.test(notXhigh)) console.log('ok   effort=high 면 ultracode 표시 안 함');
  else { console.error('FAIL effort=high 인데 ultracode 표시됨'); failed += 1; }
  fs.unlinkSync(tmp);
}

// 트랜스크립트 폴백: 전체가 아니라 꼬리만 읽는지 — 큰 파일로 시간 측정
{
  const big = path.join(os.tmpdir(), 'cc-statusline-test-transcript.jsonl');
  const filler = JSON.stringify({ type: 'noise', pad: 'x'.repeat(4000) }) + '\n';
  const usage = JSON.stringify({ message: { usage: { input_tokens: 50000, cache_read_input_tokens: 50000 } } }) + '\n';
  fs.writeFileSync(big, filler.repeat(15000) + usage); // 약 60MB
  const t0 = Date.now();
  const out = run(Object.assign({}, base, { context_window: { remaining_percentage: null }, transcript_path: big }), 171);
  const ms = Date.now() - t0;
  fs.unlinkSync(big);
  try {
    assert.ok(/50%/.test(out), '꼬리의 usage 레코드에서 50% 를 못 읽음');
    assert.ok(ms < 1500, `폴백이 너무 느림 (${ms}ms) — 전체 파일을 읽고 있을 수 있음`);
    console.log(`ok   60MB 트랜스크립트 폴백  (${ms}ms)`);
  } catch (e) {
    console.error(`FAIL 트랜스크립트 폴백: ${e.message}`);
    failed += 1;
  }
}

if (failed) { console.error(`\n${failed} failed`); process.exit(1); }
console.log('\nall passed');
