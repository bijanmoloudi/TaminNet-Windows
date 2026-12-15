import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { promisify } from 'util';
import initSqlJs, { type BindParams, type Database as SqlJsDatabase, type SqlValue } from 'sql.js';
import { decodeDatabaseBuffer, encryptDatabaseBuffer } from './dbCrypto';

const execFileAsync = promisify(execFile);
import {
  BRANDS_BY_CATEGORY,
  BRANDS_BY_SUBTYPE,
  DEFAULT_RACK_PRESETS,
  HARDWARE_PRESETS,
  MODELS_BY_GROUP,
} from '../src/constants/branchPresets';
import type { AppEdition, StorageConfigInfo, StorageMode } from '../src/types/taminnet';

const CURRENT_DIR =
  typeof __dirname !== 'undefined'
    ? __dirname
    : path.dirname(fileURLToPath(import.meta.url));

export const APP_VERSION = '1.6.0';

const dbWriteListeners: Array<() => void> = [];
export function registerDbWriteListener(listener: () => void): void {
  dbWriteListeners.push(listener);
}

const CONFIG_DIR = process.env.TAMINNET_CONFIG_DIR
  ? path.resolve(process.env.TAMINNET_CONFIG_DIR)
  : process.cwd();
const STORAGE_CONFIG_FILE = path.join(CONFIG_DIR, 'taminnet-storage.json');

const DEFAULT_DATA_DIR = process.env.TAMINNET_DEFAULT_DATA_DIR
  ? path.resolve(process.env.TAMINNET_DEFAULT_DATA_DIR)
  : process.env.TAMINNET_DATA_DIR
    ? path.resolve(process.env.TAMINNET_DATA_DIR)
    : path.resolve(process.cwd(), 'data');

interface StoredStorageFile {
  dataDir?: string;
  mode?: StorageMode;
  updatedAt?: number;
}

function isUncOrSharedPath(dirPath: string): boolean {
  const trimmed = dirPath.trim();
  return trimmed.startsWith('\\\\') || trimmed.startsWith('//');
}

function readStoredStorageConfig(): StoredStorageFile | null {
  try {
    if (!fs.existsSync(STORAGE_CONFIG_FILE)) return null;
    const raw = JSON.parse(fs.readFileSync(STORAGE_CONFIG_FILE, 'utf8')) as StoredStorageFile;
    if (raw && typeof raw.dataDir === 'string' && raw.dataDir.trim()) {
      return raw;
    }
  } catch {
    // ignore corrupted config file and fall back to default
  }
  return null;
}

function resolveInitialDataDir(): { dataDir: string; mode: StorageMode } {
  const forcedRaw = String(process.env.TAMINNET_FORCE_DATA_DIR || '').trim();
  if (forcedRaw) {
    const clean = validateStorageDirInput(forcedRaw);
    const mode: StorageMode = isUncOrSharedPath(clean) ? 'SHARED_SMB' : 'PORTABLE';
    return { dataDir: clean, mode };
  }
  const stored = readStoredStorageConfig();
  if (stored?.dataDir) {
    const clean = stored.dataDir.trim();
    const mode: StorageMode =
      stored.mode ||
      (isUncOrSharedPath(clean)
        ? 'SHARED_SMB'
        : process.env.TAMINNET_IS_PORTABLE === '1'
          ? 'PORTABLE'
          : 'APPDATA');
    return { dataDir: clean, mode };
  }
  const initialDir = process.env.TAMINNET_DATA_DIR
    ? path.resolve(process.env.TAMINNET_DATA_DIR)
    : DEFAULT_DATA_DIR;
  const mode: StorageMode = isUncOrSharedPath(initialDir)
    ? 'SHARED_SMB'
    : process.env.TAMINNET_IS_PORTABLE === '1'
      ? 'PORTABLE'
      : 'PORTABLE';
  return { dataDir: initialDir, mode };
}

const initialStorage = resolveInitialDataDir();
let configuredDataDir = initialStorage.dataDir;
let configuredStorageMode: StorageMode = initialStorage.mode;
let activeDataDir = initialStorage.dataDir;
let activeStorageMode: StorageMode = initialStorage.mode;
let sharedStorageBlocked = false;
let sharedStorageError = '';

function isSharedTarget(dirPath: string, mode: StorageMode): boolean {
  return mode === 'SHARED_SMB' || isUncOrSharedPath(dirPath);
}

