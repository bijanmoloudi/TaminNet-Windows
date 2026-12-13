import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Client } from 'basic-ftp';
import { Readable, Writable } from 'stream';
import {
  APP_VERSION,
  db,
  getAppEdition,
  getStorageConfigInfo,
  registerDbWriteListener,
} from './database';
import { exportFullSyncPackage, mergeSyncPayload } from './syncEngine';
import type {
  AppEdition,
  AppUpdateCheckResult,
  Branch,
  FtpRemoteBranchFile,
  FtpSyncSettings,
  SyncAgentStatusInfo,
  SyncMergeReport,
} from '../src/types/taminnet';

const FTP_META_KEY = 'ftp_sync_config_json';
const BRANCH_FILE_REGEX = /^Branch-(\d{4})\.json$/i;
const SAFE_UPDATE_FILENAME_REGEX = /^[A-Za-z0-9._-]{3,120}\.(exe|zip)$/i;
const DEFAULT_UPDATE_REMOTE_DIR = '/TaminNet-Updates';

interface StoredBranchSyncEntry {
  syncedAt: number;
  fileName: string;
  status: 'success' | 'error';
  appVersion?: string;
  storageMode?: 'PORTABLE' | 'SHARED_SMB' | 'APPDATA';
  lastDataChangedAt?: number | null;
}

function parsePackageMeta(parsed: Record<string, unknown>, prev?: StoredBranchSyncEntry): {
  appVersion?: string;
  storageMode?: 'PORTABLE' | 'SHARED_SMB' | 'APPDATA';
  lastDataChangedAt?: number | null;
} {
  const appVersion =
    typeof parsed.appVersion === 'string' && parsed.appVersion.trim()
      ? parsed.appVersion.trim().slice(0, 24)
      : prev?.appVersion;
  const rawMode = String(parsed.storageMode || '').trim().toUpperCase();
  const storageMode =
    rawMode === 'SHARED_SMB' || rawMode === 'PORTABLE' || rawMode === 'APPDATA'
      ? (rawMode as 'PORTABLE' | 'SHARED_SMB' | 'APPDATA')
      : prev?.storageMode;
  const rawChanged = Number(parsed.lastDataChangedAt ?? 0);
  const lastDataChangedAt =
    Number.isFinite(rawChanged) && rawChanged > 1577836800000
      ? rawChanged
      : prev?.lastDataChangedAt ?? null;
  return {
    ...(appVersion ? { appVersion } : {}),
    ...(storageMode ? { storageMode } : {}),
    ...(lastDataChangedAt ? { lastDataChangedAt } : {}),
  };
}

interface StoredFtpConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  remoteDir: string;
  updateRemoteDir: string;
  secure: boolean;
  autoSyncEnabled: boolean;
  autoSyncIntervalMinutes: number;
  hqNativeBranchCode: string;
  lastSyncAt: number | null;
  lastSyncStatus: 'idle' | 'success' | 'error';
  lastSyncMessage: string;
  lastDbMtimePushed: number;
  lastSyncByBranch: Record<string, StoredBranchSyncEntry>;
}

const DEFAULT_FTP_CONFIG: StoredFtpConfig = {
  host: '',
  port: 21,
  username: '',
  password: '',
  remoteDir: '/TaminNet-Sync',
  updateRemoteDir: DEFAULT_UPDATE_REMOTE_DIR,
  secure: false,
  autoSyncEnabled: false,
  autoSyncIntervalMinutes: 30,
  hqNativeBranchCode: '8670',
  lastSyncAt: null,
  lastSyncStatus: 'idle',
  lastSyncMessage: '',
  lastDbMtimePushed: 0,
  lastSyncByBranch: {},
};

export function normalizeRemoteDir(raw?: string, fallback = '/TaminNet-Sync'): string {
  const cleaned = String(raw || fallback)
    .trim()
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/');
  if (!cleaned || cleaned === '/') return '/';
  const parts = cleaned
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean);
  for (const part of parts) {
    if (part === '.' || part === '..' || /[\0\r\n<>|"?*]/.test(part)) {
      throw new Error('مسیر پوشه روی سرور FTP نامعتبر است.');
    }
  }
  return `/${parts.join('/')}`;
}

export function validateFtpHost(rawHost: string): string {
  const host = String(rawHost || '').trim();
  if (!host) throw new Error('آدرس سرور FTP الزامی است.');
  if (/[\s\0\r\n/\\;@]/.test(host) || host.length > 253) {
    throw new Error('آدرس سرور FTP معتبر نیست (فقط IP یا نام سرور را بدون http/ftp وارد کنید).');
  }
  return host;
}

