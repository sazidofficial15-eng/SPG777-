import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { DEFAULT_ADMIN_CONFIG, docToAdminConfig, formatBdTime } from './src/lib/platformConfig.ts';
import type { AdminConfig } from './src/admin/types.ts';

dotenv.config();

interface FirebaseAppletConfig {
  projectId: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
}

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(
  fs.readFileSync(configPath, 'utf-8')
) as FirebaseAppletConfig;

const PROJECT_ID = firebaseConfig.projectId;
const DATABASE_ID = firebaseConfig.firestoreDatabaseId || '(default)';
const BOOTSTRAP_ADMIN_EMAIL = 'blocal764@gmail.com';
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD =
  process.env.NODE_ENV === 'production' ||
  (process.env.npm_lifecycle_event === 'start' &&
    fs.existsSync(path.resolve(process.cwd(), 'dist', 'index.html')));

const ADMIN_SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const revokedAdminTokens = new Set<string>();
const failedAdminAttempts = new Map<string, { count: number; resetAt: number }>();

const dataDir = path.resolve(process.cwd(), 'data');
fs.mkdirSync(dataDir, { recursive: true });
const adminAuthDb = new DatabaseSync(path.join(dataDir, 'admin_auth.sqlite'));
adminAuthDb.exec(`
  CREATE TABLE IF NOT EXISTS admin_account (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    username TEXT NOT NULL,
    salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    claimed_at INTEGER NOT NULL
  );
`);

function sha256TimingSafeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function getEnvAdminCredentials(): { username: string; password: string } | null {
  const u = (process.env.ADMIN_USERNAME || '').trim();
  const p = process.env.ADMIN_PASSWORD || '';
  if (u && p) {
    return { username: u, password: p };
  }
  return null;
}

function getLocalAdminRow():
  | { username: string; salt: string; password_hash: string; claimed_at: number }
  | undefined {
  return adminAuthDb
    .prepare('SELECT username, salt, password_hash, claimed_at FROM admin_account WHERE id = 1')
    .get() as
    | { username: string; salt: string; password_hash: string; claimed_at: number }
    | undefined;
}

function getAdminAuthConfigStatus(): {
  configured: boolean;
  source: 'env' | 'local' | 'unconfigured';
} {
  if (getEnvAdminCredentials()) {
    return { configured: true, source: 'env' };
  }
  if (getLocalAdminRow()) {
    return { configured: true, source: 'local' };
  }
  return { configured: false, source: 'unconfigured' };
}

function verifyAdminCredentials(username: string, password: string): { valid: boolean; canonicalUsername?: string } {
  const cleanUser = String(username || '').trim();
  const rawPass = String(password || '');
  if (!cleanUser || !rawPass) return { valid: false };

  const envCreds = getEnvAdminCredentials();
  if (envCreds) {
    const userOk = sha256TimingSafeEqual(cleanUser, envCreds.username);
    const passOk = sha256TimingSafeEqual(rawPass, envCreds.password);
    return userOk && passOk
      ? { valid: true, canonicalUsername: envCreds.username }
      : { valid: false };
  }

  const localRow = getLocalAdminRow();
  if (!localRow) return { valid: false };

  const userOk = sha256TimingSafeEqual(cleanUser, localRow.username);
  const candidateHash = crypto.scryptSync(rawPass, localRow.salt, 64);
  const storedHash = Buffer.from(localRow.password_hash, 'hex');
  const passOk =
    candidateHash.length === storedHash.length &&
    crypto.timingSafeEqual(candidateHash, storedHash);

  return userOk && passOk
    ? { valid: true, canonicalUsername: localRow.username }
    : { valid: false };
}

function signAdminSessionToken(username: string): string {
  const now = Date.now();
  const payload = {
    jti: crypto.randomUUID(),
    sub: username,
    role: 'admin',
    iat: now,
    exp: now + ADMIN_SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', ADMIN_SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

function verifyAdminSessionToken(token: string): { sub: string; jti: string } | null {
  if (!token || revokedAdminTokens.has(token)) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, sig] = parts;
  if (!encodedPayload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', ADMIN_SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf-8');
  const expBuf = Buffer.from(expectedSig, 'utf-8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf-8')
    ) as { sub?: string; role?: string; exp?: number; jti?: string };
    if (
      parsed.role !== 'admin' ||
      typeof parsed.sub !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return { sub: parsed.sub, jti: String(parsed.jti || '') };
  } catch {
    return null;
  }
}

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: PROJECT_ID });
const adminAuth = getAuth(adminApp);

