import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type Request, type Response, type NextFunction } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  SLUG_PATTERN,
  generateAgentMjsScript,
  generateWindowsBatScript,
  hashSecret,
  maskIpAddress,
  normalizeSlug,
  parseDeviceLabel,
  renderAgentOfflineHtml,
  renderTeacherGateHtml,
  rewriteProxyCss,
  rewriteProxyHtml,
  rewriteProxyLocation,
  signToken,
  validatePort,
  verifySecretHash,
  verifyToken,
} from './src/server/tunnelCore.ts';

dotenv.config();

// --- Firebase ID Token Verifier (needs zero IAM) ---
let firebaseProjectId = '';
try {
  const cfgPath = path.resolve('firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const rawCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
    if (rawCfg.projectId && rawCfg.projectId !== 'remixed-project-id') {
      firebaseProjectId = rawCfg.projectId;
    }
  }
} catch {
  firebaseProjectId = '';
}

if (firebaseProjectId && getApps().length === 0) {
  initializeApp({ projectId: firebaseProjectId });
}

// --- Server Signing Secret (never hardcoded) ---
const SESSION_SIGNING_KEY =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

// --- Admin Passcode State (Process env overrides any claimed hash) ---
let claimedAdminPasscodeHash: string | null = null;

function isAdminPasscodeConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
}

function verifyAdminPasscodeInput(passcode: string): boolean {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass && envPass.length > 0) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPass);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  if (claimedAdminPasscodeHash) {
    return verifySecretHash(passcode, claimedAdminPasscodeHash);
  }
  return false;
}

// --- Types ---
interface TeacherSession {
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
}

interface ProxyRequestPacket {
  reqId: string;
  method: string;
  path: string;
  headers: Record<string, string>;
  bodyBase64: string;
}

interface ProxyResponsePacket {
  reqId: string;
  status: number;
  headers: Record<string, string | string[]>;
  bodyBase64: string;
}

interface RequestLogEntry {
  id: string;
  teacherName: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  timestamp: number;
}

interface PendingRequest {
  reqId: string;
  resolve: (resp: ProxyResponsePacket) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

interface TunnelRoom {
  slug: string;
  schoolName: string;
  localPort: number;
  pinHash: string | null;
  agentSecret: string;
  ownerUid: string;
  createdAt: number;
  agentLastSeen: number;
  agentTransport: 'none' | 'http' | 'ws';
  agentWs: WebSocket | null;
  pendingPullResolve: ((packets: ProxyRequestPacket[]) => void) | null;
  pendingPullTimer: NodeJS.Timeout | null;
  outboundQueue: ProxyRequestPacket[];
  inflight: Map<string, PendingRequest>;
  sessions: Map<string, TeacherSession>;
  logs: RequestLogEntry[];
}

const tunnels = new Map<string, TunnelRoom>();
const monitorClients = new Map<WebSocket, { ownerUid: string }>();

function createOrGetDefaultTunnel(): TunnelRoom {
  const slug = 'erapor-sd';
  const existing = tunnels.get(slug);
  if (existing) return existing;
  const room: TunnelRoom = {
    slug,
    schoolName: 'UPT SD Negeri Bentenna',
    localPort: 8535,
    pinHash: null,
    agentSecret: crypto.randomBytes(20).toString('hex'),
    ownerUid: 'admin',
    createdAt: Date.now(),
    agentLastSeen: 0,
    agentTransport: 'none',
    agentWs: null,
    pendingPullResolve: null,
    pendingPullTimer: null,
    outboundQueue: [],
    inflight: new Map(),
    sessions: new Map(),
    logs: [],
  };
  tunnels.set(slug, room);
  return room;
}

createOrGetDefaultTunnel();

function isAgentOnline(room: TunnelRoom): boolean {
  if (room.agentWs && room.agentWs.readyState === 1) return true;
  return Date.now() - room.agentLastSeen < 35_000;
}

function serializeTunnelForAdmin(room: TunnelRoom, origin: string) {
  const now = Date.now();
  const sessions = Array.from(room.sessions.values())
    .map((s) => {
      let status: 'online' | 'idle' | 'disconnected' = 'online';
      if (s.revoked || now - s.lastActiveAt > 30 * 60_000) {
        status = 'disconnected';
      } else if (now - s.lastActiveAt > 5 * 60_000) {
        status = 'idle';
      }
      return {
        ...s,
        status,
      };
    })
    .sort((a, b) => b.lastActiveAt - a.lastActiveAt);

  return {
    slug: room.slug,
    schoolName: room.schoolName,
    localPort: room.localPort,
    requirePin: room.pinHash !== null,
    agentSecret: room.agentSecret,
    shareUrl: `${origin}/r/${room.slug}`,
    agentOnline: isAgentOnline(room),
    agentLastSeen: room.agentLastSeen,
    agentTransport: isAgentOnline(room) ? room.agentTransport : 'none',
    activeTeacherCount: sessions.filter((s) => s.status === 'online').length,
    totalTeacherCount: sessions.length,
    sessions,
    logs: room.logs.slice(0, 30),
  };
}

function broadcastMonitor(event: string, payload: unknown): void {
  const msg = JSON.stringify({ event, payload });
  for (const [ws] of monitorClients.entries()) {
    if (ws.readyState === 1) {
      ws.send(msg);
    }
  }
}

// Periodically check agent timeouts & broadcast presence refresh
setInterval(() => {
  for (const room of tunnels.values()) {
    if (room.agentTransport === 'http' && room.agentLastSeen > 0 && !isAgentOnline(room)) {
      room.agentTransport = 'none';
      broadcastMonitor('agent:status', {
        slug: room.slug,
        agentOnline: false,
        agentTransport: 'none',
      });
    }
  }
}, 10_000);

// --- Helpers ---
function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    result[key] = decodeURIComponent(val);
  }
  return result;
}

