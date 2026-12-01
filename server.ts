import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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

  // --- API ROUTES ---

  app.get('/api/health', async (_req: Request, res: Response) => {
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

  app.get('/api/public/config', async (_req: Request, res: Response) => {
    const cfg = await fetchPublicConfig();
    res.json(cfg);
  });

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

  app.get('/api/download/apk', serveApkDownload);
  app.get('/SPG777-/api/download/apk', serveApkDownload);
  app.get('/app-debug.apk', serveApkDownload);
  app.get('/SPG777-/app-debug.apk', serveApkDownload);

  app.get('/api/download/project.zip', (_req: Request, res: Response) => {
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
      '      if fn.endswith(".mp4") or (fn.startswith(".env") and fn != ".env.example") or fn == "app-debug.apk": continue',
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

  app.post('/api/auth/verify', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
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

  app.get('/api/v1/me', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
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

  app.get('/api/v1/transactions', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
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

  app.post(
    '/api/v1/transactions/deposit',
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

  app.get(
    '/api/v1/admin/overview',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      const decoded = req.firebaseUser!;
      const token = req.firebaseToken!;
      const isAdmin = await checkAdminStatus(decoded, token);
      if (!isAdmin) {
        res.status(403).json({ ok: false, error: 'Admin access required.' });
        return;
      }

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

  // --- VITE / STATIC FRONTEND SERVING ---
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });

    app.get(['/admin', '/admin/', '/admin/*', '/SPG777-/admin', '/SPG777-/admin/*'], (_req: Request, res: Response) => {
      res.redirect(302, '/');
    });

    app.use(vite.middlewares);
    app.use(express.static(path.resolve(process.cwd(), 'public'), { index: false }));

    app.get('*', async (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/SPG777-/api/')) return next();
      try {
        const htmlPath = path.resolve(process.cwd(), 'index.html');
        const rawHtml = fs.readFileSync(htmlPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (e) {
        next(e);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use('/SPG777-', express.static(distDir, { index: false }));
    app.use(express.static(distDir, { index: false }));

    app.get(['/admin', '/admin/', '/admin/*', '/SPG777-/admin', '/SPG777-/admin/*'], (_req: Request, res: Response) => {
      res.redirect(302, '/');
    });

    app.get('*', (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/SPG777-/api/')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SPG777 server running on port ${PORT}`);
  });
}

void startServer();
