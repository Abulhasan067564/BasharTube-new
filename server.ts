import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { WebSocketServer, WebSocket } from 'ws';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import dotenv from 'dotenv';
import {
  injectSocialMetaIntoHtml,
  buildOEmbedPayload,
  buildDefaultSocialMetadata,
  buildVideoSocialMetadata,
  buildChannelSocialMetadata,
  safeDecodePathname,
  type SocialShareMetadata,
} from './src/utils/socialMeta.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const UPLOAD_ROOT = path.resolve(process.cwd(), 'uploads');
const ADMIN_CRED_FILE = path.resolve(process.cwd(), '.admin_cred.json');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

for (const dir of ['videos', 'images', 'thumbnails']) {
  fs.mkdirSync(path.join(UPLOAD_ROOT, dir), { recursive: true });
}

if (!getApps().length) {
  initializeApp({ projectId: firebaseConfig.projectId });
}
const adminAuth = getAuth();

interface AuthedRequest extends Request {
  firebaseUser?: {
    uid: string;
    email?: string;
    email_verified?: boolean;
  };
}

// Rate limiter (in-memory sliding window)
const rateBuckets = new Map<string, number[]>();
function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const list = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= maxRequests) {
    rateBuckets.set(key, list);
    return false;
  }
  list.push(now);
  rateBuckets.set(key, list);
  return true;
}

// Verify Firebase ID token
async function requireFirebaseAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice(7).trim();
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Verified email required' });
      return;
    }
    req.firebaseUser = {
      uid: decoded.uid,
      email: decoded.email,
      email_verified: decoded.email_verified,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

// Server-side scrypt password hashing & HMAC session tokens for /admin
interface StoredAdminCred {
  email: string;
  salt: string;
  hash: string;
  createdAt: string;
}

function readStoredAdminCred(): StoredAdminCred | null {
  try {
    if (!fs.existsSync(ADMIN_CRED_FILE)) return null;
    const raw = fs.readFileSync(ADMIN_CRED_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && parsed.email && parsed.salt && parsed.hash) return parsed;
    return null;
  } catch {
    return null;
  }
}

function hashPasswordScrypt(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPasswordScrypt(password: string, salt: string, expectedHash: string): boolean {
  const { hash } = hashPasswordScrypt(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function signAdminSession(email: string): string {
  const payload = Buffer.from(
    JSON.stringify({ email, role: 'super_admin', exp: Date.now() + 1000 * 60 * 60 * 12 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminSession(token: string): { email: string; role: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) return null;
    return { email: decoded.email, role: decoded.role };
  } catch {
    return null;
  }
}

const app = express();
app.use(express.json({ limit: '1mb' }));

// Security headers (no X-Frame-Options to preserve AI Studio iframe preview)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Health & WebRTC ICE config
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'BasharTube' });
});

// Raster fallback OG image for external link crawlers (WhatsApp, Facebook, X, Telegram)
app.get(['/og-default.png', '/og-default.jpg'], (_req, res) => {
  const imgPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/e76a0f06-609b-472d-bc9e-60bb53d4ba6d_9db0120b.png'
  );
  if (!fs.existsSync(imgPath)) {
    res.status(404).end();
    return;
  }
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  fs.createReadStream(imgPath).pipe(res);
});

// Firestore REST API helpers for dynamic OpenGraph / Twitter / Schema.org social share cards
const FIRESTORE_REST_BASE = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;
const socialMetaCache = new Map<string, { expiresAt: number; value: unknown }>();

function decodeFirestoreFields(fields: Record<string, any> | undefined): Record<string, any> {
  const out: Record<string, any> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    if (!v || typeof v !== 'object') continue;
    if ('stringValue' in v) out[k] = v.stringValue;
    else if ('integerValue' in v) out[k] = Number(v.integerValue);
    else if ('doubleValue' in v) out[k] = Number(v.doubleValue);
    else if ('booleanValue' in v) out[k] = Boolean(v.booleanValue);
    else if ('timestampValue' in v) out[k] = v.timestampValue;
  }
  return out;
}

