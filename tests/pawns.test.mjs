import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {PAWN_MODELS,pawnArt,pawnFor,validPawn,pawnMesh,pawnMeshImage} from '../dist/pawns.js';
import {createGame,dispatch} from '../dist/engine.js';
import {encodeSave,parseSave} from '../dist/storage.js';
import {renderIsometric} from '../dist/isometric.js';
import {createService} from '../server.mjs';
test('eight distinct safe miniature models, selection preserved in local state and legacy saves',()=>{
 assert.equal(PAWN_MODELS.length,8);assert.equal(new Set(PAWN_MODELS.map(m=>m.id)).size,8);assert.equal(new Set(PAWN_MODELS.map(m=>pawnArt(m.id,0))).size,8);
 assert.ok(PAWN_MODELS.every(m=>validPawn(m.id)));assert.equal(validPawn('<svg>'),false);
 const choices=['car','rocket'];const s=createGame(['Ada','Can'],'tr',true,()=>.45,undefined,undefined,choices);
 assert.deepEqual(s.players.map(p=>p.pawn),choices);assert.deepEqual(parseSave(encodeSave(s)).state.players.map(p=>p.pawn),choices);
 const n=dispatch(s,{type:'startRoll',actor:0},()=>.5);assert.deepEqual(n.players.map(p=>p.pawn),choices);
 const html=renderIsometric(s,0);assert.match(html,/data-pawn="0"[^>]*data-pawn-model="car"/);assert.match(html,/data-pawn="1"[^>]*data-pawn-model="rocket"/);
 assert.throws(()=>createGame(['Ada','Can'],'tr',true,()=>.45,undefined,undefined,['car','invalid']));
 const old=structuredClone(s);delete old.players[0].pawn;assert.ok(validPawn(pawnFor(parseSave(encodeSave(old)).state.players[0])));old.players[0].pawn='bad';assert.throws(()=>parseSave(encodeSave(old)));
});
test('online lobby synchronizes chosen pawn to both clients and retains it after reconnect',async()=>{
 const server=createService();server.listen(0,'127.0.0.1');await once(server,'listening');const addr='127.0.0.1:'+server.address().port,clients=[];
 async function until(f){for(let i=0;i<500;i++){const v=f();if(v)return v;await sleep(10)}throw Error('pawn room timeout')}
 async function connect(msg){const ws=new WebSocket('ws://'+addr+'/ws',{origin:'http://'+addr}),c={ws,errors:[]};clients.push(c);ws.on('message',raw=>{const p=JSON.parse(raw);if(p.type==='lobby')c.lobby=p;if(p.type==='session')c.session=p;if(p.type==='snapshot')c.snapshot=p;if(p.type==='error')c.errors.push(p.code)});await once(ws,'open');ws.send(JSON.stringify(msg));return c}
 const send=(c,m)=>c.ws.send(JSON.stringify(m));let a,b;
 try{a=await connect({type:'create',name:'Ada',map:'tr',market:true,resumable:true});await until(()=>a.lobby);b=await connect({type:'join',name:'Can',code:a.lobby.code,resumable:true});await until(()=>b.lobby&&a.lobby.players.length===2);
  send(a,{type:'pawn',model:'car'});await until(()=>a.lobby.players[0].pawn==='car'&&b.lobby.players[0].pawn==='car');send(b,{type:'pawn',model:'rocket'});await until(()=>a.lobby.players[1].pawn==='rocket');
  send(b,{type:'pawn',model:'bad'});await until(()=>b.errors.includes('PAWN'));assert.equal(a.lobby.players[1].pawn,'rocket');
  send(b,{type:'ready',ready:true});await until(()=>a.lobby.players[1].ready);send(b,{type:'pawn',model:'boat'});await until(()=>a.lobby.players[1].pawn==='boat'&&!a.lobby.players[1].ready);
  send(a,{type:'ready',ready:true});send(b,{type:'ready',ready:true});await until(()=>a.lobby.players.every(p=>p.ready));send(a,{type:'start'});await until(()=>a.snapshot&&b.snapshot);assert.deepEqual(a.snapshot.state.players.map(p=>p.pawn),['car','boat']);assert.deepEqual(b.snapshot.state.players,a.snapshot.state.players);
  const ss=b.session;b.ws.close();await sleep(100);b=await connect({type:'resume',code:ss.code,token:ss.token});await until(()=>b.snapshot);assert.equal(b.snapshot.state.players[1].pawn,'boat');
 }finally{for(const c of clients)c.ws.terminate();await server.shutdown()}
});

test('all miniature models have genuine raised mesh geometry and both board camera projections',()=>{
 for(const {id} of PAWN_MODELS){const mesh=pawnMesh(id);assert.ok(mesh.length>50,id);assert.ok(mesh.flatMap(f=>f.vertices).every(v=>v.length===3&&v.every(Number.isFinite)&&v[2]>=0));assert.ok(Math.max(...mesh.flatMap(f=>f.vertices.map(v=>v[2])))>12,id);const iso=pawnMeshImage(id,0,'iso'),top=pawnMeshImage(id,0,'flat');assert.match(iso,/^data:image\/svg\+xml,/);assert.notEqual(iso,top);assert.notEqual(iso,pawnMeshImage(id,1,'iso'));assert.equal(iso,pawnMeshImage(id,0,'iso'));}
});

test('board miniatures rely on their model and player color instead of numbered badges',()=>{
 const s=createGame(['Ada','Can'],'tr',true,()=>.45,undefined,undefined,['car','boat']);
 const html=renderIsometric(s,0),pieces=[...html.matchAll(/<g class="pawn-model-art">([\s\S]*?)<\/g>/g)];
 assert.equal(pieces.length,2);
 for(const [,art] of pieces){assert.match(art,/class="pawn-render"/);assert.doesNotMatch(art,/<text\b|<circle cx="14"/);}
 const a=pawnMeshImage('car',0),b=pawnMeshImage('car',1);assert.notEqual(a,b);
});