export function readStoredFtpConfig(): StoredFtpConfig {
  try {
    const row = db.prepare('SELECT value FROM app_meta WHERE key = ?').get(FTP_META_KEY) as
      | { value?: string }
      | undefined;
    if (!row?.value) return { ...DEFAULT_FTP_CONFIG, lastSyncByBranch: {} };
    const parsed = JSON.parse(row.value) as Partial<StoredFtpConfig>;
    return {
      host: typeof parsed.host === 'string' ? parsed.host : '',
      port:
        Number.isInteger(parsed.port) && Number(parsed.port) >= 1 && Number(parsed.port) <= 65535
          ? Number(parsed.port)
          : 21,
      username: typeof parsed.username === 'string' ? parsed.username : '',
      password: typeof parsed.password === 'string' ? parsed.password : '',
      remoteDir:
        typeof parsed.remoteDir === 'string' && parsed.remoteDir.trim() ? parsed.remoteDir : '/TaminNet-Sync',
      updateRemoteDir:
        typeof parsed.updateRemoteDir === 'string' && parsed.updateRemoteDir.trim()
          ? parsed.updateRemoteDir
          : DEFAULT_UPDATE_REMOTE_DIR,
      secure: Boolean(parsed.secure),
      autoSyncEnabled: Boolean(parsed.autoSyncEnabled),
      autoSyncIntervalMinutes: [15, 30, 60, 120].includes(Number(parsed.autoSyncIntervalMinutes))
        ? Number(parsed.autoSyncIntervalMinutes)
        : 30,
      hqNativeBranchCode: typeof parsed.hqNativeBranchCode === 'string' ? parsed.hqNativeBranchCode.trim() : '8670',
      lastSyncAt: typeof parsed.lastSyncAt === 'number' ? parsed.lastSyncAt : null,
      lastSyncStatus:
        parsed.lastSyncStatus === 'success' || parsed.lastSyncStatus === 'error' ? parsed.lastSyncStatus : 'idle',
      lastSyncMessage: typeof parsed.lastSyncMessage === 'string' ? parsed.lastSyncMessage : '',
      lastDbMtimePushed: typeof parsed.lastDbMtimePushed === 'number' ? parsed.lastDbMtimePushed : 0,
      lastSyncByBranch:
        parsed.lastSyncByBranch && typeof parsed.lastSyncByBranch === 'object' ? { ...parsed.lastSyncByBranch } : {},
    };
  } catch {
    return { ...DEFAULT_FTP_CONFIG, lastSyncByBranch: {} };
  }
}

function saveStoredFtpConfig(next: StoredFtpConfig): void {
  db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(FTP_META_KEY, JSON.stringify(next));
}

export function getSanitizedFtpSettings(): FtpSyncSettings {
  const cfg = readStoredFtpConfig();
  return {
    host: cfg.host,
    port: cfg.port,
    username: cfg.username,
    hasPassword: Boolean(cfg.password),
    remoteDir: cfg.remoteDir,
    updateRemoteDir: cfg.updateRemoteDir,
    secure: cfg.secure,
    autoSyncEnabled: cfg.autoSyncEnabled,
    autoSyncIntervalMinutes: cfg.autoSyncIntervalMinutes,
    hqNativeBranchCode: cfg.hqNativeBranchCode,
    lastSyncAt: cfg.lastSyncAt,
    lastSyncStatus: cfg.lastSyncStatus,
    lastSyncMessage: cfg.lastSyncMessage,
    lastSyncByBranch: cfg.lastSyncByBranch,
  };
}

// ---------------------------------------------------------------------------
// Standalone TaminNet-Sync.exe Bridge (Per-deployment AES-256-CBC Key, Outbox, Inbox)
// ---------------------------------------------------------------------------
function getOrCreateSyncAgentKey(dataDir: string): Buffer {
  const keyPath = path.join(dataDir, '.sync-agent.dat');
  try {
    if (fs.existsSync(keyPath)) {
      const raw = fs.readFileSync(keyPath, 'utf8').trim();
      const buf = Buffer.from(raw, 'base64');
      if (buf.length === 32) return buf;
    }
  } catch {
    // regenerate below
  }
  const key = crypto.randomBytes(32);
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(keyPath, key.toString('base64'), { encoding: 'utf8' });
  return key;
}

function encryptAgentPassword(password: string, key: Buffer): { passwordEnc: string; passwordIv: string } {
  if (!password) return { passwordEnc: '', passwordIv: '' };
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  const encrypted = Buffer.concat([cipher.update(Buffer.from(password, 'utf8')), cipher.final()]);
  return {
    passwordEnc: encrypted.toString('base64'),
    passwordIv: iv.toString('base64'),
  };
}

function writeFileAtomic(filePath: string, content: string | Buffer): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, content);
  try {
    fs.renameSync(tmpPath, filePath);
  } catch {
    fs.copyFileSync(tmpPath, filePath);
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore
    }
  }
}

export function writeSyncAgentConfigFile(overrideCfg?: StoredFtpConfig): void {
  try {
    const cfg = overrideCfg || readStoredFtpConfig();
    if (!cfg.host || !cfg.host.trim()) return; // Do not create agent config/key until FTP host is configured
    const { dataDir } = getStorageConfigInfo();
    if (!dataDir) return;
    const { edition } = getAppEdition();
    const { passwordEnc, passwordIv } = cfg.password
      ? encryptAgentPassword(cfg.password, getOrCreateSyncAgentKey(dataDir))
      : { passwordEnc: '', passwordIv: '' };
    const agentConfig = {
      schemaVersion: 1,
      mode: edition === 'HQ' ? 'hq' : 'branch',
      host: cfg.host || '',
      port: cfg.port || 21,
      username: cfg.username || '',
      passwordEnc,
      passwordIv,
      remoteDir: normalizeRemoteDir(cfg.remoteDir || '/TaminNet-Sync'),
      secure: Boolean(cfg.secure),
      hqNativeBranchCode: (cfg.hqNativeBranchCode || '8670').trim(),
      appVersion: APP_VERSION,
      updatedAt: Date.now(),
    };
    writeFileAtomic(path.join(dataDir, 'sync-agent-config.json'), JSON.stringify(agentConfig, null, 2));
  } catch {
    // Non-fatal: do not block app operation if storage is temporarily unavailable
  }
}

