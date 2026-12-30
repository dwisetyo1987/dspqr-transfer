#!/usr/bin/env node
// LAN File Transfer - kirim & terima file via jaringan lokal dengan QR code
// Jalankan di Termux: node index.js
//
// Alur:
// 1. Server berjalan di HP (Termux). Di halaman web, pilih file yang mau dibagikan.
// 2. Muncul URL pendek dengan 6 angka acak (mis. http://192.168.1.28:8000/254745) + QR code.
// 3. Perangkat lain scan QR -> langsung unduh. 1 file = unduh langsung, banyak file = otomatis ZIP.

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { URL } = require('url');
const QR = require('qrcode');

// ---------- Konfigurasi ----------
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const UPLOAD_DIR = path.join(ROOT, 'received');
const MAX_UPLOAD = 2 * 1024 * 1024 * 1024; // 2 GB per file

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ---------- Helper ----------
function getLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return '127.0.0.1';
}

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return (bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1) + ' ' + units[i];
}

function safeName(name) {
  return path.basename(name).replace(/[^a-zA-Z0-9._\- ]/g, '_').slice(0, 150) || 'file';
}

function newShareCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

function isFileIn(dir, name) {
  // storedName dibuat oleh server: basename saja, tanpa path, dengan batas
  // 220 karakter agar prefix timestamp + nama file (maks. 150) tetap utuh.
  if (typeof name !== 'string' || !name || name.length > 220) return false;
  if (name !== path.basename(name) || !/^[a-zA-Z0-9._ -]+$/.test(name)) return false;
  const baseDir = path.resolve(dir);
  const filePath = path.resolve(baseDir, name);
  if (path.dirname(filePath) !== baseDir) return false;
  try { return fs.statSync(filePath).isFile(); } catch { return false; }
}

// ---------- "Database" sederhana: daftar sesi share di memori ----------
// share = { code, files: [{ id, name, storedName, size }] }
const shares = new Map();

function getShareFiles(share) {
  return share.files.filter((f) => isFileIn(UPLOAD_DIR, f.storedName));
}

// ---------- Halaman web ----------
const pageStyle = `
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family: system-ui, -apple-system, sans-serif; background:#0f172a; color:#e2e8f0;
         min-height:100vh; display:flex; align-items:center; justify-content:center; padding:24px; }
  .card { background:#1e293b; border-radius:16px; padding:32px 24px; width:100%; max-width:440px;
          box-shadow:0 8px 32px rgba(0,0,0,.4); }
  h1 { font-size:clamp(1.8rem, 7vw, 2.35rem); font-weight:800; line-height:1.12;
       letter-spacing:-.045em; margin-bottom:7px; color:#f8fafc; }
  .hero { text-align:center; margin-bottom:24px; }
  .byline { color:#10b981; font-size:.78rem; font-weight:700; letter-spacing:.09em;
            text-transform:uppercase; margin-bottom:20px; }
  .tagline { color:#cbd5e1; font-size:1rem; font-weight:500; line-height:1.5;
             margin:0 auto 20px; }
  .instructions { text-align:left; background:#0f172a; border:1px solid #334155;
                  border-radius:12px; padding:15px 16px; color:#cbd5e1;
                  font-size:.9rem; line-height:1.8; margin-bottom:12px; }
  .instructions strong { color:#f8fafc; }
  .wifi-note { color:#94a3b8; font-size:.78rem; line-height:1.5; margin:0 4px 24px; }
  .sub { color:#94a3b8; font-size:.875rem; margin-bottom:24px; line-height:1.5; }
  .drop { border:2px dashed #475569; border-radius:12px; padding:28px 16px; text-align:center;
          color:#94a3b8; margin:16px 0; cursor:pointer; transition:border-color .15s, color .15s; }
  .drop:hover, .drop.over { border-color:#10b981; color:#e2e8f0; }
  .bar { height:8px; background:#334155; border-radius:4px; overflow:hidden; margin-top:16px; display:none; }
  .bar > div { height:100%; width:0; background:#10b981; transition:width .2s; }
  .status { font-size:.85rem; color:#94a3b8; margin-top:8px; min-height:1.2em; }
  .done { color:#10b981; }
  .err { color:#f87171; }
  .filelist { list-style:none; margin:8px 0 16px; }
  .filelist li { display:flex; justify-content:space-between; align-items:center; gap:8px;
                 padding:12px 14px; margin-bottom:8px; background:#334155; border-radius:10px; }
  .filelist .name { word-break:break-all; font-size:.9rem; }
  .filelist .meta { color:#94a3b8; font-size:.75rem; margin-top:2px; }
  .del { background:none; border:none; color:#f87171; font-size:1.1rem; cursor:pointer;
         padding:4px 8px; border-radius:8px; flex-shrink:0; }
  .del:hover { background:rgba(248,113,113,.15); }
  .btn { display:block; width:100%; text-align:center; background:#059669; color:#fff; padding:14px;
         border-radius:10px; text-decoration:none; font-weight:600; border:none; cursor:pointer;
         font-size:1rem; margin-top:4px; }
  .btn:active { background:#047857; }
  .btn.secondary { background:#334155; }
  .btn.secondary:active { background:#475569; }
  .qrwrap { background:#fff; padding:16px; border-radius:12px; margin:16px auto 8px; width:fit-content; }
  .qrwrap img, .qrwrap canvas { display:block; }
  .urlbox { background:#0f172a; border:1px solid #334155; border-radius:10px; padding:12px 14px;
            font-family:monospace; font-size:.95rem; word-break:break-all; color:#10b981;
            text-align:center; margin:8px 0 20px; }
  .empty { text-align:center; color:#64748b; padding:16px 0; }
  .bigbtn { font-size:1.5rem; font-weight:700; letter-spacing:.1em; }
`;

