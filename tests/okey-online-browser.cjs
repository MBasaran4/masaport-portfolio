const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {once}=require('node:events');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const {createService}=await import('../server.mjs');
 const server=createService();server.listen(0,'127.0.0.1');await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port;
 const tabs=[];let endpoint;
 try{
  for(let i=0;i<60&&!endpoint;i++){
   try{const p=fs.readFileSync(path.join(process.argv[2],'DevToolsActivePort'),'utf8').split(/\r?\n/)[0];const u='http://127.0.0.1:'+p;if((await fetch(u+'/json/version')).ok)endpoint=u}catch{}
   if(!endpoint)await sleep(100);
  }
  async function page(route){
   const info=await(await fetch(endpoint+'/json/new?about:blank',{method:'PUT'})).json();
   const ws=new WebSocket(info.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
   const faults=[],pending=new Map();let count=0;
   ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.method==='Runtime.exceptionThrown')faults.push(m.params.exceptionDetails.text);const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p[1](m.error):p[0](m.result)}};
   const call=(method,params={})=>new Promise((res,rej)=>{const id=++count;pending.set(id,[res,rej]);ws.send(JSON.stringify({id,method,params}))});
   const js=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value};
   const exists=s=>'!!document.querySelector('+JSON.stringify(s)+')';
   const wait=async expression=>{for(let i=0;i<85;i++){if(await js(expression))return;await sleep(75)}throw Error('wait: '+expression+' '+(await js('document.body.innerText')).slice(0,650))};
   const click=async s=>{await wait(exists(s));await js('document.querySelector('+JSON.stringify(s)+').click()')};
   const form=async fields=>{const value=JSON.stringify(fields);await js('(()=>{const f=document.querySelector("#ok-online-form");for(const [k,v] of Object.entries('+value+'))f.elements[k].value=v;f.requestSubmit()})()')};
   await call('Runtime.enable');await call('Page.enable');
   await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
   await call('Page.navigate',{url:base+route});
   const tab={info,ws,call,click,js,wait,form,faults};tabs.push(tab);return tab;
  }
  async function game(route,n){
   const first=await page(route);
   await first.click('[data-do=net-create]');await first.form({player:'Ev sahibi',...(route.includes('Japon')?{n}: {})});
   await first.wait('!!document.querySelector("#ok-room-code")');
   const code=await first.js('document.querySelector("#ok-room-code").textContent');
   const group=[first];
   for(let i=1;i<n;i++){
    const p=await page(route);await p.click('[data-do=net-join]');
    await p.form({player:'Misafir '+i,code});
    await p.wait('!!document.querySelector("#ok-room-code")');group.push(p);
   }
   for(const p of group)await p.click('[data-do=net-ready]');
   await capture(first,n+'-player-lobby');
   await first.click('[data-do=net-start]:not(:disabled)');
   for(let i=0;i<n;i++){
    await group[i].wait('!!document.querySelector(".ok-online-status")');
    assert.equal(await group[i].js('document.querySelector(".ok-seat-south").dataset.seat'),String(i));
   }
   return group;
  }
  const capture=async(p,name)=>{
   const f=await p.call('Page.captureScreenshot',{format:'png'});
   fs.writeFileSync(path.join(process.argv[2],name+'.png'),Buffer.from(f.data,'base64'));
  };
  for(const route of ['/Okey.html','/Japon-Okeyi.html']){
   const p=await page(route);
   await p.wait('!!document.querySelector(".ok-entry-hero")');
   const tag=route.includes('Japon')?'japon':'101';await capture(p,tag+'-local');
   const tabs='[data-ok-entry-path]';
   assert.equal(await p.js('document.querySelectorAll('+JSON.stringify(tabs)+').length'),3);
   await p.click('[data-do=net-create]');
   assert.equal(await p.js('document.querySelector("[data-do=net-create]").getAttribute("aria-pressed")'),'true');
   assert.ok(await p.js('!!document.querySelector(".ok-entry-summary")'));
   if(route.includes('Japon')){
    await p.click('#ok-online-form [name=n][value="4"]');
    assert.match(await p.js('document.querySelector("#ok-entry-meta").textContent'),/4 oyuncu · 3 sütun/);
   }
   await capture(p,tag+'-create');
   await p.click('[data-do=net-join]');
   assert.deepEqual(await p.js('Array.from(document.querySelectorAll("#ok-online-form [name]")).map(e=>e.name)'),['player','code']);
   await capture(p,tag+'-join');
   await p.click('[data-do=net-local]');
   await p.wait('!!document.querySelector("#ok-start")');
   await p.call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
   assert.ok(await p.js('document.documentElement.scrollWidth<=innerWidth'));await capture(p,tag+'-mobile');
  }
  const table101=await game('/Okey.html',4);
  await table101[0].wait('document.querySelectorAll("[data-tile]").length===22');
  await table101[1].wait('document.querySelectorAll("[data-tile]").length===21');
  await table101[0].click('.ok-rack [data-tile]');
  await table101[0].click('[data-do=discard]:not(:disabled)');
  await table101[1].click('[data-do=draw]:not(:disabled)');
  await table101[1].wait('document.querySelectorAll("[data-tile]").length===22');
  await table101[1].click('.ok-rack [data-tile]');
  await table101[1].click('[data-do=discard]:not(:disabled)');
  await table101[2].wait('!document.querySelector("[data-do=draw]").disabled');
  const columns=await game('/Japon-Okeyi.html',2);
  const actor=await columns[0].js('!!document.querySelector("[data-col]:not(:disabled)")')?0:1;
  await columns[actor].click('[data-col]:not(:disabled)');
  for(const p of columns)await p.wait('document.querySelector(".ok-table-center").innerText.includes("1 yerleştirme")');
  const active=await columns[0].js('document.querySelector(".ok-center-stone .ok-tile").textContent');
  await columns[1].call('Page.reload');
  await columns[1].wait('!!document.querySelector(".ok-online-status")');
  assert.equal(await columns[1].js('document.querySelector(".ok-center-stone .ok-tile").textContent'),active);
  assert.equal(await columns[1].js('document.querySelector(".ok-seat-south").dataset.seat'),'1');
  for(const p of tabs)assert.deepEqual(p.faults,[]);
  console.log('OK: 4-tab online 101 room, turns/draw/discard; 2-tab Japon Okeyi same tile, reload restores seat');
 }finally{
  for(const tab of tabs){tab.ws.close();if(endpoint)await fetch(endpoint+'/json/close/'+tab.info.id).catch(()=>{})}
  await server.shutdown();
 }
})().catch(e=>{console.error(e);process.exitCode=1});