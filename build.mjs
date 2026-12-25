import ts from 'typescript';
// Adapted RealTimeEngine: github.com/tbleckert/football-simulator @ 265cbb964ce3013edb0a15e7c67a9d36b8724250
function localBundle(){
 const dir='src/auction/local/';
 const modules=['vendor/Position','vendor/Player','vendor/RealTimeEngine','attributes','match','lab','pass-plan','pass-chain','players.v1','players.wc2026','market-review','beta'];
 const factories=modules.map(id=>{
  const code=ts.transpileModule(readFileSync(dir+id+'.mjs','utf8'),{fileName:'module.ts',compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  return JSON.stringify(id.split('/').pop()+'.mjs')+':(exports,require)=>{'+code+'\n}';
 });
 return '/* RealTimeEngine by tbleckert\n'+readFileSync(dir+'vendor/LICENSE','utf8')+'*/\nconst localBall=(()=>{const modules={'+factories.join(',\n')+'},cache={};function load(path){const key=path.split("/").pop();if(!cache[key])modules[key](cache[key]={},load);return cache[key]}return load("beta.mjs")})();\n'+readFileSync('src/auction/local-ui.js','utf8');
}
import {packModels} from './art/landmarks/pack.mjs';
import {editDiceAudio} from './art/dice-audio.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {MP_FAVICON,mpNavbar} from './dist/ui-chrome.js';
const sharedStyle=readFileSync('src/ui-chrome.css','utf8');
const sharedScript=readFileSync('dist/ui-chrome.js','utf8').replace(/^export /gm,'');
const sources=['ui-chrome','rules','board','pawns','engine','landmarks','isometric','presentation','storage','game-adapter','online','platform','ux','local'].map(n=>readFileSync(`dist/${n}.js`,'utf8').replace(/^import .*?;\r?\n/gm,'').replace(/^export \{ BOARD \};\r?\n/gm,'').replace(/^export /gm,''));
const modelViews=packModels();
const wavData=b=>'data:audio/wav;base64,'+b.toString('base64');
const diceRecording=readFileSync('assets/audio/dice-roll.wav');
const audioAssets=Object.fromEntries(['ui-click','purchase','rent','bid','lot-won','error','victory'].map(n=>[n,wavData(readFileSync('assets/audio/'+n+'.wav'))]));
for(const mode of ['normal','fast','reduced'])audioAssets['dice-roll-'+mode]=wavData(editDiceAudio(diceRecording,mode));
const masaPort=readFileSync('template.html','utf8').replace('__MP_FAVICON__',MP_FAVICON).replace('</style>',()=>readFileSync('src/platform.css','utf8')+sharedStyle+'</style>').replace('/* AUDIO_DATA */',()=>JSON.stringify(audioAssets)).replace('/* GAME_SCRIPT */',()=>sources.join('\n').replace('__PE_MODELS__',JSON.stringify(modelViews).replaceAll("'","\\u0027")));
writeFileSync('MasaPort.html',masaPort);
// Compatibility for existing offline bookmarks and links.
writeFileSync('Property-Empire.html',masaPort);

const auctionCore=readFileSync('src/auction/core.mjs','utf8').replace(/^export /gm,'');
const football=readFileSync('src/auction/football.mjs','utf8').replace(/^import .*?;\r?\n/gm,'').replace(/^export \{.*?\};\r?$/gm,'');
writeFileSync('Auction-Arena.html',readFileSync('src/auction/arena.html','utf8')

 .replace('__MP_FAVICON__',MP_FAVICON)
 .replace('/* MP_SHARED_STYLE */',()=>sharedStyle)
 .replace('/* MP_SHARED_SCRIPT */',()=>sharedScript)
 .replace('<!-- MP_ARENA_NAV -->',()=>mpNavbar({variant:'arena'}))
 .replace('/* LOCAL_BETA */',localBundle)
 .replace('/* AUCTION_CORE */',()=>auctionCore)
 .replace('/* FOOTBALL_MODEL */',()=>football)
 .replace('/* ONLINE_ARENA_CLIENT */',()=>readFileSync('src/auction/online-client.js','utf8')));

const tileScript=readFileSync('src/okey/core.mjs','utf8').replace(/^export /gm,'');
const tilesTemplate=readFileSync('src/okey/page.html','utf8')
 .replace('__MP_FAVICON__',MP_FAVICON)
 .replace('/* MP_SHARED_STYLE */',()=>sharedStyle)
 .replace('/* MP_SHARED_SCRIPT */',()=>sharedScript)
 .replace('/* OKEY_STYLE */',()=>readFileSync('src/okey/style.css','utf8'))
 .replace('/* OKEY_CORE */',()=>tileScript)
 .replace('/* OKEY_TABLE_STYLE */',()=>readFileSync('src/okey/table.css','utf8'))
 .replace('/* OKEY_RACK */',()=>readFileSync('src/okey/rack.mjs','utf8').replace(/^export /gm,''))
 .replace('/* OKEY_TABLE */',()=>readFileSync('src/okey/table.js','utf8'))
 .replace('/* OKEY_RENDER */',()=>readFileSync('src/okey/render-table.js','utf8'))
 .replace('/* OKEY_ONLINE_STYLE */',()=>readFileSync('src/okey/online.css','utf8'))
 .replace('/* OKEY_MENU_STYLE */',()=>readFileSync('src/okey/menu.css','utf8'))
 .replace('/* OKEY_MENU */',()=>readFileSync('src/okey/menu.js','utf8'))
 .replace('/* OKEY_ONLINE */',()=>readFileSync('src/okey/online-client.js','utf8')+'\nrender();startOnlineSession();')
 .replace('/* OKEY_APP */',()=>readFileSync('src/okey/app.js','utf8'));
for(const [file,variant] of [['Okey.html','okey'],['Japon-Okeyi.html','columns']]){
 writeFileSync(file,tilesTemplate.replace('<!-- MP_OKEY_NAV -->',()=>mpNavbar({variant})).replace('<script>','<script>globalThis.MP_TILE_VARIANT='+JSON.stringify(variant)+';'));
}