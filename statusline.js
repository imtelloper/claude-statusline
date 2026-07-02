#!/usr/bin/env node
/* Claude Code statusline (2 lines)
 * L1: 📁dir · 🤖model · 📦version · 🍔output-style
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
  // remaining: high=green,low=red | used: low=green,high=red
  const remColor = (p) => (p > 50 ? GREEN : p > 20 ? YELLOW : RED);
  const usedColor = (p) => (p < 50 ? GREEN : p < 80 ? YELLOW : RED);
  const bar = (p) => {
    const fill = Math.max(0, Math.min(10, Math.round(p / 10)));
    return c(remColor(p), '='.repeat(fill)) + c(DIM, '-'.repeat(10 - fill));
  };

  // ── basic fields ──
  const model = (d.model && (d.model.display_name || d.model.id)) || 'Claude';
  const version = d.version || '';
  const style = (d.output_style && d.output_style.name) || 'default';
  const cwd = (d.workspace && d.workspace.current_dir) || d.cwd || process.cwd();

  const home = (process.env.USERPROFILE || process.env.HOME || '').replace(/\\/g, '/');
  let dir = String(cwd).replace(/\\/g, '/');
  if (home && dir.toLowerCase().startsWith(home.toLowerCase())) dir = '~' + dir.slice(home.length);

  const cost = (d.cost && d.cost.total_cost_usd) || 0;
  const durMs = (d.cost && d.cost.total_duration_ms) || 0;
  const rate = durMs > 0 ? (cost / (durMs / 3600000)) : 0;

  // ── context remaining (CC-provided; fallback to transcript usage) ──
  let ctx = null;
  if (d.context_window && typeof d.context_window.remaining_percentage === 'number') {
    ctx = Math.max(0, Math.min(100, Math.round(d.context_window.remaining_percentage)));
  } else {
    try {
      const tp = d.transcript_path;
      if (tp && fs.existsSync(tp)) {
        const lines = fs.readFileSync(tp, 'utf8').trim().split('\n');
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
    } catch (e) { /* unavailable */ }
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

  // ── line 1 ──
  const p1 = [`📁 ${c(CYAN, dir)}`, `🤖 ${c(BOLD, model)}`];
  if (version) p1.push(`📦 ${c(GREEN, 'v' + version)}`);
  p1.push(`🍔 ${c(ORANGE, style)}`);

  // ── line 2 ──
  const p2 = [];
  p2.push(`🧠 ${ctx !== null ? `${c(remColor(ctx), ctx + '%')} [${bar(ctx)}]` : c(DIM, 'n/a')}`);
  p2.push(`💰 ${c(GREEN, '$' + cost.toFixed(2))} ${c(DIM, '($' + rate.toFixed(2) + '/h)')}`);
  if (usage.length) p2.push(`📊 ${usage.join(' · ')}`);

  process.stdout.write(`${p1.join('   ')}\n${p2.join('   ')}`);
});