function recordOutboxUploadedHash(dataDir: string, fileName: string, sha256Hex: string): void {
  try {
    const statePath = path.join(dataDir, 'sync-agent-state.json');
    let state: Record<string, string> = {};
    if (fs.existsSync(statePath)) {
      const parsed = JSON.parse(fs.readFileSync(statePath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        state = parsed as Record<string, string>;
      }
    }
    state[fileName] = sha256Hex;
    writeFileAtomic(statePath, JSON.stringify(state, null, 2));
  } catch {
    // ignore
  }
}

export function exportSyncOutboxNow(): void {
  try {
    const { edition } = getAppEdition();
    if (edition === 'HQ') return; // HQ never pushes branch files to FTP
    const cfg = readStoredFtpConfig();
    if (!cfg.host || !cfg.host.trim()) return; // Only maintain sync-outbox once FTP is configured
    const { dataDir } = getStorageConfigInfo();
    if (!dataDir) return;
    const outboxDir = path.join(dataDir, 'sync-outbox');
    const branches = db.prepare('SELECT id, branchCode FROM branches ORDER BY id ASC').all() as Array<{
      id: number;
      branchCode: string;
    }>;
    if (branches.length === 0) return;
    fs.mkdirSync(outboxDir, { recursive: true });
    for (const br of branches) {
      const cleanCode = String(br.branchCode || '').replace(/\D/g, '').padStart(4, '0').slice(0, 4);
      if (!cleanCode || cleanCode === '0000') continue;
      const pkg = exportFullSyncPackage(br.id);
      const jsonText = JSON.stringify(pkg);
      writeFileAtomic(path.join(outboxDir, `Branch-${cleanCode}.json`), jsonText);
    }
  } catch {
    // Non-fatal background export
  }
}

let outboxDebounceTimer: NodeJS.Timeout | null = null;
function scheduleOutboxExport(): void {
  const { edition } = getAppEdition();
  if (edition === 'HQ') return;
  if (outboxDebounceTimer) clearTimeout(outboxDebounceTimer);
  outboxDebounceTimer = setTimeout(() => {
    outboxDebounceTimer = null;
    exportSyncOutboxNow();
  }, 2500);
}

let inboxIngesting = false;
export function ingestPendingSyncInbox(): { filesProcessed: number } {
  const { edition } = getAppEdition();
  if (!canEditionPullFtp(edition) || inboxIngesting) {
    return { filesProcessed: 0 };
  }
  inboxIngesting = true;
  try {
    const { dataDir } = getStorageConfigInfo();
    if (!dataDir) return { filesProcessed: 0 };
    const inboxDir = path.join(dataDir, 'sync-inbox');
    if (!fs.existsSync(inboxDir)) return { filesProcessed: 0 };

    const entries = fs.readdirSync(inboxDir).filter((name) => BRANCH_FILE_REGEX.test(name));
    if (entries.length === 0) return { filesProcessed: 0 };

    const processedPath = path.join(inboxDir, '.processed.json');
    let processedMap: Record<string, string> = {};
    try {
      if (fs.existsSync(processedPath)) {
        const raw = JSON.parse(fs.readFileSync(processedPath, 'utf8'));
        if (raw && typeof raw === 'object') processedMap = raw as Record<string, string>;
      }
    } catch {
      processedMap = {};
    }

    const remoteTimesPath = path.join(inboxDir, '.remote-times.json');
    let remoteTimesMap: Record<string, number> = {};
    try {
      if (fs.existsSync(remoteTimesPath)) {
        const raw = JSON.parse(fs.readFileSync(remoteTimesPath, 'utf8'));
        if (raw && typeof raw === 'object') {
          for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
            const num = Number(v);
            if (Number.isFinite(num) && num > 1577836800000) remoteTimesMap[k] = num;
          }
        }
      }
    } catch {
      remoteTimesMap = {};
    }

    const cfg = readStoredFtpConfig();
    const nativeCode = (cfg.hqNativeBranchCode || '').trim();
    const nextByBranch = { ...cfg.lastSyncByBranch };
    let filesProcessed = 0;
    let timestampsRefreshed = 0;

    for (const fileName of entries) {
      const match = fileName.match(BRANCH_FILE_REGEX);
      const code = match ? match[1] : '';
      if (nativeCode && code === nativeCode) continue;
      const fullPath = path.join(inboxDir, fileName);
      try {
        const buf = fs.readFileSync(fullPath);
        const hash = crypto.createHash('sha256').update(buf).digest('hex');
        const remoteTs = remoteTimesMap[fileName] || 0;
        const alreadyMerged = processedMap[fileName] === hash;

        if (alreadyMerged) {
          // Even when content hash is unchanged, update syncedAt if the branch uploaded fresh nightly heartbeat
          if (code && remoteTs > 0 && (!nextByBranch[code] || remoteTs > (nextByBranch[code].syncedAt || 0))) {
            let meta = {};
            try {
              const parsedMeta = JSON.parse(buf.toString('utf8')) as Record<string, unknown>;
              meta = parsePackageMeta(parsedMeta, nextByBranch[code]);
            } catch {
              // keep existing meta
            }
            nextByBranch[code] = {
              ...(nextByBranch[code] || { fileName, status: 'success' as const }),
              syncedAt: remoteTs,
              fileName,
              status: 'success',
              ...meta,
            };
            timestampsRefreshed++;
          }
          continue;
        }

        const parsed = JSON.parse(buf.toString('utf8')) as Record<string, unknown>;
        if (nativeCode && Array.isArray(parsed.branches)) {
          parsed.branches = parsed.branches.filter(
            (b: { branch?: { branchCode?: string } }) =>
              String(b?.branch?.branchCode || '').replace(/\D/g, '') !== nativeCode
          );
          if ((parsed.branches as unknown[]).length === 0) {
            processedMap[fileName] = hash;
            continue;
          }
        }
        mergeSyncPayload(parsed, 'SMART');
        processedMap[fileName] = hash;
        filesProcessed++;
        const meta = parsePackageMeta(parsed, code ? nextByBranch[code] : undefined);
        if (code) {
          nextByBranch[code] = {
            syncedAt: remoteTs > 0 ? remoteTs : Date.now(),
            fileName,
            status: 'success',
            ...meta,
          };
        }
      } catch {
        // Leave unprocessed for next retry if file was mid-write
      }
    }

    if (filesProcessed > 0 || timestampsRefreshed > 0) {
      if (filesProcessed > 0) {
        writeFileAtomic(processedPath, JSON.stringify(processedMap, null, 2));
      }
      saveStoredFtpConfig({
        ...cfg,
        lastSyncAt: Date.now(),
        lastSyncStatus: 'success',
        lastSyncMessage:
          filesProcessed > 0
            ? `${filesProcessed} فایل دریافت‌شده توسط عامل همگام‌سازی سرور 16 به‌صورت خودکار در دیتابیس ادغام شد.`
            : `تأیید ارسال شبانه ${timestampsRefreshed} شعبه از طریق سرور 16 ثبت گردید.`,
        lastSyncByBranch: nextByBranch,
      });
    }
    return { filesProcessed };
  } finally {
    inboxIngesting = false;
  }
}

