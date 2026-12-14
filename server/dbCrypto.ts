import crypto from 'crypto';

const MAGIC_HEADER = Buffer.from('TNETDB01', 'ascii'); // 8 bytes
const SQLITE_HEADER = Buffer.from('SQLite format 3\0', 'ascii'); // 16 bytes
const IV_LENGTH = 12; // Standard 96-bit GCM nonce
const AUTH_TAG_LENGTH = 16; // 128-bit GCM authentication tag
const MIN_ENCRYPTED_SIZE = MAGIC_HEADER.length + IV_LENGTH + AUTH_TAG_LENGTH + SQLITE_HEADER.length;

const KDF_SALT = 'taminnet-yazd-sso-storage-envelope-v1';
const DEFAULT_STORAGE_DOMAIN = 'taminnet-desktop-sqlite-protection-v1';

declare const __TAMINNET_DB_KEY__: string | undefined;

let cachedDerivedKey: Buffer | null = null;
let cachedKeySeed = '';

function resolveKeySeed(explicitKey?: string): string {
  const fromArg = String(explicitKey || '').trim();
  if (fromArg) return fromArg;

  const fromBuild =
    typeof __TAMINNET_DB_KEY__ === 'string' ? __TAMINNET_DB_KEY__.trim() : '';
  if (fromBuild) return fromBuild;

  return DEFAULT_STORAGE_DOMAIN;
}

function getDerivedAesKey(explicitKey?: string): Buffer {
  const seed = resolveKeySeed(explicitKey);
  if (cachedDerivedKey && cachedKeySeed === seed) {
    return cachedDerivedKey;
  }
  const key = crypto.scryptSync(seed, KDF_SALT, 32, { N: 16384, r: 8, p: 1 });
  cachedDerivedKey = key;
  cachedKeySeed = seed;
  return key;
}

export function isEncryptedDbBuffer(buf: Buffer | Uint8Array): boolean {
  if (buf.length < MAGIC_HEADER.length) return false;
  return Buffer.from(buf.subarray(0, MAGIC_HEADER.length)).equals(MAGIC_HEADER);
}

export function isPlainSqliteBuffer(buf: Buffer | Uint8Array): boolean {
  if (buf.length < SQLITE_HEADER.length) return false;
  return Buffer.from(buf.subarray(0, SQLITE_HEADER.length)).equals(SQLITE_HEADER);
}

/**
 * Wraps a raw SQLite binary buffer in an authenticated AES-256-GCM envelope (`TNETDB01`).
 * Each save uses a fresh 96-bit random nonce so identical databases produce distinct ciphertexts.
 */
export function encryptDatabaseBuffer(plainSqlite: Buffer | Uint8Array, explicitKey?: string): Buffer {
  const plainBuf = Buffer.isBuffer(plainSqlite) ? plainSqlite : Buffer.from(plainSqlite);
  if (!isPlainSqliteBuffer(plainBuf)) {
    throw new Error('داده خروجی پایگاه داده ساختار معتبر SQLite ندارد و ذخیره نشد.');
  }

  const key = getDerivedAesKey(explicitKey);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(MAGIC_HEADER);

  const encrypted = Buffer.concat([cipher.update(plainBuf), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return Buffer.concat([MAGIC_HEADER, iv, authTag, encrypted]);
}

/**
 * Decodes an on-disk `taminnet.db` buffer:
 * - Encrypted `TNETDB01` envelope -> authenticates GCM tag & decrypts to plain SQLite buffer.
 * - Legacy plain `SQLite format 3` -> returns as-is with `wasLegacyPlain = true` so the caller can seamlessly upgrade on next save.
 * - Any tampered, truncated, or corrupted file -> throws a clear Persian integrity error.
 */
export function decodeDatabaseBuffer(
  fileBuffer: Buffer | Uint8Array,
  explicitKey?: string
): { sqliteBytes: Buffer; wasLegacyPlain: boolean } {
  const raw = Buffer.isBuffer(fileBuffer) ? fileBuffer : Buffer.from(fileBuffer);

  if (isPlainSqliteBuffer(raw)) {
    return { sqliteBytes: raw, wasLegacyPlain: true };
  }

  if (isEncryptedDbBuffer(raw)) {
    if (raw.length < MIN_ENCRYPTED_SIZE) {
      throw new Error(
        'فایل پایگاه داده taminnet.db ناقص یا آسیب‌دیده است. می‌توانید از فایل پشتیبان خودکار taminnet.db.bak یا نسخه بکاپ JSON بازیابی کنید.'
      );
    }

    const ivStart = MAGIC_HEADER.length;
    const tagStart = ivStart + IV_LENGTH;
    const dataStart = tagStart + AUTH_TAG_LENGTH;

    const iv = raw.subarray(ivStart, tagStart);
    const authTag = raw.subarray(tagStart, dataStart);
    const ciphertext = raw.subarray(dataStart);

    try {
      const key = getDerivedAesKey(explicitKey);
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAAD(MAGIC_HEADER);
      decipher.setAuthTag(authTag);

      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      if (!isPlainSqliteBuffer(decrypted)) {
        throw new Error('Decrypted payload is not a valid SQLite file.');
      }
      return { sqliteBytes: decrypted, wasLegacyPlain: false };
    } catch {
      throw new Error(
        'فایل پایگاه داده taminnet.db خارج از برنامه دستکاری یا خراب شده است و قابل بازگشایی نیست. لطفاً از فایل پشتیبان خودکار taminnet.db.bak یا بکاپ JSON استفاده کنید.'
      );
    }
  }

  throw new Error(
    'ساختار فایل taminnet.db معتبر نیست یا خارج از سامانه دستکاری شده است. لطفاً فایل پشتیبان سالم را جایگزین کنید.'
  );
}
