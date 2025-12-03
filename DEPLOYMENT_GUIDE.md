# Chrome Web Store Deployment Guide for Bookie v2

This guide will walk you through publishing Bookie v2 to the Chrome Web Store.

## Prerequisites

1. **Google Account** - You'll need a Google account to access the Chrome Web Store Developer Dashboard
2. **Developer Fee** - One-time $5 registration fee (required by Google)
3. **Promotional Images** - Screenshots and promotional graphics (we'll create these below)

## Step 1: Prepare Your Extension Package

### Create a ZIP file
You need to zip the `public` folder contents:

```bash
cd /home/jacob/Development/OpenSource/bookie2/public
zip -r bookie-v2.zip .
```

**Important**: Make sure to zip the *contents* of the public folder, not the folder itself. When unzipped, the files should be at the root level.

The ZIP should contain:
- manifest.json
- index.html
- app.js
- background.js
- themes.js
- style.css
- tanstack-virtual.js
- logo.png (if you have one)

## Step 2: Create Promotional Materials

You'll need to create the following images:

### Required Images

1. **Small Tile Icon** - 440x280 pixels
   - Used in the Chrome Web Store search results
   - Should showcase your extension's UI

2. **Marquee Promotional Image** - 1400x560 pixels
   - Used at the top of your store listing
   - Make it eye-catching with your extension name and key features

3. **Screenshots** - 1280x800 or 640x400 pixels (at least 1, max 5)
   - Show the extension in action
   - Capture different themes
   - Show the search and command palette features

4. **Store Icon** - 128x128 pixels
   - Your extension's logo
   - Will be shown in the Chrome Web Store and toolbar

### Tips for Screenshots
- Use different themes to show variety
- Capture the bookmark grid with real bookmarks
- Show the command palette (Ctrl+K)
- Show folder navigation with breadcrumbs
- Show the theme selector dropdown

## Step 3: Register as a Chrome Web Store Developer

1. Go to the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole)
2. Sign in with your Google account
3. Pay the one-time $5 developer registration fee
4. Accept the terms of service

## Step 4: Create a New Item

1. Click **"New Item"** button
2. Click **"Choose file"** and upload your `bookie-v2.zip`
3. Click **"Upload"**

## Step 5: Fill Out the Store Listing

### Product Details

**Name**: Bookie v2

**Summary** (132 characters max):
```
Beautiful bookmark manager with Omarchy themes, live previews, and powerful search
```

**Description** (16,000 characters max):
```
🎨 A Beautiful New Tab Experience

Transform your Chrome new tab into a stunning, customizable bookmark manager. Bookie v2 combines elegant design with powerful functionality, featuring 12 gorgeous Omarchy-inspired themes.

✨ KEY FEATURES

🎨 12 Beautiful Themes
Choose from stunning color schemes:
• Tokyo Night - Deep blues and purples
• Rose Pine - Elegant rose and pine tones
• Catppuccin Mocha - Warm, cozy colors
• Nord - Cool arctic palette
• Gruvbox Dark - Retro grooviness
• Dracula - Iconic purple hues
• Everforest - Forest-inspired greens
• Kanagawa - Japanese aesthetic
• Pulsar - Cosmic blues
• Solarized Dark - Precision colors
• Matte Black - Minimal elegance
• Synthwave '84 - Retro neon vibes

🔍 Powerful Search
• Real-time search across all bookmarks
• Search by title or URL
• Instant results as you type

⚡ Smart Features
• Live preview on hover - See websites before clicking
• Folder navigation with breadcrumb trails
• Virtualized scrolling for thousands of bookmarks
• Command palette (Ctrl+K) for quick access
• Sort by Recent, A-Z, or Z-A
• Automatic bookmark syncing

🎯 Modern Design
• Glassmorphism UI with backdrop blur
• Responsive grid layout
• Centered, professional layout
• Smooth animations and transitions
• Beautiful folder and bookmark cards

⌨️ Keyboard Shortcuts
• Ctrl+K (Cmd+K on Mac) - Open command palette
• Navigate with arrow keys
• Press Enter to open bookmarks

🔒 Privacy First
• No data collection
• No analytics or tracking
• Everything runs locally
• Your bookmarks stay private
• Open source code

Perfect for anyone who wants a beautiful, functional new tab page that respects their privacy.
```