async function fetchJsonWithTimeout(url: string, init?: RequestInit): Promise<any | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 1600);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPublicVideoByShortCodeRest(shortCode: string): Promise<Record<string, any> | null> {
  const cacheKey = `video:${shortCode}`;
  const hit = socialMetaCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.value as Record<string, any> | null;
  }
  const url = `${FIRESTORE_REST_BASE}:runQuery?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
  const body = {
    structuredQuery: {
      from: [{ collectionId: 'videos' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'shortCode' },
          op: 'EQUAL',
          value: { stringValue: shortCode },
        },
      },
      limit: 1,
    },
  };
  const rows = await fetchJsonWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let result: Record<string, any> | null = null;
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (row?.document?.fields) {
        const parsed = decodeFirestoreFields(row.document.fields);
        if (parsed.status === 'published') {
          result = parsed;
          break;
        }
      }
    }
  }
  if (!result) {
    const docUrl = `${FIRESTORE_REST_BASE}/videos/${encodeURIComponent(shortCode)}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
    const docRes = await fetchJsonWithTimeout(docUrl);
    if (docRes?.fields) {
      const parsed = decodeFirestoreFields(docRes.fields);
      if (parsed.status === 'published') {
        result = parsed;
      }
    }
  }
  socialMetaCache.set(cacheKey, { expiresAt: Date.now() + 15_000, value: result });
  return result;
}

async function fetchPublicChannelByHandleRest(handleLower: string): Promise<Record<string, any> | null> {
  const cacheKey = `channel:${handleLower}`;
  const hit = socialMetaCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.value as Record<string, any> | null;
  }
  const aliasUrl = `${FIRESTORE_REST_BASE}/handleAliases/${encodeURIComponent(handleLower)}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
  const aliasDoc = await fetchJsonWithTimeout(aliasUrl);
  const aliasData = decodeFirestoreFields(aliasDoc?.fields);
  let channel: Record<string, any> | null = null;
  if (aliasData.channelId) {
    const chUrl = `${FIRESTORE_REST_BASE}/channels/${encodeURIComponent(String(aliasData.channelId))}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
    const chDoc = await fetchJsonWithTimeout(chUrl);
    if (chDoc?.fields) {
      channel = decodeFirestoreFields(chDoc.fields);
    }
  }
  socialMetaCache.set(cacheKey, { expiresAt: Date.now() + 15_000, value: channel });
  return channel;
}

function resolveBaseUrl(req: Request): string {
  const host = ((req.headers['x-forwarded-host'] as string) || req.get('host') || '').split(',')[0].trim();
  const isInternalHost = !host || host.startsWith('0.0.0.0') || host.startsWith('127.0.0.1');
  if (isInternalHost && process.env.APP_URL) {
    return process.env.APP_URL.replace(/\/+$/, '');
  }
  if (host) {
    const rawProto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
    const proto =
      rawProto.split(',')[0].trim() || (host.endsWith('.run.app') ? 'https' : 'http');
    return `${host.endsWith('.run.app') ? 'https' : proto}://${host}`;
  }
  return (process.env.APP_URL || `http://localhost:${PORT}`).replace(/\/+$/, '');
}

async function resolveSocialMetaForPath(
  pathname: string,
  baseUrl: string
): Promise<SocialShareMetadata> {
  const cleanPath = safeDecodePathname(pathname).replace(/\/+$/, '') || '/';

  const shortMatch = cleanPath.match(/^\/@([a-zA-Z0-9_.]+)\/shorts\/([a-zA-Z0-9_-]+)$/);
  if (shortMatch) {
    const handleLower = shortMatch[1].toLowerCase();
    const shortCode = shortMatch[2];
    const video = await fetchPublicVideoByShortCodeRest(shortCode);
    if (video) {
      return buildVideoSocialMetadata(
        {
          shortCode: String(video.shortCode || shortCode),
          title: String(video.title || 'BasharTube Short'),
          description: String(video.description || ''),
          channelHandle: String(video.channelHandle || `@${handleLower}`),
          channelName: String(video.channelName || `@${handleLower}`),
          channelLogo: String(video.channelLogo || ''),
          thumbnailUrl: String(video.thumbnailUrl || ''),
          videoUrl: String(video.videoUrl || ''),
          viewsCount: Number(video.viewsCount || 0),
          durationSec: typeof video.durationSec === 'number' ? video.durationSec : undefined,
          createdAt: video.createdAt,
        },
        baseUrl
      );
    }
  }

  const profileMatch = cleanPath.match(/^\/@([a-zA-Z0-9_.]+)$/);
  if (profileMatch) {
    const handleLower = profileMatch[1].toLowerCase();
    const channel = await fetchPublicChannelByHandleRest(handleLower);
    if (channel) {
      return buildChannelSocialMetadata(
        {
          handle: String(channel.handle || `@${handleLower}`),
          name: String(channel.name || `@${handleLower}`),
          description: String(channel.description || ''),
          logoUrl: String(channel.logoUrl || ''),
          subscribersCount: Number(channel.subscribersCount || 0),
          totalVideos: Number(channel.totalVideos || 0),
        },
        baseUrl
      );
    }
  }

  return buildDefaultSocialMetadata(baseUrl, cleanPath);
}

