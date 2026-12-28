'use strict';

const {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  ipcMain,
  nativeImage,
  screen,
  shell,
} = require('electron');
const dns = require('node:dns').promises;
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const path = require('node:path');

const WIDGET_WIDTH = 396;
const WIDGET_HEIGHT = 660;
const EXPANDED_WIDTH = 780;
const EXPANDED_HEIGHT = 760;
const MIN_WIDTH = 320;
const MIN_HEIGHT = 440;
const DEFAULT_PORT = 47823;
const MAX_PORT_TRIES = 12;
const FETCH_TIMEOUT_MS = 12000;
const MAX_FETCH_BYTES = 4 * 1024 * 1024;
const MAX_REDIRECTS = 6;
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36';
const AMAZON_MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

let mainWindow = null;
let tray = null;
let staticServer = null;
let localOrigin = '';
let isQuitting = false;
let saveBoundsTimer = null;

// In-memory cookie jar scoped exclusively for Amazon redirects
const amazonCookies = new Map();

function getStateFilePath() {
  return path.join(app.getPath('userData'), 'widget-state.json');
}

function loadWidgetState() {
  try {
    const raw = fs.readFileSync(getStateFilePath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed;
  } catch {
    return {};
  }
}

let widgetState = {
  alwaysOnTop: false,
  expanded: false,
  x: null,
  y: null,
  width: WIDGET_WIDTH,
  height: WIDGET_HEIGHT,
};

function saveWidgetState() {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(getStateFilePath(), JSON.stringify(widgetState, null, 2), 'utf8');
  } catch {
    // Non-fatal
  }
}

function scheduleSaveState() {
  if (saveBoundsTimer) clearTimeout(saveBoundsTimer);
  saveBoundsTimer = setTimeout(() => {
    saveBoundsTimer = null;
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isMinimized()) {
      const b = mainWindow.getBounds();
      widgetState.x = b.x;
      widgetState.y = b.y;
      widgetState.width = b.width;
      widgetState.height = b.height;
    }
    saveWidgetState();
  }, 350);
}

function getDefaultBottomRightBounds(width, height) {
  const display = screen.getPrimaryDisplay();
  const area = display.workArea;
  const w = Math.min(width, area.width - 24);
  const h = Math.min(height, area.height - 24);
  return {
    width: Math.max(MIN_WIDTH, w),
    height: Math.max(MIN_HEIGHT, h),
    x: area.x + area.width - w - 18,
    y: area.y + area.height - h - 18,
  };
}

function ensureBoundsOnScreen(bounds) {
  if (
    typeof bounds.x !== 'number' ||
    typeof bounds.y !== 'number' ||
    !Number.isFinite(bounds.x) ||
    !Number.isFinite(bounds.y)
  ) {
    return getDefaultBottomRightBounds(bounds.width || WIDGET_WIDTH, bounds.height || WIDGET_HEIGHT);
  }
  const displays = screen.getAllDisplays();
  const visible = displays.some((d) => {
    const wa = d.workArea;
    return (
      bounds.x + 80 > wa.x &&
      bounds.x < wa.x + wa.width - 80 &&
      bounds.y + 40 > wa.y &&
      bounds.y < wa.y + wa.height - 40
    );
  });
  if (!visible) {
    return getDefaultBottomRightBounds(bounds.width || WIDGET_WIDTH, bounds.height || WIDGET_HEIGHT);
  }
  return {
    x: bounds.x,
    y: bounds.y,
    width: Math.max(MIN_WIDTH, Math.round(bounds.width || WIDGET_WIDTH)),
    height: Math.max(MIN_HEIGHT, Math.round(bounds.height || WIDGET_HEIGHT)),
  };
}

