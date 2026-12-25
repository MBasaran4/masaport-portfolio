import {spawn} from 'node:child_process';
import {mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {createService} from '../server.mjs';

const [viewportWidth,viewportHeight]=(process.env.QUICK_VIEWPORT||'1920x1080').split('x').map(Number);
const temp=realpathSync(tmpdir());
const profile=mkdtempSync(join(temp,'masaport-ui-'));
const chrome=spawn(process.env.PE_CHROMIUM||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
 ['--headless=new','--disable-gpu','--disable-extensions','--no-first-run','--remote-debugging-pipe','--user-data-dir='+profile,'about:blank'],
 {windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
const service=createService(Math.random,()=>performance.now(),.025);
let partial='',id=0;
const pending=new Map(),errors=[];
chrome.stdio[4].setEncoding('utf8');
chrome.stdio[4].on('data',part=>{
 partial+=part;let i;
 while((i=partial.indexOf('\0'))!==-1){
  const message=JSON.parse(partial.slice(0,i));partial=partial.slice(i+1);
  if(message.id&&pending.has(message.id)){
   const [resolve,reject]=pending.get(message.id);pending.delete(message.id);
   if(message.error)reject(Error(message.error.message));else resolve(message.result);
  }
  if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.exception?.description||message.params.exceptionDetails.text);
 }
});
function cdp(method,params={},sessionId){
 return new Promise((resolve,reject)=>{
  const mid=++id;const timeout=setTimeout(()=>{pending.delete(mid);reject(Error('Timeout '+method));},8000);
  pending.set(mid,[x=>{clearTimeout(timeout);resolve(x)},x=>{clearTimeout(timeout);reject(x)}]);
  chrome.stdio[3].write(JSON.stringify({id:mid,method,params,sessionId})+'\0');
 });
}
try{
 service.listen(0,'127.0.0.1');await once(service,'listening');
 const url='http://127.0.0.1:'+service.address().port;
 const {targetId}=await cdp('Target.createTarget',{url:'about:blank'});
 const {sessionId}=await cdp('Target.attachToTarget',{targetId,flatten:true});
 const send=(m,p)=>cdp(m,p,sessionId);
 await send('Runtime.enable');
 const evaluate=async expression=>{
  const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
  return r.result.value;
 };
 async function wait(q){for(let n=0;n<55;n++){if(await evaluate(q))return;await new Promise(r=>setTimeout(r,100));}throw Error('Not ready: '+q);}
 const has=s=>'Boolean(document.querySelector('+JSON.stringify(s)+'))';
 const js=s=>'document.querySelector('+JSON.stringify(s)+')';
 const click=s=>evaluate(js(s)+'.click()');
 const select=(s,v)=>evaluate(js(s)+'.value='+JSON.stringify(v));

 async function page(path,ready){await send('Page.navigate',{url:url+path});await wait('location.href==='+JSON.stringify(url+path)+' && '+has(ready));}

 await send('Emulation.setDeviceMetricsOverride',{width:viewportWidth,height:viewportHeight,deviceScaleFactor:1,mobile:false});
 const entry=()=>page('/Auction-Arena.html','#football');
 const layout="(()=>{const l=document.querySelector('.xi-roster-team[data-side=home]').getBoundingClientRect(),r=document.querySelector('.xi-roster-team[data-side=away]').getBoundingClientRect(),c=document.querySelector('.xi-watch-center').getBoundingClientRect();return l.right<=c.left&&r.left>=c.right&&document.documentElement.scrollWidth<=innerWidth})()";
 const verify=async ev=>{assert.ok(await ev(layout));assert.equal(await ev("document.querySelectorAll('.xi-roster-data tbody tr').length"),10);assert.equal(await ev("document.querySelectorAll('.xi-quick-coach b').length"),2);assert.ok(await ev("document.querySelectorAll('#matchTotals tbody tr').length>=10"));assert.ok(await ev("[...document.querySelectorAll('.xi-sub-control,.xi-match-tactical')].every(e=>getComputedStyle(e).display==='none')"));};
 await entry();await click('#football');await click('#advance');await wait(has('#pass'));
 await click('#openOffer');await click('#pass');await wait(has('#pass'));
 for(let i=0;i<40&&(await evaluate(has('#pass')));i++)await click('#pass');
 await wait(has('.coach-pool'));await click('.coach-pool button');await wait(has('#coachContinue'));await click('#coachContinue');await evaluate("document.querySelectorAll('.coach-pool button')[1].click()");
 await wait(has('#ready0'));await click('#ready0');await click('#ready1');await wait(has('.xi-quick'));await verify(evaluate);
 await click('#localPause');assert.ok(await evaluate("document.querySelector('#localPause').textContent.includes('Devam')"));
 await click('[data-side=home][data-shout=press]');await click('#localPause');await click('#localSkip');await wait("document.querySelector('#quickOutcome')?.hidden===false");
 assert.ok(await evaluate("[...document.querySelectorAll('.xi-rating')].every(e=>e.textContent!=='-')"));assert.equal(await evaluate("document.querySelectorAll('.xi-quick-performer strong').length"),2);assert.ok(await evaluate("document.querySelector('#localLog').textContent.includes('Teknik direktör')"));
 if(process.env.QUICK_SCREENSHOT){const shot=await send('Page.captureScreenshot',{format:'png'});writeFileSync(process.env.QUICK_SCREENSHOT,Buffer.from(shot.data,'base64'));}
 console.log('5v5 local: complete auction, both coaches, shared match centre, live roster/stats, shout and final result');
 await entry();await click('#football');await click('#pathCreate');await click('#netCreate');await wait(has('.room-code'));
 const code=await evaluate("document.querySelector('.room-code').textContent");const {browserContextId}=await cdp('Target.createBrowserContext');
 try{
  const {targetId:guest}=await cdp('Target.createTarget',{url:'about:blank',browserContextId});const {sessionId:guestSession}=await cdp('Target.attachToTarget',{targetId:guest,flatten:true});const guestSend=(m,p)=>cdp(m,p,guestSession);await guestSend('Runtime.enable');await guestSend('Emulation.setDeviceMetricsOverride',{width:viewportWidth,height:viewportHeight,deviceScaleFactor:1,mobile:false});
  const ge=async expression=>{const q=await guestSend('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(q.exceptionDetails)throw Error(q.exceptionDetails.text);return q.result.value};const gc=s=>ge(js(s)+'.click()');async function gw(q){for(let n=0;n<120;n++){if(await ge(q))return;await new Promise(r=>setTimeout(r,100))}throw Error('Guest timeout '+q)}
  await guestSend('Page.navigate',{url:url+'/Auction-Arena.html'});await gw(has('#football'));await gc('#football');await gc('#netOpenJoin');await gw(has('#arenaJoinCode'));await ge("(()=>{const e=document.querySelector('#arenaJoinCode');e.value="+JSON.stringify(code)+";e.dispatchEvent(new Event('input',{bubbles:true}))})()");await gc('#netJoin');await gw(has('.room-code'));await wait("document.querySelector('#netStart')?.disabled===false");await click('#netStart');
  for(let n=0;n<36;n++){
   await wait("online.state?.phase==='coach'||online.state?.phase==='bid'");if(await evaluate("online.state.phase==='coach'"))break;
   const rev=await evaluate('online.state.rev'),seat=await evaluate('online.state.g.lot.turn');if(seat===0)await click('#pass');else{await gw('online.state.rev==='+rev);await gc('#pass')}await wait('online.state.rev>'+rev);
  }
  await wait(has('.coach-pool'));await click('.coach-pool button');await gw("online.state?.staff?.turn===1&&document.querySelectorAll('.coach-pool button').length>1");await ge("document.querySelectorAll('.coach-pool button')[1].click()");
  await wait(has('#ready0'));await gw(has('#ready1'));await click('#ready0');await gc('#ready1');await wait(has('.xi-quick'));await gw(has('.xi-quick'));await verify(evaluate);await verify(ge);
  await click('#localPause');await wait("online.state.match.paused");await gw("online.state.match.paused");const t=await evaluate('online.state.match.frame.time');await guestSend('Page.reload',{});await gw(has('.xi-quick'));assert.equal(await ge('online.state.match.frame.time'),t);await verify(ge);
  await evaluate("(()=>{const e=document.querySelector('#localRate');e.value='60';e.dispatchEvent(new Event('change'))})()");await wait("online.state.match.rate==='60'");await click('#localPause');
  for(let n=0;n<300;n++){if(await evaluate("online.state.phase==='done'"))break;await new Promise(r=>setTimeout(r,100))}await wait("document.querySelector('#quickOutcome')?.hidden===false");await gw("document.querySelector('#quickOutcome')?.hidden===false");assert.equal(await evaluate("document.querySelector('#localScore').textContent"),await ge("document.querySelector('#localScore').textContent"));assert.equal(await evaluate("document.querySelector('#quickOutcome').textContent"),await ge("document.querySelector('#quickOutcome').textContent"));console.log('5v5 online: real two-browser auction and coaches, synchronized pitch, pause, refresh/rejoin and identical result');
 }finally{await cdp('Target.disposeBrowserContext',{browserContextId});}
 assert.deepEqual(errors,[]);
}finally{
 await service.shutdown();
 const exited=once(chrome,'exit');chrome.kill();await Promise.race([exited,new Promise(r=>setTimeout(r,1200))]);
 if(dirname(realpathSync(profile))===temp&&basename(profile).startsWith('masaport-ui-'))rmSync(profile,{recursive:true,force:true,maxRetries:2,retryDelay:150});
}
