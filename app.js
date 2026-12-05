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
W.addCart=id=>{const p=PRODUCTS.find(x=>x.id==id),c=getCart(),i=c.find(x=>x.id==id);if(p&&(i?i.q:0)>=p.stock)return toast('Stock eka iwarai');i?i.q++:c.push({id,q:1});setCart(c);toast('Cart ekata add una ✓')};
W.chg=(id,d)=>{let c=getCart();const i=c.find(x=>x.id==id),p=PRODUCTS.find(x=>x.id==id);if(d>0&&p&&i.q>=p.stock)return toast('Stock eka iwarai');i.q+=d;setCart(c.filter(x=>x.q>0));if(W.renderCart)renderCart()};
W.api=async(p,o={})=>{const h={'Content-Type':'application/json'};if(auth.currentUser)h.Authorization='Bearer '+await auth.currentUser.getIdToken();
 const r=await fetch(p,{...o,headers:h,body:o.body?JSON.stringify(o.body):undefined});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Error');return d};
W.loadProducts=async()=>(W.PRODUCTS=await api('/api/products'));
function header(){const h=document.getElementById('hdr');if(!h)return;const u=auth.currentUser;
 h.innerHTML=`<div><b>🛍️ ${esc(CFG.name)}</b></div><nav><a href="index.html">Shop</a><a href="cart.html">Cart <span class="tag">${cartCount()}</span></a>${u?`${ISADMIN?'<a href="admin.html">Admin</a>':''}<a href="orders.html">My Orders</a><a href="#" onclick="logout()">Logout</a>`:`<a href="login.html">Login</a>`}</nav>`;document.title=CFG.name}
W.ready=new Promise(res=>{let first=true;onAuthStateChanged(auth,async u=>{
 if(first){try{W.CFG=await (await fetch('/api/config')).json()}catch(e){}}
 W.ISADMIN=false;
 if(u){const g=ls.g('cart_guest',[]);if(g.length){const c=getCart();g.forEach(x=>{const i=c.find(y=>y.id==x.id);i?i.q+=x.q:c.push(x)});ls.s(ck(),c);ls.s('cart_guest',[])}
  try{W.ISADMIN=(await api('/api/me')).admin}catch(e){}}
 header();if(first){first=false;res(u)}})});
const next=()=>new URLSearchParams(location.search).get('next')||'index.html';
let conf;
W.googleLogin=async()=>{try{await signInWithPopup(auth,new GoogleAuthProvider());location.href=next()}catch(e){toast(e.message)}};
W.phoneSend=async raw=>{const d=raw.replace(/\D/g,''),n=d.startsWith('94')?'+'+d:'+94'+d.replace(/^0/,'');
 try{W.rv=W.rv||new RecaptchaVerifier(auth,'recaptcha',{size:'invisible'});conf=await signInWithPhoneNumber(auth,n,W.rv);return true}catch(e){toast(e.message);return false}};
W.phoneVerify=async c=>{try{await conf.confirm(c.trim());location.href=next()}catch(e){toast('OTP eka waradi')}};
W.emailSend=async email=>{try{await api('/api/email-otp/send',{method:'POST',body:{email}});return true}catch(e){toast(e.message);return false}};
W.emailVerify=async(email,code)=>{try{const{token}=await api('/api/email-otp/verify',{method:'POST',body:{email,code}});await signInWithCustomToken(auth,token);location.href=next()}catch(e){toast(e.message)}};
W.me=()=>auth.currentUser;
W.logout=async()=>{await signOut(auth);location.href='index.html'};
W.placeOrder=async c=>{try{const o=await api('/api/orders',{method:'POST',body:{items:getCart(),customer:c}});ls.s('prof_'+auth.currentUser.uid,c);ls.s(ck(),[]);location.href='orders.html?new='+o.id}catch(e){toast(e.message)}};