export function getSyncAgentStatus(): SyncAgentStatusInfo {
  const { dataDir } = getStorageConfigInfo();
  const statusPath = dataDir ? path.join(dataDir, 'sync-agent-status.json') : '';
  const fallback: SyncAgentStatusInfo = {
    configured: Boolean(readStoredFtpConfig().host),
    lastRunAt: null,
    status: 'never',
    mode: '',
    message: '',
    filesCount: 0,
  };
  if (!statusPath || !fs.existsSync(statusPath)) return fallback;
  try {
    const raw = JSON.parse(fs.readFileSync(statusPath, 'utf8')) as Record<string, unknown>;
    const st = String(raw.status || '');
    return {
      configured: Boolean(readStoredFtpConfig().host),
      lastRunAt: typeof raw.lastRunAt === 'number' ? raw.lastRunAt : null,
      status: st === 'success' || st === 'skipped' || st === 'error' ? st : 'never',
      mode: raw.mode === 'branch' || raw.mode === 'hq' ? raw.mode : '',
      message: typeof raw.message === 'string' ? raw.message : '',
      filesCount: Number(raw.filesCount) || 0,
    };
  } catch {
    return fallback;
  }
}

let bridgeInitialized = false;
export function initSyncAgentBridge(): void {
  if (!bridgeInitialized) {
    bridgeInitialized = true;
    registerDbWriteListener(() => {
      scheduleOutboxExport();
    });
  }
  writeSyncAgentConfigFile();
  const { edition } = getAppEdition();
  if (edition === 'HQ' || edition === 'DEV') {
    ingestPendingSyncInbox();
  }
  if (edition === 'BRANCH' || edition === 'DEV') {
    exportSyncOutboxNow();
  }
}

export function updateFtpSettings(patch: {
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  clearPassword?: boolean;
  remoteDir?: string;
  updateRemoteDir?: string;
  secure?: boolean;
  autoSyncEnabled?: boolean;
  autoSyncIntervalMinutes?: number;
  hqNativeBranchCode?: string;
}): FtpSyncSettings {
  const prev = readStoredFtpConfig();
  const nextHost = patch.host !== undefined ? (patch.host.trim() ? validateFtpHost(patch.host) : '') : prev.host;
  const nextPort =
    patch.port !== undefined
      ? Math.max(1, Math.min(65535, Math.round(Number(patch.port) || 21)))
      : prev.port;
  const nextRemoteDir = patch.remoteDir !== undefined ? normalizeRemoteDir(patch.remoteDir) : prev.remoteDir;
  const nextUpdateRemoteDir =
    patch.updateRemoteDir !== undefined
      ? normalizeRemoteDir(patch.updateRemoteDir, DEFAULT_UPDATE_REMOTE_DIR)
      : prev.updateRemoteDir;
  const nextInterval =
    patch.autoSyncIntervalMinutes !== undefined && [15, 30, 60, 120].includes(Number(patch.autoSyncIntervalMinutes))
      ? Number(patch.autoSyncIntervalMinutes)
      : prev.autoSyncIntervalMinutes;
  const nextNativeCode =
    patch.hqNativeBranchCode !== undefined
      ? String(patch.hqNativeBranchCode).replace(/\D/g, '').slice(0, 4)
      : prev.hqNativeBranchCode;

  const next: StoredFtpConfig = {
    ...prev,
    host: nextHost,
    port: nextPort,
    username: patch.username !== undefined ? String(patch.username).trim() : prev.username,
    password: patch.clearPassword
      ? ''
      : typeof patch.password === 'string' && patch.password.length > 0
        ? patch.password
        : prev.password,
    remoteDir: nextRemoteDir,
    updateRemoteDir: nextUpdateRemoteDir,
    secure: patch.secure !== undefined ? Boolean(patch.secure) : prev.secure,
    autoSyncEnabled: patch.autoSyncEnabled !== undefined ? Boolean(patch.autoSyncEnabled) : prev.autoSyncEnabled,
    autoSyncIntervalMinutes: nextInterval,
    hqNativeBranchCode: nextNativeCode,
  };

  saveStoredFtpConfig(next);
  writeSyncAgentConfigFile(next);
  if (getAppEdition().edition !== 'HQ') {
    exportSyncOutboxNow();
  }
  return getSanitizedFtpSettings();
}

export function canEditionPullFtp(edition: AppEdition): boolean {
  return edition === 'HQ' || edition === 'DEV';
}

export function canEditionPushFtp(edition: AppEdition): boolean {
  return edition === 'BRANCH' || edition === 'DEV';
}

async function withFtpClient<T>(
  cfg: Pick<StoredFtpConfig, 'host' | 'port' | 'username' | 'password' | 'remoteDir' | 'secure'>,
  fn: (client: Client, remoteDir: string) => Promise<T>,
  allowMissingDir = false
): Promise<T> {
  const host = validateFtpHost(cfg.host);
  const remoteDir = normalizeRemoteDir(cfg.remoteDir);
  const client = new Client(15_000);
  try {
    await client.access({
      host,
      port: cfg.port || 21,
      user: cfg.username || 'anonymous',
      password: cfg.password || '',
      secure: Boolean(cfg.secure),
      secureOptions: cfg.secure ? { rejectUnauthorized: false } : undefined,
    });
    if (remoteDir !== '/') {
      try {
        if (allowMissingDir) {
          await client.cd(remoteDir);
        } else {
          await client.ensureDir(remoteDir);
        }
      } catch {
        await client.cd(remoteDir);
      }
    }
    return await fn(client, remoteDir);
  } finally {
    client.close();
  }
}

