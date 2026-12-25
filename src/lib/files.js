const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED = new Set([
  "text/plain", "text/markdown", "text/csv", "application/json",
  "application/pdf", "text/javascript", "application/javascript",
  "text/x-python", "text/html", "text/css"
]);

export function readAttachment(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error("Choose a file first."));
    if (file.size > MAX_FILE_BYTES) return reject(new Error("Files must be 10 MB or smaller."));
    if (!ALLOWED.has(file.type) && !/\.(txt|md|csv|json|pdf|js|jsx|ts|tsx|py|html|css)$/i.test(file.name)) {
      return reject(new Error("This file type is not supported yet."));
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read this file."));
    reader.onload = () => resolve({
      name: file.name, mime_type: file.type || "application/octet-stream",
      size: file.size, content_base64: String(reader.result).split(",")[1] || ""
    });
    reader.readAsDataURL(file);
  });
}
