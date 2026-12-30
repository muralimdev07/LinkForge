import crypto from 'node:crypto';
import { env } from '../config/env.js';

const SHORT_CODE_ALPHABET =
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const DEFAULT_SHORT_CODE_LENGTH = 7;
const RESERVED_SHORT_CODES = new Set(['api', 'health', 'favicon']);

const BOT_USER_AGENT_REGEX =
  /bot|crawl|spider|slurp|curl|wget|postman|python-requests|go-http-client|axios|node-fetch|undici|slackbot|facebookexternalhit|twitterbot|discordbot|whatsapp|linkedinbot|telegrambot|applebot|bingpreview|headlesschrome/i;

/**
 * Generates a cryptographically secure URL-safe random short code.
 */
export function generateShortCode(length = DEFAULT_SHORT_CODE_LENGTH): string {
  let code = '';
  do {
    code = '';
    for (let i = 0; i < length; i += 1) {
      const randomIndex = crypto.randomInt(0, SHORT_CODE_ALPHABET.length);
      code += SHORT_CODE_ALPHABET[randomIndex];
    }
  } while (RESERVED_SHORT_CODES.has(code.toLowerCase()));

  return code;
}

function normalizeClientIp(ipAddress: string): string {
  const trimmed = ipAddress.trim();
  if (trimmed.toLowerCase().startsWith('::ffff:')) {
    return trimmed.slice(7);
  }
  return trimmed;
}

/**
 * Computes a salted HMAC-SHA256 digest of the client IP address so raw IPs
 * cannot be reversed via precomputed rainbow tables.
 */
export function hashClientIp(
  ipAddress?: string,
  salt: string = env.IP_HASH_SALT
): string | null {
  if (!ipAddress) {
    return null;
  }
  const normalized = normalizeClientIp(ipAddress);
  if (!normalized) {
    return null;
  }
  return crypto.createHmac('sha256', salt).update(normalized).digest('hex');
}

/**
 * Derives a coarse device category from the request User-Agent header.
 */
export function detectDeviceType(userAgent?: string): string {
  if (!userAgent) {
    return 'unknown';
  }
  const ua = userAgent.toLowerCase();
  if (BOT_USER_AGENT_REGEX.test(ua)) {
    return 'bot';
  }
  if (/ipad|tablet|playbook|silk/.test(ua)) {
    return 'tablet';
  }
  if (/mobile|iphone|ipod|android/.test(ua)) {
    return 'mobile';
  }
  return 'desktop';
}
