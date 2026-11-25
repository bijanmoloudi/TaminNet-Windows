import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import initSqlJs, { type BindParams, type Database as SqlJsDatabase, type SqlValue } from 'sql.js';

const CURRENT_DIR =
  typeof __dirname !== 'undefined'
    ? __dirname
    : path.dirname(fileURLToPath(import.meta.url));

const DATA_DIR = process.env.TAMINNET_DATA_DIR
  ? path.resolve(process.env.TAMINNET_DATA_DIR)
  : path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'taminnet.db');

function normalizeParams(params: unknown[]): SqlValue[] {
  return params.map((p) => {
    if (p === undefined || p === null) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    if (typeof p === 'number' || typeof p === 'string' || p instanceof Uint8Array) return p;
    return String(p);
  });
}

class SqlJsAdapter {
  private raw: SqlJsDatabase | null = null;
  private txDepth = 0;

  private ensureRaw(): SqlJsDatabase {
    if (!this.raw) {
      throw new Error('Database has not been initialized. Call await initDatabase() first.');
    }
    return this.raw;
  }

  async open(): Promise<void> {
    if (this.raw) return;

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

    const SQL = await initSqlJs(wasmBinary ? { wasmBinary } : undefined);
    if (fs.existsSync(DB_PATH)) {
      const fileData = fs.readFileSync(DB_PATH);
      this.raw = new SQL.Database(fileData);
    } else {
      this.raw = new SQL.Database();
    }
    this.raw.run('PRAGMA foreign_keys = ON;');
  }

  persist(): void {
    const raw = this.ensureRaw();
    const data = Buffer.from(raw.export());
    const tmpPath = `${DB_PATH}.tmp`;
    try {
      fs.writeFileSync(tmpPath, data);
      fs.renameSync(tmpPath, DB_PATH);
    } catch {
      fs.writeFileSync(DB_PATH, data);
    }
  }

  exec(sql: string): void {
    const raw = this.ensureRaw();
    raw.exec(sql);
    if (this.txDepth === 0) {
      this.persist();
    }
  }