function sendPage(res, title, bodyHtml, script) {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!DOCTYPE html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title><style>${pageStyle}</style></head>
<body><div class="card">${bodyHtml}${script ? `<script>${script}</script>` : ''}</div></body></html>`);
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Halaman utama: pilih file, kelola daftar, mulai share
function renderHomePage(res) {
  sendPage(res, 'LAN File Transfer', `
    <header class="hero">
      <h1>LAN File Transfer</h1>
      <p class="byline">By Dwi Setyo Prabowo</p>
      <p class="tagline">"Kirim file antarperangkat dengan mudah."</p>
      <div class="instructions">
        <strong>Pengirim:</strong> Pilih file dan upload.<br>
        <strong>Penerima:</strong> Scan QR Code atau buka link HTTP.
      </div>
      <p class="wifi-note">Pastikan kedua perangkat terhubung ke jaringan Wi-Fi yang sama.</p>
    </header>
    <div class="drop" id="drop">Ketuk untuk memilih file<br>(bisa pilih banyak sekaligus)</div>
    <input type="file" id="file" multiple hidden>
    <div class="bar" id="bar"><div id="fill"></div></div>
    <p class="status" id="status"></p>
    <div id="fileSection" style="display:none">
      <p class="sub" style="margin-bottom:8px">File yang akan dibagikan:</p>
      <ul class="filelist" id="filelist"></ul>
      <p class="sub" style="margin-top:12px">QR Code dan link HTTP akan dibuat otomatis setelah semua file selesai diunggah.</p>
    </div>
  `, homeScript);
}

// Halaman setelah "Bagikan": tampilkan QR + URL HTTP pendek
function renderSharePage(res, share) {
  const lanIp = getLanIp();
  const shareUrl = `http://${lanIp}:${PORT}/${share.code}`;
  QR.toDataURL(shareUrl, { width: 240, margin: 1 }, (err, qrData) => {
    const qrImg = err ? '' : `<div class="qrwrap"><img src="${qrData}" alt="QR code" width="240" height="240"></div>`;
    const files = getShareFiles(share);
    const label = files.length > 1
      ? `${files.length} file siap dibagikan (penerima otomatis mendapat ZIP)`
      : files.length === 1 ? '1 file siap dibagikan' : 'Tidak ada file';
    sendPage(res, 'Bagikan', `
      <h1>Siap Dibagikan</h1>
      <p class="sub">${label}</p>
      ${qrImg}
      <p class="sub" style="text-align:center;margin:12px 0 4px">Scan QR Code atau buka link HTTP.</p>
      <div class="urlbox" id="shareUrl">${escapeHtml(shareUrl)}</div>
      <button class="btn secondary" type="button" onclick="copyText(document.getElementById('shareUrl').textContent, this)">Salin Link</button>
      <p class="status" id="copyStatus" style="text-align:center"></p>
      <script>
        async function copyText(value, button) {
          const status = document.getElementById('copyStatus');
          try {
            if (navigator.clipboard && window.isSecureContext) {
              await navigator.clipboard.writeText(value);
            } else {
              const field = document.createElement('textarea');
              field.value = value;
              field.style.position = 'fixed';
              field.style.opacity = '0';
              document.body.appendChild(field);
              field.select();
              const ok = document.execCommand('copy');
              field.remove();
              if (!ok) throw new Error('copy failed');
            }
            const original = button.textContent;
            button.textContent = 'Tersalin!';
            status.textContent = 'Berhasil disalin ke clipboard.';
            setTimeout(() => { button.textContent = original; }, 1600);
          } catch {
            status.textContent = 'Gagal menyalin. Silakan salin secara manual.';
          }
        }
      </script>
      <form method="POST" action="/reset">
        <button class="btn secondary" type="submit">Bagikan File Baru</button>
      </form>
    `);
  });
}

