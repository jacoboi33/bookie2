// Pinyard side panel: favorites strip, search and a collapsible folder tree.
document.addEventListener('DOMContentLoaded', () => {
    const searchInput = document.getElementById('sp-search');
    const list = document.getElementById('sp-list');
    const favsSection = document.getElementById('sp-favs-section');
    const favsRow = document.getElementById('sp-favs');
    const modeButton = document.getElementById('sp-mode');
    const passwordButton = document.getElementById('sp-password');
    const settingsButton = document.getElementById('sp-settings');
    const emptyEl = document.getElementById('sp-empty');
    const toastEl = document.getElementById('sp-toast');
    const statusEl = document.getElementById('sp-status');
    const pageBar = document.getElementById('sp-page');

    const { MAX_FAVORITES, DEFAULT_SETTINGS, STAR_SVG, FOLDER_SVG, createSiteIcon, createFolderPreview, applyTheme, isFolderPin } = Pinyard;
    const PLUS_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
    const TRASH_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';
    const CLOSE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    const CHEVRON_SVG = '<svg class="sp-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
    const MAX_RESULTS = 200;

    let tree = null; // chrome.bookmarks.getTree() result
    let favorites = [];
    let settings = { ...DEFAULT_SETTINGS };
    let installId = '';
    let expanded = null; // folder IDs the person has opened; null until the first tree load picks a default
    let rows = []; // [{ node, depth, result }] in display order
    let linkCounts = new Map();

    // ---------- Small helpers ----------
    let toastTimer;
    const showToast = (message) => {
        toastEl.textContent = message;
        toastEl.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1800);
    };

    const cantOpen = () => showToast("Chrome doesn't let extensions open that kind of link");
    // A click opens a new tab next to the page you're on; Ctrl/Cmd or middle click opens it in the background.
    const openUrl = (url, background = false) => {
        chrome.tabs.create({ url, active: !background }).catch(cantOpen);
    };

    const hostOf = (url) => {
        try {
            return new URL(url).hostname.replace(/^www\./, '');
        } catch (e) {
            return url;
        }
    };

    const countLinks = (node) => {
        if (linkCounts.has(node.id)) return linkCounts.get(node.id);
        let n = 0;
        for (const child of node.children || []) n += child.url ? 1 : countLinks(child);
        linkCounts.set(node.id, n);
        return n;
    };

    const topFolders = () => ((tree && tree[0] && tree[0].children) || [])
        .filter(n => !n.url && (n.children || []).length > 0);

    // IDs from the top-level folder down to (but not including) the node.
    const ancestorsOf = (id) => {
        const walk = (nodes, trail) => {
            for (const node of nodes || []) {
                if (node.id === id) return trail;
                if (!node.url) {
                    const found = walk(node.children, node.id === '0' ? trail : [...trail, node.id]);
                    if (found) return found;
                }
            }
            return null;
        };
        return walk(tree, []) || [];
    };

    const isPinned = (node) => Pinyard.pinIndex(favorites, node, tree, installId) >= 0;

    // ---------- Rows ----------
    const browseRows = () => {
        const out = [];
        const walk = (nodes, depth) => {
            for (const node of nodes) {
                out.push({ node, depth, result: false });
                if (!node.url && expanded.has(node.id)) walk(node.children || [], depth + 1);
            }
        };
        walk(topFolders(), 0);
        return out;
    };

    const searchRows = (query) => {
        const folders = [];
        const links = [];
        const walk = (nodes) => {
            for (const node of nodes || []) {
                if (node.url) {
                    if ((node.title || '').toLowerCase().includes(query) || node.url.toLowerCase().includes(query)) links.push(node);
                } else {
                    if (node.id !== '0' && node.parentId !== '0' && (node.title || '').toLowerCase().includes(query)) folders.push(node);
                    walk(node.children);
                }
            }
        };
        walk(tree);
        const matches = [...folders, ...links];
        return {
            rows: matches.slice(0, MAX_RESULTS).map(node => ({ node, depth: 0, result: true })),
            total: matches.length,
        };
    };

    const createStar = (node) => {
        const star = document.createElement('button');
        star.type = 'button';
        star.className = 'sp-star';
        star.tabIndex = -1;
        star.innerHTML = STAR_SVG;
        const pinned = isPinned(node);
        star.classList.toggle('on', pinned);
        star.setAttribute('aria-pressed', String(pinned));
        star.setAttribute('aria-label', `${pinned ? 'Unpin' : 'Pin'} ${node.title}`);
        return star;
    };

    const createRow = ({ node, depth, result }, index) => {
        const row = document.createElement('div');
        row.className = 'sp-row';
        row.dataset.index = String(index);
        row.dataset.id = node.id;
        row.tabIndex = -1;
        row.setAttribute('role', 'treeitem');
        row.setAttribute('aria-level', String(depth + 1));
        row.style.setProperty('--depth', String(depth));

        const text = document.createElement('span');
        text.className = 'sp-text';
        const title = document.createElement('span');
        title.className = 'sp-title';
        title.textContent = node.title || (node.url ? hostOf(node.url) : 'Untitled folder');
        text.appendChild(title);

        if (node.url) {
            row.appendChild(createSiteIcon(node.url, { size: 32, title: node.title }));
            row.title = node.url;
            if (result) {
                const sub = document.createElement('span');
                sub.className = 'sp-sub';
                sub.textContent = hostOf(node.url);
                text.appendChild(sub);
            }
            row.appendChild(text);
            row.appendChild(createStar(node));
            return row;
        }

        const isTop = depth === 0 && !result;
        if (isTop) row.classList.add('sp-top');
        if (!result) {
            row.setAttribute('aria-expanded', String(expanded.has(node.id)));
            row.insertAdjacentHTML('beforeend', CHEVRON_SVG);
        }
        if (!isTop) {
            const icon = document.createElement('span');
            icon.className = 'sp-folder-icon';
            icon.innerHTML = FOLDER_SVG;
            row.appendChild(icon);
        }
        row.appendChild(text);
        const count = countLinks(node);
        if (count > 0) {
            const badge = document.createElement('span');
            badge.className = 'sp-count';
            badge.textContent = String(count);
            row.appendChild(badge);
        }
        if (!isTop) row.appendChild(createStar(node));
        return row;
    };

    const rowEls = () => list.querySelectorAll('.sp-row');

    const render = () => {
        // Keep keyboard focus on the same row (or star) across re-renders.
        const active = document.activeElement;
        const activeRow = list.contains(active) ? active.closest('.sp-row') : null;
        const keepId = activeRow ? activeRow.dataset.id : null;
        const keepStar = !!(active && active.classList && active.classList.contains('sp-star'));

        const query = searchInput.value.trim().toLowerCase();
        let total = 0;
        if (query) {
            const found = searchRows(query);
            rows = found.rows;
            total = found.total;
        } else {
            rows = browseRows();
        }

        list.textContent = '';
        const frag = document.createDocumentFragment();
        rows.forEach((r, i) => frag.appendChild(createRow(r, i)));
        if (query && total > rows.length) {
            const more = document.createElement('div');
            more.className = 'sp-more';
            more.textContent = `Showing the first ${rows.length} of ${total} matches. Keep typing to narrow it down.`;
            frag.appendChild(more);
        }
        list.appendChild(frag);

        if (!tree) {
            emptyEl.textContent = 'Loading bookmarks…';
        } else if (query && rows.length === 0) {
            emptyEl.textContent = `No bookmarks match “${searchInput.value.trim()}”.`;
        } else if (!query && rows.length === 0) {
            emptyEl.textContent = 'No bookmarks yet. Press Ctrl+D on any page to add one.';
        }
        emptyEl.hidden = !!tree && rows.length > 0;

        const els = rowEls();
        if (els.length) els[0].tabIndex = 0;
        if (keepId) {
            const again = list.querySelector(`.sp-row[data-id="${CSS.escape(keepId)}"]`);
            if (again) {
                els.forEach(el => { el.tabIndex = -1; });
                again.tabIndex = 0;
                const target = keepStar ? again.querySelector('.sp-star') : again;
                (target || again).focus({ preventScroll: true });
            }
        }
    };

    const renderFavorites = () => {
        const visible = Pinyard.visibleFavorites(favorites, tree, installId);
        favsSection.hidden = !settings.showFavorites || visible.length === 0;
        favsRow.textContent = '';
        visible.forEach(({ fav, folder }) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'sp-fav';
            if (isFolderPin(fav)) {
                const label = (folder && folder.title) || fav.title || 'Folder';
                if (folder) button.appendChild(createFolderPreview(folder));
                else button.innerHTML = FOLDER_SVG;
                button.title = label;
                button.setAttribute('aria-label', `Show folder ${label}`);
                button.addEventListener('click', () => {
                    if (folder) revealFolder(folder.id);
                    else showToast("That folder isn't on this computer");
                });
            } else {
                const label = fav.title || hostOf(fav.url);
                button.appendChild(createSiteIcon(fav.url, { size: 64, title: fav.title }));
                button.title = label;
                button.setAttribute('aria-label', `Open ${label}`);
                button.addEventListener('click', (e) => openUrl(fav.url, e.ctrlKey || e.metaKey));
                button.addEventListener('auxclick', (e) => {
                    if (e.button === 1) openUrl(fav.url, true);
                });
            }
            favsRow.appendChild(button);
        });
    };

    const renderPasswordButton = () => {
        const pm = Pinyard.getPasswordManager(settings);
        passwordButton.hidden = !pm;
        if (pm) {
            const label = pm.url ? `Open ${pm.name}` : 'Set your vault address in Pinyard settings';
            passwordButton.title = label;
            passwordButton.setAttribute('aria-label', label);
        }
    };

    const renderAll = () => {
        linkCounts = new Map();
        renderPage();
        renderFavorites();
        renderPasswordButton();
        render();
    };

    // ---------- Actions ----------
    const saveExpanded = () => chrome.storage.local.set({ panelExpanded: [...expanded] });

    const toggleFolder = (id, open = !expanded.has(id)) => {
        if (open) expanded.add(id); else expanded.delete(id);
        saveExpanded();
        render();
    };

    const focusRow = (index) => {
        const els = rowEls();
        if (!els.length) return;
        const i = Math.max(0, Math.min(index, els.length - 1));
        els.forEach(el => { el.tabIndex = -1; });
        els[i].tabIndex = 0;
        els[i].focus({ preventScroll: true });
        els[i].scrollIntoView({ block: 'nearest' });
        const r = rows[i];
        if (r) statusEl.textContent = `${r.node.title || 'Untitled'}, ${i + 1} of ${rows.length}`;
    };

    // Opens the folder's parents and the folder itself, then moves focus to it.
    const revealFolder = (id) => {
        searchInput.value = '';
        ancestorsOf(id).forEach(a => expanded.add(a));
        expanded.add(id);
        saveExpanded();
        render();
        const row = list.querySelector(`.sp-row[data-id="${CSS.escape(id)}"]`);
        if (!row) return;
        focusRow(Number(row.dataset.index));
        row.classList.add('sp-flash');
        setTimeout(() => row.classList.remove('sp-flash'), 900);
    };

    const togglePin = (node) => {
        const previous = favorites;
        const index = Pinyard.pinIndex(favorites, node, tree, installId);
        if (index >= 0) {
            favorites = favorites.filter((_, i) => i !== index);
            showToast(`Unpinned ${node.title}`);
        } else {
            if (favorites.length >= MAX_FAVORITES) {
                showToast(`You can pin up to ${MAX_FAVORITES} favorites. Unpin one first.`);
                return;
            }
            const { entry, error } = Pinyard.makePin(node, tree, installId);
            if (error) {
                showToast(error);
                return;
            }
            favorites = [...favorites, entry];
            showToast(`Pinned ${node.title}`);
        }
        chrome.storage.sync.set({ favorites }).catch(() => {
            favorites = previous;
            renderAll();
            showToast("Couldn't save your favorites. Try again in a minute.");
        });
        renderAll();
    };

    const activate = (index, { background = false } = {}) => {
        const r = rows[index];
        if (!r) return;
        if (r.node.url) {
            openUrl(r.node.url, background);
        } else if (r.result) {
            revealFolder(r.node.id);
        } else {
            toggleFolder(r.node.id);
        }
    };

    // ---------- Save this page (Quick add) ----------
    // Seeing the address of the tab you're on needs Chrome's optional "tabs" permission. Pinyard
    // asks for it the first time you use the bar, reads only the active tab of this window, and
    // never stores or sends it anywhere.
    const SAVEABLE = /^(https?|file|ftp):/i;
    let windowId = null;
    let canSeeTabs = false;
    let pageTab = null; // { url, title } of the tab this window is showing
    let pageSaved = []; // bookmarks of that page
    let lastFolderId = null; // where the last save or move went; new saves go there too

    const allFolders = () => {
        const out = [];
        const walk = (nodes, depth) => {
            for (const node of nodes || []) {
                if (node.url) continue;
                out.push({ node, depth });
                walk(node.children, depth + 1);
            }
        };
        // Every top-level folder, except an empty copy of one that also exists with bookmarks in it
        // (Chrome keeps both local and Google-account roots) and an empty Mobile bookmarks.
        const roots = ((tree && tree[0] && tree[0].children) || []).filter(n => !n.url);
        const used = new Set(roots.filter(n => (n.children || []).length).map(n => n.folderType || n.id));
        walk(roots.filter(n => (n.children || []).length
            || (!used.has(n.folderType || n.id) && n.folderType !== 'mobile' && n.id !== '3')), 0);
        return out;
    };

    const defaultFolderId = () => {
        const folders = allFolders();
        if (lastFolderId && folders.some(f => f.node.id === lastFolderId)) return lastFolderId;
        const tops = topFolders();
        const bar = tops.find(n => n.folderType === 'bookmarks-bar') || tops.find(n => n.id === '1') || tops[0];
        return bar ? bar.id : '1';
    };

    const folderName = (id) => {
        const node = Pinyard.findNode(tree, id);
        return (node && node.title) || 'Bookmarks';
    };

    const rememberFolder = (id) => {
        lastFolderId = id;
        chrome.storage.local.set({ quickAddFolder: id });
    };

    let pageTimer;
    const refreshPage = () => {
        clearTimeout(pageTimer);
        pageTimer = setTimeout(() => {
            if (!canSeeTabs || windowId === null) {
                pageTab = null;
                pageSaved = [];
                renderPage();
                return;
            }
            chrome.tabs.query({ active: true, windowId })
                .then(([tab]) => {
                    pageTab = tab && tab.url ? { url: tab.url, title: tab.title || '' } : null;
                    return pageTab && SAVEABLE.test(pageTab.url) ? chrome.bookmarks.search({ url: pageTab.url }) : [];
                })
                .catch(() => [])
                .then((found) => {
                    pageSaved = (found || []).filter(n => n.url);
                    renderPage();
                });
        }, 60);
    };

    const savePage = () => {
        if (!pageTab) return;
        const parentId = defaultFolderId();
        chrome.bookmarks.create({ parentId, title: pageTab.title || Pinyard.hostOf(pageTab.url), url: pageTab.url })
            .then((node) => {
                pageSaved = [node];
                renderPage();
                showToast(`Saved to ${folderName(parentId)}`);
                const save = pageBar.querySelector('.sp-folder-select');
                if (save) save.focus();
            })
            .catch(() => showToast("Couldn't save this page"));
    };

    const askForTabs = () => {
        // Must run inside the click so Chrome shows its prompt.
        chrome.permissions.request({ permissions: ['tabs'] })
            .then((granted) => {
                if (!granted) {
                    showToast('Pinyard needs that permission to see the page you\'re on');
                    return;
                }
                canSeeTabs = true;
                refreshPage();
            })
            .catch(() => showToast("Chrome didn't allow that"));
    };

    const hideBar = () => {
        settings = { ...settings, quickAdd: false };
        chrome.storage.sync.set({ settings });
        renderPage();
        showToast('Hidden. Turn it back on in Pinyard settings.');
    };

    const pageText = (titleText, sub) => {
        const text = document.createElement('span');
        text.className = 'sp-text';
        const title = document.createElement('span');
        title.className = 'sp-title';
        title.textContent = titleText;
        text.appendChild(title);
        if (sub) {
            if (typeof sub === 'string') {
                const s = document.createElement('span');
                s.className = 'sp-sub';
                s.textContent = sub;
                text.appendChild(s);
            } else {
                text.appendChild(sub);
            }
        }
        return text;
    };

    const iconButton = (className, svg, label, onClick) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = className;
        button.dataset.key = className.split(' ').pop();
        button.innerHTML = svg;
        button.title = label;
        button.setAttribute('aria-label', label);
        button.addEventListener('click', onClick);
        return button;
    };

    const renderPage = () => {
        const keepFocus = pageBar.contains(document.activeElement) ? document.activeElement.dataset.key : null;
        pageBar.textContent = '';
        pageBar.className = 'sp-page';
        if (settings.quickAdd === false || !tree) {
            pageBar.hidden = true;
            return;
        }

        if (!canSeeTabs) {
            pageBar.classList.add('sp-page-invite');
            const invite = document.createElement('button');
            invite.type = 'button';
            invite.className = 'sp-page-main';
            invite.dataset.key = 'invite';
            const plus = document.createElement('span');
            plus.className = 'site-icon sp-plus';
            plus.innerHTML = PLUS_SVG;
            invite.appendChild(plus);
            invite.appendChild(pageText('Save the page you\'re on', 'Chrome will ask once to let Pinyard see your tabs'));
            invite.addEventListener('click', askForTabs);
            pageBar.appendChild(invite);
            pageBar.appendChild(iconButton('sp-page-btn sp-page-x', CLOSE_SVG, 'Hide this bar', hideBar));
            pageBar.hidden = false;
            return;
        }

        if (!pageTab || !SAVEABLE.test(pageTab.url)) {
            pageBar.hidden = true;
            return;
        }

        const title = pageTab.title || Pinyard.hostOf(pageTab.url);
        pageBar.appendChild(createSiteIcon(pageTab.url, { size: 32, title }));
        const saved = pageSaved[0];

        if (!saved) {
            pageBar.appendChild(pageText(title, Pinyard.hostOf(pageTab.url)));
            const save = document.createElement('button');
            save.type = 'button';
            save.className = 'sp-save';
            save.dataset.key = 'save';
            save.innerHTML = `${PLUS_SVG}<span>Save</span>`;
            save.title = `Save to ${folderName(defaultFolderId())}`;
            save.setAttribute('aria-label', `Save this page to ${folderName(defaultFolderId())}`);
            save.addEventListener('click', savePage);
            pageBar.appendChild(save);
        } else {
            pageBar.classList.add('sp-page-saved');
            const sub = document.createElement('span');
            sub.className = 'sp-sub sp-saved-in';
            const label = document.createElement('label');
            label.textContent = 'Saved in';
            const select = document.createElement('select');
            select.className = 'sp-folder-select';
            select.id = 'sp-folder-select';
            select.dataset.key = 'folder';
            label.htmlFor = select.id;
            allFolders().forEach(({ node, depth }) => {
                const option = document.createElement('option');
                option.value = node.id;
                option.textContent = `${'\u2002\u2002'.repeat(depth)}${node.title || 'Untitled folder'}`;
                select.appendChild(option);
            });
            select.value = saved.parentId;
            select.addEventListener('change', () => {
                const parentId = select.value;
                chrome.bookmarks.move(saved.id, { parentId })
                    .then(() => {
                        saved.parentId = parentId;
                        rememberFolder(parentId);
                        showToast(`Moved to ${folderName(parentId)}`);
                    })
                    .catch(() => showToast("Couldn't move it there"));
            });
            sub.append(label, select);
            if (pageSaved.length > 1) {
                const more = document.createElement('span');
                more.textContent = `+${pageSaved.length - 1}`;
                more.title = `Also saved in ${pageSaved.slice(1).map(n => folderName(n.parentId)).join(', ')}`;
                sub.appendChild(more);
            }
            pageBar.appendChild(pageText(title, sub));

            const star = iconButton('sp-page-btn sp-page-star', STAR_SVG, '', () => togglePin(saved));
            const pinned = isPinned(saved);
            star.classList.toggle('on', pinned);
            star.setAttribute('aria-pressed', String(pinned));
            star.title = pinned ? 'Unpin from favorites' : 'Pin to favorites';
            star.setAttribute('aria-label', star.title);
            pageBar.appendChild(star);
            pageBar.appendChild(iconButton('sp-page-btn sp-page-remove', TRASH_SVG, 'Remove this bookmark', () => {
                const from = saved.parentId;
                chrome.bookmarks.remove(saved.id)
                    .then(() => {
                        pageSaved = pageSaved.filter(n => n.id !== saved.id);
                        renderPage();
                        rememberFolder(from);
                        showToast(`Removed from ${folderName(from)}`);
                    })
                    .catch(() => showToast("Couldn't remove it"));
            }));
        }
        pageBar.hidden = false;
        if (keepFocus) {
            const again = pageBar.querySelector(`[data-key="${keepFocus}"]`) || pageBar.querySelector('button, select');
            if (again) again.focus({ preventScroll: true });
        }
    };

    chrome.tabs.onActivated.addListener((info) => {
        if (info.windowId === windowId) refreshPage();
    });
    chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
        if (tab.active && tab.windowId === windowId && (change.url || change.title || change.status === 'complete')) refreshPage();
    });
    const checkTabsPermission = () => chrome.permissions.contains({ permissions: ['tabs'] })
        .then((has) => {
            canSeeTabs = has;
            refreshPage();
        });
    chrome.permissions.onAdded.addListener(checkTabsPermission);
    chrome.permissions.onRemoved.addListener(checkTabsPermission);

    // ---------- Events ----------
    list.addEventListener('click', (e) => {
        const row = e.target.closest('.sp-row');
        if (!row) return;
        const index = Number(row.dataset.index);
        if (e.target.closest('.sp-star')) {
            e.stopPropagation();
            togglePin(rows[index].node);
            return;
        }
        activate(index, { background: e.ctrlKey || e.metaKey });
    });

    // Middle click opens a bookmark in a background tab.
    list.addEventListener('mousedown', (e) => {
        if (e.button === 1 && e.target.closest('.sp-row')) e.preventDefault(); // no autoscroll
    });
    list.addEventListener('auxclick', (e) => {
        const row = e.target.closest('.sp-row');
        if (e.button !== 1 || !row) return;
        const r = rows[Number(row.dataset.index)];
        if (r && r.node.url) openUrl(r.node.url, true);
    });

    list.addEventListener('keydown', (e) => {
        const row = e.target.closest('.sp-row');
        if (!row) return;
        const index = Number(row.dataset.index);
        const r = rows[index];
        const isFolder = r && !r.node.url;
        const open = isFolder && !r.result && expanded.has(r.node.id);

        switch (e.key) {
            case 'ArrowDown':
                e.preventDefault();
                focusRow(index + 1);
                break;
            case 'ArrowUp':
                e.preventDefault();
                if (index === 0) searchInput.focus();
                else focusRow(index - 1);
                break;
            case 'Home':
                e.preventDefault();
                focusRow(0);
                break;
            case 'End':
                e.preventDefault();
                focusRow(rows.length - 1);
                break;
            case 'ArrowRight':
                if (!isFolder || r.result) break;
                e.preventDefault();
                if (!open) toggleFolder(r.node.id, true);
                else focusRow(index + 1);
                break;
            case 'ArrowLeft': {
                e.preventDefault();
                if (open) {
                    toggleFolder(r.node.id, false);
                    break;
                }
                // Move to the parent folder row.
                for (let i = index - 1; i >= 0; i--) {
                    if (rows[i].depth < r.depth) {
                        focusRow(i);
                        break;
                    }
                }
                break;
            }
            case 'Enter':
            case ' ':
                if (e.target.closest('.sp-star')) return; // the star button handles its own keys
                e.preventDefault();
                activate(index, { background: e.ctrlKey || e.metaKey });
                break;
            case 'f':
            case 'F':
                if (e.ctrlKey || e.metaKey || e.altKey) return;
                if (r && !(isFolder && r.depth === 0 && !r.result)) {
                    e.preventDefault();
                    togglePin(r.node);
                }
                break;
            case 'Escape':
                e.preventDefault();
                searchInput.focus();
                break;
            default:
                break;
        }
    });

    let searchTimer;
    searchInput.addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(render, 80);
    });

    searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            clearTimeout(searchTimer);
            render();
            focusRow(0);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            clearTimeout(searchTimer);
            render();
            const first = rows.findIndex(r => r.node.url);
            if (first >= 0) activate(first, { background: e.ctrlKey || e.metaKey });
        } else if (e.key === 'Escape' && searchInput.value) {
            e.preventDefault();
            searchInput.value = '';
            render();
        }
    });

    // "/" jumps to search from anywhere in the panel.
    document.addEventListener('keydown', (e) => {
        if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
        const tag = (e.target.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        e.preventDefault();
        searchInput.focus();
        searchInput.select();
    });

    passwordButton.addEventListener('click', () => {
        const pm = Pinyard.getPasswordManager(settings);
        if (!pm) return;
        if (!pm.url) {
            showToast('Add your vault address in Pinyard settings first');
            return;
        }
        openUrl(pm.url);
    });

    // Light/dark: saved to the shared settings, so the new tab page follows along.
    modeButton.addEventListener('click', () => {
        const appearance = Pinyard.toggledAppearance();
        settings = { ...settings, appearance };
        Pinyard.setAppearance(appearance);
        chrome.storage.sync.set({ settings });
    });
    Pinyard.onModeChange(() => Pinyard.renderModeButton(modeButton));

    settingsButton.addEventListener('click', () => {
        openUrl(chrome.runtime.getURL('index.html#settings'));
    });

    // ---------- Data ----------
    let reloadTimer;
    const loadTree = () => {
        chrome.bookmarks.getTree((result) => {
            tree = result;
            if (!expanded) {
                // First open: show the Bookmarks bar. Its ID is '1' for local bookmarks but differs
                // for bookmarks stored in the Google account, so find it by type, then by position.
                const tops = topFolders();
                const bar = tops.find(n => n.folderType === 'bookmarks-bar') || tops.find(n => n.id === '1') || tops[0];
                expanded = new Set(bar ? [bar.id] : []);
            }
            renderAll();
            refreshPage();
        });
    };
    const scheduleReload = () => {
        clearTimeout(reloadTimer);
        reloadTimer = setTimeout(loadTree, 150);
    };
    ['onCreated', 'onRemoved', 'onChanged', 'onMoved', 'onChildrenReordered'].forEach((event) => {
        chrome.bookmarks[event].addListener(scheduleReload);
    });

    chrome.storage.onChanged.addListener((changes, namespace) => {
        if (namespace !== 'sync') return;
        let changed = false;
        if (changes.favorites) {
            const incoming = Array.isArray(changes.favorites.newValue) ? changes.favorites.newValue : [];
            if (JSON.stringify(incoming) !== JSON.stringify(favorites)) {
                favorites = incoming;
                changed = true;
            }
        }
        if (changes.settings) {
            settings = { ...DEFAULT_SETTINGS, ...(changes.settings.newValue || {}) };
            Pinyard.setAppearance(settings.appearance);
            changed = true;
        }
        if (changes.selectedTheme && themes[changes.selectedTheme.newValue]) {
            applyTheme(changes.selectedTheme.newValue);
        }
        if (changed) renderAll();
    });

    // ---------- Start ----------
    Pinyard.loadInstallId().then((id) => {
        installId = id;
        chrome.storage.sync.get(['selectedTheme', 'settings', 'favorites'], (result) => {
            const stored = result || {};
            settings = { ...DEFAULT_SETTINGS, ...(stored.settings || {}) };
            Pinyard.setAppearance(settings.appearance);
            applyTheme(themes[stored.selectedTheme] ? stored.selectedTheme : 'tokyo-night');
            favorites = Array.isArray(stored.favorites) ? stored.favorites : [];
            chrome.storage.local.get(['panelExpanded', 'quickAddFolder'], (local) => {
                if (local && Array.isArray(local.panelExpanded)) expanded = new Set(local.panelExpanded);
                if (local && local.quickAddFolder) lastFolderId = local.quickAddFolder;
                renderAll();
                chrome.windows.getCurrent()
                    .then((win) => { windowId = win.id; })
                    .catch(() => {})
                    .then(checkTabsPermission)
                    .then(loadTree);
            });
        });
    });
});
