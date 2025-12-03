# Project Bookie v2: Requirements & Improvements

This document outlines the functional requirements for the "Bookie" Chrome extension, based on the functionality of the original version, and proposes new features and improvements for v2.

---

## Core Functionality (Baseline)

The new project should replicate the core features of the original `bookie` extension.

### 1. New Tab Page
- The extension will replace the default Chrome New Tab page.

### 2. Bookmark Display
- **Grid Layout:** Display all bookmarks in a responsive, multi-column grid.
- **Folder Grouping:** Bookmarks should be visually grouped by their parent folder, with clear folder titles.
- **Navigation:** Support navigating into and out of nested folders using a breadcrumb trail.
- **Card Design:**
    - Use a modern "glassmorphism" aesthetic for all cards.
    - **Folder Cards:** Clearly distinguishable from bookmark cards.
    - **Bookmark Cards:** Display the site's favicon and full title.
- **Live Preview:**
    - On hovering over a bookmark card for a short duration, the card's content should fade out and be replaced by a live `<iframe>` preview of the webpage.
    - When the mouse leaves the card, the `<iframe>` should be removed and the original card content should fade back in.
    - Provide a visual fallback (e.g., a unique abstract gradient) for the card's background if an initial screenshot/preview fails to load.

### 3. Search
- Implement a prominent search bar.
- As the user types, filter all bookmarks in real-time, displaying only matching results.
- The search should be case-insensitive and match the bookmark's title or URL.

### 4. Theming
- **Dual Mode:** Support both a Light and a Dark theme.
- **Manual Toggle:** Provide a UI toggle switch to allow the user to manually switch between themes.
- **Persistence:** The user's theme choice must be saved and automatically applied on subsequent visits, overriding the system's default theme preference.

### 5. General UX
- **Loading State:** Display a loading indicator while the initial bookmarks are being fetched.
- **Error State:** Show a user-friendly error message if the bookmarks fail to load.
- **Keyboard Accessibility:** Ensure cards can be navigated and activated using the keyboard.

---

## Recommended Improvements for v2

These are new features and architectural improvements to make the extension more powerful, performant, and user-friendly.

### 1. Major Features
- **Profiles / Workspaces:** Allow users to create distinct profiles (e.g., "Work," "Personal") that show different sets of bookmarks. This would be a major enhancement for organizing different contexts.
- **Command Palette:** Implement a `Ctrl+K` style command palette for quickly searching bookmarks, switching themes, or navigating, providing a power-user alternative to mouse interaction.
- **Pinning:** Add the ability for users to "pin" their most frequently used bookmarks or folders to the top of the grid for quick access.
- **In-App Bookmark Management:** Allow users to rename or delete bookmarks and folders directly from the extension's UI.

### 2. Performance Enhancements
- **Smarter Caching Strategy:** Instead of fetching all bookmarks on every new tab load, use the `chrome.bookmarks` API events (`onCreated`, `onRemoved`, `onChanged`) to listen for changes and update a local cache. This will make the startup time nearly instantaneous after the first load.
- **Virtualized Grid:** For users with thousands of bookmarks, implement a "virtualized" grid using a library like `TanStack Virtual`. This would ensure excellent performance by only rendering the items currently visible in the viewport.

### 3. UX & Customization
- **"Smart" Previews:** Before attempting to show an `<iframe>` on hover, the extension could make a background request to check if the site allows embedding (via `X-Frame-Options` or CSP). If not, the hover preview could be disabled for that card, and a small icon could be shown to indicate that a live preview is not possible, preventing the user from seeing a blank box.
- **Advanced Layout Customization:** Allow users to change the card size, the number of columns in the grid, and the information density.
- **Theme Customizer:** Beyond a simple toggle, allow users to pick from a palette of accent colors or even create their own simple theme.

### 4. Integrations
- **History Integration:** Add an option to display a section of recently visited pages from the browser's history for even quicker access to current tasks.
