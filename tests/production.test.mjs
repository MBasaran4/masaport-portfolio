import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {WebSocket} from 'ws';
import {createService} from '../server.mjs';

const options={timeout:12000};
async function boot(t,render=false,port=0){
 process.env.NODE_ENV='production';
 process.env.RENDER=String(render);
 process.env.RENDER_EXTERNAL_URL='https://game.onrender.com';
 const app=createService();
 app.listen(port,'127.0.0.1');await once(app,'listening');
 t.after(()=>app.shutdown());
 const local='127.0.0.1:'+app.address().port;
 const origin=render?process.env.RENDER_EXTERNAL_URL:'http://'+local;
 async function open(headers={},from=origin){
  const ws=new WebSocket('ws://'+local+'/ws',{origin:from,headers:{Host:new URL(origin).host,...headers}});
  await once(ws,'open');
  return ws;
 }
 return {app,open,url:'http://'+local};
}
async function request(ws,data){
 const msg=once(ws,'message');
 ws.send(JSON.stringify(data));
 return JSON.parse((await msg)[0]);
}
const create={type:'create',name:'Ada',map:'tr',market:true,resumable:true};
test('Render yapılandırması, LTS ve gerçek node server.mjs başlangıcı',options,async t=>{
 const config=readFileSync('render.example.yaml','utf8');
 const version=readFileSync('.node-version','utf8').trim();
 for(const field of ["autoDeployTrigger: 'off'",'plan: free','numInstances: 1','startCommand: node server.mjs',
  'buildCommand: npm ci --include=dev && npm run build','healthCheckPath: /health',"value: '"+version+"'"])assert.ok(config.includes(field));
 const child=spawn(process.execPath,['server.mjs'],{windowsHide:true,env:{...process.env,PORT:'0',NODE_ENV:'production',RENDER:'false'}});
 t.after(()=>child.kill());
 const output=String((await once(child.stdout,'data'))[0]);
 assert.match(output,/^MasaPort 0\.0\.0\.0 \d+\s*$/);
 const url='http://127.0.0.1:'+output.trim().split(' ').at(-1);
 assert.deepEqual(await (await fetch(url+'/health')).json(),{ok:true});
});
test('HTTP izin listesi, sağlık yanıtı ve sahte origin reddi',options,async t=>{
 const {open,url}=await boot(t);
 assert.equal((await fetch(url+'/health',{method:'HEAD'})).status,200);
 assert.equal((await fetch(url+'/?room=ABCD1234')).status,200);
 for(const path of ['/server.mjs','/.git/config','/.env','/src/local.ts','/package-lock.json','/docs/ONLINE-PLAN.md','/assets/','/health/private','/%2egit/HEAD']){
  const res=await fetch(url+path);assert.equal(res.status,404);assert.equal(await res.text(),'');
 }
 await assert.rejects(open({},'https://foreign.example'));
 await assert.rejects(open({},'null'));
});
test('Doğrudan bağlantıda istemcinin IP başlıkları dikkate alınmaz',options,async t=>{
 const {app,open}=await boot(t);
 for(let i=1;i<=3;i++){
  const ws=await open({'X-Forwarded-For':'203.0.113.'+i,'CF-Connecting-IP':'203.0.113.'+i});
  ws.close();await once(ws,'close');
 }
 assert.equal(app.resources().addresses,1);
});
test('Render modeli sabit origin denetler, sahte IP önekleri hız sınırını değiştirmez',options,async t=>{
 const {open,app}=await boot(t,true);
 await assert.rejects(open({Host:'evil.example'},'https://evil.example'));
 await assert.rejects(open({},'http://game.onrender.com'));
 const headers=i=>({'X-Forwarded-For':'198.51.100.'+i+', 203.0.113.9','X-Real-IP':'192.0.2.'+i});
 for(let i=1;i<=60;i++){
  const ws=await open(headers(i));ws.close();await once(ws,'close');
 }
 await assert.rejects(open(headers(61)));
 const other=await open({'X-Forwarded-For':'203.0.113.10'});
 assert.equal(app.resources().addresses,2);other.close();
});
test('Kontrollü kapanış, yeniden başlatma ve eski oturumun gizliliği',options,async t=>{
 const {app,open}=await boot(t);
 const port=app.address().port;
 const ws=await open();
 const session=await request(ws,create);
 assert.equal(session.type,'session');
 const closed=once(ws,'close'),stopped=once(app,'close');
 const done=app.shutdown();assert.equal(done,app.shutdown());
 assert.equal((await closed)[0],1012);
 await stopped;await done;
 assert.deepEqual(app.resources(),{rooms:0,sockets:0,addresses:0});
 const fresh=await boot(t,false,port);
 const client=await fresh.open();
 const error=await request(client,{...session,type:'resume'});
 assert.deepEqual(error,{type:'error',code:'SESSION'});
 client.close();
});
test('Oda sayısı sınırlandırılır ve ayrılan lobi serbest bırakılır',options,async t=>{
 const {open,app}=await boot(t);
 const sockets=[];
 for(let i=0;i<24;i++){
  const ws=await open();sockets.push(ws);
  assert.equal((await request(ws,{...create,resumable:false})).type,'lobby');
 }
 const extra=await open();
 assert.equal((await request(extra,create)).code,'CAPACITY');
 sockets[0].send('{"type":"leave"}');await once(sockets[0],'close');
 assert.equal(app.resources().rooms,23);
 assert.equal((await request(extra,create)).type,'session');
});
test('160 WebSocket sınırı ve kapanışta bağlantıların temizlenmesi',options,async t=>{
 const {app,open}=await boot(t,true);
 for(let i=0;i<160;i++)await open({'X-Forwarded-For':'203.0.113.'+(1+Math.floor(i/40))});
 assert.equal(app.resources().sockets,160);
 await assert.rejects(open({'X-Forwarded-For':'203.0.113.5'}));
 await app.shutdown();
 assert.equal(app.resources().sockets,0);
});