export async function testFtpConnection(override?: {
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  remoteDir?: string;
  secure?: boolean;
}): Promise<{ ok: boolean; message: string }> {
  const stored = readStoredFtpConfig();
  const effective = {
    host: override?.host !== undefined ? override.host : stored.host,
    port: override?.port !== undefined ? Number(override.port) || 21 : stored.port,
    username: override?.username !== undefined ? override.username : stored.username,
    password:
      override?.password !== undefined && override.password.length > 0 ? override.password : stored.password,
    remoteDir: override?.remoteDir !== undefined ? override.remoteDir : stored.remoteDir,
    secure: override?.secure !== undefined ? Boolean(override.secure) : stored.secure,
  };

  await withFtpClient(effective, async () => {
    // Connected and verified target directory
  });
  return {
    ok: true,
    message: `اتصال به سرور FTP (${effective.host}:${effective.port}) و پوشه ${normalizeRemoteDir(effective.remoteDir)} با موفقیت برقرار شد.`,
  };
}

export async function pushBranchToFtp(branchId: number): Promise<{
  ok: boolean;
  fileName: string;
  branchCode: string;
  branchName: string;
  bytes: number;
  syncedAt: number;
}> {
  const { edition } = getAppEdition();
  if (!canEditionPushFtp(edition)) {
    throw new Error('در نسخه اداره کل استان، ارسال فایل روی FTP شعب غیرفعال است تا اطلاعات اداره کل به شعب منتقل نشود.');
  }

  const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) as Branch | undefined;
  if (!branch) {
    throw new Error('شعبه انتخاب‌شده یافت نشد.');
  }
  const cleanCode = String(branch.branchCode || '').replace(/\D/g, '').padStart(4, '0').slice(0, 4);
  const fileName = `Branch-${cleanCode}.json`;
  const pkg = exportFullSyncPackage(branch.id);
  const jsonText = JSON.stringify(pkg);
  const payloadBuffer = Buffer.from(jsonText, 'utf8');
  const payloadHash = crypto.createHash('sha256').update(payloadBuffer).digest('hex');
  const cfg = readStoredFtpConfig();

  try {
    await withFtpClient(cfg, async (client) => {
      await client.uploadFrom(Readable.from([payloadBuffer]), fileName);
    });
    const syncedAt = Date.now();
    const { dataDir } = getStorageConfigInfo();
    if (dataDir) {
      writeFileAtomic(path.join(dataDir, 'sync-outbox', fileName), payloadBuffer);
      recordOutboxUploadedHash(dataDir, fileName, payloadHash);
    }
    const updated: StoredFtpConfig = {
      ...cfg,
      lastSyncAt: syncedAt,
      lastSyncStatus: 'success',
      lastSyncMessage: `بکاپ ${branch.branchName} (${fileName}) با موفقیت ارسال شد.`,
      lastDbMtimePushed: db.getLastKnownMtime(),
      lastSyncByBranch: {
        ...cfg.lastSyncByBranch,
        [cleanCode]: {
          syncedAt,
          fileName,
          status: 'success',
          appVersion: APP_VERSION,
          storageMode: pkg.storageMode,
          lastDataChangedAt: pkg.lastDataChangedAt ?? null,
        },
      },
    };
    saveStoredFtpConfig(updated);
    return {
      ok: true,
      fileName,
      branchCode: cleanCode,
      branchName: branch.branchName,
      bytes: payloadBuffer.byteLength,
      syncedAt,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'خطا در ارسال فایل به سرور FTP';
    saveStoredFtpConfig({
      ...cfg,
      lastSyncAt: Date.now(),
      lastSyncStatus: 'error',
      lastSyncMessage: msg,
    });
    throw new Error(`خطا در ارسال به FTP استان: ${msg}`);
  }
}

export async function listRemoteFtpBranchFiles(): Promise<FtpRemoteBranchFile[]> {
  const { edition } = getAppEdition();
  if (!canEditionPullFtp(edition)) {
    throw new Error('در نسخه شعب، مشاهده یا دریافت فایل‌های سایر شعب از سرور FTP مجاز نیست.');
  }
  const cfg = readStoredFtpConfig();
  const nativeCode = (cfg.hqNativeBranchCode || '').trim();

  return withFtpClient(cfg, async (client) => {
    const entries = await client.list();
    const out: FtpRemoteBranchFile[] = [];
    for (const item of entries) {
      if (!item.isFile) continue;
      const m = item.name.match(BRANCH_FILE_REGEX);
      if (!m) continue;
      const code = m[1];
      out.push({
        fileName: item.name,
        branchCode: code,
        size: Number(item.size) || 0,
        modifiedAt: item.modifiedAt ? item.modifiedAt.getTime() : null,
        isNativeHqBranch: Boolean(nativeCode && code === nativeCode),
      });
    }
    return out.sort((a, b) => a.branchCode.localeCompare(b.branchCode));
  });
}

function emptyMergeReport(): SyncMergeReport {
  return {
    branchesMatched: 0,
    branchesCreated: 0,
    locationsAdded: 0,
    employeesAdded: 0,
    employeesUpdated: 0,
    assetsAdded: 0,
    assetsUpdated: 0,
    nodesUpdated: 0,
    ticketsAdded: 0,
    ticketsUpdated: 0,
    consumablesAdded: 0,
    consumablesUpdated: 0,
    consumableIssuesAdded: 0,
    transfersAdded: 0,
    maintenanceLogsAdded: 0,
    optionsAdded: 0,
  };
}

