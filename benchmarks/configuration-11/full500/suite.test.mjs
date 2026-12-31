import test from 'node:test';
import assert from 'node:assert/strict';
import { prompts, tasks, read, reference, comparison, stages, instruction } from './suite.mjs';

test('500 tasks with 8 public and 16 held-out cases', () => {
  assert.equal(new Set(tasks.map(t => t.goal)).size, 500);
  for (const task of tasks) {
    assert.equal(task.tests.length, 8 + 16);
    for (const [rows,weights,score] of task.tests) {
      assert.equal(rows.length, weights.length);
      assert.ok(Number.isSafeInteger(score));
    }
  }
});

test('original local, hybrid and standalone totals for each policy', () => {
  for (const [v,first,local,refs,final] of [['9',308,395,105,484],['10',259,367,132,483],['11',274,429,70,490]]) {
    const sum = k => reference.reduce((a,b) => a+b['a'+v+'_'+k],0);
    assert.deepEqual(['first','local','referred','final'].map(sum),[first,local,refs,final]);
    assert.deepEqual(stages('local',v),v==='11'?['draft','repair','rebuild']:['draft','repair']);
    assert.deepEqual(stages('hybrid',v),[...stages('local',v),'fallback']);
  }
  assert.deepEqual(stages('codex','11'),['codex']);
  assert.equal(reference.filter(x => x.acodex_final).length,464);
});

test('per-task comparison matches the original independent outcome replay', () => {
  const records = JSON.parse(read('../outcomes.json')).hybrid;
  for (const mode of ['local','hybrid','codex']) {
    const rows = records.map((s,i) => {
      const lookup = {draft:1,repair:2,rebuild:3,fallback:4,codex:5};
      const attempts = stages(mode,'11').filter(k => s[lookup[k]] !== '-').map(stage => ({
        stage,ms:0,grade:{status:s[lookup[stage]]==='P'?'pass':'failed'}
      }));
      return {id:i+1,attempts};
    });
    const {totals} = comparison(rows,mode,'11');
    assert.deepEqual([totals.All.gained,totals.All.lost],[0,0]);
    assert.equal(totals.All.cloud,{local:0,hybrid:70,codex:500}[mode]);
    const sample = comparison(rows.slice(0,7),mode,'11');
    assert.equal(sample.totals.All.tasks,7);
    assert.equal(sample.totals.All.passed,sample.totals.All.reference);
  }
});

test('rebuild and fallback withhold the failed answer', () => {
  const prev = {answer:'PRIOR_ANSWER_MARKER',grade:{gate:'tests',diagnostic:'PUBLIC_FAILURE_MARKER'}};
  for (const job of prompts) {
    assert.equal(instruction(job,'11','draft'),job.eleven);
    assert.equal(instruction(job,'11','codex'),job.prompt);
    const fix = instruction(job,'11','repair',prev);
    assert.match(fix,/PRIOR_ANSWER_MARKER/);
    const fresh = instruction(job,'11','rebuild',prev);
    assert.doesNotMatch(fresh,/PRIOR_ANSWER_MARKER/);
    assert.match(fresh,/PUBLIC_FAILURE_MARKER/);
    assert.doesNotMatch(instruction(job,'11','fallback',prev),/MARKER/);
  }
});
