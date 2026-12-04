# Steam GIF Uploader

This repository contains the files shipped with [Steam GIF Uploader on the Chrome Web Store](https://chromewebstore.google.com/detail/jeoaabmjgoolmbhimhimihpkcmdhhlaj), version **5.3.5**. You can read the code directly without running a build.

[How the extension works on SteamProfile](https://steamprofile.io/extension-security?lang=en)

## At a glance

- Upload requests go to Steam and Steam Cloud.
- Uploads use your existing Steam sign-in in the browser. Artwork goes through the Steam Community artwork form. Workshop and screenshots use Steam Chat by default.
- All executable code is bundled with the extension.
- Steam showcases display eligible public uploads.

## Upload methods

| Showcase | Upload route |
| --- | --- |
| Artwork Showcase and Featured Artwork Showcase | Steam Community artwork form |
| Workshop Showcase and Screenshot Showcase | Steam Chat by default |
| Video Showcase | Steam Chat |
| Guide Showcase | Steam Community guide editor |

## Where to start

Browse the [extension files](extension/). Start with [`manifest.json`](extension/manifest.json) for permissions and [`popup.js`](extension/popup.js) for the upload routing. For the Steam Community workflow, see [`background.js`](extension/background.js) and [`content.js`](extension/content.js). For the Steam Chat workflow, see [`video-cm.js`](extension/video-cm.js) and [`video-cloud.js`](extension/video-cloud.js).

## Permissions

| Permission or site | Why it is used |
| --- | --- |
| `storage` | Saves preferences and upload progress. The Steam Chat uploader also records completed uploads to avoid duplicates. |
| `offscreen` | Allows an offscreen extension document to transfer the file to Steam Cloud. A transfer can outlast the background service worker. |
| `steamcommunity.com/sharedfiles/…` and `/workshop/edititem/…` | Gives the extension access to the Steam Community pages used by the form-based uploader, including the artwork form and the guide editor. |
| `steamcommunity.com/chat/*` | Runs the new uploader in the Steam Chat tab. |
| `*.blob.core.windows.net`, `*.amazonaws.com`, `*.storage.googleapis.com`, `*.aliyuncs.com` | Grants access to the cloud storage domains Steam uses. Steam supplies a URL for each upload. The extension checks the hostname against its Steam Cloud allowlist before sending the file. |

## Network requests

| Destination | What is sent | Code |
| --- | --- | --- |
| Steam, via the tab's existing Steam Chat connection | Requests to prepare and confirm the upload, publish the file, and update its dimensions where applicable. | `video-cm.js`, `video-ui.js` |
| Steam Cloud on Azure, Amazon, Google, or Alibaba | The selected file goes to the upload URL supplied by Steam. The request omits cookies and rejects redirects. | `video-transfer.js`, `video-cloud.js` |
| `api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails` | The published file ID, to check that the item exists. | `video-ui.js` |
| Steam Community upload forms | The selected file and form fields, submitted by Steam's page. Both artwork modes use this route. | `content.js`, `background.js` |

The extension opens links to SteamProfile only when you click them.

## How artwork uploads work

**Artwork Showcase** gives you two file slots, one for each side. **Featured Artwork Showcase** gives you one slot. Both modes use the Steam Community artwork form at `steamcommunity.com/sharedfiles/edititem/767/3/`, regardless of the upload method selected for Workshop and screenshots.

1. Choose your GIF, PNG, or JPEG files in the extension popup. The popup checks file sizes, processes still images locally when possible, and adds the selected files to the upload queue.
2. The background script opens the Steam artwork form in a separate tab and processes one file at a time. Steam uses the account already signed in to Steam Community in that browser.
3. The content script attaches the file, fills in a blank-looking title, and checks the form's confirmation box. For GIFs, it adjusts the trailer byte when the standard trailer is present. After the preview loads, it sets the form's display dimensions for tall artwork and clicks Save. Steam's own page handles the submission.
4. The extension records the resulting Steam item link on its progress page. Add the published item to your showcase in Steam's profile editor. For the two-part layout, place each item in its corresponding slot.

## How Steam Chat uploads work

1. For Workshop, screenshots, and video uploads, the uploader opens in a Steam Chat tab, where Steam already has an authenticated connection.
2. The uploader includes the account ID and current Steam session ID in requests over that connection. It checks the account and connection before sending each request. Signing out or switching accounts stops the upload.
3. Steam supplies a cloud upload URL. The extension validates it and sends the selected file.
4. Steam publishes the item, and the extension checks that publication succeeded.

The uploader shows your Steam display name so you can see which account will receive the upload. The popup also offers the older form workflow for Workshop and screenshots. Steam may save those uploads as artwork when you use that option.

## What stays on your device

- `chrome.storage.local` stores the interface language, selected showcase type, upload method, and current queue progress. The Steam Chat uploader also keeps a record mapping the Steam account and file hash to the published item ID.
- The form-based uploader stores full-size copies of the files in the latest queue in IndexedDB so the progress page can display animated previews. It clears the previous queue's copies before starting a new one.
- The guide editor also keeps workflow flags in local storage on Steam Community.

Removing the extension clears its own stored data.

## File guide

| File | Purpose |
| --- | --- |
| `manifest.json` | Permissions and pages where scripts run. |
| `popup.html`, `popup.js` | Extension popup for selecting files, showcase type, and language. |
| `background.js` | Manages the Steam Community upload queue and records the resulting item links. |
| `content.js`, `steam-page-actions.js` | Fill in Steam's upload forms. |
| `upload.html`, `upload.js`, `previews.js` | Upload progress and file previews. |
| `video-ui.js` | Uploader interface in Steam Chat. |
| `video-cm.js` | Requests to Steam through the Chat connection. |
| `video-cloud.js` | Steam Cloud hostname allowlist and upload validation. |
| `video-image.js` | File format and size checks for GIF, PNG, and JPEG. |
| `video-bridge.js`, `video-background.js`, `video-transfer.*` | Pass the selected file to the extension and transfer it to Steam Cloud. |
| `_locales/`, `fonts/`, `icons/`, `icon.png` | Translations, fonts, and icons. |

## Verify the files

[`SHA256SUMS.txt`](SHA256SUMS.txt) contains the SHA-256 checksums for the bundled files under `extension/`, excluding `manifest.json`. Chrome may reformat the manifest and add `key` and `update_url` when installing from the store.

The installed copy is in your Chrome profile under `Extensions/jeoaabmjgoolmbhimhimihpkcmdhhlaj/5.3.5_0`. Chrome creates the `_metadata` directory during installation. The extension ID is derived from the manifest's public key.

## Support and security reports

For bugs and feature requests, [open a GitHub issue](https://github.com/AeroGX/steam-gif-uploader/issues/new).

If you think you've found a security issue, email [support@steamprofile.io](mailto:support@steamprofile.io) with the extension version and a short description. Please keep session IDs, signed upload URLs, and private files out of public issues.