  prepare(sql: string) {
    const self = this;
    return {
      get(...params: unknown[]): unknown {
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
          self.persist();
        }
        return { lastInsertRowid, changes };
      },
    };
  }

  transaction<T>(fn: () => T): () => T {
    return () => {
      const raw = this.ensureRaw();
      const isOuter = this.txDepth === 0;
      if (isOuter) raw.run('BEGIN TRANSACTION;');
      this.txDepth++;
      try {
        const result = fn();
        this.txDepth--;
        if (isOuter) {
          raw.run('COMMIT;');
          this.persist();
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
  }
}

export const db = new SqlJsAdapter();

export const STANDARD_LOCATIONS: Array<{ name: string; floor: string; isStorage: number }> = [
  { name: 'ریاست شعبه', floor: 'همکف', isStorage: 0 },
  { name: 'معاونت شعبه', floor: 'همکف', isStorage: 0 },
  { name: 'فناوری اطلاعات', floor: 'همکف', isStorage: 0 },
  { name: 'اتاق سرور', floor: 'همکف', isStorage: 0 },
  { name: 'وصول حق بیمه', floor: 'همکف', isStorage: 0 },
  { name: 'نام‌نویسی و حساب‌های انفرادی', floor: 'همکف', isStorage: 0 },
  { name: 'امور فنی بیمه‌شدگان', floor: 'همکف', isStorage: 0 },
  { name: 'امور فنی مستمری‌ها', floor: 'همکف', isStorage: 0 },
  { name: 'اجرائیات و مطالبات', floor: 'همکف', isStorage: 0 },
  { name: 'بازرسی کارگاه‌ها', floor: 'همکف', isStorage: 0 },
  { name: 'مالی و حسابداری', floor: 'همکف', isStorage: 0 },
  { name: 'اداری و دبیرخانه', floor: 'همکف', isStorage: 0 },
  { name: 'بایگانی و اسناد', floor: 'همکف', isStorage: 0 },
  { name: 'اتاق برق', floor: 'همکف', isStorage: 0 },
  { name: 'انبار فناوری اطلاعات', floor: 'همکف', isStorage: 1 },
  { name: 'انبار راکد و اسقاط', floor: 'همکف', isStorage: 1 },
];

export const DEFAULT_PATCH_PANELS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

export const DEFAULT_CONFIG_OPTIONS: Array<{ category: string; itemGroup: string; optionValue: string }> = [
  // BRAND by category (English)
  { category: 'BRAND', itemGroup: 'کامپیوتر', optionValue: 'HP' },
  { category: 'BRAND', itemGroup: 'کامپیوتر', optionValue: 'Dell' },
  { category: 'BRAND', itemGroup: 'کامپیوتر', optionValue: 'Lenovo' },
  { category: 'BRAND', itemGroup: 'کامپیوتر', optionValue: 'ASUS' },
  { category: 'BRAND', itemGroup: 'کامپیوتر', optionValue: 'MSI' },
  { category: 'BRAND', itemGroup: 'کامپیوتر', optionValue: 'Green' },
  { category: 'BRAND', itemGroup: 'کامپیوتر', optionValue: 'Acer' },

  { category: 'BRAND', itemGroup: 'مانیتور', optionValue: 'LG' },
  { category: 'BRAND', itemGroup: 'مانیتور', optionValue: 'Samsung' },
  { category: 'BRAND', itemGroup: 'مانیتور', optionValue: 'ASUS' },
  { category: 'BRAND', itemGroup: 'مانیتور', optionValue: 'HP' },
  { category: 'BRAND', itemGroup: 'مانیتور', optionValue: 'Dell' },
  { category: 'BRAND', itemGroup: 'مانیتور', optionValue: 'BenQ' },
  { category: 'BRAND', itemGroup: 'مانیتور', optionValue: 'AOC' },
  { category: 'BRAND', itemGroup: 'مانیتور', optionValue: 'Green' },

  { category: 'BRAND', itemGroup: 'چاپگر', optionValue: 'HP' },
  { category: 'BRAND', itemGroup: 'چاپگر', optionValue: 'Canon' },
  { category: 'BRAND', itemGroup: 'چاپگر', optionValue: 'Brother' },
  { category: 'BRAND', itemGroup: 'چاپگر', optionValue: 'Samsung' },
  { category: 'BRAND', itemGroup: 'چاپگر', optionValue: 'Epson' },
  { category: 'BRAND', itemGroup: 'چاپگر', optionValue: 'Kyocera' },
  { category: 'BRAND', itemGroup: 'چاپگر', optionValue: 'Lexmark' },

  { category: 'BRAND', itemGroup: 'اسکنر', optionValue: 'Kodak' },
  { category: 'BRAND', itemGroup: 'اسکنر', optionValue: 'Canon' },
  { category: 'BRAND', itemGroup: 'اسکنر', optionValue: 'Fujitsu' },
  { category: 'BRAND', itemGroup: 'اسکنر', optionValue: 'HP' },
  { category: 'BRAND', itemGroup: 'اسکنر', optionValue: 'Avision' },
  { category: 'BRAND', itemGroup: 'اسکنر', optionValue: 'Epson' },

  { category: 'BRAND', itemGroup: 'تلفن VoIP', optionValue: 'Cisco' },
  { category: 'BRAND', itemGroup: 'تلفن VoIP', optionValue: 'Yealink' },
  { category: 'BRAND', itemGroup: 'تلفن VoIP', optionValue: 'Grandstream' },
  { category: 'BRAND', itemGroup: 'تلفن VoIP', optionValue: 'Fanvil' },
  { category: 'BRAND', itemGroup: 'تلفن VoIP', optionValue: 'Panasonic' },

  { category: 'BRAND', itemGroup: 'یو‌پی‌اس', optionValue: 'Faran' },
  { category: 'BRAND', itemGroup: 'یو‌پی‌اس', optionValue: 'APC' },
  { category: 'BRAND', itemGroup: 'یو‌پی‌اس', optionValue: 'Alef' },
  { category: 'BRAND', itemGroup: 'یو‌پی‌اس', optionValue: 'Kstar' },
  { category: 'BRAND', itemGroup: 'یو‌پی‌اس', optionValue: 'Delta' },

  { category: 'BRAND', itemGroup: 'تجهیزات شبکه', optionValue: 'Cisco' },
  { category: 'BRAND', itemGroup: 'تجهیزات شبکه', optionValue: 'MikroTik' },
  { category: 'BRAND', itemGroup: 'تجهیزات شبکه', optionValue: 'D-Link' },
  { category: 'BRAND', itemGroup: 'تجهیزات شبکه', optionValue: 'TP-Link' },
  { category: 'BRAND', itemGroup: 'تجهیزات شبکه', optionValue: 'Huawei' },

  { category: 'BRAND', itemGroup: 'سایر', optionValue: 'HP' },
  { category: 'BRAND', itemGroup: 'سایر', optionValue: 'Logitech' },
  { category: 'BRAND', itemGroup: 'سایر', optionValue: 'Datalogic' },
  { category: 'BRAND', itemGroup: 'سایر', optionValue: 'Honeywell' },

  // MODEL by brand (English, realistic models)
  { category: 'MODEL', itemGroup: 'HP', optionValue: 'LaserJet Pro M402dn' },
  { category: 'MODEL', itemGroup: 'HP', optionValue: 'LaserJet Pro M404dn' },
  { category: 'MODEL', itemGroup: 'HP', optionValue: 'LaserJet P2055dn' },
  { category: 'MODEL', itemGroup: 'HP', optionValue: 'LaserJet 1320' },
  { category: 'MODEL', itemGroup: 'HP', optionValue: 'LaserJet Pro MFP M428fdn' },
  { category: 'MODEL', itemGroup: 'HP', optionValue: 'ProOne 400 G6' },
  { category: 'MODEL', itemGroup: 'HP', optionValue: 'ProBook 450 G8' },
  { category: 'MODEL', itemGroup: 'HP', optionValue: 'ProDesk 600 G5' },
  { category: 'MODEL', itemGroup: 'HP', optionValue: 'ScanJet Pro 3500 f1' },

  { category: 'MODEL', itemGroup: 'Canon', optionValue: 'i-SENSYS LBP6030' },
  { category: 'MODEL', itemGroup: 'Canon', optionValue: 'i-SENSYS MF237w' },
  { category: 'MODEL', itemGroup: 'Canon', optionValue: 'imageFORMULA DR-C240' },
  { category: 'MODEL', itemGroup: 'Canon', optionValue: 'imageFORMULA DR-M160II' },

  { category: 'MODEL', itemGroup: 'Brother', optionValue: 'HL-L2340DW' },
  { category: 'MODEL', itemGroup: 'Brother', optionValue: 'MFC-L2700DW' },

  { category: 'MODEL', itemGroup: 'Kodak', optionValue: 'i2420' },
  { category: 'MODEL', itemGroup: 'Kodak', optionValue: 'i2600' },
  { category: 'MODEL', itemGroup: 'Kodak', optionValue: 'S2050' },

  { category: 'MODEL', itemGroup: 'Fujitsu', optionValue: 'fi-7160' },
  { category: 'MODEL', itemGroup: 'Fujitsu', optionValue: 'fi-8170' },

  { category: 'MODEL', itemGroup: 'LG', optionValue: '20MK400H' },
  { category: 'MODEL', itemGroup: 'LG', optionValue: '22MK400H' },
  { category: 'MODEL', itemGroup: 'LG', optionValue: '24MP400' },
  { category: 'MODEL', itemGroup: 'LG', optionValue: '19M38A' },

  { category: 'MODEL', itemGroup: 'Samsung', optionValue: 'S22F350' },
  { category: 'MODEL', itemGroup: 'Samsung', optionValue: 'S24R350' },
  { category: 'MODEL', itemGroup: 'Samsung', optionValue: 'LS19A330' },
  { category: 'MODEL', itemGroup: 'Samsung', optionValue: 'ML-3710ND' },

  { category: 'MODEL', itemGroup: 'ASUS', optionValue: 'VA24EHE' },
  { category: 'MODEL', itemGroup: 'ASUS', optionValue: 'VP228HE' },
  { category: 'MODEL', itemGroup: 'ASUS', optionValue: 'VivoBook 15' },

  { category: 'MODEL', itemGroup: 'Lenovo', optionValue: 'ThinkCentre M70a' },
  { category: 'MODEL', itemGroup: 'Lenovo', optionValue: 'IdeaCentre AIO 3' },
  { category: 'MODEL', itemGroup: 'Lenovo', optionValue: 'ThinkPad E15' },

  { category: 'MODEL', itemGroup: 'Dell', optionValue: 'OptiPlex 7090' },
  { category: 'MODEL', itemGroup: 'Dell', optionValue: 'Latitude 5520' },
  { category: 'MODEL', itemGroup: 'Dell', optionValue: 'E2222H' },

  { category: 'MODEL', itemGroup: 'Cisco', optionValue: 'CP-7821' },
  { category: 'MODEL', itemGroup: 'Cisco', optionValue: 'CP-7841' },
  { category: 'MODEL', itemGroup: 'Cisco', optionValue: 'SPA504G' },
  { category: 'MODEL', itemGroup: 'Cisco', optionValue: 'Catalyst 2960-X' },
  { category: 'MODEL', itemGroup: 'Cisco', optionValue: 'Catalyst 9200L' },

  { category: 'MODEL', itemGroup: 'Yealink', optionValue: 'SIP-T31P' },
  { category: 'MODEL', itemGroup: 'Yealink', optionValue: 'SIP-T33G' },

  { category: 'MODEL', itemGroup: 'Grandstream', optionValue: 'GXP1625' },
  { category: 'MODEL', itemGroup: 'Grandstream', optionValue: 'GRP2602P' },

  { category: 'MODEL', itemGroup: 'Faran', optionValue: 'Blazer 1000VA' },
  { category: 'MODEL', itemGroup: 'Faran', optionValue: 'Blazer 1500VA' },
  { category: 'MODEL', itemGroup: 'Faran', optionValue: 'Tornado 3KVA' },

  { category: 'MODEL', itemGroup: 'APC', optionValue: 'Back-UPS 1100VA' },
  { category: 'MODEL', itemGroup: 'APC', optionValue: 'Smart-UPS 3000VA' },

  { category: 'MODEL', itemGroup: 'MikroTik', optionValue: 'RB3011UiAS' },
  { category: 'MODEL', itemGroup: 'MikroTik', optionValue: 'CRS326-24G' },

  // HARDWARE
  { category: 'HARDWARE', itemGroup: 'CPU_TYPE', optionValue: 'Celeron' },
  { category: 'HARDWARE', itemGroup: 'CPU_TYPE', optionValue: 'Pentium' },
  { category: 'HARDWARE', itemGroup: 'CPU_TYPE', optionValue: 'Core i3' },
  { category: 'HARDWARE', itemGroup: 'CPU_TYPE', optionValue: 'Core i5' },
  { category: 'HARDWARE', itemGroup: 'CPU_TYPE', optionValue: 'Core i7' },
  { category: 'HARDWARE', itemGroup: 'CPU_TYPE', optionValue: 'Core i9' },
  { category: 'HARDWARE', itemGroup: 'CPU_TYPE', optionValue: 'Ryzen 3' },
  { category: 'HARDWARE', itemGroup: 'CPU_TYPE', optionValue: 'Ryzen 5' },
  { category: 'HARDWARE', itemGroup: 'CPU_TYPE', optionValue: 'Ryzen 7' },
  { category: 'HARDWARE', itemGroup: 'CPU_TYPE', optionValue: 'Xeon' },

  { category: 'HARDWARE', itemGroup: 'CPU_SERIES', optionValue: 'Gen 4' },
  { category: 'HARDWARE', itemGroup: 'CPU_SERIES', optionValue: 'Gen 6' },
  { category: 'HARDWARE', itemGroup: 'CPU_SERIES', optionValue: 'Gen 8' },
  { category: 'HARDWARE', itemGroup: 'CPU_SERIES', optionValue: 'Gen 9' },
  { category: 'HARDWARE', itemGroup: 'CPU_SERIES', optionValue: 'Gen 10' },
  { category: 'HARDWARE', itemGroup: 'CPU_SERIES', optionValue: 'Gen 11' },
  { category: 'HARDWARE', itemGroup: 'CPU_SERIES', optionValue: 'Gen 12' },
  { category: 'HARDWARE', itemGroup: 'CPU_SERIES', optionValue: 'Gen 13' },
  { category: 'HARDWARE', itemGroup: 'CPU_SERIES', optionValue: 'Gen 14' },

  { category: 'HARDWARE', itemGroup: 'RAM_SIZE', optionValue: '4 GB' },
  { category: 'HARDWARE', itemGroup: 'RAM_SIZE', optionValue: '8 GB' },
  { category: 'HARDWARE', itemGroup: 'RAM_SIZE', optionValue: '16 GB' },
  { category: 'HARDWARE', itemGroup: 'RAM_SIZE', optionValue: '32 GB' },
  { category: 'HARDWARE', itemGroup: 'RAM_SIZE', optionValue: '64 GB' },

  { category: 'HARDWARE', itemGroup: 'STORAGE', optionValue: '256 GB SSD' },
  { category: 'HARDWARE', itemGroup: 'STORAGE', optionValue: '512 GB SSD' },
  { category: 'HARDWARE', itemGroup: 'STORAGE', optionValue: '1 TB SSD' },
  { category: 'HARDWARE', itemGroup: 'STORAGE', optionValue: '500 GB HDD' },
  { category: 'HARDWARE', itemGroup: 'STORAGE', optionValue: '1 TB HDD' },
  { category: 'HARDWARE', itemGroup: 'STORAGE', optionValue: '256 GB SSD + 1 TB HDD' },

  { category: 'HARDWARE', itemGroup: 'MOTHERBOARD', optionValue: 'ASUS PRIME H510M-K' },
  { category: 'HARDWARE', itemGroup: 'MOTHERBOARD', optionValue: 'ASUS PRIME H610M-K' },
  { category: 'HARDWARE', itemGroup: 'MOTHERBOARD', optionValue: 'ASUS PRIME H310M-R' },
  { category: 'HARDWARE', itemGroup: 'MOTHERBOARD', optionValue: 'GIGABYTE H410M S2H' },
  { category: 'HARDWARE', itemGroup: 'MOTHERBOARD', optionValue: 'GIGABYTE H610M H' },
  { category: 'HARDWARE', itemGroup: 'MOTHERBOARD', optionValue: 'MSI PRO H610M-E' },

  { category: 'HARDWARE', itemGroup: 'CASE_NAME', optionValue: 'Green Ava' },
  { category: 'HARDWARE', itemGroup: 'CASE_NAME', optionValue: 'Green Pars Evo' },
  { category: 'HARDWARE', itemGroup: 'CASE_NAME', optionValue: 'Green Oraman Plus' },
  { category: 'HARDWARE', itemGroup: 'CASE_NAME', optionValue: 'Green Hiwa' },
  { category: 'HARDWARE', itemGroup: 'CASE_NAME', optionValue: 'Tsco TC 4488' },
  { category: 'HARDWARE', itemGroup: 'CASE_NAME', optionValue: 'Master Tech' },

  { category: 'HARDWARE', itemGroup: 'MONITOR_SIZE', optionValue: '19 اینچ' },
  { category: 'HARDWARE', itemGroup: 'MONITOR_SIZE', optionValue: '20 اینچ' },
  { category: 'HARDWARE', itemGroup: 'MONITOR_SIZE', optionValue: '22 اینچ' },
  { category: 'HARDWARE', itemGroup: 'MONITOR_SIZE', optionValue: '24 اینچ' },
  { category: 'HARDWARE', itemGroup: 'MONITOR_SIZE', optionValue: '27 اینچ' },

  { category: 'HARDWARE', itemGroup: 'UPS_RATING', optionValue: '650 VA' },
  { category: 'HARDWARE', itemGroup: 'UPS_RATING', optionValue: '1000 VA' },
  { category: 'HARDWARE', itemGroup: 'UPS_RATING', optionValue: '1500 VA' },
  { category: 'HARDWARE', itemGroup: 'UPS_RATING', optionValue: '2000 VA' },
  { category: 'HARDWARE', itemGroup: 'UPS_RATING', optionValue: '3000 VA' },
  { category: 'HARDWARE', itemGroup: 'UPS_RATING', optionValue: '6 KVA' },
  { category: 'HARDWARE', itemGroup: 'UPS_RATING', optionValue: '10 KVA' },

  // JOB_ROLE
  { category: 'JOB_ROLE', itemGroup: 'ALL', optionValue: 'رئیس شعبه' },
  { category: 'JOB_ROLE', itemGroup: 'ALL', optionValue: 'معاون شعبه' },
  { category: 'JOB_ROLE', itemGroup: 'ALL', optionValue: 'مسئول فناوری اطلاعات' },
  { category: 'JOB_ROLE', itemGroup: 'ALL', optionValue: 'رئیس واحد' },
  { category: 'JOB_ROLE', itemGroup: 'ALL', optionValue: 'کارشناس ارشد' },
  { category: 'JOB_ROLE', itemGroup: 'ALL', optionValue: 'کارشناس' },
  { category: 'JOB_ROLE', itemGroup: 'ALL', optionValue: 'متصدی امور دفتری' },
  { category: 'JOB_ROLE', itemGroup: 'ALL', optionValue: 'بازرس کارگاه' },
  { category: 'JOB_ROLE', itemGroup: 'ALL', optionValue: 'مأمور اجرائیات' },

  // RACK
  { category: 'RACK', itemGroup: 'ALL', optionValue: 'رک شعبه اصلی' },
  { category: 'RACK', itemGroup: 'ALL', optionValue: 'رک سوئیچ‌ها' },
  { category: 'RACK', itemGroup: 'ALL', optionValue: 'رک شعبه ادغامی' },

  // REPAIR_TYPE
  { category: 'REPAIR_TYPE', itemGroup: 'ALL', optionValue: 'سخت‌افزاری' },
  { category: 'REPAIR_TYPE', itemGroup: 'ALL', optionValue: 'نرم‌افزاری و سیستم‌عامل' },
  { category: 'REPAIR_TYPE', itemGroup: 'ALL', optionValue: 'سرویس دوره‌ای و گردگیری' },
  { category: 'REPAIR_TYPE', itemGroup: 'ALL', optionValue: 'تعویض قطعه' },
  { category: 'REPAIR_TYPE', itemGroup: 'ALL', optionValue: 'تعمیر فیوزر و مکانیزم چاپ' },
  { category: 'REPAIR_TYPE', itemGroup: 'ALL', optionValue: 'تعمیر باتری و برد UPS' },
  { category: 'REPAIR_TYPE', itemGroup: 'ALL', optionValue: 'عیب‌یابی شبکه' },

  // REPAIR_VENDOR
  { category: 'REPAIR_VENDOR', itemGroup: 'ALL', optionValue: 'واحد فناوری اطلاعات شعبه' },
  { category: 'REPAIR_VENDOR', itemGroup: 'ALL', optionValue: 'اداره فناوری اطلاعات استان' },
  { category: 'REPAIR_VENDOR', itemGroup: 'ALL', optionValue: 'شرکت پیمانکار نگهداری' },
  { category: 'REPAIR_VENDOR', itemGroup: 'ALL', optionValue: 'مرکز تعمیرات مجاز' },

  // TRANSFER_REASON
  { category: 'TRANSFER_REASON', itemGroup: 'ALL', optionValue: 'تحویل اولیه به همکار' },
  { category: 'TRANSFER_REASON', itemGroup: 'ALL', optionValue: 'جابجایی داخلی واحد' },
  { category: 'TRANSFER_REASON', itemGroup: 'ALL', optionValue: 'تغییر سمت یا انتقال همکار' },
  { category: 'TRANSFER_REASON', itemGroup: 'ALL', optionValue: 'جایگزینی تجهیز معیوب' },
  { category: 'TRANSFER_REASON', itemGroup: 'ALL', optionValue: 'عودت به انبار فناوری اطلاعات' },
  { category: 'TRANSFER_REASON', itemGroup: 'ALL', optionValue: 'ارسال به انبار راکد و اسقاط' },

  // CONSUMABLE_CAT
  { category: 'CONSUMABLE_CAT', itemGroup: 'ALL', optionValue: 'کارتریج و تونر' },
  { category: 'CONSUMABLE_CAT', itemGroup: 'ALL', optionValue: 'قطعات شبکه و پچ‌کورد' },
  { category: 'CONSUMABLE_CAT', itemGroup: 'ALL', optionValue: 'کابل و تبدیل' },
  { category: 'CONSUMABLE_CAT', itemGroup: 'ALL', optionValue: 'ماوس و کیبورد' },
  { category: 'CONSUMABLE_CAT', itemGroup: 'ALL', optionValue: 'قطعات سخت‌افزاری' },
  { category: 'CONSUMABLE_CAT', itemGroup: 'ALL', optionValue: 'باتری UPS' },
  { category: 'CONSUMABLE_CAT', itemGroup: 'ALL', optionValue: 'سایر مصرفی‌ها' },

  // CONSUMABLE_UNIT
  { category: 'CONSUMABLE_UNIT', itemGroup: 'ALL', optionValue: 'عدد' },
  { category: 'CONSUMABLE_UNIT', itemGroup: 'ALL', optionValue: 'بسته' },
  { category: 'CONSUMABLE_UNIT', itemGroup: 'ALL', optionValue: 'کارتن' },
  { category: 'CONSUMABLE_UNIT', itemGroup: 'ALL', optionValue: 'متر' },
  { category: 'CONSUMABLE_UNIT', itemGroup: 'ALL', optionValue: 'حلقه' },
  { category: 'CONSUMABLE_UNIT', itemGroup: 'ALL', optionValue: 'جفت' },
];

export async function initDatabase(): Promise<void> {
  await db.open();
  db.exec(`
    CREATE TABLE IF NOT EXISTS branches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branchCode TEXT NOT NULL DEFAULT '',
      branchName TEXT NOT NULL,
      province TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      orgTitle TEXT NOT NULL DEFAULT 'سازمان تأمین اجتماعی',
      itOfficerName TEXT NOT NULL DEFAULT '',
      subnetPrefix TEXT NOT NULL DEFAULT '',
      createdAt INTEGER NOT NULL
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
      ipAddress TEXT NOT NULL DEFAULT '',
      macAddress TEXT NOT NULL DEFAULT '',
      voipExtension TEXT NOT NULL DEFAULT '',
      isNetworkEnabled INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'فعال',
      currentEmployeeId INTEGER,
      currentEmployeeName TEXT NOT NULL DEFAULT '',
      currentLocationName TEXT NOT NULL DEFAULT '',
      assignedDate INTEGER,
      lastMaintenanceDate INTEGER,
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
      repairLocation TEXT NOT NULL DEFAULT 'داخل شعبه',
      vendorOrServiceCenter TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'عادی',
      status TEXT NOT NULL DEFAULT 'ثبت شده',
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
      ipAddress TEXT NOT NULL DEFAULT '',
      vlan TEXT NOT NULL DEFAULT '',
      switchPort TEXT NOT NULL DEFAULT '',
      locationOrUser TEXT NOT NULL DEFAULT '',
      rackLocation TEXT NOT NULL DEFAULT 'رک شعبه اصلی',
      FOREIGN KEY (branchId) REFERENCES branches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS consumables (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branchId INTEGER NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '',
      compatibleModel TEXT NOT NULL DEFAULT '',
      quantity INTEGER NOT NULL DEFAULT 0,
      minThreshold INTEGER NOT NULL DEFAULT 2,
      unit TEXT NOT NULL DEFAULT 'عدد',
      notes TEXT NOT NULL DEFAULT '',
      updatedAt INTEGER NOT NULL,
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
      FOREIGN KEY (branchId) REFERENCES branches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS config_options (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      itemGroup TEXT NOT NULL DEFAULT 'ALL',
      optionValue TEXT NOT NULL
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

  // Zero Fake Data: Seed ONLY editable base definitions (config_options) if empty
  const countRow = db.prepare('SELECT COUNT(*) as c FROM config_options').get() as { c: number };
  if (countRow.c === 0) {
    seedDefaultConfigOptions();
  }
}

export function seedDefaultConfigOptions(): void {
  const insert = db.prepare(
    'INSERT INTO config_options (category, itemGroup, optionValue) VALUES (?, ?, ?)'
  );
  const exists = db.prepare(
    'SELECT id FROM config_options WHERE category = ? AND itemGroup = ? AND optionValue = ?'
  );
  const tx = db.transaction(() => {
    for (const opt of DEFAULT_CONFIG_OPTIONS) {
      if (!exists.get(opt.category, opt.itemGroup, opt.optionValue)) {
        insert.run(opt.category, opt.itemGroup, opt.optionValue);
      }
    }
  });
  tx();
}

export function resetConfigOptionsToDefaults(category?: string): void {
  const tx = db.transaction(() => {
    if (category) {
      db.prepare('DELETE FROM config_options WHERE category = ?').run(category);
      const insert = db.prepare(
        'INSERT INTO config_options (category, itemGroup, optionValue) VALUES (?, ?, ?)'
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
  db.prepare('INSERT INTO config_options (category, itemGroup, optionValue) VALUES (?, ?, ?)').run(
    category,
    cleanGroup,
    cleanVal
  );
  return true;
}

/**
 * Automatically creates the 16 standard branch locations (all floor = 'همکف')
 * and 6 patch panels (A..F, each 24 ports = 144 ports on 'رک شعبه اصلی').
 */
export function seedBranchDefaults(branchId: number): void {
  const insertLoc = db.prepare(
    'INSERT INTO locations (branchId, name, floor, building, roomCode, isStorage, isDefault) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const insertNode = db.prepare(
    'INSERT INTO network_nodes (branchId, patchPanel, portNumber, nodeCode, status, connectedAssetId, connectedDeviceTitle, ipAddress, vlan, switchPort, locationOrUser, rackLocation) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );

  const tx = db.transaction(() => {
    for (const loc of STANDARD_LOCATIONS) {
      insertLoc.run(branchId, loc.name, loc.floor, '', '', loc.isStorage, 1);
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
          'رک شعبه اصلی'
        );
      }
    }
  });
  tx();
}

export function createPatchPanelPorts(
  branchId: number,
  patchPanel: string,
  portCount: number,
  rackLocation: string
): number {
  const cleanPanel = patchPanel.trim().toUpperCase();
  const safeCount = Math.min(48, Math.max(1, Math.floor(portCount)));
  const cleanRack = rackLocation.trim() || 'رک شعبه اصلی';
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