function isSafeExternalUrl(raw) {
  if (typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isBlockedIp(ip) {
  if (!ip || typeof ip !== 'string') return true;
  const clean = ip.toLowerCase().trim();
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd') || /^fe[89ab][0-9a-f]:/.test(clean)) return true;
    if (clean.startsWith('::ffff:')) {
      return isBlockedIp(clean.slice(7));
    }
    return false;
  }
  return true;
}

async function validateOutboundUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('URL non valido.');
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('URL malformato.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Protocollo non consentito.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Indirizzo locale non consentito.');
  }
  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) {
      throw new Error('Indirizzo privato non consentito.');
    }
    return parsed;
  }
  const records = await dns.lookup(hostname, { all: true, verbatim: true });
  if (!records || records.length === 0) {
    throw new Error('Impossibile risolvere il dominio.');
  }
  for (const rec of records) {
    if (isBlockedIp(rec.address)) {
      throw new Error('Indirizzo di destinazione non consentito.');
    }
  }
  return parsed;
}

function isAmazonHost(hostname) {
  return /(^|\.)amazon\.[a-z.]{2,}$/i.test(hostname) || /(^|\.)amzn\.(to|eu|in|asia)$/i.test(hostname);
}

function getCookieHeader(hostname) {
  if (!isAmazonHost(hostname)) return '';
  const pairs = [];
  for (const [domain, map] of amazonCookies.entries()) {
    if (hostname === domain || hostname.endsWith(`.${domain}`)) {
      for (const [k, v] of map.entries()) {
        pairs.push(`${k}=${v}`);
      }
    }
  }
  return pairs.join('; ');
}

function storeSetCookies(hostname, setCookieHeaders) {
  if (!isAmazonHost(hostname) || !Array.isArray(setCookieHeaders)) return;
  const domainKey = hostname.replace(/^www\./i, '');
  let jar = amazonCookies.get(domainKey);
  if (!jar) {
    jar = new Map();
    amazonCookies.set(domainKey, jar);
  }
  for (const raw of setCookieHeaders) {
    const firstPart = String(raw).split(';')[0];
    const eq = firstPart.indexOf('=');
    if (eq <= 0) continue;
    const name = firstPart.slice(0, eq).trim();
    const val = firstPart.slice(eq + 1).trim();
    if (name && (jar.has(name) || jar.size < 40)) {
      jar.set(name, val);
    }
  }
}

