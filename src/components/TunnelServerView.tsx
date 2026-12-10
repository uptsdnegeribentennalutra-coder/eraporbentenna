import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Laptop,
  Link2,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { School } from '../types/erapor';

export interface LiveTeacherSession {
  sessionId: string;
  slug: string;
  teacherName: string;
  subjectClass: string;
  deviceLabel: string;
  ipMask: string;
  connectedAt: number;
  lastActiveAt: number;
  lastPath: string;
  requestCount: number;
  revoked: boolean;
  status: 'online' | 'idle' | 'disconnected';
}

export interface TunnelLogEntry {
  id: string;
  teacherName: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  timestamp: number;
}

export interface TunnelInfo {
  slug: string;
  schoolName: string;
  localPort: number;
  requirePin: boolean;
  agentSecret: string;
  shareUrl: string;
  agentOnline: boolean;
  agentLastSeen: number;
  agentTransport: 'none' | 'http' | 'ws';
  activeTeacherCount: number;
  totalTeacherCount: number;
  sessions: LiveTeacherSession[];
  logs: TunnelLogEntry[];
}

interface AuthStatusInfo {
  passcodeConfigured: boolean;
  hasClaimedPasscode: boolean;
  firebaseAuthEnabled: boolean;
}

interface TunnelServerViewProps {
  school: School;
  firebaseUser: User | null;
  onGoogleLogin: () => void;
}

function formatTimeShort(ts: number): string {
  if (!ts) return '-';
  try {
    return new Date(ts).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '-';
  }
}

