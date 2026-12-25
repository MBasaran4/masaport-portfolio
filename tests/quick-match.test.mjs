import test from 'node:test';
import assert from 'node:assert/strict';
import {create,open,pass,fill,COACH} from '../src/auction/football.mjs';
import * as beta from '../src/auction/local/beta.mjs';
import {createQuickTactical,applyTactical,advanceTactical,tacticalView} from '../src/auction/tactical-online.mjs';
function clubs(){const g=create(()=>.42,'mixed',['A','B']);while(open(g)){while(g.lot)pass(g)}fill(g);g.clubs[0].coach=0;g.clubs[1].coach=1;return g.clubs;}
test('quick match shares deterministic local and authoritative online engine, ledgers and goal history',()=>{
 const teams=clubs(),local=beta.play(teams,teams.map(c=>beta.quickCoachTactics(COACH[c.coach].key))),p=beta.watchPlayback(local,local.rules),stats=beta.createWatchStats(),tracker=beta.createGoalTracker(),ledger=beta.createMatchLedger(null,local.frame,teams),history=[];
 const remote=createQuickTactical(teams,COACH);let clock=remote.match.lastTick;applyTactical(remote,0,'rate11','60');assert.equal(p.shout('away','press'),true);applyTactical(remote,1,'shout11','press');assert.throws(()=>applyTactical(remote,0,'tactics11',{tempo:30}));
 while(p.frame.period!=='ended'){const prev=p.frame,frame=p.step(),goals=tracker.record(frame);history.push(...goals);stats.record(prev,frame);ledger.record(prev,frame,goals)}
 let n=0;while(remote.phase==='match'){clock+=300;advanceTactical(remote,true,clock,.01);assert.ok(++n<1000)}
 const view=tacticalView(remote,0).match;assert.deepEqual(view.frame.score,p.frame.score);assert.deepEqual(view.stats,stats.view());assert.deepEqual(view.ledger,ledger.view());assert.deepEqual(view.goalHistory.map(({seq,...g})=>g),history);assert.equal(view.rules.players,5);assert.ok(view.ledger.home.starters.every(p=>p.rating!==null));assert.equal(view.ledger.home.bench.length,0);
 if(p.frame.score.home===p.frame.score.away)assert.deepEqual(view.shootout,beta.quickShootout(teams,local.seed));else assert.equal(view.shootout,null);
});
test('quick shootout preserves three kicks per side followed by sudden death and a deterministic winner',()=>{
 const teams=clubs();for(const seed of [1,2,3,4,5,6,7,8]){const s=beta.quickShootout(teams,seed);assert.deepEqual(s,beta.quickShootout(teams,seed));assert.ok(s.kicks.length>=6&&s.kicks.length%2===0);assert.equal(s.kicks.filter(k=>k.side==='home'&&k.goal).length,s.score[0]);assert.equal(s.kicks.filter(k=>k.side==='away'&&k.goal).length,s.score[1]);assert.notEqual(s.score[0],s.score[1]);assert.equal(s.winner,s.score[0]>s.score[1]?0:1);}
});
