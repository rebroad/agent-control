import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { config } from '../route.mjs';

export const root = fileURLToPath(new URL('.', import.meta.url));
const readBytes = file => readFileSync(root + file);
export const read = file => {
  const contents = readBytes(file);
  return file.endsWith('.gz') ? gunzipSync(contents).toString('utf8') : contents.toString('utf8');
};
export const hash = text => createHash('sha256').update(text).digest('hex');
export const suiteId = hash(read('SHA256SUMS'));
for (const line of read('SHA256SUMS').trim().split('\n')) {
  const [digest, file] = line.trim().split(/\s+/);
  assert.equal(createHash('sha256').update(readBytes(file)).digest('hex'), digest, file + ' changed');
}
export const tasks = JSON.parse(read('tests.json.gz'));
export const prompts = JSON.parse(read('prompts.json.gz'));
const specs = JSON.parse(read('tasks.json'));
const [header, ...lines] = read('reference.csv').trim().split(/\r?\n/);
export const reference = lines.map(line => {
  const cells = line.split(',');
  return Object.fromEntries(header.split(',').map((k,i) => [k, k === 'language' ? cells[i] : Number(cells[i])]));
});
for (const list of [tasks,prompts,specs,reference]) {
  assert.equal(list.length,500);
  list.forEach((x,i) => assert.equal(x.id,i+1));
}
for (const [i, {tests,...spec}] of tasks.entries()) {
  assert.deepEqual(spec, specs[i]);
  assert.equal(reference[i].language, spec.lang);
  assert.equal(tests.length,24);
  for (const key of ['prompt','ten','eleven']) assert.ok(prompts[i][key].includes(spec.contract));
}

export function stages(mode, version) {
  if (mode === 'codex') return ['codex'];
  const order = ['draft','repair'];
  if (version === '11') order.push('rebuild');
  if (mode === 'hybrid') order.push('fallback');
  return order;
}

// Codex alone used the original "prompt" field. A referral used that arm's prompt.
export function instruction(job, version, stage, prev) {
  if (stage === 'codex') return job.prompt;
  const base = job[{'9':'prompt','10':'ten','11':'eleven'}[version]];
  if (stage === 'draft') return base;
  const {gate, diagnostic} = prev.grade;
  if (stage === 'fallback') {
    return base + ' A previous attempt failed the public checks. Recheck independently. Category: ' + gate;
  }
  const retry = stage === 'rebuild' ? config.rebuild + ' ' + job.retry :
    version !== '11' ? 'Repair your previous answer once.' :
    gate === 'format' ? config.repair.format :
    (gate === 'tests' ? config.repair.tests : config.repair.other) + ' ' + job.retry;
  return base.split('Prior independent example')[0] + '\n' + base.split('New task:\n').at(-1)
    + '\n' + retry + ' Failure ' + gate + ': ' + diagnostic
    + (stage === 'rebuild' ? '' : '\nPrevious answer:\n' + prev.answer.slice(0,config.previousAnswerChars))
    + '\nReturn only corrected JSON including review.';
}

export function comparison(rows, mode, version) {
  const field = mode === 'codex' ? 'acodex_final' : 'a' + version + (mode === 'local' ? '_local' : '_final');
  const totals = {};
  const pairs = rows.map(({id, attempts}) => {
    const ref = reference[id-1];
    const last = attempts.at(-1);
    const win = Number(last.grade.status === 'pass');
    const first = Number(attempts[0].grade.status === 'pass');
    const cloud = Number(['fallback','codex'].includes(last.stage));
    const prior = ref[field];
    assert.ok([0,1].includes(prior));
    for (const group of ['All', ref.language]) {
      const g = totals[group] ??= {tasks:0, first:0, passed:0, reference:0, gained:0, lost:0, cloud:0};
      g.tasks++;
      g.first += first;
      g.passed += win;
      g.reference += prior;
      g.gained += Number(win > prior);
      g.lost += Number(win < prior);
      g.cloud += cloud;
    }
    return [id,ref.language,first,win,prior,win-prior,cloud,attempts.length,last.stage,last.grade.status,
      attempts.reduce((sum,a) => sum+a.ms,0)];
  });
  const csv = ['id,language,first,passed,reference,delta,cloud,attempts,last_stage,status,provider_ms',
    ...pairs.map(r => r.join(','))].join('\n')+'\n';
  return {totals,csv};
}
