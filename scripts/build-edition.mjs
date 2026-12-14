import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const arg = String(process.argv[2] || 'branch').trim().toLowerCase();
if (arg !== 'branch' && arg !== 'hq') {
  console.error('Usage: node scripts/build-edition.mjs <branch|hq>');
  process.exit(1);
}

const isHq = arg === 'hq';
const edition = isHq ? 'HQ' : 'BRANCH';
const legacyEditionFile = path.resolve('electron', 'edition.json');
const baseConfigPath = path.resolve('electron-builder.json');
const tempConfigPath = path.resolve('electron-builder.edition.json');

// Remove legacy plain-text edition.json if it exists (edition is now compile-time locked)
if (fs.existsSync(legacyEditionFile)) {
  try {
    fs.unlinkSync(legacyEditionFile);
  } catch {
    // Ignore cleanup errors
  }
}

const baseConfig = JSON.parse(fs.readFileSync(baseConfigPath, 'utf-8'));

const editionConfig = {
  ...baseConfig,
  appId: isHq ? 'ir.tamin.taminnet.hq' : 'ir.tamin.taminnet.branch',
  productName: isHq ? 'TaminNet HQ' : 'TaminNet Branch',
  nsis: {
    ...(baseConfig.nsis || {}),
    shortcutName: isHq ? 'TaminNet HQ' : 'TaminNet Branch',
    artifactName: isHq
      ? 'TaminNet-HQ-Setup-${version}.exe'
      : 'TaminNet-Branch-Setup-${version}.exe',
  },
  portable: {
    ...(baseConfig.portable || {}),
    artifactName: isHq
      ? 'TaminNet-HQ-Portable-${version}.exe'
      : 'TaminNet-Branch-Portable-${version}.exe',
  },
};

fs.writeFileSync(tempConfigPath, JSON.stringify(editionConfig, null, 2) + '\n', 'utf-8');

try {
  console.log(`\n=== Building TaminNet v1.6.0 (${edition} Edition - Compile-Time Locked) ===\n`);
  execSync('npm run build', { stdio: 'inherit' });
  execSync('npm run build:server', {
    stdio: 'inherit',
    env: {
      ...process.env,
      TAMINNET_BUILD_EDITION: edition,
    },
  });
  execSync(`npx electron-builder --win --config "${tempConfigPath}"`, { stdio: 'inherit' });
  console.log(`\n=== Completed ${edition} build in release/ ===\n`);
} finally {
  if (fs.existsSync(tempConfigPath)) {
    try {
      fs.unlinkSync(tempConfigPath);
    } catch {
      // Ignore cleanup errors
    }
  }
}