function singleHttpRequest(parsedUrl, acceptHeader) {
  return new Promise((resolve, reject) => {
    const client = parsedUrl.protocol === 'https:' ? https : http;
    const isAmz = isAmazonHost(parsedUrl.hostname);
    const headers = {
      'User-Agent': isAmz ? AMAZON_MOBILE_UA : DESKTOP_UA,
      Accept: acceptHeader || 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'it-IT,it;q=0.9,en;q=0.8',
      'Accept-Encoding': 'identity',
      'Cache-Control': 'no-cache',
    };
    const cookieHeader = getCookieHeader(parsedUrl.hostname);
    if (cookieHeader) {
      headers.Cookie = cookieHeader;
    }

    const req = client.request(
      {
        protocol: parsedUrl.protocol,
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || (parsedUrl.protocol === 'https:' ? 443 : 80),
        path: parsedUrl.pathname + parsedUrl.search,
        method: 'GET',
        headers,
        timeout: FETCH_TIMEOUT_MS,
      },
      (res) => {
        storeSetCookies(parsedUrl.hostname, res.headers['set-cookie']);
        const statusCode = res.statusCode || 0;
        if (
          statusCode >= 300 &&
          statusCode < 400 &&
          typeof res.headers.location === 'string' &&
          res.headers.location.trim()
        ) {
          res.resume();
          resolve({
            redirect: res.headers.location.trim(),
            statusCode,
          });
          return;
        }

        const chunks = [];
        let total = 0;
        let overflowed = false;
        res.on('data', (chunk) => {
          total += chunk.length;
          if (total > MAX_FETCH_BYTES) {
            overflowed = true;
            req.destroy(new Error('Risposta troppo grande.'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          if (overflowed) {
            return;
          }
          const buffer = Buffer.concat(chunks);
          const contentType = String(res.headers['content-type'] || '');
          let text;
          if (/charset\s*=\s*(iso-8859-1|latin1|windows-1252)/i.test(contentType)) {
            text = buffer.toString('latin1');
          } else {
            text = buffer.toString('utf8');
          }
          resolve({
            statusCode,
            retryAfter: typeof res.headers['retry-after'] === 'string' ? res.headers['retry-after'] : undefined,
            contentType,
            text,
            finalUrl: parsedUrl.toString(),
          });
        });
        res.on('error', reject);
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Tempo scaduto durante il caricamento.'));
    });
    req.on('error', reject);
    req.end();
  });
}

async function performSafeFetch(rawUrl, acceptHeader) {
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const parsed = await validateOutboundUrl(currentUrl);
    const result = await singleHttpRequest(parsed, acceptHeader);
    if (result.redirect) {
      currentUrl = new URL(result.redirect, parsed).toString();
      continue;
    }
    if (result.statusCode < 200 || result.statusCode >= 300) {
      return {
        ok: false,
        status: result.statusCode,
        retryAfter: result.retryAfter,
        finalUrl: result.finalUrl,
        error: `Il sito ha risposto con errore HTTP ${result.statusCode}.`,
      };
    }
    return {
      ok: true,
      status: result.statusCode,
      finalUrl: result.finalUrl,
      contentType: result.contentType,
      text: result.text,
    };
  }
  return {
    ok: false,
    error: 'Troppi reindirizzamenti.',
  };
}

function getWebRoot() {
  return path.join(__dirname, 'web');
}

function getIconPath(ext) {
  const candidate = path.join(__dirname, `icon.${ext}`);
  if (fs.existsSync(candidate)) return candidate;
  const fallback = path.join(getWebRoot(), 'app-icon.png');
  return fs.existsSync(fallback) ? fallback : undefined;
}

function listenOnPort(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.removeListener('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, '127.0.0.1');
  });
}

async function startLocalStaticServer() {
  const webRoot = path.resolve(getWebRoot());
  const server = http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      res.end();
      return;
    }
    let reqPath = '/';
    try {
      const u = new URL(req.url || '/', 'http://localhost');
      reqPath = decodeURIComponent(u.pathname);
    } catch {
      res.writeHead(400);
      res.end();
      return;
    }

    if (reqPath.startsWith('/api/')) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Offline desktop mode' }));
      return;
    }

    const relative = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
    let resolved = path.resolve(webRoot, relative);
    if (!resolved.startsWith(webRoot + path.sep) && resolved !== webRoot) {
      res.writeHead(403);
      res.end();
      return;
    }

    if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
      resolved = path.join(webRoot, 'index.html');
    }

    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(resolved);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(500);
      }
      res.end();
    });
    stream.pipe(res);
  });

  for (let i = 0; i < MAX_PORT_TRIES; i++) {
    const port = DEFAULT_PORT + i;
    try {
      await listenOnPort(server, port);
      staticServer = server;
      localOrigin = `http://localhost:${port}`;
      return localOrigin;
    } catch {
      // Try next port
    }
  }
  await listenOnPort(server, 0);
  const addr = server.address();
  staticServer = server;
  localOrigin = `http://localhost:${addr.port}`;
  return localOrigin;
}

function getAutoStartEnabled() {
  try {
    return Boolean(app.getLoginItemSettings().openAtLogin);
  } catch {
    return false;
  }
}

function setAutoStartEnabled(enabled) {
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      openAsHidden: false,
    });
  } catch {
    // Non-fatal on unsupported dev environments
  }
  broadcastDesktopState();
  updateTrayMenu();
}

function getPublicDesktopState() {
  return {
    alwaysOnTop: Boolean(widgetState.alwaysOnTop),
    expanded: Boolean(widgetState.expanded),
    autoStart: getAutoStartEnabled(),
  };
}

function broadcastDesktopState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('feedmiao:state-changed', getPublicDesktopState());
}

function showWidgetWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function toggleWidgetVisibility() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isVisible() && !mainWindow.isMinimized()) {
    mainWindow.hide();
  } else {
    showWidgetWindow();
  }
}

function setAlwaysOnTopState(enabled) {
  widgetState.alwaysOnTop = Boolean(enabled);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setAlwaysOnTop(widgetState.alwaysOnTop, 'floating');
  }
  saveWidgetState();
  broadcastDesktopState();
  updateTrayMenu();
}

