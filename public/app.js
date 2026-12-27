const form = document.getElementById("upload-form");
const fileInput = document.getElementById("file-input");
const fileLabel = document.getElementById("file-label");
const filePreview = document.getElementById("file-preview");
const button = document.getElementById("upload-button");
const message = document.getElementById("message");
const progressWrap = document.getElementById("progress-wrap");
const progressBar = document.getElementById("progress-bar");
const progressText = document.getElementById("progress-text");
const progressValue = document.getElementById("progress-value");
const result = document.getElementById("result");
const dropzone = document.getElementById("dropzone");

function formatSize(bytes) {
  if (bytes < 1024) return bytes + " B";
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index++;
  }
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

["dragenter", "dragover"].forEach((eventName) => {
  dropzone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropzone.classList.add("dragover");
  });
});
["dragleave", "drop"].forEach((eventName) => {
  dropzone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropzone.classList.remove("dragover");
  });
});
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
  if (file.size > 100 * 1024 * 1024) {
    message.textContent = "Ukuran file melebihi batas 100 MB.";
    message.className = "message error";
    return;
  }

  const data = new FormData();
  data.append("file", file);
  button.disabled = true;
  result.hidden = true;
  message.className = "message";
  message.textContent = "";
  progressWrap.hidden = false;
  progressBar.style.width = "0%";
  progressText.textContent = "Mengunggah file...";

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
    document.getElementById("qr-image").src = response.qrCode;
    document.getElementById("result-file").textContent =
      response.file.name + " · " + formatSize(response.file.size);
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
  try {
    await navigator.clipboard.writeText(input.value);
    document.getElementById("copy-button").textContent = "Tersalin ✓";
  } catch {
    input.select();
    document.execCommand("copy");
    document.getElementById("copy-button").textContent = "Tersalin ✓";
  }
});
