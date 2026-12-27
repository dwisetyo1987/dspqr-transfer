# dspQR Transfer

QR File Transfer Web Application — upload a file, generate a secure QR link, and download it from another device.

## Features

- Upload files through a browser.
- Generate a QR code and shareable download link.
- Random 256-bit download tokens; only SHA-256 token hashes are stored in metadata.
- Permanent storage until the owner manually deletes a file.
- LAN access for devices on the same Wi-Fi network.
- Mobile-friendly upload and download pages.

## Requirements

- Node.js 18 or newer
- npm

## Run locally (Android Termux or desktop)

```sh
pkg update
pkg install nodejs-lts
git clone https://github.com/dwisetyo1987/dspqr-transfer.git
cd dspqr-transfer
npm install
npm start
```

Open `http://127.0.0.1:3000` on the host device.

For LAN access, find the host device's Wi-Fi IPv4 address and open `http://YOUR-LAN-IP:3000` from another device connected to the same Wi-Fi. The server binds to `0.0.0.0`.

## Storage and security notes

- Uploaded files are stored in `uploads/`; metadata is stored in `data/files.json`.
- Both directories are excluded from Git. Do not commit private uploads or secrets.
- Download links do not expire automatically. Anyone who has a link can download its file, so share QR codes only with intended recipients.
- Keep a backup of `uploads/` and `data/files.json`; permanent means no automatic expiry, not cloud durability.
- This initial version has no user accounts or remote deletion dashboard. Delete files directly on the server only when the server is stopped.
- Do not expose this development server directly to the public internet. For internet deployment, add HTTPS, authentication/admin deletion, rate limiting, upload quotas, and persistent hosted storage.

## Project status

MVP 0.1 — local/LAN upload and QR-based download.
