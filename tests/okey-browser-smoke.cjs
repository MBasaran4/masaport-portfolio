const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {once}=require('node:events');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const {createService}=await import('../server.mjs');
 const server=createService();server.listen(0,'127.0.0.1');await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port;
 let ws;
 try{
  const portfile=path.join(process.argv[2],'DevToolsActivePort');let tab;
  for(let i=0;i<60&&!tab;i++){try{
   const port=fs.readFileSync(portfile,'utf8').split(/\r?\n/)[0];tab=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page');
  }catch{}if(!tab)await sleep(100)}
  ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej});
  const faults=[],pending=new Map();let seq=0;
  ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.method==='Runtime.exceptionThrown')faults.push(m.params.exceptionDetails.text);const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p[1](m.error):p[0](m.result)}};
  const call=(method,params={})=>new Promise((res,rej)=>{const id=++seq;pending.set(id,[res,rej]);ws.send(JSON.stringify({id,method,params}))});
  async function js(expression){const r=await call('Runtime.evaluate',{expression,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value}
  async function wait(expr){for(let i=0;i<40;i++){if(await js(expr))return;await sleep(100)}throw Error('Timeout: '+expr)}
  const click=s=>js('document.querySelector('+JSON.stringify(s)+').click()');
  async function capture(name){
   const f=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
   fs.writeFileSync(path.join(process.argv[2],name+'.png'),Buffer.from(f.data,'base64'));
  }
  async function point(number){return js('(()=>{const e=document.querySelectorAll("[data-slot]")['+number+'];const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()')}
  const at=number=>js('document.querySelectorAll("[data-slot]")['+number+'].firstElementChild?.dataset.tile || null');
  async function dragRack(src,dst,touch=false){
   await js('document.querySelector(".ok-rack-wood").scrollIntoView({block:"center"})');
   const a=await point(src),b=await point(dst);
   if(touch){
    await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a]});
    await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:(a.x+b.x)/2,y:(a.y+b.y)/2}]});
    await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[b]});
    await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   }else{
    await call('Input.dispatchMouseEvent',{type:'mousePressed',x:a.x,y:a.y,button:'left',buttons:1,clickCount:1});
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:(a.x+b.x)/2,y:(a.y+b.y)/2,buttons:1});
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:b.x,y:b.y,buttons:1});
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:b.x,y:b.y,button:'left',buttons:0,clickCount:1});
   }
  }
  const start=()=>js('document.querySelector("#ok-start").requestSubmit()');
  const visit=async p=>{await call('Page.navigate',{url:base+p});await sleep(350)};
  await call('Page.enable');await call('Runtime.enable');
  await call('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await call('Page.addScriptToEvaluateOnNewDocument',{source:'{let seed=137;Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)}'});
  await visit('/');
  await wait('Array.from(document.links).some(a=>a.pathname==="/Okey.html")');
  await click('a[href="./Okey.html"]');await wait('document.querySelector("h1")?.textContent==="101 Okey"');await start();
  assert.equal(await js('document.querySelectorAll(".ok-rack [data-tile]").length'),22);
  assert.equal(await js('document.querySelector(".ok-seat-south").dataset.seat'),'0');
  assert.equal(await js('document.querySelectorAll(".ok-away-rack").length'),3);
  assert.equal(await js('document.querySelectorAll(".ok-away-rack .ok-tile.ok-back").length'),63);
  assert.equal(await js('document.querySelectorAll(".ok-away-rack [data-tile]").length'),0);
  assert.ok(await js('getComputedStyle(document.querySelector(".ok-seat-east .ok-away-rack")).gridAutoFlow==="column"'));
  assert.equal(await js('document.querySelector(".ok-seat-north .ok-away-rack").children.length'),22);
  assert.equal(await js('document.querySelectorAll(".ok-rack-slot").length'),30);
  const one=await at(0),two=await at(1);
  await dragRack(0,27);
  assert.equal(await at(0),null);assert.equal(await at(27),one);
  assert.equal(await js('document.querySelectorAll("[data-tile][aria-pressed=true]").length'),0);
  await dragRack(27,1);assert.equal(await at(27),two);assert.equal(await at(1),one);
  await js('document.querySelectorAll("[data-slot]")[1].firstElementChild.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowDown",altKey:true,bubbles:true}))');
  assert.equal(await at(16),one);
  await capture('101-desktop');
  await click('.ok-rack [data-tile]');await click('[data-do="discard"]');
  await wait('!document.querySelector("[data-do=draw]")?.disabled || !!document.querySelector(".ok-result")');
  assert.equal(await js('document.querySelectorAll(".ok-rack [data-tile]").length'),21);
  if(await js('!document.querySelector(".ok-result")')){
   await click('[data-do="draw"]');assert.equal(await js('document.querySelectorAll(".ok-rack [data-tile]").length'),22);assert.equal(await at(16),one);
  }
  await click('#okey-settings-button');assert.equal(await js('document.querySelector("#ok-settings").open'),true);
  await js('document.querySelector("#ok-settings").close()');
  await click('#masaPortHome');await wait('!!document.querySelector(".mp-confirm[open]")');await js('document.querySelector(".mp-confirm").close()');
  await visit('/');await click('a[href="./Japon-Okeyi.html"]');await wait('document.querySelector("h1")?.textContent==="Japon Okeyi"');
  await start();assert.equal(await js('document.querySelectorAll("[data-col]").length'),6);
  assert.equal(await js('document.querySelectorAll("[data-col] .ok-back").length'),24);
  await click('[data-col]:not(:disabled)');
  assert.equal(await js('document.querySelectorAll("[data-col] .ok-back").length'),23);
  assert.ok(await js('document.querySelector(".ok-seat-north .ok-mini-board")'));
  await capture('japon-desktop');
  // Drive the actual interface until the result, without reading private engine state.
  for(let i=0;i<450;i++){
   const done=await js('(()=>{if(document.querySelector(".ok-result"))return true;(document.querySelector("[data-col]:not(:disabled)")||document.querySelector("[data-do=pass]:not(:disabled)")).click();return false})()');
   if(done)break;
  }
  assert.ok(await js('!!document.querySelector(".ok-result")'));
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await visit('/Okey.html');await start();
  const mobileStone=await at(0);await dragRack(0,28,true);assert.equal(await at(28),mobileStone);
  await capture('101-mobile');
  for(const url of ['/Okey.html','/Japon-Okeyi.html']){
   await visit(url);await start();assert.ok(await js('document.documentElement.scrollWidth<=innerWidth'));
  }
  assert.deepEqual(faults,[]);
  console.log('OK: both tables, mouse move/swap, keyboard move, touch drag, rack stability after draw, 101 bots, completed column hand, 1440px/390px');
  call('Browser.close').catch(()=>{});
 }finally{ws?.close();await server.shutdown()}
})().catch(err=>{console.error(err);process.exitCode=1});