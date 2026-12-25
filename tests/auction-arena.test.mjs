import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {placeOpenBid} from '../src/auction/core.mjs';
import {createService} from '../server.mjs';

test('Open bids accept a fictional hero without football-specific data',()=>{
 const lot={card:{name:'Kahraman'},price:0,turn:0};
 assert.deepEqual(placeOpenBid(lot,0,10,12),{price:10,leader:0});
 assert.equal(lot.price,0);
 const raised={...lot,price:10,turn:1};
 assert.deepEqual(placeOpenBid(raised,2,10,12),{price:12,leader:1});
 for(const n of [0,3,6,1.5])assert.equal(placeOpenBid(raised,n,10,12),null);
});

test('MasaPort serves Arena hub and keeps the Property Empire entry point',async()=>{
 const service=createService();service.listen(0,'127.0.0.1');await once(service,'listening');
 const origin='http://127.0.0.1:'+service.address().port;
 try{
  const home=await fetch(origin+'/');assert.equal(home.status,200);assert.ok((await home.text()).includes("./Auction-Arena.html"));
  const page=await fetch(origin+'/Auction-Arena.html');assert.equal(page.status,200);assert.ok(page.headers.get('content-type').startsWith('text/html'));
  const text=await page.text();for(const expected of ['Futbol Edition','function placeOpenBid','href="./MasaPort.html"'])assert.ok(text.includes(expected));
  assert.ok(!/yerel prototip|prototipe özeldir/i.test(text));
  assert.ok(text.includes('chosenTheme')&&text.includes('chosenMode'));
  assert.equal((await fetch(origin+'/health')).status,200);
  const current=await fetch(origin+'/MasaPort.html');const legacy=await fetch(origin+'/Property-Empire.html?room=ABCD');
  assert.equal(current.status,200);assert.equal(legacy.status,200);
  const currentText=await current.text();assert.ok(currentText.includes('<title>MasaPort · Oyun Merkezi</title>'));assert.equal(await legacy.text(),currentText);
  assert.equal((await fetch(origin+'/src/auction/arena.html')).status,404);
 }finally{await service.shutdown();}
});
