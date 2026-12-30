/**
 * Validates that a user-entered destination URL uses http:// or https://.
 * Returns an error message string if invalid, or null when valid.
 */
export function validateHttpUrl(rawUrl: string): string | null {
  const trimmedUrl = rawUrl.trim();
  if (!trimmedUrl) {
    return 'Please enter a destination URL.';
  }

  try {
    const parsed = new URL(trimmedUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'URL must start with http:// or https://.';
    }
    return null;
  } catch {
    return 'Please enter a valid URL (for example, https://example.com).';
  }
}
