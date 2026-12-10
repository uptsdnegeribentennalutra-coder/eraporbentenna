import crypto from 'node:crypto';

export const SLUG_PATTERN = /^[a-z0-9\-]{3,40}$/;

export function normalizeSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\-]/g, '')
    .replace(/\-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned.length >= 3 ? cleaned : 'erapor-sd';
}

export function validatePort(port: unknown, fallback = 8535): number {
  const n = Number(port);
  if (!Number.isFinite(n)) return fallback;
  const rounded = Math.round(n);
  if (rounded < 1 || rounded > 65535) return fallback;
  return rounded;
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function parseDeviceLabel(userAgent: string): string {
  const ua = userAgent.toLowerCase();
  let browser = 'Browser';
  if (ua.includes('edg/')) browser = 'Edge';
  else if (ua.includes('chrome/') && !ua.includes('edg/')) browser = 'Chrome';
  else if (ua.includes('firefox/')) browser = 'Firefox';
  else if (ua.includes('safari/') && !ua.includes('chrome/')) browser = 'Safari';

  let os = 'Perangkat';
  if (ua.includes('windows')) os = 'Windows';
  else if (ua.includes('mac os') || ua.includes('macintosh')) os = 'macOS';
  else if (ua.includes('android')) os = 'Android';
  else if (ua.includes('iphone') || ua.includes('ipad')) os = 'iOS';
  else if (ua.includes('linux')) os = 'Linux';

  return `${browser} · ${os}`;
}

export function maskIpAddress(ip: string | undefined): string {
  if (!ip) return '-';
  const clean = ip.replace(/^::ffff:/, '').trim();
  const parts = clean.split('.');
  if (parts.length === 4) {
    return `${parts[0]}.${parts[1]}.*.*`;
  }
  if (clean.includes(':')) {
    return `${clean.split(':').slice(0, 3).join(':')}::*`;
  }
  return clean.slice(0, 16);
}

export function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecretHash(secret: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(secret, salt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function signToken(payload: Record<string, unknown>, signingKey: string): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', signingKey).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken<T extends Record<string, unknown>>(
  token: string,
  signingKey: string,
): T | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', signingKey).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T;
    if (typeof parsed.exp === 'number' && Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function rewriteProxyLocation(
  locationHeader: string,
  slug: string,
  localPort: number,
): string {
  const trimmed = locationHeader.trim();
  const basePrefix = `/r/${slug}`;
  const localOrigins = [
    `http://localhost:${localPort}`,
    `http://127.0.0.1:${localPort}`,
    `https://localhost:${localPort}`,
    `https://127.0.0.1:${localPort}`,
  ];

  for (const origin of localOrigins) {
    if (trimmed.startsWith(origin)) {
      const rest = trimmed.slice(origin.length) || '/';
      return rest.startsWith(basePrefix) ? rest : `${basePrefix}${rest.startsWith('/') ? rest : `/${rest}`}`;
    }
  }

  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    if (trimmed === basePrefix || trimmed.startsWith(`${basePrefix}/`)) {
      return trimmed;
    }
    return `${basePrefix}${trimmed}`;
  }

  return trimmed;
}

export function rewriteProxyCss(css: string, slug: string, localPort: number): string {
  const basePrefix = `/r/${slug}`;
  let out = css
    .replaceAll(`http://localhost:${localPort}`, basePrefix)
    .replaceAll(`http://127.0.0.1:${localPort}`, basePrefix);

  out = out.replace(/url\(\s*(['"]?)\/(?!\/|r\/)/gi, `url($1${basePrefix}/`);
  return out;
}

export function rewriteProxyHtml(html: string, slug: string, localPort: number): string {
  const basePrefix = `/r/${slug}`;
  let out = html
    .replaceAll(`http://localhost:${localPort}`, basePrefix)
    .replaceAll(`http://127.0.0.1:${localPort}`, basePrefix);

  // Rewrite root-relative HTML attributes (href="/...", src="/...", action="/...")
  out = out.replace(
    /\b(href|src|action|data-url|formaction)\s*=\s*(["'])\/(?!\/)/gi,
    (_match, attr: string, quote: string) => `${attr}=${quote}${basePrefix}/`,
  );

  // Avoid double-prefixing if the upstream HTML already referenced /r/<slug>/
  out = out.replaceAll(`${basePrefix}${basePrefix}/`, `${basePrefix}/`);

  // Rewrite inline CSS url(/...)
  out = out.replace(/url\(\s*(['"]?)\/(?!\/|r\/)/gi, `url($1${basePrefix}/`);

  // Inject lightweight fetch/XHR path prefix shim so AJAX requests in e-Rapor stay inside /r/:slug
  const shim = `<script>(function(){var p=${JSON.stringify(basePrefix)};function rw(u){if(typeof u==='string'&&u.startsWith('/')&&!u.startsWith('//')&&!u.startsWith(p+'/')&&u!==p&&!u.startsWith('/api/tunnel/')){return p+u;}return u;}var origFetch=window.fetch;if(origFetch){window.fetch=function(input,init){if(typeof input==='string'){input=rw(input);}else if(input&&typeof input.url==='string'){var nextUrl=rw(input.url.replace(window.location.origin,''));if(nextUrl!==input.url){input=new Request(nextUrl,input);}}return origFetch.call(this,input,init);};}var origOpen=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){var args=Array.prototype.slice.call(arguments);if(typeof u==='string'){args[1]=rw(u);}return origOpen.apply(this,args);};})();</script>`;

  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head([^>]*)>/i, `<head$1>${shim}`);
  } else {
    out = `${shim}${out}`;
  }

  return out;
}

export function generateAgentMjsScript(params: {
  serverOrigin: string;
  slug: string;
  agentSecret: string;
  localPort: number;
}): string {
  const safeOrigin = params.serverOrigin.replace(/\/+$/, '');
  return `// Agen Penghubung e-Rapor Lokal -> Online (Tanpa Instalasi Tambahan)
// Jalankan di laptop Admin yang terpasang http://localhost:${params.localPort}
// Perintah: node erapor-agent-${params.slug}.mjs

import http from 'node:http';
import https from 'node:https';

const SERVER_ORIGIN = ${JSON.stringify(safeOrigin)};
const TUNNEL_SLUG = ${JSON.stringify(params.slug)};
const AGENT_SECRET = ${JSON.stringify(params.agentSecret)};
const LOCAL_PORT = ${params.localPort};

function requestJson(urlStr, method, bodyObj, timeoutMs = 25000) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const mod = u.protocol === 'https:' ? https : http;
    const payload = bodyObj ? JSON.stringify(bodyObj) : null;
    const req = mod.request(
      {
        hostname: u.hostname,
        port: u.port || (u.protocol === 'https:' ? 443 : 80),
        path: u.pathname + u.search,
        method,
        timeout: timeoutMs,
        headers: {
          'x-agent-token': AGENT_SECRET,
          ...(payload
            ? {
                'content-type': 'application/json',
                'content-length': Buffer.byteLength(payload),
              }
            : {}),
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          if (res.statusCode && res.statusCode >= 400) {
            reject(new Error('HTTP ' + res.statusCode + ': ' + text));
            return;
          }
          try {
            resolve(text ? JSON.parse(text) : {});
          } catch {
            resolve({});
          }
        });
      },
    );
    req.on('timeout', () => {
      req.destroy(new Error('Request timeout'));
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function forwardToLocalErapor(reqItem) {
  return new Promise((resolve) => {
    const targetPath = reqItem.path || '/';
    const cleanHeaders = { ...(reqItem.headers || {}) };
    delete cleanHeaders['host'];
    delete cleanHeaders['content-length'];
    delete cleanHeaders['accept-encoding'];
    cleanHeaders['host'] = 'localhost:' + LOCAL_PORT;

    const bodyBuf = reqItem.bodyBase64 ? Buffer.from(reqItem.bodyBase64, 'base64') : null;
    if (bodyBuf && bodyBuf.length > 0) {
      cleanHeaders['content-length'] = String(bodyBuf.length);
    }

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: LOCAL_PORT,
        path: targetPath,
        method: reqItem.method || 'GET',
        headers: cleanHeaders,
        timeout: 20000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          resolve({
            reqId: reqItem.reqId,
            status: res.statusCode || 200,
            headers: res.headers || {},
            bodyBase64: Buffer.concat(chunks).toString('base64'),
          });
        });
      },
    );

    req.on('timeout', () => {
      req.destroy(new Error('Timeout menghubungi localhost:' + LOCAL_PORT));
    });

    req.on('error', (err) => {
      const msg =
        'Gagal terhubung ke aplikasi e-Rapor lokal di http://localhost:' +
        LOCAL_PORT +
        ' (' +
        err.message +
        '). Pastikan aplikasi e-Rapor SD sudah berjalan.';
      resolve({
        reqId: reqItem.reqId,
        status: 502,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
        bodyBase64: Buffer.from(msg, 'utf8').toString('base64'),
      });
    });

    if (bodyBuf && bodyBuf.length > 0) {
      req.write(bodyBuf);
    }
    req.end();
  });
}

async function runLoop() {
  console.log('======================================================');
  console.log('  RaporHub Tunnel Agent Aktif');
  console.log('  Target Lokal : http://localhost:' + LOCAL_PORT);
  console.log('  Link Guru    : ' + SERVER_ORIGIN + '/r/' + TUNNEL_SLUG);
  console.log('======================================================');

  while (true) {
    try {
      const pullUrl =
        SERVER_ORIGIN + '/api/agent/pull?slug=' + encodeURIComponent(TUNNEL_SLUG);
      const data = await requestJson(pullUrl, 'GET', null, 25000);
      const requests = Array.isArray(data.requests) ? data.requests : [];
      if (requests.length > 0) {
        await Promise.all(
          requests.map(async (item) => {
            const resp = await forwardToLocalErapor(item);
            const pushUrl =
              SERVER_ORIGIN + '/api/agent/push?slug=' + encodeURIComponent(TUNNEL_SLUG);
            await requestJson(pushUrl, 'POST', resp, 15000);
          }),
        );
      }
    } catch (err) {
      console.error('[Menunggu koneksi ulang]', err.message);
      await new Promise((r) => setTimeout(r, 2500));
    }
  }
}

runLoop();
`;
}

export function generateWindowsBatScript(params: {
  serverOrigin: string;
  slug: string;
  agentSecret: string;
  localPort: number;
}): string {
  const safeOrigin = params.serverOrigin.replace(/\/+$/, '');
  const psScript = `
$ErrorActionPreference = 'Continue'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType](3072 -bor 768 -bor 192) } catch {}
$ServerOrigin = '${safeOrigin}'
$Slug = '${params.slug}'
$Secret = '${params.agentSecret}'
$LocalPort = ${params.localPort}

Add-Type -AssemblyName System.Net.Http
$handler = New-Object System.Net.Http.HttpClientHandler
$handler.AllowAutoRedirect = $false
$client = New-Object System.Net.Http.HttpClient($handler)
$client.Timeout = [TimeSpan]::FromSeconds(28)

$localHandler = New-Object System.Net.Http.HttpClientHandler
$localHandler.AllowAutoRedirect = $false
$localHandler.AutomaticDecompression = [System.Net.DecompressionMethods]::GZip -bor [System.Net.DecompressionMethods]::Deflate
$localClient = New-Object System.Net.Http.HttpClient($localHandler)
$localClient.Timeout = [TimeSpan]::FromSeconds(20)

Write-Host '======================================================' -ForegroundColor Cyan
Write-Host '  RaporHub Tunnel Agent Aktif (Windows)' -ForegroundColor Green
Write-Host ('  Target Lokal : http://localhost:' + $LocalPort)
Write-Host ('  Server Relay : ' + $ServerOrigin)
Write-Host ('  Link Guru    : ' + $ServerOrigin + '/r/' + $Slug)
Write-Host '  Biarkan jendela ini tetap terbuka selama guru bekerja.' -ForegroundColor Yellow
Write-Host '======================================================' -ForegroundColor Cyan

$connectedOnce = $false

while ($true) {
  try {
    $pullReq = New-Object System.Net.Http.HttpRequestMessage([System.Net.Http.HttpMethod]::Get, ($ServerOrigin + '/api/agent/pull?slug=' + $Slug))
    $pullReq.Headers.Add('x-agent-token', $Secret)
    $pullResp = $client.SendAsync($pullReq).GetAwaiter().GetResult()
    $pullStatus = [int]$pullResp.StatusCode
    $jsonText = $pullResp.Content.ReadAsStringAsync().GetAwaiter().GetResult()

    if ($pullStatus -eq 401) {
      Write-Host '[ERROR 401] Token agen tidak valid atau sudah di-reset. Unduh ulang file .bat dari RaporHub.' -ForegroundColor Red
      $connectedOnce = $false
      Start-Sleep -Seconds 5
      continue
    }

    if ($pullStatus -eq 302 -or $pullStatus -eq 403 -or ($jsonText -match '^\s*<')) {
      Write-Host ('[PERINGATAN HTTP ' + $pullStatus + '] Server meminta login (mode Pratinjau Privat). Publish/Bagikan aplikasi terlebih dahulu dan unduh .bat dari URL publik.') -ForegroundColor Red
      $connectedOnce = $false
      Start-Sleep -Seconds 5
      continue
    }

    if ($pullStatus -ge 400) {
      Write-Host ('[PERINGATAN HTTP ' + $pullStatus + '] ' + $jsonText) -ForegroundColor Yellow
      Start-Sleep -Seconds 3
      continue
    }

    if (-not $connectedOnce) {
      $connectedOnce = $true
      Write-Host ('[TERHUBUNG] Siap meneruskan akses guru ke http://localhost:' + $LocalPort) -ForegroundColor Green
    }

    $data = $jsonText | ConvertFrom-Json
    if ($data.requests) {
      foreach ($item in $data.requests) {
        try {
          $targetUrl = 'http://127.0.0.1:' + $LocalPort + $item.path
          $m = New-Object System.Net.Http.HttpMethod($item.method)
          $lreq = New-Object System.Net.Http.HttpRequestMessage($m, $targetUrl)
          if ($item.bodyBase64) {
            $bytes = [Convert]::FromBase64String($item.bodyBase64)
            $lreq.Content = New-Object System.Net.Http.ByteArrayContent($bytes, 0, $bytes.Length)
          }
          if ($item.headers) {
            foreach ($prop in $item.headers.PSObject.Properties) {
              $hn = $prop.Name.ToLower()
              if ($hn -in @('host','content-length','accept-encoding')) { continue }
              if ($hn -eq 'content-type' -and $lreq.Content) {
                $lreq.Content.Headers.TryAddWithoutValidation('Content-Type', [string]$prop.Value) | Out-Null
              } else {
                $lreq.Headers.TryAddWithoutValidation($prop.Name, [string]$prop.Value) | Out-Null
              }
            }
          }
          $lresp = $localClient.SendAsync($lreq).GetAwaiter().GetResult()
          $respBytes = $lresp.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult()
          $outHeaders = @{}
          foreach ($h in $lresp.Headers) { $outHeaders[$h.Key.ToLower()] = ($h.Value -join ', ') }
          foreach ($h in $lresp.Content.Headers) { $outHeaders[$h.Key.ToLower()] = ($h.Value -join ', ') }
          $localCode = [int]$lresp.StatusCode
          Write-Host ('[' + $item.method + '] ' + $item.path + ' -> ' + $localCode) -ForegroundColor Gray
          $payload = @{
            reqId = $item.reqId
            status = $localCode
            headers = $outHeaders
            bodyBase64 = [Convert]::ToBase64String($respBytes)
          } | ConvertTo-Json -Depth 6 -Compress
        } catch {
          Write-Host ('[LOCAL ERROR] Gagal akses http://localhost:' + $LocalPort + ' - ' + $_.Exception.Message) -ForegroundColor Red
          $errBytes = [System.Text.Encoding]::UTF8.GetBytes(('Gagal akses localhost:' + $LocalPort + ' - ' + $_.Exception.Message))
          $payload = @{
            reqId = $item.reqId
            status = 502
            headers = @{ 'content-type' = 'text/plain; charset=utf-8' }
            bodyBase64 = [Convert]::ToBase64String($errBytes)
          } | ConvertTo-Json -Depth 4 -Compress
        }
        $pushReq = New-Object System.Net.Http.HttpRequestMessage([System.Net.Http.HttpMethod]::Post, ($ServerOrigin + '/api/agent/push?slug=' + $Slug))
        $pushReq.Headers.Add('x-agent-token', $Secret)
        $pushReq.Content = New-Object System.Net.Http.StringContent($payload, [System.Text.Encoding]::UTF8, 'application/json')
        $client.SendAsync($pushReq).GetAwaiter().GetResult() | Out-Null
      }
    }
  } catch {
    $connectedOnce = $false
    Write-Host ('[MENUNGGU KONEKSI] ' + $_.Exception.Message) -ForegroundColor Yellow
    Start-Sleep -Seconds 2
  }
}
`.trim();

  const batContent = `@echo off
setlocal
title RaporHub Tunnel Agent - ${params.slug}
echo Menghubungkan http://localhost:${params.localPort} ke RaporHub...

set "PS_EXE="
if exist "%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" goto :PS_SYS32
if exist "%SystemRoot%\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe" goto :PS_SYS64
if exist "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" goto :PS_WIN32
for %%X in (powershell.exe pwsh.exe) do if not "%%~$PATH:X"=="" set "PS_EXE=%%~$PATH:X"
if defined PS_EXE goto :PS_FOUND
echo [GAGAL] Windows PowerShell tidak ditemukan di sistem Windows ini.
echo Silakan unduh "Versi Node.js (.mjs)" dari Konsol RaporHub sebagai alternatif.
pause
exit /b 1

:PS_SYS32
set "PS_EXE=%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"
goto :PS_FOUND

:PS_SYS64
set "PS_EXE=%SystemRoot%\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe"
goto :PS_FOUND

:PS_WIN32
set "PS_EXE=C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"
goto :PS_FOUND

:PS_FOUND
set "RH_BAT=%~f0"
set "PS_TMP=%TEMP%\\raporhub-agent-%RANDOM%-%RANDOM%.ps1"
"%PS_EXE%" -NoProfile -ExecutionPolicy Bypass -Command "$c=[IO.File]::ReadAllText($env:RH_BAT,[Text.Encoding]::UTF8);$m='::POWERSHELL_'+'SCRIPT_START::';$i=$c.LastIndexOf($m);if($i -ge 0){[IO.File]::WriteAllText($env:PS_TMP,$c.Substring($i+$m.Length).TrimStart(),(New-Object System.Text.UTF8Encoding($false)))}"
if exist "%PS_TMP%" goto :PS_RUN
echo [GAGAL] Gagal menyiapkan file agen sementara di %TEMP%.
pause
exit /b 1

:PS_RUN
"%PS_EXE%" -NoProfile -ExecutionPolicy Bypass -File "%PS_TMP%"
set "RH_EXIT=%ERRORLEVEL%"
del "%PS_TMP%" >nul 2>&1
echo.
echo Agen tunnel berhenti (kode %RH_EXIT%).
pause
exit /b %RH_EXIT%
::POWERSHELL_SCRIPT_START::
${psScript}
`;

  return batContent.replace(/\r?\n/g, '\r\n');
}

export function renderTeacherGateHtml(params: {
  slug: string;
  schoolName: string;
  localPort: number;
  requirePin: boolean;
  agentOnline: boolean;
  errorMsg?: string;
}): string {
  const safeSchool = escapeHtml(params.schoolName);
  const safeSlug = escapeHtml(params.slug);
  const safeErr = params.errorMsg ? escapeHtml(params.errorMsg) : '';

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Akses e-Rapor Online — ${safeSchool}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Plus Jakarta Sans', system-ui, sans-serif; background: #f8fafc; color: #0f172a; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px; }
    .card { width: 100%; max-width: 440px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 28px; }
    .kicker { font-size: 12px; font-weight: 600; color: #0f766e; margin-bottom: 6px; }
    h1 { margin: 0; font-size: 20px; font-weight: 700; line-height: 1.3; }
    .sub { margin: 8px 0 0; font-size: 13px; color: #475569; line-height: 1.5; }
    .status { margin-top: 16px; padding: 10px 12px; border-radius: 8px; font-size: 12px; line-height: 1.4; }
    .status-online { background: #f0fdf4; border: 1px solid #bbf7d0; color: #166534; }
    .status-offline { background: #fffbeb; border: 1px solid #fde68a; color: #92400e; }
    .err { margin-top: 14px; padding: 10px 12px; border-radius: 8px; font-size: 12px; background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; }
    label { display: block; font-size: 12px; font-weight: 600; color: #334155; margin: 16px 0 6px; }
    input { width: 100%; padding: 10px 12px; font-size: 14px; border: 1px solid #cbd5e1; border-radius: 8px; font-family: inherit; }
    input:focus { outline: 2px solid #0f766e; border-color: #0f766e; }
    button { margin-top: 20px; width: 100%; padding: 11px 16px; font-size: 14px; font-weight: 600; color: #ffffff; background: #0f766e; border: 0; border-radius: 8px; cursor: pointer; font-family: inherit; }
    button:hover { background: #115e59; }
    .foot { margin-top: 16px; font-size: 11px; color: #64748b; text-align: center; }
  </style>
</head>
<body>
  <main class="card">
    <div class="kicker">RaporHub Tunnel · /r/${safeSlug}</div>
    <h1>${safeSchool}</h1>
    <p class="sub">Masukkan identitas Anda untuk langsung terhubung ke server e-Rapor (port ${params.localPort}) tanpa instalasi aplikasi.</p>

    <div class="status ${params.agentOnline ? 'status-online' : 'status-offline'}">
      ${
        params.agentOnline
          ? 'Server Utama e-Rapor (Laptop Admin) sedang <strong>Terhubung</strong>.'
          : 'Server Utama e-Rapor sedang <strong>Menunggu Koneksi Laptop Admin</strong>.'
      }
    </div>

    ${safeErr ? `<div class="err" role="alert">${safeErr}</div>` : ''}

    <form method="POST" action="/api/tunnel/${safeSlug}/checkin">
      <label for="teacherName">Nama Lengkap Guru</label>
      <input id="teacherName" name="teacherName" type="text" required minlength="2" maxlength="80" placeholder="Contoh: Siti Nurhaliza, S.Pd." />

      <label for="subjectClass">Mata Pelajaran / Kelas</label>
      <input id="subjectClass" name="subjectClass" type="text" required minlength="1" maxlength="80" placeholder="Contoh: Wali Kelas 5A / Matematika" />

      ${
        params.requirePin
          ? `<label for="pin">PIN Akses Sekolah</label>
      <input id="pin" name="pin" type="password" required maxlength="32" placeholder="Masukkan PIN dari Admin" />`
          : ''
      }

      <button type="submit">Buka Aplikasi e-Rapor</button>
    </form>

    <p class="foot">Kehadiran Anda tercatat di monitor Admin selama sesi pengisian berlangsung.</p>
  </main>
</body>
</html>`;
}

export function renderAgentOfflineHtml(params: {
  slug: string;
  schoolName: string;
  localPort: number;
  teacherName: string;
}): string {
  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Menunggu Laptop Admin — ${escapeHtml(params.schoolName)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    body { margin: 0; font-family: 'Plus Jakarta Sans', system-ui, sans-serif; background: #f8fafc; color: #0f172a; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px; }
    .card { width: 100%; max-width: 480px; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 28px; }
    h1 { margin: 0; font-size: 18px; font-weight: 700; }
    p { font-size: 13px; color: #475569; line-height: 1.6; }
    .btn { display: inline-block; margin-top: 12px; padding: 10px 16px; background: #0f766e; color: #fff; text-decoration: none; border-radius: 8px; font-size: 13px; font-weight: 600; border: 0; cursor: pointer; }
  </style>
</head>
<body>
  <main class="card">
    <h1>Laptop Admin e-Rapor Belum Terhubung</h1>
    <p>Halo <strong>${escapeHtml(params.teacherName)}</strong>, sesi Anda di <strong>${escapeHtml(params.schoolName)}</strong> sudah aktif, namun agen penghubung di laptop Admin (<code>http://localhost:${params.localPort}</code>) belum menyala atau sedang terputus.</p>
    <p>Minta Admin menjalankan file <code>Hubungkan-eRapor-${escapeHtml(params.slug)}.bat</code> di laptop utama, lalu muat ulang halaman ini.</p>
    <button class="btn" type="button" onclick="window.location.reload()">Coba Hubungkan Ulang</button>
  </main>
</body>
</html>`;
}
