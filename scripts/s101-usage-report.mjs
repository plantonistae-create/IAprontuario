// usage: node scripts/s101-usage-report.mjs <logs.json> [consultations] [windowDays]
// Reads `supabase logs --service functions --search nexa_ai_usage_v1 --output-format json` output (technical usage only).
import { readFileSync } from 'node:fs';
import { aggregate, perConsultation, weeklyProjection } from './s101-cost-model.mjs';
const [file, cons, days] = process.argv.slice(2);
const rows = JSON.parse(readFileSync(file, 'utf8'));
const events = rows.map((r) => { try { return JSON.parse(r.event_message); } catch { return null; } }).filter(Boolean);
const agg = aggregate(events);
console.log(JSON.stringify({ events: events.length, ...agg, per_consultation_usd: cons ? perConsultation(agg, +cons) : null, weekly_projection_usd: days ? weeklyProjection(agg.usd, +days) : null }, null, 1));