function accumulateReport(target: SyncMergeReport, add: SyncMergeReport): void {
  target.branchesMatched = (target.branchesMatched ?? 0) + (add.branchesMatched ?? 0);
  target.branchesCreated = (target.branchesCreated ?? 0) + (add.branchesCreated ?? 0);
  target.locationsAdded += add.locationsAdded || 0;
  target.employeesAdded += add.employeesAdded || 0;
  target.employeesUpdated += add.employeesUpdated || 0;
  target.assetsAdded += add.assetsAdded || 0;
  target.assetsUpdated += add.assetsUpdated || 0;
  target.nodesUpdated += add.nodesUpdated || 0;
  target.ticketsAdded += add.ticketsAdded || 0;
  target.ticketsUpdated += add.ticketsUpdated || 0;
  target.consumablesAdded += add.consumablesAdded || 0;
  target.consumablesUpdated += add.consumablesUpdated || 0;
  target.consumableIssuesAdded = (target.consumableIssuesAdded ?? 0) + (add.consumableIssuesAdded ?? 0);
  target.transfersAdded = (target.transfersAdded ?? 0) + (add.transfersAdded ?? 0);
  target.maintenanceLogsAdded = (target.maintenanceLogsAdded ?? 0) + (add.maintenanceLogsAdded ?? 0);
  target.optionsAdded += add.optionsAdded || 0;
}

export async function pullBranchesFromFtp(selectedFileNames?: string[]): Promise<{
  ok: boolean;
  filesProcessed: number;
  skippedNativeFiles: string[];
  errors: Array<{ fileName: string; error: string }>;
  report: SyncMergeReport;
  syncedAt: number;
}> {
  const { edition } = getAppEdition();
  if (!canEditionPullFtp(edition)) {
    throw new Error('در نسخه شعب، دریافت اطلاعات از سرور FTP مسدود است (فقط در نسخه اداره کل استان فعال است).');
  }

  const cfg = readStoredFtpConfig();
  const nativeCode = (cfg.hqNativeBranchCode || '').trim();
  const filterSet =
    Array.isArray(selectedFileNames) && selectedFileNames.length > 0
      ? new Set(selectedFileNames.map((f) => String(f).trim()))
      : null;

  const combined = emptyMergeReport();
  const skippedNativeFiles: string[] = [];
  const errors: Array<{ fileName: string; error: string }> = [];
  let filesProcessed = 0;
  const nextByBranch = { ...cfg.lastSyncByBranch };

  try {
    await withFtpClient(cfg, async (client) => {
      const entries = await client.list();
      const targetFiles = entries.filter((item) => {
        if (!item.isFile) return false;
        if (!BRANCH_FILE_REGEX.test(item.name)) return false;
        if (filterSet && !filterSet.has(item.name)) return false;
        return true;
      });

      for (const file of targetFiles) {
        const match = file.name.match(BRANCH_FILE_REGEX);
        const code = match ? match[1] : '';
        if (nativeCode && code === nativeCode) {
          skippedNativeFiles.push(file.name);
          continue;
        }
        try {
          const chunks: Buffer[] = [];
          const sink = new Writable({
            write(chunk, _encoding, callback) {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
              callback();
            },
          });
          await client.downloadTo(sink, file.name);
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
          if (nativeCode && parsed && Array.isArray(parsed.branches)) {
            parsed.branches = parsed.branches.filter(
              (b: { branch?: { branchCode?: string } }) =>
                String(b?.branch?.branchCode || '').replace(/\D/g, '') !== nativeCode
            );
            if ((parsed.branches as unknown[]).length === 0) {
              skippedNativeFiles.push(file.name);
              continue;
            }
          }
          const rep = mergeSyncPayload(parsed, 'SMART');
          accumulateReport(combined, rep);
          filesProcessed++;
          const meta = parsePackageMeta(parsed, code ? nextByBranch[code] : undefined);
          const remoteModifiedMs = file.modifiedAt ? file.modifiedAt.getTime() : 0;
          if (code) {
            nextByBranch[code] = {
              syncedAt: remoteModifiedMs > 1577836800000 ? remoteModifiedMs : Date.now(),
              fileName: file.name,
              status: 'success',
              ...meta,
            };
          }
        } catch (fileErr) {
          errors.push({
            fileName: file.name,
            error: fileErr instanceof Error ? fileErr.message : 'خطا در خواندن یا ادغام فایل',
          });
          if (code) {
            nextByBranch[code] = {
              syncedAt: Date.now(),
              fileName: file.name,
              status: 'error',
              ...(nextByBranch[code]?.appVersion ? { appVersion: nextByBranch[code].appVersion } : {}),
              ...(nextByBranch[code]?.storageMode ? { storageMode: nextByBranch[code].storageMode } : {}),
              ...(nextByBranch[code]?.lastDataChangedAt ? { lastDataChangedAt: nextByBranch[code].lastDataChangedAt } : {}),
            };
          }
        }
      }
    });

    const syncedAt = Date.now();
    saveStoredFtpConfig({
      ...cfg,
      lastSyncAt: syncedAt,
      lastSyncStatus: errors.length > 0 && filesProcessed === 0 ? 'error' : 'success',
      lastSyncMessage:
        filesProcessed > 0
          ? `${filesProcessed} فایل شعبه از FTP دریافت و با موفقیت ادغام شد.`
          : 'فایل جدیدی برای دریافت در پوشه FTP یافت نشد.',
      lastSyncByBranch: nextByBranch,
    });

    return {
      ok: true,
      filesProcessed,
      skippedNativeFiles,
      errors,
      report: combined,
      syncedAt,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'خطا در اتصال به سرور FTP استان';
    saveStoredFtpConfig({
      ...cfg,
      lastSyncAt: Date.now(),
      lastSyncStatus: 'error',
      lastSyncMessage: msg,
    });
    throw new Error(`خطا در دریافت از FTP استان: ${msg}`);
  }
}

// ---------------------------------------------------------------------------
// FTP App Update Checker & Downloader (Option 2 — Separate /TaminNet-Updates Dir)
// ---------------------------------------------------------------------------
function compareSemver(a: string, b: string): number {
  const pa = a
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const pb = b
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

interface RemoteUpdateManifest {
  version: string;
  minRequiredVersion?: string;
  fileName: string;
  releaseDate?: string;
  notes?: string;
  sha256?: string;
}

async function fetchRemoteUpdateManifest(
  cfg: StoredFtpConfig,
  edition: AppEdition
): Promise<{ manifest: RemoteUpdateManifest; updateDir: string }> {
  if (!cfg.host) {
    throw new Error('ابتدا آدرس و مشخصات سرور FTP را در بخش «همگام‌سازی و FTP» ثبت و ذخیره کنید.');
  }
  const updateDir = normalizeRemoteDir(cfg.updateRemoteDir, DEFAULT_UPDATE_REMOTE_DIR);
  const primaryName = edition === 'HQ' ? 'latest-hq.json' : 'latest-branch.json';
  const candidates = [primaryName, 'latest.json'];

  const rawText = await withFtpClient(
    { ...cfg, remoteDir: updateDir },
    async (client) => {
      const entries = await client.list();
      const names = new Set(entries.filter((e) => e.isFile).map((e) => e.name));
      const chosen = candidates.find((c) => names.has(c));
      if (!chosen) {
        throw new Error(
          `فایل اطلاع‌رسانی نسخه جدید (${primaryName}) در پوشه ${updateDir} روی سرور FTP یافت نشد.`
        );
      }
      const chunks: Buffer[] = [];
      const sink = new Writable({
        write(chunk, _encoding, callback) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          callback();
        },
      });
      await client.downloadTo(sink, chosen);
      return Buffer.concat(chunks).toString('utf8');
    },
    true
  );

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new Error('ساختار فایل معرفی نسخه جدید (JSON) روی سرور FTP معتبر نیست.');
  }
  const version = String(parsed.version || '').trim();
  const fileName = String(parsed.fileName || '').trim();
  if (!/^\d+\.\d+(\.\d+)?$/.test(version)) {
    throw new Error('شماره نسخه ثبت‌شده در فایل معرفی نسخه روی سرور FTP معتبر نیست.');
  }
  if (!SAFE_UPDATE_FILENAME_REGEX.test(fileName)) {
    throw new Error('نام فایل به‌روزرسانی روی سرور FTP معتبر نیست (فقط فایل‌های .exe یا .zip با نام استاندارد مجاز است).');
  }
  const sha256 =
    typeof parsed.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(parsed.sha256.trim())
      ? parsed.sha256.trim().toLowerCase()
      : '';
  const rawMinReq = typeof parsed.minRequiredVersion === 'string' ? parsed.minRequiredVersion.trim() : '';
  const minRequiredVersion = /^\d+\.\d+(\.\d+)?$/.test(rawMinReq) ? rawMinReq : '';
  return {
    updateDir,
    manifest: {
      version,
      minRequiredVersion,
      fileName,
      releaseDate: typeof parsed.releaseDate === 'string' ? parsed.releaseDate.trim() : '',
      notes: typeof parsed.notes === 'string' ? parsed.notes.trim() : '',
      sha256,
    },
  };
}