app.get('/api/oembed', async (req, res) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  const baseUrl = resolveBaseUrl(req);
  let targetPath = '/';
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl, baseUrl);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        res.status(400).json({ error: 'Invalid URL protocol' });
        return;
      }
      targetPath = parsed.pathname;
    } catch {
      res.status(400).json({ error: 'Invalid url parameter' });
      return;
    }
  }
  const meta = await resolveSocialMetaForPath(targetPath, baseUrl);
  res.json(buildOEmbedPayload(meta, baseUrl));
});

app.get('/api/webrtc/config', (_req, res) => {
  const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
  if (process.env.TURN_URL) {
    iceServers.push({
      urls: process.env.TURN_URL,
      username: process.env.TURN_USERNAME || undefined,
      credential: process.env.TURN_CREDENTIAL || undefined,
    });
  }
  res.json({
    iceServers,
    turnConfigured: Boolean(process.env.TURN_URL),
  });
});

// Multer configuration with strict MIME & category confinement
const ALLOWED_MIME_MAP: Record<string, { category: 'videos' | 'images' | 'thumbnails'; ext: string }> = {
  'video/mp4': { category: 'videos', ext: '.mp4' },
  'video/webm': { category: 'videos', ext: '.webm' },
  'video/quicktime': { category: 'videos', ext: '.mov' },
  'video/x-matroska': { category: 'videos', ext: '.mkv' },
  'image/jpeg': { category: 'images', ext: '.jpg' },
  'image/png': { category: 'images', ext: '.png' },
  'image/webp': { category: 'images', ext: '.webp' },
  'image/gif': { category: 'images', ext: '.gif' },
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const info = ALLOWED_MIME_MAP[file.mimetype];
      if (!info) {
        cb(new Error('Unsupported media format'), '');
        return;
      }
      const requestedType = typeof req.query.type === 'string' ? req.query.type : '';
      const category =
        requestedType === 'thumbnail' && info.category === 'images' ? 'thumbnails' : info.category;
      const targetDir = path.resolve(UPLOAD_ROOT, category);
      if (!targetDir.startsWith(UPLOAD_ROOT + path.sep)) {
        cb(new Error('Invalid upload path'), '');
        return;
      }
      cb(null, targetDir);
    },
    filename: (_req, file, cb) => {
      const info = ALLOWED_MIME_MAP[file.mimetype];
      const ext = info ? info.ext : '';
      const safeName = `${Date.now()}_${crypto.randomBytes(8).toString('hex')}${ext}`;
      cb(null, safeName);
    },
  }),
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB max
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_MAP[file.mimetype]) {
      cb(new Error('Unsupported file type. Allowed: MP4, WebM, MOV, JPG, PNG, WebP, GIF.'));
      return;
    }
    cb(null, true);
  },
});

