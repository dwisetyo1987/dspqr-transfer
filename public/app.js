const form = document.getElementById("upload-form");
const fileInput = document.getElementById("file-input");
const fileLabel = document.getElementById("file-label");
const filePreview = document.getElementById("file-preview");
const button = document.getElementById("upload-button");
const message = document.getElementById("message");
const progressWrap = document.getElementById("progress-wrap");
const progressBar = document.getElementById("progress-bar");
const progressValue = document.getElementById("progress-value");
const result = document.getElementById("result");
const dropzone = document.getElementById("dropzone");
const modeMenu = document.getElementById("mode-menu");
const uploadPanel = document.getElementById("upload-panel");
const downloadPanel = document.getElementById("download-panel");
let activeToken = null;
let activeOwnerKey = null;

function showMode(mode) {
  modeMenu.hidden = true;
  uploadPanel.hidden = mode !== "upload";
  downloadPanel.hidden = mode !== "download";
}
function showHome() {
  modeMenu.hidden = false;
  uploadPanel.hidden = true;
  downloadPanel.hidden = true;
}
document.querySelectorAll("[data-mode]").forEach((el) =>
  el.addEventListener("click", () => showMode(el.dataset.mode))
);
document.querySelectorAll("[data-back]").forEach((el) => el.addEventListener("click", () => {
  stopQrCamera();
  showHome();
}));

function formatSize(bytes) {
  if (bytes < 1024) return bytes + " B";
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024, index = 0;
  while (value >= 1024 && index < units.length - 1) { value /= 1024; index++; }
  return value.toFixed(1) + " " + units[index];
}

fileInput.addEventListener("change", () => {
  const file = fileInput.files[0];
  result.hidden = true;
  message.textContent = "";
  if (!file) {
    fileLabel.textContent = "Pilih file dari perangkat";
    filePreview.hidden = true;
    return;
  }
  fileLabel.textContent = file.name;
  filePreview.textContent = file.name + " · " + formatSize(file.size);
  filePreview.hidden = false;
});

["dragenter", "dragover"].forEach((name) => dropzone.addEventListener(name, (event) => {
  event.preventDefault(); dropzone.classList.add("dragover");
}));
["dragleave", "drop"].forEach((name) => dropzone.addEventListener(name, (event) => {
  event.preventDefault(); dropzone.classList.remove("dragover");
}));
dropzone.addEventListener("drop", (event) => {
  if (event.dataTransfer.files.length) {
    fileInput.files = event.dataTransfer.files;
    fileInput.dispatchEvent(new Event("change"));
  }
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const file = fileInput.files[0];
  if (!file) return;
  const data = new FormData();
  data.append("file", file);
  button.disabled = true;
  result.hidden = true;
  message.className = "message";
  message.textContent = "";
  progressWrap.hidden = false;
  progressBar.style.width = "0%";
  document.getElementById("progress-text").textContent = "Mengunggah file...";

  const xhr = new XMLHttpRequest();
  xhr.open("POST", "/api/upload");
  xhr.upload.addEventListener("progress", (event) => {
    if (!event.lengthComputable) return;
    const percent = Math.round((event.loaded / event.total) * 100);
    progressBar.style.width = percent + "%";
    progressValue.textContent = percent + "%";
  });
  xhr.addEventListener("load", () => {
    button.disabled = false;
    progressWrap.hidden = true;
    let response;
    try { response = JSON.parse(xhr.responseText); } catch { response = {}; }
    if (xhr.status < 200 || xhr.status >= 300) {
      message.textContent = response.error || "Upload gagal. Coba lagi.";
      message.className = "message error";
      return;
    }
    const tokenMatch = response.downloadUrl.match(/\/d\/([a-f0-9]{64})$/);
    activeToken = tokenMatch ? tokenMatch[1] : null;
    activeOwnerKey = response.ownerKey || null;
    document.getElementById("qr-image").src = response.qrCode;
    document.getElementById("result-file").textContent = response.file.name + " · " + formatSize(response.file.size);
    document.getElementById("download-link").value = response.downloadUrl;
    document.getElementById("open-link").href = response.downloadUrl;
    result.hidden = false;
    message.textContent = "Upload berhasil. QR Code siap dibagikan.";
    message.className = "message";
  });
  xhr.addEventListener("error", () => {
    button.disabled = false;
    progressWrap.hidden = true;
    message.textContent = "Tidak dapat terhubung ke server.";
    message.className = "message error";
  });
  xhr.send(data);
});

document.getElementById("copy-button").addEventListener("click", async () => {
  const input = document.getElementById("download-link");
  try { await navigator.clipboard.writeText(input.value); }
  catch { input.select(); document.execCommand("copy"); }
  document.getElementById("copy-button").textContent = "Tersalin ✓";
});