export async function checkFtpAppUpdate(): Promise<AppUpdateCheckResult> {
  const cfg = readStoredFtpConfig();
  const { edition } = getAppEdition();
  const { manifest, updateDir } = await fetchRemoteUpdateManifest(cfg, edition);
  const updateAvailable = compareSemver(manifest.version, APP_VERSION) > 0;
  const mandatoryUpdate = Boolean(
    manifest.minRequiredVersion && compareSemver(manifest.minRequiredVersion, APP_VERSION) > 0
  );
  return {
    currentVersion: APP_VERSION,
    edition,
    latestVersion: manifest.version,
    updateAvailable,
    mandatoryUpdate,
    minRequiredVersion: manifest.minRequiredVersion || undefined,
    fileName: manifest.fileName,
    releaseDate: manifest.releaseDate || '',
    notes: manifest.notes || '',
    sha256: manifest.sha256 || '',
    updateRemoteDir: updateDir,
  };
}

export async function downloadFtpAppUpdate(): Promise<{
  ok: boolean;
  version: string;
  fileName: string;
  savedPath: string;
  bytes: number;
  sha256Verified: boolean;
}> {
  const cfg = readStoredFtpConfig();
  const { edition } = getAppEdition();
  const { manifest, updateDir } = await fetchRemoteUpdateManifest(cfg, edition);

  const { dataDir } = getStorageConfigInfo();
  const downloadsDir = path.resolve(dataDir, 'downloads');
  fs.mkdirSync(downloadsDir, { recursive: true });
  const targetPath = path.resolve(downloadsDir, manifest.fileName);
  // Strict path confinement check
  if (!targetPath.startsWith(`${downloadsDir}${path.sep}`)) {
    throw new Error('مسیر ذخیره فایل به‌روزرسانی نامعتبر است.');
  }
  const tempPath = `${targetPath}.${Date.now()}.part`;

  try {
    await withFtpClient(
      { ...cfg, remoteDir: updateDir },
      async (client) => {
        await client.downloadTo(tempPath, manifest.fileName);
      },
      true
    );

    const stat = fs.statSync(tempPath);
    if (stat.size < 1024) {
      fs.unlinkSync(tempPath);
      throw new Error('حجم فایل دانلودشده غیرعادی و ناقص است.');
    }

    let sha256Verified = false;
    if (manifest.sha256) {
      const actualHash = await new Promise<string>((resolve, reject) => {
        const hash = crypto.createHash('sha256');
        const rs = fs.createReadStream(tempPath);
        rs.on('data', (chunk) => hash.update(chunk));
        rs.on('end', () => resolve(hash.digest('hex').toLowerCase()));
        rs.on('error', reject);
      });
      if (actualHash !== manifest.sha256) {
        fs.unlinkSync(tempPath);
        throw new Error('بررسی اصالت فایل دانلودشده (SHA-256) با مقدار مرجع مطابقت نداشت و فایل حذف شد.');
      }
      sha256Verified = true;
    }

    if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
    fs.renameSync(tempPath, targetPath);

    return {
      ok: true,
      version: manifest.version,
      fileName: manifest.fileName,
      savedPath: targetPath,
      bytes: stat.size,
      sha256Verified,
    };
  } catch (err) {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // ignore
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Cross-Process FTP Lock & In-App Background Scheduler
// ---------------------------------------------------------------------------
let autoSyncTimer: NodeJS.Timeout | null = null;
let autoSyncRunning = false;

const FTP_LOCK_STALE_MS = 180_000;

async function withCrossProcessFtpLock<T>(task: () => Promise<T>): Promise<T | null> {
  const storageDir = getStorageConfigInfo().dataDir;
  const lockPath = path.join(storageDir, 'taminnet-ftp.lock');
  let fd: number | null = null;

  const tryAcquire = (): number | null => {
    try {
      return fs.openSync(lockPath, 'wx');
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'EEXIST') {
        try {
          const stat = fs.statSync(lockPath);
          if (Date.now() - stat.mtimeMs > FTP_LOCK_STALE_MS) {
            fs.unlinkSync(lockPath);
            return fs.openSync(lockPath, 'wx');
          }
        } catch {
          // lock was released or still active
        }
        return null;
      }
      return null;
    }
  };

  fd = tryAcquire();
  if (fd === null) {
    return null; // Another PC or TaminNet-Sync.exe on server 16 is already running FTP sync right now
  }

  try {
    fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, startedAt: Date.now() }));
    return await task();
  } finally {
    try {
      fs.closeSync(fd);
    } catch {
      // ignore
    }
    try {
      if (fs.existsSync(lockPath)) fs.unlinkSync(lockPath);
    } catch {
      // ignore
    }
  }
}

