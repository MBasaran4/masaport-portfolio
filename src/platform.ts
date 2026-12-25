import {mpNavbar} from './ui-chrome.js';
import {RULES} from './rules.js';
import {coverArt} from './isometric.js';

export const catalog=[
 {key:'empire',name:'Property Empire',kind:'Strateji · Ekonomi',action:'local'},
 {key:'pisti',name:'Pişti',kind:'Kart oyunu'},
 {key:'okey',name:'101 Okey',kind:'Tek oyuncu · 3 bot',href:'./Okey.html'},
 {key:'columns',name:'Japon Okeyi',kind:'2–4 oyuncu · Sütun modu',href:'./Japon-Okeyi.html'},
 {key:'arena',name:'Auction Arena',kind:'Müzayede',href:'./Auction-Arena.html'}
] as const;
const glyphs:Record<string,string>={
 games:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 online:'M12 5v14M5 12h14M3 3h18v18H3z',join:'M14 4h6v16h-6M3 12h12m-5-5 5 5-5 5',
 rules:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
 settings:'M4 6h5m4 0h7M4 17h10m4 0h2M9 3h4v6H9zM14 14h4v6h-4z',
 user:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
 arrow:'M4 12h16m-7-7 7 7-7 7',back:'M20 12H4m7-7-7 7 7 7',
 group:'M12 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0M2 20a7 6 0 0 1 14 0M16 5q6 3 0 6m1 3q5 1 5 6',
 map:'M2 5l7-2 6 2 7-2v16l-7 2-6-2-7 2zM9 3v16m6-14v16',
 dice:'M4 4h16v16H4zM8 8h.1M12 12h.1M16 16h.1'
};
export const icon=(key:string)=>`<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${glyphs[key]}"/></svg>`;
function art(key:string){
 const ivory='#f4ebd6',gold='#d8b477';
 const face=(x:number,y:number,r:number,k:string,symbol:string,ink:string)=>`<g transform="translate(${x} ${y}) rotate(${r})"><rect x="-30" y="-42" width="60" height="87" rx="5" fill="#291319" opacity=".6"/><rect x="-30" y="-45" width="60" height="86" rx="5" fill="${ivory}"/><rect x="-26" y="-41" width="52" height="78" rx="3" stroke="${ink}" fill="none" opacity=".45"/><g fill="${ink}" font-family="Georgia" text-anchor="middle"><text x="-17" y="-24" font-size="16">${k}</text><text y="19" font-size="46">${symbol}</text></g></g>`;
 const pictures:Record<string,string>={
 empire:[-1,0,1].map((n,i)=>`<g transform="translate(${105+n*40} ${i===1?19:50})"><path d="M-19 10 5 0 19 7v76l-24 10-14-8Z" fill="#b58c51"/><path d="M-19 10 5 0 19 7 -5 17Z" fill="#f2d89d"/><path d="M-5 17 19 7v76l-24 10Z" fill="#785637"/>${Array.from({length:5},(_,j)=>`<path d="M-16 ${18+j*12}l9 4m5 1 18-8" stroke="#213a34" stroke-width="5"/>`).join('')}</g>`).join(''),
 pisti:face(77,80,-24,'A','♠','#202631')+face(111,67,-4,'J','♦','#983c40')+face(146,81,20,'A','♥','#983c40'),
 okey:`<g transform="rotate(-9 110 75)">${['#313946','#af3c34','#264971'].map((ink,i)=>`<g transform="translate(${39+i*48} 36)"><rect width="44" height="65" rx="5" fill="#b7a386"/><rect width="42" height="61" rx="5" fill="${ivory}"/><text x="21" y="37" fill="${ink}" font-family="Georgia" text-anchor="middle" font-weight="bold" font-size="34">7</text><circle cx="21" cy="49" r="4" fill="${ink}"/></g>`).join('')}<path d="M22 98H198v15H22z" fill="#99552e" stroke="#dc9d61" stroke-width="3"/></g>`,
 arena:`<ellipse cx="83" cy="108" rx="52" ry="10" fill="#835a39" stroke="${gold}" stroke-width="3"/><g transform="translate(86 55) rotate(-37)"><rect x="-6" width="13" height="104" rx="6" fill="#bf8b50" stroke="#f4d296" stroke-width="2"/><rect x="-40" y="-17" width="80" height="34" rx="5" fill="${gold}"/><path d="M-27-17v34M27-17v34" stroke="#725035" stroke-width="5"/><path d="M-43-20v40M43-20v40" stroke="#e4c184" stroke-width="9"/><path d="M-20-8h40" stroke="#ffe1ae" stroke-width="3"/></g>`
 };
 return `<svg class="mp-art" viewBox="0 0 220 128" aria-hidden="true"><g fill="none" stroke="${gold}" opacity=".24"><circle cx="110" cy="85" r="79"/><circle cx="110" cy="85" r="70"/><path d="M0 90H220M110 0v120"/></g>${pictures[key==='columns'?'okey':key]}</svg>`;
}
export function hub(){
 return `${mpNavbar({variant:'hub',guestIcon:icon('user')})}<div class="mp-hub"><main>
 <h1>Masa hazır. <em>Sıra sende.</em></h1>
 <section class="mp-feature"><div class="mp-copy"><p class="eyebrow">ÖNE ÇIKAN OYUN</p><h2>Property Empire</h2>
 <p>Şehri keşfet, mülklerini geliştir ve masanın en güçlü portföyünü kur.</p>
 <div class="mp-meta">${icon('group')} 2–6 oyuncu ${icon('map')} 2 harita ${icon('dice')} 4 mod</div>
 <div class="mp-feature-actions"><button class="primary" data-action="local">Oyuna başla ${icon('arrow')}</button>
 <button data-action="rules">${icon('rules')} Kurallar</button></div></div>${coverArt()}</section>
 ${[true,false].map(active=>`<h2 class="mp-section" ${active?'id="games"':''}>${active?"Oyunlar":"Yakında"}</h2><div class="mp-cards ${active?"available":"upcoming"}">
 ${catalog.filter(item=>("action" in item||"href" in item)===active).map(item=>{
  const play='action' in item||'href' in item,tag='href' in item?'a':play?'button':'article';
  return `<${tag} class="mp-card ${item.key}" ${'href' in item?'href="'+item.href+'"':'action' in item?'data-action="'+item.action+'"':''}><div>${art(item.key)}<span>${play?'Oynanabilir':'Planlandı'}</span></div><strong>${item.name}${play?icon('arrow'):''}</strong><small>${item.kind}</small></${tag}>`;
 }).join('')}</div>`).join('')}</main></div>`;
}
export function shell(content:string){
 return `${mpNavbar({variant:'property'})}<div class="mp-shell"><main class="mp-room"><div class="mp-intro"><p class="eyebrow">MASAPORT　/　STRATEJİ</p><h1>Property Empire</h1><p>2–6 oyuncu · Türkiye ve Dünya</p>${coverArt()}</div><section class="setup-controls">${content}</section></main></div>`;
}
export const ruleSheet=`<dialog class="trade-dialog mp-rules"><div class="dialog-heading"><h2>Property Empire</h2><form method="dialog"><button type="button" data-action="close-rules" aria-label="Kapat">✕</button></form></div>
 <h3>Başlangıç</h3><p>Her oyuncu ${RULES.startingCash.toLocaleString('tr-TR')} krediyle başlar. Başlangıç zarlarını sırayla atın. En yüksek toplam ilk sırayı alır. Eşit atanlar tekrar atar.</p>
 <h3>Mülkler ve gelir</h3><p>Başlangıçtan geçince ${RULES.startIncome} kredi alırsın. Sahipsiz mülkleri satın alabilir veya kurallara göre müzayedeye bırakabilirsin. Rakibinin ipoteksiz mülküne geldiğinde kira ödersin.</p>
 <h3>Gelişim ve ticaret</h3><p>Standart oyunda bir renk grubunu tamamlayıp dengeli inşa et. Mülk, nakit ve hapis çıkış kartı takas edebilirsin. Borçta takas nakit açığını azaltmalı. Bina satabilir veya ipotek yapabilirsin.</p>
 <h3>Oyun sonu</h3><p>Ödeme kapasiten yetersizse iflas ilan edebilirsin. Son kalan oyuncu kazanır. Süre veya tur sınırı varsa tamamlanan son döngüde en yüksek net varlık kazanır. Eşitlikte zafer paylaşılır.</p>
 <p>Classic+ geçici kira olayları ve seçim kartları ekler. Hızlı Oyun 45 dakikalık Classic kurallarıyla oynanır.</p></dialog>`;
