#!/usr/bin/env node
/* claude-statusline installer — statusline.js 다운로드 + settings.json 의 statusLine 병합(기존 설정 보존).
 * Windows / macOS / Ubuntu 공용. Node.js 만 있으면 됨. */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');

const RAW = 'https://raw.githubusercontent.com/imtelloper/claude-statusline/main/statusline.js';
const dir = path.join(os.homedir(), '.claude');
const scriptPath = path.join(dir, 'statusline.js');
const settingsPath = path.join(dir, 'settings.json');

/** URL 다운로드 (리다이렉트 추종) */
function download(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        resolve(download(res.headers.location));
        return;
      }
      if (res.statusCode !== 200) { reject(new Error('HTTP ' + res.statusCode + ' for ' + url)); return; }
      let d = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { d += c; });
      res.on('end', () => resolve(d));
    }).on('error', reject);
  });
}

(async () => {
  fs.mkdirSync(dir, { recursive: true });

  // 1) statusline.js 설치
  const js = await download(RAW);
  fs.writeFileSync(scriptPath, js);
  console.log('✓ statusline.js → ' + scriptPath);

  // 2) settings.json 의 statusLine 병합 (기존 키 보존)
  let s = {};
  try { s = JSON.parse(fs.readFileSync(settingsPath, 'utf8')); } catch (e) { /* 새 파일 */ }
  s.statusLine = {
    type: 'command',
    command: 'node -e "require(require(\'os\').homedir()+\'/.claude/statusline.js\')"',
    padding: 0,
    refreshInterval: 3, // 초 — 이벤트 갱신에 더해 3초마다 재실행 (유휴 중에도 갱신)
  };
  fs.writeFileSync(settingsPath, JSON.stringify(s, null, 2) + '\n');
  console.log('✓ statusLine merged → ' + settingsPath);

  console.log('\nDone. Restart Claude Code (or open a new session) to see the statusline.');
})().catch((e) => {
  console.error('Install failed:', e.message);
  process.exit(1);
});
