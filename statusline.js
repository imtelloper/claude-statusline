#!/usr/bin/env node
/* Claude Code statusline (2 lines)
 * L1: 📁dir · 🤖model · ⚡effort(ultracode 포함) · 📦version · 🍔output-style
 * L2: 🧠 Context Remaining bar · 💰 cost($/h) · 📊 plan usage used% (5h·7d, /usage 와 동일) */
'use strict';
const fs = require('fs');

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => {
  let d = {};
  try { d = JSON.parse(raw); } catch (e) { /* no input */ }

  // ── ANSI helpers ──
  const c = (code, s) => `\x1b[${code}m${s}\x1b[0m`;
  const DIM = '2';
  const BOLD = '1';
  const CYAN = '38;5;44';
  const GREEN = '38;5;35';
  const YELLOW = '38;5;179';
  const ORANGE = '38;5;173';
  const RED = '38;5;203';
  const MAGENTA = '38;5;171';
  // remaining: high=green,low=red | used: low=green,high=red
  const remColor = (p) => (p > 50 ? GREEN : p > 20 ? YELLOW : RED);
  const usedColor = (p) => (p < 50 ? GREEN : p < 80 ? YELLOW : RED);
  const bar = (p) => {
    const fill = Math.max(0, Math.min(10, Math.round(p / 10)));
    return c(remColor(p), '='.repeat(fill)) + c(DIM, '-'.repeat(10 - fill));
  };
  const SEP = '   ';
  // 표시 폭. CC 는 Bun.stringWidth(s,{ambiguousIsNarrow:true}) 로 재므로
  // 이 스크립트가 쓰는 문자 한정: astral emoji 와 ⚡(U+26A1) 만 2칸, 나머지(·↻ 포함)는 1칸.
  const vw = (s) => {
    let w = 0;
    for (const ch of s.replace(/\x1b\[[0-9;]*m/g, '')) {
      const cp = ch.codePointAt(0);
      w += (cp > 0xffff || cp === 0x26a1) ? 2 : 1;
    }
    return w;
  };

  // ── basic fields ──
  const model = (d.model && (d.model.display_name || d.model.id)) || 'Claude';
  const version = d.version || '';
  const style = (d.output_style && d.output_style.name) || 'default';
  const cwd = (d.workspace && d.workspace.current_dir) || d.cwd || process.cwd();

  const home = (process.env.USERPROFILE || process.env.HOME || '').replace(/\\/g, '/');
  let dir = String(cwd).replace(/\\/g, '/');
  if (home && dir.toLowerCase().startsWith(home.toLowerCase())) dir = '~' + dir.slice(home.length);

  const num = (v) => (Number.isFinite(v) ? v : 0); // 숫자 아닌 값이 오면 toFixed 가 죽는다
  const cost = num(d.cost && d.cost.total_cost_usd);
  const durMs = num(d.cost && d.cost.total_duration_ms);
  const rate = durMs > 0 ? (cost / (durMs / 3600000)) : 0;

  // ── 트랜스크립트 꼬리 ──
  // 컨텍스트 폴백과 ultracode 마커 양쪽이 쓴다. 트랜스크립트는 90MB+ 까지 커지므로
  // 전체를 읽지 않고 끝 256KB 만 읽는다 (usage 레코드도 전환 마커도 끝부분에 있다).
  const tail = (() => {
    try {
      const tp = d.transcript_path;
      if (!tp || !fs.existsSync(tp)) return '';
      const fd = fs.openSync(tp, 'r');
      try {
        const size = fs.fstatSync(fd).size;
        const len = Math.min(size, 262144);
        const buf = Buffer.allocUnsafe(len);
        fs.readSync(fd, buf, 0, len, size - len);
        return buf.toString('utf8'); // 첫 줄은 잘렸을 수 있으나 parse 실패로 걸러짐
      } finally { fs.closeSync(fd); }
    } catch (e) { return ''; }
  })();

  // ── effort (+ ultracode) ──
  // CC 는 ultracode 를 statusLine 페이로드에 넣지 않는다. settings 의 "ultracode" 는
  // 세션 시작 시드일 뿐이고 런타임 토글(/effort, /model)은 파일에 안 써진다. 그래서
  // 트랜스크립트의 최신 전환 마커를 우선하고, 없으면 시드로 되돌아간다.
  // ponytail: 꼬리 256KB 밖의 오래된 전환은 놓치고 시드를 쓴다. 문제되면 스캔 범위를 늘려라.
  const effort = (d.effort && d.effort.level) || '';
  const ultra = (() => {
    const on = tail.lastIndexOf('"ultra_effort_enter"');
    const off = tail.lastIndexOf('"ultra_effort_exit"');
    if (on >= 0 || off >= 0) return on > off;
    try {
      const cfg = process.env.CLAUDE_CONFIG_DIR
        || `${process.env.USERPROFILE || process.env.HOME || ''}/.claude`;
      return JSON.parse(fs.readFileSync(`${cfg}/settings.json`, 'utf8')).ultracode === true;
    } catch (e) { return false; }
  })();
  // ultracode 는 실효 effort 가 xhigh 일 때만 활성이다 (CC: qv() = flag && workflows && xhigh)
  const effortLabel = (ultra && effort === 'xhigh') ? 'ultracode' : effort;
  const effortColor = { low: DIM, medium: GREEN, high: YELLOW, xhigh: ORANGE, max: RED, ultracode: MAGENTA };

  // ── context remaining (CC-provided; fallback to transcript usage) ──
  // remaining_percentage 는 세션 시작·/clear·/compact 직후 null 이라 폴백이 실제로 돈다.
  let ctx = null;
  if (d.context_window && Number.isFinite(d.context_window.remaining_percentage)) {
    ctx = Math.max(0, Math.min(100, Math.round(d.context_window.remaining_percentage)));
  } else if (tail) {
    const lines = tail.split('\n');
    let used = 0;
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      try {
        const o = JSON.parse(lines[i]);
        const u = o.message && o.message.usage;
        if (u) { used = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0); break; }
      } catch (e) { /* skip */ }
    }
    const limit = (used > 200000 || d.exceeds_200k_tokens) ? 1000000 : 200000;
    ctx = Math.max(0, Math.min(100, Math.round(((limit - used) / limit) * 100)));
  }

  // ── plan usage USED% (rate_limits: /usage 와 동일 소스, Pro/Max only) ──
  const resetIn = (ts) => {
    if (!ts) return '';
    const s = ts - Math.floor(Date.now() / 1000);
    if (s <= 0) return '';
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h > 0 ? `↻${h}h${m}m` : `↻${m}m`;
  };
  const usageSeg = (label, w) => {
    if (!w || typeof w.used_percentage !== 'number') return null;
    const u = Math.max(0, Math.round(w.used_percentage));
    const r = resetIn(w.resets_at);
    return `${label} ${c(usedColor(u), u + '%')}${r ? ' ' + c(DIM, r) : ''}`;
  };
  const rl = d.rate_limits || {};
  const usage = [usageSeg('5h', rl.five_hour), usageSeg('7d', rl.seven_day)].filter(Boolean);

  // 렌더는 Ink 의 wrap="truncate" — 폭을 넘기면 잘린다. CC 가 넘겨주는 COLUMNS 안에
  // 스스로 맞춰서, 잘라낼 곳을 Ink 가 아니라 우리가 고른다. 덜 중요한 세그먼트부터 버린다.
  const cols = parseInt(process.env.COLUMNS, 10) || 120;
  const shrink = (parts) => { while (parts.length > 1 && vw(parts.join(SEP)) > cols) parts.pop(); };

  // ── line 1 ── (좁아지면 🍔 → 📦 → ⚡ 순으로 탈락, 경로는 앞에서 잘림)
  const p1 = [`🤖 ${c(BOLD, model)}`];
  if (effortLabel) p1.push(`⚡ ${c(effortColor[effortLabel] || DIM, effortLabel)}`);
  if (version) p1.push(`📦 ${c(GREEN, 'v' + version)}`);
  p1.push(`🍔 ${c(ORANGE, style)}`);
  shrink(p1);
  const budget = cols - vw(p1.join(SEP)) - vw(SEP) - 3; // 3 = '📁 '
  if (budget < vw(dir)) dir = budget >= 12 ? '...' + dir.slice(-(budget - 3)) : '';
  if (dir) p1.unshift(`📁 ${c(CYAN, dir)}`);

  // ── line 2 ── (좁아지면 📊 → 💰 순으로 탈락)
  const p2 = [];
  p2.push(`🧠 ${ctx !== null ? `${c(remColor(ctx), ctx + '%')} [${bar(ctx)}]` : c(DIM, 'n/a')}`);
  p2.push(`💰 ${c(GREEN, '$' + cost.toFixed(2))} ${c(DIM, '($' + rate.toFixed(2) + '/h)')}`);
  if (usage.length) p2.push(`📊 ${usage.join(' · ')}`);
  shrink(p2);

  process.stdout.write(`${p1.join(SEP)}\n${p2.join(SEP)}`);
});
