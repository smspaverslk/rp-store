import {initializeApp} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {getAuth,onAuthStateChanged,signOut,GoogleAuthProvider,signInWithPopup} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {FIREBASE} from "./config.js";
import {LANGS,STR} from "./i18n.js";
const auth=getAuth(initializeApp(FIREBASE)),W=window;
W.PRODUCTS=[];W.PROFILE=null;W.CFG={name:'RP Store',fee:0,freeOver:0,wa:''};W.ISADMIN=false;
const ls={g(k,d){try{const v=JSON.parse(localStorage.getItem(k));return v==null?d:v}catch(e){return d}},s(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const HAT='<svg class="hat" viewBox="0 0 64 64" aria-hidden="true"><path d="M9 47C11 25 27 9 52 11c-7 8-6 20 2 36z" fill="#d8232a"/><path d="M9 47C11 33 18 22 29 16c-5 8-6 18-3 31z" fill="#b81c22" opacity=".55"/><rect x="5" y="43" width="54" height="13" rx="6.5" fill="#fff"/><circle cx="53" cy="11" r="7.5" fill="#fff"/></svg>';
W.ls=ls;
W.XMAS=(()=>{const d=new Date();return d.getMonth()===11||(d.getMonth()===0&&d.getDate()<=6)||new URLSearchParams(location.search).has('xmas')})();
W.profileOK=p=>!!(p&&p.name&&p.phone&&p.address&&p.city);
/* ---------- language ---------- */
let LANG='en';try{LANG=localStorage.getItem('lang')||'en'}catch(e){}
if(!STR[LANG])LANG='en';document.documentElement.lang=LANG;
W.t=(k,v)=>{let s=(STR[LANG]&&STR[LANG][k])||STR.en[k]||k;if(v)for(const x in v)s=s.split('{'+x+'}').join(v[x]);return s};
W.setLang=l=>{try{localStorage.setItem('lang',l)}catch(e){}location.reload()};
const applyI18n=()=>{document.querySelectorAll('[data-i18n]').forEach(e=>e.textContent=t(e.dataset.i18n));document.querySelectorAll('[data-ph]').forEach(e=>e.placeholder=t(e.dataset.ph))};
/* ---------- theme ---------- */
W.toggleTheme=()=>{const n=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=n;try{localStorage.setItem('theme',n)}catch(e){}header()};
/* ---------- icons (Feather-style, 24px stroke icons) ---------- */
const IC={
home:'<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
cart:'<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>',
box:'<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
admin:'<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
login:'<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/>',
logout:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
search:'<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
menu:'<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>',
sun:'<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>',
moon:'<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
globe:'<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
chat:'<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
tag:'<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>',
check:'<polyline points="20 6 9 17 4 12"/>',

trash:'<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
share:'<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>',
download:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
upload:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
x:'<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
chevL:'<polyline points="15 18 9 12 15 6"/>',chevR:'<polyline points="9 18 15 12 9 6"/>',
link:'<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
zoom:'<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/>',
pin:'<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',star:'<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
up:'<polyline points="18 15 12 9 6 15"/>',
heart:'<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
snow:'<line x1="12" y1="2" x2="12" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="4.9" y1="4.9" x2="19.1" y2="19.1"/><line x1="19.1" y1="4.9" x2="4.9" y2="19.1"/>',
user:'<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
truck:'<rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>'};
W.I=(n,s=20)=>`<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
/* ---------- helpers / cart ---------- */
W.money=n=>'Rs. '+Number(n).toLocaleString();
W.esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
W.toast=m=>{let x=document.getElementById('toast');if(!x){x=document.createElement('div');x.id='toast';x.setAttribute('role','status');document.body.appendChild(x)}x.textContent=m;x.style.display='block';clearTimeout(x._h);x._h=setTimeout(()=>x.style.display='none',4500)};
const ck=()=>'cart_'+(auth.currentUser?auth.currentUser.uid:'guest');
W.getCart=()=>ls.g(ck(),[]);
W.setCart=(c,bump)=>{ls.s(ck(),c);header();if(bump)document.querySelectorAll('.tag').forEach(e=>{e.classList.remove('bump');void e.offsetWidth;e.classList.add('bump')})};
W.cartCount=()=>getCart().reduce((a,i)=>a+i.q,0);
W.cartTotal=()=>getCart().reduce((a,i)=>{const p=PRODUCTS.find(x=>x.id==i.id);return a+(p?p.p*i.q:0)},0);
W.fee=sub=>sub&&!(CFG.freeOver&&sub>=CFG.freeOver)?CFG.fee:0;

/* little photo flies into the cart when something is added */
W.fly=el=>{try{if(!el||matchMedia('(prefers-reduced-motion:reduce)').matches)return;const r=el.getBoundingClientRect(),tg=document.querySelector('.top .cartb');if(!tg||!r.width)return;const c=tg.getBoundingClientRect(),f=el.cloneNode(true);f.removeAttribute('id');f.removeAttribute('loading');
 Object.assign(f.style,{position:'fixed',left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',margin:'0',zIndex:'95',pointerEvents:'none',borderRadius:'10px',objectFit:'cover',transition:'none'});document.body.appendChild(f);
 const dx=c.left+c.width/2-(r.left+r.width/2),dy=c.top+c.height/2-(r.top+r.height/2);
 f.animate([{transform:'translate(0,0) scale(1)',opacity:1},{transform:`translate(${dx*.5}px,${dy*.5-40}px) scale(.55)`,opacity:.9,offset:.5},{transform:`translate(${dx}px,${dy}px) scale(.08)`,opacity:.25}],{duration:700,easing:'cubic-bezier(.45,.05,.55,.95)'}).onfinish=()=>f.remove()}catch(e){}};
W.addCart=id=>{const p=PRODUCTS.find(x=>x.id==id),c=getCart(),i=c.find(x=>x.id==id);if(p&&(i?i.q:0)>=p.stock)return toast(t('no_stock'));{const ev=window.event,cd=ev&&ev.target&&ev.target.closest&&ev.target.closest('.pc');fly(cd&&cd.querySelector('.pimg img'))}i?i.q++:c.push({id,q:1});setCart(c,true);toast(t('added'))};
W.chg=(id,d)=>{let c=getCart();const i=c.find(x=>x.id==id),p=PRODUCTS.find(x=>x.id==id);if(d>0&&p&&i.q>=p.stock)return toast(t('no_stock'));i.q+=d;setCart(c.filter(x=>x.q>0));if(W.renderCart)renderCart()};
W.api=async(p,o={})=>{const h={'Content-Type':'application/json'};if(auth.currentUser)h.Authorization='Bearer '+await auth.currentUser.getIdToken();
 const r=await fetch(p,{...o,headers:h,body:o.body?JSON.stringify(o.body):undefined});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Error');return d};
W.loadProducts=async()=>(W.PRODUCTS=await api('/api/products'));

W.thumb=(p,s=40)=>p&&p.images&&p.images[0]?`<img src="${esc(p.images[0])}" alt="" loading="lazy">`:I('box',s);
W.badges=p=>{const b=[];if(p.stock<1)b.push(`<span class="bdg out">${t('out_of_stock')}</span>`);else{if(p.old>p.p)b.push(`<span class="bdg sale">-${Math.round((1-p.p/p.old)*100)}%</span>`);if(p.createdAt&&Date.now()-p.createdAt<12096e5)b.push(`<span class="bdg new">${t('badge_new')}</span>`);if(p.stock<=5)b.push(`<span class="bdg">${t('only_left',{n:p.stock})}</span>`)}return b.length?`<div class="bdgs">${b.join('')}</div>`:''};
W.priceHtml=p=>`${money(p.p)}${p.old>p.p?` <s class="old">${money(p.old)}</s>`:''}`;
W.card=(p,i=0)=>{const im=p.images[0];return `<div class="pc" style="--i:${Math.min(i,12)}"><a class="pl" href="/p/${esc(p.sku)}"><div class="pimg">${im?`<img src="${esc(im)}" alt="${esc(p.n)}" loading="lazy">`:I('box',56)}${badges(p)}</div><div class="pt">${esc(p.n)}</div></a><div class="pprice">${priceHtml(p)}</div>${p.rc?`<div class="rt">${I('star',14)}<b>${Number(p.rating).toFixed(1)}</b><span>(${p.rc})</span></div>`:''}<div class="pm"><span>${I('tag',14)}${esc(p.c)}</span><span>${p.stock>0?t('in_stock'):''}</span></div>${p.stock>0?`<button onclick="addCart('${p.id}')">${t('add_to_cart')}</button>`:`<button disabled>${t('out_of_stock')}</button>`}</div>`};
W.addQty=(id,q)=>{const p=PRODUCTS.find(x=>x.id==id);if(!p)return false;const c=getCart(),i=c.find(x=>x.id==id);if((i?i.q:0)+q>p.stock){toast(t('no_stock'));return false}i?i.q+=q:c.push({id,q});setCart(c,true);return true};

/* wishlist (kept on this device) */
const wk=()=>'wish_'+(auth.currentUser?auth.currentUser.uid:'guest');
W.getWish=()=>ls.g(wk(),[]);
W.toggleWish=(id,ev)=>{if(ev){ev.preventDefault();ev.stopPropagation()}const w=getWish(),i=w.indexOf(id);i<0?w.push(id):w.splice(i,1);ls.s(wk(),w);document.querySelectorAll('[data-w="'+id+'"]').forEach(b=>b.classList.toggle('on',i<0));if(W.onWish)onWish();header()};
W.stars=n=>Array.from({length:5},(_,i)=>`<span class="st${i<Math.round(n)?' on':''}">${I('star',16)}</span>`).join('');
/* coupon: the code is remembered, the server works out the discount */
W.couponCheck=async()=>{const code=ls.g('coupon','');if(!code)return null;try{return await api('/api/coupon/check',{method:'POST',body:{code,subtotal:cartTotal()}})}catch(e){return null}};
W.rm=id=>{setCart(getCart().filter(x=>x.id!=id));if(W.renderCart)renderCart()};
W.downloadInvoice=async id=>{try{const tk=await auth.currentUser.getIdToken();const r=await fetch('/api/orders/'+encodeURIComponent(id)+'/invoice',{headers:{Authorization:'Bearer '+tk}});if(!r.ok)throw new Error();const b=await r.blob(),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=id+'-invoice.pdf';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}catch(e){toast(t('err_generic'))}};
W.waOrderLink=o=>`https://wa.me/${CFG.wa}?text=`+encodeURIComponent(`Hello ${CFG.name}, I placed order ${o.id}.\n\n${o.items.map(i=>`${i.n} x${i.q}`).join('\n')}\n\nTotal: ${money(o.total)}\n${o.customer.name}, ${o.customer.phone}\n${o.customer.address}, ${o.customer.city}`);
/* ---------- layout shell ---------- */
function header(){const h=document.getElementById('hdr');if(!h)return;const u=auth.currentUser,pg=location.pathname.split('/').pop()||'index.html',dark=document.documentElement.dataset.theme==='dark';
 const L=(href,ic,key,x='')=>`<a href="${href}" ${pg==href?'class="on" aria-current="page"':''}>${I(ic)}<span>${t(key)}</span>${x}</a>`;
 h.innerHTML=`<aside class="side" id="side"><a class="logo" href="/index.html"><span class="lw"><img src="/logo-mark.png" alt="" width="36" height="33">${XMAS?HAT:''}</span><span>${esc(CFG.name)}</span></a><nav>${L('/index.html','home','nav_shop')}${L('/cart.html','cart','nav_cart',`<em class="tag">${cartCount()}</em>`)}${L('/wishlist.html','heart','nav_wish',getWish().length?`<em class="tag">${getWish().length}</em>`:'')}${u?L('/orders.html','box','nav_orders')+L('/profile.html','user','my_profile'):''}${ISADMIN?L('/admin.html','admin','nav_admin'):''}${u?`<a href="#" onclick="logout();return false">${I('logout')}<span>${t('nav_logout')}</span></a>`:L('/login.html','login','nav_login')}</nav></aside>
 <div class="top"><button class="icon burger" aria-label="Menu" onclick="document.getElementById('side').classList.toggle('open')">${I('menu')}</button>
 <label class="search">${I('search',18)}<input id="gq" type="search" placeholder="${t('search')}" value="${esc(W.GQ||'')}" oninput="onSearch(this.value)" onblur="setTimeout(()=>{const x=document.getElementById('sug');if(x)x.hidden=true},180)" autocomplete="off" onkeydown="if(event.key==='Enter'&&!window.draw)location.href='/index.html?q='+encodeURIComponent(this.value)"><div class="sug" id="sug" hidden></div></label><span class="grow"></span>
 ${CFG.wa?`<a class="wa" target="_blank" rel="noopener" href="https://wa.me/${esc(CFG.wa)}">${I('chat',18)}<span>${t('wa')}</span></a>`:''}
 <label class="lang" title="${t('lang')}">${I('globe',18)}<select aria-label="${t('lang')}" onchange="setLang(this.value)">${LANGS.map(l=>`<option value="${l[0]}" ${l[0]==LANG?'selected':''}>${l[1]}</option>`).join('')}</select></label>
 <button class="icon" aria-label="${t('theme')}" title="${t('theme')}" onclick="toggleTheme()">${I(dark?'sun':'moon')}</button>
 <a class="icon cartb" href="/cart.html" aria-label="${t('nav_cart')}">${I('cart')}<em class="tag">${cartCount()}</em></a></div>`;
 let f=document.getElementById('foot');if(!f){f=document.createElement('footer');f.id='foot';f.className='foot';document.body.appendChild(f)}
 f.innerHTML=`<span>© ${new Date().getFullYear()} ${esc(CFG.name)}. ${t('rights')}</span><span class="fl"><a href="/terms.html">${t('f_terms')}</a><a href="/privacy.html">${t('f_privacy')}</a><a href="/returns.html">${t('f_returns')}</a><a href="/about.html">${t('f_about')}</a>${CFG.wa?`<a target="_blank" rel="noopener" href="https://wa.me/${esc(CFG.wa)}">${t('contact_wa')}</a>`:''}</span>`;
 let an=document.getElementById('ann');if(CFG.announce){if(!an){an=document.createElement('div');an.id='ann';an.className='ann';const mn=document.querySelector('main');if(mn)mn.prepend(an)}if(an)an.textContent=CFG.announce}else if(an)an.remove();
 document.title=CFG.name;applyI18n()}
W.onSearch=async v=>{W.GQ=v;if(W.draw){draw();return}const el=document.getElementById('sug');if(!el)return;const q=v.trim().toLowerCase();
 if(q.length<2){el.hidden=true;return}if(!PRODUCTS.length){try{await loadProducts()}catch(e){}}
 const L=PRODUCTS.filter(p=>p.n.toLowerCase().includes(q)||p.sku.toLowerCase().includes(q)).slice(0,6);
 el.innerHTML=L.length?L.map(p=>`<a href="/${esc(p.sku)}"><span class="cimg">${thumb(p,18)}</span><span>${esc(p.n)}<br><span class="mu">${money(p.p)}</span></span></a>`).join(''):`<div class="mu" style="padding:10px 14px">${t('search_none')}</div>`;el.hidden=false};
W.ready=new Promise(res=>{let first=true;onAuthStateChanged(auth,async u=>{
 if(first){try{W.CFG={...CFG,...await (await fetch('/api/config')).json()}}catch(e){}}
 W.ISADMIN=false;
 if(u){const g=ls.g('cart_guest',[]);if(g.length){const c=getCart();g.forEach(x=>{const i=c.find(y=>y.id==x.id);i?i.q+=x.q:c.push(x)});ls.s(ck(),c);ls.s('cart_guest',[])}
  const gw=ls.g('wish_guest',[]);if(gw.length){const w=getWish();gw.forEach(x=>{if(!w.includes(x))w.push(x)});ls.s(wk(),w);ls.s('wish_guest',[])}
  try{const m=await api('/api/me');W.ISADMIN=m.admin;W.PROFILE=m.profile||null}catch(e){}
  const gOrd=ls.g('guest_orders',[]);if(gOrd.length){try{const r=await api('/api/orders/claim',{method:'POST',body:{orders:gOrd}});ls.s('guest_orders',[]);if(r.claimed.length)toast(t('claim_ok'))}catch(e){}}}else W.PROFILE=null;
 header();if(first){first=false;res(u)}})});
/* ---------- login ---------- */
const EM={'auth/operation-not-allowed':'err_sms','auth/invalid-phone-number':'err_phone','auth/too-many-requests':'err_many','auth/popup-closed-by-user':'err_cancel','auth/cancelled-popup-request':'err_cancel','auth/unauthorized-domain':'err_domain','auth/network-request-failed':'err_net','auth/billing-not-enabled':'err_billing','auth/captcha-check-failed':'err_captcha','auth/invalid-app-credential':'err_captcha','auth/quota-exceeded':'err_quota'};
const errMsg=e=>{console.error(e);const k=EM[e&&e.code];return k?t(k):(e&&e.message&&!/^Firebase/.test(e.message)?e.message:t('err_generic')+(e&&e.code?' ('+e.code+')':''))};
const next=()=>{const n=new URLSearchParams(location.search).get('next');return n&&/^\/(?!\/)/.test(n)?n:'/index.html'};
W.googleLogin=async nx=>{try{await signInWithPopup(auth,new GoogleAuthProvider());let m=null;try{m=await api('/api/me')}catch(e){}const go=typeof nx==='string'&&/^\/(?!\/)/.test(nx)?nx:next();location.href=profileOK(m&&m.profile)?go:'/profile.html?next='+encodeURIComponent(go)}catch(e){toast(errMsg(e))}};
W.nextUrl=next;
W.me=()=>auth.currentUser;
W.logout=async()=>{await signOut(auth);location.href='/index.html'};
W.payNow=f=>{const fm=document.createElement('form');fm.method='POST';fm.action=f.action;for(const k in f.fields){const i=document.createElement('input');i.type='hidden';i.name=k;i.value=f.fields[k];fm.appendChild(i)}document.body.appendChild(fm);fm.submit()};
W.placeOrder=async c=>{try{const o=await api('/api/orders',{method:'POST',body:{items:getCart(),customer:c,coupon:ls.g('coupon','')}}),u=auth.currentUser;
 if(u)ls.s('prof_'+u.uid,c);else{ls.s('guest_prof',c);if(o.claimToken){const g=ls.g('guest_orders',[]);g.push({id:o.id,token:o.claimToken});ls.s('guest_orders',g.slice(-20))}}
 ls.s(ck(),[]);ls.s('coupon','');if(o.payForm)return payNow(o.payForm);location.href=u?'/orders.html?new='+o.id:'/thanks.html?id='+o.id}catch(e){toast(errMsg(e))}};


/* click ripple on buttons */
document.addEventListener('pointerdown',e=>{if(matchMedia('(prefers-reduced-motion:reduce)').matches)return;const b=e.target.closest&&e.target.closest('button:not(:disabled):not(.hrt):not(.wlx):not(.arr):not(.lbn):not(.lbx):not(.icon):not(.up):not(.sarr),.btn');if(!b)return;
 const r=b.getBoundingClientRect(),s=Math.max(r.width,r.height),sp=document.createElement('span');sp.className='rip';sp.style.cssText=`width:${s}px;height:${s}px;left:${e.clientX-r.left-s/2}px;top:${e.clientY-r.top-s/2}px`;b.classList.add('rp');b.appendChild(sp);setTimeout(()=>sp.remove(),650)});
/* back to top */
{const up=document.createElement('button');up.className='up';up.setAttribute('aria-label','Back to top');up.innerHTML=I('up',20);up.onclick=()=>scrollTo({top:0,behavior:'smooth'});document.body.appendChild(up);
 addEventListener('scroll',()=>up.classList.toggle('show',scrollY>700),{passive:true})}

/* ---------- Christmas snow (Dec 1 - Jan 6) ---------- */
(function(){let off=false;try{off=localStorage.getItem('snow')==='off'}catch(e){}
if(!XMAS||off||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
const c=document.createElement('canvas');c.id='snow';c.setAttribute('aria-hidden','true');document.body.appendChild(c);
const x=c.getContext('2d');let w,h,d=Math.min(devicePixelRatio||1,2),F=[];
const size=()=>{w=innerWidth;h=innerHeight;c.width=w*d;c.height=h*d;c.style.width=w+'px';c.style.height=h+'px';x.setTransform(d,0,0,d,0,0)};size();addEventListener('resize',size);
const N=innerWidth<700?34:70;
for(let i=0;i<N;i++)F.push({x:Math.random()*w,y:Math.random()*h,r:1.2+Math.random()*3,v:.35+Math.random()*.9,p:Math.random()*6.28,s:.4+Math.random()*.8});
let t0=0;(function f(t){const dark=document.documentElement.dataset.theme==='dark';x.clearRect(0,0,w,h);x.fillStyle=dark?'rgba(255,255,255,.85)':'rgba(120,160,215,.75)';
for(const q of F){q.y+=q.v;q.p+=.012*q.s;q.x+=Math.sin(q.p)*.5;if(q.y>h+6){q.y=-6;q.x=Math.random()*w}if(q.x>w+6)q.x=-6;if(q.x<-6)q.x=w+6;x.beginPath();x.arc(q.x,q.y,q.r,0,6.283);x.fill()}
requestAnimationFrame(f)})(0)})();
