import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('existing dice recording is edited to audible contact peaks on both animated dice at each speed',async()=>{
 const {editDiceAudio}=await import('../art/dice-audio.mjs');
 const {diceAudioTiming,dicePose}=await import('../dist/presentation.js');
 const source=readFileSync('assets/audio/dice-roll.wav');
 const inspect=b=>{
  assert.equal(b.toString('ascii',0,4),'RIFF');const rate=b.readUInt32LE(24),channels=b.readUInt16LE(22);
  assert.equal(channels,2);assert.equal(rate,24000);
  const samples=[];for(let i=44;i<b.length;i+=4)samples.push([b.readInt16LE(i)/32768,b.readInt16LE(i+2)/32768]);
  return {rate,samples,rms:(start,end)=>{const a=samples.slice(Math.round(start*rate),Math.round(end*rate));return Math.sqrt(a.reduce((s,[l,r])=>s+l*l+r*r,0)/(2*a.length))}};
 };
 const normal=inspect(editDiceAudio(source,'normal')),fast=inspect(editDiceAudio(source,'fast')),reduced=inspect(editDiceAudio(source,'reduced'));
 assert.ok(normal.samples.length>fast.samples.length&&fast.samples.length>reduced.samples.length);
 for(const [mode,w] of [['normal',normal],['fast',fast]]){
  const schedule=diceAudioTiming(mode);
  assert.equal(schedule.length,8);
  for(const hit of schedule){
   assert.ok(dicePose(4,hit.die,hit.progress).air<1e-5);
   assert.ok(w.rms(hit.ms/1000,hit.ms/1000+.016)>.006,JSON.stringify(hit));
  }
  assert.equal(w.rms(0,schedule[0].ms/1000-.006),0);
  const first=w.rms(schedule[0].ms/1000,schedule[0].ms/1000+.016);
  const last=w.rms(schedule.at(-1).ms/1000,schedule.at(-1).ms/1000+.016);
  assert.ok(first>last);
  assert.ok(w.samples.every(([l,r])=>Math.abs(l)<.99&&Math.abs(r)<.99));
  assert.ok(w.samples.some(([l,r])=>l!==r));
 }
 assert.ok(reduced.rms(0,.05)>.006);
 assert.deepEqual(editDiceAudio(source,'normal'),editDiceAudio(source,'normal'));
});
