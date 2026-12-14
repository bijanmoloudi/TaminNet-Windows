#!/usr/bin/env node
/**
 * Developer / Lead IT Admin Utility for TaminNet Protected Databases (TNETDB01)
 * This script stays strictly in the developer source repository and is NEVER bundled into end-user EXEs.
 *
 * Usage:
 *   node scripts/db-tool.mjs status  <path/to/taminnet.db>
 *   node scripts/db-tool.mjs decrypt <path/to/taminnet.db> <output.sqlite>
 *   node scripts/db-tool.mjs encrypt <input.sqlite> <path/to/taminnet.db>
 *
 * Optional env:
 *   TAMINNET_DB_KEY=<custom-passphrase>  (only needed if builds used a custom key)
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const MAGIC_HEADER = Buffer.from('TNETDB01', 'ascii');
const SQLITE_HEADER = Buffer.from('SQLite format 3\0', 'ascii');
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const KDF_SALT = 'taminnet-yazd-sso-storage-envelope-v1';
const DEFAULT_STORAGE_DOMAIN = 'taminnet-desktop-sqlite-protection-v1';

function deriveKey() {
  const seed = String(process.env.TAMINNET_DB_KEY || '').trim() || DEFAULT_STORAGE_DOMAIN;
  return crypto.scryptSync(seed, KDF_SALT, 32, { N: 16384, r: 8, p: 1 });
}

function isEncrypted(buf) {
  return buf.length >= MAGIC_HEADER.length && buf.subarray(0, MAGIC_HEADER.length).equals(MAGIC_HEADER);
}

function isPlainSqlite(buf) {
  return buf.length >= SQLITE_HEADER.length && buf.subarray(0, SQLITE_HEADER.length).equals(SQLITE_HEADER);
}

function decryptBuf(raw) {
  if (isPlainSqlite(raw)) return { bytes: raw, legacy: true };
  if (!isEncrypted(raw)) {
    throw new Error('Unrecognized file format (neither TNETDB01 nor SQLite 3).');
  }
  const iv = raw.subarray(MAGIC_HEADER.length, MAGIC_HEADER.length + IV_LENGTH);
  const tag = raw.subarray(MAGIC_HEADER.length + IV_LENGTH, MAGIC_HEADER.length + IV_LENGTH + AUTH_TAG_LENGTH);
  const ciphertext = raw.subarray(MAGIC_HEADER.length + IV_LENGTH + AUTH_TAG_LENGTH);
  const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(), iv);
  decipher.setAAD(MAGIC_HEADER);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  if (!isPlainSqlite(plain)) {
    throw new Error('Decrypted bytes do not have a valid SQLite header.');
  }
  return { bytes: plain, legacy: false };
}

function encryptBuf(plain) {
  if (!isPlainSqlite(plain)) {
    throw new Error('Input file is not a valid SQLite 3 database.');
  }
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(), iv);
  cipher.setAAD(MAGIC_HEADER);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([MAGIC_HEADER, iv, tag, ciphertext]);
}

function usage() {
  console.log('Usage:');
  console.log('  node scripts/db-tool.mjs status  <taminnet.db>');
  console.log('  node scripts/db-tool.mjs decrypt <taminnet.db> <output.sqlite>');
  console.log('  node scripts/db-tool.mjs encrypt <input.sqlite> <taminnet.db>');
}

const [, , cmd, srcArg, dstArg] = process.argv;

if (!cmd || !srcArg) {
  usage();
  process.exit(1);
}

const srcPath = path.resolve(srcArg);
if (!fs.existsSync(srcPath)) {
  console.error(`File not found: ${srcPath}`);
  process.exit(1);
}

try {
  const raw = fs.readFileSync(srcPath);

  if (cmd === 'status') {
    if (isPlainSqlite(raw)) {
      console.log(`Status: LEGACY UNENCRYPTED SQLite 3 (${raw.length} bytes)`);
    } else if (isEncrypted(raw)) {
      const { bytes } = decryptBuf(raw);
      console.log(`Status: PROTECTED TNETDB01 (AES-256-GCM verified OK — ${raw.length} bytes encrypted, ${bytes.length} bytes SQLite)`);
    } else {
      console.error('Status: INVALID or CORRUPTED file.');
      process.exit(2);
    }
  } else if (cmd === 'decrypt') {
    if (!dstArg) {
      usage();
      process.exit(1);
    }
    const dstPath = path.resolve(dstArg);
    const { bytes, legacy } = decryptBuf(raw);
    fs.writeFileSync(dstPath, bytes);
    console.log(
      legacy
        ? `Input was already plain SQLite; copied to ${dstPath}`
        : `Decrypted verified SQLite database written to ${dstPath} (${bytes.length} bytes)`
    );
  } else if (cmd === 'encrypt') {
    if (!dstArg) {
      usage();
      process.exit(1);
    }
    const dstPath = path.resolve(dstArg);
    const sealed = encryptBuf(raw);
    fs.writeFileSync(dstPath, sealed);
    console.log(`Protected TNETDB01 database written to ${dstPath} (${sealed.length} bytes)`);
  } else {
    usage();
    process.exit(1);
  }
} catch (err) {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
