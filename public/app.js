document.addEventListener('DOMContentLoaded', () => {
    const themeSelector = document.getElementById('theme-selector');
    const bookmarksGrid = document.getElementById('bookmarks-grid');
    const virtualList = bookmarksGrid.querySelector('.virtual-list');
    const loadingIndicator = document.getElementById('loading-indicator');
    const errorMessage = document.getElementById('error-message');
    const searchInput = document.getElementById('search-input');
    const breadcrumb = document.getElementById('breadcrumb');
    const sortDropdown = document.getElementById('sort-dropdown');

    let currentFolderId = '0'; // Start at the root
    let currentBookmarks = [];
    let bookmarkCache = [];
    let currentSort = 'most-recent'; // Default to most recent
    let virtualizer;

    const cardWidth = 200;
    const cardHeight = 150;
    const gap = 20;

    // Theme management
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

    chrome.storage.sync.get('selectedTheme', ({ selectedTheme }) => {
        const themeKey = selectedTheme || 'tokyo-night';
        themeSelector.value = themeKey;
        applyTheme(themeKey);
    });

    themeSelector.addEventListener('change', () => {
        const themeKey = themeSelector.value;
        chrome.storage.sync.set({ selectedTheme: themeKey }, () => {
            applyTheme(themeKey);
        });
    });

    // Bookmark loading from cache
    const loadBookmarks = (folderId) => {
        currentFolderId = folderId;
        loadingIndicator.style.display = 'block';
        errorMessage.style.display = 'none';

        chrome.storage.local.get('bookmarkCache', ({ bookmarkCache: cache }) => {
            if (cache) {
                bookmarkCache = cache;
                const folder = findFolder(bookmarkCache, folderId);
                if (folder && folder.children) {
                    loadingIndicator.style.display = 'none';
                    currentBookmarks = folder.children;
                    sortBookmarks(currentSort);
                    renderBreadcrumb(folderId);
                } else {
                    loadingIndicator.style.display = 'none';
                    errorMessage.style.display = 'block';
                    errorMessage.textContent = 'Folder not found.';
                }
            } else {
                loadingIndicator.style.display = 'none';
                errorMessage.style.display = 'block';
                errorMessage.textContent = 'No bookmarks found. Please wait for the cache to be created.';
            }
        });
    };

    const findFolder = (nodes, folderId) => {
        // Handle root case - Chrome's bookmark tree root
        if (folderId === '0') {
            // bookmarkCache is an array, return the first (root) element
            return Array.isArray(nodes) && nodes.length > 0 ? nodes[0] : null;
        }

        // If nodes is an array, search through it
        const searchNodes = Array.isArray(nodes) ? nodes : [nodes];

        for (const node of searchNodes) {
            if (node.id === folderId) return node;
            if (node.children) {
                const found = findFolder(node.children, folderId);
                if (found) return found;
            }
        }
        return null;
    };

    const sortBookmarks = (sortType) => {
        currentSort = sortType;
        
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

    const updateVirtualizer = () => {
        // Clean up old virtualizer
        if (virtualizer && virtualizer.observer) {
            virtualizer.observer.disconnect();
        }

        if (currentBookmarks.length === 0) {
            virtualList.innerHTML = '';
            virtualList.style.height = '0px';
            return;
        }

        const columnCount = Math.max(1, Math.floor((bookmarksGrid.clientWidth - gap) / (cardWidth + gap)));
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

        // Properly initialize the virtualizer
        const cleanup = virtualizer._didMount();
        virtualizer._willUpdate();

        const totalSize = virtualizer.getTotalSize();
        virtualList.style.height = `${totalSize}px`;
        renderVirtualGrid();
    }

    const renderVirtualGrid = () => {
        if (!virtualizer) return;

        virtualList.innerHTML = '';
        const virtualItems = virtualizer.getVirtualItems();

        const columnCount = Math.max(1, Math.floor((bookmarksGrid.clientWidth - gap) / (cardWidth + gap)));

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
                card.style.position = 'absolute';
                card.style.top = `0px`;
                card.style.left = `0px`;
                card.style.width = `${cardWidth}px`;
                card.style.height = `${cardHeight}px`;
                card.style.transform = `translate(${left}px, ${top}px)`;
                virtualList.appendChild(card);
            }
        }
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
            let previewTimer;

            card.addEventListener('mouseenter', () => {
                previewTimer = setTimeout(() => {
                    chrome.runtime.sendMessage({ type: 'checkUrl', url: bookmark.url }, (response) => {
                        if (response && response.canEmbed) {
                            card.classList.add('preview-active');
                            const iframe = document.createElement('iframe');
                            iframe.src = bookmark.url;
                            card.innerHTML = '';
                            card.appendChild(iframe);
                        } else {
                            card.classList.add('no-preview');
                        }
                    });
                }, 500);
            });

            card.addEventListener('mouseleave', () => {
                clearTimeout(previewTimer);
                if (card.classList.contains('preview-active')) {
                    card.classList.remove('preview-active');
                    card.innerHTML = '';
                    const favicon = document.createElement('img');
                    // Use Google's favicon service
                    try {
                        const urlObj = new URL(bookmark.url);
                        favicon.src = `https://www.google.com/s2/favicons?domain=${urlObj.hostname}&sz=32`;
                    } catch (e) {
                        favicon.src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><text y="18" font-size="18">🔖</text></svg>';
                    }
                    favicon.alt = '';
                    favicon.onerror = () => {
                        favicon.src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><text y="18" font-size="18">🔖</text></svg>';
                    };
                    card.appendChild(favicon);
                    card.appendChild(title);
                }
                if (card.classList.contains('no-preview')) {
                    card.classList.remove('no-preview');
                }
            });

            card.addEventListener('click', () => {
                if (!card.classList.contains('preview-active')) {
                    window.open(bookmark.url, '_blank');
                }
            });

            const favicon = document.createElement('img');
            // Use Google's favicon service which works reliably
            try {
                const urlObj = new URL(bookmark.url);
                favicon.src = `https://www.google.com/s2/favicons?domain=${urlObj.hostname}&sz=32`;
            } catch (e) {
                // Fallback to a generic icon if URL parsing fails
                favicon.src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><text y="18" font-size="18">🔖</text></svg>';
            }
            favicon.alt = '';
            favicon.onerror = () => {
                // If favicon fails to load, show a bookmark icon
                favicon.src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><text y="18" font-size="18">🔖</text></svg>';
            };
            card.appendChild(favicon);

        } else {
            card.classList.add('folder-card');
            card.addEventListener('click', () => loadBookmarks(bookmark.id));

            const folderIcon = document.createElement('div');
            folderIcon.className = 'folder-icon';
            card.appendChild(folderIcon);
        }

        card.appendChild(title);
        return card;
    };

    const renderBreadcrumb = (folderId) => {
        breadcrumb.innerHTML = '';
        if (folderId === '0') {
            const root = document.createElement('span');
            root.textContent = 'Bookmarks';
            breadcrumb.appendChild(root);
            return;
        }

        const ancestors = getAncestors(bookmarkCache, folderId);
        if (ancestors) {
            ancestors.forEach(ancestor => {
                const link = document.createElement('a');
                if (ancestor.id === '0') {
                    ancestor.title = 'Bookmarks';
                }
                link.textContent = ancestor.title;
                link.href = '#';
                link.addEventListener('click', (e) => {
                    e.preventDefault();
                    loadBookmarks(ancestor.id);
                });
                breadcrumb.appendChild(link);
                breadcrumb.append(' / ');
            });
        }

        const current = findFolder(bookmarkCache, folderId);
        if(current){
            const currentFolderText = document.createElement('span');
            currentFolderText.textContent = current.title;
            breadcrumb.appendChild(currentFolderText);
        }
    };

    const getAncestors = (nodes, folderId, parents = []) => {
        // Handle array case
        const searchNodes = Array.isArray(nodes) ? nodes : [nodes];

        for (const node of searchNodes) {
            if (node.id === folderId) {
                return parents;
            }
            if (node.children) {
                const newParents = [...parents, node]
                const found = getAncestors(node.children, folderId, newParents);
                if (found) {
                    return found;
                }
            }
        }
        return null;
    };

    const searchBookmarks = (query) => {
        if (query.trim() === '') {
            loadBookmarks(currentFolderId);
            return;
        }

        breadcrumb.innerHTML = '';
        
        const results = searchTree(bookmarkCache, query.toLowerCase());
        currentBookmarks = results;
        sortBookmarks(currentSort);
    };

    const searchTree = (nodes, query) => {
        let results = [];
        // Handle array case
        const searchNodes = Array.isArray(nodes) ? nodes : [nodes];

        for (const node of searchNodes) {
            if (node.title.toLowerCase().includes(query) || (node.url && node.url.toLowerCase().includes(query))) {
                results.push(node);
            }
            if (node.children) {
                results = results.concat(searchTree(node.children, query));
            }
        }
        return results;
    };

    searchInput.addEventListener('keyup', (e) => {
        searchBookmarks(e.target.value);
    });

    sortDropdown.addEventListener('change', (e) => {
        const sortType = e.target.value;
        if (sortType) {
            sortBookmarks(sortType);
        }
    });

    chrome.storage.onChanged.addListener((changes, namespace) => {
        if (namespace === 'local' && changes.bookmarkCache) {
            loadBookmarks(currentFolderId);
        }
    });

    const resizeObserver = new ResizeObserver(() => {
        if (virtualizer && currentBookmarks.length > 0) {
            updateVirtualizer();
        }
    });

    resizeObserver.observe(bookmarksGrid);

    // Add scroll listener to update virtualizer
    bookmarksGrid.addEventListener('scroll', () => {
        if (virtualizer) {
            renderVirtualGrid();
        }
    });

    // Command Palette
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
            commandInput.focus();
            generateCommands();
            renderCommands();
        }
    };

    const generateCommands = () => {
        commands = [];
        // Add bookmarks and folders
        const allBookmarks = searchTree(bookmarkCache, '');
        allBookmarks.forEach(item => {
            if(item.url) {
                commands.push({
                    type: 'bookmark',
                    title: item.title,
                    action: () => window.open(item.url, '_blank'),
                });
            } else {
                commands.push({
                    type: 'folder',
                    title: `Go to folder: ${item.title}`,
                    action: () => loadBookmarks(item.id),
                });
            }
        });
        // Add other commands
        commands.push({
            type: 'command',
            title: 'Switch Theme',
            action: () => themeToggle.click(),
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
            li.addEventListener('click', () => {
                selectedCommandIndex = index;
                executeCommand();
            });
            commandResults.appendChild(li);
        });
    };

    const executeCommand = () => {
        if (filteredCommands[selectedCommandIndex]) {
            filteredCommands[selectedCommandIndex].action();
            toggleCommandPalette();
        }
    };

    commandInput.addEventListener('input', () => {
        const query = commandInput.value.toLowerCase();
        filteredCommands = commands.filter(command => command.title.toLowerCase().includes(query));
        selectedCommandIndex = 0;
        renderCommands();
    });

    commandInput.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            selectedCommandIndex = (selectedCommandIndex + 1) % filteredCommands.length;
            renderCommands();
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            selectedCommandIndex = (selectedCommandIndex - 1 + filteredCommands.length) % filteredCommands.length;
            renderCommands();
        } else if (e.key === 'Enter') {
            executeCommand();
        } else if (e.key === 'Escape') {
            toggleCommandPalette();
        }
    });

    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
            e.preventDefault();
            toggleCommandPalette();
        }
    });

    commandPaletteBackdrop.addEventListener('click', toggleCommandPalette);
    
    loadBookmarks(currentFolderId);
});
