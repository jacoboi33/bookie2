document.addEventListener('DOMContentLoaded', () => {
    const themeSelector = document.getElementById('theme-selector');
    const bookmarksGrid = document.getElementById('bookmarks-grid');
    const virtualList = bookmarksGrid.querySelector('.virtual-list');
    const loadingIndicator = document.getElementById('loading-indicator');
    const errorMessage = document.getElementById('error-message');
    const searchInput = document.getElementById('search-input');
    const breadcrumb = document.getElementById('breadcrumb');
    const viewChips = document.querySelectorAll('.view-chip[data-view]');
    const sortChips = document.querySelectorAll('.view-chip[data-sort]');

    const passwordButton = document.getElementById('password-button');
    const settingsButton = document.getElementById('settings-button');
    const settingsPanel = document.getElementById('settings-panel');
    const pmSelect = document.getElementById('setting-pm');
    const pmUrlRow = document.getElementById('setting-pm-url-row');
    const pmUrlInput = document.getElementById('setting-pm-url');
    const pmUrlError = document.getElementById('setting-pm-url-error');
    const favoritesToggle = document.getElementById('setting-favorites');
    const topSitesToggle = document.getElementById('setting-topsites');

    const favoritesSection = document.getElementById('favorites-section');
    const favoritesRow = document.getElementById('favorites-row');
    const favoritesHint = document.getElementById('favorites-hint');
    const topSitesSection = document.getElementById('topsites-section');
    const topSitesRow = document.getElementById('topsites-row');
    const shortcutsOverlay = document.getElementById('shortcuts-overlay');
    const toastEl = document.getElementById('toast');
    const srStatus = document.getElementById('sr-status');

    let currentBookmarks = [];
    let bookmarkCache = [];
    let currentSort = 'most-recent'; // Default to most recent
    let currentView = 'bookmarks';
    let selectedFolder = null;
    let virtualizer;
    let focusIndex = -1; // keyboard-focused card in currentBookmarks

    const cardWidth = 200;
    const cardHeight = 150;
    const gap = 20;

    const MAX_FAVORITES = 12;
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
    };
    let settings = { ...DEFAULT_SETTINGS };
    // Bookmarks: { url, title }, stored by URL because bookmark IDs differ per computer.
    // Folders: { kind: 'folder', id, origin, path, title }, see resolveFolderPin.
    let favorites = [];
    let installId = ''; // identifies this computer's Chrome profile; never synced

    const FALLBACK_ICON = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><text y="18" font-size="18">🔖</text></svg>';

    // Site icons come from Chrome's local favicon cache ("favicon" permission), so no bookmark data leaves the computer.
    const faviconUrl = (pageUrl, size = 32) => {
        const url = new URL(chrome.runtime.getURL('/_favicon/'));
        url.searchParams.set('pageUrl', pageUrl);
        url.searchParams.set('size', String(size));
        return url.toString();
    };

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

    // ---------- Toast ----------
    let toastTimer;
    const showToast = (message) => {
        toastEl.textContent = message;
        toastEl.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1800);
    };

    // ---------- Opening links ----------
    // The page also runs as the toolbar popup (index.html?popup=1).
    const isPopup = new URLSearchParams(window.location.search).has('popup');
    if (isPopup) document.documentElement.classList.add('popup');

    const cantOpen = () => showToast("Chrome doesn't let extensions open that kind of link");
    // chrome.tabs leaves no window.opener behind and can open chrome:// pages.
    const openInNewTab = (url, active = true) => {
        chrome.tabs.create({ url, active }).catch(cantOpen);
    };
    const openInThisTab = (url) => {
        chrome.tabs.update({ url })
            .then(() => { if (isPopup) window.close(); })
            .catch(cantOpen);
    };

    // ---------- Theme management ----------
    const applyTheme = (themeKey) => {
        const theme = themes[themeKey];
        if (!theme) return;

        const root = document.documentElement;
        root.style.setProperty('--bg-gradient', theme.background);
        root.style.setProperty('--text-color', theme.textColor);
        root.style.setProperty('--card-bg', theme.cardBg);
        root.style.setProperty('--card-border', theme.cardBorder);
        root.style.setProperty('--hover-bg', theme.hoverBg);
        root.style.setProperty('--accent-color', theme.accent);
        root.style.setProperty('--header-bg', theme.headerBg);

        document.body.style.background = theme.background;
    };

    const setTheme = (themeKey) => {
        if (!themes[themeKey]) return;
        themeSelector.value = themeKey;
        applyTheme(themeKey);
        chrome.storage.sync.set({ selectedTheme: themeKey });
    };

    themeSelector.addEventListener('change', () => setTheme(themeSelector.value));

    // ---------- Bookmark loading from cache ----------
    const loadBookmarks = () => {
        loadingIndicator.style.display = 'block';
        errorMessage.style.display = 'none';

        chrome.storage.local.get('bookmarkCache', ({ bookmarkCache: cache }) => {
            if (cache) {
                bookmarkCache = cache;
                loadingIndicator.style.display = 'none';
                refreshFolderPins();
                renderFavorites();
                if (selectedFolder) {
                    selectedFolder = findNode(bookmarkCache, selectedFolder.id);
                }
                if (searchInput.value.trim() !== '') {
                    // A slower reload must not replace the results of what the user is typing.
                    searchBookmarks(searchInput.value);
                    return;
                }
                currentBookmarks = getCurrentItems();
                sortBookmarks(currentSort);
                renderStatus();
            } else {
                loadingIndicator.style.display = 'none';
                errorMessage.style.display = 'block';
                errorMessage.textContent = 'No bookmarks found. Please wait for the cache to be created.';
            }
        });
    };

    const findNode = (nodes, id) => {
        for (const node of nodes || []) {
            if (node.id === id) return node;
            const found = findNode(node.children, id);
            if (found) return found;
        }
        return null;
    };

    const getCurrentItems = () => {
        if (currentView === 'folders') {
            return getFolders(bookmarkCache);
        }

        if (selectedFolder) {
            return getBookmarkLinks(selectedFolder.children || []);
        }

        return getBookmarkLinks(bookmarkCache);
    };

    const getBookmarkLinks = (nodes) => {
        let bookmarks = [];
        const searchNodes = Array.isArray(nodes) ? nodes : [nodes];

        for (const node of searchNodes) {
            if (node.url) {
                bookmarks.push(node);
            }
            if (node.children) {
                bookmarks = bookmarks.concat(getBookmarkLinks(node.children));
            }
        }

        return bookmarks;
    };

    const getFolders = (nodes) => {
        let folders = [];
        const searchNodes = Array.isArray(nodes) ? nodes : [nodes];

        for (const node of searchNodes) {
            if (!node.url && node.children && node.id !== '0') {
                folders.push(node);
            }
            if (node.children) {
                folders = folders.concat(getFolders(node.children));
            }
        }

        return folders;
    };

    const renderStatus = () => {
        if (currentView === 'folders') {
            breadcrumb.textContent = currentBookmarks.length
                ? `${currentBookmarks.length} folders`
                : 'No folders found';
            return;
        }

        const scope = selectedFolder ? ` in ${selectedFolder.title}` : '';
        breadcrumb.textContent = currentBookmarks.length
            ? `${currentBookmarks.length} bookmarks${scope} sorted by ${sortLabel(currentSort)}`
            : `No bookmarks${scope} found`;
    };

    const sortLabel = (sortType) => {
        if (sortType === 'a-z') return 'A-Z';
        if (sortType === 'z-a') return 'Z-A';
        return 'recent';
    };

    const sortBookmarks = (sortType) => {
        currentSort = sortType;
        focusIndex = -1;

        currentBookmarks.sort((a, b) => {
            if (sortType === 'a-z') {
                return a.title.localeCompare(b.title);
            } else if (sortType === 'z-a') {
                return b.title.localeCompare(a.title);
            } else if (sortType === 'most-recent') {
                if (a.dateAdded && b.dateAdded) {
                    return b.dateAdded - a.dateAdded;
                } else if (a.dateAdded) {
                    return -1;
                } else if (b.dateAdded) {
                    return 1;
                }
                return 0;
            }
            return 0;
        });

        updateVirtualizer();
    };

    const getColumnCount = () => Math.max(1, Math.floor((bookmarksGrid.clientWidth - gap) / (cardWidth + gap)));

    let teardownVirtualizer = null;

    const updateVirtualizer = () => {
        // Release the previous virtualizer's scroll and resize listeners before making a new one.
        if (teardownVirtualizer) {
            teardownVirtualizer();
            teardownVirtualizer = null;
        }
        virtualizer = null;

        if (currentBookmarks.length === 0) {
            virtualList.innerHTML = '';
            virtualList.style.height = '0px';
            return;
        }

        const columnCount = getColumnCount();
        const rowCount = Math.ceil(currentBookmarks.length / columnCount);

        virtualizer = new VirtualCore.Virtualizer({
            count: rowCount,
            getScrollElement: () => bookmarksGrid,
            estimateSize: () => cardHeight + gap,
            overscan: 5,
            scrollToFn: VirtualCore.elementScroll,
            observeElementRect: VirtualCore.observeElementRect,
            observeElementOffset: VirtualCore.observeElementOffset,
            onChange: () => renderVirtualGrid(),
        });

        // Properly initialize the virtualizer; _didMount returns its teardown function.
        teardownVirtualizer = virtualizer._didMount();
        virtualizer._willUpdate();

        const totalSize = virtualizer.getTotalSize();
        virtualList.style.height = `${totalSize}px`;
        renderVirtualGrid();
    };

    const renderVirtualGrid = () => {
        if (!virtualizer) return;

        // Cards are rebuilt on every render; remember a focused star so keyboard users keep their place.
        const focusedStar = virtualList.contains(document.activeElement) && document.activeElement.classList.contains('star-button')
            ? document.activeElement.closest('.card').dataset.id
            : null;

        virtualList.innerHTML = '';
        const virtualItems = virtualizer.getVirtualItems();

        const columnCount = getColumnCount();

        // Calculate offset to center the grid
        const totalGridWidth = columnCount * cardWidth + (columnCount - 1) * gap;
        const leftOffset = Math.max(0, (bookmarksGrid.clientWidth - totalGridWidth) / 2);

        for (const virtualRow of virtualItems) {
            for (let i = 0; i < columnCount; i++) {
                const bookmarkIndex = virtualRow.index * columnCount + i;
                const bookmark = currentBookmarks[bookmarkIndex];

                if (!bookmark) continue;

                const left = leftOffset + i * (cardWidth + gap);
                const top = virtualRow.start;

                const card = createCard(bookmark);
                if (bookmarkIndex === focusIndex) {
                    card.classList.add('kb-focus');
                }
                card.style.position = 'absolute';
                card.style.top = `0px`;
                card.style.left = `0px`;
                card.style.width = `${cardWidth}px`;
                card.style.height = `${cardHeight}px`;
                card.style.transform = `translate(${left}px, ${top}px)`;
                virtualList.appendChild(card);
            }
        }

        if (focusedStar !== null) {
            const star = virtualList.querySelector(`.card[data-id="${CSS.escape(focusedStar)}"] .star-button`);
            if (star) star.focus({ preventScroll: true });
        }
    };

    const openFolder = (folder) => {
        selectedFolder = folder;
        currentView = 'bookmarks';
        searchInput.value = '';
        updateViewChips();
        currentBookmarks = getBookmarkLinks(folder.children || []);
        sortBookmarks(currentSort);
        renderStatus();
    };

    const STAR_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.3 5.8 21l1.6-7L2 9.2l7.1-.6z"/></svg>';

    const createStar = (item) => {
        const star = document.createElement('button');
        star.type = 'button';
        star.className = 'star-button';
        star.innerHTML = STAR_SVG;
        const pinned = isFavorite(item);
        star.classList.toggle('on', pinned);
        star.setAttribute('aria-pressed', String(pinned));
        star.setAttribute('aria-label', `${pinned ? 'Unpin' : 'Pin'} ${item.title}`);
        star.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleFavorite(item);
        });
        return star;
    };

    const createCard = (bookmark) => {
        const card = document.createElement('div');
        card.className = 'card';
        card.setAttribute('data-id', bookmark.id);
        card.setAttribute('data-title', bookmark.title);

        const title = document.createElement('div');
        title.className = 'title';
        title.textContent = bookmark.title;

        if (bookmark.url) {
            card.classList.add('bookmark-card');

            card.addEventListener('click', () => {
                openInNewTab(bookmark.url);
            });

            card.appendChild(createFavicon(bookmark.url));
            card.appendChild(createStar(bookmark));
        } else {
            card.classList.add('folder-card');
            card.addEventListener('click', () => openFolder(bookmark));

            const folderIcon = document.createElement('div');
            folderIcon.className = 'folder-icon';
            card.appendChild(folderIcon);
            card.appendChild(createStar(bookmark));
        }

        card.appendChild(title);
        return card;
    };

    // ---------- Search ----------
    const searchBookmarks = (query) => {
        const cleanQuery = query.trim();

        if (cleanQuery === '') {
            loadBookmarks();
            return;
        }

        breadcrumb.innerHTML = '';

        const searchRoot = selectedFolder && currentView === 'bookmarks'
            ? selectedFolder.children || []
            : bookmarkCache;
        const results = currentView === 'folders'
            ? searchFolders(bookmarkCache, cleanQuery.toLowerCase())
            : searchBookmarkLinks(searchRoot, cleanQuery.toLowerCase());
        currentBookmarks = results;
        breadcrumb.textContent = results.length
            ? `${results.length} result${results.length === 1 ? '' : 's'} for "${cleanQuery}"`
            : `No results for "${cleanQuery}"`;
        sortBookmarks(currentSort);
    };

    const searchBookmarkLinks = (nodes, query) => {
        let results = [];
        const searchNodes = Array.isArray(nodes) ? nodes : [nodes];

        for (const node of searchNodes) {
            if (node.url && (node.title.toLowerCase().includes(query) || node.url.toLowerCase().includes(query))) {
                results.push(node);
            }
            if (node.children) {
                results = results.concat(searchBookmarkLinks(node.children, query));
            }
        }

        return results;
    };

    const searchFolders = (nodes, query) => {
        return getFolders(nodes).filter(folder => folder.title.toLowerCase().includes(query));
    };

    searchInput.addEventListener('input', (e) => {
        searchBookmarks(e.target.value);
    });

    // ---------- Quick sort chips ----------
    const updateSortChips = () => {
        sortChips.forEach(chip => {
            const isActive = chip.dataset.sort === currentSort;
            chip.classList.toggle('active', isActive);
            chip.setAttribute('aria-pressed', String(isActive));
        });
    };

    sortChips.forEach(chip => {
        chip.addEventListener('click', () => {
            sortBookmarks(chip.dataset.sort);
            updateSortChips();
            if (searchInput.value.trim() === '') {
                renderStatus();
            }
        });
    });

    const updateViewChips = () => {
        viewChips.forEach(chip => {
            const isActive = chip.dataset.view === currentView;
            chip.classList.toggle('active', isActive);
            chip.setAttribute('aria-selected', String(isActive));
        });
    };

    viewChips.forEach(chip => {
        chip.addEventListener('click', () => {
            currentView = chip.dataset.view;
            selectedFolder = null;
            searchInput.value = '';
            updateViewChips();
            loadBookmarks();
        });
    });

    // ---------- Favorites ----------
    const FOLDER_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.6l2.2 2.2h7.2A2.5 2.5 0 0 1 21 8.7v8.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/></svg>';

    const isFolderPin = (fav) => !!fav && fav.kind === 'folder';

    // A folder's path starts with its top-level folder's ID (Bookmarks bar, Other bookmarks and
    // Mobile bookmarks have the same IDs everywhere), then the folder titles down to it.
    const folderPath = (id) => {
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
        return walk(bookmarkCache, []);
    };

    const findFolderByPath = (path) => {
        if (!Array.isArray(path) || path.length === 0 || !bookmarkCache) return null;
        const root = bookmarkCache[0];
        let node = ((root && root.children) || []).find(n => !n.url && n.id === path[0]);
        for (const title of path.slice(1)) {
            if (!node) return null;
            node = (node.children || []).find(n => !n.url && n.title === title);
        }
        return node || null;
    };

    // Folder IDs differ between computers, so only the computer that pinned a folder trusts the
    // stored ID (which survives renames and moves). Other computers find the folder by its path.
    const resolveFolderPin = (fav) => {
        if (!bookmarkCache) return null;
        if (fav.origin && fav.origin === installId) {
            const node = findNode(bookmarkCache, fav.id);
            return node && !node.url ? node : null;
        }
        return findFolderByPath(fav.path);
    };

    const sameFolderPin = (a, b) => isFolderPin(a) && isFolderPin(b)
        && a.id === b.id && a.origin === b.origin && JSON.stringify(a.path) === JSON.stringify(b.path);

    // item is a bookmark node, a folder node, or a stored folder pin.
    const pinIndex = (item) => {
        if (item.url) return favorites.findIndex(f => !isFolderPin(f) && f.url === item.url);
        if (isFolderPin(item)) return favorites.findIndex(f => sameFolderPin(f, item));
        return favorites.findIndex(f => isFolderPin(f) && (resolveFolderPin(f) || {}).id === item.id);
    };
    const isFavorite = (item) => pinIndex(item) >= 0;

    // chrome.storage.sync allows 8 KB per item, so cap what one pin can take.
    const MAX_PIN_URL = 500;
    const MAX_PIN_TITLE = 80;

    const saveFavorites = (previous, failMessage) => {
        chrome.storage.sync.set({ favorites }).catch(() => {
            favorites = previous;
            renderFavorites();
            renderVirtualGrid();
            showToast(failMessage);
        });
    };

    const toggleFavorite = (item) => {
        const previous = favorites;
        const index = pinIndex(item);
        if (index >= 0) {
            favorites = favorites.filter((_, i) => i !== index);
            showToast(`Unpinned ${item.title}`);
        } else {
            if (favorites.length >= MAX_FAVORITES) {
                showToast(`You can pin up to ${MAX_FAVORITES} favorites. Unpin one first.`);
                return;
            }
            let entry;
            if (item.url) {
                if (item.url.length > MAX_PIN_URL) {
                    showToast('That link is too long to pin');
                    return;
                }
                entry = { url: item.url, title: (item.title || '').slice(0, MAX_PIN_TITLE) };
            } else {
                const path = folderPath(item.id);
                if (!path || !installId || JSON.stringify(path).length > MAX_PIN_URL) {
                    showToast("That folder can't be pinned");
                    return;
                }
                entry = { kind: 'folder', id: item.id, origin: installId, path, title: (item.title || '').slice(0, MAX_PIN_TITLE) };
            }
            favorites = [...favorites, entry];
            showToast(`Pinned ${item.title}`);
        }
        saveFavorites(previous, "Couldn't save your favorites. Try again in a minute.");
        renderFavorites();
        renderVirtualGrid();
    };

    const pillLabel = (item) => {
        if (item.title) return item.title;
        try {
            return new URL(item.url).hostname;
        } catch (e) {
            return item.url;
        }
    };

    const openPinnedFolder = (fav) => {
        const node = resolveFolderPin(fav);
        if (!node) {
            showToast("That folder isn't on this computer");
            return;
        }
        openFolder(node);
    };

    const createPill = (item, { removable = false, index = -1, folder = null } = {}) => {
        const pill = document.createElement('div');
        pill.className = 'pin-pill';
        const text = isFolderPin(item) ? ((folder && folder.title) || item.title || 'Folder') : pillLabel(item);

        let link;
        if (isFolderPin(item)) {
            pill.classList.add('pin-folder');
            link = document.createElement('button');
            link.type = 'button';
            link.className = 'pin-link';
            link.title = `Open folder ${text}`;
            link.innerHTML = FOLDER_SVG;
            link.addEventListener('click', () => openPinnedFolder(item));
        } else {
            link = document.createElement('a');
            link.className = 'pin-link';
            link.href = item.url;
            link.title = item.url;
            link.rel = 'noopener noreferrer';
            link.addEventListener('click', (e) => {
                e.preventDefault();
                openInNewTab(item.url);
            });
            link.appendChild(createFavicon(item.url, 32));
        }
        link.draggable = false;
        const label = document.createElement('span');
        label.textContent = text;
        link.appendChild(label);
        pill.appendChild(link);

        if (removable) {
            pill.draggable = true;
            pill.dataset.index = String(index);

            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'pin-remove';
            remove.setAttribute('aria-label', `Unpin ${text}`);
            remove.textContent = '×';
            remove.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleFavorite(item);
            });
            pill.appendChild(remove);
        }
        return pill;
    };

    let dragIndex = -1;
    favoritesRow.addEventListener('dragstart', (e) => {
        const pill = e.target.closest('.pin-pill');
        if (!pill) return;
        dragIndex = Number(pill.dataset.index);
        pill.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
    });
    favoritesRow.addEventListener('dragend', (e) => {
        const pill = e.target.closest('.pin-pill');
        if (pill) pill.classList.remove('dragging');
        dragIndex = -1;
    });
    favoritesRow.addEventListener('dragover', (e) => {
        if (dragIndex < 0) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
    });
    favoritesRow.addEventListener('drop', (e) => {
        if (dragIndex < 0) return;
        e.preventDefault();
        const target = e.target.closest('.pin-pill');
        const to = target ? Number(target.dataset.index) : favorites.length - 1;
        const from = dragIndex;
        dragIndex = -1; // the dragged pill is re-rendered away, so dragend may never fire
        if (to === from) return;
        const previous = favorites;
        const next = [...favorites];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        favorites = next;
        saveFavorites(previous, "Couldn't save the new order. Try again in a minute.");
        renderFavorites();
    });

    // Pins in display order. A folder pin that this computer can't find (deleted elsewhere, or not
    // synced here yet) is hidden but kept, so it isn't lost for the computers that have it.
    const visibleFavorites = () => favorites
        .map((fav, index) => ({ fav, index, folder: isFolderPin(fav) ? resolveFolderPin(fav) : null }))
        .filter(e => !isFolderPin(e.fav) || e.folder || !bookmarkCache);

    // On the computer that pinned a folder: follow renames and moves, and drop the pin if the
    // folder was deleted. Other computers never write, so two computers can't fight over a pin.
    const refreshFolderPins = () => {
        const root = bookmarkCache && bookmarkCache[0];
        if (!installId || !root || !(root.children || []).length) return;
        let changed = false;
        const next = [];
        for (const fav of favorites) {
            if (!isFolderPin(fav) || fav.origin !== installId) {
                next.push(fav);
                continue;
            }
            const node = findNode(bookmarkCache, fav.id);
            if (!node || node.url) {
                changed = true;
                continue;
            }
            const path = folderPath(fav.id);
            const title = (node.title || '').slice(0, MAX_PIN_TITLE);
            if (path && JSON.stringify(path).length <= MAX_PIN_URL
                && (title !== fav.title || JSON.stringify(path) !== JSON.stringify(fav.path))) {
                next.push({ ...fav, title, path });
                changed = true;
            } else {
                next.push(fav);
            }
        }
        if (changed) {
            const previous = favorites;
            favorites = next;
            saveFavorites(previous, "Couldn't update your pinned folders. Try again in a minute.");
        }
    };

    const renderFavorites = () => {
        favoritesSection.hidden = !settings.showFavorites;
        favoritesRow.innerHTML = '';
        const visible = visibleFavorites();

        if (visible.length === 0) {
            favoritesHint.textContent = '';
            const empty = document.createElement('div');
            empty.className = 'pin-empty';
            empty.innerHTML = STAR_SVG;
            const text = document.createElement('span');
            text.textContent = 'Hover a bookmark or folder and click its star to pin it here.';
            empty.appendChild(text);
            favoritesRow.appendChild(empty);
            return;
        }

        favoritesHint.textContent = visible.length > 1 ? 'Drag to reorder' : '';
        visible.forEach(({ fav, index, folder }) => {
            favoritesRow.appendChild(createPill(fav, { removable: true, index, folder }));
        });
    };

    // ---------- Most visited (optional topSites permission) ----------
    const renderTopSites = () => {
        if (!settings.showTopSites || !chrome.topSites) {
            topSitesSection.hidden = true;
            return;
        }
        chrome.topSites.get((sites) => {
            topSitesRow.innerHTML = '';
            const list = (sites || []).slice(0, 8);
            topSitesSection.hidden = list.length === 0;
            list.forEach(site => topSitesRow.appendChild(createPill(site)));
        });
    };

    // ---------- Password manager ----------
    const isAllowedVaultUrl = (value) => /^(https:\/\/|chrome:\/\/)\S+$/i.test(value.trim());

    const getPasswordManager = () => {
        if (settings.pm === 'off') return null;
        if (settings.pm === 'custom') {
            return { name: 'password manager', url: isAllowedVaultUrl(settings.pmUrl) ? settings.pmUrl.trim() : '' };
        }
        return PASSWORD_MANAGERS[settings.pm] || PASSWORD_MANAGERS.gpm;
    };

    const openPasswordManager = () => {
        const pm = getPasswordManager();
        if (!pm) return;
        if (!pm.url) {
            openSettings();
            pmUrlInput.focus();
            showToast('Add your vault address first');
            return;
        }
        openInNewTab(pm.url);
    };

    const renderPasswordButton = () => {
        const pm = getPasswordManager();
        passwordButton.hidden = !pm;
        if (pm) {
            const label = `Open ${pm.name}`;
            passwordButton.setAttribute('aria-label', label);
            passwordButton.dataset.tip = label;
        }
    };

    passwordButton.addEventListener('click', openPasswordManager);

    // ---------- Settings panel ----------
    const saveSettings = () => chrome.storage.sync.set({ settings });

    const renderSettingsControls = () => {
        pmSelect.value = settings.pm;
        pmUrlRow.hidden = settings.pm !== 'custom';
        pmUrlInput.value = settings.pmUrl;
        pmUrlError.hidden = true;
        favoritesToggle.checked = settings.showFavorites;
        topSitesToggle.checked = settings.showTopSites && !!chrome.topSites;
    };

    const isSettingsOpen = () => !settingsPanel.hidden;

    const openSettings = () => {
        settingsPanel.hidden = false;
        settingsButton.setAttribute('aria-expanded', 'true');
        settingsButton.classList.add('is-open');
    };

    const closeSettings = () => {
        settingsPanel.hidden = true;
        settingsButton.setAttribute('aria-expanded', 'false');
        settingsButton.classList.remove('is-open');
    };

    settingsButton.addEventListener('click', (e) => {
        e.stopPropagation();
        if (isSettingsOpen()) closeSettings(); else openSettings();
    });

    document.addEventListener('click', (e) => {
        if (isSettingsOpen() && !settingsPanel.contains(e.target) && e.target !== settingsButton) {
            closeSettings();
        }
    });

    pmSelect.addEventListener('change', () => {
        settings = { ...settings, pm: pmSelect.value };
        pmUrlRow.hidden = settings.pm !== 'custom';
        saveSettings();
        renderPasswordButton();
        if (settings.pm === 'custom') pmUrlInput.focus();
    });

    pmUrlInput.addEventListener('change', () => {
        const value = pmUrlInput.value.trim();
        if (value && !isAllowedVaultUrl(value)) {
            pmUrlError.hidden = false;
            return;
        }
        pmUrlError.hidden = true;
        settings = { ...settings, pmUrl: value };
        saveSettings();
        renderPasswordButton();
    });

    favoritesToggle.addEventListener('change', () => {
        settings = { ...settings, showFavorites: favoritesToggle.checked };
        saveSettings();
        renderFavorites();
    });

    topSitesToggle.addEventListener('change', () => {
        if (!topSitesToggle.checked) {
            settings = { ...settings, showTopSites: false };
            saveSettings();
            renderTopSites();
            chrome.permissions.remove({ permissions: ['topSites'] });
            return;
        }
        if (isPopup) {
            // Chrome's permission prompt would close the popup before we could save, so ask from a full tab.
            topSitesToggle.checked = false;
            openInNewTab(chrome.runtime.getURL('index.html#settings'));
            return;
        }
        // Must run inside the click so Chrome shows its permission prompt.
        chrome.permissions.request({ permissions: ['topSites'] }, (granted) => {
            if (!granted) {
                topSitesToggle.checked = false;
                showToast('Most visited needs permission to read your top sites');
                return;
            }
            settings = { ...settings, showTopSites: true };
            saveSettings();
            // chrome.topSites appears on this page only after a reload once granted.
            if (chrome.topSites) renderTopSites(); else window.location.reload();
        });
    });

    // ---------- Sync between open tabs ----------
    chrome.storage.onChanged.addListener((changes, namespace) => {
        if (namespace === 'local' && changes.bookmarkCache) {
            loadBookmarks();
        }
        if (namespace === 'sync') {
            if (changes.favorites) {
                const incomingFavorites = Array.isArray(changes.favorites.newValue) ? changes.favorites.newValue : [];
                if (JSON.stringify(incomingFavorites) !== JSON.stringify(favorites)) {
                    favorites = incomingFavorites;
                    renderFavorites();
                    renderVirtualGrid();
                }
            }
            const incoming = changes.settings
                ? { ...DEFAULT_SETTINGS, ...(changes.settings.newValue || {}) }
                : null;
            // Our own saves echo back here too; re-rendering then would wipe what the user is typing.
            if (incoming && JSON.stringify(incoming) !== JSON.stringify(settings)) {
                settings = incoming;
                renderSettingsControls();
                renderPasswordButton();
                renderFavorites();
                renderTopSites();
                renderVirtualGrid();
            }
            if (changes.selectedTheme && changes.selectedTheme.newValue) {
                themeSelector.value = changes.selectedTheme.newValue;
                applyTheme(changes.selectedTheme.newValue);
            }
        }
    });

    const resizeObserver = new ResizeObserver(() => {
        if (virtualizer && currentBookmarks.length > 0) {
            updateVirtualizer();
        }
    });

    resizeObserver.observe(bookmarksGrid);
    // Scrolling re-renders through the virtualizer's own onChange, so no extra scroll listener is needed.

    // ---------- Keyboard navigation ----------
    const setFocusIndex = (index) => {
        if (currentBookmarks.length === 0) return;
        focusIndex = Math.max(0, Math.min(currentBookmarks.length - 1, index));
        const focusedItem = currentBookmarks[focusIndex];
        srStatus.textContent = `${focusedItem.title}, ${focusIndex + 1} of ${currentBookmarks.length}`;
        if (virtualizer) {
            virtualizer.scrollToIndex(Math.floor(focusIndex / getColumnCount()), { align: 'auto' });
        }
        renderVirtualGrid();
    };

    const clearFocus = () => {
        focusIndex = -1;
        renderVirtualGrid();
    };

    const openFocused = (newTab) => {
        const item = currentBookmarks[focusIndex];
        if (!item) return;
        if (!item.url) {
            openFolder(item);
            return;
        }
        if (newTab) {
            openInNewTab(item.url, false);
            showToast(`Opened ${item.title} in a new tab`);
        } else {
            openInThisTab(item.url);
        }
    };

    const isShortcutsOpen = () => !shortcutsOverlay.hidden;
    let focusBeforeShortcuts = null;
    const toggleShortcuts = (open = !isShortcutsOpen()) => {
        if (open === isShortcutsOpen()) return;
        shortcutsOverlay.hidden = !open;
        if (open) {
            focusBeforeShortcuts = document.activeElement;
            shortcutsOverlay.querySelector('.shortcuts-sheet').focus();
        } else if (focusBeforeShortcuts && document.contains(focusBeforeShortcuts)) {
            focusBeforeShortcuts.focus();
        }
    };
    shortcutsOverlay.addEventListener('click', (e) => {
        if (e.target === shortcutsOverlay) toggleShortcuts(false);
    });

    // ---------- Command Palette ----------
    const commandPalette = document.getElementById('command-palette');
    const commandInput = document.getElementById('command-input');
    const commandResults = document.getElementById('command-results');
    const commandPaletteBackdrop = document.getElementById('command-palette-backdrop');
    let isCommandPaletteOpen = false;
    let commands = [];
    let filteredCommands = [];
    let selectedCommandIndex = 0;

    const toggleCommandPalette = () => {
        isCommandPaletteOpen = !isCommandPaletteOpen;
        commandPalette.style.display = isCommandPaletteOpen ? 'block' : 'none';
        commandPaletteBackdrop.style.display = isCommandPaletteOpen ? 'block' : 'none';
        if (isCommandPaletteOpen) {
            closeSettings();
            commandInput.value = '';
            selectedCommandIndex = 0;
            commandInput.focus();
            generateCommands();
            renderCommands();
        }
    };

    const generateCommands = () => {
        commands = [];
        const pm = getPasswordManager();
        if (pm) {
            commands.push({ type: 'command', title: `Open passwords (${pm.name})`, keywords: 'password vault login', action: openPasswordManager });
        }
        commands.push({ type: 'command', title: 'Keyboard shortcuts', keywords: 'help keys', action: () => toggleShortcuts(true) });
        commands.push({ type: 'command', title: 'Settings', keywords: 'preferences options', action: openSettings });
        Object.entries(themes).forEach(([key, theme]) => {
            commands.push({ type: 'command', title: `Theme: ${theme.name}`, keywords: 'switch theme', action: () => setTheme(key) });
        });
        const allBookmarks = getBookmarkLinks(bookmarkCache);
        allBookmarks.forEach(item => {
            commands.push({
                type: 'bookmark',
                title: item.title,
                keywords: item.url,
                action: () => openInNewTab(item.url),
            });
        });
        filteredCommands = commands;
    };

    const renderCommands = () => {
        commandResults.innerHTML = '';
        filteredCommands.forEach((command, index) => {
            const li = document.createElement('li');
            li.textContent = command.title;
            if (index === selectedCommandIndex) {
                li.classList.add('selected');
            }
            li.addEventListener('click', (e) => {
                // Keep this click from reaching the document handler that closes the settings panel.
                e.stopPropagation();
                selectedCommandIndex = index;
                executeCommand();
            });
            commandResults.appendChild(li);
        });
    };

    const executeCommand = () => {
        const command = filteredCommands[selectedCommandIndex];
        if (command) {
            toggleCommandPalette();
            command.action();
        }
    };

    commandInput.addEventListener('input', () => {
        const query = commandInput.value.toLowerCase();
        filteredCommands = commands.filter(command =>
            command.title.toLowerCase().includes(query) || (command.keywords || '').toLowerCase().includes(query));
        selectedCommandIndex = 0;
        renderCommands();
    });

    commandInput.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (filteredCommands.length === 0) return;
            selectedCommandIndex = (selectedCommandIndex + 1) % filteredCommands.length;
            renderCommands();
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (filteredCommands.length === 0) return;
            selectedCommandIndex = (selectedCommandIndex - 1 + filteredCommands.length) % filteredCommands.length;
            renderCommands();
        } else if (e.key === 'Enter') {
            executeCommand();
        } else if (e.key === 'Escape') {
            toggleCommandPalette();
        }
    });

    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            toggleCommandPalette();
            return;
        }
        if (isCommandPaletteOpen) return; // the palette input handles its own keys

        // Alt+1…9 opens a favorite, even while typing in search.
        if (e.altKey && !e.ctrlKey && !e.metaKey && /^Digit[1-9]$/.test(e.code)) {
            const entry = visibleFavorites()[Number(e.code.slice(5)) - 1];
            if (entry && settings.showFavorites) {
                e.preventDefault();
                if (isFolderPin(entry.fav)) openPinnedFolder(entry.fav);
                else openInThisTab(entry.fav.url);
            }
            return;
        }

        if (isShortcutsOpen()) {
            if (e.key === 'Escape' || e.key === '?') {
                e.preventDefault();
                toggleShortcuts(false);
            }
            return;
        }

        if (e.key === 'Escape' && isSettingsOpen()) {
            closeSettings();
            settingsButton.focus();
            return;
        }

        const active = document.activeElement;
        const typing = active && ['INPUT', 'SELECT', 'TEXTAREA'].includes(active.tagName);

        if (typing) {
            if (active === searchInput && e.key === 'ArrowDown' && currentBookmarks.length > 0) {
                e.preventDefault();
                searchInput.blur();
                setFocusIndex(0);
            }
            return;
        }

        // A focused button or link (star, chip, pill, gear) keeps its own Enter/Space/F/arrow behaviour.
        const onControl = active && active !== document.body && active.matches('button, a, [role="tab"], [tabindex]');
        if (onControl && ['Enter', ' ', 'f', 'F', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
            return;
        }

        if (e.ctrlKey || e.metaKey || e.altKey) {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && focusIndex >= 0) {
                e.preventDefault();
                openFocused(true);
            }
            return;
        }

        const columns = getColumnCount();
        switch (e.key) {
            case '/':
                e.preventDefault();
                clearFocus();
                searchInput.focus();
                break;
            case '?':
                e.preventDefault();
                toggleShortcuts(true);
                break;
            case 'ArrowRight':
                e.preventDefault();
                setFocusIndex(focusIndex < 0 ? 0 : focusIndex + 1);
                break;
            case 'ArrowLeft':
                e.preventDefault();
                setFocusIndex(focusIndex < 0 ? 0 : focusIndex - 1);
                break;
            case 'ArrowDown':
                e.preventDefault();
                setFocusIndex(focusIndex < 0 ? 0 : focusIndex + columns);
                break;
            case 'ArrowUp':
                e.preventDefault();
                if (focusIndex >= 0 && focusIndex < columns) {
                    clearFocus();
                    searchInput.focus();
                } else {
                    setFocusIndex(focusIndex < 0 ? 0 : focusIndex - columns);
                }
                break;
            case 'Enter':
                if (focusIndex >= 0) {
                    e.preventDefault();
                    openFocused(false);
                }
                break;
            case 'f':
            case 'F': {
                const item = currentBookmarks[focusIndex];
                if (item) {
                    e.preventDefault();
                    toggleFavorite(item);
                }
                break;
            }
            case 'P':
                if (e.shiftKey) {
                    e.preventDefault();
                    openPasswordManager();
                }
                break;
            case 'Escape':
                clearFocus();
                searchInput.focus();
                break;
            default:
                break;
        }
    });

    commandPaletteBackdrop.addEventListener('click', toggleCommandPalette);

    // ---------- Start ----------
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

    loadInstallId().then((id) => {
        installId = id;
        chrome.storage.sync.get(['selectedTheme', 'settings', 'favorites'], startApp);
    });

    function startApp(result) {
        const stored = result || {};
        const themeKey = themes[stored.selectedTheme] ? stored.selectedTheme : 'tokyo-night';
        themeSelector.value = themeKey;
        applyTheme(themeKey);

        settings = { ...DEFAULT_SETTINGS, ...(stored.settings || {}) };
        favorites = Array.isArray(stored.favorites) ? stored.favorites : [];

        renderSettingsControls();
        renderPasswordButton();
        renderFavorites();
        renderTopSites();
        updateSortChips();
        loadBookmarks();
        if (window.location.hash === '#settings') openSettings();
    }
});
