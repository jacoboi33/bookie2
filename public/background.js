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

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.type === 'checkUrl') {
        fetch(request.url, { method: 'HEAD' })
            .then(response => {
                const xFrameOptions = response.headers.get('x-frame-options');
                const csp = response.headers.get('content-security-policy');

                let canEmbed = true;
                if (xFrameOptions) {
                    if (xFrameOptions.toLowerCase() === 'deny' || xFrameOptions.toLowerCase() === 'sameorigin') {
                        canEmbed = false;
                    }
                }
                if (csp) {
                    if (csp.toLowerCase().includes('frame-ancestors \'none\'') || csp.toLowerCase().includes('frame-ancestors \'self\'')) {
                        canEmbed = false;
                    }
                }
                sendResponse({ canEmbed });
            })
            .catch(() => {
                sendResponse({ canEmbed: false });
            });
        return true; // Indicates that the response is sent asynchronously
    }
});
