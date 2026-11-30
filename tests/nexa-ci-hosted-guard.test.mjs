// Static guard (no network, no YAML dependency): jobs that can run on push / pull_request must be OFFLINE.
// Hosted jobs (secrets, environments, staging/production writes, deploys, migrations) must be reachable
// ONLY through workflow_dispatch. Absence of a secret, a DNS failure or a Draft PR are NOT safety mechanisms.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = new URL('../.github/workflows/', import.meta.url).pathname;
const files = readdirSync(DIR).filter((f) => /\.ya?ml$/.test(f));

function parse(text) {
  const lines = text.split('\n');
  const onIdx = lines.findIndex((l) => /^on:\s*$/.test(l));
  const jobsIdx = lines.findIndex((l) => /^jobs:\s*$/.test(l));
  assert.ok(onIdx >= 0 && jobsIdx > onIdx, 'workflow must have top-level on: and jobs:');
  const onBlock = lines.slice(onIdx + 1, lines.findIndex((l, i) => i > onIdx && /^\S/.test(l)));
  const events = onBlock.filter((l) => /^  [a-z_]+:/.test(l)).map((l) => l.trim().split(':')[0]);
  const jobs = [];
  let cur = null;
  for (let i = jobsIdx + 1; i < lines.length; i++) {
    const l = lines[i];
    if (/^\S/.test(l)) break;
    const m = /^  ([A-Za-z0-9_-]+):\s*$/.exec(l);
    if (m) { cur = { name: m[1], body: [] }; jobs.push(cur); continue; }
    if (cur) cur.body.push(l);
  }
  for (const j of jobs) {
    const cond = j.body.find((l) => /^    if:/.test(l)) || '';
    j.dispatchOnly = /github\.event_name\s*==\s*'workflow_dispatch'/.test(cond);
    j.text = j.body.join('\n');
  }
  return { events, jobs };
}

const HOSTED = [
  [/\bsecrets\.(?!GITHUB_TOKEN\b)/, 'uses a secret'],
  [/^\s{4}environment:/m, 'binds a deployment environment'],
  [/staging-auth|test:medication-staging|run-medication-staging-gate/, 'runs a hosted staging script'],
  [/supabase\s+(db|migration|functions|secrets|link)\b/i, 'calls the Supabase CLI'],
  [/\b(db push|migration up|db reset)\b/, 'applies migrations'],
  [/\baws\s+[a-z0-9-]+\b/i, 'calls the AWS CLI'],
  [/actions\/deploy-pages|upload-pages-artifact|wrangler|vercel|netlify/i, 'deploys'],
  [/permissions:[\s\S]{0,80}(contents|pages|id-token|deployments):\s*write/, 'requests write permissions'],
];

const FORBIDDEN_EVENTS = ['pull_request_target', 'workflow_call', 'workflow_run', 'schedule', 'repository_dispatch', 'issue_comment', 'release'];

for (const f of files) {
  const text = readFileSync(join(DIR, f), 'utf8');
  const { events, jobs } = parse(text);
  test(`${f}: no privileged or indirect trigger events`, () => {
    for (const ev of FORBIDDEN_EVENTS) assert.ok(!events.includes(ev), `${f} must not trigger on ${ev}`);
    assert.ok(!/^permissions:[\s\S]{0,120}(contents|pages|id-token|deployments|actions):\s*write/m.test(text.split('\njobs:')[0]), 'top-level permissions must be read-only');
  });
  test(`${f}: push/pull_request jobs are offline; hosted jobs are dispatch-only`, () => {
    const auto = events.includes('push') || events.includes('pull_request');
    for (const j of jobs) {
      for (const [re, why] of HOSTED) {
        if (!re.test(j.text)) continue;
        assert.ok(j.dispatchOnly && events.includes('workflow_dispatch'), `${f}#${j.name} ${why} but is reachable without workflow_dispatch`);
      }
      if (j.dispatchOnly) assert.ok(events.includes('workflow_dispatch'), `${f}#${j.name} gated on dispatch that is not declared`);
    }
    assert.ok(auto || events.includes('workflow_dispatch'), 'workflow has some trigger');
  });
}

test('staging-auth-smoke is dispatch-only, explicit input, main only', () => {
  const text = readFileSync(join(DIR, 'nexa-ui-ci.yml'), 'utf8');
  const { jobs, events } = parse(text);
  const j = jobs.find((x) => x.name === 'staging-auth-smoke');
  assert.ok(j, 'job exists (kept for authorised homologation)');
  const cond = j.body.find((l) => /^    if:/.test(l));
  assert.match(cond, /workflow_dispatch/);
  assert.match(cond, /inputs\.staging_auth_smoke/);
  assert.match(cond, /refs\/heads\/main/);
  assert.ok(events.includes('workflow_dispatch'));
  assert.match(text, /staging_auth_smoke:\s*\n\s+description:[^\n]*\n\s+type: boolean\n\s+default: false/, 'input defaults to false');
});

test('self-check: the guard detects an ungated hosted job (negative control)', () => {
  const bad = `name: x\non:\n  pull_request:\nconcurrency: x\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm run test:staging-auth\n        env:\n          X: \${{ secrets.FOO }}\n`;
  const { jobs, events } = parse(bad);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].dispatchOnly, false);
  assert.ok(HOSTED.some(([re]) => re.test(jobs[0].text)));
  assert.ok(!events.includes('workflow_dispatch'));
});
