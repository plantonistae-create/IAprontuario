import test from 'node:test';
import assert from 'node:assert/strict';
import {projectHistory,elapsedCalendarDays} from '../core/contracts/operational-handoff.mjs';
test('HMP projects to historical key and refuses contradictory aliases',()=>{
 assert.deepEqual(projectHistory({hmp:'Cirurgia há 2 anos.'}),{antecedentes:'Cirurgia há 2 anos.'});
 assert.throws(()=>projectHistory({hmp:'a',antecedentes:'b'}),/HMP_CONFLICT/);
 assert.deepEqual(projectHistory({}),{antecedentes:''});
});
test('calendar adapter uses only exact full dates and preserves the literal',()=>{
 assert.equal(elapsedCalendarDays('2026-12-11','2026-12-09').days,2);
 for(const value of ['2024','2026-02-30','ontem','2026-12-12'])assert.equal(elapsedCalendarDays('2026-12-11',value).days,null);
});
