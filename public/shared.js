// Code shared by the new tab page (app.js) and the side panel (sidepanel.js).
// Plain script: it defines one global, Bookie.
const Bookie = (() => {
    const MAX_FAVORITES = 12;
    // chrome.storage.sync allows 8 KB per item, so cap what one pin can take.
    const MAX_PIN_URL = 500;
    const MAX_PIN_TITLE = 80;

    const PASSWORD_MANAGERS = {
        '1p': { name: '1Password', url: 'https://my.1password.com/' },
        gpm: { name: 'Google Password Manager', url: 'chrome://password-manager/passwords' },
        bw: { name: 'Bitwarden', url: 'https://vault.bitwarden.com/' },
    };
    const DEFAULT_SETTINGS = {
        pm: 'gpm',
        pmUrl: '',
        showFavorites: true,
        showTopSites: false,
        appearance: 'system', // 'system', 'light' or 'dark'
        layout: 'cards', // new tab grid: 'cards' or 'compact'
        sort: 'most-recent', // new tab order: 'most-recent', 'a-z' or 'z-a'
        quickAdd: true, // side panel "Save this page" bar
    };

    const STAR_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.3 5.8 21l1.6-7L2 9.2l7.1-.6z"/></svg>';
    const FOLDER_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.6l2.2 2.2h7.2A2.5 2.5 0 0 1 21 8.7v8.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/></svg>';
    const SUN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
    const MOON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a6.6 6.6 0 0 0 10.7 10.7z"/></svg>';
    const FALLBACK_ICON = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><text y="18" font-size="18">🔖</text></svg>';

    // ---------- Icons ----------
    // Site icons come from Chrome's local favicon cache ("favicon" permission), so no bookmark data leaves the computer.
    const faviconUrl = (pageUrl, size = 32) => {
        const url = new URL(chrome.runtime.getURL('/_favicon/'));
        url.searchParams.set('pageUrl', pageUrl);
        url.searchParams.set('size', String(size));
        return url.toString();
    };

    // ---------- Site icons: plates, letter tiles and folder previews ----------
    // Every icon sits on a rounded plate. Pinyard looks at each icon once (a 16×16 copy drawn
    // on a canvas, all on this computer) to decide two things:
    //  - Chrome has no icon for the site and sent its default globe: show a colored letter tile.
    //  - The icon is mostly dark (or mostly white) on a transparent background: flip the plate
    //    so it stays visible on dark (or light) themes.
    const PROBE_URL = 'https://bookie-icon-probe.invalid/'; // never visited, so Chrome returns its default icon
    const TILE_COLORS = ['#c9323a', '#b5267f', '#8346b8', '#5550cc', '#2160d6', '#0f7699', '#0c7f73', '#2b7f45', '#b3500b', '#7f6247'];
    const iconInfo = new Map(); // favicon URL -> { missing, tone }
    const references = new Map(); // size -> Promise of the default icon's signature
    let probeCtx = null;

    const loadImage = (src) => new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
    });

    const inspect = (img) => {
        if (!probeCtx) {
            const canvas = document.createElement('canvas');
            canvas.width = 16;
            canvas.height = 16;
            probeCtx = canvas.getContext('2d', { willReadFrequently: true });
        }
        probeCtx.clearRect(0, 0, 16, 16);
        probeCtx.drawImage(img, 0, 0, 16, 16);
        let data;
        try {
            data = probeCtx.getImageData(0, 0, 16, 16).data;
        } catch (e) {
            return null;
        }
        let signature = '';
        let lum = 0;
        let weight = 0;
        let solid = 0;
        for (let i = 0; i < data.length; i += 4) {
            const a = data[i + 3] / 255;
            signature += (data[i] >> 4).toString(16) + (data[i + 1] >> 4).toString(16) + (data[i + 2] >> 4).toString(16) + (data[i + 3] >> 4).toString(16);
            if (a > 0.5) solid++;
            const lin = (c) => {
                const v = c / 255;
                return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
            };
            lum += a * (0.2126 * lin(data[i]) + 0.7152 * lin(data[i + 1]) + 0.0722 * lin(data[i + 2]));
            weight += a;
        }
        return { signature, lum: weight ? lum / weight : 0.5, coverage: solid / 256 };
    };

    const referenceFor = (size) => {
        if (!references.has(size)) {
            references.set(size, loadImage(faviconUrl(PROBE_URL, size)).then(img => (img ? (inspect(img) || {}).signature || null : null)));
        }
        return references.get(size);
    };

    // A dark glyph on a transparent background disappears on a dark theme, and a white one on a
    // light theme. Opaque square icons carry their own background, so they keep the normal plate.
    const toneOf = (look) => {
        if (look.coverage > 0.9) return '';
        if (look.lum < 0.08) return 'dark';
        if (look.lum > 0.75) return 'light';
        return '';
    };

    const hostOf = (url) => {
        try {
            return new URL(url).hostname.replace(/^www\./, '');
        } catch (e) {
            return '';
        }
    };

    const letterOf = (title, url) => {
        const match = `${title || ''} ${hostOf(url)}`.match(/[\p{L}\p{N}]/u);
        return match ? match[0].toLocaleUpperCase() : '•';
    };

    const tileColor = (key) => {
        let hash = 0;
        for (const ch of key || '') hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
        return TILE_COLORS[hash % TILE_COLORS.length];
    };

    const makeLetterTile = (span, title, url) => {
        span.textContent = letterOf(title, url);
        span.classList.add('letter');
        span.removeAttribute('data-tone');
        span.style.setProperty('--tile', tileColor(hostOf(url) || title));
        return span;
    };

    // size is the icon size requested from Chrome; CSS sets the plate and icon size on screen.
    const createSiteIcon = (pageUrl, { size = 32, title = '' } = {}) => {
        const span = document.createElement('span');
        span.className = 'site-icon';
        span.setAttribute('aria-hidden', 'true');
        let src;
        try {
            src = faviconUrl(pageUrl, size);
        } catch (e) {
            return makeLetterTile(span, title, pageUrl);
        }
        const known = iconInfo.get(src);
        if (known && known.missing) return makeLetterTile(span, title, pageUrl);

        const img = document.createElement('img');
        img.alt = '';
        img.draggable = false;
        if (known) {
            if (known.tone) span.dataset.tone = known.tone;
        } else {
            img.classList.add('pending');
            img.onload = () => {
                referenceFor(size).then((reference) => {
                    const look = inspect(img);
                    const missing = !!look && (look.coverage < 0.03 || (!!reference && look.signature === reference));
                    const info = { missing, tone: look && !missing ? toneOf(look) : '' };
                    iconInfo.set(src, info);
                    if (missing) {
                        makeLetterTile(span, title, pageUrl);
                        return;
                    }
                    if (info.tone) span.dataset.tone = info.tone;
                    img.classList.remove('pending');
                });
            };
        }
        img.onerror = () => {
            iconInfo.set(src, { missing: true, tone: '' });
            makeLetterTile(span, title, pageUrl);
        };
        img.src = src;
        span.appendChild(img);
        return span;
    };

    // Kept for callers that want a bare <img>.
    const createFavicon = (pageUrl, size = 32) => {
        const img = document.createElement('img');
        img.alt = '';
        img.onerror = () => {
            img.onerror = null;
            img.src = FALLBACK_ICON;
        };
        try {
            img.src = faviconUrl(pageUrl, size);
        } catch (e) {
            img.src = FALLBACK_ICON;
        }
        return img;
    };

    // The first few bookmarks in a folder: its own links first, then those in its subfolders.
    const previewLinks = (node, max = 4) => {
        const out = [];
        const queue = [node];
        while (queue.length && out.length < max) {
            const folder = queue.shift();
            for (const child of folder.children || []) {
                if (child.url) {
                    if (out.length < max) out.push(child);
                } else {
                    queue.push(child);
                }
            }
        }
        return out;
    };

    // A folder shows a 2×2 grid of the sites inside it, or a folder shape when it has none.
    const createFolderPreview = (node) => {
        const span = document.createElement('span');
        span.className = 'site-icon folder-preview';
        span.setAttribute('aria-hidden', 'true');
        const links = previewLinks(node);
        if (links.length === 0) {
            span.classList.add('folder-empty');
            span.innerHTML = FOLDER_SVG;
            return span;
        }
        for (let i = 0; i < 4; i++) {
            const link = links[i];
            if (link) {
                span.appendChild(createSiteIcon(link.url, { size: 32, title: link.title }));
            } else {
                const blank = document.createElement('span');
                blank.className = 'fp-blank';
                span.appendChild(blank);
            }
        }
        return span;
    };

    // ---------- Themes and light/dark mode (themes.js defines the global `themes`) ----------
    // Every theme has a dark palette and a `light` one. `appearance` picks between them:
    // 'system' follows the computer's setting (and changes with it), 'light'/'dark' pin one.
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
    let currentThemeKey = 'tokyo-night';
    let appearance = 'system';
    const modeListeners = [];

    const systemMode = () => (systemDark.matches ? 'dark' : 'light');
    const currentMode = () => (appearance === 'light' || appearance === 'dark' ? appearance : systemMode());

    const applyTheme = (themeKey) => {
        if (themes[themeKey]) currentThemeKey = themeKey;
        const base = themes[currentThemeKey];
        if (!base) return;
        const mode = currentMode();
        const theme = mode === 'light' && base.light ? base.light : base;
        const root = document.documentElement;
        root.style.setProperty('--bg-gradient', theme.background);
        root.style.setProperty('--text-color', theme.textColor);
        root.style.setProperty('--card-bg', theme.cardBg);
        root.style.setProperty('--card-border', theme.cardBorder);
        root.style.setProperty('--hover-bg', theme.hoverBg);
        root.style.setProperty('--accent-color', theme.accent);
        root.style.setProperty('--header-bg', theme.headerBg);
        root.dataset.mode = mode;
        root.style.colorScheme = mode;
        document.body.style.background = theme.background;
        modeListeners.forEach(fn => fn(mode));
    };

    const setAppearance = (value) => {
        appearance = value === 'light' || value === 'dark' ? value : 'system';
        applyTheme(currentThemeKey);
    };

    // The header button flips between light and dark. Flipping back to what the computer
    // uses returns to 'system', so Pinyard keeps following the computer from then on.
    const toggledAppearance = () => {
        const next = currentMode() === 'dark' ? 'light' : 'dark';
        return next === systemMode() ? 'system' : next;
    };

    // Shows the mode a click switches to, with a label that says so.
    const renderModeButton = (button) => {
        if (!button) return;
        const goingDark = currentMode() === 'light';
        const label = goingDark ? 'Switch to dark mode' : 'Switch to light mode';
        button.innerHTML = goingDark ? MOON_SVG : SUN_SVG;
        button.setAttribute('aria-label', label);
        if (button.hasAttribute('data-tip')) button.setAttribute('data-tip', label);
        else button.title = label;
    };

    const onModeChange = (fn) => modeListeners.push(fn);
    systemDark.addEventListener('change', () => {
        if (appearance === 'system') applyTheme(currentThemeKey);
    });

    // ---------- Settings ----------
    const isAllowedVaultUrl = (value) => /^(https:\/\/|chrome:\/\/)\S+$/i.test((value || '').trim());

    const getPasswordManager = (settings) => {
        if (settings.pm === 'off') return null;
        if (settings.pm === 'custom') {
            return { name: 'password manager', url: isAllowedVaultUrl(settings.pmUrl) ? settings.pmUrl.trim() : '' };
        }
        return PASSWORD_MANAGERS[settings.pm] || PASSWORD_MANAGERS.gpm;
    };

    // Identifies this computer's Chrome profile. Stored locally, never synced.
    const loadInstallId = () => new Promise((resolve) => {
        chrome.storage.local.get('installId', (result) => {
            let id = result && result.installId;
            if (!id) {
                id = crypto.randomUUID();
                chrome.storage.local.set({ installId: id });
            }
            resolve(id);
        });
    });

    // ---------- Bookmark tree ----------
    const findNode = (nodes, id) => {
        for (const node of nodes || []) {
            if (node.id === id) return node;
            const found = findNode(node.children, id);
            if (found) return found;
        }
        return null;
    };

    // ---------- Favorites ----------
    // Bookmarks: { url, title }, stored by URL because bookmark IDs differ per computer.
    // Folders: { kind: 'folder', id, origin, path, title }, see resolveFolderPin.
    const isFolderPin = (fav) => !!fav && fav.kind === 'folder';

    // A folder's path starts with its top-level folder's ID (Bookmarks bar, Other bookmarks and
    // Mobile bookmarks have the same IDs everywhere), then the folder titles down to it.
    const folderPath = (cache, id) => {
        const walk = (nodes, trail) => {
            for (const node of nodes || []) {
                if (node.url) continue;
                let next = trail;
                if (node.id !== '0') next = trail.length === 0 ? [node.id] : [...trail, node.title || ''];
                if (node.id === id) return next.length ? next : null;
                const found = walk(node.children, next);
                if (found) return found;
            }
            return null;
        };
        return walk(cache, []);
    };

    const findFolderByPath = (cache, path) => {
        if (!Array.isArray(path) || path.length === 0 || !cache) return null;
        const root = cache[0];
        let node = ((root && root.children) || []).find(n => !n.url && n.id === path[0]);
        for (const title of path.slice(1)) {
            if (!node) return null;
            node = (node.children || []).find(n => !n.url && n.title === title);
        }
        return node || null;
    };

    // Folder IDs differ between computers, so only the computer that pinned a folder trusts the
    // stored ID (which survives renames and moves). Other computers find the folder by its path.
    const resolveFolderPin = (fav, cache, installId) => {
        if (!cache) return null;
        if (fav.origin && fav.origin === installId) {
            const node = findNode(cache, fav.id);
            return node && !node.url ? node : null;
        }
        return findFolderByPath(cache, fav.path);
    };

    const sameFolderPin = (a, b) => isFolderPin(a) && isFolderPin(b)
        && a.id === b.id && a.origin === b.origin && JSON.stringify(a.path) === JSON.stringify(b.path);

    // item is a bookmark node, a folder node, or a stored pin.
    const pinIndex = (favorites, item, cache, installId) => {
        if (item.url) return favorites.findIndex(f => !isFolderPin(f) && f.url === item.url);
        if (isFolderPin(item)) return favorites.findIndex(f => sameFolderPin(f, item));
        return favorites.findIndex(f => isFolderPin(f) && (resolveFolderPin(f, cache, installId) || {}).id === item.id);
    };

    // Builds the stored pin for a bookmark or folder node. Returns { entry } or { error }.
    const makePin = (item, cache, installId) => {
        if (item.url) {
            if (item.url.length > MAX_PIN_URL) return { error: 'That link is too long to pin' };
            return { entry: { url: item.url, title: (item.title || '').slice(0, MAX_PIN_TITLE) } };
        }
        const path = folderPath(cache, item.id);
        if (!path || !installId || JSON.stringify(path).length > MAX_PIN_URL) {
            return { error: "That folder can't be pinned" };
        }
        return { entry: { kind: 'folder', id: item.id, origin: installId, path, title: (item.title || '').slice(0, MAX_PIN_TITLE) } };
    };

    // Pins in display order. A folder pin that this computer can't find (deleted elsewhere, or not
    // synced here yet) is hidden but kept, so it isn't lost for the computers that have it.
    const visibleFavorites = (favorites, cache, installId) => favorites
        .map((fav, index) => ({ fav, index, folder: isFolderPin(fav) ? resolveFolderPin(fav, cache, installId) : null }))
        .filter(e => !isFolderPin(e.fav) || e.folder || !cache);

    // One entry per address: the same page saved twice (in two folders, or in both Chrome's
    // Google-account and this-device bookmarks) shows once. The first copy in tree order wins.
    const uniqueByUrl = (nodes) => {
        const seen = new Set();
        return nodes.filter(node => {
            if (!node.url) return true;
            if (seen.has(node.url)) return false;
            seen.add(node.url);
            return true;
        });
    };

    // Chrome can keep two sets of top-level folders: one in the Google account ("syncing") and
    // one only on this device. When both have the same kind of folder, name the device copy so
    // the two "Bookmarks bar" folders can be told apart.
    const folderLabel = (node, tree) => {
        const title = node.title || 'Untitled folder';
        if (node.url || !node.folderType || node.syncing !== false) return title;
        const roots = (tree && tree[0] && tree[0].children) || [];
        const twin = roots.some(r => r.id !== node.id && r.folderType === node.folderType && r.syncing === true);
        return twin ? `${title} (this device)` : title;
    };

    // Top-level folders worth showing: skip an empty one when a same-kind folder has bookmarks
    // (the unused half of the account/device pair), and an empty Mobile bookmarks.
    const shownRoots = (tree) => {
        const roots = ((tree && tree[0] && tree[0].children) || []).filter(n => !n.url);
        const used = new Set(roots.filter(n => (n.children || []).length).map(n => n.folderType || n.id));
        return roots.filter(n => (n.children || []).length
            || (!used.has(n.folderType || n.id) && n.folderType !== 'mobile' && n.id !== '3'));
    };

    return {
        MAX_FAVORITES, MAX_PIN_URL, MAX_PIN_TITLE, PASSWORD_MANAGERS, DEFAULT_SETTINGS,
        uniqueByUrl, folderLabel, shownRoots,
        STAR_SVG, FOLDER_SVG, FALLBACK_ICON,
        faviconUrl, createFavicon, createSiteIcon, createFolderPreview, previewLinks, letterOf, tileColor, TILE_COLORS, hostOf,
        applyTheme, setAppearance, currentMode, toggledAppearance, renderModeButton, onModeChange, isAllowedVaultUrl, getPasswordManager, loadInstallId,
        findNode, isFolderPin, folderPath, findFolderByPath, resolveFolderPin, sameFolderPin,
        pinIndex, makePin, visibleFavorites,
    };
})();