// Halaman penerima: scan QR -> /s/<code> atau langsung /<code>
// 1 file -> langsung redirect unduh; banyak file -> daftar + tombol unduh ZIP
function renderReceiverPage(res, share) {
  const files = getShareFiles(share);
  if (files.length === 0) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Sesi tidak ditemukan atau file sudah dihapus');
    return;
  }
  // Penerima langsung mengunduh: satu file = file asli, banyak file = ZIP otomatis.
  const target = files.length === 1
    ? `/d/${share.code}/${files[0].id}`
    : `/d/${share.code}/all`;
  const description = files.length === 1
    ? escapeHtml(files[0].name)
    : `${files.length} file akan diunduh dalam satu arsip ZIP.`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!DOCTYPE html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="1;url=${target}">
<title>Menyiapkan unduhan...</title><style>${pageStyle}</style></head>
<body><div class="card"><h1>Menyiapkan unduhan...</h1>
<p class="sub">${description}</p>
<p class="empty">Unduhan akan dimulai otomatis. Jika tidak dimulai, <a href="${target}" style="color:#10b981">ketuk di sini</a>.</p></div></body></html>`);
}

// ---------- Upload handler ----------
function handleUpload(req, res) {
  const raw = req.headers['x-file-name'] || '';
  let fileName = 'upload-' + Date.now();
  if (raw) {
    try { fileName = decodeURIComponent(raw); } catch { fileName = raw; }
  }
  fileName = safeName(fileName);

  const declared = parseInt(req.headers['content-length'] || '0', 10);
  if (declared > MAX_UPLOAD) {
    res.writeHead(413, { 'Content-Type': 'text/plain; charset=utf-8' }).end('File terlalu besar');
    return;
  }

  const storedName = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${fileName}`;
  const dest = path.join(UPLOAD_DIR, storedName);
  const out = fs.createWriteStream(dest);
  let received = 0;

  req.on('data', (chunk) => { received += chunk.length; });
  const cleanup = () => { try { fs.unlinkSync(dest); } catch {} };
  req.on('error', () => { out.destroy(); cleanup(); });
  req.on('aborted', cleanup);
  out.on('error', cleanup);
  out.on('finish', () => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, name: fileName, storedName, size: received }));
  });
  req.pipe(out);
}

// ---------- ZIP builder (store tanpa kompresi, murni Node.js) ----------
function crc32(buf) {
  if (!crc32.table) {
    crc32.table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crc32.table[n] = c;
    }
  }
  let crc = -1;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ crc32.table[(crc ^ buf[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const e of entries) {
    const data = fs.readFileSync(e.path);
    const nameBuf = Buffer.from(e.name, 'utf8');

    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32LE(crc32(data));
    const sizeBuf = Buffer.alloc(4);
    sizeBuf.writeUInt32LE(data.length);
    const nameLenBuf = Buffer.alloc(2);
    nameLenBuf.writeUInt16LE(nameBuf.length);

    const local = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]),
      crcBuf, sizeBuf, sizeBuf, nameLenBuf, Buffer.from([0x00, 0x00]), nameBuf,
    ]);
    localParts.push(local, data);

    const offsetBuf = Buffer.alloc(4);
    offsetBuf.writeUInt32LE(offset);
    const central = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x01, 0x02, 0x14, 0x00, 0x14, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]),
      crcBuf, sizeBuf, sizeBuf, nameLenBuf,
      Buffer.alloc(12), offsetBuf, nameBuf,
    ]);
    centralParts.push(central);
    offset += local.length + data.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(centralParts.length, 8);
  end.writeUInt16LE(centralParts.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralBuf, end]);
}

