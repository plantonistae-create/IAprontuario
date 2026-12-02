#!/usr/bin/env node
// NEXA S9.15 — restricted pilot configuration generator (OFFLINE; edits ONE file in a working copy you point it at; commits/pushes nothing).
// Usage: node scripts/s915-make-pilot-config.mjs <repo-dir> <hashes.json>   (hashes.json = ["<sha256 of the lowercase owner uuid>", ...], produced locally by the enrollment script; no secrets inside)
// Result: assistAuthority:true, remotePreservation:true, authorityScope:'pilot', remoteAudioBackup:false and vaultPilot enabled for EXACTLY those hashes. Everything else (timeslice 10000, localAtRestEncryption, audioRetention, flags off elsewhere) is untouched.
// Refuses: no/invalid hashes, more than 20 hashes, a config that is not in the shipped default state, authorityScope other than 'pilot'.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
export const FROM_AUTH = "assistAuthority:false,remotePreservation:false,authorityScope:'pilot',";
export const TO_AUTH = "assistAuthority:true,remotePreservation:true,authorityScope:'pilot',remoteAudioBackup:false,";
export const FROM_PILOT = 'vaultPilot:{enabled:false,ownerIdHashes:[]}';
export function transform(html, hashes) {
  if (!Array.isArray(hashes) || hashes.length < 1 || hashes.length > 20) throw new Error('HASHES_REQUIRED_1_TO_20');
  const set = [...new Set(hashes.map((h) => String(h).toLowerCase()))];
  if (set.some((h) => !/^[0-9a-f]{64}$/.test(h))) throw new Error('HASH_FORMAT_INVALID');
  if (html.split(FROM_AUTH).length !== 2 || html.split(FROM_PILOT).length !== 2) throw new Error('CONFIG_NOT_IN_SHIPPED_DEFAULT_STATE');
  if (/timeslice|vaultTimesliceMs:(?!10000)/.test(html.match(/const APP_CONFIG=\{[^\n]*/)?.[0] ?? '')) throw new Error('TIMESLICE_NOT_10000');
  return html.replace(FROM_AUTH, TO_AUTH).replace(FROM_PILOT, `vaultPilot:{enabled:true,ownerIdHashes:${JSON.stringify(set)}}`);
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const [dir, hf] = process.argv.slice(2);
  if (!dir || !hf) { console.error('usage: s915-make-pilot-config.mjs <repo-dir> <hashes.json>'); process.exit(2); }
  const p = join(dir, 'index.html'); writeFileSync(p, transform(readFileSync(p, 'utf8'), JSON.parse(readFileSync(hf, 'utf8'))));
  console.log('pilot configuration written to', p, '(not committed)');
}