**Category**: Productivity

**Language**: English (United States)

### Store Listing

1. **Upload your promotional images**:
   - Small tile icon (440x280)
   - Marquee image (1400x560)
   - Screenshots (1280x800)

2. **Website** (optional): Your GitHub repository URL
   ```
   https://github.com/yourusername/bookie2
   ```

3. **Support URL** (recommended): Your GitHub issues page
   ```
   https://github.com/yourusername/bookie2/issues
   ```

### Privacy Practices

1. Click **"Privacy practices"**
2. Answer the questions:
   - **Does your extension handle user data?** No (we only access bookmarks locally)
   - **Privacy policy** (required): Provide the contents of PRIVACY_POLICY.md

3. Upload your privacy policy at a public URL, or paste it into the text field

### Pricing & Distribution

1. **Pricing**: Free
2. **Regions**: All regions (or select specific countries)
3. **Visibility**: Public

## Step 6: Submit for Review

1. Review all information carefully
2. Click **"Submit for review"**
3. Google will review your extension (usually takes a few days to a week)

## Step 7: Wait for Approval

Google's review process typically takes:
- **Initial review**: 1-3 days for simple extensions
- **Additional review**: Up to 7 days if more scrutiny is needed

You'll receive an email when:
- Your extension is approved and published
- More information is needed
- Your extension is rejected (with reasons)

## Common Rejection Reasons & How to Avoid Them

### 1. **Misleading Description**
✅ **Solution**: Make sure your description accurately reflects what the extension does

### 2. **Privacy Policy Issues**
✅ **Solution**: Include a clear, complete privacy policy (we've provided one)

### 3. **Missing or Low-Quality Images**
✅ **Solution**: Use high-quality screenshots showing actual functionality

### 4. **Excessive Permissions**
✅ **Solution**: Bookie only requests necessary permissions (bookmarks, storage)

### 5. **Broken Functionality**
✅ **Solution**: Test thoroughly before submitting

## After Approval

Once approved, your extension will be live on the Chrome Web Store!

### Updating Your Extension

To release updates:

1. Update the **version number** in manifest.json (e.g., 2.0.0 → 2.1.0)
2. Create a new ZIP file
3. Go to your Developer Dashboard
4. Click on your extension
5. Upload the new ZIP under "Package"
6. Click "Submit for review"

### Version Numbering

Follow [Semantic Versioning](https://semver.org/):
- **Major** (2.0.0): Breaking changes
- **Minor** (2.1.0): New features, backward compatible
- **Patch** (2.0.1): Bug fixes

## Tips for Success

1. **High-Quality Screenshots**: Show your extension in the best light
2. **Clear Description**: Explain features clearly and concisely
3. **Keywords**: Use relevant keywords in your description for discoverability
4. **Regular Updates**: Keep your extension updated and fix bugs promptly
5. **Respond to Reviews**: Engage with users who leave reviews
6. **Promote**: Share on social media, Reddit, Product Hunt, etc.

## Useful Links

- [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole)
- [Chrome Extension Publishing Guide](https://developer.chrome.com/docs/webstore/publish/)
- [Chrome Web Store Program Policies](https://developer.chrome.com/docs/webstore/program-policies/)
- [Best Practices](https://developer.chrome.com/docs/webstore/best-practices/)

## Need Help?

If you run into issues:
1. Check the [Chrome Web Store FAQ](https://developer.chrome.com/docs/webstore/faq/)
2. Visit the [Chrome Extensions Google Group](https://groups.google.com/a/chromium.org/g/chromium-extensions)
3. Review the rejection reasons carefully if your extension is rejected

---

**Good luck with your submission! 🚀**
