import test from 'node:test';
import assert from 'node:assert/strict';
import {create,normalizeArenaTeamName,ARENA_TEAM_DEFAULTS} from '../src/auction/football.mjs';
test('two local team names are normalized and blanks keep their seat default',()=>{
 assert.deepEqual(create(Math.random,'mixed',['  Çınar &  Yıldız  ','  ']).clubs.map(c=>c.name),['Çınar & Yıldız',ARENA_TEAM_DEFAULTS[1]]);
 assert.deepEqual(create().clubs.map(c=>c.name),ARENA_TEAM_DEFAULTS);
});
test('team names reject non-text values, remove invisible controls and have a length limit',()=>{
 assert.equal(normalizeArenaTeamName({},1),ARENA_TEAM_DEFAULTS[1]);
 assert.equal(normalizeArenaTeamName(' A\u202eB ',0),'AB');
 assert.equal([...normalizeArenaTeamName('ö'.repeat(80),0)].length,24);
});