const FIRESTORE_DOCUMENTS_BASE = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
  PROJECT_ID
)}/databases/${encodeURIComponent(DATABASE_ID)}/documents`;

type FirestoreValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { stringValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
  createTime?: string;
  updateTime?: string;
}

function fromFirestoreValue(val: FirestoreValue | undefined): unknown {
  if (!val || typeof val !== 'object') return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('stringValue' in val) return val.stringValue;
  if ('arrayValue' in val) {
    const arr = val.arrayValue?.values;
    return Array.isArray(arr) ? arr.map(fromFirestoreValue) : [];
  }
  if ('mapValue' in val) {
    return fromFirestoreFields(val.mapValue?.fields);
  }
  return null;
}

function fromFirestoreFields(
  fields: Record<string, FirestoreValue> | undefined
): Record<string, unknown> {
  if (!fields) return {};
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(fields)) {
    out[key] = fromFirestoreValue(val);
  }
  return out;
}

function toFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === 'object') {
    return {
      mapValue: {
        fields: toFirestoreFields(val as Record<string, unknown>),
      },
    };
  }
  return { stringValue: String(val) };
}

function toFirestoreFields(
  obj: Record<string, unknown>
): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val !== undefined) {
      fields[key] = toFirestoreValue(val);
    }
  }
  return fields;
}

function buildHeaders(bearerToken?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (bearerToken) {
    headers.Authorization = `Bearer ${bearerToken}`;
  }
  return headers;
}

async function firestoreGet(
  docPath: string,
  bearerToken?: string
): Promise<Record<string, unknown> | null> {
  const cleanPath = docPath.replace(/^\/+/, '');
  const res = await fetch(`${FIRESTORE_DOCUMENTS_BASE}/${cleanPath}`, {
    method: 'GET',
    headers: buildHeaders(bearerToken),
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore GET ${cleanPath} failed (${res.status}): ${errText}`);
  }
  const doc = (await res.json()) as FirestoreDocument;
  return fromFirestoreFields(doc.fields);
}

async function firestoreRunQuery(
  structuredQuery: Record<string, unknown>,
  bearerToken: string
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const res = await fetch(`${FIRESTORE_DOCUMENTS_BASE}:runQuery`, {
    method: 'POST',
    headers: buildHeaders(bearerToken),
    body: JSON.stringify({ structuredQuery }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore runQuery failed (${res.status}): ${errText}`);
  }
  const rows = (await res.json()) as Array<{ document?: FirestoreDocument }>;
  const out: Array<{ id: string; data: Record<string, unknown> }> = [];
  for (const row of rows) {
    if (row.document?.name) {
      const id = row.document.name.split('/').pop() || '';
      out.push({
        id,
        data: fromFirestoreFields(row.document.fields),
      });
    }
  }
  return out;
}

async function firestoreCommit(
  writes: unknown[],
  bearerToken: string
): Promise<void> {
  const res = await fetch(`${FIRESTORE_DOCUMENTS_BASE}:commit`, {
    method: 'POST',
    headers: buildHeaders(bearerToken),
    body: JSON.stringify({ writes }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore commit failed (${res.status}): ${errText}`);
  }
}

function docResourceName(docPath: string): string {
  const cleanPath = docPath.replace(/^\/+/, '');
  return `projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/${cleanPath}`;
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token || null;
}

interface AuthedRequest extends Request {
  firebaseUser?: DecodedIdToken;
  firebaseToken?: string;
  portalAdmin?: { sub: string; jti: string };
}

async function requireFirebaseAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Missing Authorization Bearer token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    req.firebaseToken = token;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired Firebase ID token.' });
  }
}

function requirePortalAdminAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ ok: false, error: 'Admin login required.' });
    return;
  }
  const session = verifyAdminSessionToken(token);
  if (!session) {
    res.status(401).json({ ok: false, error: 'Invalid or expired admin session.' });
    return;
  }
  req.portalAdmin = session;
  next();
}

