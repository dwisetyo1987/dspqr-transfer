# dspQR Transfer

QR File Transfer Web Application — upload a file, generate a QR code, and download it from another device.

## Features

- Home screen with separate Upload and Download modes.
- Upload files up to 100 MB and generate a QR download link.
- Random 256-bit download token; only its SHA-256 hash is stored.
- Per-file owner key; only the uploader holding that key can delete the file.
- Permanent storage until manually deleted.
- LAN access for devices on the same Wi-Fi network.

## Requirements

- Node.js 18 or newer
- npm

## Run on Android Termux

```sh
pkg update
pkg install nodejs-lts git
git clone https://github.com/dwisetyo1987/dspqr-transfer.git
cd dspqr-transfer
npm install
npm start
```

Open http://127.0.0.1:3000 on the host device. For another device on the same Wi-Fi, use the host phone's Wi-Fi IP address and port 3000.

## Delete behavior

After upload, the browser receives a one-time owner key and keeps it in page memory for the current session. Use **Hapus file dan QR** in the upload result to permanently delete the file and invalidate its QR/download link. The server stores only a hash of this owner key. If the page is refreshed or closed before deletion, the owner key is lost and the file cannot be deleted through this UI; keep the upload result page open until you delete it, or upload again if necessary.

## Storage and deployment

- Files: `uploads/`
- Metadata: `data/files.json`
- Both directories are excluded from Git.
- Links do not expire. Anyone with the download link can download the file.
- Back up both storage directories. Local Termux storage is not cloud storage.
- Do not expose this development server directly to the public internet. Public deployment needs HTTPS, access controls, rate limiting, upload quotas, backups, and persistent hosted storage.

## Version

MVP 0.2.0 — Upload/Download landing screen and owner-key protected deletion.
