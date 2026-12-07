import {initializeApp} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {getAuth,onAuthStateChanged,signOut,GoogleAuthProvider,signInWithPopup,RecaptchaVerifier,signInWithPhoneNumber,signInWithCustomToken} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {FIREBASE} from "./config.js";
const auth=getAuth(initializeApp(FIREBASE)),W=window;
W.PRODUCTS=[];W.CFG={name:'RP Store',fee:0,freeOver:0};W.ISADMIN=false;
const ls={g(k,d){try{const v=JSON.parse(localStorage.getItem(k));return v==null?d:v}catch(e){return d}},s(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
W.ls=ls;W.money=n=>'Rs. '+Number(n).toLocaleString();
W.esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
W.toast=m=>{let t=document.getElementById('toast');if(!t){t=document.createElement('div');t.id='toast';document.body.appendChild(t)}t.textContent=m;t.style.display='block';clearTimeout(t._h);t._h=setTimeout(()=>t.style.display='none',4500)};
const ck=()=>'cart_'+(auth.currentUser?auth.currentUser.uid:'guest');
W.getCart=()=>ls.g(ck(),[]);
W.setCart=c=>{ls.s(ck(),c);header()};
W.cartCount=()=>getCart().reduce((a,i)=>a+i.q,0);
W.cartTotal=()=>getCart().reduce((a,i)=>{const p=PRODUCTS.find(x=>x.id==i.id);return a+(p?p.p*i.q:0)},0);
W.fee=sub=>sub&&!(CFG.freeOver&&sub>=CFG.freeOver)?CFG.fee:0;
W.addCart=id=>{const p=PRODUCTS.find(x=>x.id==id),c=getCart(),i=c.find(x=>x.id==id);if(p&&(i?i.q:0)>=p.stock)return toast('Not enough stock');i?i.q++:c.push({id,q:1});setCart(c);toast('Added to cart ✓')};
W.chg=(id,d)=>{let c=getCart();const i=c.find(x=>x.id==id),p=PRODUCTS.find(x=>x.id==id);if(d>0&&p&&i.q>=p.stock)return toast('Not enough stock');i.q+=d;setCart(c.filter(x=>x.q>0));if(W.renderCart)renderCart()};
W.api=async(p,o={})=>{const h={'Content-Type':'application/json'};if(auth.currentUser)h.Authorization='Bearer '+await auth.currentUser.getIdToken();
 const r=await fetch(p,{...o,headers:h,body:o.body?JSON.stringify(o.body):undefined});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Error');return d};
W.loadProducts=async()=>(W.PRODUCTS=await api('/api/products'));
function header(){const h=document.getElementById('hdr');if(!h)return;const u=auth.currentUser,pg=location.pathname.split('/').pop()||'index.html';
 const L=(href,ico,txt,x='')=>`<a href="${href}" class="${pg==href?'on':''}"><i>${ico}</i><span>${txt}</span>${x}</a>`;
 h.innerHTML=`<aside class="side" id="side"><div class="logo">🛍️ ${esc(CFG.name)}</div><nav>${L('index.html','🏠','Shop')}${L('cart.html','🛒','Cart',`<em class="tag">${cartCount()}</em>`)}${u?L('orders.html','📦','My Orders'):''}${ISADMIN?L('admin.html','⚙️','Admin'):''}${u?'<a href="#" onclick="logout();return false"><i>🚪</i><span>Logout</span></a>':L('login.html','🔑','Login / Sign up')}</nav><div class="sfoot">${esc(CFG.name)}</div></aside>
 <div class="top"><button class="burger" onclick="document.getElementById('side').classList.toggle('open')">☰</button><label class="search">🔍<input id="gq" placeholder="Search products..." value="${esc(W.GQ||'')}" oninput="onSearch(this.value)" onkeydown="if(event.key==='Enter'&&!window.draw)location.href='index.html?q='+encodeURIComponent(this.value)"></label><span class="grow"></span>${CFG.wa?`<a class="wa" target="_blank" rel="noopener" href="https://wa.me/${esc(CFG.wa)}">💬 <span>WhatsApp</span></a>`:''}<a class="cartb" href="cart.html">🛒<em class="tag">${cartCount()}</em></a>${u?'':'<a class="btn" href="login.html">Login</a>'}</div>`;
 document.title=CFG.name}
W.onSearch=v=>{W.GQ=v;if(W.draw)draw()};
W.ready=new Promise(res=>{let first=true;onAuthStateChanged(auth,async u=>{
 if(first){try{W.CFG=await (await fetch('/api/config')).json()}catch(e){}}
 W.ISADMIN=false;
 if(u){const g=ls.g('cart_guest',[]);if(g.length){const c=getCart();g.forEach(x=>{const i=c.find(y=>y.id==x.id);i?i.q+=x.q:c.push(x)});ls.s(ck(),c);ls.s('cart_guest',[])}
  try{W.ISADMIN=(await api('/api/me')).admin}catch(e){}}
 header();if(first){first=false;res(u)}})});
const MSG={'auth/operation-not-allowed':'SMS cannot be sent to this country yet. Please use Google or Email login.','auth/invalid-phone-number':'Invalid phone number.','auth/too-many-requests':'Too many attempts. Please try again later.','auth/popup-closed-by-user':'Sign-in was cancelled.','auth/cancelled-popup-request':'Sign-in was cancelled.','auth/unauthorized-domain':'This website is not authorised for sign-in yet.','auth/network-request-failed':'Network error. Please check your connection.'};
const errMsg=e=>MSG[e&&e.code]||(e&&e.message&&!/^Firebase/.test(e.message)?e.message:'Something went wrong. Please try again.');
const next=()=>new URLSearchParams(location.search).get('next')||'index.html';
let conf;
W.googleLogin=async()=>{try{await signInWithPopup(auth,new GoogleAuthProvider());location.href=next()}catch(e){toast(errMsg(e))}};
W.phoneSend=async raw=>{const d=raw.replace(/\D/g,''),n=d.startsWith('94')?'+'+d:'+94'+d.replace(/^0/,'');
 try{W.rv=W.rv||new RecaptchaVerifier(auth,'recaptcha',{size:'invisible'});conf=await signInWithPhoneNumber(auth,n,W.rv);return true}catch(e){toast(errMsg(e));return false}};
W.phoneVerify=async c=>{try{await conf.confirm(c.trim());location.href=next()}catch(e){toast('Incorrect OTP code')}};
W.emailSend=async email=>{try{await api('/api/email-otp/send',{method:'POST',body:{email}});return true}catch(e){toast(e.message);return false}};
W.emailVerify=async(email,code)=>{try{const{token}=await api('/api/email-otp/verify',{method:'POST',body:{email,code}});await signInWithCustomToken(auth,token);location.href=next()}catch(e){toast(errMsg(e))}};
W.me=()=>auth.currentUser;
W.logout=async()=>{await signOut(auth);location.href='index.html'};
W.placeOrder=async c=>{try{const o=await api('/api/orders',{method:'POST',body:{items:getCart(),customer:c}});ls.s('prof_'+auth.currentUser.uid,c);ls.s(ck(),[]);location.href='orders.html?new='+o.id}catch(e){toast(e.message)}};
