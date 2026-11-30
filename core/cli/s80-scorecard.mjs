#!/usr/bin/env node
// Prints the S8.0 readiness scorecard (validation evidence). Writes nothing. SYNTHETIC — NOT CLINICALLY VALIDATED.
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { runDevReport } from './s80-dev-report.mjs';
import { buildS80Scorecard } from '../eval/readiness-s80.mjs';
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.stdout.write(JSON.stringify(buildS80Scorecard(runDevReport()), null, 1) + '\n');