function getRequestOrigin(req: Request): string {
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host') || '';
  if (host) {
    return `${proto}://${host}`.replace(/\/+$/, '');
  }
  const envUrl = process.env.APP_URL;
  if (envUrl && envUrl.startsWith('http') && !envUrl.includes('MY_APP_URL')) {
    return envUrl.replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

async function verifyAdminBearer(authHeader: string | undefined): Promise<{ uid: string; email?: string } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  // 1. Check server-issued admin passcode session token
  const localAdmin = verifyToken<{ role: string; uid: string }>(token, SESSION_SIGNING_KEY);
  if (localAdmin && localAdmin.role === 'tunnel_admin') {
    return { uid: localAdmin.uid };
  }

  // 2. Check Firebase ID Token (needs zero IAM)
  if (firebaseProjectId) {
    try {
      const decoded = await getAdminAuth(getApp()).verifyIdToken(token);
      if (decoded.email_verified !== false) {
        return { uid: decoded.uid, email: decoded.email };
      }
    } catch {
      return null;
    }
  }

  return null;
}

async function requireAdminAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authUser = await verifyAdminBearer(req.headers.authorization);
  if (!authUser) {
    res.status(401).json({ error: 'Diperlukan otorisasi Admin untuk mengelola tunnel.' });
    return;
  }
  (req as Request & { adminUser?: { uid: string; email?: string } }).adminUser = authUser;
  next();
}

function dispatchToAgent(room: TunnelRoom, packet: ProxyRequestPacket): Promise<ProxyResponsePacket> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      room.inflight.delete(packet.reqId);
      reject(new Error('Batas waktu permintaan ke laptop Admin habis (timeout 25 detik).'));
    }, 25_000);

    room.inflight.set(packet.reqId, {
      reqId: packet.reqId,
      resolve,
      reject,
      timer,
    });

    if (room.agentWs && room.agentWs.readyState === 1) {
      room.agentWs.send(JSON.stringify({ type: 'proxy:request', packet }));
      return;
    }

    if (room.pendingPullResolve) {
      const resolvePull = room.pendingPullResolve;
      room.pendingPullResolve = null;
      if (room.pendingPullTimer) {
        clearTimeout(room.pendingPullTimer);
        room.pendingPullTimer = null;
      }
      resolvePull([packet]);
      return;
    }

    room.outboundQueue.push(packet);
  });
}

function settleProxyResponse(room: TunnelRoom, resp: ProxyResponsePacket): void {
  const pending = room.inflight.get(resp.reqId);
  if (!pending) return;
  clearTimeout(pending.timer);
  room.inflight.delete(resp.reqId);
  pending.resolve(resp);
}