app.post('/api/upload', requireFirebaseAuth, (req: AuthedRequest, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`upload:${ip}`, 30, 60_000)) {
    res.status(429).json({ error: 'Upload rate limit exceeded. Please wait a moment.' });
    return;
  }

  upload.single('file')(req, res, (err) => {
    if (err) {
      res.status(400).json({ error: err.message || 'Upload failed' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'No file provided' });
      return;
    }
    const category = path.basename(path.dirname(req.file.path));
    const filename = path.basename(req.file.path);
    try {
      fs.writeFileSync(
        `${req.file.path}.meta.json`,
        JSON.stringify({ ownerUid: req.firebaseUser?.uid || '' }),
        { mode: 0o600 }
      );
    } catch {
      // Non-fatal metadata write failure
    }
    const url = `/api/media/${category}/${filename}`;
    res.json({
      url,
      category,
      filename,
      size: req.file.size,
      mimetype: req.file.mimetype,
    });
  });
});

// Media streaming endpoint with HTTP 206 Range support for smooth 9:16 playback & seeking
const MEDIA_MIME_BY_EXT: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

app.get('/api/media/:category/:filename', (req, res) => {
  const { category, filename } = req.params;
  if (!['videos', 'images', 'thumbnails'].includes(category)) {
    res.status(400).json({ error: 'Invalid media category' });
    return;
  }
  if (!/^[a-zA-Z0-9_.\-]+$/.test(filename)) {
    res.status(400).json({ error: 'Invalid filename' });
    return;
  }
  const baseDir = path.resolve(UPLOAD_ROOT, category);
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }
  if (!fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Media not found' });
    return;
  }

  const stat = fs.statSync(resolved);
  const ext = path.extname(resolved).toLowerCase();
  const contentType = MEDIA_MIME_BY_EXT[ext] || 'application/octet-stream';
  const range = req.headers.range;
  const wantsDownload = req.query.download === '1' || req.query.download === 'true';

  let contentDisposition: string | undefined;
  if (wantsDownload) {
    const rawName = typeof req.query.filename === 'string' ? req.query.filename : filename;
    const stripped = rawName
      .replace(/[\r\n\t\x00-\x1f\\/:*?"<>|;]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
    const stem = stripped.replace(/\.(mp4|webm|mov|mkv|jpg|png|webp|gif)$/i, '').trim() || `bashartube-${path.basename(filename, ext)}`;
    const utf8Safe = `${stem}${ext}`;
    const asciiSafe = utf8Safe.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '') || `bashartube${ext}`;
    contentDisposition = `attachment; filename="${asciiSafe}"; filename*=UTF-8''${encodeURIComponent(utf8Safe)}`;
  }

  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  if (contentDisposition) {
    res.setHeader('Content-Disposition', contentDisposition);
  }

  if (range) {
    const match = range.match(/bytes=(\d+)-(\d*)/);
    if (!match) {
      res.status(416).end();
      return;
    }
    const start = Number(match[1]);
    const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
    if (start >= stat.size || start > end) {
      res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
      return;
    }
    const chunkSize = end - start + 1;
    const headers206: Record<string, string | number> = {
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Content-Length': chunkSize,
      'Content-Type': contentType,
    };
    if (contentDisposition) headers206['Content-Disposition'] = contentDisposition;
    res.writeHead(206, headers206);
    fs.createReadStream(resolved, { start, end }).pipe(res);
    return;
  }

  const headers200: Record<string, string | number> = {
    'Content-Length': stat.size,
    'Content-Type': contentType,
  };
  if (contentDisposition) headers200['Content-Disposition'] = contentDisposition;
  res.writeHead(200, headers200);
  fs.createReadStream(resolved).pipe(res);
});

app.delete('/api/media/:category/:filename', requireFirebaseAuth, (req: AuthedRequest, res) => {
  const { category, filename } = req.params;
  if (!['videos', 'images', 'thumbnails'].includes(category)) {
    res.status(400).json({ error: 'Invalid media category' });
    return;
  }
  if (!/^[a-zA-Z0-9_.\-]+$/.test(filename)) {
    res.status(400).json({ error: 'Invalid filename' });
    return;
  }
  const baseDir = path.resolve(UPLOAD_ROOT, category);
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }

  const metaPath = `${resolved}.meta.json`;
  if (!fs.existsSync(metaPath)) {
    res.status(403).json({ error: 'Media ownership verification unavailable' });
    return;
  }
  try {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (!meta?.ownerUid || meta.ownerUid !== req.firebaseUser?.uid) {
      res.status(403).json({ error: 'You do not own this media file' });
      return;
    }
  } catch {
    res.status(403).json({ error: 'Invalid media metadata' });
    return;
  }

  try {
    if (fs.existsSync(resolved)) fs.unlinkSync(resolved);
    if (fs.existsSync(metaPath)) fs.unlinkSync(metaPath);
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to remove media file' });
  }
});

