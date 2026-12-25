import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pool} from '../src/auction/local/players.v1.mjs';
import {skills,draftRoleFits,roleSuitability,playerProfile} from '../src/auction/local/beta.mjs';

test('full pitch separates skills but retains both card specialties',()=>{
 for(const p of pool){
  const role={KL:'GK',SV:'CB',OS:'CM',FV:'ST'}[p.pos];
  const s=skills(p,role);
  assert.ok(Object.values(s).every(x=>Number.isInteger(x)&&x>=1&&x<=20));
  const keys={KL:['reflexes','positioning'],SV:['tackling','pace'],OS:['passing','workRate'],FV:['pace','finishing']}[p.pos];
  keys.forEach((k,i)=>assert.equal(s[k],Math.round([p.a,p.b][i]/5)));
  if(role==='CB')assert.ok(s.tackling>s.finishing);
  if(role==='ST')assert.ok(s.finishing>s.marking);
  if(role==='GK')assert.ok(s.handling>s.dribbling);
 }
});
test('v1 small pitch mapping is deterministic',()=>{assert.deepEqual(pool.map(p=>skills(p)),pool.map(p=>skills(p)));});

test('draft role suitability derives from simulation skills and keeps natural role groups distinct',()=>{
 for(const p of pool){
  const roles=draftRoleFits(p);
  assert.ok(roles.length>=3);assert.ok(roles.every(r=>Number.isInteger(r.score)&&r.score>=1&&r.score<=99));
  assert.ok(roles.every((r,i)=>i===0||roles[i-1].score>=r.score));assert.deepEqual(roles,draftRoleFits(p));
  assert.ok(roles.every(r=>playerProfile(p).positions.includes(r.position)));
 }
 const striker={...pool.find(p=>p.pos==='FV'),a:90,b:40};
 assert.ok(roleSuitability({...striker,b:99},'ST','poacher')>roleSuitability(striker,'ST','poacher'));
 const winger={...striker,a:40,b:90};
 assert.ok(roleSuitability({...winger,a:99},'LW','wideCross')>roleSuitability(winger,'LW','wideCross'));
 assert.notEqual(roleSuitability(striker,'ST','poacher'),roleSuitability(striker,'ST','link'));
 assert.equal(roleSuitability(striker,'ST','invertedFB'),null);
});

test('all current draft players have a complete profile and exact role options',()=>{
 for(const p of pool){
  const detail=playerProfile(p);
  assert.equal(detail.name,p.name);assert.ok(detail.country&&detail.countryCode&&detail.primary);
  assert.equal(detail.rating,p.rating);assert.equal(detail.positions[0],detail.primary);
  assert.equal(new Set(detail.positions).size,detail.positions.length);
  assert.deepEqual(detail.attributes,skills(p,detail.primary));
  assert.equal(Object.keys(detail.attributes).length,46);
  assert.equal(detail.groups.flatMap(g=>g.rows).length,46);
  assert.ok(detail.groups.flatMap(g=>g.rows).every(r=>r.value>=1&&r.value<=20&&r.label));
  assert.ok(detail.roles.every(r=>detail.positions.includes(r.position)&&r.score===roleSuitability(p,r.position,r.key)));
  assert.ok(detail.roles.length>=3);
 }
 const forward=playerProfile(pool.find(p=>p.pos==='FV')); assert.ok(forward.positions.length>0);
});
