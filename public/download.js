const token = window.location.pathname.split("/").filter(Boolean).pop();
const name = document.getElementById("file-name");
const meta = document.getElementById("file-meta");
const button = document.getElementById("download-button");
const message = document.getElementById("message");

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

(async () => {
  try {
    const response = await fetch("/api/files/" + encodeURIComponent(token));
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "File tidak ditemukan.");
    name.textContent = data.name;
    meta.textContent = formatSize(data.size) + " · Diunggah " + new Date(data.createdAt).toLocaleString("id-ID");
    button.href = "/api/files/" + encodeURIComponent(token) + "/download";
  } catch (error) {
    name.textContent = "File tidak tersedia";
    meta.textContent = "";
    button.hidden = true;
    message.textContent = error.message;
    message.className = "message error";
  }
})();