function setExpandedState(expanded) {
  widgetState.expanded = Boolean(expanded);
  if (mainWindow && !mainWindow.isDestroyed()) {
    const cur = mainWindow.getBounds();
    const display = screen.getDisplayMatching(cur);
    const wa = display.workArea;
    const targetW = Math.min(widgetState.expanded ? EXPANDED_WIDTH : WIDGET_WIDTH, wa.width - 24);
    const targetH = Math.min(widgetState.expanded ? EXPANDED_HEIGHT : WIDGET_HEIGHT, wa.height - 24);
    const rightEdge = Math.min(wa.x + wa.width - 12, cur.x + cur.width);
    const bottomEdge = Math.min(wa.y + wa.height - 12, cur.y + cur.height);
    const nextX = Math.max(wa.x + 12, rightEdge - targetW);
    const nextY = Math.max(wa.y + 12, bottomEdge - targetH);
    mainWindow.setBounds({ x: nextX, y: nextY, width: targetW, height: targetH }, true);
  }
  scheduleSaveState();
  broadcastDesktopState();
  updateTrayMenu();
}

function resetWidgetPosition() {
  const w = widgetState.expanded ? EXPANDED_WIDTH : WIDGET_WIDTH;
  const h = widgetState.expanded ? EXPANDED_HEIGHT : WIDGET_HEIGHT;
  const next = getDefaultBottomRightBounds(w, h);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setBounds(next, true);
    showWidgetWindow();
  }
  widgetState.x = next.x;
  widgetState.y = next.y;
  widgetState.width = next.width;
  widgetState.height = next.height;
  saveWidgetState();
}

function updateTrayMenu() {
  if (!tray) return;
  const visible = mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible();
  const menu = Menu.buildFromTemplate([
    {
      label: visible ? 'Nascondi widget' : 'Mostra widget',
      click: () => toggleWidgetVisibility(),
    },
    { type: 'separator' },
    {
      label: 'Sempre in primo piano',
      type: 'checkbox',
      checked: Boolean(widgetState.alwaysOnTop),
      click: (item) => setAlwaysOnTopState(item.checked),
    },
    {
      label: 'Finestra espansa',
      type: 'checkbox',
      checked: Boolean(widgetState.expanded),
      click: (item) => setExpandedState(item.checked),
    },
    {
      label: 'Avvia con Windows',
      type: 'checkbox',
      checked: getAutoStartEnabled(),
      click: (item) => setAutoStartEnabled(item.checked),
    },
    {
      label: 'Riporta in basso a destra',
      click: () => resetWidgetPosition(),
    },
    { type: 'separator' },
    {
      label: 'Esci da FeedMiao',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function createTray() {
  const iconFile = getIconPath('png') || getIconPath('ico');
  const icon = iconFile ? nativeImage.createFromPath(iconFile) : nativeImage.createEmpty();
  const trayIcon =
    !icon.isEmpty() && process.platform === 'win32'
      ? icon.resize({ width: 16, height: 16 })
      : icon;
  tray = new Tray(trayIcon);
  tray.setToolTip('FeedMiao Widget');
  tray.on('click', () => toggleWidgetVisibility());
  tray.on('double-click', () => showWidgetWindow());
  updateTrayMenu();
}

function createMainWindow() {
  const saved = loadWidgetState();
  widgetState = {
    alwaysOnTop: Boolean(saved.alwaysOnTop),
    expanded: Boolean(saved.expanded),
    x: saved.x,
    y: saved.y,
    width: typeof saved.width === 'number' ? saved.width : WIDGET_WIDTH,
    height: typeof saved.height === 'number' ? saved.height : WIDGET_HEIGHT,
  };
  const bounds = ensureBoundsOnScreen(widgetState);

  mainWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    frame: false,
    resizable: true,
    minimizable: true,
    maximizable: false,
    fullscreenable: false,
    show: false,
    alwaysOnTop: widgetState.alwaysOnTop,
    backgroundColor: '#120d18',
    title: 'FeedMiao',
    icon: getIconPath('ico') || getIconPath('png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  if (widgetState.alwaysOnTop) {
    mainWindow.setAlwaysOnTop(true, 'floating');
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    updateTrayMenu();
  });

  mainWindow.on('show', () => updateTrayMenu());
  mainWindow.on('hide', () => updateTrayMenu());
  mainWindow.on('move', scheduleSaveState);
  mainWindow.on('resize', scheduleSaveState);

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
      updateTrayMenu();
    } else {
      if (saveBoundsTimer) {
        clearTimeout(saveBoundsTimer);
        saveBoundsTimer = null;
      }
      if (!mainWindow.isDestroyed() && !mainWindow.isMinimized()) {
        const b = mainWindow.getBounds();
        widgetState.x = b.x;
        widgetState.y = b.y;
        widgetState.width = b.width;
        widgetState.height = b.height;
      }
      saveWidgetState();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith(localOrigin)) {
      event.preventDefault();
      if (isSafeExternalUrl(targetUrl)) {
        void shell.openExternal(targetUrl);
      }
    }
  });

  void mainWindow.loadURL(`${localOrigin}/?widget=1`);
}

