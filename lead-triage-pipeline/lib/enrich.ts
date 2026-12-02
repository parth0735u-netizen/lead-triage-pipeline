import { Resolver } from "node:dns/promises";
import dns from "node:dns/promises";
import net from "node:net";
import type { Extracted } from "./schema";

export type Enrichment = {
  domain_valid: boolean;
  is_free_email: boolean;
  website_live: boolean;
  website_status_code: number | null;
  website_title: string | null;
  enrichment_errors: string[];
};

const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.in", "ymail.com",
  "outlook.com", "hotmail.com", "live.com", "msn.com", "aol.com",
  "icloud.com", "me.com", "proton.me", "protonmail.com", "gmx.com",
  "zoho.com", "mail.com", "rediffmail.com", "yandex.com",
]);

const DOMAIN_RE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const MAX_BODY_BYTES = 50_000;
const MAX_REDIRECTS = 3;

// ---------- helpers ----------

export function cleanDomain(input: string | null | undefined): string | null {
  if (!input) return null;
  const d = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#:]/)[0];
  return DOMAIN_RE.test(d) ? d : null;
}

function emailDomain(email: string | null): string | null {
  if (!email || !email.includes("@")) return null;
  return cleanDomain(email.split("@")[1]);
}

// ---------- SSRF guard ----------

function isPrivateIPv4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 169 && b === 254) ||            // link-local + cloud metadata (169.254.169.254)
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||  // carrier-grade NAT
    a >= 224                               // multicast / reserved
  );
}

function isPrivateIp(ip: string): boolean {
  const v = net.isIP(ip);
  if (v === 4) return isPrivateIPv4(ip);
  if (v === 6) {
    const l = ip.toLowerCase();
    if (l === "::1" || l === "::") return true;
    if (l.startsWith("fe80") || l.startsWith("fc") || l.startsWith("fd")) return true;
    const mapped = l.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIPv4(mapped[1]);
    return false;
  }
  return true; // not a valid IP at all: refuse
}

// Throws if the URL is not safe to fetch from our server
export async function assertSafeUrl(raw: string): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`blocked protocol ${url.protocol}`);
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error("blocked private IP");
    return url;
  }
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("blocked internal hostname");
  }
  const addrs = await dns.lookup(host, { all: true });
  if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address))) {
    throw new Error("hostname resolves to a private address");
  }
  return url;
}

// fetch with: SSRF check on every hop, manual redirects, timeout, capped body
export async function safeFetch(startUrl: string, init: RequestInit = {}, timeoutMs = 5000) {
  let current = startUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const url = await assertSafeUrl(current);
    const res = await fetch(url, {
      ...init,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      current = new URL(res.headers.get("location")!, url).toString();
      await res.body?.cancel();
      continue;
    }
    return res;
  }
  throw new Error("too many redirects");
}

async function readCapped(res: Response): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < MAX_BODY_BYTES) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    total += value.length;
  }
  await reader.cancel().catch(() => {});
  return new TextDecoder().decode(Buffer.concat(chunks));
}

// ---------- lookups ----------

async function checkDomainDns(domain: string): Promise<boolean> {
  const resolver = new Resolver({ timeout: 3000, tries: 1 });
  try {
    const mx = await resolver.resolveMx(domain);
    if (mx.length > 0) return true;
  } catch {
    /* fall through to A record */
  }
  const a = await resolver.resolve4(domain); // throws if none: caller logs it
  return a.length > 0;
}

async function checkWebsite(domain: string) {
  const headers = { "User-Agent": "LeadTriageBot/1.0 (+verification)" };
  let res: Response;
  try {
    res = await safeFetch(`https://${domain}`, { headers });
  } catch (e) {
    if ((e as Error).message.startsWith("blocked")) throw e; // never retry a blocked URL
    res = await safeFetch(`http://${domain}`, { headers }); // https failed: try http
  }
  const html = await readCapped(res);
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = m ? m[1].replace(/\s+/g, " ").trim().slice(0, 200) || null : null;
  return { status: res.status, title };
}

// ---------- main ----------

export async function enrichLead(extracted: Extracted): Promise<Enrichment> {
  const errors: string[] = [];
  const out: Enrichment = {
    domain_valid: false,
    is_free_email: false,
    website_live: false,
    website_status_code: null,
    website_title: null,
    enrichment_errors: errors,
  };

  const eDomain = emailDomain(extracted.email);
  if (extracted.email && !eDomain) errors.push("email: malformed address");
  out.is_free_email = !!eDomain && FREE_EMAIL_DOMAINS.has(eDomain);

  // Company domain: what the lead mentioned, else a business email's domain
  const companyDomain =
    cleanDomain(extracted.company_domain) ?? (eDomain && !out.is_free_email ? eDomain : null);

  // 1) DNS validity (email domain first, otherwise the company domain)
  const dnsTarget = eDomain ?? companyDomain;
  if (dnsTarget) {
    try {
      out.domain_valid = await checkDomainDns(dnsTarget);
    } catch (e) {
      errors.push(`dns(${dnsTarget}): ${(e as NodeJS.ErrnoException).code ?? (e as Error).message}`);
    }
  } else {
    errors.push("dns: no domain available to verify");
  }

  // 2) Website check
  if (companyDomain) {
    try {
      const { status, title } = await checkWebsite(companyDomain);
      out.website_status_code = status;
      out.website_title = title;
      out.website_live = status >= 200 && status < 400;
    } catch (e) {
      errors.push(`website(${companyDomain}): ${(e as Error).message}`);
    }
  } else {
    errors.push("website: no company domain to check");
  }

  return out;
}