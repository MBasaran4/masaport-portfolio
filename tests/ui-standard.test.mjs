import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('the hub and both games render one shared navbar with an accessible home control', async () => {
 const {mpNavbar,mpGameIdentity,MP_FAVICON}=await import('../dist/ui-chrome.js');
 for (const variant of ['hub','property','arena']) {
  const html=mpNavbar({variant});
  assert.match(html,/class="mp-navbar"/);
  assert.match(html,/mp-navbar-brand.*mp-navbar-center.*mp-navbar-actions/s);
  assert.match(html,/class="mp-nav-home".*aria-label="MasaPort oyun merkezi"/);
  assert.match(html,variant==='arena'?/id="masaPortHome"/:/data-action="home"/);
  assert.match(html,/class="mp-nav-settings"/);
  assert.match(html,variant==='hub'?/Oyun Merkezi/:variant==='arena'?/Auction Arena/:/Property Empire/);
 }
 assert.notEqual(mpGameIdentity('property'),mpGameIdentity('arena'));
 assert.match(MP_FAVICON,/^data:image\/svg\+xml,/);
});

test('settings groups, save and cancel share the same dialog structure',async()=>{
 const {mpSettingsBody}=await import('../dist/ui-chrome.js');
 const markup=mpSettingsBody('Property Empire',[['Ses','<input id="volume">'],['Görüntü','<select></select>'],['Oynanış','<input>']]);
 assert.match(markup,/id="preferences-heading"/);
 assert.equal((markup.match(/<fieldset/g)||[]).length,3);
 assert.match(markup,/Vazgeç/);
 assert.match(markup,/Ayarları uygula/);
 assert.doesNotMatch(readFileSync(new URL('../src/local.ts',import.meta.url),'utf8'),/pref-motion/);
});

test('property cards share a local paper surface and noninteractive edge wear',()=>{
 const css=readFileSync(new URL('../src/platform.css',import.meta.url),'utf8');assert.match(css,/--deed-paper-grain:url\("data:image\/svg\+xml,/);assert.match(css,/--deed-paper-edges:url\("data:image\/svg\+xml,/);assert.match(css,/\.deed:not\(\.property-front\)::after[^}]*pointer-events:none/);assert.match(css,/\.my-properties article::after/);
});
