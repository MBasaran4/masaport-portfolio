import test from 'node:test';
import assert from 'node:assert/strict';
import * as b from '../src/auction/local/beta.mjs';

const names=n=>Array.from({length:n},(_,i)=>({name:`Club ${i}`}));
function complete(g,prefer='FV'){
 while(g.turn!==null){
  const legal=g.pool.filter(p=>b.legal(g,p));
  assert.ok(legal.length,`deadlock at ${g.n}`);
  const wanted=legal.filter(p=>p.pos===prefer).sort((a,b)=>a.cost-b.cost);
  assert.ok(b.pick(g,(wanted[0]||legal.sort((a,b)=>a.cost-b.cost)[0]).id));
 }
 return g.clubs;
}
test('market draft allows more than four forwards and reserves goalkeeper until last pick',()=>{
 const g=b.marketDraft(names(2),1200),clubs=complete(g);
 for(const c of clubs){assert.equal(c.squad.length,18);assert.ok(c.squad.filter(p=>p.pos==='FV').length>4);assert.ok(c.squad.some(p=>p.pos==='KL'));assert.ok(c.cash>=0)}
 assert.equal(new Set(clubs.flatMap(c=>c.squad.map(p=>p.id))).size,36);
});
test('tournament permits nonstandard squads and finishes even at safe minimum',()=>{
 for(const n of [4,6,8]){
  const g=b.tournamentDraft(names(n),b.tournamentMinimumBudget(n)),clubs=complete(g);
  for(const c of clubs){assert.equal(c.squad.length,18);assert.ok(c.squad.some(p=>p.pos==='KL'));assert.ok(c.cash>=0)}
  assert.equal(new Set(clubs.flatMap(c=>c.squad.map(p=>p.id))).size,n*18);
 }
 const g=b.tournamentDraft(names(4),1200),clubs=complete(g);
 assert.ok(clubs.some(c=>c.squad.filter(p=>p.pos==='FV').length>4));
});
test('unbalanced eighteen-player roster automatically fills XI and bench while keeper stays on pitch',()=>{
 const g=b.marketDraft(names(2),1200),keeper=g.pool.find(p=>p.pos==='KL');
 const squad=[keeper,...g.pool.filter(p=>p.pos==='FV').slice(0,17)];
 const c={name:'Unbalanced',squad,flexible:true};
 const plan=b.plan433(c);assert.equal(plan.slots.length,18);assert.equal(plan.slots[0],keeper);
 assert.equal(new Set(plan.slots.map(p=>p.id)).size,18);
 assert.ok(!b.swap433(plan,0,11));assert.ok(b.swap433(plan,1,9));
 const otherClub={name:'Other',flexible:true,squad:[g.pool.find(p=>p.pos==='KL'&&p!==keeper),...g.pool.filter(p=>p.pos==='FV'&&!squad.includes(p)).slice(0,17)]};
 const other=b.plan433(otherClub);
 assert.equal(b.play([c,otherClub],[{},{}],[plan,other]).frame.players.length,22);
});

test('contextual draft rating is the single best fit for the selected position and role',()=>{
 const p=b.marketDraft(names(2),650).pool.find(p=>p.pos==='FV');
 const profile=b.playerProfile(p),best=profile.roles[0];
 assert.deepEqual(b.draftContextFit(profile),best);
 for(const role of profile.roles){
  assert.deepEqual(b.draftContextFit(profile,role.position,role.key),role);
 }
 assert.equal(b.draftContextFit(profile,'GK'),null);
});
test('draft lineup preview identifies missing positions without inventing squad players',()=>{
 const g=b.marketDraft(names(2),650);
 const c={name:'Preview',squad:g.pool.filter(p=>p.pos==='FV').slice(0,5)};
 const preview=b.draftPreview(c);
 assert.equal(preview.slots.length,11);
 assert.ok(preview.needsKeeper);
 assert.equal(preview.slots[0].player,null);
 const ids=preview.slots.filter(s=>s.player).map(s=>s.player.id);
 assert.equal(ids.length,new Set(ids).size);
 assert.ok(ids.every(id=>c.squad.some(p=>p.id===id)));
 assert.ok(preview.missing.length);
});

test('draft history restores the exact snake selection order from shared squads after reconnect',()=>{
 for(const n of [2,4,6,8]){
  const g=n===2?b.marketDraft(names(n),650):b.tournamentDraft(names(n),650),expected=[];
  assert.deepEqual(b.draftHistory(g),[]);
  for(let i=0;i<n*2+1;i++){
   const seat=g.turn,player=g.pool.find(p=>b.legal(g,p));
   assert.ok(b.pick(g,player.id));expected.push({pick:i+1,seat,playerId:player.id});
  }
  const view=JSON.parse(JSON.stringify({n:g.n,clubs:g.clubs}));
  assert.deepEqual(b.draftHistory(view).map(({pick,seat,player})=>({pick,seat,playerId:player.id})),expected);
 }
});

test('draft columns sort displayed values in both directions without changing pool order',()=>{
 const rows=[
  {player:{id:1,name:'Zeki',cost:30},score:88,country:'TUR',compared:false,available:true},
  {player:{id:2,name:'Arda',cost:75},score:92,country:'TUR',compared:true,available:false},
  {player:{id:3,name:'Lionel',cost:40},score:99,country:'ARG',compared:false,available:true},
 ];
 const original=rows.map(r=>r.player.id);
 for(const [key,direction,expected] of [
  ['name','asc',[2,3,1]],['country','asc',[3,2,1]],['rating','desc',[3,2,1]],['market','asc',[1,3,2]],['compare','desc',[2,1,3]],['select','desc',[1,3,2]],['value','desc',[1,3,2]],['pool','asc',[1,2,3]]
 ]){
  const a=b.sortDraftRows(rows,key,direction).map(r=>r.player.id),other=direction==='asc'?'desc':'asc';
  assert.deepEqual(a,expected,key);
  assert.deepEqual(b.sortDraftRows(rows,key,other).map(r=>r.player.id),[...expected].reverse(),key);
  assert.equal(b.nextDraftSort({key,direction},key).direction,other);
 }
 assert.deepEqual(rows.map(r=>r.player.id),original);
 assert.deepEqual(b.nextDraftSort({key:'rating',direction:'asc'},'market'),{key:'market',direction:'asc'});
 assert.deepEqual(b.nextDraftSort({key:'market',direction:'desc'},'rating'),{key:'rating',direction:'desc'});
});