export function startFtpAutoSyncScheduler(): void {
  if (autoSyncTimer) return;
  autoSyncTimer = setInterval(async () => {
    if (autoSyncRunning) return;
    try {
      db.syncFromDiskIfChanged();
      const { edition } = getAppEdition();
      if (edition === 'HQ' || edition === 'DEV') {
        ingestPendingSyncInbox();
      }

      const cfg = readStoredFtpConfig();
      if (!cfg.autoSyncEnabled || !cfg.host) return;
      const intervalMs = (cfg.autoSyncIntervalMinutes || 30) * 60_000;
      if (cfg.lastSyncAt && Date.now() - cfg.lastSyncAt < intervalMs) return;

      autoSyncRunning = true;
      await withCrossProcessFtpLock(async () => {
        db.syncFromDiskIfChanged();
        const freshCfg = readStoredFtpConfig();
        if (!freshCfg.autoSyncEnabled || !freshCfg.host) return;
        if (freshCfg.lastSyncAt && Date.now() - freshCfg.lastSyncAt < intervalMs) return;

        if (edition === 'BRANCH') {
          const currentMtime = db.getLastKnownMtime();
          if (freshCfg.lastDbMtimePushed > 0 && currentMtime <= freshCfg.lastDbMtimePushed) {
            return; // No local changes since last push
          }
          const firstBranch = db.prepare('SELECT id FROM branches ORDER BY id ASC LIMIT 1').get() as
            | { id: number }
            | undefined;
          if (firstBranch) {
            await pushBranchToFtp(firstBranch.id);
          }
        } else if (edition === 'HQ') {
          await pullBranchesFromFtp();
        }
      });
    } catch {
      // Errors are recorded in ftp_sync_config_json for user visibility without crashing server
    } finally {
      autoSyncRunning = false;
    }
  }, 60_000);
}

/**
 * Legacy headless single-shot sync worker (retained for compatibility alongside TaminNet-Sync.exe).
 */
export async function runHeadlessFtpSyncWorker(mode: 'branch' | 'hq'): Promise<void> {
  const ran = await withCrossProcessFtpLock(async () => {
    db.syncFromDiskIfChanged();
    const cfg = readStoredFtpConfig();
    if (!cfg.host) {
      throw new Error('تنظیمات اتصال به سرور FTP هنوز در دیتابیس ثبت نشده است.');
    }
    if (mode === 'branch') {
      const branches = db.prepare('SELECT id, branchCode, branchName FROM branches ORDER BY id ASC').all() as Array<{
        id: number;
        branchCode: string;
        branchName: string;
      }>;
      if (branches.length === 0) {
        throw new Error('هیچ شعبه‌ای در دیتابیس یافت نشد.');
      }
      for (const br of branches) {
        const res = await pushBranchToFtp(br.id);
        console.log(`[TaminNet Sync Worker] Uploaded ${res.fileName} (${res.bytes} bytes)`);
      }
    } else {
      const res = await pullBranchesFromFtp();
      console.log(
        `[TaminNet Sync Worker] Pulled ${res.filesProcessed} branch file(s), skipped native: ${res.skippedNativeFiles.length}, errors: ${res.errors.length}`
      );
    }
    return true;
  });

  if (ran === null) {
    console.log('[TaminNet Sync Worker] Another sync process is already running; skipping overlapping run safely.');
  }
}