// Admin Panel server authentication endpoints
app.get('/api/admin/status', (req, res) => {
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  const stored = readStoredAdminCred();
  const authHeader = req.headers.authorization;
  let authenticated = false;
  let adminEmail: string | undefined;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const verified = verifyAdminSession(authHeader.slice(7).trim());
    if (verified) {
      authenticated = true;
      adminEmail = verified.email;
    }
  }

  res.json({
    needsClaim: !envPass && !stored,
    usesEnvPasscode: Boolean(envPass),
    authenticated,
    adminEmail,
  });
});

app.post('/api/admin/claim', (req, res) => {
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass) {
    res.status(409).json({ error: 'Admin passcode is configured via environment secret.' });
    return;
  }
  const existing = readStoredAdminCred();
  if (existing) {
    res.status(409).json({ error: 'Admin credentials have already been claimed.' });
    return;
  }

  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !email.includes('@') || email.length > 254) {
    res.status(400).json({ error: 'Valid admin email is required.' });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Admin password must be between 8 and 128 characters.' });
    return;
  }

  const { salt, hash } = hashPasswordScrypt(password);
  const record: StoredAdminCred = {
    email,
    salt,
    hash,
    createdAt: new Date().toISOString(),
  };
  fs.writeFileSync(ADMIN_CRED_FILE, JSON.stringify(record, null, 2), { mode: 0o600 });
  const token = signAdminSession(email);
  res.json({ token, email });
});

app.post('/api/admin/login', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`admin-login:${ip}`, 10, 15 * 60_000)) {
    res.status(429).json({ error: 'Too many login attempts. Please wait 15 minutes.' });
    return;
  }

  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass) {
    const a = Buffer.from(password);
    const b = Buffer.from(envPass);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      const token = signAdminSession(email);
      res.json({ token, email });
      return;
    }
    res.status(401).json({ error: 'Invalid admin credentials.' });
    return;
  }

  const stored = readStoredAdminCred();
  if (!stored) {
    res.status(409).json({ error: 'Admin setup required before login.' });
    return;
  }

  if (stored.email !== email || !verifyPasswordScrypt(password, stored.salt, stored.hash)) {
    res.status(401).json({ error: 'Invalid admin credentials.' });
    return;
  }

  const token = signAdminSession(stored.email);
  res.json({ token, email: stored.email });
});

app.post('/api/admin/recovery-link', (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Admin authorization required' });
    return;
  }
  const verified = verifyAdminSession(authHeader.slice(7).trim());
  if (!verified) {
    res.status(401).json({ error: 'Invalid admin session' });
    return;
  }
  const targetEmail = typeof req.body?.targetEmail === 'string' ? req.body.targetEmail.trim() : '';
  if (!targetEmail || !targetEmail.includes('@')) {
    res.status(400).json({ error: 'Valid target user email is required' });
    return;
  }
  // Never expose password hashes; return safe confirmation of recovery request
  res.json({
    ok: true,
    targetEmail,
    dispatchedAt: new Date().toISOString(),
  });
});

// Create HTTP server & WebSocket hub
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

interface AuthedSocket extends WebSocket {
  uid?: string;
  isAlive?: boolean;
}

const userSockets = new Map<string, Set<AuthedSocket>>();

function sendToUser(uid: string, payload: unknown) {
  const sockets = userSockets.get(uid);
  if (!sockets) return;
  const serialized = JSON.stringify(payload);
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

function broadcastPresence(uid: string, online: boolean) {
  const serialized = JSON.stringify({ type: 'presence:update', uid, online, at: Date.now() });
  for (const [, sockets] of userSockets) {
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(serialized);
      }
    }
  }
}