function registerIpcHandlers() {
  ipcMain.handle('feedmiao:get-state', () => getPublicDesktopState());

  ipcMain.handle('feedmiao:toggle-pin', () => {
    setAlwaysOnTopState(!widgetState.alwaysOnTop);
    return getPublicDesktopState();
  });

  ipcMain.handle('feedmiao:toggle-expand', () => {
    setExpandedState(!widgetState.expanded);
    return getPublicDesktopState();
  });

  ipcMain.handle('feedmiao:toggle-autostart', () => {
    setAutoStartEnabled(!getAutoStartEnabled());
    return getPublicDesktopState();
  });

  ipcMain.handle('feedmiao:minimize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
  });

  ipcMain.handle('feedmiao:hide', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
    updateTrayMenu();
  });

  ipcMain.handle('feedmiao:open-external', (_event, url) => {
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url);
      return true;
    }
    return false;
  });

  ipcMain.handle('feedmiao:sync-theme', (_event, theme) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (theme === 'amoled') {
      mainWindow.setBackgroundColor('#000000');
    } else if (theme === 'dark') {
      mainWindow.setBackgroundColor('#120d18');
    } else {
      mainWindow.setBackgroundColor('#ffffff');
    }
  });

  ipcMain.handle('feedmiao:set-opacity', (_event, rawOpacity) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const numeric = Number(rawOpacity);
    if (!Number.isFinite(numeric)) return;
    const clamped = Math.max(0.45, Math.min(1, numeric));
    mainWindow.setOpacity(clamped);
  });

  ipcMain.handle('feedmiao:fetch-url', async (_event, url, acceptHeader) => {
    try {
      return await performSafeFetch(String(url || ''), String(acceptHeader || ''));
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Errore di rete.',
      };
    }
  });

  ipcMain.handle('feedmiao:notify', (_event, payload) => {
    try {
      if (!Notification.isSupported()) return false;
      const title = String(payload?.title || 'FeedMiao').slice(0, 120);
      const body = String(payload?.body || '').slice(0, 240);
      const linkUrl = typeof payload?.linkUrl === 'string' ? payload.linkUrl : '';
      const iconPath = getIconPath('png');
      const notif = new Notification({
        title,
        body,
        icon: iconPath,
      });
      notif.on('click', () => {
        showWidgetWindow();
        if (linkUrl && isSafeExternalUrl(linkUrl)) {
          void shell.openExternal(linkUrl);
        }
      });
      notif.show();
      return true;
    } catch {
      return false;
    }
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => showWidgetWindow());

  app.whenReady().then(async () => {
    if (process.platform === 'win32') {
      app.setAppUserModelId('app.sfoglia.rss.desktop');
    }
    registerIpcHandlers();
    await startLocalStaticServer();
    createTray();
    createMainWindow();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (saveBoundsTimer) {
      clearTimeout(saveBoundsTimer);
      saveBoundsTimer = null;
    }
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isMinimized()) {
      const b = mainWindow.getBounds();
      widgetState.x = b.x;
      widgetState.y = b.y;
      widgetState.width = b.width;
      widgetState.height = b.height;
    }
    saveWidgetState();
    if (staticServer) {
      try {
        staticServer.close();
      } catch {
        // Ignore
      }
    }
  });

  app.on('window-all-closed', () => {
    if (isQuitting) app.quit();
  });
}