function sendFile(res, filePath, downloadName) {
  const stat = fs.statSync(filePath);
  res.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Content-Length': stat.size,
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(downloadName)}`,
  });
  fs.createReadStream(filePath).pipe(res);
}

// ---------- Server ----------
const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const p = url.pathname;

  // API upload (dipanggil dari halaman utama)
  if (p === '/upload' && req.method === 'POST') return handleUpload(req, res);

  // API hapus file yang sudah diupload tapi belum dibagikan
  if (p.startsWith('/delete/') && req.method === 'POST') {
    let storedName;
    try { storedName = decodeURIComponent(p.slice('/delete/'.length)); }
    catch { res.writeHead(400).end('Nama file tidak valid'); return; }
    if (isFileIn(UPLOAD_DIR, storedName)) {
      try { fs.unlinkSync(path.join(UPLOAD_DIR, storedName)); } catch {}
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}');
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Tidak ditemukan');
    }
    return;
  }

  // Mulai sesi berbagi baru: hapus file lama dan batalkan semua kode share sebelumnya.
  if (p === '/reset' && req.method === 'POST') {
    try {
      shares.clear();
      for (const name of fs.readdirSync(UPLOAD_DIR)) {
        const target = path.join(UPLOAD_DIR, name);
        fs.rmSync(target, { recursive: true, force: true });
      }
      console.log('File lama dan sesi share berhasil dibersihkan.');
      res.writeHead(303, { Location: '/' }).end();
    } catch (err) {
      console.error('Gagal membersihkan folder received:', err);
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Gagal membersihkan file lama');
    }
    return;
  }

  // Halaman utama (pengelola)
  if (p === '/' || p === '/index') return renderHomePage(res);

  // Halaman pemilik share: tampilkan QR dan URL HTTP dengan kode 6 digit.
  const ownerShareMatch = p.match(/^\/share\/(\d{6})$/);
  if (ownerShareMatch) {
    const share = shares.get(ownerShareMatch[1]);
    if (!share) return res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Sesi tidak ditemukan');
    return renderSharePage(res, share);
  }

  // API membuat sesi share setelah semua file selesai diunggah.
  if (p === '/share' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      try {
        const { files } = JSON.parse(body);
        if (!Array.isArray(files) || files.length === 0) throw new Error('empty');
        const entries = files
          .filter((f) => f && typeof f.storedName === 'string' && typeof f.name === 'string')
          .map((f) => {
            // Jangan panggil safeName() di sini: storedName sudah dibuat server
            // dan bisa >150 karakter karena mengandung prefix timestamp + nama file.
            const storedName = f.storedName;
            if (!isFileIn(UPLOAD_DIR, storedName)) return null;
            return { id: crypto.randomBytes(6).toString('hex'), name: safeName(f.name), storedName, size: fs.statSync(path.join(UPLOAD_DIR, storedName)).size };
          })
          .filter(Boolean);
        if (!entries.length) throw new Error('no valid files');
        const share = { code: newShareCode(), files: entries };
        shares.set(share.code, share);
        console.log(`\nSesi share baru: ${share.code} (${entries.length} file)`);
        console.log(`URL: http://${getLanIp()}:${PORT}/${share.code}\n`);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, code: share.code }));
      } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Tidak ada file valid untuk dibagikan');
      }
    });
    return;
  }

  // Halaman penerima (QR mengarah ke sini): /<code> atau /s/<code>
  const codeMatch = p.match(/^\/(?:s\/)?(\d{6})$/);
  if (codeMatch) {
    const share = shares.get(codeMatch[1]);
    if (!share) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Kode tidak ditemukan. Mungkin server sudah di-restart.');
      return;
    }
    return renderReceiverPage(res, share);
  }

  // Unduh: /d/<code>/<fileId> atau /d/<code>/all
  const dlMatch = p.match(/^\/d\/(\d{6})\/([a-f0-9]+|all)$/);
  if (dlMatch) {
    const share = shares.get(dlMatch[1]);
    if (!share) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Sesi tidak ditemukan'); return; }
    const files = getShareFiles(share);

    if (dlMatch[2] === 'all') {
      if (files.length === 1) return sendFile(res, path.join(UPLOAD_DIR, files[0].storedName), files[0].name);
      const zipBuf = buildZip(files.map((f) => ({ name: f.name, path: path.join(UPLOAD_DIR, f.storedName) })));
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="transfer-${share.code}.zip"`,
        'Content-Length': zipBuf.length,
      });
      return res.end(zipBuf);
    }

    const file = files.find((f) => f.id === dlMatch[2]);
    if (!file) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('File tidak ditemukan'); return; }
    return sendFile(res, path.join(UPLOAD_DIR, file.storedName), file.name);
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Tidak ditemukan');
});

// ---------- Script halaman utama ----------
const homeScript = `
const drop = document.getElementById('drop');
const fileInput = document.getElementById('file');
const bar = document.getElementById('bar');
const fill = document.getElementById('fill');
const statusEl = document.getElementById('status');
const fileSection = document.getElementById('fileSection');
const filelist = document.getElementById('filelist');
const pending = []; // { name, storedName, size }
let uploading = false;

drop.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => uploadFiles(Array.from(fileInput.files)));

function fmtSize(b) {
  if (!b) return '0 B';
  const u = ['B','KB','MB','GB'];
  const i = Math.min(u.length-1, Math.floor(Math.log(b)/Math.log(1024)));
  return (b/Math.pow(1024,i)).toFixed(i===0?0:1)+' '+u[i];
}

function renderList() {
  filelist.innerHTML = pending.map((f, i) =>
    '<li><div class="name">'+esc(f.name)+'<div class="meta">'+fmtSize(f.size)+'</div></div>' +
    '<button class="del" data-i="'+i+'" title="Hapus">&times;</button></li>').join('');
  fileSection.style.display = pending.length ? 'block' : 'none';
  filelist.querySelectorAll('.del').forEach((btn) => {
    btn.addEventListener('click', () => {
      const i = parseInt(btn.dataset.i, 10);
      const f = pending[i];
      pending.splice(i, 1);
      renderList();
      fetch('/delete/' + encodeURIComponent(f.storedName), { method: 'POST' });
    });
  });
}

function esc(s) {
  return s.replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function uploadFiles(files) {
  if (!files.length || uploading) return;
  uploading = true;
  pending.splice(0, pending.length);
  fileSection.style.display = 'none';
  bar.style.display = 'block';
  statusEl.classList.remove('done','err');
  let done = 0;

  files.forEach((file, i) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/upload');
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
    xhr.upload.addEventListener('progress', (e) => {
      if (!e.lengthComputable) return;
      const overall = ((done + e.loaded / e.total) / files.length) * 100;
      fill.style.width = overall.toFixed(1) + '%';
      statusEl.textContent = 'Mengunggah ' + (i+1) + '/' + files.length + ': ' + file.name;
    });
    xhr.addEventListener('load', () => {
      if (xhr.status === 200) {
        const r = JSON.parse(xhr.responseText);
        pending.push({ name: r.name, storedName: r.storedName, size: r.size });
        done++;
        if (done === files.length) {
          fill.style.width = '100%';
          statusEl.classList.add('done');
          statusEl.textContent = 'Upload selesai. Membuat QR code dan kode berbagi...';
          renderList();
          createShare();
        }
      } else {
        uploading = false;
        statusEl.classList.add('err');
        statusEl.textContent = 'Gagal mengunggah ' + file.name + '. Pilih ulang file untuk mencoba lagi.';
      }
    });
    xhr.addEventListener('error', () => {
      uploading = false;
      statusEl.classList.add('err');
      statusEl.textContent = 'Koneksi terputus saat mengunggah ' + file.name;
    });
    xhr.send(file);
  });
}

function createShare() {
  if (!pending.length) {
    uploading = false;
    statusEl.classList.add('err');
    statusEl.textContent = 'Tidak ada file berhasil diunggah.';
    return;
  }
  fetch('/share', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ files: pending.map((f) => ({ name: f.name, storedName: f.storedName })) }),
  }).then(async (r) => {
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  }).then((r) => {
    if (!r.ok) throw new Error('Gagal membuat sesi share.');
    window.location.href = '/share/' + r.code;
  }).catch((err) => {
    uploading = false;
    statusEl.classList.add('err');
    statusEl.textContent = err.message || 'Gagal membuat sesi share.';
  });
}
`;

// ---------- Start ----------
server.listen(PORT, () => {
  const ip = getLanIp();
  console.log('\n==============================');
  console.log('  LAN File Transfer');
  console.log('==============================');
  console.log(`IP Lokal : ${ip}`);
  console.log(`Port     : ${PORT}`);
  console.log(`Simpan   : ${UPLOAD_DIR}\n`);
  console.log('Buka di browser perangkat ini untuk memilih file:');
  console.log(`  http://${ip}:${PORT}\n`);
  console.log('QR untuk halaman utama (kalau mau buka dari HP lain):');
  QR.toString(`http://${ip}:${PORT}`, { type: 'terminal', small: true }, (err, q) => {
    if (!err) console.log(q);
    console.log('==============================\n');
  });
});