export function TunnelServerView({
  school,
  firebaseUser,
  onGoogleLogin,
}: TunnelServerViewProps) {
  // Keep admin token strictly in React memory (never localStorage)
  const [adminToken, setAdminToken] = useState<string>('');
  const [backendMode, setBackendMode] = useState<'checking' | 'online' | 'static-only'>('checking');
  const [authStatus, setAuthStatus] = useState<AuthStatusInfo | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Static-hosting fallback state (when opened on Share preview CDN without Node backend)
  const [quickPort, setQuickPort] = useState<number>(8535);
  const [quickPublicUrl, setQuickPublicUrl] = useState<string>('');
  const [quickCopied, setQuickCopied] = useState(false);

  const [tunnels, setTunnels] = useState<TunnelInfo[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>('erapor-sd');
  const [loadingTunnels, setLoadingTunnels] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);

  // Configuration form state
  const [formSchoolName, setFormSchoolName] = useState(school.name || 'UPT SD Negeri Bentenna');
  const [formSlug, setFormSlug] = useState('erapor-sd');
  const [formPort, setFormPort] = useState<number>(8535);
  const [formPin, setFormPin] = useState('');
  const [clearPin, setClearPin] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [downloadingFormat, setDownloadingFormat] = useState<'bat' | 'mjs' | null>(null);

  const wsRef = useRef<WebSocket | null>(null);

  // Sync Firebase ID token automatically when signed in via Google
  useEffect(() => {
    let active = true;
    if (firebaseUser) {
      firebaseUser
        .getIdToken()
        .then((idToken) => {
          if (active) setAdminToken(idToken);
        })
        .catch(() => {
          // Fallback to passcode login if ID token unavailable
        });
    }
    return () => {
      active = false;
    };
  }, [firebaseUser]);

  // Check server admin passcode status & detect static-only vs full-stack backend
  useEffect(() => {
    let active = true;
    fetch('/api/admin/auth-status')
      .then(async (res) => {
        const isJson = res.headers.get('content-type')?.includes('application/json') ?? false;
        if (!res.ok || !isJson) {
          if (active) setBackendMode('static-only');
          return;
        }
        const data = (await res.json()) as AuthStatusInfo;
        if (active) {
          setAuthStatus(data);
          setBackendMode('online');
        }
      })
      .catch(() => {
        if (active) {
          setBackendMode('static-only');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchTunnels = useCallback(async (token: string) => {
    if (!token) return;
    setLoadingTunnels(true);
    try {
      const res = await fetch('/api/admin/tunnels', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        setAdminToken('');
        setAuthError('Sesi otorisasi Admin berakhir. Silakan masuk kembali.');
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { tunnels?: TunnelInfo[] };
      const list = Array.isArray(data.tunnels) ? data.tunnels : [];
      setTunnels(list);
      if (list.length > 0) {
        const current = list.find((t) => t.slug === selectedSlug) ?? list[0];
        setSelectedSlug(current.slug);
        setFormSchoolName(current.schoolName);
        setFormSlug(current.slug);
        setFormPort(current.localPort);
      }
    } finally {
      setLoadingTunnels(false);
    }
  }, [selectedSlug]);

  // Fetch initial tunnel list + attach live WebSocket monitor
  useEffect(() => {
    if (!adminToken) return;
    void fetchTunnels(adminToken);

    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    function connectMonitorWs() {
      if (closed) return;
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${wsProto}//${window.location.host}/ws/monitor?token=${encodeURIComponent(adminToken)}`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!closed) setWsConnected(true);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data) as { event?: string; payload?: unknown };
          if (!msg.event || !msg.payload) return;

          if (msg.event === 'tunnel:updated') {
            const updated = msg.payload as TunnelInfo;
            setTunnels((prev) => {
              const exists = prev.some((t) => t.slug === updated.slug);
              return exists
                ? prev.map((t) => (t.slug === updated.slug ? updated : t))
                : [updated, ...prev];
            });
          } else if (msg.event === 'agent:status') {
            const info = msg.payload as {
              slug: string;
              agentOnline: boolean;
              agentTransport: 'none' | 'http' | 'ws';
              agentLastSeen?: number;
            };
            setTunnels((prev) =>
              prev.map((t) =>
                t.slug === info.slug
                  ? {
                      ...t,
                      agentOnline: info.agentOnline,
                      agentTransport: info.agentTransport,
                      agentLastSeen: info.agentLastSeen ?? t.agentLastSeen,
                    }
                  : t,
              ),
            );
          } else if (msg.event === 'teacher:joined') {
            const info = msg.payload as { slug: string; session: LiveTeacherSession };
            setTunnels((prev) =>
              prev.map((t) => {
                if (t.slug !== info.slug) return t;
                const filtered = t.sessions.filter((s) => s.sessionId !== info.session.sessionId);
                const nextSessions = [info.session, ...filtered];
                return {
                  ...t,
                  sessions: nextSessions,
                  totalTeacherCount: nextSessions.length,
                  activeTeacherCount: nextSessions.filter((s) => s.status === 'online').length,
                };
              }),
            );
          } else if (msg.event === 'teacher:activity') {
            const info = msg.payload as {
              slug: string;
              session: LiveTeacherSession;
              log: TunnelLogEntry;
            };
            setTunnels((prev) =>
              prev.map((t) => {
                if (t.slug !== info.slug) return t;
                const filtered = t.sessions.filter((s) => s.sessionId !== info.session.sessionId);
                const nextSessions = [info.session, ...filtered];
                const nextLogs = [info.log, ...t.logs].slice(0, 30);
                return {
                  ...t,
                  sessions: nextSessions,
                  logs: nextLogs,
                  totalTeacherCount: nextSessions.length,
                  activeTeacherCount: nextSessions.filter((s) => s.status === 'online').length,
                };
              }),
            );
          } else if (msg.event === 'teacher:kicked') {
            const info = msg.payload as { slug: string; sessionId: string };
            setTunnels((prev) =>
              prev.map((t) => {
                if (t.slug !== info.slug) return t;
                const nextSessions = t.sessions.map((s) =>
                  s.sessionId === info.sessionId
                    ? { ...s, revoked: true, status: 'disconnected' as const }
                    : s,
                );
                return {
                  ...t,
                  sessions: nextSessions,
                  activeTeacherCount: nextSessions.filter((s) => s.status === 'online').length,
                };
              }),
            );
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (!closed) {
          setWsConnected(false);
          reconnectTimer = setTimeout(connectMonitorWs, 3000);
        }
      };
    }

    connectMonitorWs();

    return () => {
      closed = true;
      setWsConnected(false);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [adminToken, fetchTunnels]);

  async function handlePasscodeSubmit(e: FormEvent) {
    e.preventDefault();
    if (!passcodeInput.trim()) return;
    setAuthSubmitting(true);
    setAuthError(null);
    const isClaimMode =
      authStatus !== null && !authStatus.passcodeConfigured && !authStatus.hasClaimedPasscode;
    const endpoint = isClaimMode ? '/api/admin/claim-passcode' : '/api/admin/login-passcode';

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput.trim() }),
      });
      const isJson = res.headers.get('content-type')?.includes('application/json') ?? false;
      const data = isJson ? ((await res.json()) as { token?: string; error?: string }) : null;
      if (!res.ok || !data?.token) {
        setAuthError(
          data?.error ||
            `Server otorisasi merespons HTTP ${res.status}. Pastikan server aplikasi berjalan dan coba muat ulang.`,
        );
        return;
      }
      setAdminToken(data.token);
      setPasscodeInput('');
      setAuthStatus((prev) => (prev ? { ...prev, hasClaimedPasscode: true } : prev));
    } catch {
      setAuthError('Tidak dapat terhubung ke server otorisasi. Muat ulang halaman dan coba lagi.');
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleSaveConfig(e: FormEvent) {
    e.preventDefault();
    if (!adminToken) return;
    setSavingConfig(true);
    setActionMsg(null);
    try {
      const res = await fetch('/api/admin/tunnels', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          slug: formSlug,
          schoolName: formSchoolName,
          localPort: formPort,
          pin: formPin,
          clearPin,
        }),
      });
      const data = (await res.json()) as { tunnel?: TunnelInfo; error?: string };
      if (!res.ok || !data.tunnel) {
        setActionMsg(data.error || 'Gagal menyimpan konfigurasi tunnel.');
        return;
      }
      const saved = data.tunnel;
      setSelectedSlug(saved.slug);
      setFormSlug(saved.slug);
      setFormSchoolName(saved.schoolName);
      setFormPort(saved.localPort);
      setFormPin('');
      setClearPin(false);
      setTunnels((prev) => {
        const exists = prev.some((t) => t.slug === saved.slug);
        return exists ? prev.map((t) => (t.slug === saved.slug ? saved : t)) : [saved, ...prev];
      });
      setActionMsg(`Konfigurasi tunnel /r/${saved.slug} (port ${saved.localPort}) tersimpan.`);
    } catch {
      setActionMsg('Terjadi gangguan jaringan saat menyimpan konfigurasi.');
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleDownloadAgent(format: 'bat' | 'mjs') {
    if (!adminToken || !activeTunnel) return;
    setDownloadingFormat(format);
    setActionMsg(null);
    try {
      const res = await fetch(
        `/api/admin/tunnels/${encodeURIComponent(activeTunnel.slug)}/download-agent?format=${format}`,
        {
          headers: { Authorization: `Bearer ${adminToken}` },
        },
      );
      if (!res.ok) {
        setActionMsg('Gagal mengunduh skrip agen penghubung.');
        return;
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download =
        format === 'bat'
          ? `Hubungkan-eRapor-${activeTunnel.slug}.bat`
          : `erapor-agent-${activeTunnel.slug}.mjs`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
      setActionMsg(
        format === 'bat'
          ? `File Hubungkan-eRapor-${activeTunnel.slug}.bat diunduh. Klik 2x di laptop Admin yang terpasang e-Rapor.`
          : `File erapor-agent-${activeTunnel.slug}.mjs diunduh. Jalankan via perintah: node erapor-agent-${activeTunnel.slug}.mjs`,
      );
    } finally {
      setDownloadingFormat(null);
    }
  }

  async function handleRotateSecret() {
    if (!adminToken || !activeTunnel) return;
    setActionMsg(null);
    const res = await fetch(
      `/api/admin/tunnels/${encodeURIComponent(activeTunnel.slug)}/rotate-secret`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      },
    );
    const data = (await res.json()) as { tunnel?: TunnelInfo; error?: string };
    if (res.ok && data.tunnel) {
      setTunnels((prev) => prev.map((t) => (t.slug === data.tunnel!.slug ? data.tunnel! : t)));
      setActionMsg(
        'Token agen diperbarui. Unduh ulang file agen agar laptop Admin dapat terhubung kembali.',
      );
    }
  }

  async function handleKickSession(sessionId: string) {
    if (!adminToken || !activeTunnel) return;
    await fetch(
      `/api/admin/tunnels/${encodeURIComponent(activeTunnel.slug)}/sessions/${encodeURIComponent(sessionId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      },
    );
    setTunnels((prev) =>
      prev.map((t) => {
        if (t.slug !== activeTunnel.slug) return t;
        const nextSessions = t.sessions.map((s) =>
          s.sessionId === sessionId ? { ...s, revoked: true, status: 'disconnected' as const } : s,
        );
        return {
          ...t,
          sessions: nextSessions,
          activeTeacherCount: nextSessions.filter((s) => s.status === 'online').length,
        };
      }),
    );
  }

  async function handleCopyText(text: string, which: 'url' | 'cmd') {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'url') {
        setCopiedUrl(true);
        setTimeout(() => setCopiedUrl(false), 2000);
      } else {
        setCopiedCmd(true);
        setTimeout(() => setCopiedCmd(false), 2000);
      }
    } catch {
      setActionMsg('Silakan salin teks secara manual.');
    }
  }

  function buildQuickTunnelBatText(): string {
    const safePort = Math.max(1, Math.min(65535, Math.round(quickPort || 8535)));
    return [
      '@echo off',
      'setlocal',
      `title Onlinekan e-Rapor Lokal - Port ${safePort}`,
      'echo ========================================================================',
      `echo   RaporHub - Onlinekan http://localhost:${safePort} ke Internet`,
      'echo ========================================================================',
      'echo.',
      '',
      'set "CF_EXE="',
      'for %%X in (cloudflared.exe) do if not "%%~$PATH:X"=="" set "CF_EXE=%%~$PATH:X"',
      'if defined CF_EXE goto :RUN_TUNNEL',
      'if exist "%LOCALAPPDATA%\\Microsoft\\WinGet\\Links\\cloudflared.exe" goto :USE_WINGET',
      'if exist "%ProgramFiles%\\cloudflared\\cloudflared.exe" goto :USE_PF64',
      'if exist "%ProgramFiles(x86)%\\cloudflared\\cloudflared.exe" goto :USE_PF32',
      '',
      'set "CF_DIR=%LOCALAPPDATA%\\RaporHub"',
      'if not exist "%CF_DIR%" mkdir "%CF_DIR%"',
      'set "CF_EXE=%CF_DIR%\\cloudflared.exe"',
      'if exist "%CF_EXE%" goto :RUN_TUNNEL',
      '',
      'set "CF_BIN=cloudflared-windows-amd64.exe"',
      'if /I "%PROCESSOR_ARCHITECTURE%"=="x86" if not defined PROCESSOR_ARCHITEW6432 set "CF_BIN=cloudflared-windows-386.exe"',
      'set "CF_URL=https://github.com/cloudflare/cloudflared/releases/latest/download/%CF_BIN%"',
      '',
      'echo Mengunduh agen resmi cloudflared (sekitar 35 MB, hanya sekali)...',
      'echo Sumber: %CF_URL%',
      'echo.',
      'if exist "%SystemRoot%\\System32\\curl.exe" goto :DL_CURL',
      'goto :FIND_PS',
      '',
      ':USE_WINGET',
      'set "CF_EXE=%LOCALAPPDATA%\\Microsoft\\WinGet\\Links\\cloudflared.exe"',
      'goto :RUN_TUNNEL',
      '',
      ':USE_PF64',
      'set "CF_EXE=%ProgramFiles%\\cloudflared\\cloudflared.exe"',
      'goto :RUN_TUNNEL',
      '',
      ':USE_PF32',
      'set "CF_EXE=%ProgramFiles(x86)%\\cloudflared\\cloudflared.exe"',
      'goto :RUN_TUNNEL',
      '',
      ':DL_CURL',
      '"%SystemRoot%\\System32\\curl.exe" -L -f --progress-bar -o "%CF_EXE%.tmp" "%CF_URL%"',
      'if %ERRORLEVEL% NEQ 0 goto :DL_CURL_NOREVOKE',
      'if exist "%CF_EXE%.tmp" move /y "%CF_EXE%.tmp" "%CF_EXE%" >nul',
      'if exist "%CF_EXE%" goto :RUN_TUNNEL',
      '',
      ':DL_CURL_NOREVOKE',
      'del "%CF_EXE%.tmp" >nul 2>&1',
      '"%SystemRoot%\\System32\\curl.exe" -L -f --ssl-no-revoke --progress-bar -o "%CF_EXE%.tmp" "%CF_URL%"',
      'if %ERRORLEVEL% NEQ 0 goto :CURL_FAIL',
      'if exist "%CF_EXE%.tmp" move /y "%CF_EXE%.tmp" "%CF_EXE%" >nul',
      'if exist "%CF_EXE%" goto :RUN_TUNNEL',
      '',
      ':CURL_FAIL',
      'del "%CF_EXE%.tmp" >nul 2>&1',
      'echo Gagal mengunduh via curl, mencoba lewat PowerShell...',
      '',
      ':FIND_PS',
      'set "PS_EXE="',
      'if exist "%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" goto :SET_PS64',
      'if exist "%SystemRoot%\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe" goto :SET_PS32',
      'if exist "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" goto :SET_PSWIN',
      'for %%X in (powershell.exe pwsh.exe) do if not "%%~$PATH:X"=="" set "PS_EXE=%%~$PATH:X"',
      'if defined PS_EXE goto :DL_PS',
      'echo [GAGAL] Tidak menemukan curl.exe atau PowerShell untuk mengunduh agen.',
      'goto :END_ERR',
      '',
      ':SET_PS64',
      'set "PS_EXE=%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"',
      'goto :DL_PS',
      '',
      ':SET_PS32',
      'set "PS_EXE=%SystemRoot%\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe"',
      'goto :DL_PS',
      '',
      ':SET_PSWIN',
      'set "PS_EXE=C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"',
      'goto :DL_PS',
      '',
      ':DL_PS',
      '"%PS_EXE%" -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol=3072; $ProgressPreference=\'SilentlyContinue\'; Invoke-WebRequest -UseBasicParsing -Uri $env:CF_URL -OutFile ($env:CF_EXE+\'.tmp\')"',
      'if exist "%CF_EXE%.tmp" move /y "%CF_EXE%.tmp" "%CF_EXE%" >nul',
      'if exist "%CF_EXE%" goto :RUN_TUNNEL',
      '',
      ':END_ERR',
      'echo.',
      'echo [GAGAL] Tidak bisa mengunduh atau menjalankan cloudflared.exe.',
      'echo Pastikan koneksi internet aktif dan tidak diblokir antivirus/firewall.',
      'pause',
      'exit /b 1',
      '',
      ':RUN_TUNNEL',
      'echo.',
      'echo ========================================================================',
      'echo   TUNNEL SIAP! Tunggu 3-5 detik hingga muncul tautan berakhiran:',
      'echo   https://........trycloudflare.com',
      'echo   Salin tautan tersebut dan bagikan ke guru untuk langsung mengakses!',
      'echo   JANGAN TUTUP jendela ini selama guru mengisi e-Rapor.',
      'echo ========================================================================',
      'echo.',
      `"%CF_EXE%" tunnel --url http://localhost:${safePort}`,
      'echo.',
      'echo Tunnel berhenti.',
      'pause',
      '',
    ].join('\r\n');
  }

  function handleDownloadQuickTunnelBat() {
    const safePort = Math.max(1, Math.min(65535, Math.round(quickPort || 8535)));
    const batLines = buildQuickTunnelBatText();
    const blob = new Blob([batLines], { type: 'application/x-bat;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Onlinekan-eRapor-${safePort}.bat`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  if (backendMode === 'checking') {
    return (
      <div className="max-w-xl mx-auto py-10">
        <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
          Memeriksa ketersediaan Server Tunnel RaporHub...
        </div>
      </div>
    );
  }

  if (backendMode === 'static-only') {
    const safeQuickPort = Math.max(1, Math.min(65535, Math.round(quickPort || 8535)));
    const quickOneLiner = `(if not exist "%LOCALAPPDATA%\\RaporHub\\cloudflared.exe" (mkdir "%LOCALAPPDATA%\\RaporHub" 2>nul & "%SystemRoot%\\System32\\curl.exe" -L -f --ssl-no-revoke -o "%LOCALAPPDATA%\\RaporHub\\cloudflared.exe" https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe)) && "%LOCALAPPDATA%\\RaporHub\\cloudflared.exe" tunnel --url http://localhost:${safeQuickPort}`;

    return (
      <div className="space-y-6">
        <div className="pb-4 border-b border-slate-200">
          <h1 className="text-xl font-bold text-slate-900">
            Online-kan e-Rapor Lokal (http://localhost:{safeQuickPort})
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Anda sedang membuka tautan hosting statis (<code className="font-mono text-xs">{window.location.hostname}</code>), sehingga server relay backend tidak aktif di domain ini. Anda tetap bisa langsung membuat URL online untuk guru dalam 1 klik.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-start gap-3 pb-4 border-b border-slate-100">
              <Laptop className="w-5 h-5 text-teal-700 mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Cara Instan: Unduh 1-Klik Tunnel Windows (.bat)
                </h2>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  File ini otomatis menjalankan tunnel HTTPS terenkripsi langsung dari laptop Admin (<code className="font-mono">http://localhost:{safeQuickPort}</code>) ke internet tanpa akun, tanpa ubah Wi-Fi, dan guru cukup klik 1 URL saja.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <div>
                <label htmlFor="quick-local-port" className="block text-xs font-medium text-slate-700 mb-1">
                  Port Aplikasi e-Rapor di Laptop Admin
                </label>
                <input
                  id="quick-local-port"
                  type="number"
                  min={1}
                  max={65535}
                  value={quickPort}
                  onChange={(e) => setQuickPort(Number(e.target.value) || 8535)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <button
                type="button"
                onClick={handleDownloadQuickTunnelBat}
                className="px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Unduh Onlinekan-eRapor-{safeQuickPort}.bat</span>
              </button>
            </div>

            <p className="text-xs text-slate-500">
              Jika Windows SmartScreen muncul saat file <code className="font-mono">.bat</code> diklik 2x, klik <strong>More info</strong> lalu <strong>Run anyway</strong> — atau jalankan langsung perintah CMD di bawah.
            </p>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                <span>Alternatif tanpa file .bat (tempel ke Command Prompt / CMD Windows):</span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(quickOneLiner);
                    setCopiedCmd(true);
                    setTimeout(() => setCopiedCmd(false), 2000);
                  }}
                  className="font-semibold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  {copiedCmd ? <Check className="w-3 h-3" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                  <span>{copiedCmd ? 'Tersalin' : 'Salin Perintah'}</span>
                </button>
              </div>
              <pre className="p-2.5 rounded-lg bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto">
                {quickOneLiner}
              </pre>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-3">
              <label htmlFor="quick-share-url" className="block text-xs font-medium text-slate-700">
                Tempel URL <code className="font-mono">https://....trycloudflare.com</code> yang muncul di jendela CMD agar mudah disalin:
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="quick-share-url"
                  type="url"
                  value={quickPublicUrl}
                  onChange={(e) => setQuickPublicUrl(e.target.value)}
                  placeholder="https://contoh-sekolah.trycloudflare.com"
                  className="flex-1 px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                {quickPublicUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(quickPublicUrl);
                      setQuickCopied(true);
                      setTimeout(() => setQuickCopied(false), 2000);
                    }}
                    className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    {quickCopied ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                    <span>{quickCopied ? 'Tersalin' : 'Salin Link Guru'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-start gap-2.5 pb-3 border-b border-slate-100">
              <ShieldCheck className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">
                Ingin Memakai Monitor Guru Bawaan (<code className="font-mono text-xs">/r/erapor-sd</code>)?
              </h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Tautan <strong>Share App</strong> (<code className="font-mono">ais-pre-...</code>) hanya menayangkan berkas statis frontend tanpa server Node.js, sehingga API monitor guru mengembalikan HTTP 404.
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              Untuk mengaktifkan server relay RaporHub beserta daftar guru online secara real-time, deploy aplikasi lewat tombol <strong>Publish (Deploy ke Cloud Run)</strong> sehingga backend Node.js aktif penuh di URL Cloud Run publik.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Gate: require Admin authentication before revealing secret agent downloader or teacher presence
  if (!adminToken) {
    const isClaimMode =
      authStatus !== null && !authStatus.passcodeConfigured && !authStatus.hasClaimedPasscode;

    return (
      <div className="max-w-xl mx-auto py-8">
        <div className="bg-white border border-slate-200 rounded-xl p-7 space-y-5">
          <div className="flex items-start gap-3 pb-4 border-b border-slate-100">
            <ShieldCheck className="w-6 h-6 text-teal-700 mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                {isClaimMode
                  ? 'Buat Sandi Admin Server Tunnel'
                  : 'Otorisasi Konsol Tunnel e-Rapor'}
              </h1>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                {isClaimMode
                  ? 'Tentukan sandi Admin untuk melindungi konfigurasi http://localhost:8535, file penghubung laptop, dan daftar guru yang mengakses server.'
                  : 'Masukkan sandi Admin atau login Google untuk mengelola URL publik e-Rapor dan memantau guru yang sedang aktif.'}
              </p>
            </div>
          </div>

          {authError && (
            <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {authError}
            </div>
          )}

          <form onSubmit={(e) => void handlePasscodeSubmit(e)} className="space-y-4">
            <div>
              <label htmlFor="admin-tunnel-passcode" className="block text-xs font-semibold text-slate-700 mb-1.5">
                {isClaimMode ? 'Buat Sandi Admin Baru (minimal 4 karakter)' : 'Sandi Admin Tunnel'}
              </label>
              <input
                id="admin-tunnel-passcode"
                type="password"
                required
                minLength={4}
                maxLength={64}
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder={isClaimMode ? 'Contoh: erapor2026' : 'Masukkan sandi admin Anda'}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={authSubmitting}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                <span>
                  {authSubmitting
                    ? 'Memproses...'
                    : isClaimMode
                      ? 'Simpan & Buka Konsol Tunnel'
                      : 'Masuk Konsol Tunnel'}
                </span>
              </button>

              <button
                type="button"
                onClick={onGoogleLogin}
                className="px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                Atau Masuk dengan Google
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const activeTunnel = tunnels.find((t) => t.slug === selectedSlug) ?? tunnels[0] ?? null;
  const shareUrl = activeTunnel ? `${window.location.origin}/r/${activeTunnel.slug}` : '';
  const totalRequests = activeTunnel
    ? activeTunnel.sessions.reduce((acc, s) => acc + s.requestCount, 0)
    : 0;
  const nodeRunCmd = activeTunnel ? `node erapor-agent-${activeTunnel.slug}.mjs` : '';

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Server Tunnel e-Rapor Online (Localhost ke Publik)
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Terjemahkan aplikasi e-Rapor di laptop Admin (<code className="font-mono text-xs text-slate-800">http://localhost:{activeTunnel?.localPort ?? 8535}</code>) menjadi 1 tautan untuk dibuka guru tanpa instalasi apa pun.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void fetchTunnels(adminToken)}
            disabled={loadingTunnels}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingTunnels ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Segarkan Monitor</span>
          </button>
        </div>
      </div>

      {window.location.hostname.startsWith('ais-dev-') && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 leading-relaxed">
          <strong>Catatan Mode Pratinjau Privat:</strong> Anda sedang membuka URL pratinjau internal (<code className="font-mono">{window.location.hostname}</code>). Agar file <code className="font-mono">.bat</code> di laptop Admin dan link guru bisa terhubung tanpa login developer, silakan <strong>Publish / Bagikan</strong> aplikasi ini terlebih dahulu lalu buka tautan publiknya sebelum mengunduh file agen.
        </div>
      )}

      {/* 4 Key Metrics (Tabular Monospace Numbers) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Status Laptop Admin</div>
          <div className="mt-2 flex items-center gap-2">
            {activeTunnel?.agentOnline ? (
              <>
                <Wifi className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                <span className="text-base font-bold text-teal-800">Terhubung</span>
              </>
            ) : (
              <>
                <WifiOff className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                <span className="text-base font-bold text-amber-800">Menunggu Agen</span>
              </>
            )}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {activeTunnel?.agentOnline
              ? `Via ${activeTunnel.agentTransport.toUpperCase()} · Port ${activeTunnel.localPort}`
              : `Target localhost:${activeTunnel?.localPort ?? 8535}`}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Guru Aktif Saat Ini</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {activeTunnel?.activeTeacherCount ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-500">Sedang membuka e-Rapor</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Total Sesi Guru</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {activeTunnel?.totalTeacherCount ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-500">Tercatat hari ini</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Permintaan Terproksi</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {totalRequests}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {wsConnected ? 'Monitor real-time aktif' : 'Menyambungkan monitor...'}
          </div>
        </div>
      </div>

      {actionMsg && (
        <div role="status" className="p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900">
          {actionMsg}
        </div>
      )}

      {/* Main 2-Column Operations: Left = Shareable Link + Agent Download, Right = Tunnel Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Shareable URL & Laptop Agent Card */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="space-y-2 pb-5 border-b border-slate-100">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Link2 className="w-4 h-4 text-teal-700" aria-hidden="true" />
              <h2>1. Tautan Satu-Klik untuk Dibagikan ke Guru</h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Kirim tautan berikut ke grup WhatsApp guru. Guru cukup klik link dan mengisi nama mereka—tidak perlu aplikasi tambahan atau satu Wi-Fi dengan Admin.
            </p>

            <div className="pt-2 flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                readOnly
                aria-label="URL Publik e-Rapor untuk Guru"
                value={shareUrl}
                className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-900"
              />
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyText(shareUrl, 'url')}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {copiedUrl ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                  <span>{copiedUrl ? 'Tersalin' : 'Salin Link'}</span>
                </button>
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <span>Buka Link</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>

          {/* Step 2: Laptop Admin Agent */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Laptop className="w-4 h-4 text-teal-700" aria-hidden="true" />
                  <h2>2. Hubungkan Laptop Admin (http://localhost:{activeTunnel?.localPort ?? 8535})</h2>
                </div>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Unduh skrip penghubung khusus sekolah Anda, lalu jalankan di laptop Admin yang sudah terpasang aplikasi e-Rapor. Tidak perlu menginstal ngrok atau software lain.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleRotateSecret()}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 underline whitespace-nowrap shrink-0"
              >
                Reset Token Agen
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={downloadingFormat !== null || !activeTunnel}
                onClick={() => void handleDownloadAgent('bat')}
                className="px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>
                  {downloadingFormat === 'bat'
                    ? 'Menyiapkan...'
                    : 'Unduh Agen Windows 1-Klik (.bat)'}
                </span>
              </button>

              <button
                type="button"
                disabled={downloadingFormat !== null || !activeTunnel}
                onClick={() => void handleDownloadAgent('mjs')}
                className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Terminal className="w-4 h-4" aria-hidden="true" />
                <span>
                  {downloadingFormat === 'mjs' ? 'Menyiapkan...' : 'Unduh Versi Node.js (.mjs)'}
                </span>
              </button>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Atau jika menjalankan versi Node.js di terminal:</span>
                <button
                  type="button"
                  onClick={() => void handleCopyText(nodeRunCmd, 'cmd')}
                  className="font-semibold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  {copiedCmd ? <Check className="w-3 h-3" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                  <span>{copiedCmd ? 'Tersalin' : 'Salin'}</span>
                </button>
              </div>
              <pre className="p-2.5 rounded-lg bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto">
                {nodeRunCmd}
              </pre>
            </div>
          </div>
        </div>

        {/* Tunnel Settings Card */}
        <form
          onSubmit={(e) => void handleSaveConfig(e)}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 flex flex-col justify-between"
        >
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
              Pengaturan Port Lokal &amp; PIN Guru
            </h2>

            <div>
              <label htmlFor="tunnel-school-name" className="block text-xs font-medium text-slate-700 mb-1">
                Nama Sekolah (tampil di halaman masuk guru)
              </label>
              <input
                id="tunnel-school-name"
                type="text"
                required
                value={formSchoolName}
                onChange={(e) => setFormSchoolName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="tunnel-slug" className="block text-xs font-medium text-slate-700 mb-1">
                  Alamat URL (/r/...)
                </label>
                <input
                  id="tunnel-slug"
                  type="text"
                  required
                  value={formSlug}
                  onChange={(e) => setFormSlug(e.target.value)}
                  placeholder="erapor-sd"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label htmlFor="tunnel-local-port" className="block text-xs font-medium text-slate-700 mb-1">
                  Port Aplikasi Lokal
                </label>
                <input
                  id="tunnel-local-port"
                  type="number"
                  min={1}
                  max={65535}
                  required
                  value={formPort}
                  onChange={(e) => setFormPort(Number(e.target.value) || 8535)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div>
              <label htmlFor="tunnel-pin" className="block text-xs font-medium text-slate-700 mb-1">
                PIN Akses Guru (opsional{activeTunnel?.requirePin ? ' — saat ini aktif' : ''})
              </label>
              <input
                id="tunnel-pin"
                type="text"
                maxLength={32}
                value={formPin}
                onChange={(e) => {
                  setFormPin(e.target.value);
                  if (e.target.value) setClearPin(false);
                }}
                placeholder={
                  activeTunnel?.requirePin
                    ? 'Isi PIN baru untuk mengganti'
                    : 'Kosongkan jika cukup nama guru saja'
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              {activeTunnel?.requirePin && (
                <label className="mt-2 inline-flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={clearPin}
                    onChange={(e) => setClearPin(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-teal-700"
                  />
                  <span>Nonaktifkan PIN (izinkan guru masuk tanpa PIN)</span>
                </label>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={savingConfig}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors"
          >
            {savingConfig ? 'Menyimpan...' : 'Simpan Pengaturan Tunnel'}
          </button>
        </form>
      </div>

      {/* Live Teacher Presence Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-teal-700" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">
              Monitor Guru yang Mengakses ({activeTunnel?.sessions.length ?? 0} Sesi)
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            Menampilkan identitas guru, kelas/mapel, perangkat, dan aktivitas halaman terbaru secara langsung.
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">Nama Guru</th>
                <th className="py-3 px-4 font-semibold">Kelas / Mapel</th>
                <th className="py-3 px-4 font-semibold">Perangkat &amp; IP</th>
                <th className="py-3 px-4 font-semibold">Halaman Terakhir</th>
                <th className="py-3 px-4 font-semibold text-right">Permintaan</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!activeTunnel || activeTunnel.sessions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-slate-500">
                    Belum ada guru yang membuka tautan tunnel. Bagikan URL di atas agar daftar guru yang aktif tampil di sini secara real-time.
                  </td>
                </tr>
              ) : (
                activeTunnel.sessions.map((s) => (
                  <tr key={s.sessionId} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-semibold text-slate-900">{s.teacherName}</td>
                    <td className="py-3 px-4 text-slate-700">{s.subjectClass}</td>
                    <td className="py-3 px-4 text-slate-600">
                      <div>{s.deviceLabel}</div>
                      <div className="font-mono text-[11px] text-slate-400">{s.ipMask}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 max-w-[200px] truncate">
                      {s.lastPath}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-900">
                      {s.requestCount}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold ${
                          s.status === 'online'
                            ? 'text-teal-700'
                            : s.status === 'idle'
                              ? 'text-amber-700'
                              : 'text-slate-400'
                        }`}
                      >
                        {s.status === 'online'
                          ? 'Online'
                          : s.status === 'idle'
                            ? 'Diam'
                            : 'Terputus'}
                      </span>
                      <div className="font-mono text-[11px] text-slate-400">
                        {formatTimeShort(s.lastActiveAt)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {!s.revoked && (
                        <button
                          type="button"
                          onClick={() => void handleKickSession(s.sessionId)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-800 whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Putuskan</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Request Log */}
      {activeTunnel && activeTunnel.logs.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Log Lalu Lintas e-Rapor Terbaru
            </h2>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {activeTunnel.logs.length} aktivitas terakhir
            </span>
          </div>
          <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto text-xs">
            {activeTunnel.logs.map((entry) => (
              <div
                key={entry.id}
                className="px-6 py-2.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-slate-400 tabular-nums shrink-0">
                    {formatTimeShort(entry.timestamp)}
                  </span>
                  <span className="font-semibold text-slate-900 shrink-0">
                    {entry.teacherName}
                  </span>
                  <span className="font-mono text-slate-700 truncate">
                    {entry.method} {entry.path}
                  </span>
                </div>
                <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                  <span className={entry.status >= 400 ? 'text-red-600 font-semibold' : 'text-teal-700 font-semibold'}>
                    {entry.status}
                  </span>
                  <span className="text-slate-500">{entry.durationMs} ms</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