document.getElementById("delete-button").addEventListener("click", async () => {
  if (!activeToken || !activeOwnerKey) {
    message.textContent = "Kunci penghapusan tidak tersedia. Upload ulang file untuk mendapatkan kunci baru.";
    message.className = "message error";
    return;
  }
  if (!window.confirm("Hapus file ini secara permanen dari server? Link dan QR tidak akan berfungsi lagi.")) return;
  const deleteButton = document.getElementById("delete-button");
  deleteButton.disabled = true;
  try {
    const response = await fetch("/api/files/" + encodeURIComponent(activeToken), {
      method: "DELETE",
      headers: { "X-Owner-Key": activeOwnerKey }
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Gagal menghapus file.");
    result.hidden = true;
    fileInput.value = "";
    filePreview.hidden = true;
    fileLabel.textContent = "Pilih file dari perangkat";
    activeToken = null;
    activeOwnerKey = null;
    message.textContent = "File berhasil dihapus. QR dan link download sudah tidak berlaku.";
    message.className = "message";
  } catch (error) {
    message.textContent = error.message;
    message.className = "message error";
  } finally {
    deleteButton.disabled = false;
  }
});


const cameraButton = document.getElementById("start-camera");
const qrImageInput = document.getElementById("qr-image-input");
const qrReader = document.getElementById("qr-reader");
const scannerStatus = document.getElementById("scanner-status");
let qrScanner = null;
let cameraRunning = false;
let qrLibraryPromise = null;

function loadQrLibrary() {
  if (window.Html5Qrcode) return Promise.resolve();
  if (qrLibraryPromise) return qrLibraryPromise;
  qrLibraryPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js";
    script.onload = () => window.Html5Qrcode ? resolve() : reject(new Error("Library QR tidak tersedia."));
    script.onerror = () => reject(new Error("Gagal memuat modul QR. Periksa koneksi internet."));
    document.head.appendChild(script);
  }).catch((error) => {
    qrLibraryPromise = null;
    throw error;
  });
  return qrLibraryPromise;
}

function extractDownloadToken(value) {
  const raw = String(value || "").trim();
  if (/^[a-f0-9]{64}$/i.test(raw)) return raw.toLowerCase();
  try {
    const parsed = new URL(raw);
    const match = parsed.pathname.match(/^\\/d\\/([a-f0-9]{64})\\/?$/i);
    if (match) return match[1].toLowerCase();
  } catch {}
  return null;
}

function openScannedCode(value) {
  const token = extractDownloadToken(value);
  if (!token) {
    scannerStatus.textContent = "QR tidak dikenali. Gunakan QR dari dspQR Transfer.";
    scannerStatus.className = "hint error";
    return false;
  }
  stopQrCamera();
  window.location.href = "/d/" + encodeURIComponent(token);
  return true;
}

async function stopQrCamera() {
  if (qrScanner && cameraRunning) {
    try { await qrScanner.stop(); } catch {}
    cameraRunning = false;
  }
  if (qrScanner) {
    try { await qrScanner.clear(); } catch {}
    qrScanner = null;
  }
  qrReader.hidden = true;
  cameraButton.textContent = "Buka kamera";
}

cameraButton.addEventListener("click", async () => {
  if (cameraRunning) {
    await stopQrCamera();
    scannerStatus.textContent = "Kamera dihentikan.";
    return;
  }
  try {
    await loadQrLibrary();
  } catch (error) {
    scannerStatus.textContent = error.message;
    scannerStatus.className = "hint error";
    return;
  }
  qrReader.hidden = false;
  scannerStatus.textContent = "Meminta izin kamera...";
  scannerStatus.className = "hint";
  qrScanner = new Html5Qrcode("qr-reader");
  try {
    await qrScanner.start(
      { facingMode: "environment" },
      { fps: 10, qrbox: { width: 240, height: 240 } },
      (decodedText) => openScannedCode(decodedText),
      () => {}
    );
    cameraRunning = true;
    cameraButton.textContent = "Matikan kamera";
    scannerStatus.textContent = "Arahkan kamera ke QR Code dspQR.";
  } catch (error) {
    scannerStatus.textContent = "Kamera tidak dapat dibuka. Izinkan akses kamera atau pilih gambar QR.";
    scannerStatus.className = "hint error";
    await stopQrCamera();
  }
});

qrImageInput.addEventListener("change", async () => {
  const file = qrImageInput.files && qrImageInput.files[0];
  if (!file) return;
  try {
    await loadQrLibrary();
  } catch (error) {
    scannerStatus.textContent = error.message;
    scannerStatus.className = "hint error";
    qrImageInput.value = "";
    return;
  }
  await stopQrCamera();
  qrReader.hidden = false;
  scannerStatus.textContent = "Membaca QR dari gambar...";
  scannerStatus.className = "hint";
  const imageScanner = new Html5Qrcode("qr-reader");
  try {
    const decodedText = await imageScanner.scanFile(file, true);
    openScannedCode(decodedText);
  } catch {
    scannerStatus.textContent = "QR tidak ditemukan atau gambar kurang jelas. Coba gambar lain.";
    scannerStatus.className = "hint error";
  } finally {
    try { await imageScanner.clear(); } catch {}
    qrReader.hidden = true;
    qrImageInput.value = "";
  }
});

document.getElementById("download-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const raw = document.getElementById("download-input").value.trim();
  const output = document.getElementById("download-message");
  const token = extractDownloadToken(raw);
  if (!token) {
    output.textContent = "Link atau token tidak valid. Pastikan Anda menyalin link dspQR dengan benar.";
    output.className = "message error";
    return;
  }
  window.location.href = "/d/" + encodeURIComponent(token);
});
