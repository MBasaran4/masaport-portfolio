const MP_MARK = '<path d="M3 26V6l13 13L29 6v20M9 26v-7l7 7 7-7v7"/>';
export const MP_FAVICON='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#10151b"/><g transform="translate(3 3) scale(.81)" fill="none" stroke="#d8b477" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.4">'+MP_MARK+'</g></svg>');
type MpSection = 'hub'|'property'|'arena'|'okey'|'columns';
const mpIdentities={
 hub:['Oyun Merkezi','<rect x="7" y="7" width="18" height="18" rx="4"/><path d="M12 12h.01M16 16h.01M20 20h.01"/>'],
 property:['Property Empire','<path d="M4 26h24M6 26V14l7-4v16m0-13 6-7 7 5v15M9 17v2m8-4v2m5-3v2m-5 3v2m5-3v2"/>'],
 okey:['101 Okey','<rect x="8" y="5" width="16" height="22" rx="3"/><path d="M13 12v7m5-7h2v7h-2zM15 23h.01"/>'],
 columns:['Japon Okeyi','<rect x="5" y="7" width="8" height="18" rx="2"/><rect x="19" y="7" width="8" height="18" rx="2"/><path d="M5 13h8m-8 6h8m6-6h8m-8 6h8"/>'],
 arena:['Auction Arena','<path d="m8 9 5-5 9 9-5 5zm9 7 9 9m-12-7 8-8M4 25h10m-8-3h6"/>']
};
const mpGlyph=(paths:string)=>`<svg viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.05" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
export const mpWordmark=`<span class="mp-brand-lockup">${mpGlyph(MP_MARK)}<span class="mp-brand-name">Masa<span>Port</span></span></span>`;
export function mpGameIdentity(variant:MpSection,sub=''){
 const [name,mark]=mpIdentities[variant];
 return `<span class="mp-game-identity mp-identity-${variant}"><span class="mp-identity-mark">${mpGlyph(mark)}</span><span class="mp-identity-copy"><strong>${name}</strong><small id="mp-game-edition"${sub?'':' hidden'}>${sub}</small></span></span>`;
}
export function mpNavbar({variant,sub,guestIcon}:{variant:MpSection;sub?:string;guestIcon?:string}){
 const arena=variant==='arena';
 const standalone=arena||variant==='okey'||variant==='columns'; const tag=standalone?'a':'button';
 const target=standalone?'id="masaPortHome" href="./MasaPort.html"':'type="button" data-action="home"';
 const home=`<${tag} class="mp-nav-home" ${target} aria-label="MasaPort oyun merkezi">${mpWordmark}</${tag}>`;
 const guest=guestIcon?`<span class="mp-nav-guest">${guestIcon}<span>Misafir</span></span>`:'';
 const settings=arena?'id="arena-settings"':standalone?'id="okey-settings-button"':'data-action="settings"';
 const actions=`${guest}<button class="mp-nav-settings" ${settings} type="button" aria-label="Ayarlar">${mpGear}<span class="mp-nav-settings-label">Ayarlar</span></button>`;
 return `<header class="mp-navbar"><div class="mp-navbar-brand">${home}</div><div class="mp-navbar-center">${mpGameIdentity(variant,sub)}</div><div class="mp-navbar-actions">${actions}</div></header>`;
}
export const mpGear=mpGlyph('<path d="M16 8v-3m0 22v-3m8-8h3M5 16h3m14-6 2-2M8 24l2-2m12 0 2 2M8 8l2 2"/><circle cx="16" cy="16" r="8"/><circle cx="16" cy="16" r="3"/>');
export function mpSettingsBody(context:string,sections:Array<[string,string]>,note='Sistemin hareketi azaltma tercihi her zaman geçerlidir.'){
 return `<form id="settings-form" class="mp-preferences"><div class="mp-settings-head"><div><p>${context}</p><h2 id="preferences-heading">Ayarlar</h2></div><button class="mp-ui-button mp-settings-close" type="button" data-close-preferences aria-label="Ayarları kapat">×</button></div><div class="mp-settings-body">${sections.map(([title,controls])=>`<fieldset><legend>${title}</legend>${controls}</fieldset>`).join('')}<p class="mp-settings-note">${note}</p></div><div class="mp-settings-footer"><button class="mp-ui-button" type="button" data-close-preferences>Vazgeç</button><button class="mp-ui-button primary" type="submit">Ayarları uygula</button></div></form>`;
}
export async function copyRoomCode(node:HTMLElement,feedback:HTMLElement){
 try{
  await navigator.clipboard.writeText(node.textContent!.trim());
  feedback.textContent='Kod kopyalandı';
 }catch{
  window.getSelection()?.selectAllChildren(node);
  feedback.textContent='Kodu seçip kopyala';
 }
}

export function mpConfirm(trigger:HTMLElement,title:string,message:string,action:string,cancel='İptal',details?:HTMLElement):Promise<boolean>{
 if(document.querySelector('.mp-confirm'))return Promise.resolve(false);
 const d=document.createElement('dialog');
 d.className='mp-confirm';
 d.setAttribute('aria-labelledby','mp-confirm-title');
 d.setAttribute('aria-describedby','mp-confirm-message');
 d.innerHTML='<h2 id="mp-confirm-title"></h2><p id="mp-confirm-message"></p><div><button type="button" class="mp-ui-button" autofocus></button><button type="button" class="mp-ui-button primary"></button></div>';
 d.querySelector('h2')!.textContent=title;
 d.querySelector('p')!.textContent=message;
 if(details)d.querySelector('p')!.after(details);
 const [stay,proceed]=Array.from(d.querySelectorAll('button'));
 stay.textContent=cancel;
 proceed.textContent=action;
 document.body.append(d);
 return new Promise(resolve=>{
  stay.onclick=()=>d.close();
  proceed.onclick=()=>{if(d.open)d.close('confirmed')};
  d.onkeydown=e=>{
   if(e.key==='Tab'){
    e.preventDefault();
    (document.activeElement===stay?proceed:stay).focus();
   }
  };
  d.onclose=()=>{
   d.remove();
   if(trigger.isConnected)trigger.focus({preventScroll:true});
   else document.querySelector<HTMLElement>('.mp-nav-home')?.focus({preventScroll:true});
   resolve(d.returnValue==='confirmed');
  };
  d.showModal();
 });
}
