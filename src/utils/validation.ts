export function validateEmail(email: string): boolean {
  if (typeof email !== "string") return false;
  const trimmed = email.trim();
  if (trimmed.length === 0 || trimmed.length > 254) return false;
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(trimmed);
}

export function validateRequired(value: string, minLength = 1): boolean {
  return typeof value === "string" && value.trim().length >= minLength;
}

export function validateLength(
  value: string,
  minLength: number,
  maxLength: number
): boolean {
  if (typeof value !== "string") return false;
  const len = value.trim().length;
  return len >= minLength && len <= maxLength;
}

export function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
