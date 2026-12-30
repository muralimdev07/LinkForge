import net from 'node:net';
import { appBaseUrl } from '../config/env.js';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
]);

function isPrivateOrReservedIpv4(ip: string): boolean {
  const octets = ip.split('.').map(Number);
  if (octets.length !== 4 || octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return false;
  }

  const [a, b] = octets as [number, number, number, number];

  if (a === 0) return true; // 0.0.0.0/8 ("this" network)
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 192 && b === 0 && octets[2] === 0) return true; // 192.0.0.0/24
  if (a >= 224) return true; // multicast / reserved

  return false;
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase().split('%')[0] ?? '';

  if (normalized === '::' || normalized === '::1') {
    return true;
  }

  // Dotted IPv4-mapped IPv6 (::ffff:127.0.0.1)
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIpv4(mapped);
    }
    // Hex-encoded IPv4-mapped IPv6 from Node URL parser (e.g. ::ffff:7f00:1)
    const parts = mapped.split(':');
    if (parts.length === 2 && parts[0] && parts[1]) {
      const hi = Number.parseInt(parts[0], 16);
      const lo = Number.parseInt(parts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateOrReservedIpv4(ipv4);
      }
    }
  }

  const firstSegment = normalized.split(':')[0] ?? '';
  const firstWord = Number.parseInt(firstSegment || '0', 16);
  if (!Number.isNaN(firstWord)) {
    // fc00::/7 (Unique Local Addresses)
    if ((firstWord & 0xfe00) === 0xfc00) return true;
    // fe80::/10 (Link-local)
    if ((firstWord & 0xffc0) === 0xfe80) return true;
    // ff00::/8 (Multicast)
    if ((firstWord & 0xff00) === 0xff00) return true;
  }

  return false;
}

/**
 * Validates that a destination URL is a safe public http(s) URL:
 * - Rejects non-http(s) protocols and embedded credentials
 * - Rejects self-referential URLs pointing to LinkForge's own host
 * - Rejects localhost, *.local, *.internal, loopback, private, and link-local IPs
 */
export function validateDestinationUrl(rawUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return 'Please enter a valid http:// or https:// URL';
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return 'Please enter a valid http:// or https:// URL';
  }

  if (parsed.username || parsed.password) {
    return 'Destination URL must not contain embedded credentials';
  }

  const rawHostname = parsed.hostname.toLowerCase();
  const bareHostname =
    rawHostname.startsWith('[') && rawHostname.endsWith(']')
      ? rawHostname.slice(1, -1)
      : rawHostname;

  const appHost = new URL(appBaseUrl).host.toLowerCase();
  if (parsed.host.toLowerCase() === appHost) {
    return 'Destination URL cannot point to this LinkForge server';
  }

  if (
    BLOCKED_HOSTNAMES.has(bareHostname) ||
    bareHostname.endsWith('.localhost') ||
    bareHostname.endsWith('.local') ||
    bareHostname.endsWith('.internal')
  ) {
    return 'Destination URL cannot point to a local or internal hostname';
  }

  const ipVersion = net.isIP(bareHostname);
  if (ipVersion === 4 && isPrivateOrReservedIpv4(bareHostname)) {
    return 'Destination URL cannot point to a private, loopback, or reserved IP address';
  }
  if (ipVersion === 6 && isPrivateOrReservedIpv6(bareHostname)) {
    return 'Destination URL cannot point to a private, loopback, or reserved IPv6 address';
  }

  return null;
}
