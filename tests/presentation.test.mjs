import {readyGame} from './ready-game.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {dispatch} from '../dist/engine.js';import {rollVisual,dicePose,diceScene} from '../dist/presentation.js';import {renderIsometric} from '../dist/isometric.js';
const make=()=>readyGame(['A1','B2'],'tr',true,()=>.999);const roll=(s,a,b)=>{let q=[(a-.5)/6,(b-.5)/6];return dispatch(s,{type:'roll',actor:s.active},()=>q.shift()??.5)};
test('normal hareket ve başlangıç geçişi',()=>{let s=make();s.players[0].pos=38;s.deck=[0];let n=roll(s,1,3);assert.deepEqual(rollVisual(s,n,[1,3]),{actor:0,dice:[1,3],path:[39,0,1,2],jumpTo:null});assert.equal(s.players[0].pos,38)});
test('gözaltı: üç çift zar doğrudan geçiş',()=>{let s=make();s.players[0].pos=39;s.doubles=2;let n=roll(s,3,3);assert.deepEqual(rollVisual(s,n,[3,3]),{actor:0,dice:[3,3],path:[],jumpTo:10})});
test('gözaltı: başarısız çift zar hareket etmez',()=>{let s=make();s.players[0].pos=10;s.players[0].jailed=true;let n=roll(s,1,2);assert.deepEqual(rollVisual(s,n,[1,2]).path,[]);assert.equal(rollVisual(s,n,[1,2]).jumpTo,null)});
test('olay kartı hedefe sıçrama',()=>{let s=make();s.deck=[9];let n=roll(s,1,1);assert.deepEqual(rollVisual(s,n,[1,1]).path,[1,2]);assert.equal(rollVisual(s,n,[1,1]).jumpTo,0)});
test('üçüncü gözaltı denemesi borç bekler',()=>{let s=make();s.players[0].pos=10;s.players[0].jailed=true;s.players[0].attempts=2;s.players[0].cash=20;let n=roll(s,1,2);assert.deepEqual(rollVisual(s,n,[1,2]).path,[]);assert.equal(rollVisual(s,n,[1,2]).jumpTo,null)});
test('izometrik 40 kare, piyon ve gerçek bina seviyesi',()=>{let s=make();s.assets[1]={owner:0,level:1,mortgaged:false};s.assets[3]={owner:0,level:5,mortgaged:false};let html=renderIsometric(s,0);assert.equal((html.match(/data-tile=/g)||[]).length,40);assert.equal((html.match(/data-pawn=/g)||[]).length,2);assert.equal((html.match(/class="mini-building"/g)||[]).length,2)});
test('both map editions have one centered title, no decorative buildings, and retain actual upgrades',()=>{
 const tr=readyGame(['A1','B2'],'tr',true,()=>.999),world=readyGame(['A1','B2'],'world',true,()=>.999),before=JSON.stringify(tr);
 const title=html=>html.match(/<text class="board-title"[^>]*>PROPERTY EMPIRE<\/text>/)?.[0];
 for(const s of [tr,world]){const html=renderIsometric(s,0);assert.doesNotMatch(html,/edition-landmark/);assert.equal((html.match(/data-tile=/g)||[]).length,40);assert.match(title(html)||'',/x="520" y="335"/);assert.match(title(html)||'',/font-size="50"/);assert.match(html,/class="dice-stage"/);}
 assert.equal(JSON.stringify(tr),before);const original=title(renderIsometric(tr,0));tr.assets[3]={owner:0,level:5,mortgaged:false};const developed=renderIsometric(tr,0);assert.equal(title(developed),original);assert.match(developed,/class="mini-building"|data-model=/);
});

