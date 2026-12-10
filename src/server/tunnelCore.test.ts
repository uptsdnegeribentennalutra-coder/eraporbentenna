import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateAgentMjsScript,
  generateWindowsBatScript,
  hashSecret,
  maskIpAddress,
  normalizeSlug,
  parseDeviceLabel,
  renderTeacherGateHtml,
  rewriteProxyCss,
  rewriteProxyHtml,
  rewriteProxyLocation,
  signToken,
  validatePort,
  verifySecretHash,
  verifyToken,
} from './tunnelCore';

test('normalizeSlug and validatePort enforce safe tunnel bounds', () => {
  assert.equal(normalizeSlug('  SDN Bentenna! 2026  '), 'sdn-bentenna-2026');
  assert.equal(normalizeSlug('ab'), 'erapor-sd');
  assert.equal(validatePort('8535'), 8535);
  assert.equal(validatePort(99999, 8535), 8535);
  assert.equal(validatePort(-5, 8535), 8535);
});

test('hashSecret/verifySecretHash and signToken/verifyToken work with timingSafeEqual', () => {
  const hashed = hashSecret('pin-rahasia');
  assert.equal(verifySecretHash('pin-rahasia', hashed), true);
  assert.equal(verifySecretHash('salah', hashed), false);

  const key = 'test-signing-key-32-chars-minimum!';
  const token = signToken({ sessionId: 's1', slug: 'sdn1', exp: Date.now() + 60_000 }, key);
  const verified = verifyToken<{ sessionId: string; slug: string }>(token, key);
  assert.equal(verified?.sessionId, 's1');
  assert.equal(verifyToken(token + 'x', key), null);

  const expired = signToken({ sessionId: 's2', exp: Date.now() - 1000 }, key);
  assert.equal(verifyToken(expired, key), null);
});

test('rewriteProxyLocation, rewriteProxyHtml, and rewriteProxyCss prefix localhost:8535 paths cleanly', () => {
  assert.equal(rewriteProxyLocation('http://localhost:8535/dashboard', 'sdn-1', 8535), '/r/sdn-1/dashboard');
  assert.equal(rewriteProxyLocation('/login', 'sdn-1', 8535), '/r/sdn-1/login');
  assert.equal(rewriteProxyLocation('/r/sdn-1/nilai', 'sdn-1', 8535), '/r/sdn-1/nilai');

  const html =
    '<html><head><link rel="stylesheet" href="/css/app.css"></head><body><form action="http://localhost:8535/simpan"><img src="/img/logo.png"></form></body></html>';
  const rewritten = rewriteProxyHtml(html, 'sdn-1', 8535);
  assert.match(rewritten, /href="\/r\/sdn-1\/css\/app\.css"/);
  assert.match(rewritten, /action="\/r\/sdn-1\/simpan"/);
  assert.match(rewritten, /src="\/r\/sdn-1\/img\/logo\.png"/);
  assert.match(rewritten, /window\.fetch/);

  const css = 'body { background: url(/assets/bg.png); }';
  assert.match(rewriteProxyCss(css, 'sdn-1', 8535), /url\(\/r\/sdn-1\/assets\/bg\.png\)/);
});

test('parseDeviceLabel and maskIpAddress format telemetry cleanly', () => {
  assert.equal(
    parseDeviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36'),
    'Chrome · Windows',
  );
  assert.equal(maskIpAddress('::ffff:192.168.1.45'), '192.168.*.*');
});

test('generateAgentMjsScript, generateWindowsBatScript, and renderTeacherGateHtml produce safe outputs', () => {
  const mjs = generateAgentMjsScript({
    serverOrigin: 'https://rapor.example.com',
    slug: 'sdn-1',
    agentSecret: 'sec123',
    localPort: 8535,
  });
  assert.match(mjs, /LOCAL_PORT = 8535/);
  assert.match(mjs, /\/api\/agent\/pull/);

  const bat = generateWindowsBatScript({
    serverOrigin: 'https://rapor.example.com',
    slug: 'sdn-1',
    agentSecret: 'sec123',
    localPort: 8535,
  });
  assert.match(bat, /System32\\WindowsPowerShell\\v1\.0\\powershell\.exe/);
  assert.match(bat, /::POWERSHELL_SCRIPT_START::/);
  assert.match(bat, /-ExecutionPolicy Bypass -File "%PS_TMP%"/);

  const gate = renderTeacherGateHtml({
    slug: 'sdn-1',
    schoolName: '<script>alert(1)</script> SDN 1',
    localPort: 8535,
    requirePin: true,
    agentOnline: true,
  });
  assert.equal(gate.includes('<script>alert(1)</script>'), false);
  assert.match(gate, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});
