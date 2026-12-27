const express = require("express");
const multer = require("multer");
const QRCode = require("qrcode");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const UPLOAD_DIR = path.join(ROOT, "uploads");
const DATA_DIR = path.join(ROOT, "data");
const DB_FILE = path.join(DATA_DIR, "files.json");
const PUBLIC_DIR = path.join(ROOT, "public");
const MAX_FILE_SIZE = 100 * 1024 * 1024;

for (const dir of [UPLOAD_DIR, DATA_DIR, PUBLIC_DIR]) fs.mkdirSync(dir, { recursive: true });
if (!fs.existsSync(DB_FILE)) fs.writeFileSync(DB_FILE, "[]", "utf8");

app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));
app.use(express.static(PUBLIC_DIR));

function readFiles() {
  try {
    const value = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}
function writeFiles(files) {
  const tempFile = DB_FILE + ".tmp";
  fs.writeFileSync(tempFile, JSON.stringify(files, null, 2), "utf8");
  fs.renameSync(tempFile, DB_FILE);
}
function hashSecret(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}
function validToken(token) {
  return typeof token === "string" && /^[a-f0-9]{64}$/.test(token);
}
function findFile(token) {
  if (!validToken(token)) return null;
  const tokenHash = hashSecret(token);
  return readFiles().find((item) => item.tokenHash === tokenHash) || null;
}
function publicBaseUrl(req) {
  return (process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
}
function safeOriginalName(name) {
  return path.win32.basename(path.basename(name || "download")).slice(0, 255) || "download";
}

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, UPLOAD_DIR),
  filename: (_req, _file, callback) => callback(null, crypto.randomBytes(24).toString("hex"))
});
const upload = multer({ storage, limits: { fileSize: MAX_FILE_SIZE, files: 1 } });

app.post("/api/upload", (req, res) => {
  upload.single("file")(req, res, async (error) => {
    if (error) {
      const message = error.code === "LIMIT_FILE_SIZE"
        ? "Ukuran file melebihi batas 100 MB."
        : error.message || "Upload gagal.";
      return res.status(400).json({ error: message });
    }
    if (!req.file) return res.status(400).json({ error: "Pilih file terlebih dahulu." });

    try {
      const token = crypto.randomBytes(32).toString("hex");
      const ownerKey = crypto.randomBytes(32).toString("hex");
      const record = {
        tokenHash: hashSecret(token),
        ownerKeyHash: hashSecret(ownerKey),
        originalName: safeOriginalName(req.file.originalname),
        storedName: req.file.filename,
        mimeType: req.file.mimetype || "application/octet-stream",
        size: req.file.size,
        createdAt: new Date().toISOString()
      };
      const downloadUrl = `${publicBaseUrl(req)}/d/${token}`;
      const qrCode = await QRCode.toDataURL(downloadUrl, {
        errorCorrectionLevel: "M", margin: 2, width: 320
      });

      const files = readFiles();
      files.push(record);
      writeFiles(files);

      return res.status(201).json({
        message: "File berhasil diunggah.",
        file: { name: record.originalName, size: record.size, createdAt: record.createdAt },
        downloadUrl,
        qrCode,
        ownerKey
      });
    } catch (err) {
      fs.unlink(req.file.path, () => {});
      console.error("Upload processing error:", err);
      return res.status(500).json({ error: "Gagal memproses file." });
    }
  });
});

app.get("/d/:token", (req, res) => {
  if (!findFile(req.params.token)) return res.status(404).sendFile(path.join(PUBLIC_DIR, "not-found.html"));
  return res.sendFile(path.join(PUBLIC_DIR, "download.html"));
});

app.get("/api/files/:token", (req, res) => {
  const record = findFile(req.params.token);
  if (!record) return res.status(404).json({ error: "File tidak ditemukan atau token tidak valid." });
  return res.json({
    name: record.originalName, size: record.size,
    mimeType: record.mimeType, createdAt: record.createdAt
  });
});

app.get("/api/files/:token/download", (req, res) => {
  const record = findFile(req.params.token);
  if (!record) return res.status(404).json({ error: "File tidak ditemukan atau token tidak valid." });
  const filePath = path.join(UPLOAD_DIR, record.storedName);
  if (!fs.existsSync(filePath)) return res.status(410).json({ error: "File fisik tidak tersedia di server." });
  return res.download(filePath, record.originalName);
});

// Only the uploader's secret owner key can permanently delete this file.
app.delete("/api/files/:token", (req, res) => {
  const token = req.params.token;
  const record = findFile(token);
  if (!record) return res.status(404).json({ error: "File tidak ditemukan." });

  const ownerKey = req.get("X-Owner-Key");
  if (!record.ownerKeyHash || typeof ownerKey !== "string" ||
      !/^[a-f0-9]{64}$/.test(ownerKey) ||
      !crypto.timingSafeEqual(Buffer.from(hashSecret(ownerKey), "hex"), Buffer.from(record.ownerKeyHash, "hex"))) {
    return res.status(403).json({ error: "Kunci pemilik tidak valid. File tidak dihapus." });
  }

  try {
    writeFiles(readFiles().filter((item) => item.tokenHash !== record.tokenHash));
    const filePath = path.join(UPLOAD_DIR, record.storedName);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    return res.json({ message: "File dan QR download berhasil dihapus." });
  } catch (err) {
    console.error("Delete error:", err);
    return res.status(500).json({ error: "Gagal menghapus file dari server." });
  }
});

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", app: "dspQR Transfer", version: "0.2.0" });
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "Terjadi kesalahan pada server." });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`dspQR Transfer berjalan di http://0.0.0.0:${PORT}`);
  console.log(`Batas upload: ${MAX_FILE_SIZE / 1024 / 1024} MB`);
});
