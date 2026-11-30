const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

// The built client is served from a privileged custom scheme, never file://.
const APP_ENTRY = 'app://tendril/index.html';

function entryURL({ devURL, packaged, smoke }) {
  let entry = new URL(APP_ENTRY);
  // A packaged app never trusts a development URL from its environment.
  if (!packaged && devURL) {
    entry = new URL(devURL);
    if (entry.protocol !== 'http:' || !LOOPBACK_HOSTS.has(entry.hostname)
      || entry.username || entry.password) {
      throw new Error('VITE_DEV_URL must be an HTTP loopback URL without credentials');
    }
  }
  if (smoke) entry.searchParams.set('mode', 'sandbox');
  return entry.href;
}

const MODES = ['live', 'sandbox', 'campaign', 'daily', 'challenge'];
const QUERY_KEYS = ['mode', 'ranked', 'lesson', 'id'];

/** mode once, from MODES; ranked=0|1 only with mode=live; lesson=<slug> only with mode=campaign; id=<challenge id> only with mode=challenge. */
function allowedQuery(params) {
  const single = (key) => {
    const values = params.getAll(key);
    if (values.length > 1) return false;
    return values.length === 1 ? values[0] : null;
  };
  const mode = single('mode');
  const ranked = single('ranked');
  const lesson = single('lesson');
  const id = single('id');
  if (mode === false || ranked === false || lesson === false || id === false) return false;
  if (mode !== null && !MODES.includes(mode)) return false;
  if (ranked !== null && ((ranked !== '0' && ranked !== '1') || mode !== 'live')) return false;
  if (lesson !== null && (mode !== 'campaign' || !/^[a-z0-9-]{1,40}$/.test(lesson))) return false;
  if (mode === 'challenge' ? id === null || !/^(?:week|[dsx]-[A-Za-z0-9_-]{1,40})$/.test(id) : id !== null) return false;
  return true;
}

function allowsNavigation(destination, entry) {
  try {
    const url = new URL(destination);
    const allowed = new URL(entry);
    // Preserve the app's in-page links (mode tabs, the ranked farm, campaign
    // lessons) on the same entry document. No other query parameters, pages,
    // schemes or neighboring files qualify.
    if (!allowedQuery(url.searchParams)) return false;
    for (const key of QUERY_KEYS) {
      url.searchParams.delete(key);
      allowed.searchParams.delete(key);
    }
    url.hash = '';
    allowed.hash = '';
    return url.href === allowed.href;
  } catch {
    return false;
  }
}

function hardenContents(contents, entry) {
  const guard = (event, destination) => {
    if (!allowsNavigation(destination ?? event.url, entry)) event.preventDefault();
  };
  contents.on('will-navigate', guard);
  contents.on('will-frame-navigate', guard);
  contents.on('will-redirect', guard);
  contents.on('will-attach-webview', (event) => event.preventDefault());
  // The only window the page may open is its own pop-out host (a panel dragged out of the workbench): same origin, fixed path,
  // sandboxed, no preload bridge, and no navigation or windows of its own.
  contents.setWindowOpenHandler(({ url }) => (isPopoutURL(url, entry)
    ? { action: 'allow', overrideBrowserWindowOptions: popoutWindowOptions() }
    : { action: 'deny' }));
  contents.on('did-create-window', (child) => {
    child.setMenuBarVisibility(false);
    // The window's own first load is the pop-out page; after that it goes nowhere.
    const lock = (event, destination) => { if (!isPopoutURL(destination ?? event.url, entry)) event.preventDefault(); };
    child.webContents.on('will-navigate', lock);
    child.webContents.on('will-frame-navigate', lock);
    child.webContents.on('will-redirect', lock);
    child.webContents.on('will-attach-webview', (event) => event.preventDefault());
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  });
}

const POPOUT_PATH = '/popout.html';

/** The pop-out host page next to the entry document, with no query or fragment. */
function isPopoutURL(destination, entry) {
  try {
    const url = new URL(destination);
    const base = new URL(entry);
    // Compare scheme, host and port, not `origin`: Node reports a custom scheme's origin as "null".
    return url.protocol === base.protocol && url.host === base.host && url.pathname === POPOUT_PATH && !url.search && !url.hash && !url.username && !url.password;
  } catch {
    return false;
  }
}

function popoutWindowOptions() {
  return {
    minWidth: 320,
    minHeight: 200,
    backgroundColor: '#18130e',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      allowRunningInsecureContent: false,
    },
  };
}

/**
 * The only URL the desktop app may hand to the system browser: the GitHub
 * sign-in route on the configured API origin, over https, with a desktop nonce.
 */
function isAllowedExternalURL(destination, apiOrigin) {
  try {
    if (typeof destination !== 'string') return false;
    const url = new URL(destination);
    const api = new URL(apiOrigin);
    if (url.protocol !== 'https:' || api.protocol !== 'https:') return false;
    if (url.origin !== api.origin || url.username || url.password) return false;
    if (url.pathname !== '/api/auth/github' && !url.pathname.startsWith('/api/auth/github/')) return false;
    const nonces = url.searchParams.getAll('desktop');
    return nonces.length === 1 && /^[A-Za-z0-9_-]{16,128}$/.test(nonces[0]);
  } catch {
    return false;
  }
}

// Pages the app may open in the system browser: the site's public pages and this project's GitHub releases.
const SITE_PATHS = [/^\/$/, /^\/(?:docs|leaderboard|season-1|download|blog)\/(?:[a-z0-9-]+\/)*$/, /^\/r\/[A-Za-z0-9_-]{1,64}$/, /^\/packets\/(?:[A-Za-z0-9_-]{1,32}\/?)?$/];
const GITHUB_RELEASES = /^\/codehamster69\/tendril\/releases(?:\/(?:latest|tag\/v[0-9][A-Za-z0-9.-]{0,30}))?$/;

/** Fixed, query-free https pages on the site origin, or the project's GitHub releases page. Nothing else. */
function isAllowedSiteURL(destination, siteOrigin) {
  try {
    if (typeof destination !== 'string') return false;
    const url = new URL(destination);
    const site = new URL(siteOrigin);
    if (url.protocol !== 'https:' || site.protocol !== 'https:') return false;
    if (url.username || url.password || url.port || url.search) return false;
    if (url.origin === site.origin) return SITE_PATHS.some((re) => re.test(url.pathname)) && !url.pathname.includes('..');
    return url.origin === 'https://github.com' && GITHUB_RELEASES.test(url.pathname);
  } catch {
    return false;
  }
}

module.exports = { entryURL, allowsNavigation, hardenContents, isPopoutURL, isAllowedExternalURL, isAllowedSiteURL };
