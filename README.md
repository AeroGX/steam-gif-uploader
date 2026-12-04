# Steam GIF Uploader

This repository contains the files shipped with [Steam GIF Uploader on the Chrome Web Store](https://chromewebstore.google.com/detail/jeoaabmjgoolmbhimhimihpkcmdhhlaj), version **5.3.5**. You can read the code directly without running a build.

[How the extension works on SteamProfile](https://steamprofile.io/extension-security?lang=en)

## At a glance

- Upload requests go to Steam and Steam Cloud.
- The uploader uses the Steam Chat tab where you are already signed in. You do not enter your Steam password in the extension.
- All executable code is bundled with the extension.
- Steam displays only public uploads in showcases, so the extension publishes your selected files publicly.

## Where to start

Browse the [extension files](extension/). Start with [`manifest.json`](extension/manifest.json) for the permissions, [`video-cm.js`](extension/video-cm.js) for the Steam Chat connection, and [`video-cloud.js`](extension/video-cloud.js) for the checks on cloud upload URLs.

## Permissions

| Permission or site | Why it is used |
| --- | --- |
| `storage` | Saves your interface language, showcase type, and upload history to avoid publishing the same file twice. |
| `offscreen` | Allows an offscreen extension document to transfer the file to Steam Cloud. A transfer can outlast the background service worker. |
| `steamcommunity.com/sharedfiles/…` and `/workshop/edititem/…` | Lets the legacy uploader fill in Steam's upload forms. |
| `steamcommunity.com/chat/*` | Runs the new uploader in the Steam Chat tab. |
| `*.blob.core.windows.net`, `*.amazonaws.com`, `*.storage.googleapis.com`, `*.aliyuncs.com` | Grants access to the cloud storage domains Steam uses. Steam supplies a URL for each upload. The extension checks the hostname against its Steam Cloud allowlist before sending the file. |

## Network requests

| Destination | What is sent | Code |
| --- | --- | --- |
| Steam, via the tab's existing Steam Chat connection | Requests to prepare and confirm the upload, publish the file, and update its dimensions where applicable. | `video-cm.js`, `video-ui.js` |
| Steam Cloud on Azure, Amazon, Google, or Alibaba | The selected file goes to the upload URL supplied by Steam. The request omits cookies and rejects redirects. | `video-transfer.js`, `video-cloud.js` |
| `api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails` | The published file ID, to check that the item exists. | `video-ui.js` |
| Steam Community upload forms | The form fields and file for a legacy upload. | `content.js`, `background.js` |

The extension opens links to SteamProfile only when you click them.

## How Steam Chat uploads work

1. The uploader opens in a Steam Chat tab, where Steam already has an authenticated connection.
2. The uploader sends requests through that connection and checks that the Steam account is still the same before each request. Signing out or switching accounts stops the upload.
3. Steam supplies a cloud upload URL. The extension validates it and sends the selected file.
4. Steam publishes the item, and the extension checks that publication succeeded.

The uploader shows your Steam display name so you can see which account will receive the upload.

## What stays on your device

- `chrome.storage.local` stores the interface language, selected showcase type, upload method, current queue progress, and a record mapping the Steam account and file hash to the published item ID.
- IndexedDB stores file previews for the upload progress page.

Removing the extension clears this local data.

## File guide

| File | Purpose |
| --- | --- |
| `manifest.json` | Permissions and pages where scripts run. |
| `popup.html`, `popup.js` | Extension popup for selecting files, showcase type, and language. |
| `background.js` | Upload queue for the legacy Steam form workflow. |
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

## Questions

[Open an issue on GitHub](https://github.com/AeroGX/steam-gif-uploader/issues/new) or email [support@steamprofile.io](mailto:support@steamprofile.io).
