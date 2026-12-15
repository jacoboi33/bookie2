// background.js

const cacheBookmarks = () => {
    chrome.bookmarks.getTree((bookmarkTree) => {
        chrome.storage.local.set({ bookmarkCache: bookmarkTree });
    });
};

chrome.runtime.onInstalled.addListener(cacheBookmarks);
chrome.runtime.onStartup.addListener(cacheBookmarks);

chrome.bookmarks.onCreated.addListener(cacheBookmarks);
chrome.bookmarks.onRemoved.addListener(cacheBookmarks);
chrome.bookmarks.onChanged.addListener(cacheBookmarks);
chrome.bookmarks.onMoved.addListener(cacheBookmarks);
chrome.bookmarks.onChildrenReordered.addListener(cacheBookmarks);

// The toolbar button (and its keyboard shortcut) opens the Pinyard side panel.
if (chrome.sidePanel) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
}
