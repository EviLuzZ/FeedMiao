import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const webDir = path.join(__dirname, 'web');
const srcIcon = path.join(rootDir, 'public', 'app-icon.png');
const dstIcon = path.join(__dirname, 'icon.png');
const appInfoPath = path.join(rootDir, 'src', 'lib', 'appInfo.ts');
const pkgPath = path.join(__dirname, 'package.json');

if (!fs.existsSync(distDir)) {
  throw new Error('La cartella dist/ non esiste. Esegui prima "npm run build" nella root.');
}

fs.rmSync(webDir, { recursive: true, force: true });
fs.cpSync(distDir, webDir, { recursive: true });

if (!fs.existsSync(srcIcon)) {
  throw new Error('Icona non trovata in public/app-icon.png');
}
fs.copyFileSync(srcIcon, dstIcon);

const appInfo = fs.readFileSync(appInfoPath, 'utf8');
const match = appInfo.match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
const version = match ? match[1].trim() : '1.0.0';

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
pkg.version = version;
fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

if (process.env.GITHUB_ENV) {
  fs.appendFileSync(process.env.GITHUB_ENV, `APP_VERSION=${version}\n`, 'utf8');
}

console.log(`Prepared desktop assets for FeedMiao v${version}`);