async function checkAdminStatus(
  decoded: DecodedIdToken,
  bearerToken: string
): Promise<boolean> {
  if (!decoded.email_verified) {
    return false;
  }
  if ((decoded.email || '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  try {
    const adminDoc = await firestoreGet(`admins/${decoded.uid}`, bearerToken);
    return adminDoc !== null;
  } catch {
    return false;
  }
}

async function requireAdminFirestoreAccess(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const bearer = extractBearerToken(req);
  const fbHeader = String(req.headers['x-firebase-token'] || '').trim();
  const portalSession = bearer ? verifyAdminSessionToken(bearer) : null;
  const fbToken = fbHeader || (!portalSession ? bearer || '' : '');

  if (!fbToken) {
    res.status(401).json({ ok: false, error: 'Firebase Admin authorization required.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(fbToken);
    const isAdmin = await checkAdminStatus(decoded, fbToken);
    if (!isAdmin) {
      res.status(403).json({ ok: false, error: 'Admin access required.' });
      return;
    }
    req.firebaseUser = decoded;
    req.firebaseToken = fbToken;
    if (portalSession) req.portalAdmin = portalSession;
    next();
  } catch {
    res.status(401).json({ ok: false, error: 'Invalid or expired Firebase Admin token.' });
  }
}

async function fetchPublicConfig(): Promise<AdminConfig> {
  try {
    const raw = await firestoreGet('platformConfig/main');
    if (raw) {
      return docToAdminConfig(raw);
    }
  } catch {
    // Fall back to default configuration when platformConfig/main has not been seeded yet
  }
  return DEFAULT_ADMIN_CONFIG;
}

function isValidTrxIdFormat(trx: string): boolean {
  const clean = trx.trim().toUpperCase();
  if (!clean || clean.length < 6 || clean.length > 64) return false;
  if (!/^[A-Z0-9]+$/.test(clean)) return false;
  if (
    clean.startsWith('WRONG') ||
    clean.startsWith('INVALID') ||
    clean.startsWith('FAKE') ||
    clean === '000000'
  ) {
    return false;
  }
  return true;
}

function generateFirestoreId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const apiRouter = express.Router();

  // --- HEALTH & CONFIG ---
  apiRouter.get('/health', async (_req: Request, res: Response) => {
    try {
      const checkRes = await fetch(`${FIRESTORE_DOCUMENTS_BASE}/test/connection`, {
        method: 'GET',
      });
      const reachable = checkRes.ok || checkRes.status === 404;
      res.json({
        ok: true,
        projectId: PROJECT_ID,
        databaseId: DATABASE_ID,
        status: reachable ? 'connected' : 'degraded',
        firestoreReachable: reachable,
      });
    } catch {
      res.status(503).json({
        ok: false,
        projectId: PROJECT_ID,
        databaseId: DATABASE_ID,
        status: 'unreachable',
        firestoreReachable: false,
      });
    }
  });

  apiRouter.get('/public/config', async (_req: Request, res: Response) => {
    const cfg = await fetchPublicConfig();
    res.json(cfg);
  });

  // --- ADMIN AUTH (Username + Password via env or first-run SQLite scrypt) ---
  apiRouter.get('/admin/status', (_req: Request, res: Response) => {
    const status = getAdminAuthConfigStatus();
    res.json({
      ok: true,
      configured: status.configured,
      source: status.source,
    });
  });

  apiRouter.post('/admin/bootstrap', (req: Request, res: Response) => {
    const status = getAdminAuthConfigStatus();
    if (status.configured) {
      res.status(409).json({
        ok: false,
        error: 'Admin credentials are already configured.',
      });
      return;
    }

    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    if (username.length < 3 || username.length > 40) {
      res.status(400).json({
        ok: false,
        error: 'Username must be between 3 and 40 characters.',
      });
      return;
    }
    if (password.length < 5 || password.length > 128) {
      res.status(400).json({
        ok: false,
        error: 'Password must be between 5 and 128 characters.',
      });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    adminAuthDb
      .prepare(
        'INSERT INTO admin_account (id, username, salt, password_hash, claimed_at) VALUES (1, ?, ?, ?, ?)'
      )
      .run(username, salt, hash, Date.now());

    const token = signAdminSessionToken(username);
    res.status(201).json({ ok: true, token, username });
  });

  apiRouter.post('/admin/login', (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    const now = Date.now();
    const bucket = failedAdminAttempts.get(clientIp);
    if (bucket && bucket.resetAt > now && bucket.count >= 10) {
      res.status(429).json({
        ok: false,
        error: 'অনেকবার ভুল চেষ্টা হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।',
      });
      return;
    }

    const status = getAdminAuthConfigStatus();
    if (!status.configured) {
      res.status(409).json({
        ok: false,
        error: 'প্রথমে অ্যাডমিন অ্যাকাউন্ট সেটআপ সম্পন্ন করুন।',
      });
      return;
    }

    const username = String(req.body?.username || '');
    const password = String(req.body?.password || '');
    const result = verifyAdminCredentials(username, password);
    if (!result.valid || !result.canonicalUsername) {
      const nextCount = bucket && bucket.resetAt > now ? bucket.count + 1 : 1;
      failedAdminAttempts.set(clientIp, {
        count: nextCount,
        resetAt: bucket && bucket.resetAt > now ? bucket.resetAt : now + 5 * 60 * 1000,
      });
      res.status(401).json({
        ok: false,
        error: 'ইউজারনেম অথবা পাসওয়ার্ড সঠিক নয়!',
      });
      return;
    }

    failedAdminAttempts.delete(clientIp);
    const token = signAdminSessionToken(result.canonicalUsername);
    res.json({
      ok: true,
      token,
      username: result.canonicalUsername,
    });
  });

  apiRouter.get('/admin/session', requirePortalAdminAuth, (req: AuthedRequest, res: Response) => {
    res.json({
      ok: true,
      username: req.portalAdmin!.sub,
    });
  });

  apiRouter.post('/admin/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      revokedAdminTokens.add(token);
      if (revokedAdminTokens.size > 500) {
        revokedAdminTokens.clear();
      }
    }
    res.json({ ok: true });
  });

  // --- DIRECT DOWNLOADS ---
  const serveAdminPanelDownload = (req: Request, res: Response): void => {
    const distAdmin = path.resolve(process.cwd(), 'dist', 'SPG777-Admin-Panel.html');
    const distAdminRaw = path.resolve(process.cwd(), 'dist', 'admin.html');
    const devAdmin = path.resolve(process.cwd(), 'admin.html');
    const sourceFile = fs.existsSync(distAdmin)
      ? distAdmin
      : fs.existsSync(distAdminRaw)
        ? distAdminRaw
        : devAdmin;

    if (!fs.existsSync(sourceFile)) {
      res.status(404).json({ ok: false, error: 'Admin panel file not found.' });
      return;
    }

    let html = fs.readFileSync(sourceFile, 'utf-8');
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
      .split(',')[0]
      .trim();
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').trim();
    if (host && (sourceFile === distAdmin || sourceFile === distAdminRaw)) {
      const origin = `${proto}://${host}`;
      html = html.replace(
        /((?:src|href)=["'])\/SPG777-\//g,
        `$1${origin}/SPG777-/`
      );
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="SPG777-Admin-Panel.html"');
    res.setHeader('Cache-Control', 'no-store');
    res.send(html);
  };

  apiRouter.get('/download/admin-panel', serveAdminPanelDownload);

  const serveApkDownload = (_req: Request, res: Response): void => {
    const candidates = [
      path.resolve(process.cwd(), 'app-debug.apk'),
      path.resolve(process.cwd(), 'APK_DOWNLOAD', 'app-debug.apk'),
      path.resolve(process.cwd(), '.build-outputs', 'app-debug.apk'),
      path.resolve(process.cwd(), 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
    ];
    const apkFile = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).size > 1024);
    if (!apkFile) {
      res.status(404).json({ ok: false, error: 'APK file is not available yet.' });
      return;
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="SPG777-app-debug.apk"');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(apkFile);
  };

  apiRouter.get('/download/apk', serveApkDownload);

  const serveAdminApkDownload = (_req: Request, res: Response): void => {
    const candidates = [
      path.resolve(process.cwd(), 'SPG777-Admin.apk'),
      path.resolve(process.cwd(), 'APK_DOWNLOAD', 'SPG777-Admin.apk'),
      path.resolve(
        process.cwd(),
        'android',
        'app',
        'build',
        'outputs',
        'apk',
        'admin',
        'debug',
        'app-admin-debug.apk'
      ),
    ];
    const apkFile = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).size > 1024);
    if (!apkFile) {
      res.status(404).json({ ok: false, error: 'Admin APK file is not available yet.' });
      return;
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="SPG777-Admin.apk"');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(apkFile);
  };

  apiRouter.get('/download/admin-apk', serveAdminApkDownload);

  apiRouter.get('/download/project.zip', (_req: Request, res: Response) => {
    const tmpZip = path.join(os.tmpdir(), `spg777-project-${Date.now()}.zip`);
    const pyScript = [
      'import os, sys, zipfile',
      'root, out_zip = sys.argv[1], sys.argv[2]',
      'skip_dirs = {"node_modules", ".git", "dist", "dev-dist", ".aistudio", ".build-outputs", "APK_DOWNLOAD", "data"}',
      'skip_subpaths = {"android/.gradle", "android/build", "android/app/build"}',
      'with zipfile.ZipFile(out_zip, "w", zipfile.ZIP_DEFLATED) as zf:',
      '  for dirpath, dirnames, filenames in os.walk(root):',
      '    rel_dir = os.path.relpath(dirpath, root).replace("\\\\", "/")',
      '    dirnames[:] = [d for d in dirnames if d not in skip_dirs and (rel_dir + "/" + d if rel_dir != "." else d) not in skip_subpaths]',
      '    for fn in filenames:',
      '      if fn.endswith(".mp4") or (fn.startswith(".env") and fn != ".env.example"): continue',
      '      full = os.path.join(dirpath, fn)',
      '      arc = os.path.relpath(full, root).replace("\\\\", "/")',
      '      zf.write(full, arc)',
    ].join('\n');

    const child = spawn('python3', ['-c', pyScript, process.cwd(), tmpZip]);
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', (err) => {
      res.status(500).json({ ok: false, error: err.message });
    });
    child.on('close', (code) => {
      if (code !== 0 || !fs.existsSync(tmpZip)) {
        res.status(500).json({ ok: false, error: stderr || 'Failed to package project archive.' });
        return;
      }
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="SPG777-project.zip"');
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(tmpZip, () => {
        fs.rmSync(tmpZip, { force: true });
      });
    });
  });

  apiRouter.get('/download/github-files.zip', (_req: Request, res: Response) => {
    const tmpZip = path.join(os.tmpdir(), `spg777-github-${Date.now()}.zip`);
    const pyScript = [
      'import os, sys, zipfile',
      'root, out_zip = sys.argv[1], sys.argv[2]',
      'skip_dirs = {"node_modules", ".git", "dist", "dist-apk", "dev-dist", ".aistudio", ".build-outputs", "APK_DOWNLOAD", "data", "android"}',
      'skip_files = {"SPG777-Admin.apk"}',
      'with zipfile.ZipFile(out_zip, "w", zipfile.ZIP_DEFLATED) as zf:',
      '  for dirpath, dirnames, filenames in os.walk(root):',
      '    dirnames[:] = [d for d in dirnames if d not in skip_dirs]',
      '    for fn in filenames:',
      '      if fn in skip_files or fn.endswith(".mp4") or (fn.startswith(".env") and fn != ".env.example"):',
      '        continue',
      '      full = os.path.join(dirpath, fn)',
      '      arc = os.path.relpath(full, root).replace("\\\\", "/")',
      '      if arc.startswith("public/assets/aistudio/Screenshot_") and arc.endswith(".jpg"):',
      '        continue',
      '      zf.write(full, arc)',
    ].join('\n');

    const child = spawn('python3', ['-c', pyScript, process.cwd(), tmpZip]);
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', (err) => {
      res.status(500).json({ ok: false, error: err.message });
    });
    child.on('close', (code) => {
      if (code !== 0 || !fs.existsSync(tmpZip)) {
        res.status(500).json({ ok: false, error: stderr || 'Failed to package GitHub upload archive.' });
        return;
      }
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="SPG777-github-files.zip"');
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(tmpZip, () => {
        fs.rmSync(tmpZip, { force: true });
      });
    });
  });

  // --- PLAYER & FIREBASE SESSION ROUTES ---
  apiRouter.post('/auth/verify', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const decoded = req.firebaseUser!;
    const token = req.firebaseToken!;
    const isAdmin = await checkAdminStatus(decoded, token);

    res.json({
      ok: true,
      uid: decoded.uid,
      email: decoded.email || '',
      emailVerified: Boolean(decoded.email_verified),
      isAdmin,
    });
  });

  apiRouter.get('/v1/me', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const uid = req.firebaseUser!.uid;
    const token = req.firebaseToken!;
    try {
      const [profile, privateInfo] = await Promise.all([
        firestoreGet(`users/${uid}`, token),
        firestoreGet(`users/${uid}/private/info`, token),
      ]);
      res.json({
        ok: true,
        uid,
        profile,
        privateInfo,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to load profile.',
      });
    }
  });

  apiRouter.get('/v1/transactions', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const uid = req.firebaseUser!.uid;
    const token = req.firebaseToken!;
    try {
      const rows = await firestoreRunQuery(
        {
          from: [{ collectionId: 'transactions' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'userId' },
              op: 'EQUAL',
              value: { stringValue: uid },
            },
          },
        },
        token
      );
      const transactions = rows
        .map(({ id, data }) => ({ id, ...data }))
        .sort((a, b) => Number((b as Record<string, unknown>).createdAtMs || 0) - Number((a as Record<string, unknown>).createdAtMs || 0))
        .slice(0, 100);
      res.json({ ok: true, transactions });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to load transactions.',
      });
    }
  });

  apiRouter.post(
    '/v1/transactions/deposit',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      const uid = req.firebaseUser!.uid;
      const token = req.firebaseToken!;
      try {
        const cfg = await fetchPublicConfig();
        const profile = await firestoreGet(`users/${uid}`, token);
        if (!profile) {
          res.status(404).json({ ok: false, error: 'Player profile not initialized.' });
          return;
        }
        if (Boolean(profile.isBanned)) {
          res.status(403).json({ ok: false, error: 'Account is suspended.' });
          return;
        }

        const method = String(req.body?.method || '').toLowerCase();
        const chNum = Number(req.body?.channel) === 2 ? 2 : 1;
        const chCfg = cfg.channels[chNum];
        const effectiveMin =
          chNum === 1 && method === 'nagad'
            ? 100
            : chNum === 2
              ? Math.min(200, Number(chCfg.min) || 200)
              : Number(chCfg.min) || 200;
        const amount = Number(req.body?.amount);
        const trxId = String(req.body?.trxId || '').trim().toUpperCase();

        if (!['bkash', 'nagad', 'rocket', 'upay'].includes(method)) {
          res.status(400).json({ ok: false, error: 'Invalid payment method.' });
          return;
        }
        if (!cfg.enabledMethods[method as keyof AdminConfig['enabledMethods']]) {
          res.status(400).json({ ok: false, error: 'Payment method is currently disabled.' });
          return;
        }
        if (!chCfg.enabled) {
          res.status(400).json({ ok: false, error: 'Selected deposit channel is disabled.' });
          return;
        }
        if (!amount || Number.isNaN(amount) || amount < effectiveMin || amount > chCfg.max) {
          res.status(400).json({
            ok: false,
            error: `Deposit amount must be between ${effectiveMin} and ${chCfg.max}.`,
          });
          return;
        }
        if (!isValidTrxIdFormat(trxId)) {
          res.status(400).json({ ok: false, error: 'Invalid TrxID format.' });
          return;
        }

        const methodLabels: Record<string, string> = {
          bkash: 'বিকাশ',
          nagad: 'নগদ',
          rocket: 'রকেট',
          upay: 'উপায়',
        };
        const username = String(profile.username || req.firebaseUser!.email || 'player').slice(0, 64);
        const baseTitle = `${methodLabels[method] || method} ডিপোজিট`;
        const baseMeta = `TrxID: ${trxId} · চ্যানেল ${chNum}`;
        const timeLabel = formatBdTime();
        const txId = generateFirestoreId();
        const notifId = generateFirestoreId();

        await firestoreCommit(
          [
            {
              update: {
                name: docResourceName(`transactions/${txId}`),
                fields: toFirestoreFields({
                  userId: uid,
                  username,
                  type: 'deposit',
                  title: baseTitle,
                  amount,
                  meta: baseMeta,
                  method,
                  trxId: trxId.slice(0, 80),
                  status: 'pending',
                  timeLabel,
                  baseTitle,
                  baseMeta,
                  createdAtMs: Date.now(),
                }),
              },
              updateTransforms: [
                { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
              ],
              currentDocument: { exists: false },
            },
            {
              update: {
                name: docResourceName(`notifications/${notifId}`),
                fields: toFirestoreFields({
                  userId: uid,
                  title: 'ডিপোজিট পেন্ডিং',
                  detail: `৳${amount.toLocaleString()} ডিপোজিট রিকোয়েস্ট (${trxId}) অ্যাডমিন যাচাইয়ের জন্য জমা হয়েছে।`,
                  timeLabel,
                  read: false,
                }),
              },
              updateTransforms: [
                { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              ],
              currentDocument: { exists: false },
            },
          ],
          token
        );

        res.status(201).json({ ok: true, transactionId: txId });
      } catch (err) {
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to create deposit request.',
        });
      }
    }
  );

  // --- ADMIN DATA APIs ---
  apiRouter.get(
    '/v1/admin/overview',
    requireAdminFirestoreAccess,
    async (req: AuthedRequest, res: Response) => {
      const token = req.firebaseToken!;
      try {
        const [users, txs] = await Promise.all([
          firestoreRunQuery({ from: [{ collectionId: 'users' }] }, token),
          firestoreRunQuery({ from: [{ collectionId: 'transactions' }] }, token),
        ]);

        let totalBalance = 0;
        let bannedPlayers = 0;
        for (const u of users) {
          totalBalance += Number(u.data.balance || 0);
          if (Boolean(u.data.isBanned)) bannedPlayers += 1;
        }

        let pendingDeposits = 0;
        let pendingWithdraws = 0;
        let approvedDeposits = 0;
        let approvedWithdraws = 0;
        for (const t of txs) {
          const type = String(t.data.type || '');
          const status = String(t.data.status || '');
          const amt = Number(t.data.amount || 0);
          if (type === 'deposit' && status === 'pending') pendingDeposits += 1;
          if (type === 'withdraw' && status === 'pending') pendingWithdraws += 1;
          if (type === 'deposit' && status === 'success') approvedDeposits += amt;
          if (type === 'withdraw' && status === 'success') approvedWithdraws += amt;
        }

        res.json({
          ok: true,
          summary: {
            totalPlayers: users.length,
            bannedPlayers,
            totalBalance: Number(totalBalance.toFixed(2)),
            pendingDeposits,
            pendingWithdraws,
            approvedDeposits: Number(approvedDeposits.toFixed(2)),
            approvedWithdraws: Number(approvedWithdraws.toFixed(2)),
            totalTransactions: txs.length,
          },
        });
      } catch (err) {
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to fetch admin overview.',
        });
      }
    }
  );

  apiRouter.get(
    '/v1/admin/players',
    requireAdminFirestoreAccess,
    async (req: AuthedRequest, res: Response) => {
      const token = req.firebaseToken!;
      try {
        const users = await firestoreRunQuery({ from: [{ collectionId: 'users' }] }, token);
        res.json({
          ok: true,
          players: users.map(({ id, data }) => ({ uid: id, ...data })),
        });
      } catch (err) {
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to list players.',
        });
      }
    }
  );

  apiRouter.patch(
    '/v1/admin/players/:uid/game-mode',
    requireAdminFirestoreAccess,
    async (req: AuthedRequest, res: Response) => {
      const uid = String(req.params.uid || '').trim();
      const mode = String(req.body?.gameForceMode || 'auto').trim();
      if (!uid || !['auto', 'force_win', 'force_loss'].includes(mode)) {
        res.status(400).json({ ok: false, error: 'Invalid UID or gameForceMode.' });
        return;
      }
      const token = req.firebaseToken!;
      try {
        await firestoreCommit(
          [
            {
              update: {
                name: docResourceName(`users/${uid}`),
                fields: toFirestoreFields({ gameForceMode: mode }),
              },
              updateMask: { fieldPaths: ['gameForceMode', 'updatedAt'] },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
              currentDocument: { exists: true },
            },
          ],
          token
        );
        res.json({ ok: true, uid, gameForceMode: mode });
      } catch (err) {
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to update game mode.',
        });
      }
    }
  );

  apiRouter.patch(
    '/v1/admin/players/:uid/ban',
    requireAdminFirestoreAccess,
    async (req: AuthedRequest, res: Response) => {
      const uid = String(req.params.uid || '').trim();
      if (!uid || typeof req.body?.isBanned !== 'boolean') {
        res.status(400).json({ ok: false, error: 'Invalid UID or isBanned flag.' });
        return;
      }
      const isBanned = Boolean(req.body.isBanned);
      const token = req.firebaseToken!;
      try {
        await firestoreCommit(
          [
            {
              update: {
                name: docResourceName(`users/${uid}`),
                fields: toFirestoreFields({ isBanned }),
              },
              updateMask: { fieldPaths: ['isBanned', 'updatedAt'] },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
              currentDocument: { exists: true },
            },
          ],
          token
        );
        res.json({ ok: true, uid, isBanned });
      } catch (err) {
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to update ban state.',
        });
      }
    }
  );

  apiRouter.delete(
    '/v1/admin/players/:uid',
    requireAdminFirestoreAccess,
    async (req: AuthedRequest, res: Response) => {
      const uid = String(req.params.uid || '').trim();
      if (!uid) {
        res.status(400).json({ ok: false, error: 'Missing player UID.' });
        return;
      }
      const token = req.firebaseToken!;
      try {
        const [profile, privInfo, txs, notifs] = await Promise.all([
          firestoreGet(`users/${uid}`, token),
          firestoreGet(`users/${uid}/private/info`, token),
          firestoreRunQuery(
            {
              from: [{ collectionId: 'transactions' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'userId' },
                  op: 'EQUAL',
                  value: { stringValue: uid },
                },
              },
            },
            token
          ),
          firestoreRunQuery(
            {
              from: [{ collectionId: 'notifications' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'userId' },
                  op: 'EQUAL',
                  value: { stringValue: uid },
                },
              },
            },
            token
          ),
        ]);

        const deletePaths = new Set<string>();
        const wallets = Array.isArray(privInfo?.wallets)
          ? (privInfo!.wallets as Array<{ number?: string }>)
          : [];
        for (const w of wallets) {
          const num = String(w?.number || '').trim();
          if (num) deletePaths.add(`walletLocks/${num}`);
        }
        const unameKey = String(profile?.username || '').trim().toLowerCase();
        if (unameKey) deletePaths.add(`usernames/${unameKey}`);
        for (const tx of txs) deletePaths.add(`transactions/${tx.id}`);
        for (const n of notifs) deletePaths.add(`notifications/${n.id}`);
        deletePaths.add(`supportThreads/${uid}`);
        deletePaths.add(`users/${uid}/private/info`);
        deletePaths.add(`users/${uid}`);

        const writes = Array.from(deletePaths).map((p) => ({
          delete: docResourceName(p),
        }));
        for (let i = 0; i < writes.length; i += 400) {
          await firestoreCommit(writes.slice(i, i + 400), token);
        }

        res.json({ ok: true, uid, deletedCount: writes.length });
      } catch (err) {
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to delete player account.',
        });
      }
    }
  );

  app.use('/api', apiRouter);
  app.use('/SPG777-/api', apiRouter);

  app.get(['/app-debug.apk', '/SPG777-/app-debug.apk'], serveApkDownload);
  app.get(['/SPG777-Admin.apk', '/SPG777-/SPG777-Admin.apk'], serveAdminApkDownload);

  // --- VITE / STATIC FRONTEND SERVING ---
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });

    app.get(
      [
        '/admin',
        '/admin/',
        '/admin.html',
        '/SPG777-Admin-Panel.html',
        '/SPG777-/admin',
        '/SPG777-/admin/',
        '/SPG777-/admin.html',
        '/SPG777-/SPG777-Admin-Panel.html',
      ],
      async (req: Request, res: Response, next: NextFunction) => {
        try {
          const adminHtmlPath = path.resolve(process.cwd(), 'admin.html');
          const rawHtml = fs.readFileSync(adminHtmlPath, 'utf-8');
          const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
          res
            .status(200)
            .set({
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'no-store, no-cache, must-revalidate',
            })
            .end(transformed);
        } catch (e) {
          next(e);
        }
      }
    );

    const publicDir = path.resolve(process.cwd(), 'public');
    const publicStaticOpts = {
      index: false,
      setHeaders: (res: Response, filePath: string) => {
        if (filePath.endsWith('.js') || filePath.endsWith('.webmanifest')) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        }
      },
    };
    app.use('/SPG777-', express.static(publicDir, publicStaticOpts));
    app.use(express.static(publicDir, publicStaticOpts));
    app.use(vite.middlewares);

    app.get('*', async (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/SPG777-/api/')) return next();
      try {
        const htmlPath = path.resolve(process.cwd(), 'index.html');
        const rawHtml = fs.readFileSync(htmlPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res
          .status(200)
          .set({
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store, no-cache, must-revalidate',
          })
          .end(transformed);
      } catch (e) {
        next(e);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const staticOpts = {
      index: false,
      setHeaders: (res: Response) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
      },
    };
    app.use('/SPG777-', express.static(distDir, staticOpts));
    app.use(express.static(distDir, staticOpts));

    app.get(
      [
        '/admin',
        '/admin/',
        '/admin.html',
        '/SPG777-Admin-Panel.html',
        '/SPG777-/admin',
        '/SPG777-/admin/',
        '/SPG777-/admin.html',
        '/SPG777-/SPG777-Admin-Panel.html',
      ],
      (_req: Request, res: Response) => {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.sendFile(path.join(distDir, 'admin.html'));
      }
    );

    app.get('*', (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/SPG777-/api/')) return next();
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SPG777 server running on port ${PORT}`);
  });
}

void startServer();