export function extractUncParts(rawPath: string): { host: string; share: string; shareRoot: string } | null {
  const trimmed = String(rawPath || '').trim();
  if (!trimmed || /[\0\r\n;|&`$"'<>?*]/.test(trimmed) || trimmed.includes('..')) {
    return null;
  }
  const normalized = trimmed.replace(/\//g, '\\');
  const match = normalized.match(/^\\\\([A-Za-z0-9._-]{1,120})\\([^\\/:*?"<>|\r\n]{1,120})(?:\\.*)?$/);
  if (!match) return null;
  const host = match[1];
  const share = match[2];
  return {
    host,
    share,
    shareRoot: `\\\\${host}\\${share}`,
  };
}

function isLikelyAuthError(rawMessage: string): boolean {
  const lower = rawMessage.toLowerCase();
  return (
    lower.includes('eacces') ||
    lower.includes('eperm') ||
    lower.includes('access is denied') ||
    lower.includes('logon failure') ||
    lower.includes('unknown user') ||
    lower.includes('bad password') ||
    lower.includes('system error 5') ||
    lower.includes('system error 86') ||
    lower.includes('system error 1326') ||
    lower.includes('system error 1219')
  );
}

function translateStorageError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();
  if (lower.includes('1219') || lower.includes('multiple connections')) {
    return 'ویندوز هم‌اکنون با کاربری دیگری به این سرور متصل است (خطای 1219). پنجره‌های باز پوشه سرور را ببندید و دوباره تلاش کنید.';
  }
  if (lower.includes('1909') || lower.includes('locked out')) {
    return 'حساب کاربری Active Directory قفل شده است (خطای 1909). لطفاً از راهبر شبکه برای باز کردن حساب کمک بگیرید.';
  }
  if (lower.includes('1907') || lower.includes('must change')) {
    return 'رمز عبور حساب Active Directory باید قبل از ورود تغییر داده شود (خطای 1907).';
  }
  if (lower.includes('1330') || lower.includes('password has expired')) {
    return 'اعتبار رمز عبور حساب Active Directory منقضی شده است (خطای 1330).';
  }
  if (lower.includes('1331') || lower.includes('account currently disabled')) {
    return 'حساب کاربری Active Directory غیرفعال است (خطای 1331).';
  }
  if (
    lower.includes('1326') ||
    lower.includes('logon failure') ||
    lower.includes('system error 86') ||
    lower.includes('error 86') ||
    lower.includes('password is not correct')
  ) {
    return 'نام کاربری یا رمز عبور Active Directory صحیح نیست (فرمت پیشنهادی: DOMAIN\\username).';
  }
  if (
    lower.includes('eacces') ||
    lower.includes('eperm') ||
    lower.includes('access is denied') ||
    lower.includes('system error 5') ||
    lower.includes('error 5 ')
  ) {
    return 'دسترسی به پوشه اشتراکی سرور ۱۶ رد شد (خطای 5). عضویت کاربر در گروه مجاز Active Directory یا اتصال VPN را بررسی کنید.';
  }
  if (
    lower.includes('system error 67') ||
    lower.includes('network name cannot be found')
  ) {
    return 'نام پوشه اشتراکی روی سرور ۱۶ یافت نشد (خطای 67). نام Share و مسیر پوشه (مثلاً \\IT\\...) را بررسی کنید.';
  }
  if (
    lower.includes('enoent') ||
    lower.includes('system error 53') ||
    lower.includes('network path was not found')
  ) {
    return 'مسیر شبکه سرور ۱۶ در دسترس نیست (خطای 53). اتصال شبکه، پینگ سرور ۱۶ و وضعیت VPN را بررسی کنید.';
  }
  return raw || 'دسترسی به پوشه اشتراکی سرور ۱۶ برقرار نشد.';
}

function getActiveDbPath(): string {
  return path.join(activeDataDir, 'taminnet.db');
}

function getActiveLockPath(): string {
  return path.join(activeDataDir, 'taminnet.db.lock');
}

function ensureDirExists(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function verifyDirReadWrite(dirPath: string): void {
  ensureDirExists(dirPath);
  fs.accessSync(dirPath, fs.constants.R_OK | fs.constants.W_OK);
}

try {
  verifyDirReadWrite(activeDataDir);
  sharedStorageBlocked = false;
  sharedStorageError = '';
} catch (err) {
  if (isSharedTarget(activeDataDir, activeStorageMode)) {
    // CRITICAL: Never silently fall back to local data/ when a shared Server 16 SMB path
    // is configured — doing so risks split-brain edits on a local copy while VPN/AD auth is pending.
    sharedStorageBlocked = true;
    sharedStorageError = translateStorageError(err);
  } else {
    activeDataDir = DEFAULT_DATA_DIR;
    activeStorageMode = 'PORTABLE';
    configuredDataDir = DEFAULT_DATA_DIR;
    configuredStorageMode = 'PORTABLE';
    ensureDirExists(activeDataDir);
  }
}

export function isSharedStorageBlocked(): boolean {
  return sharedStorageBlocked;
}

export function checkActiveSharedStorageHealth(): { offline: boolean; error?: string } {
  if (!isSharedTarget(configuredDataDir, configuredStorageMode)) {
    return { offline: false };
  }
  try {
    verifyDirReadWrite(configuredDataDir);
    if (sharedStorageBlocked) {
      return { offline: true, error: sharedStorageError || 'اتصال مجدد به سرور ۱۶ آماده است.' };
    }
    return { offline: false };
  } catch (err) {
    sharedStorageBlocked = true;
    sharedStorageError = translateStorageError(err);
    return { offline: true, error: sharedStorageError };
  }
}

declare const __TAMINNET_BUILD_EDITION__: string | undefined;

export function getAppEdition(): { edition: AppEdition; locked: boolean } {
  const baked =
    typeof __TAMINNET_BUILD_EDITION__ === 'string'
      ? __TAMINNET_BUILD_EDITION__.trim().toUpperCase()
      : '';
  if (baked === 'BRANCH') return { edition: 'BRANCH', locked: true };
  if (baked === 'HQ') return { edition: 'HQ', locked: true };

  const raw = String(process.env.TAMINNET_EDITION || '').trim().toUpperCase();
  const locked = process.env.TAMINNET_EDITION_LOCKED === '1';
  if (raw === 'BRANCH') return { edition: 'BRANCH', locked: true };
  if (raw === 'HQ') return { edition: 'HQ', locked };
  return { edition: 'DEV', locked: false };
}

export function getEditionExampleUncPath(): string {
  return getAppEdition().edition === 'HQ'
    ? '\\\\172.31.0.16\\IT\\TaminNet-HQ-Data'
    : '\\\\172.31.11.16\\IT\\TaminNet-Data';
}

export function validateStorageDirInput(rawPath: string): string {
  const trimmed = String(rawPath || '').trim();
  if (!trimmed) {
    throw new Error('مسیر پوشه ذخیره‌سازی نمی‌تواند خالی باشد.');
  }
  if (/[\0\r\n<>|"?*]/.test(trimmed)) {
    throw new Error('مسیر واردشده دارای کاراکترهای غیرمجاز است.');
  }
  if (trimmed.includes('..')) {
    throw new Error('استفاده از مسیر نسبی (..) در آدرس ذخیره‌سازی مجاز نیست.');
  }
  // Allow Windows UNC paths (\\server\share\...), Windows drive paths (D:\...), or POSIX absolute paths (/...)
  const isUnc = /^\\\\[^\\]+\\[^\\]+/.test(trimmed) || /^\/\/[^/]+\/[^/]+/.test(trimmed);
  const isWinDrive = /^[A-Za-z]:[\\/]/.test(trimmed);
  const isPosixAbs = trimmed.startsWith('/') && !trimmed.startsWith('//');
  if (!isUnc && !isWinDrive && !isPosixAbs) {
    throw new Error(`لطفاً مسیر کامل پوشه را وارد کنید (مثلاً ${getEditionExampleUncPath()} یا D:\\TaminNet\\data).`);
  }
  return isUnc ? trimmed.replace(/[\\/]+$/, '') : path.resolve(trimmed);
}

export function probeStorageDirectory(rawPath: string): {
  valid: boolean;
  normalizedPath: string;
  writable: boolean;
  hasExistingDb: boolean;
  isShared: boolean;
  needsAuth?: boolean;
  serverHost?: string;
  error?: string;
} {
  let normalized = '';
  const uncParts = extractUncParts(String(rawPath || ''));
  try {
    normalized = validateStorageDirInput(rawPath);
    ensureDirExists(normalized);
    const probeFile = path.join(normalized, `.taminnet-probe-${process.pid}-${Date.now()}.tmp`);
    fs.writeFileSync(probeFile, 'ok', 'utf8');
    fs.unlinkSync(probeFile);
    const hasExistingDb = fs.existsSync(path.join(normalized, 'taminnet.db'));
    return {
      valid: true,
      normalizedPath: normalized,
      writable: true,
      hasExistingDb,
      isShared: isUncOrSharedPath(normalized),
      serverHost: uncParts?.host,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    const isShared = isUncOrSharedPath(String(rawPath || ''));
    return {
      valid: false,
      normalizedPath: normalized || String(rawPath || '').trim(),
      writable: false,
      hasExistingDb: false,
      isShared,
      needsAuth: isShared && (isLikelyAuthError(rawMsg) || Boolean(uncParts)),
      serverHost: uncParts?.host,
      error: isShared ? translateStorageError(err) : rawMsg || 'دسترسی خواندن و نوشتن در این پوشه برقرار نشد.',
    };
  }
}

function sleepSync(ms: number): void {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // short spin wait for atomic file lock contention (typically < 30ms)
  }
}

function normalizeParams(params: unknown[]): SqlValue[] {
  return params.map((p) => {
    if (p === undefined || p === null) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    if (typeof p === 'number' || typeof p === 'string' || p instanceof Uint8Array) return p;
    return String(p);
  });
}

class SqlJsAdapter {
  private sqlModule: Awaited<ReturnType<typeof initSqlJs>> | null = null;
  private raw: SqlJsDatabase | null = null;
  private txDepth = 0;
  private lockHeld = false;
  private lastKnownMtimeMs = 0;
  private lastStatCheckAt = 0;

  private ensureRaw(): SqlJsDatabase {
    if (!this.raw) {
      throw new Error('Database has not been initialized. Call await initDatabase() first.');
    }
    return this.raw;
  }

  private async ensureSqlModule(): Promise<Awaited<ReturnType<typeof initSqlJs>>> {
    if (this.sqlModule) return this.sqlModule;
    const wasmCandidates = [
      path.join(CURRENT_DIR, 'sql-wasm.wasm'),
      path.resolve(process.cwd(), 'dist-server', 'sql-wasm.wasm'),
      path.resolve(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
      path.resolve(CURRENT_DIR, '..', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
    ];
    const foundWasm = wasmCandidates.find((p) => fs.existsSync(p));
    let wasmBinary: ArrayBuffer | undefined;
    if (foundWasm) {
      const buf = fs.readFileSync(foundWasm);
      wasmBinary = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    }
    this.sqlModule = await initSqlJs(wasmBinary ? { wasmBinary } : undefined);
    return this.sqlModule;
  }

  private loadedFromLegacyPlain = false;

  private loadFromDiskSync(): void {
    if (!this.sqlModule) {
      throw new Error('SQL.js module not loaded.');
    }
    const dbPath = getActiveDbPath();
    if (this.raw) {
      try {
        this.raw.close();
      } catch {
        // ignore close error
      }
    }
    if (fs.existsSync(dbPath)) {
      const fileData = fs.readFileSync(dbPath);
      const stat = fs.statSync(dbPath);
      try {
        const { sqliteBytes, wasLegacyPlain } = decodeDatabaseBuffer(fileData);
        this.raw = new this.sqlModule.Database(sqliteBytes);
        this.loadedFromLegacyPlain = wasLegacyPlain;
        this.lastKnownMtimeMs = stat.mtimeMs;
      } catch (primaryErr) {
        const bakPath = `${dbPath}.bak`;
        if (fs.existsSync(bakPath)) {
          try {
            const bakData = fs.readFileSync(bakPath);
            const { sqliteBytes, wasLegacyPlain } = decodeDatabaseBuffer(bakData);
            this.raw = new this.sqlModule.Database(sqliteBytes);
            this.loadedFromLegacyPlain = wasLegacyPlain;
            try {
              fs.copyFileSync(bakPath, dbPath);
            } catch {
              // Best-effort heal
            }
            this.lastKnownMtimeMs = fs.statSync(dbPath).mtimeMs;
          } catch {
            throw primaryErr;
          }
        } else {
          throw primaryErr;
        }
      }
    } else {
      this.raw = new this.sqlModule.Database();
      this.loadedFromLegacyPlain = false;
      this.lastKnownMtimeMs = 0;
    }
    this.raw.run('PRAGMA foreign_keys = ON;');
    this.lastStatCheckAt = Date.now();
  }

  needsProtectionUpgrade(): boolean {
    return this.loadedFromLegacyPlain;
  }

  async open(): Promise<void> {
    if (this.raw) return;
    await this.ensureSqlModule();
    ensureDirExists(activeDataDir);
    this.loadFromDiskSync();
  }

  async reopenAtCurrentPath(): Promise<void> {
    await this.ensureSqlModule();
    ensureDirExists(activeDataDir);
    this.loadFromDiskSync();
  }

  getLastKnownMtime(): number {
    return Math.round(this.lastKnownMtimeMs);
  }

  /**
   * Checks if another colleague on the shared folder modified taminnet.db and reloads safely.
   */
  syncFromDiskIfChanged(force = false): boolean {
    if (!this.raw || !this.sqlModule || this.txDepth > 0 || this.lockHeld) return false;
    const now = Date.now();
    if (!force && now - this.lastStatCheckAt < 1500) return false;
    this.lastStatCheckAt = now;
    try {
      const dbPath = getActiveDbPath();
      if (!fs.existsSync(dbPath)) return false;
      const stat = fs.statSync(dbPath);
      if (stat.mtimeMs > this.lastKnownMtimeMs + 1) {
        this.loadFromDiskSync();
        return true;
      }
    } catch {
      // Transient SMB hiccup — keep current in-memory copy
    }
    return false;
  }

  /**
   * Acquires an exclusive atomic file lock (taminnet.db.lock) to guarantee safe concurrent
   * writes across multiple IT experts sharing a Windows SMB folder (e.g. \\172.31.x.16\...).
   */
  private withFileLock<T>(fn: () => T): T {
    if (this.lockHeld) {
      return fn();
    }
    const lockPath = getActiveLockPath();
    const maxWaitMs = 6000;
    const staleLockMs = 20_000;
    const deadline = Date.now() + maxWaitMs;
    let fd: number | null = null;

    while (fd === null) {
      try {
        fd = fs.openSync(lockPath, 'wx');
        const payload = JSON.stringify({ host: os.hostname(), pid: process.pid, ts: Date.now() });
        fs.writeFileSync(fd, payload, 'utf8');
        fs.closeSync(fd);
        break;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code !== 'EEXIST') {
          // If filesystem cannot create lock file (e.g., read-only), surface clear error
          throw new Error('عدم امکان قفل‌گذاری روی پوشه دیتابیس. دسترسی نوشتن در پوشه اشتراکی را بررسی کنید.');
        }
        // Check stale lock (e.g. colleague's PC lost power mid-save)
        try {
          const stat = fs.statSync(lockPath);
          if (Date.now() - stat.mtimeMs > staleLockMs) {
            fs.unlinkSync(lockPath);
            continue;
          }
        } catch {
          // Lock disappeared in the meantime; retry immediately
          continue;
        }
        if (Date.now() >= deadline) {
          throw new Error('کاربر دیگری در همین لحظه در حال ذخیره اطلاعات است. لطفاً چند ثانیه بعد مجدداً تلاش کنید.');
        }
        sleepSync(25 + Math.floor(Math.random() * 35));
      }
    }

    this.lockHeld = true;
    try {
      // Reload latest file from shared folder BEFORE mutating so we never overwrite a colleague's save
      const dbPath = getActiveDbPath();
      if (this.sqlModule && fs.existsSync(dbPath)) {
        try {
          const stat = fs.statSync(dbPath);
          if (stat.mtimeMs > this.lastKnownMtimeMs + 1) {
            this.loadFromDiskSync();
          }
        } catch {
          // ignore transient stat read
        }
      }
      return fn();
    } finally {
      this.lockHeld = false;
      try {
        if (fs.existsSync(lockPath)) {
          fs.unlinkSync(lockPath);
        }
      } catch {
        // ignore lock cleanup error
      }
    }
  }

  private persistUnlocked(): void {
    const raw = this.ensureRaw();
    const dbPath = getActiveDbPath();
    const bakPath = `${dbPath}.bak`;
    const plainBytes = Buffer.from(raw.export());
    const protectedData = encryptDatabaseBuffer(plainBytes);
    const tmpPath = `${dbPath}.${process.pid}.${Date.now()}.tmp`;
    try {
      const fd = fs.openSync(tmpPath, 'w');
      try {
        fs.writeFileSync(fd, protectedData);
        try {
          fs.fsyncSync(fd);
        } catch {
          // Some SMB shares do not support fsync; atomic rename still protects integrity
        }
      } finally {
        fs.closeSync(fd);
      }

      // Maintain a rolling last-known-good encrypted backup alongside taminnet.db
      // Never copy a legacy unencrypted file into .bak during first-time protection upgrade
      if (fs.existsSync(dbPath) && !this.loadedFromLegacyPlain) {
        try {
          fs.copyFileSync(dbPath, bakPath);
        } catch {
          // Best-effort rolling backup; never fail primary save
        }
      }

      fs.renameSync(tmpPath, dbPath);
      this.loadedFromLegacyPlain = false;
    } catch {
      try {
        fs.writeFileSync(dbPath, protectedData);
        this.loadedFromLegacyPlain = false;
      } finally {
        try {
          if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
        } catch {
          // ignore
        }
      }
    }
    try {
      this.lastKnownMtimeMs = fs.statSync(dbPath).mtimeMs;
      this.lastStatCheckAt = Date.now();
    } catch {
      this.lastKnownMtimeMs = Date.now();
    }
    for (const listener of dbWriteListeners) {
      try {
        listener();
      } catch {
        // non-fatal listener error
      }
    }
  }

  persist(): void {
    this.withFileLock(() => {
      this.persistUnlocked();
    });
  }

  exec(sql: string): void {
    const execute = () => {
      const raw = this.ensureRaw();
      raw.exec(sql);
      if (this.txDepth === 0) {
        this.persistUnlocked();
      }
    };
    if (this.txDepth === 0) {
      this.withFileLock(execute);
    } else {
      execute();
    }
  }

  prepare(sql: string) {
    const self = this;
    return {
      get(...params: unknown[]): unknown {
        self.syncFromDiskIfChanged();
        const raw = self.ensureRaw();
        const stmt = raw.prepare(sql);
        try {
          if (params.length > 0) stmt.bind(normalizeParams(params) as BindParams);
          if (!stmt.step()) return undefined;
          return stmt.getAsObject();
        } finally {
          stmt.free();
        }
      },
      all(...params: unknown[]): unknown[] {
        self.syncFromDiskIfChanged();
        const raw = self.ensureRaw();
        const stmt = raw.prepare(sql);
        const rows: unknown[] = [];
        try {
          if (params.length > 0) stmt.bind(normalizeParams(params) as BindParams);
          while (stmt.step()) {
            rows.push(stmt.getAsObject());
          }
          return rows;
        } finally {
          stmt.free();
        }
      },
      run(...params: unknown[]): { lastInsertRowid: number; changes: number } {
        const executeRun = () => {
          const raw = self.ensureRaw();
          const stmt = raw.prepare(sql);
          try {
            if (params.length > 0) stmt.bind(normalizeParams(params) as BindParams);
            stmt.step();
          } finally {
            stmt.free();
          }
          const metaStmt = raw.prepare('SELECT last_insert_rowid() AS id, changes() AS c');
          let lastInsertRowid = 0;
          let changes = 0;
          try {
            if (metaStmt.step()) {
              const row = metaStmt.getAsObject() as { id?: number; c?: number };
              lastInsertRowid = Number(row.id ?? 0);
              changes = Number(row.c ?? 0);
            }
          } finally {
            metaStmt.free();
          }
          if (self.txDepth === 0) {
            self.persistUnlocked();
          }
          return { lastInsertRowid, changes };
        };

        if (self.txDepth === 0) {
          return self.withFileLock(executeRun);
        }
        return executeRun();
      },
    };
  }

  transaction<T>(fn: () => T): () => T {
    return () => {
      const runTx = () => {
        const raw = this.ensureRaw();
        const isOuter = this.txDepth === 0;
        if (isOuter) raw.run('BEGIN TRANSACTION;');
        this.txDepth++;
        try {
          const result = fn();
          this.txDepth--;
          if (isOuter) {
            raw.run('COMMIT;');
            this.persistUnlocked();
          }
          return result;
        } catch (err) {
          this.txDepth--;
          if (isOuter) {
            try {
              raw.run('ROLLBACK;');
            } catch {
              // ignore rollback error
            }
          }
          throw err;
        }
      };

      if (this.txDepth === 0) {
        return this.withFileLock(runTx);
      }
      return runTx();
    };
  }
}

export const db = new SqlJsAdapter();

export function getStorageConfigInfo(): StorageConfigInfo {
  const { edition, locked } = getAppEdition();
  const dbPath = getActiveDbPath();
  const uncParts = extractUncParts(configuredDataDir);
  let branchCount = 0;
  let hasExistingDb = false;
  if (!sharedStorageBlocked) {
    try {
      hasExistingDb = fs.existsSync(dbPath);
    } catch {
      hasExistingDb = false;
    }
    try {
      const row = db.prepare('SELECT COUNT(*) as c FROM branches').get() as { c?: number } | undefined;
      branchCount = Number(row?.c ?? 0);
    } catch {
      branchCount = 0;
    }
  }
  return {
    dataDir: activeDataDir,
    dbPath,
    configFilePath: STORAGE_CONFIG_FILE,
    mode: activeStorageMode,
    isPortable: process.env.TAMINNET_IS_PORTABLE === '1' || activeStorageMode === 'PORTABLE',
    isShared: isSharedTarget(configuredDataDir, configuredStorageMode),
    hasExistingDb,
    branchCount,
    lastDbMtime: sharedStorageBlocked ? 0 : db.getLastKnownMtime(),
    edition,
    editionLocked: locked,
    portableDefaultDir: DEFAULT_DATA_DIR,
    configuredDataDir,
    sharedOffline: sharedStorageBlocked,
    sharedError: sharedStorageBlocked ? sharedStorageError : undefined,
    sharedServerHost: uncParts?.host,
    platform: process.platform,
  };
}

export async function reconnectConfiguredStorage(): Promise<StorageConfigInfo> {
  const probe = probeStorageDirectory(configuredDataDir);
  if (!probe.valid || !probe.writable) {
    sharedStorageBlocked = isSharedTarget(configuredDataDir, configuredStorageMode);
    sharedStorageError = probe.error || 'دسترسی به پوشه اشتراکی سرور ۱۶ هنوز برقرار نیست.';
    throw new Error(sharedStorageError);
  }
  activeDataDir = probe.normalizedPath;
  activeStorageMode = configuredStorageMode;
  sharedStorageBlocked = false;
  sharedStorageError = '';
  await db.reopenAtCurrentPath();
  await initDatabase();
  return getStorageConfigInfo();
}

export async function authenticateSmbShare(params: {
  targetPath?: string;
  username: string;
  password: string;
  rememberInWindows?: boolean;
}): Promise<{
  ok: boolean;
  message: string;
  reconnected: boolean;
  rememberedInWindows: boolean;
  probe: {
    valid: boolean;
    normalizedPath: string;
    writable: boolean;
    hasExistingDb: boolean;
    isShared: boolean;
  };
  storage: StorageConfigInfo;
}> {
  const rawTarget = String(params.targetPath || configuredDataDir || '').trim();
  const targetDir = validateStorageDirInput(rawTarget);
  const unc = extractUncParts(targetDir);
  if (!unc) {
    throw new Error(`مسیر شبکه معتبر نیست. مسیر باید به شکل ${getEditionExampleUncPath()} وارد شود.`);
  }

  const username = String(params.username || '').trim();
  const password = String(params.password ?? '');
  if (!username || username.length > 128 || /^[/\\]|[\0\r\n"\s]/.test(username)) {
    throw new Error('نام کاربری Active Directory نامعتبر است (بدون فاصله؛ مثلاً DOMAIN\\username یا username).');
  }
  if (!password || password.length > 256 || /[\0\r\n]/.test(password)) {
    throw new Error('رمز عبور وارد نشده یا شامل کاراکتر نامعتبر است.');
  }

  if (process.platform !== 'win32') {
    throw new Error('تنظیم دسترسی مستقیم SMB ویندوز فقط در نسخه دسکتاپ ویندوز پشتیبانی می‌شود.');
  }

  let rememberedInWindows = false;
  if (params.rememberInWindows) {
    try {
      await execFileAsync(
        'cmdkey',
        [`/add:${unc.host}`, `/user:${username}`, `/pass:${password}`],
        { shell: false, windowsHide: true, timeout: 10_000 }
      );
      rememberedInWindows = true;
    } catch {
      // Non-fatal: still proceed to establish live SMB session via net use
      rememberedInWindows = false;
    }
  }

  const ipcTarget = `\\\\${unc.host}\\IPC$`;

  // Standard Windows `net use` argument order: net use \\server\share <password> /user:<user> /persistent:no
  const runNetUseTarget = async (target: string) => {
    await execFileAsync(
      'net',
      ['use', target, password, `/user:${username}`, '/persistent:no'],
      { shell: false, windowsHide: true, timeout: 15_000 }
    );
  };

  const clearHostConnections = async () => {
    const targets = new Set<string>([unc.shareRoot, ipcTarget]);
    try {
      const { stdout } = await execFileAsync('net', ['use'], {
        shell: false,
        windowsHide: true,
        timeout: 6_000,
      });
      const hostPrefix = `\\\\${unc.host.toLowerCase()}\\`;
      const matches = String(stdout || '').match(/\\\\[^\s]+\\[^\s]+/g) || [];
      for (const m of matches) {
        if (m.toLowerCase().startsWith(hostPrefix)) {
          targets.add(m);
        }
      }
    } catch {
      // Ignore listing failure and still delete known targets
    }
    for (const t of targets) {
      await execFileAsync('net', ['use', t, '/delete', '/y'], {
        shell: false,
        windowsHide: true,
        timeout: 6_000,
      }).catch(() => {});
    }
  };

  const extractNetOutput = (err: unknown): string => {
    const errObj = err as { stderr?: string; stdout?: string };
    // Never read err.message from execFile because Node includes the command arguments (including password)
    return `${errObj?.stderr || ''} ${errObj?.stdout || ''}`.trim();
  };

  const toSafeSmbAuthError = (err: unknown): string => {
    const outputOnly = extractNetOutput(err);
    const translated = translateStorageError(new Error(outputOnly));
    if (translated && translated !== outputOnly) {
      return translated;
    }
    return 'احراز هویت به سرور ۱۶ ناموفق بود. نام کاربری و رمز عبور Active Directory و اتصال شبکه را بررسی کنید.';
  };

  const connectWithRetry = async (target: string) => {
    try {
      await runNetUseTarget(target);
    } catch (err) {
      const outputOnly = extractNetOutput(err);
      // Error 1219: existing conflicting SMB session on the same host (very common after VPN toggle)
      if (outputOnly.includes('1219') || outputOnly.toLowerCase().includes('multiple connections')) {
        await clearHostConnections();
        await runNetUseTarget(target);
      } else {
        throw err;
      }
    }
  };

  try {
    await connectWithRetry(unc.shareRoot);
  } catch (err) {
    const outputOnly = extractNetOutput(err);
    const isShareNameOrPathErr =
      outputOnly.includes('67') ||
      outputOnly.includes('53') ||
      outputOnly.toLowerCase().includes('network name cannot be found');
    if (isShareNameOrPathErr) {
      try {
        // Fallback: authenticate IPC$ on the host, then let probeStorageDirectory verify the exact subfolder
        await connectWithRetry(ipcTarget);
      } catch (ipcErr) {
        throw new Error(toSafeSmbAuthError(ipcErr));
      }
    } else {
      throw new Error(toSafeSmbAuthError(err));
    }
  }

  const probe = probeStorageDirectory(targetDir);
  if (!probe.valid || !probe.writable) {
    throw new Error(
      probe.error ||
        'احراز هویت به سرور انجام شد اما این کاربر در گروه مجاز Active Directory برای خواندن و نوشتن این پوشه عضو نیست.'
    );
  }

  let reconnected = false;
  const normalizedConfigured = configuredDataDir.replace(/[\\/]+$/, '').toLowerCase();
  const normalizedTarget = probe.normalizedPath.replace(/[\\/]+$/, '').toLowerCase();
  if (sharedStorageBlocked && normalizedConfigured === normalizedTarget) {
    activeDataDir = probe.normalizedPath;
    activeStorageMode = configuredStorageMode;
    sharedStorageBlocked = false;
    sharedStorageError = '';
    await db.reopenAtCurrentPath();
    await initDatabase();
    reconnected = true;
  }

  return {
    ok: true,
    message: rememberedInWindows
      ? 'احراز هویت شبکه انجام شد و اطلاعات ورود در Windows Credential Manager ذخیره گردید.'
      : 'احراز هویت شبکه با موفقیت انجام شد و دسترسی به پوشه سرور ۱۶ برقرار گردید.',
    reconnected,
    rememberedInWindows,
    probe: {
      valid: probe.valid,
      normalizedPath: probe.normalizedPath,
      writable: probe.writable,
      hasExistingDb: probe.hasExistingDb,
      isShared: probe.isShared,
    },
    storage: getStorageConfigInfo(),
  };
}

export async function switchStorageDirectory(
  targetDirRaw: string,
  options?: { mode?: StorageMode; copyCurrentIfMissing?: boolean }
): Promise<StorageConfigInfo> {
  const probe = probeStorageDirectory(targetDirRaw);
  if (!probe.valid || !probe.writable) {
    throw new Error(probe.error || 'مسیر انتخاب‌شده قابل نوشتن نیست.');
  }
  const nextDir = probe.normalizedPath;
  const prevDbPath = getActiveDbPath();
  const nextDbPath = path.join(nextDir, 'taminnet.db');

  if (
    !sharedStorageBlocked &&
    options?.copyCurrentIfMissing &&
    !fs.existsSync(nextDbPath) &&
    fs.existsSync(prevDbPath) &&
    path.resolve(prevDbPath) !== path.resolve(nextDbPath)
  ) {
    fs.copyFileSync(prevDbPath, nextDbPath);
  }

  const nextMode: StorageMode =
    options?.mode || (isUncOrSharedPath(nextDir) ? 'SHARED_SMB' : 'PORTABLE');

  configuredDataDir = nextDir;
  configuredStorageMode = nextMode;
  activeDataDir = nextDir;
  activeStorageMode = nextMode;
  sharedStorageBlocked = false;
  sharedStorageError = '';

  try {
    ensureDirExists(CONFIG_DIR);
    fs.writeFileSync(
      STORAGE_CONFIG_FILE,
      JSON.stringify({ dataDir: nextDir, mode: nextMode, updatedAt: Date.now() }, null, 2),
      'utf8'
    );
  } catch {
    // Non-fatal if config dir is read-only
  }

  await db.reopenAtCurrentPath();
  await initDatabase();
  return getStorageConfigInfo();
}

export const STANDARD_LOCATIONS: Array<{
  name: string;
  floor: string;
  building: string;
  isStorage: number;
  locationType: 'PERSONNEL' | 'TECHNICAL' | 'STORAGE';
}> = [
  { name: 'ریاست شعبه', floor: 'همکف', building: 'ساختمان مرکزی', isStorage: 0, locationType: 'PERSONNEL' },
  { name: 'معاونت شعبه', floor: 'همکف', building: 'ساختمان مرکزی', isStorage: 0, locationType: 'PERSONNEL' },
  { name: 'فناوری اطلاعات', floor: 'همکف', building: 'ساختمان مرکزی', isStorage: 0, locationType: 'PERSONNEL' },
  { name: 'اتاق سرور', floor: 'همکف', building: 'ساختمان مرکزی', isStorage: 0, locationType: 'TECHNICAL' },
  { name: 'وصول حق بیمه', floor: 'همکف', building: 'ساختمان مرکزی', isStorage: 0, locationType: 'PERSONNEL' },
  { name: 'نام‌نویسی و حساب‌های انفرادی', floor: 'همکف', building: 'ساختمان مرکزی', isStorage: 0, locationType: 'PERSONNEL' },
  { name: 'امور فنی بیمه‌شدگان', floor: 'همکف', building: 'ساختمان مرکزی', isStorage: 0, locationType: 'PERSONNEL' },
  { name: 'مستمری‌ها', floor: 'همکف', building: 'ساختمان مرکزی', isStorage: 0, locationType: 'PERSONNEL' },
  { name: 'اجرائیات', floor: 'همکف', building: 'ساختمان مرکزی', isStorage: 0, locationType: 'PERSONNEL' },
  { name: 'بازرسی کارگاه‌ها', floor: 'همکف', building: 'ساختمان مرکزی', isStorage: 0, locationType: 'PERSONNEL' },
  { name: 'مالی و حسابداری', floor: 'همکف', building: 'ساختمان مرکزی', isStorage: 0, locationType: 'PERSONNEL' },
  { name: 'اداری و دبیرخانه', floor: 'همکف', building: 'ساختمان مرکزی', isStorage: 0, locationType: 'PERSONNEL' },
  { name: 'بایگانی و اسناد', floor: 'همکف', building: 'ساختمان مرکزی', isStorage: 0, locationType: 'PERSONNEL' },
  { name: 'اتاق برق', floor: 'همکف', building: 'ساختمان مرکزی', isStorage: 0, locationType: 'TECHNICAL' },
  { name: 'انبار فناوری اطلاعات', floor: 'همکف', building: 'ساختمان مرکزی', isStorage: 1, locationType: 'STORAGE' },
  { name: 'انبار راکد و اسقاط', floor: 'همکف', building: 'ساختمان مرکزی', isStorage: 1, locationType: 'STORAGE' },
];

export const DEFAULT_PATCH_PANELS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

function buildDefaultConfigOptions(): Array<{ category: string; itemGroup: string; optionValue: string }> {
  const out: Array<{ category: string; itemGroup: string; optionValue: string }> = [];
  const seen = new Set<string>();
  const add = (category: string, itemGroup: string, optionValue: string) => {
    const key = `${category}|${itemGroup}|${optionValue.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ category, itemGroup, optionValue });
  };

  // BRAND by category
  for (const [cat, brands] of Object.entries(BRANDS_BY_CATEGORY)) {
    for (const b of brands) {
      if (b === 'Other') continue;
      add('BRAND', cat, b);
    }
  }
  // BRAND by subtype (Computer ThinClient/AIO & all 8 Network subtypes)
  for (const [subKey, brands] of Object.entries(BRANDS_BY_SUBTYPE)) {
    for (const b of brands) {
      if (b === 'Other') continue;
      add('BRAND', subKey, b);
    }
  }
  // MODEL by category|brand or subtype|brand (+ cartridge)
  for (const [groupKey, models] of Object.entries(MODELS_BY_GROUP)) {
    for (const m of models) {
      add('MODEL', groupKey, m);
    }
  }
  // HARDWARE presets
  for (const [hwGroup, values] of Object.entries(HARDWARE_PRESETS)) {
    for (const v of values) {
      add('HARDWARE', hwGroup, v);
    }
  }

  // JOB_ROLE (22 exact organizational roles aligned with the 13 standard unit categories)
  const jobRoles: Array<[string, string]> = [
    ['مدیریت و سرپرستی', 'رئیس شعبه'],
    ['مدیریت و سرپرستی', 'معاون شعبه'],
    ['فناوری اطلاعات', 'مسئول واحد فناوری اطلاعات'],
    ['فناوری اطلاعات', 'کارشناس فناوری اطلاعات'],
    ['اداری و دبیرخانه', 'مسئول واحد اداری'],
    ['اداری و دبیرخانه', 'کارشناس اداری'],
    ['مالی و حسابداری', 'مسئول واحد مالی'],
    ['مالی و حسابداری', 'کارشناس مالی'],
    ['اجرائیات', 'مسئول واحد اجرائیات'],
    ['اجرائیات', 'کارشناس اجرائیات'],
    ['وصول حق بیمه', 'مسئول واحد وصول حق بیمه'],
    ['وصول حق بیمه', 'کارشناس وصول حق بیمه'],
    ['وصول حق بیمه', 'مسئول مطالبات'],
    ['امور فنی بیمه‌شدگان', 'مسئول واحد فنی بیمه‌شدگان'],
    ['امور فنی بیمه‌شدگان', 'کارشناس فنی بیمه‌شدگان'],
    ['امور فنی بیمه‌شدگان', 'مسئول تعهدات بیمه‌ای'],
    ['مستمری ها', 'مسئول واحد مستمری'],
    ['مستمری ها', 'کارشناس مستمری'],
    ['نام‌نویسی و حساب‌های انفرادی', 'مسئول واحد نام‌نویسی'],
    ['نام‌نویسی و حساب‌های انفرادی', 'کارشناس نام‌نویسی'],
    ['بازرسی کارگاهی', 'مسئول واحد بازرسی'],
    ['بازرسی کارگاهی', 'کارشناس بازرسی'],
  ];
  for (const [grp, title] of jobRoles) add('JOB_ROLE', grp, title);

  // RACK (v1.6 standard racks)
  for (const r of DEFAULT_RACK_PRESETS) {
    add('RACK', 'ALL', r);
  }

  // REPAIR_TYPE (v1.6 — strictly fault repairs, separate from periodic service)
  for (const r of ['سخت‌افزاری', 'نرم‌افزاری', 'شبکه', 'تعویض قطعه / کارتریج']) {
    add('REPAIR_TYPE', 'ALL', r);
  }

  // REPAIR_VENDOR (v1.2)
  for (const r of [
    'واحد IT شعبه',
    'واحد IT اداره کل استان',
    'پیمانکار سخت‌افزار طرف قرارداد',
    'شرکت خدمات ماشین‌های اداری',
    'سایر',
  ]) {
    add('REPAIR_VENDOR', 'ALL', r);
  }

  // TRANSFER_REASON (v1.2+)
  for (const r of [
    'تخصیص به همکار',
    'جابجایی بین واحدها',
    'عودت به انبار فناوری اطلاعات',
    'جایگزینی تجهیز معیوب',
    'ارسال جهت اسقاط',
  ]) {
    add('TRANSFER_REASON', 'ALL', r);
  }

  // CONSUMABLE_CAT (strictly 3 defaults)
  for (const r of ['ماوس', 'کیبورد', 'کارتریج']) {
    add('CONSUMABLE_CAT', 'ALL', r);
  }

  // CONSUMABLE_UNIT (v1.2)
  for (const r of ['عدد', 'بسته', 'کارتریج']) {
    add('CONSUMABLE_UNIT', 'ALL', r);
  }

  return out;
}