wss.on('connection', (ws: AuthedSocket) => {
  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', async (raw) => {
    let msg: any;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg?.type === 'auth' && typeof msg.token === 'string') {
      try {
        const decoded = await adminAuth.verifyIdToken(msg.token);
        if (!decoded.email_verified) return;
        ws.uid = decoded.uid;
        if (!userSockets.has(decoded.uid)) {
          userSockets.set(decoded.uid, new Set());
        }
        userSockets.get(decoded.uid)!.add(ws);
        ws.send(
          JSON.stringify({
            type: 'auth:ok',
            uid: decoded.uid,
            onlineUids: Array.from(userSockets.keys()),
          })
        );
        broadcastPresence(decoded.uid, true);
      } catch {
        ws.send(JSON.stringify({ type: 'auth:error' }));
      }
      return;
    }

    if (!ws.uid) return; // Require authenticated WebSocket for all events

    const toUid = typeof msg.toUid === 'string' ? msg.toUid : '';
    if (!toUid) return;

    const relayedTypes = new Set([
      'chat:typing',
      'chat:message',
      'chat:read',
      'notify:push',
      'call:ring',
      'call:accept',
      'call:decline',
      'call:end',
      'call:offer',
      'call:answer',
      'call:ice-candidate',
    ]);

    if (relayedTypes.has(msg.type)) {
      sendToUser(toUid, {
        ...msg,
        fromUid: ws.uid, // Server-authoritative sender identity
        relayedAt: Date.now(),
      });
    }
  });

  ws.on('close', () => {
    if (!ws.uid) return;
    const set = userSockets.get(ws.uid);
    if (set) {
      set.delete(ws);
      if (set.size === 0) {
        userSockets.delete(ws.uid);
        broadcastPresence(ws.uid, false);
      }
    }
  });
});

// Keepalive ping for WebSockets
const pingInterval = setInterval(() => {
  for (const client of wss.clients) {
    const sock = client as AuthedSocket;
    if (sock.isAlive === false) {
      sock.terminate();
      continue;
    }
    sock.isAlive = false;
    sock.ping();
  }
}, 30_000);

wss.on('close', () => clearInterval(pingInterval));

function isHtmlPageRequest(req: Request): boolean {
  if (req.method !== 'GET') return false;
  if (
    req.path.startsWith('/api/') ||
    req.path.startsWith('/ws') ||
    req.path.startsWith('/@vite') ||
    req.path.startsWith('/@react-refresh') ||
    req.path.startsWith('/@fs') ||
    req.path.startsWith('/@id') ||
    req.path.startsWith('/src/') ||
    req.path.startsWith('/node_modules/') ||
    req.path.startsWith('/assets/')
  ) {
    return false;
  }
  if (path.extname(req.path)) return false;
  const accept = req.headers.accept || '';
  const ua = req.headers['user-agent'] || '';
  const isSocialCrawler =
    /bot|crawler|spider|facebookexternalhit|whatsapp|twitterbot|telegrambot|slackbot|discordbot|linkedinbot|curl|wget|preview/i.test(
      ua
    );
  return accept.includes('text/html') || accept.includes('*/*') || isSocialCrawler;
}

// Vite dev middleware or production static assets with dynamic OG/Twitter/Schema.org meta injection
async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });

    app.get('*', async (req, res, next) => {
      if (!isHtmlPageRequest(req)) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const rawHtml = fs.readFileSync(indexPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const baseUrl = resolveBaseUrl(req);
        const meta = await resolveSocialMetaForPath(req.path, baseUrl);
        const finalHtml = injectSocialMetaIntoHtml(transformed, meta);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(finalHtml);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const distIndexPath = path.join(distDir, 'index.html');
    const cachedDistIndex = fs.existsSync(distIndexPath)
      ? fs.readFileSync(distIndexPath, 'utf8')
      : '';

    app.use(express.static(distDir, { index: false }));
    app.get('*', async (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      try {
        const baseUrl = resolveBaseUrl(req);
        const meta = await resolveSocialMetaForPath(req.path, baseUrl);
        const html = injectSocialMetaIntoHtml(cachedDistIndex, meta);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(html);
      } catch {
        res.sendFile(distIndexPath);
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`BasharTube server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
