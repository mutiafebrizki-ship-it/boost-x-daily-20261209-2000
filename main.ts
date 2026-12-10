// POSTS.json validator for the boost-x 9 Dec 2026 make.fun entry.
// Reads POSTS.json, checks every entry is a distinct, well-formed X post
// URL, then copies the file to the output directory.
//
// Runtime: Node 22+, standard library only, no network access.
// Environment:
//   MAKEFUN_BOT_DIR     folder that holds POSTS.json (default "/bot")
//   MAKEFUN_OUTPUT_DIR  folder the validated copy is written to (default "/output")
// Usage:
//   node main.ts            validate and copy
//   node main.ts --help     print usage and exit 0

import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const USAGE = [
  "usage: node main.ts [--help]",
  "",
  "Validates POSTS.json (an object with a \"posts\" array of X post URLs)",
  "and copies it to MAKEFUN_OUTPUT_DIR.",
  "",
  "Environment variables:",
  "  MAKEFUN_BOT_DIR     directory containing POSTS.json (default: /bot)",
  "  MAKEFUN_OUTPUT_DIR  directory to write the copy into (default: /output)",
  "",
  "Rules: every entry must be an https://x.com (or twitter.com) status URL,",
  "no duplicates are allowed, and an empty \"posts\" array is valid.",
].join("\n");

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(USAGE);
  process.exit(0);
}

function abort(reason: string): never {
  console.error(`validation failed: ${reason}`);
  process.exit(1);
}

function isXStatusUrl(value: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase();
  const allowedHosts = ["x.com", "twitter.com", "www.x.com", "www.twitter.com", "mobile.x.com", "mobile.twitter.com"];
  if (!allowedHosts.includes(host)) return false;
  const parts = parsed.pathname.split("/").filter((segment) => segment.length > 0);
  return parts.length >= 3 && parts[1] === "status" && /^\d+$/.test(parts[2]);
}

function normalize(value: string): string {
  const parsed = new URL(value);
  // Canonical host: x.com and twitter.com (with or without www./mobile.)
  // are the same service, so map them all to x.com.
  const host = parsed.hostname
    .toLowerCase()
    .replace(/^(www|mobile)\./, "")
    .replace("twitter.com", "x.com");
  // X usernames are case-insensitive, and anything after the status id
  // (e.g. /photo/1) still refers to the same post, so the canonical form
  // is just the lowercased username plus the numeric status id.
  const parts = parsed.pathname.split("/").filter((segment) => segment.length > 0);
  const canonicalPath =
    parts.length >= 3
      ? `/${parts[0].toLowerCase()}/status/${parts[2]}`
      : parsed.pathname.replace(/\/+$/, "");
  return `${host}${canonicalPath}`;
}

const botDir = process.env.MAKEFUN_BOT_DIR ?? "/bot";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
const inputPath = join(botDir, "POSTS.json");

if (!existsSync(inputPath)) {
  abort(`no POSTS.json found in ${botDir}`);
}

let data: unknown;
try {
  data = JSON.parse(readFileSync(inputPath, "utf8"));
} catch (error) {
  abort(`POSTS.json is not valid JSON (${(error as Error).message})`);
}

if (typeof data !== "object" || data === null || Array.isArray(data)) {
  abort('POSTS.json must be a JSON object containing a "posts" array');
}

const posts = (data as { posts?: unknown }).posts;
if (!Array.isArray(posts)) {
  abort('POSTS.json must contain a "posts" array');
}

const seenUrls = new Set<string>();
posts.forEach((entry, index) => {
  if (typeof entry !== "string") {
    abort(`posts[${index}] is not a string`);
  }
  if (!isXStatusUrl(entry)) {
    abort(`posts[${index}] is not a valid X post URL: ${entry}`);
  }
  const key = normalize(entry);
  if (seenUrls.has(key)) {
    abort(`posts[${index}] duplicates an earlier URL: ${entry}`);
  }
  seenUrls.add(key);
});

try {
  mkdirSync(outputDir, { recursive: true });
  copyFileSync(inputPath, join(outputDir, "POSTS.json"));
} catch (error) {
  abort(`could not copy POSTS.json to ${outputDir} (${(error as Error).message})`);
}

console.log(`ok: validated ${posts.length} post URL(s); POSTS.json copied to ${outputDir}`);