// --- Express App ---
async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Raw body capture for reverse proxy paths (/r/:slug*) and JSON/form for APIs
  app.use('/api', express.json({ limit: '15mb' }));
  app.use('/api', express.urlencoded({ extended: true, limit: '5mb' }));

  // --- Admin Auth Status & Passcode Routes ---
  app.get('/api/admin/auth-status', (_req, res) => {
    res.json({
      passcodeConfigured: isAdminPasscodeConfigured(),
      hasClaimedPasscode: claimedAdminPasscodeHash !== null,
      firebaseAuthEnabled: Boolean(firebaseProjectId),
    });
  });

  app.post('/api/admin/claim-passcode', (req, res) => {
    if (isAdminPasscodeConfigured() || claimedAdminPasscodeHash !== null) {
      res.status(409).json({ error: 'Sandi admin sudah dikonfigurasi. Silakan masuk dengan sandi yang ada.' });
      return;
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 4 || passcode.length > 64) {
      res.status(400).json({ error: 'Sandi admin harus 4 hingga 64 karakter.' });
      return;
    }
    claimedAdminPasscodeHash = hashSecret(passcode);
    const token = signToken(
      { role: 'tunnel_admin', uid: 'local-admin', exp: Date.now() + 12 * 3600_000 },
      SESSION_SIGNING_KEY,
    );
    res.json({ token });
  });

  app.post('/api/admin/login-passcode', (req, res) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode || !verifyAdminPasscodeInput(passcode)) {
      res.status(401).json({ error: 'Sandi admin tidak valid.' });
      return;
    }
    const token = signToken(
      { role: 'tunnel_admin', uid: 'local-admin', exp: Date.now() + 12 * 3600_000 },
      SESSION_SIGNING_KEY,
    );
    res.json({ token });
  });

  // --- Admin Tunnel Management Routes ---
  app.get('/api/admin/tunnels', requireAdminAuth, (req, res) => {
    const origin = getRequestOrigin(req);
    const list = Array.from(tunnels.values()).map((room) => serializeTunnelForAdmin(room, origin));
    res.json({ tunnels: list });
  });

  app.post('/api/admin/tunnels', requireAdminAuth, (req, res) => {
    const rawSlug = typeof req.body?.slug === 'string' ? req.body.slug : 'erapor-sd';
    const slug = normalizeSlug(rawSlug);
    if (!SLUG_PATTERN.test(slug)) {
      res.status(400).json({ error: 'Slug URL tidak valid (3-40 huruf kecil, angka, atau tanda -).' });
      return;
    }

    const schoolName =
      typeof req.body?.schoolName === 'string' && req.body.schoolName.trim().length >= 2
        ? req.body.schoolName.trim().slice(0, 120)
        : 'Sekolah e-Rapor';
    const localPort = validatePort(req.body?.localPort, 8535);
    const pinRaw = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    const clearPin = req.body?.clearPin === true;
    const adminUser = (req as Request & { adminUser?: { uid: string } }).adminUser;

    let room = tunnels.get(slug);
    if (!room) {
      room = {
        slug,
        schoolName,
        localPort,
        pinHash: pinRaw ? hashSecret(pinRaw) : null,
        agentSecret: crypto.randomBytes(20).toString('hex'),
        ownerUid: adminUser?.uid || 'admin',
        createdAt: Date.now(),
        agentLastSeen: 0,
        agentTransport: 'none',
        agentWs: null,
        pendingPullResolve: null,
        pendingPullTimer: null,
        outboundQueue: [],
        inflight: new Map(),
        sessions: new Map(),
        logs: [],
      };
      tunnels.set(slug, room);
    } else {
      room.schoolName = schoolName;
      room.localPort = localPort;
      if (clearPin) {
        room.pinHash = null;
      } else if (pinRaw) {
        room.pinHash = hashSecret(pinRaw);
      }
    }

    const origin = getRequestOrigin(req);
    const serialized = serializeTunnelForAdmin(room, origin);
    broadcastMonitor('tunnel:updated', serialized);
    res.json({ tunnel: serialized });
  });

  app.post('/api/admin/tunnels/:slug/rotate-secret', requireAdminAuth, (req, res) => {
    const slug = normalizeSlug(String(req.params.slug || ''));
    const room = tunnels.get(slug);
    if (!room) {
      res.status(404).json({ error: 'Tunnel tidak ditemukan.' });
      return;
    }
    room.agentSecret = crypto.randomBytes(20).toString('hex');
    if (room.agentWs) {
      room.agentWs.close(4001, 'Secret rotated');
      room.agentWs = null;
    }
    room.agentLastSeen = 0;
    room.agentTransport = 'none';
    const origin = getRequestOrigin(req);
    const serialized = serializeTunnelForAdmin(room, origin);
    broadcastMonitor('tunnel:updated', serialized);
    res.json({ tunnel: serialized });
  });

  app.delete('/api/admin/tunnels/:slug/sessions/:sessionId', requireAdminAuth, (req, res) => {
    const slug = normalizeSlug(String(req.params.slug || ''));
    const sessionId = String(req.params.sessionId || '');
    const room = tunnels.get(slug);
    if (!room) {
      res.status(404).json({ error: 'Tunnel tidak ditemukan.' });
      return;
    }
    const session = room.sessions.get(sessionId);
    if (session) {
      session.revoked = true;
      broadcastMonitor('teacher:kicked', { slug, sessionId });
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/tunnels/:slug/download-agent', requireAdminAuth, (req, res) => {
    const slug = normalizeSlug(String(req.params.slug || ''));
    const room = tunnels.get(slug);
    if (!room) {
      res.status(404).json({ error: 'Tunnel tidak ditemukan.' });
      return;
    }
    const format = req.query.format === 'mjs' ? 'mjs' : 'bat';
    const origin = getRequestOrigin(req);

    if (format === 'mjs') {
      const script = generateAgentMjsScript({
        serverOrigin: origin,
        slug: room.slug,
        agentSecret: room.agentSecret,
        localPort: room.localPort,
      });
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="erapor-agent-${room.slug}.mjs"`);
      res.send(script);
      return;
    }

    const bat = generateWindowsBatScript({
      serverOrigin: origin,
      slug: room.slug,
      agentSecret: room.agentSecret,
      localPort: room.localPort,
    });
    res.setHeader('Content-Type', 'application/x-bat; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="Hubungkan-eRapor-${room.slug}.bat"`);
    res.send(bat);
  });

  // --- Tunnel Agent Pull / Push / Heartbeat API ---
  function authenticateAgent(req: Request): TunnelRoom | null {
    const slug = normalizeSlug(String(req.query.slug || ''));
    const token = String(req.headers['x-agent-token'] || '').trim();
    const room = tunnels.get(slug);
    if (!room || !token) return null;
    const a = Buffer.from(token);
    const b = Buffer.from(room.agentSecret);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    return room;
  }

  app.get('/api/agent/pull', (req, res) => {
    const room = authenticateAgent(req);
    if (!room) {
      res.status(401).json({ error: 'Token agen tunnel tidak valid.' });
      return;
    }

    const wasOnline = isAgentOnline(room);
    room.agentLastSeen = Date.now();
    room.agentTransport = 'http';
    if (!wasOnline) {
      broadcastMonitor('agent:status', {
        slug: room.slug,
        agentOnline: true,
        agentTransport: 'http',
        agentLastSeen: room.agentLastSeen,
      });
    }

    if (room.outboundQueue.length > 0) {
      const batch = room.outboundQueue.splice(0, 10);
      res.json({ requests: batch });
      return;
    }

    // Cancel any previous waiting pull
    if (room.pendingPullResolve) {
      room.pendingPullResolve([]);
      room.pendingPullResolve = null;
    }
    if (room.pendingPullTimer) {
      clearTimeout(room.pendingPullTimer);
      room.pendingPullTimer = null;
    }

    room.pendingPullResolve = (packets) => {
      if (!res.headersSent) {
        res.json({ requests: packets });
      }
    };

    room.pendingPullTimer = setTimeout(() => {
      if (room.pendingPullResolve) {
        const resolveEmpty = room.pendingPullResolve;
        room.pendingPullResolve = null;
        room.pendingPullTimer = null;
        resolveEmpty([]);
      }
    }, 18_000);

    req.on('close', () => {
      if (room.pendingPullTimer) {
        clearTimeout(room.pendingPullTimer);
        room.pendingPullTimer = null;
      }
      room.pendingPullResolve = null;
    });
  });

  app.post('/api/agent/push', (req, res) => {
    const room = authenticateAgent(req);
    if (!room) {
      res.status(401).json({ error: 'Token agen tunnel tidak valid.' });
      return;
    }
    room.agentLastSeen = Date.now();
    room.agentTransport = 'http';

    const body = req.body as Partial<ProxyResponsePacket>;
    if (!body || typeof body.reqId !== 'string') {
      res.status(400).json({ error: 'Payload respons tidak valid.' });
      return;
    }

    settleProxyResponse(room, {
      reqId: body.reqId,
      status: typeof body.status === 'number' ? body.status : 200,
      headers: (body.headers as Record<string, string | string[]>) || {},
      bodyBase64: typeof body.bodyBase64 === 'string' ? body.bodyBase64 : '',
    });

    res.json({ ok: true });
  });

  // --- Teacher Check-in Gate Submission ---
  app.post('/api/tunnel/:slug/checkin', (req, res) => {
    const slug = normalizeSlug(String(req.params.slug || ''));
    const room = tunnels.get(slug);
    if (!room) {
      res.status(404).send('Tautan tunnel e-Rapor tidak ditemukan.');
      return;
    }

    // Verify same-origin host when Origin header is present
    const originHeader = req.headers.origin;
    const expectedHost = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host');
    if (originHeader && expectedHost) {
      try {
        const parsedOrigin = new URL(originHeader);
        if (parsedOrigin.host !== expectedHost) {
          res.status(403).send('Permintaan lintas domain ditolak.');
          return;
        }
      } catch {
        res.status(403).send('Origin tidak valid.');
        return;
      }
    }

    const teacherName = typeof req.body?.teacherName === 'string' ? req.body.teacherName.trim().slice(0, 80) : '';
    const subjectClass = typeof req.body?.subjectClass === 'string' ? req.body.subjectClass.trim().slice(0, 80) : '';
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';

    if (teacherName.length < 2 || subjectClass.length < 1) {
      res.status(400).send(
        renderTeacherGateHtml({
          slug: room.slug,
          schoolName: room.schoolName,
          localPort: room.localPort,
          requirePin: room.pinHash !== null,
          agentOnline: isAgentOnline(room),
          errorMsg: 'Nama lengkap guru dan kelas/mapel wajib diisi.',
        }),
      );
      return;
    }

    if (room.pinHash !== null && !verifySecretHash(pin, room.pinHash)) {
      res.status(403).send(
        renderTeacherGateHtml({
          slug: room.slug,
          schoolName: room.schoolName,
          localPort: room.localPort,
          requirePin: true,
          agentOnline: isAgentOnline(room),
          errorMsg: 'PIN akses sekolah salah. Minta PIN yang benar kepada Admin.',
        }),
      );
      return;
    }

    const sessionId = crypto.randomBytes(12).toString('hex');
    const now = Date.now();
    const session: TeacherSession = {
      sessionId,
      slug: room.slug,
      teacherName,
      subjectClass,
      deviceLabel: parseDeviceLabel(String(req.headers['user-agent'] || '')),
      ipMask: maskIpAddress(req.ip),
      connectedAt: now,
      lastActiveAt: now,
      lastPath: '/',
      requestCount: 0,
      revoked: false,
    };
    room.sessions.set(sessionId, session);

    const cookieToken = signToken(
      { sessionId, slug: room.slug, exp: now + 12 * 3600_000 },
      SESSION_SIGNING_KEY,
    );

    const cookieName = `erapor_ts_${room.slug.replace(/-/g, '_')}`;
    const isHttps = getRequestOrigin(req).startsWith('https://') || req.secure;
    const cookieAttrs = isHttps
      ? 'HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=43200'
      : 'HttpOnly; SameSite=Lax; Max-Age=43200';
    res.setHeader(
      'Set-Cookie',
      `${cookieName}=${encodeURIComponent(cookieToken)}; Path=/r/${room.slug}; ${cookieAttrs}`,
    );

    broadcastMonitor('teacher:joined', {
      slug: room.slug,
      session: { ...session, status: 'online' },
    });

    res.redirect(303, `/r/${room.slug}/`);
  });

  // --- Reverse HTTP Proxy Entry (/r/:slug and /r/:slug/*) ---
  app.use(
    '/r/:slug',
    express.raw({ type: '*/*', limit: '15mb' }),
    async (req: Request, res: Response) => {
      const slug = normalizeSlug(String(req.params.slug || ''));
      const room = tunnels.get(slug);
      if (!room) {
        res.status(404).send('Ruang tunnel e-Rapor tidak ditemukan.');
        return;
      }

      const cookieName = `erapor_ts_${room.slug.replace(/-/g, '_')}`;
      const cookies = parseCookies(req.headers.cookie);
      const rawCookie = cookies[cookieName];
      const verified = rawCookie
        ? verifyToken<{ sessionId: string; slug: string }>(rawCookie, SESSION_SIGNING_KEY)
        : null;

      const session =
        verified && verified.slug === room.slug ? room.sessions.get(verified.sessionId) : undefined;

      if (!session || session.revoked) {
        res.status(200).send(
          renderTeacherGateHtml({
            slug: room.slug,
            schoolName: room.schoolName,
            localPort: room.localPort,
            requirePin: room.pinHash !== null,
            agentOnline: isAgentOnline(room),
            errorMsg: session?.revoked
              ? 'Sesi Anda telah dihentikan oleh Admin. Silakan masuk kembali.'
              : undefined,
          }),
        );
        return;
      }

      if (!isAgentOnline(room)) {
        res.status(503).send(
          renderAgentOfflineHtml({
            slug: room.slug,
            schoolName: room.schoolName,
            localPort: room.localPort,
            teacherName: session.teacherName,
          }),
        );
        return;
      }

      // Compute downstream path (preserve query string)
      const prefix = `/r/${room.slug}`;
      let forwardPath = req.originalUrl.startsWith(prefix)
        ? req.originalUrl.slice(prefix.length) || '/'
        : req.url || '/';
      if (!forwardPath.startsWith('/')) forwardPath = `/${forwardPath}`;

      const forwardHeaders: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers)) {
        const lk = k.toLowerCase();
        if (lk === 'host' || lk === 'content-length' || lk === 'accept-encoding' || lk === 'connection') {
          continue;
        }
        if (typeof v === 'string') {
          // Strip our internal teacher session cookie before forwarding to localhost:8535
          if (lk === 'cookie') {
            const filtered = v
              .split(';')
              .filter((part) => !part.trim().startsWith(`${cookieName}=`))
              .join('; ');
            if (filtered) forwardHeaders['cookie'] = filtered;
          } else {
            forwardHeaders[lk] = v;
          }
        }
      }

      const bodyBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const reqId = crypto.randomBytes(10).toString('hex');
      const startedAt = Date.now();

      try {
        const upstream = await dispatchToAgent(room, {
          reqId,
          method: req.method,
          path: forwardPath,
          headers: forwardHeaders,
          bodyBase64: bodyBuf.length > 0 ? bodyBuf.toString('base64') : '',
        });

        const durationMs = Date.now() - startedAt;
        session.lastActiveAt = Date.now();
        session.lastPath = forwardPath.slice(0, 100);
        session.requestCount += 1;

        const logEntry: RequestLogEntry = {
          id: reqId,
          teacherName: session.teacherName,
          method: req.method,
          path: forwardPath.slice(0, 80),
          status: upstream.status,
          durationMs,
          timestamp: Date.now(),
        };
        room.logs.unshift(logEntry);
        if (room.logs.length > 40) room.logs.length = 40;

        broadcastMonitor('teacher:activity', {
          slug: room.slug,
          session: { ...session, status: 'online' },
          log: logEntry,
        });

        res.status(upstream.status);

        let contentType = '';
        for (const [hk, hv] of Object.entries(upstream.headers)) {
          const lhk = hk.toLowerCase();
          if (
            lhk === 'content-length' ||
            lhk === 'transfer-encoding' ||
            lhk === 'content-encoding' ||
            lhk === 'connection' ||
            lhk === 'x-frame-options'
          ) {
            continue;
          }
          if (lhk === 'content-type') {
            contentType = Array.isArray(hv) ? hv[0] : hv;
          }
          if (lhk === 'location') {
            const loc = Array.isArray(hv) ? hv[0] : hv;
            res.setHeader('location', rewriteProxyLocation(loc, room.slug, room.localPort));
            continue;
          }
          if (lhk === 'set-cookie') {
            const cookieList = Array.isArray(hv) ? hv : [hv];
            const rewrittenCookies = cookieList.map((c) =>
              c
                .replace(/Path=\/([^;]*)/gi, `Path=/r/${room.slug}/$1`)
                .replaceAll(`/r/${room.slug}//`, `/r/${room.slug}/`)
                .replace(/;\s*Domain=[^;]+/gi, ''),
            );
            res.setHeader('set-cookie', rewrittenCookies);
            continue;
          }
          res.setHeader(lhk, hv);
        }

        const respBuf = upstream.bodyBase64
          ? Buffer.from(upstream.bodyBase64, 'base64')
          : Buffer.alloc(0);

        if (contentType.toLowerCase().includes('text/html')) {
          const html = rewriteProxyHtml(respBuf.toString('utf8'), room.slug, room.localPort);
          res.setHeader('content-type', 'text/html; charset=utf-8');
          res.send(html);
          return;
        }

        if (contentType.toLowerCase().includes('text/css')) {
          const css = rewriteProxyCss(respBuf.toString('utf8'), room.slug, room.localPort);
          res.setHeader('content-type', 'text/css; charset=utf-8');
          res.send(css);
          return;
        }

        res.send(respBuf);
      } catch (err) {
        res.status(504).send(
          renderAgentOfflineHtml({
            slug: room.slug,
            schoolName: room.schoolName,
            localPort: room.localPort,
            teacherName: session.teacherName,
          }) +
            `<!-- ${err instanceof Error ? err.message : 'Timeout'} -->`,
        );
      }
    },
  );

  // --- Mount Vite in Dev or Static Dist in Prod ---
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // --- HTTP + WebSocket Server on Port 3000 ---
  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', async (request, socket, head) => {
    const urlStr = request.url || '';
    let parsed: URL;
    try {
      parsed = new URL(urlStr, 'http://localhost:3000');
    } catch {
      socket.destroy();
      return;
    }

    if (parsed.pathname === '/ws/monitor') {
      const token = parsed.searchParams.get('token') || '';
      const adminUser = await verifyAdminBearer(`Bearer ${token}`);
      if (!adminUser) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        monitorClients.set(ws, { ownerUid: adminUser.uid });
        ws.on('close', () => {
          monitorClients.delete(ws);
        });
      });
      return;
    }

    if (parsed.pathname === '/ws/agent') {
      const slug = normalizeSlug(parsed.searchParams.get('slug') || '');
      const token =
        parsed.searchParams.get('token') ||
        String(request.headers['x-agent-token'] || '');
      const room = tunnels.get(slug);
      if (!room || !token) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      const a = Buffer.from(token);
      const b = Buffer.from(room.agentSecret);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(request, socket, head, (ws) => {
        if (room.agentWs && room.agentWs !== ws) {
          room.agentWs.close(4000, 'Replaced by new agent connection');
        }
        room.agentWs = ws;
        room.agentLastSeen = Date.now();
        room.agentTransport = 'ws';
        broadcastMonitor('agent:status', {
          slug: room.slug,
          agentOnline: true,
          agentTransport: 'ws',
          agentLastSeen: room.agentLastSeen,
        });

        ws.on('message', (raw) => {
          room.agentLastSeen = Date.now();
          try {
            const msg = JSON.parse(raw.toString('utf8')) as {
              type?: string;
              packet?: ProxyResponsePacket;
            };
            if (msg.type === 'proxy:response' && msg.packet) {
              settleProxyResponse(room, msg.packet);
            }
          } catch {
            // Ignore malformed agent message
          }
        });

        ws.on('close', () => {
          if (room.agentWs === ws) {
            room.agentWs = null;
            room.agentTransport = 'none';
            broadcastMonitor('agent:status', {
              slug: room.slug,
              agentOnline: false,
              agentTransport: 'none',
            });
          }
        });
      });
      return;
    }

    socket.destroy();
  });

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`RaporHub Server berjalan di http://0.0.0.0:${port}`);
  });
}

void startServer();