test('printed tiles and realistic surface wear remain deterministic, noninteractive and perspective-aligned',()=>{
 const s=make(),before=JSON.stringify(s);const a=renderIsometric(s,0),b=renderIsometric(s,0);assert.equal(a,b);assert.equal(JSON.stringify(s),before);
 assert.equal((a.match(/class="iso-print"/g)||[]).length,40);assert.match(a,/matrix\(0\.88 0\.5 -0\.88 0\.5/);assert.match(a,/matrix\(0\.88 -0\.5 0\.88 0\.5/);
 assert.match(a,/class="surface-wear"[^>]*pointer-events="none"/);assert.match(a,/clip-path="url\(#feltClip\)"/);assert.match(a,/class="surface-scratch"/);assert.match(a,/class="surface-dust"/);
 s.assets[1]={owner:0,level:2,mortgaged:false};assert.match(renderIsometric(s,0),/class="building-shadow"/);assert.equal((a.match(/data-tile=/g)||[]).length,40);
});

test('dice bounce off the surface with decreasing heights and settle on the authoritative face',()=>{
 for(const mode of ['iso','flat'])for(let n=1;n<=6;n++)for(const i of [0,1]){
  let first=dicePose(n,i,0,mode),contact=dicePose(n,i,.30,mode),peak=dicePose(n,i,.425,mode),second=dicePose(n,i,.55,mode),next=dicePose(n,i,.635,mode),end=dicePose(n,i,1,mode);
  assert.ok(first.air>peak.air&&peak.air>next.air&&next.air>0);assert.ok(contact.air<1e-8&&second.air<1e-8);assert.equal(end.air,0);assert.equal(end.top,n);assert.ok(end.faces.some(f=>f.value===n));
  for(let t=0;t<=100;t++){const p=dicePose(n,i,t/100,mode);assert.ok(p.minZ>=-1e-7);assert.ok(Math.abs(p.minZ-p.air)<1e-6);assert.ok(p.faces.length>0&&p.faces.length<=3);assert.ok(p.faces.every(f=>f.points.every(([x,y])=>Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&x<=270&&y>=(mode==='iso'?-24:20)&&y<=(mode==='iso'?94:114))))}
 }
 const a=diceScene([2,5],1,'iso');assert.equal(a,diceScene([2,5],1,'iso'));assert.match(a,/class="dice-scene"/);assert.equal((a.match(/class="dice-contact-shadow"/g)||[]).length,2);assert.equal((a.match(/data-top-face=/g)||[]).length,2);assert.match(a,/data-top-face="2"/);assert.match(a,/data-top-face="5"/);assert.notEqual(a,diceScene([2,5],.425,'iso'));
});

test('pawn steps lift from the ground, ease along the route and settle without drifting',async()=>{
 const {pawnMotionPose}=await import('../dist/presentation.js');
 for(const special of [false,true]){
  const a=pawnMotionPose(0,special,1),b=pawnMotionPose(.5,special,1),c=pawnMotionPose(1,special,1);
  assert.equal(a.travel,0);assert.equal(c.travel,1);assert.equal(a.lift,0);assert.equal(c.lift,0);assert.equal(c.tilt,0);
  assert.ok(b.lift>0);assert.ok(b.shadowOpacity<a.shadowOpacity);assert.ok(b.shadowScale>a.shadowScale);
  let prev=0;for(let i=0;i<=100;i++){const p=pawnMotionPose(i/100,special,1);assert.ok(p.travel>=prev&&p.travel<=1);assert.ok(p.lift>=0&&Number.isFinite(p.tilt));prev=p.travel;}
 }
 assert.ok(pawnMotionPose(.5,true,1).lift>pawnMotionPose(.5,false,1).lift);
 assert.ok(pawnMotionPose(.25,false,1).tilt*pawnMotionPose(.25,false,-1).tilt<0);
});

test('turn action dock offers only the current seat actions, never property-card actions',async()=>{
 const {turnDockPlan}=await import('../dist/presentation.js');
 const {events,createGame}=await import('../dist/engine.js');
 let s=createGame(['Ada','Can'],'tr',false),active=s.active;
 assert.equal(turnDockPlan(s).main.type,'startRoll');
 assert.equal(turnDockPlan(s,1-active).main,undefined);
 s=make();active=s.active;s.phase='roll';assert.equal(turnDockPlan(s).main.type,'roll');
 s.players[active].jailed=true;s.economy={choice:null,jailOwner:active,pool:0,effects:[]};
 const jail=turnDockPlan(s,active);assert.equal(jail.main.type,'roll');assert.equal(jail.left[0].type,'payJail');assert.equal(jail.right[0].type,'useCard');
 assert.equal(turnDockPlan(s,active,true).main,undefined);
 s.phase='manage';s.assets[1].owner=active;
 const manage=turnDockPlan(s,active,false,true);assert.equal(manage.main.type,'end');assert.equal(manage.left[0].type,'show-properties');assert.equal(manage.right[0].type,'manage-trade');
 s.extra=true;assert.match(turnDockPlan(s).main.label,/Ek zar/);
 s.phase='buy';assert.equal(turnDockPlan(s).main,undefined);
 s.phase='choice';s.economy.choice={card:Number(Object.keys(events).find(k=>events[k].cash))};assert.equal(turnDockPlan(s).main.type,'chooseRent');assert.equal(turnDockPlan(s).left[0].type,'chooseCash');
 s.phase='auction';s.auction={tile:1,bid:10,leader:active,passed:[],next:1-active};
 assert.equal(turnDockPlan(s,active).main,undefined);
 const bid=turnDockPlan(s,1-active);assert.equal(bid.main.type,'bid');assert.equal(bid.right[0].type,'pass');assert.equal(bid.auction.min,11);
 s.phase='debt';s.debt={amount:99999,creditor:null,resume:'manage'};assert.equal(turnDockPlan(s,active).main.type,'bankrupt');
 s.phase='finished';assert.equal(turnDockPlan(s).main.type,'home');assert.equal(turnDockPlan(s,active).left[0].type,'rematch');
});