export const DEFAULT_CONFIG_OPTIONS = buildDefaultConfigOptions();

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

export function backupDatabaseBeforeUpgrade(tag: string): string | null {
  try {
    const dbPath = getActiveDbPath();
    if (!fs.existsSync(dbPath)) return null;
    const stat = fs.statSync(dbPath);
    if (stat.size < 4096) return null;
    const backupsDir = path.join(activeDataDir, 'backups');
    ensureDirExists(backupsDir);
    const safeTag = tag.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 48);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const dest = path.join(backupsDir, `pre-upgrade-${safeTag}-${stamp}.db`);
    fs.copyFileSync(dbPath, dest);
    // Prune older automatic pre-upgrade backups (keep latest 10)
    const files = fs
      .readdirSync(backupsDir)
      .filter((f) => f.startsWith('pre-upgrade-') && f.endsWith('.db'))
      .map((f) => ({ name: f, full: path.join(backupsDir, f), mtime: fs.statSync(path.join(backupsDir, f)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime);
    for (const stale of files.slice(10)) {
      try {
        fs.unlinkSync(stale.full);
      } catch {
        // ignore prune error
      }
    }
    return dest;
  } catch {
    return null;
  }
}

export async function initDatabase(): Promise<void> {
  await db.open();
  if (db.needsProtectionUpgrade()) {
    db.persist();
  }
  try {
    const hasMeta = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='app_meta'")
      .get() as { name?: string } | undefined;
    if (hasMeta?.name) {
      const prevVer = (
        db.prepare("SELECT value FROM app_meta WHERE key = 'app_schema_version'").get() as { value?: string } | undefined
      )?.value;
      if (prevVer && prevVer !== APP_VERSION) {
        backupDatabaseBeforeUpgrade(`${prevVer}-to-${APP_VERSION}`);
      } else if (!prevVer) {
        const hasBranches = db
          .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='branches'")
          .get() as { name?: string } | undefined;
        if (hasBranches?.name) {
          const count = Number(
            (db.prepare('SELECT COUNT(*) as c FROM branches').get() as { c?: number } | undefined)?.c ?? 0
          );
          if (count > 0) {
            backupDatabaseBeforeUpgrade(`legacy-to-${APP_VERSION}`);
          }
        }
      }
    }
  } catch {
    // Non-fatal pre-upgrade check
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS branches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branchCode TEXT NOT NULL DEFAULT '',
      branchName TEXT NOT NULL,
      province TEXT NOT NULL DEFAULT 'یزد',
      city TEXT NOT NULL DEFAULT '',
      orgTitle TEXT NOT NULL DEFAULT 'سازمان تأمین اجتماعی',
      itOfficerName TEXT NOT NULL DEFAULT '',
      subnetPrefix TEXT NOT NULL DEFAULT '172.31.',
      secondarySubnetPrefix TEXT NOT NULL DEFAULT '',
      secondaryBranchCode TEXT NOT NULL DEFAULT '',
      extraAssetPrefixes TEXT NOT NULL DEFAULT '[]',
      createdAt INTEGER NOT NULL,
      updatedAt INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS employees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branchId INTEGER NOT NULL,
      fullName TEXT NOT NULL,
      personnelNumber TEXT NOT NULL DEFAULT '',
      nationalCode TEXT NOT NULL DEFAULT '',
      defaultLocation TEXT NOT NULL DEFAULT '',
      roleTitle TEXT NOT NULL DEFAULT '',
      phoneNumber TEXT NOT NULL DEFAULT '',
      extensionNumber TEXT NOT NULL DEFAULT '',
      createdAt INTEGER NOT NULL,
      FOREIGN KEY (branchId) REFERENCES branches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS locations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branchId INTEGER NOT NULL,
      name TEXT NOT NULL,
      floor TEXT NOT NULL DEFAULT 'همکف',
      building TEXT NOT NULL DEFAULT '',
      roomCode TEXT NOT NULL DEFAULT '',
      isStorage INTEGER NOT NULL DEFAULT 0,
      isDefault INTEGER NOT NULL DEFAULT 0,
      locationType TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (branchId) REFERENCES branches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branchId INTEGER NOT NULL,
      assetCode TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'کامپیوتر',
      computerType TEXT NOT NULL DEFAULT '',
      brand TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL DEFAULT '',
      screenSize TEXT NOT NULL DEFAULT '',
      cpuType TEXT NOT NULL DEFAULT '',
      cpuSeries TEXT NOT NULL DEFAULT '',
      ramSize TEXT NOT NULL DEFAULT '',
      storageDetails TEXT NOT NULL DEFAULT '',
      motherboard TEXT NOT NULL DEFAULT '',
      caseName TEXT NOT NULL DEFAULT '',
      powerRating TEXT NOT NULL DEFAULT '',
      serialNumber TEXT NOT NULL DEFAULT '',
      networkNode TEXT NOT NULL DEFAULT '',
      hostName TEXT NOT NULL DEFAULT '',
      ipAddress TEXT NOT NULL DEFAULT '',
      secondaryIpAddress TEXT NOT NULL DEFAULT '',
      macAddress TEXT NOT NULL DEFAULT '',
      voipExtension TEXT NOT NULL DEFAULT '',
      isNetworkEnabled INTEGER NOT NULL DEFAULT 0,
      hasAssetTag INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'موجود در انبار',
      currentEmployeeId INTEGER,
      currentEmployeeName TEXT NOT NULL DEFAULT '',
      currentLocationName TEXT NOT NULL DEFAULT '',
      assignedDate INTEGER,
      lastMaintenanceDate INTEGER,
      updatedAt INTEGER,
      notes TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (branchId) REFERENCES branches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS asset_transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branchId INTEGER NOT NULL,
      assetId INTEGER NOT NULL,
      assetCode TEXT NOT NULL,
      fromEmployeeId INTEGER,
      fromEmployeeName TEXT NOT NULL DEFAULT '',
      toEmployeeId INTEGER,
      toEmployeeName TEXT NOT NULL DEFAULT '',
      fromLocation TEXT NOT NULL DEFAULT '',
      toLocation TEXT NOT NULL DEFAULT '',
      transferDate INTEGER NOT NULL,
      transferReason TEXT NOT NULL DEFAULT '',
      documentNumber TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (branchId) REFERENCES branches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS maintenance_tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branchId INTEGER NOT NULL,
      ticketNumber TEXT NOT NULL,
      assetId INTEGER,
      assetCode TEXT NOT NULL DEFAULT '',
      assetTitle TEXT NOT NULL DEFAULT '',
      employeeName TEXT NOT NULL DEFAULT '',
      locationName TEXT NOT NULL DEFAULT '',
      issueDescription TEXT NOT NULL,
      repairType TEXT NOT NULL DEFAULT '',
      repairLocation TEXT NOT NULL DEFAULT 'درون‌سازمانی',
      vendorOrServiceCenter TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'عادی',
      status TEXT NOT NULL DEFAULT 'در انتظار تعمیر',
      sentDate INTEGER NOT NULL,
      returnDate INTEGER,
      costAmount REAL NOT NULL DEFAULT 0,
      solutionNotes TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (branchId) REFERENCES branches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS maintenance_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branchId INTEGER NOT NULL,
      assetId INTEGER,
      assetCode TEXT NOT NULL DEFAULT '',
      ticketId INTEGER,
      ticketNumber TEXT NOT NULL DEFAULT '',
      actionTitle TEXT NOT NULL,
      statusSnapshot TEXT NOT NULL DEFAULT '',
      technicianName TEXT NOT NULL DEFAULT '',
      partsUsed TEXT NOT NULL DEFAULT '',
      costAmount REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      loggedAt INTEGER NOT NULL,
      FOREIGN KEY (branchId) REFERENCES branches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS network_nodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branchId INTEGER NOT NULL,
      patchPanel TEXT NOT NULL,
      portNumber INTEGER NOT NULL,
      nodeCode TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'idle',
      connectedAssetId INTEGER,
      connectedDeviceTitle TEXT NOT NULL DEFAULT '',
      voipAssetId INTEGER,
      voipDeviceTitle TEXT NOT NULL DEFAULT '',
      voipExtension TEXT NOT NULL DEFAULT '',
      hostName TEXT NOT NULL DEFAULT '',
      ipAddress TEXT NOT NULL DEFAULT '',
      secondaryIpAddress TEXT NOT NULL DEFAULT '',
      vlan TEXT NOT NULL DEFAULT '',
      switchPort TEXT NOT NULL DEFAULT '',
      locationOrUser TEXT NOT NULL DEFAULT '',
      rackLocation TEXT NOT NULL DEFAULT 'رک سوئیچ‌ها',
      FOREIGN KEY (branchId) REFERENCES branches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS consumables (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branchId INTEGER NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'ماوس',
      compatibleModel TEXT NOT NULL DEFAULT '',
      quantity INTEGER NOT NULL DEFAULT 1,
      minThreshold INTEGER NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT 'عدد',
      notes TEXT NOT NULL DEFAULT '',
      updatedAt INTEGER NOT NULL,
      serialNumber TEXT NOT NULL DEFAULT '',
      brand TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL DEFAULT '',
      connectionType TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'موجود در انبار',
      currentEmployeeId INTEGER,
      currentEmployeeName TEXT NOT NULL DEFAULT '',
      currentLocationName TEXT NOT NULL DEFAULT '',
      currentAssetCode TEXT NOT NULL DEFAULT '',
      currentAssetTitle TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (branchId) REFERENCES branches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS consumable_issues (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branchId INTEGER NOT NULL,
      consumableId INTEGER,
      consumableName TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT 'عدد',
      quantity INTEGER NOT NULL DEFAULT 1,
      employeeId INTEGER,
      employeeName TEXT NOT NULL,
      locationName TEXT NOT NULL DEFAULT '',
      assetId INTEGER,
      assetCode TEXT NOT NULL DEFAULT '',
      assetTitle TEXT NOT NULL DEFAULT '',
      issuedAt INTEGER NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      serialNumber TEXT NOT NULL DEFAULT '',
      actionType TEXT NOT NULL DEFAULT 'تحویل به همکار',
      fromEmployeeName TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (branchId) REFERENCES branches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS config_options (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      itemGroup TEXT NOT NULL DEFAULT 'ALL',
      optionValue TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_employees_branch ON employees(branchId);
    CREATE INDEX IF NOT EXISTS idx_locations_branch ON locations(branchId);
    CREATE INDEX IF NOT EXISTS idx_assets_branch_code ON assets(branchId, assetCode);
    CREATE INDEX IF NOT EXISTS idx_transfers_branch ON asset_transfers(branchId);
    CREATE INDEX IF NOT EXISTS idx_tickets_branch ON maintenance_tickets(branchId);
    CREATE INDEX IF NOT EXISTS idx_logs_branch ON maintenance_logs(branchId);
    CREATE INDEX IF NOT EXISTS idx_nodes_branch_code ON network_nodes(branchId, nodeCode);
    CREATE INDEX IF NOT EXISTS idx_consumables_branch ON consumables(branchId);
    CREATE INDEX IF NOT EXISTS idx_consumable_issues_branch ON consumable_issues(branchId);
    CREATE INDEX IF NOT EXISTS idx_consumable_issues_consumable ON consumable_issues(consumableId);
    CREATE INDEX IF NOT EXISTS idx_consumable_issues_employee ON consumable_issues(employeeId);
    CREATE INDEX IF NOT EXISTS idx_consumable_issues_issued_at ON consumable_issues(issuedAt);
    CREATE INDEX IF NOT EXISTS idx_config_cat ON config_options(category, itemGroup);
  `);

  // Safe Schema v6 -> v7 column migrations for existing databases
  ensureColumn('consumables', 'serialNumber', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('consumables', 'brand', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('consumables', 'model', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('consumables', 'connectionType', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('consumables', 'status', "TEXT NOT NULL DEFAULT 'موجود در انبار'");
  ensureColumn('consumables', 'currentEmployeeId', 'INTEGER');
  ensureColumn('consumables', 'currentEmployeeName', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('consumables', 'currentLocationName', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('consumables', 'currentAssetCode', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('consumables', 'currentAssetTitle', "TEXT NOT NULL DEFAULT ''");

  ensureColumn('consumable_issues', 'serialNumber', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('consumable_issues', 'actionType', "TEXT NOT NULL DEFAULT 'تحویل اولیه'");
  ensureColumn('consumable_issues', 'fromEmployeeName', "TEXT NOT NULL DEFAULT ''");

  // Safe Schema v7 -> v8 column migrations for Dual Static IP (Merged Branches)
  ensureColumn('branches', 'secondarySubnetPrefix', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('branches', 'secondaryBranchCode', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('branches', 'extraAssetPrefixes', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('branches', 'updatedAt', 'INTEGER NOT NULL DEFAULT 0');
  db.prepare('UPDATE branches SET updatedAt = createdAt WHERE updatedAt IS NULL OR updatedAt = 0').run();
  ensureColumn('assets', 'secondaryIpAddress', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('network_nodes', 'secondaryIpAddress', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('network_nodes', 'voipAssetId', 'INTEGER');
  ensureColumn('network_nodes', 'voipDeviceTitle', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('network_nodes', 'voipExtension', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('network_nodes', 'hostName', "TEXT NOT NULL DEFAULT ''");

  // Safe Schema v8 -> v9 column migration for Unlabeled Equipment (hasAssetTag), hostName, locationType & recency (updatedAt)
  ensureColumn('assets', 'hostName', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('assets', 'hasAssetTag', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('assets', 'updatedAt', 'INTEGER');
  ensureColumn('locations', 'locationType', "TEXT NOT NULL DEFAULT ''");
  db.prepare("UPDATE assets SET hasAssetTag = 0 WHERE UPPER(TRIM(assetCode)) LIKE 'NT-%'").run();
  db.prepare("UPDATE locations SET locationType = 'STORAGE' WHERE TRIM(locationType) = '' AND isStorage = 1").run();
  db.prepare(
    "UPDATE locations SET locationType = 'TECHNICAL' WHERE TRIM(locationType) = '' AND isStorage = 0 AND (name LIKE '%اتاق برق%' OR name LIKE '%اتاق سرور%' OR name LIKE '%اتاق رک%' OR name LIKE '%موتورخانه%' OR name LIKE '%تأسیسات%' OR name LIKE '%تاسیسات%')"
  ).run();
  db.prepare("UPDATE locations SET locationType = 'PERSONNEL' WHERE TRIM(locationType) = ''").run();

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_consumables_serial ON consumables(serialNumber);
    CREATE INDEX IF NOT EXISTS idx_consumable_issues_serial ON consumable_issues(serialNumber);
  `);

  // Normalize legacy/mobile itemGroup values ('GENERAL', 'عمومی', '') -> 'ALL' and MODEL pipe spacing before dedup
  const normalizeConfigGroupsTx = db.transaction(() => {
    const generalCats = [
      'JOB_ROLE',
      'RACK',
      'REPAIR_TYPE',
      'REPAIR_VENDOR',
      'TRANSFER_REASON',
      'CONSUMABLE_CAT',
      'CONSUMABLE_UNIT',
      'ASSET_CATEGORY',
    ];
    for (const cat of generalCats) {
      db.prepare(
        `UPDATE OR IGNORE config_options SET itemGroup = 'ALL'
         WHERE category = ? AND TRIM(itemGroup) IN ('', 'GENERAL', 'عمومی')`
      ).run(cat);
      db.prepare(
        `DELETE FROM config_options
         WHERE category = ? AND TRIM(itemGroup) IN ('', 'GENERAL', 'عمومی')`
      ).run(cat);
    }
    const modelRows = db
      .prepare("SELECT id, itemGroup FROM config_options WHERE category = 'MODEL' AND itemGroup LIKE '%|%'")
      .all() as Array<{ id: number; itemGroup: string }>;
    for (const row of modelRows) {
      const normalizedGroup = row.itemGroup
        .split('|')
        .map((part) => part.trim())
        .filter(Boolean)
        .join(' | ');
      if (normalizedGroup && normalizedGroup !== row.itemGroup) {
        const res = db
          .prepare('UPDATE OR IGNORE config_options SET itemGroup = ? WHERE id = ?')
          .run(normalizedGroup, row.id);
        if (res.changes === 0) {
          db.prepare('DELETE FROM config_options WHERE id = ?').run(row.id);
        }
      }
    }
  });
  normalizeConfigGroupsTx();

  // Enforce strict uniqueness on config_options (deduplicate existing rows first)
  db.exec(`
    DELETE FROM config_options
    WHERE id NOT IN (
      SELECT MIN(id) FROM config_options GROUP BY category, itemGroup, optionValue
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_config_options_unique
      ON config_options(category, itemGroup, optionValue);
  `);

  // Ensure default province for existing empty-province branches is 'یزد'
  db.prepare("UPDATE branches SET province = 'یزد' WHERE TRIM(province) = ''").run();

  // Safe v1.1 -> v1.2 data status normalizations (matches Android v1.2 exact labels)
  const migrateStatusesTx = db.transaction(() => {
    db.prepare("UPDATE assets SET status = 'فعال - تحویل' WHERE status = 'فعال'").run();
    db.prepare("UPDATE assets SET status = 'موجود در انبار' WHERE status = 'در انبار'").run();
    db.prepare("UPDATE assets SET status = 'اسقاطی' WHERE status = 'اسقاط و راکد'").run();

    db.prepare(
      "UPDATE maintenance_tickets SET status = 'در انتظار تعمیر' WHERE status IN ('ثبت شده', 'در حال بررسی', 'ارسال به تعمیرگاه', 'در انتظار قطعه')"
    ).run();
    db.prepare(
      "UPDATE maintenance_tickets SET status = 'تکمیل شده' WHERE status IN ('تعمیر شده', 'تحویل شده')"
    ).run();
    db.prepare("UPDATE maintenance_tickets SET priority = 'حیاتی' WHERE priority = 'بحرانی'").run();
    db.prepare("UPDATE maintenance_tickets SET repairLocation = 'درون‌سازمانی' WHERE repairLocation = 'داخل شعبه'").run();
    db.prepare(
      "UPDATE maintenance_tickets SET repairLocation = 'برون‌سپاری' WHERE repairLocation IN ('تعمیرگاه مجاز', 'اداره کل استان')"
    ).run();

    db.prepare("UPDATE consumable_issues SET actionType = 'تحویل به همکار' WHERE actionType = 'تحویل اولیه'").run();
    db.prepare("UPDATE consumable_issues SET actionType = 'جابجایی بین همکاران' WHERE actionType = 'جابجایی همکار'").run();

    db.prepare(
      "UPDATE asset_transfers SET transferReason = 'عودت به انبار فناوری اطلاعات' WHERE transferReason = 'عودت به انبار IT'"
    ).run();
    const hasNewTransferReason = db
      .prepare("SELECT id FROM config_options WHERE category='TRANSFER_REASON' AND optionValue='عودت به انبار فناوری اطلاعات'")
      .get();
    if (hasNewTransferReason) {
      db.prepare("DELETE FROM config_options WHERE category='TRANSFER_REASON' AND optionValue='عودت به انبار IT'").run();
    } else {
      db.prepare(
        "UPDATE config_options SET optionValue='عودت به انبار فناوری اطلاعات' WHERE category='TRANSFER_REASON' AND optionValue='عودت به انبار IT'"
      ).run();
    }
  });
  migrateStatusesTx();

  // Zero Fake Data: Seed ONLY editable base definitions (config_options) if empty,
  // or gently ensure new v1.2 defaults exist without touching custom user options
  const countRow = db.prepare('SELECT COUNT(*) as c FROM config_options').get() as { c: number };
  if (countRow.c === 0) {
    seedDefaultConfigOptions();
  } else {
    const insertIgnore = db.prepare(
      'INSERT OR IGNORE INTO config_options (category, itemGroup, optionValue) VALUES (?, ?, ?)'
    );
    const deprecatedConsumableCats = [
      'کارتریج و تونر',
      'ماوس و کیبورد',
      'کابل و تبدیل',
      'قطعات شبکه و پچ‌کورد',
      'قطعات سخت‌افزاری',
      'باتری UPS',
      'سایر مصرفی‌ها',
    ];
    const deprecatedJobRoles = [
      'رئیس اداره',
      'کارشناس درآمد',
      'کارشناس نامنویسی',
      'کارشناس امور بیمه‌شدگان',
      'کارشناس امور فنی',
      'کارشناس IT',
      'حسابدار',
      'بازرس کارگاه',
      'کارشناس حقوقی',
      'مسئول بایگانی',
      'اپراتور پاسخگویی',
      'کارمند دبیرخانه',
      'متصدی امور دفتری',
      'خدماتی و نگهبانی',
    ];
    const deprecatedRacks = [
      'رک اصلی سرور',
      'رک طبقه همکف',
      'رک طبقه اول',
      'رک طبقه دوم',
      'رک ساختمان ادغامی',
      'رک سرور',
    ];
    const deprecatedMonitorSizes = ['19 اینچ', '20 اینچ', '22 اینچ', '24 اینچ', '27 اینچ'];
    const renamedJobRoles: Array<[string, string]> = [
      ['مسئول فناوری اطلاعات', 'مسئول واحد فناوری اطلاعات'],
      ['مسئول اداری', 'مسئول واحد اداری'],
      ['مسئول مالی', 'مسئول واحد مالی'],
      ['مسئول اجرائیات', 'مسئول واحد اجرائیات'],
      ['مسئول وصول حق بیمه', 'مسئول واحد وصول حق بیمه'],
      ['مسئول نام‌نویسی', 'مسئول واحد نام‌نویسی'],
      ['مسئول بازرسی', 'مسئول واحد بازرسی'],
    ];
    const tx = db.transaction(() => {
      for (const [oldTitle, newTitle] of renamedJobRoles) {
        const hasNew = db
          .prepare("SELECT id FROM config_options WHERE category='JOB_ROLE' AND optionValue=?")
          .get(newTitle);
        if (hasNew) {
          db.prepare("DELETE FROM config_options WHERE category='JOB_ROLE' AND optionValue=?").run(oldTitle);
        } else {
          db.prepare("UPDATE config_options SET optionValue=? WHERE category='JOB_ROLE' AND optionValue=?").run(
            newTitle,
            oldTitle
          );
        }
        db.prepare('UPDATE employees SET roleTitle=? WHERE roleTitle=?').run(newTitle, oldTitle);
      }
      for (const ms of deprecatedMonitorSizes) {
        db.prepare(
          "DELETE FROM config_options WHERE category='HARDWARE' AND itemGroup='MONITOR_SIZE' AND optionValue=?"
        ).run(ms);
      }
      for (const cat of deprecatedConsumableCats) {
        db.prepare(
          "DELETE FROM config_options WHERE category='CONSUMABLE_CAT' AND optionValue=? AND NOT EXISTS (SELECT 1 FROM consumables WHERE category=?)"
        ).run(cat, cat);
      }
      for (const role of deprecatedJobRoles) {
        db.prepare(
          "DELETE FROM config_options WHERE category='JOB_ROLE' AND optionValue=? AND NOT EXISTS (SELECT 1 FROM employees WHERE roleTitle=?)"
        ).run(role, role);
      }
      for (const rack of deprecatedRacks) {
        db.prepare(
          "DELETE FROM config_options WHERE category='RACK' AND optionValue=? AND NOT EXISTS (SELECT 1 FROM network_nodes WHERE rackLocation=?)"
        ).run(rack, rack);
      }
      db.prepare(
        "DELETE FROM config_options WHERE category='HARDWARE' AND itemGroup='MOTHERBOARD' AND optionValue='Intel 440BX Desktop Reference Platform'"
      ).run();
      for (const opt of DEFAULT_CONFIG_OPTIONS) {
        insertIgnore.run(opt.category, opt.itemGroup, opt.optionValue);
      }
    });
    tx();
  }

  // One-time v1.6 curated presets migration (replaces bloated v1.2-v1.5 default BRAND/MODEL/CASE_NAME lists
  // and upgrades JOB_ROLE explicit categories + adds new v1.6 racks cleanly)
  const v16Flag = db.prepare("SELECT value FROM app_meta WHERE key = 'presets_v1_6_applied'").get() as
    | { value: string }
    | undefined;
  if (!v16Flag) {
    const migrateV16Tx = db.transaction(() => {
      // Refresh BRAND, MODEL, and CASE_NAME to clean v1.6 curated fleet defaults
      db.prepare("DELETE FROM config_options WHERE category IN ('BRAND', 'MODEL')").run();
      db.prepare("DELETE FROM config_options WHERE category = 'HARDWARE' AND itemGroup = 'CASE_NAME'").run();

      // Remove legacy 'ALL' duplicates for JOB_ROLE if explicit categorized role exists
      const insertOpt = db.prepare(
        'INSERT OR IGNORE INTO config_options (category, itemGroup, optionValue) VALUES (?, ?, ?)'
      );
      for (const opt of DEFAULT_CONFIG_OPTIONS) {
        if (
          opt.category === 'BRAND' ||
          opt.category === 'MODEL' ||
          opt.category === 'RACK' ||
          opt.category === 'JOB_ROLE' ||
          (opt.category === 'HARDWARE' && (opt.itemGroup === 'CASE_NAME' || opt.itemGroup === 'MONITOR_SIZE'))
        ) {
          insertOpt.run(opt.category, opt.itemGroup, opt.optionValue);
        }
      }
      // Clean up legacy JOB_ROLE rows that still had itemGroup='ALL' when a categorized row with same optionValue now exists
      db.prepare(`
        DELETE FROM config_options
        WHERE category = 'JOB_ROLE' AND itemGroup = 'ALL'
          AND EXISTS (
            SELECT 1 FROM config_options c2
            WHERE c2.category = 'JOB_ROLE'
              AND c2.itemGroup != 'ALL'
              AND LOWER(c2.optionValue) = LOWER(config_options.optionValue)
          )
      `).run();

      db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('presets_v1_6_applied', '1')").run();
    });
    migrateV16Tx();
  }

  // One-time v1.6 hardware & rack refinement migration (refreshes client/server CPU, Gen, RAM, 60GB SSD, Motherboard & removes 'رک سرور')
  const v16HwFlag = db.prepare("SELECT value FROM app_meta WHERE key = 'presets_v1_6_hw_applied'").get() as
    | { value: string }
    | undefined;
  if (!v16HwFlag) {
    const migrateV16HwTx = db.transaction(() => {
      db.prepare(
        `DELETE FROM config_options
         WHERE category = 'HARDWARE'
           AND itemGroup IN (
             'CPU_TYPE', 'CPU_SERIES', 'RAM_SIZE', 'STORAGE', 'MOTHERBOARD',
             'SERVER_CPU_TYPE', 'SERVER_CPU_SERIES', 'SERVER_RAM_SIZE', 'SERVER_STORAGE', 'SERVER_MOTHERBOARD'
           )`
      ).run();
      db.prepare(
        "DELETE FROM config_options WHERE category = 'RACK' AND optionValue = 'رک سرور' AND NOT EXISTS (SELECT 1 FROM network_nodes WHERE rackLocation = 'رک سرور')"
      ).run();
      const insertOpt = db.prepare(
        'INSERT OR IGNORE INTO config_options (category, itemGroup, optionValue) VALUES (?, ?, ?)'
      );
      for (const opt of DEFAULT_CONFIG_OPTIONS) {
        if (opt.category === 'HARDWARE' || opt.category === 'RACK') {
          insertOpt.run(opt.category, opt.itemGroup, opt.optionValue);
        }
      }
      db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('presets_v1_6_hw_applied', '1')").run();
    });
    migrateV16HwTx();
  }

  // One-time v1.6 JOB_ROLE 13-category alignment migration (syncs desktop 11-category itemGroups with mobile 13-category standard)
  const v16Roles13Flag = db.prepare("SELECT value FROM app_meta WHERE key = 'presets_v1_6_roles13_applied'").get() as
    | { value: string }
    | undefined;
  if (!v16Roles13Flag) {
    const legacyRoleGroupMap: Array<[string, string]> = [
      ['مدیریت شعبه', 'مدیریت و سرپرستی'],
      ['اداری', 'اداری و دبیرخانه'],
      ['اداری و پشتیبانی', 'اداری و دبیرخانه'],
      ['مالی', 'مالی و حسابداری'],
      ['فنی بیمه‌شدگان', 'امور فنی بیمه‌شدگان'],
      ['فنی بیمه شدگان', 'امور فنی بیمه‌شدگان'],
      ['مستمری‌ها', 'مستمری ها'],
      ['امور فنی مستمری‌ها', 'مستمری ها'],
      ['درآمد و حق بیمه', 'وصول حق بیمه'],
      ['نام‌نویسی', 'نام‌نویسی و حساب‌های انفرادی'],
      ['نام نویسی', 'نام‌نویسی و حساب‌های انفرادی'],
      ['بازرسی', 'بازرسی کارگاهی'],
    ];
    const migrateRoles13Tx = db.transaction(() => {
      for (const [oldGrp, newGrp] of legacyRoleGroupMap) {
        db.prepare(
          "UPDATE OR IGNORE config_options SET itemGroup = ? WHERE category = 'JOB_ROLE' AND itemGroup = ?"
        ).run(newGrp, oldGrp);
        db.prepare("DELETE FROM config_options WHERE category = 'JOB_ROLE' AND itemGroup = ?").run(oldGrp);
      }
      const insertOpt = db.prepare(
        'INSERT OR IGNORE INTO config_options (category, itemGroup, optionValue) VALUES (?, ?, ?)'
      );
      for (const opt of DEFAULT_CONFIG_OPTIONS) {
        if (opt.category === 'JOB_ROLE') {
          insertOpt.run(opt.category, opt.itemGroup, opt.optionValue);
        }
      }
      db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('presets_v1_6_roles13_applied', '1')").run();
    });
    migrateRoles13Tx();
  }

  // One-time v1.6 pension roles + unify 'اداری و پشتیبانی' -> 'اداری و دبیرخانه'
  const v16RolesPensionFlag = db
    .prepare("SELECT value FROM app_meta WHERE key = 'presets_v1_6_roles_pension_admin_applied'")
    .get() as { value: string } | undefined;
  if (!v16RolesPensionFlag) {
    const migratePensionAdminTx = db.transaction(() => {
      db.prepare(
        "UPDATE OR IGNORE config_options SET itemGroup = 'اداری و دبیرخانه' WHERE category = 'JOB_ROLE' AND itemGroup IN ('اداری و پشتیبانی', 'اداری')"
      ).run();
      db.prepare(
        "DELETE FROM config_options WHERE category = 'JOB_ROLE' AND itemGroup IN ('اداری و پشتیبانی', 'اداری')"
      ).run();
      const insertOpt = db.prepare(
        'INSERT OR IGNORE INTO config_options (category, itemGroup, optionValue) VALUES (?, ?, ?)'
      );
      insertOpt.run('JOB_ROLE', 'مستمری ها', 'مسئول واحد مستمری');
      insertOpt.run('JOB_ROLE', 'مستمری ها', 'کارشناس مستمری');
      db.prepare(
        "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('presets_v1_6_roles_pension_admin_applied', '1')"
      ).run();
    });
    migratePensionAdminTx();
  }

  // One-time v1.6 expanded equipment catalog migration (Laptop under Computer, Mobile & Tablet,
  // Analog Phone, Fingerprint Scanner, External Storage/Drives, AV/Surveillance)
  const v16DevicesV2Flag = db
    .prepare("SELECT value FROM app_meta WHERE key = 'presets_v1_6_devices_v2_applied'")
    .get() as { value: string } | undefined;
  if (!v16DevicesV2Flag) {
    const migrateDevicesV2Tx = db.transaction(() => {
      // Remove deprecated static 'تبلت و لپ‌تاپ' & 'سایر' default BRAND/MODEL presets only if unused
      db.prepare(
        "DELETE FROM config_options WHERE category = 'BRAND' AND itemGroup IN ('تبلت و لپ‌تاپ', 'سایر')"
      ).run();
      db.prepare(
        "DELETE FROM config_options WHERE category = 'MODEL' AND itemGroup LIKE 'تبلت و لپ‌تاپ | %'"
      ).run();

      const insertOpt = db.prepare(
        'INSERT OR IGNORE INTO config_options (category, itemGroup, optionValue) VALUES (?, ?, ?)'
      );
      for (const opt of DEFAULT_CONFIG_OPTIONS) {
        if (opt.category === 'BRAND' || opt.category === 'MODEL' || opt.category === 'HARDWARE') {
          insertOpt.run(opt.category, opt.itemGroup, opt.optionValue);
        }
      }
      db.prepare(
        "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('presets_v1_6_devices_v2_applied', '1')"
      ).run();
    });
    migrateDevicesV2Tx();
  }

  // One-time v1.6 unified hardware & clean Persian/English category catalog migration:
  // - Merges SERVER_* hardware groups into unified CPU_TYPE/CPU_SERIES/RAM_SIZE/STORAGE/MOTHERBOARD
  // - Migrates legacy asset categories & subtypes (تلفن VoIP / آنالوگ -> تلفن, ذخیره‌سازی -> ذخیره‌ساز, صوتی/تصویری -> نظارتی, UPS -> یو‌پی‌اس)
  // - Seeds NVR, میکروفن بی‌سیم, NAS under ذخیره‌ساز, VoIP Gateway, KVM Switch, آفلاین UPS
  const v16UnifiedV3Flag = db
    .prepare("SELECT value FROM app_meta WHERE key = 'presets_v1_6_unified_hw_v3_applied'")
    .get() as { value: string } | undefined;
  if (!v16UnifiedV3Flag) {
    const migrateUnifiedV3Tx = db.transaction(() => {
      // 1. Merge SERVER_* hardware presets into unified groups (preserving any custom user entries)
      const hwMergePairs: Array<[string, string]> = [
        ['SERVER_CPU_TYPE', 'CPU_TYPE'],
        ['SERVER_CPU_SERIES', 'CPU_SERIES'],
        ['SERVER_RAM_SIZE', 'RAM_SIZE'],
        ['SERVER_STORAGE', 'STORAGE'],
        ['SERVER_MOTHERBOARD', 'MOTHERBOARD'],
      ];
      for (const [oldGrp, newGrp] of hwMergePairs) {
        db.prepare(
          "UPDATE OR IGNORE config_options SET itemGroup = ? WHERE category = 'HARDWARE' AND itemGroup = ?"
        ).run(newGrp, oldGrp);
        db.prepare("DELETE FROM config_options WHERE category = 'HARDWARE' AND itemGroup = ?").run(oldGrp);
      }

      // 2. Migrate existing assets cleanly to the new pure Persian/English category & subtype taxonomy
      db.prepare("UPDATE assets SET category = 'تلفن', computerType = 'VoIP' WHERE category = 'تلفن VoIP'").run();
      db.prepare(
        "UPDATE assets SET category = 'تلفن', computerType = 'آنالوگ بی‌سیم' WHERE category = 'تلفن آنالوگ (رومیزی)' AND computerType LIKE '%بی‌سیم%'"
      ).run();
      db.prepare(
        "UPDATE assets SET category = 'تلفن', computerType = 'آنالوگ باسیم' WHERE category = 'تلفن آنالوگ (رومیزی)'"
      ).run();
      db.prepare("UPDATE assets SET category = 'ذخیره‌ساز' WHERE category = 'ذخیره‌سازی و درایو اکسترنال'").run();
      db.prepare(
        "UPDATE assets SET category = 'ذخیره‌ساز', computerType = 'NAS' WHERE category = 'تجهیزات شبکه' AND computerType = 'ذخیره‌ساز NAS'"
      ).run();
      db.prepare("UPDATE assets SET category = 'نظارتی' WHERE category = 'صوتی، تصویری و نظارتی'").run();
      db.prepare("UPDATE assets SET category = 'یو‌پی‌اس' WHERE category = 'UPS'").run();
      db.prepare("UPDATE assets SET computerType = 'VoIP Gateway' WHERE computerType = 'ویپ Gateway'").run();
      db.prepare("UPDATE assets SET computerType = 'KVM Switch' WHERE computerType = 'KVM سوییچ'").run();
      db.prepare("UPDATE assets SET computerType = 'لیبل و فیش‌پرینتر' WHERE computerType = 'لیبل/فیش‌پرینتر'").run();
      db.prepare("UPDATE assets SET computerType = 'پاسپورت و کارت' WHERE computerType = 'پاسپورت/کارت'").run();

      // 3. Clean up legacy BRAND/MODEL itemGroup keys so PresetsView shows zero stale duplicates
      const legacyBrandGroupMoves: Array<[string, string]> = [
        ['تلفن VoIP', 'تلفن | VoIP'],
        ['تلفن آنالوگ (رومیزی)', 'تلفن | آنالوگ باسیم'],
        ['UPS', 'یو‌پی‌اس'],
        ['ذخیره‌سازی و درایو اکسترنال', 'ذخیره‌ساز'],
        ['ذخیره‌سازی و درایو اکسترنال | هارد اکسترنال', 'ذخیره‌ساز | هارد اکسترنال'],
        ['ذخیره‌سازی و درایو اکسترنال | فلش مموری', 'ذخیره‌ساز | فلش مموری'],
        ['ذخیره‌سازی و درایو اکسترنال | دی‌وی‌دی رایتر اکسترنال', 'ذخیره‌ساز | دی‌وی‌دی رایتر اکسترنال'],
        ['تجهیزات شبکه | ذخیره‌ساز NAS', 'ذخیره‌ساز | NAS'],
        ['صوتی، تصویری و نظارتی', 'نظارتی'],
        ['صوتی، تصویری و نظارتی | دوربین مداربسته', 'نظارتی | دوربین مداربسته'],
        ['صوتی، تصویری و نظارتی | تلویزیون', 'نظارتی | تلویزیون'],
        ['صوتی، تصویری و نظارتی | وب‌کم', 'نظارتی | وب‌کم'],
        ['تجهیزات شبکه | ویپ Gateway', 'تجهیزات شبکه | VoIP Gateway'],
        ['تجهیزات شبکه | KVM سوییچ', 'تجهیزات شبکه | KVM Switch'],
        ['اسکنر | پاسپورت/کارت', 'اسکنر | پاسپورت و کارت'],
      ];
      for (const [oldGrp, newGrp] of legacyBrandGroupMoves) {
        db.prepare(
          "UPDATE OR IGNORE config_options SET itemGroup = ? WHERE category = 'BRAND' AND itemGroup = ?"
        ).run(newGrp, oldGrp);
        db.prepare("DELETE FROM config_options WHERE category = 'BRAND' AND itemGroup = ?").run(oldGrp);
      }

      const legacyModelPrefixMoves: Array<[string, string]> = [
        ['تلفن VoIP | ', 'VoIP | '],
        ['تلفن آنالوگ (رومیزی) | ', 'آنالوگ باسیم | '],
        ['UPS | ', 'یو‌پی‌اس | '],
        ['ذخیره‌ساز NAS | ', 'NAS | '],
        ['ویپ Gateway | ', 'VoIP Gateway | '],
        ['KVM سوییچ | ', 'KVM Switch | '],
      ];
      const modelRows = db
        .prepare("SELECT id, itemGroup FROM config_options WHERE category = 'MODEL'")
        .all() as Array<{ id: number; itemGroup: string }>;
      for (const r of modelRows) {
        for (const [oldPrefix, newPrefix] of legacyModelPrefixMoves) {
          if (r.itemGroup.startsWith(oldPrefix)) {
            const nextGroup = newPrefix + r.itemGroup.slice(oldPrefix.length);
            const res = db
              .prepare('UPDATE OR IGNORE config_options SET itemGroup = ? WHERE id = ?')
              .run(nextGroup, r.id);
            if (res.changes === 0) {
              db.prepare('DELETE FROM config_options WHERE id = ?').run(r.id);
            }
            break;
          }
        }
      }

      // 4. Seed all fresh v1.6 unified defaults (INSERT OR IGNORE keeps user edits intact)
      const insertOpt = db.prepare(
        'INSERT OR IGNORE INTO config_options (category, itemGroup, optionValue) VALUES (?, ?, ?)'
      );
      for (const opt of DEFAULT_CONFIG_OPTIONS) {
        if (opt.category === 'BRAND' || opt.category === 'MODEL' || opt.category === 'HARDWARE') {
          insertOpt.run(opt.category, opt.itemGroup, opt.optionValue);
        }
      }

      db.prepare(
        "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('presets_v1_6_unified_hw_v3_applied', '1')"
      ).run();
    });
    migrateUnifiedV3Tx();
  }

  // One-time v1.6 cleanup: keep 'سرور' exclusively under 'کامپیوتر' (remove from 'تجهیزات شبکه')
  const v16RemoveNetServerFlag = db
    .prepare("SELECT value FROM app_meta WHERE key = 'presets_v1_6_remove_net_server_v1'")
    .get() as { value: string } | undefined;
  if (!v16RemoveNetServerFlag) {
    const migrateNetServerTx = db.transaction(() => {
      db.prepare(
        "UPDATE assets SET category = 'کامپیوتر' WHERE category = 'تجهیزات شبکه' AND computerType = 'سرور'"
      ).run();
      db.prepare(
        "DELETE FROM config_options WHERE category = 'ASSET_SUBTYPE' AND itemGroup = 'تجهیزات شبکه' AND optionValue = 'سرور'"
      ).run();
      db.prepare(
        "DELETE FROM config_options WHERE category = 'BRAND' AND itemGroup = 'تجهیزات شبکه | سرور'"
      ).run();
      db.prepare(
        "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('presets_v1_6_remove_net_server_v1', '1')"
      ).run();
    });
    migrateNetServerTx();
  }

  // One-time v1.6 cleanup: remove 'پاسپورت و کارت' from scanner presets & ensure 3 core consumable categories exist
  const v16MonitorScannerFlag = db
    .prepare("SELECT value FROM app_meta WHERE key = 'presets_v1_6_monitor_scanner_v1'")
    .get() as { value: string } | undefined;
  if (!v16MonitorScannerFlag) {
    const migrateMonitorScannerTx = db.transaction(() => {
      db.prepare(
        "DELETE FROM config_options WHERE category = 'ASSET_SUBTYPE' AND itemGroup = 'اسکنر' AND optionValue = 'پاسپورت و کارت'"
      ).run();
      db.prepare(
        "DELETE FROM config_options WHERE category = 'BRAND' AND itemGroup = 'اسکنر | پاسپورت و کارت'"
      ).run();
      const insertCore = db.prepare(
        "INSERT OR IGNORE INTO config_options (category, itemGroup, optionValue) VALUES ('CONSUMABLE_CAT', 'ALL', ?)"
      );
      insertCore.run('کارتریج');
      insertCore.run('ماوس');
      insertCore.run('کیبورد');
      db.prepare(
        "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('presets_v1_6_monitor_scanner_v1', '1')"
      ).run();
    });
    migrateMonitorScannerTx();
  }

  // One-time v1.6 cleanup: rename asset category 'تجهیزات شبکه' -> 'شبکه'
  const v16RenameNetworkCatFlag = db
    .prepare("SELECT value FROM app_meta WHERE key = 'presets_v1_6_rename_network_cat_v1'")
    .get() as { value: string } | undefined;
  if (!v16RenameNetworkCatFlag) {
    const renameNetworkCatTx = db.transaction(() => {
      db.prepare("UPDATE assets SET category = 'شبکه' WHERE category = 'تجهیزات شبکه'").run();

      // Migrate ASSET_SUBTYPE itemGroup
      db.prepare(
        "UPDATE OR IGNORE config_options SET itemGroup = 'شبکه' WHERE category = 'ASSET_SUBTYPE' AND itemGroup = 'تجهیزات شبکه'"
      ).run();
      db.prepare(
        "DELETE FROM config_options WHERE category = 'ASSET_SUBTYPE' AND itemGroup = 'تجهیزات شبکه'"
      ).run();

      // Migrate BRAND itemGroup ('تجهیزات شبکه' and 'تجهیزات شبکه | <subtype>')
      db.prepare(
        "UPDATE OR IGNORE config_options SET itemGroup = 'شبکه' WHERE category = 'BRAND' AND itemGroup = 'تجهیزات شبکه'"
      ).run();
      db.prepare("DELETE FROM config_options WHERE category = 'BRAND' AND itemGroup = 'تجهیزات شبکه'").run();

      const legacyNetBrands = db
        .prepare("SELECT id, itemGroup FROM config_options WHERE category = 'BRAND' AND itemGroup LIKE 'تجهیزات شبکه | %'")
        .all() as Array<{ id: number; itemGroup: string }>;
      for (const row of legacyNetBrands) {
        const nextGroup = 'شبکه | ' + row.itemGroup.slice('تجهیزات شبکه | '.length);
        const res = db
          .prepare('UPDATE OR IGNORE config_options SET itemGroup = ? WHERE id = ?')
          .run(nextGroup, row.id);
        if (res.changes === 0) {
          db.prepare('DELETE FROM config_options WHERE id = ?').run(row.id);
        }
      }

      // Migrate any stored ASSET_CATEGORY entry
      db.prepare(
        "UPDATE OR IGNORE config_options SET optionValue = 'شبکه' WHERE category = 'ASSET_CATEGORY' AND optionValue = 'تجهیزات شبکه'"
      ).run();
      db.prepare(
        "DELETE FROM config_options WHERE category = 'ASSET_CATEGORY' AND optionValue = 'تجهیزات شبکه'"
      ).run();

      db.prepare(
        "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('presets_v1_6_rename_network_cat_v1', '1')"
      ).run();
    });
    renameNetworkCatTx();
  }

  // One-time v1.6 cleanup: standardize UPS_RATING to kVA (including 3 kVA & 20 kVA) and remove 'سرویس دوره‌ای' from REPAIR_TYPE
  const v16UpsKvaFlag = db
    .prepare("SELECT value FROM app_meta WHERE key = 'presets_v1_6_ups_kva_and_repair_v1'")
    .get() as { value: string } | undefined;
  if (!v16UpsKvaFlag) {
    const migrateUpsRepairTx = db.transaction(() => {
      const upsMap: Array<[string, string]> = [
        ['650VA', '0.65 kVA'],
        ['1000VA', '1 kVA'],
        ['1500VA', '1.5 kVA'],
        ['2000VA', '2 kVA'],
        ['3000VA', '3 kVA'],
        ['6KVA', '6 kVA'],
        ['10KVA', '10 kVA'],
      ];
      for (const [oldVal, newVal] of upsMap) {
        db.prepare(
          "UPDATE OR IGNORE config_options SET optionValue = ? WHERE category = 'HARDWARE' AND itemGroup = 'UPS_RATING' AND optionValue = ?"
        ).run(newVal, oldVal);
        db.prepare(
          "DELETE FROM config_options WHERE category = 'HARDWARE' AND itemGroup = 'UPS_RATING' AND optionValue = ?"
        ).run(oldVal);
      }
      const insertUps = db.prepare(
        "INSERT OR IGNORE INTO config_options (category, itemGroup, optionValue) VALUES ('HARDWARE', 'UPS_RATING', ?)"
      );
      for (const v of HARDWARE_PRESETS.UPS_RATING) {
        insertUps.run(v);
      }
      db.prepare(
        "DELETE FROM config_options WHERE category = 'REPAIR_TYPE' AND optionValue = 'سرویس دوره‌ای'"
      ).run();
      db.prepare(
        "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('presets_v1_6_ups_kva_and_repair_v1', '1')"
      ).run();
    });
    migrateUpsRepairTx();
  }

  // One-time v1.6 cleanup: keep only 2 kVA, 3 kVA, 20 kVA as default UPS_RATING presets (preserve any rating in use)
  const v16UpsTrimFlag = db
    .prepare("SELECT value FROM app_meta WHERE key = 'presets_v1_6_ups_trimmed_v1'")
    .get() as { value: string } | undefined;
  if (!v16UpsTrimFlag) {
    const trimUpsTx = db.transaction(() => {
      const removedDefaults = ['0.65 kVA', '1 kVA', '1.5 kVA', '6 kVA', '10 kVA', '15 kVA', '30 kVA'];
      const usedRows = db
        .prepare("SELECT DISTINCT TRIM(powerRating) as val FROM assets WHERE TRIM(powerRating) != ''")
        .all() as Array<{ val: string }>;
      const usedSet = new Set(usedRows.map((r) => r.val.toLowerCase()));
      const delStmt = db.prepare(
        "DELETE FROM config_options WHERE category = 'HARDWARE' AND itemGroup = 'UPS_RATING' AND optionValue = ?"
      );
      for (const oldDef of removedDefaults) {
        if (!usedSet.has(oldDef.toLowerCase())) {
          delStmt.run(oldDef);
        }
      }
      const insStmt = db.prepare(
        "INSERT OR IGNORE INTO config_options (category, itemGroup, optionValue) VALUES ('HARDWARE', 'UPS_RATING', ?)"
      );
      for (const keepDef of HARDWARE_PRESETS.UPS_RATING) {
        insStmt.run(keepDef);
      }
      db.prepare(
        "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('presets_v1_6_ups_trimmed_v1', '1')"
      ).run();
    });
    trimUpsTx();
  }

  db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('app_schema_version', ?)").run(APP_VERSION);
}

/**
 * Automatically ensures the HQ native unit record (اداره کل · 8670 · یزد · 172.31.0.) exists.
 * Used exclusively during first-run setup in HQ edition so admins never fill branch fields manually.
 */
export function ensureHqNativeBranchExists(): { id: number; branchCode: string; branchName: string; created: boolean } {
  const existing = db
    .prepare("SELECT id, branchCode, branchName FROM branches WHERE branchCode = '8670' ORDER BY id ASC LIMIT 1")
    .get() as { id: number; branchCode: string; branchName: string } | undefined;
  if (existing) {
    return { ...existing, created: false };
  }
  const now = Date.now();
  const info = db
    .prepare(
      `INSERT INTO branches (branchCode, branchName, province, city, orgTitle, itOfficerName, subnetPrefix, secondarySubnetPrefix, secondaryBranchCode, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run('8670', 'اداره کل', 'یزد', 'یزد', 'سازمان تأمین اجتماعی', '', '172.31.0.', '', '', now, now);
  const branchId = Number(info.lastInsertRowid);
  seedBranchDefaults(branchId, true);
  return { id: branchId, branchCode: '8670', branchName: 'اداره کل', created: true };
}

export function seedDefaultConfigOptions(): void {
  const insert = db.prepare(
    'INSERT OR IGNORE INTO config_options (category, itemGroup, optionValue) VALUES (?, ?, ?)'
  );
  const tx = db.transaction(() => {
    for (const opt of DEFAULT_CONFIG_OPTIONS) {
      insert.run(opt.category, opt.itemGroup, opt.optionValue);
    }
  });
  tx();
}

export function resetConfigOptionsToDefaults(category?: string): void {
  const tx = db.transaction(() => {
    if (category) {
      db.prepare('DELETE FROM config_options WHERE category = ?').run(category);
      const insert = db.prepare(
        'INSERT OR IGNORE INTO config_options (category, itemGroup, optionValue) VALUES (?, ?, ?)'
      );
      for (const opt of DEFAULT_CONFIG_OPTIONS.filter((o) => o.category === category)) {
        insert.run(opt.category, opt.itemGroup, opt.optionValue);
      }
    } else {
      db.prepare('DELETE FROM config_options').run();
      seedDefaultConfigOptions();
    }
  });
  tx();
}

export function ensureConfigOption(category: string, itemGroup: string, optionValue: string): boolean {
  const cleanVal = optionValue.trim();
  const cleanGroup = itemGroup.trim() || 'ALL';
  if (!cleanVal) return false;
  const existing = db
    .prepare('SELECT id FROM config_options WHERE category = ? AND itemGroup = ? AND LOWER(optionValue) = LOWER(?)')
    .get(category, cleanGroup, cleanVal);
  if (existing) return false;
  const res = db
    .prepare('INSERT OR IGNORE INTO config_options (category, itemGroup, optionValue) VALUES (?, ?, ?)')
    .run(category, cleanGroup, cleanVal);
  return res.changes > 0;
}

/**
 * Automatically creates the 16 standard branch locations (all floor = 'همکف')
 * and 6 patch panels (A..F, each 24 ports = 144 ports on 'رک سوئیچ‌ها').
 */
export function seedBranchDefaults(branchId: number, seedStandardLocations = true): void {
  const insertLoc = db.prepare(
    'INSERT INTO locations (branchId, name, floor, building, roomCode, isStorage, isDefault, locationType) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const insertNode = db.prepare(
    'INSERT INTO network_nodes (branchId, patchPanel, portNumber, nodeCode, status, connectedAssetId, connectedDeviceTitle, ipAddress, vlan, switchPort, locationOrUser, rackLocation) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );

  const tx = db.transaction(() => {
    if (seedStandardLocations) {
      for (const loc of STANDARD_LOCATIONS) {
        insertLoc.run(branchId, loc.name, loc.floor, loc.building, '', loc.isStorage, 1, loc.locationType);
      }
    }
    for (const panel of DEFAULT_PATCH_PANELS) {
      for (let port = 1; port <= 24; port++) {
        const nodeCode = `${panel}${String(port).padStart(2, '0')}`;
        insertNode.run(
          branchId,
          panel,
          port,
          nodeCode,
          'idle',
          null,
          '',
          '',
          '',
          '',
          '',
          'رک سوئیچ‌ها'
        );
      }
    }
  });
  tx();
}

export function seedStandardLocationsForBranch(branchId: number): number {
  const existing = db.prepare('SELECT id FROM locations WHERE branchId = ? AND TRIM(name) = ?');
  const insertLoc = db.prepare(
    'INSERT INTO locations (branchId, name, floor, building, roomCode, isStorage, isDefault, locationType) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
  );
  let added = 0;
  const tx = db.transaction(() => {
    for (const loc of STANDARD_LOCATIONS) {
      if (!existing.get(branchId, loc.name)) {
        insertLoc.run(branchId, loc.name, loc.floor, loc.building, '', loc.isStorage, loc.locationType);
        added++;
      }
    }
  });
  tx();
  return added;
}

export function createPatchPanelPorts(
  branchId: number,
  patchPanel: string,
  portCount: number,
  rackLocation: string
): number {
  const cleanPanel = patchPanel.trim().toUpperCase();
  const safeCount = Math.min(48, Math.max(1, Math.floor(portCount)));
  const cleanRack = rackLocation.trim() || 'رک سوئیچ‌ها';
  const existing = db.prepare(
    'SELECT id FROM network_nodes WHERE branchId = ? AND UPPER(patchPanel) = ? AND portNumber = ?'
  );
  const insert = db.prepare(
    'INSERT INTO network_nodes (branchId, patchPanel, portNumber, nodeCode, status, connectedAssetId, connectedDeviceTitle, ipAddress, vlan, switchPort, locationOrUser, rackLocation) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  let created = 0;
  const tx = db.transaction(() => {
    for (let port = 1; port <= safeCount; port++) {
      if (!existing.get(branchId, cleanPanel, port)) {
        const nodeCode = `${cleanPanel}${String(port).padStart(2, '0')}`;
        insert.run(branchId, cleanPanel, port, nodeCode, 'idle', null, '', '', '', '', '', cleanRack);
        created++;
      }
    }
  });
  tx();
  return created;
}
