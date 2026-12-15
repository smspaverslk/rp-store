import 'dotenv/config';
import express from 'express';
import admin from 'firebase-admin';
import PDFDocument from 'pdfkit';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import {fileURLToPath} from 'url';

const E=process.env,dir=path.dirname(fileURLToPath(import.meta.url));
const STORE=E.STORE_NAME||'RP Store',FEE=+E.DELIVERY_FEE||0,FREE=+E.FREE_DELIVERY_OVER||0;
const ADMINS=(E.ADMIN_LOGINS||'').toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);
const STAT=['Placed','Confirmed','Shipped','Delivered','Cancelled'];
/* PayHere (Sri Lankan card gateway). Online payment is switched on automatically when the keys are set */
const PH={id:E.PAYHERE_MERCHANT_ID||'',secret:E.PAYHERE_MERCHANT_SECRET||'',sandbox:E.PAYHERE_SANDBOX!=='false'};PH.on=!!(PH.id&&PH.secret);
const md5u=v=>crypto.createHash('md5').update(String(v)).digest('hex').toUpperCase();
admin.initializeApp({credential:admin.credential.cert(JSON.parse(E.FIREBASE_SERVICE_ACCOUNT))});
const db=admin.firestore(),P=db.collection('products'),O=db.collection('orders'),IM=db.collection('images'),U=db.collection('users'),C=db.collection('coupons'),R=db.collection('reviews'),S=db.collection('settings').doc('site');
const isAdmin=u=>ADMINS.includes((u.email||'').toLowerCase())||ADMINS.includes(u.phone_number||'');
/* find a bundled file whether the repo has a public/ folder or everything sits in the root */
const A=n=>{for(const d of [path.join(dir,'public'),dir]){const f=path.join(d,n);if(fs.existsSync(f))return f}return null};

/* ---------- helpers ---------- */
const CH='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code=()=>Array.from(crypto.randomBytes(6),b=>CH[b%CH.length]).join('');
const normKey=s=>String(s||'').replace(/[^a-z0-9]/gi,'').toUpperCase();
const shape=d=>{const p={...d};p.sku=p.sku||'RP-'+normKey(p.id).slice(-6);p.images=Array.isArray(p.images)?p.images:(p.img?[p.img]:[]);delete p.img;delete p.e;return p};
const fail=(http,message)=>Object.assign(new Error(message),{http});
const wrap=f=>(q,s)=>f(q,s).catch(e=>{console.error(e);s.status(e.http||500).json({error:e.http?e.message:'Server error'})});
const clean=(v,n=200)=>String(v??'').replace(/[\u0000-\u001f]/g,' ').trim().slice(0,n);
const text=(v,n)=>String(v??'').replace(/\r/g,'').replace(/[\u0000-\u0009\u000b-\u001f]/g,' ').trim().slice(0,n);
const okImg=u=>/^\/img\/[a-f0-9]{16}$/.test(u)||/^https:\/\/\S{4,480}$/.test(u);
/* settings the owner can change from the admin panel (fall back to the .env values) */
let SET={};const refreshSet=async()=>{try{const d=await S.get();SET=d.exists?d.data():{}}catch(e){}};refreshSet();setInterval(refreshSet,60000).unref();
const eff=()=>{const tu=SET.trackUrl||E.TRACK_URL||'';return {fee:Number.isFinite(SET.fee)?SET.fee:FEE,freeOver:Number.isFinite(SET.freeOver)?SET.freeOver:FREE,announce:String(SET.announce||''),paused:!!SET.paused,courier:SET.courier||E.COURIER_NAME||'Fardar Express',trackUrl:/^https:\/\//.test(tu)?tu:''}};
const delivery=sub=>{const e=eff();return e.freeOver&&sub>=e.freeOver?0:e.fee};
const need=async(q,s,next)=>{try{q.user=await admin.auth().verifyIdToken((q.headers.authorization||'').replace('Bearer ',''));next()}catch{s.status(401).json({error:'Please log in'})}};
const optAuth=async(q,s,n)=>{try{const t=(q.headers.authorization||'').replace('Bearer ','');if(t)q.user=await admin.auth().verifyIdToken(t)}catch(e){}n()};
const base=q=>(E.SITE_URL||`${q.protocol}://${q.get('host')}`).replace(/\/$/,'');
const adm=(q,s,next)=>isAdmin(q.user)?next():s.status(403).json({error:'Admin only'});
const allProducts=async()=>(await P.get()).docs.map(d=>shape(d.data()));
const findProduct=async key=>{const k=normKey(key);return (await allProducts()).find(p=>p.active&&(normKey(p.sku)===k||normKey(p.id)===k))};

/* sample products – first run only. Replace them from /admin.html */
const SEED=[['Wireless Earbuds',4500,'Electronics'],['Smart Watch',9800,'Electronics'],['Phone Cover',850,'Accessories'],['Backpack',3900,'Fashion'],['Water Bottle',1200,'Home']];
P.limit(1).get().then(async s=>{if(s.empty)for(const [n,p,c] of SEED){const k=code(),id='RP'+k;await P.doc(id).set({id,sku:'RP-'+k,n,p,c,desc:'',specs:'',images:[],stock:50,active:true})}}).catch(console.error);

const app=express();
app.set('trust proxy',1);
app.use((q,s,n)=>{s.set({'X-Content-Type-Options':'nosniff','X-Frame-Options':'SAMEORIGIN','Referrer-Policy':'strict-origin-when-cross-origin'});n()});
const hits=new Map();
const limit=(max,ms=60000)=>(q,s,n)=>{const k=q.ip+q.path+ms,now=Date.now(),a=(hits.get(k)||[]).filter(t=>now-t<ms);if(a.length>=max)return s.status(429).json({error:'Too many requests. Please wait a moment.'});a.push(now);hits.set(k,a);n()};
setInterval(()=>{const now=Date.now();for(const [k,a] of hits)if(!a.some(t=>now-t<3600000))hits.delete(k)},120000).unref();
const jsonSmall=express.json({limit:'50kb'});
app.use((q,s,n)=>q.path==='/api/admin/images'?n():jsonSmall(q,s,n));

/* ---------- static files ---------- */
const pubDir=path.join(dir,'public');
if(fs.existsSync(pubDir))app.use(express.static(pubDir));
else app.use((q,s,n)=>{ // flat repo layout: everything uploaded to the repo root
  if(q.method!=='GET')return n();
  const p=q.path==='/'?'/index.html':q.path,f=path.basename(p);
  if(!/^[\w.-]+\.(html|css|js|png|svg|jpg|jpeg|webp|ico|webmanifest)$/i.test(f)||f==='server.js')return n();
  if(!(p==='/'+f||p==='/css/'+f||p==='/js/'+f))return n();
  const fp=path.join(dir,f);fs.existsSync(fp)?s.sendFile(fp):n();
});

app.get('/api/config',(q,s)=>{const e=eff();s.json({name:STORE,fee:e.fee,freeOver:e.freeOver,wa:E.OWNER_WA||'',online:PH.on,courier:e.courier,trackUrl:e.trackUrl,announce:e.announce,paused:e.paused,returnDays:+E.RETURN_DAYS||7,email:E.CONTACT_EMAIL||'',address:E.CONTACT_ADDRESS||''})});
/* ---------- customer profile (filled in right after the first Google login) ---------- */
const normPhone=v=>{let d=String(v||'').replace(/\D/g,'');if(d.startsWith('94'))d=d.slice(2);if(d.startsWith('0'))d=d.slice(1);return /^7\d{8}$/.test(d)?'0'+d:null};
app.get('/api/me',need,wrap(async(q,s)=>{const d=await U.doc(q.user.uid).get();s.json({admin:isAdmin(q.user),email:q.user.email||'',profile:d.exists?d.data():null})}));
app.post('/api/profile',need,wrap(async(q,s)=>{
  const b=q.body||{},name=clean(b.name,80),phone=normPhone(b.phone),address=clean(b.address,200),city=clean(b.city,60);
  if(name.length<2)throw fail(400,'Please enter your full name');
  if(!phone)throw fail(400,'Enter a valid mobile number, like 0771234567');
  if(!address||!city)throw fail(400,'Please fill in all details');
  const data={name,phone,address,city,email:q.user.email||'',updatedAt:Date.now()};
  await U.doc(q.user.uid).set(data,{merge:true});s.json(data);
}));

/* ---------- product images (stored in Firestore, no paid storage needed) ---------- */
const imgCache=new Map();
app.get('/img/:id',wrap(async(q,s)=>{
  const id=q.params.id;if(!/^[a-f0-9]{16}$/.test(id))throw fail(404,'Not found');
  let r=imgCache.get(id);
  if(!r){const d=await IM.doc(id).get();if(!d.exists)throw fail(404,'Not found');const x=d.data();r={type:x.type,buf:Buffer.from(x.b)};imgCache.set(id,r);if(imgCache.size>80)imgCache.delete(imgCache.keys().next().value)}
  s.set({'Content-Type':r.type,'Cache-Control':'public, max-age=31536000, immutable'});s.send(r.buf);
}));
app.post('/api/admin/images',express.json({limit:'1.4mb'}),need,adm,wrap(async(q,s)=>{
  const d=String(q.body.data||''),i=d.indexOf(';base64,'),type=d.slice(5,i);
  if(!d.startsWith('data:image/')||i<0||!['image/jpeg','image/png','image/webp'].includes(type))throw fail(400,'Unsupported image type');
  const buf=Buffer.from(d.slice(i+8),'base64');
  if(!buf.length||buf.length>900*1024)throw fail(400,'Image is too large (max 900 KB after compression)');
  const id=crypto.randomBytes(8).toString('hex');
  await IM.doc(id).set({type,b:buf,createdAt:Date.now()});
  s.json({url:'/img/'+id});
}));
const dropImages=async urls=>{for(const u of urls||[]){const m=/^\/img\/([a-f0-9]{16})$/.exec(u);if(m){imgCache.delete(m[1]);await IM.doc(m[1]).delete().catch(()=>{})}}};

/* ---------- public product API + shareable product links ---------- */
app.get('/api/products',wrap(async(q,s)=>s.json((await allProducts()).filter(p=>p.active).sort((a,b)=>a.n.localeCompare(b.n)))));
app.get('/api/products/:key',wrap(async(q,s)=>{const p=await findProduct(q.params.key);if(!p)throw fail(404,'Product not found');s.json(p)}));
const esc=v=>String(v).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
app.get(['/p/:key','/:key(RP-?[A-Za-z0-9]{6})'],wrap(async(q,s)=>{ // /p/RP-XXXXXX : opens the product page; adds a rich preview for WhatsApp/Facebook links
  const f=A('product.html');if(!f)throw fail(404,'Not found');
  let html=fs.readFileSync(f,'utf8');const p=await findProduct(q.params.key);
  if(p){
    const base=`${q.protocol}://${q.get('host')}`,im=p.images[0]||'',img=im?(im.startsWith('/')?base+im:im):base+'/favicon.png';
    const title=`${p.n} | ${STORE}`,desc=(p.desc||`Rs. ${Number(p.p).toLocaleString('en-US')} - order now at ${STORE}`).replace(/\s+/g,' ').slice(0,160);
    html=html.replace('<!--OG-->',`<title>${esc(title)}</title><meta property="og:type" content="product"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${esc(img)}"><meta property="og:url" content="${esc(base+'/'+p.sku)}"><meta name="twitter:card" content="summary_large_image">`);
  }
  s.type('html').send(html);
}));

/* ---------- WhatsApp Cloud API ---------- */
async function sendWA(o){
  const items=o.items.map(i=>`${i.n} x${i.q}`).join(' | '),addr=`${o.customer.address}, ${o.customer.city}`,tot=`Rs. ${o.total} (delivery Rs. ${o.fee}, ${o.customer.pay}${o.payStatus==='Paid'?', PAID':''})`;
  const body=E.WA_TEMPLATE
    ?{messaging_product:'whatsapp',to:E.OWNER_WA,type:'template',template:{name:E.WA_TEMPLATE,language:{code:E.WA_LANG||'en'},
       components:[{type:'body',parameters:[o.id,o.customer.name,o.customer.phone,addr,items,tot].map(t=>({type:'text',text:String(t).replace(/\s+/g,' ')}))}]}}
    :{messaging_product:'whatsapp',to:E.OWNER_WA,type:'text',text:{body:`NEW ORDER ${o.id}\nName: ${o.customer.name}\nPhone: ${o.customer.phone}\nAddress: ${addr}\nNote: ${o.customer.note||'-'}\n\n${o.items.map(i=>`- ${i.n} (${i.sku}) x${i.q} = Rs. ${i.p*i.q}`).join('\n')}\n\nDelivery: Rs. ${o.fee}\nTOTAL: Rs. ${o.total}\nPayment: ${o.customer.pay}${o.payStatus==='Paid'?' - PAID ONLINE':''}`}};
  const r=await fetch(`https://graph.facebook.com/${E.WA_API_VERSION||'v23.0'}/${E.WA_PHONE_ID}/messages`,{method:'POST',headers:{Authorization:`Bearer ${E.WA_TOKEN}`,'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!r.ok)throw new Error(await r.text());
}

/* ---------- coupons ---------- */
const normCode=v=>String(v||'').toUpperCase().replace(/[^A-Z0-9_-]/g,'').slice(0,24);
function couponDiscount(c,sub){
  if(!c||!c.active)return {ok:false,msg:'This coupon code is not valid'};
  if(c.expires&&Date.now()>c.expires)return {ok:false,msg:'This coupon has expired'};
  if(c.maxUses&&(c.used||0)>=c.maxUses)return {ok:false,msg:'This coupon has been fully used'};
  if(c.minOrder&&sub<c.minOrder)return {ok:false,msg:`Spend at least Rs. ${Number(c.minOrder).toLocaleString('en-US')} to use this coupon`};
  const d=c.type==='percent'?Math.floor(sub*Math.min(c.value,100)/100):Math.min(c.value,sub);
  return d>0?{ok:true,discount:d}:{ok:false,msg:'This coupon cannot be applied to this order'};
}
app.post('/api/coupon/check',limit(30),wrap(async(q,s)=>{
  const code=normCode(q.body.code),sub=Math.max(0,Math.floor(+q.body.subtotal||0)),d=await C.doc(code||'x').get(),c=d.exists?d.data():null,r=couponDiscount(c,sub);
  if(!r.ok)throw fail(400,r.msg);
  s.json({code,discount:r.discount,label:c.type==='percent'?`${c.value}% off`:`Rs. ${c.value} off`});
}));
/* cancels an order inside a transaction: puts stock back and frees the coupon use */
async function cancelTx(t,ref,o,extra={}){
  const ps=await Promise.all(o.items.map(i=>t.get(P.doc(String(i.id))))),cs=o.coupon?await t.get(C.doc(o.coupon)):null;
  ps.forEach((p,k)=>p.exists&&t.update(p.ref,{stock:p.data().stock+o.items[k].q}));
  if(cs&&cs.exists)t.update(cs.ref,{used:Math.max(0,(cs.data().used||0)-1)});
  t.update(ref,{status:'Cancelled',...extra});
}

/* ---------- customer orders ---------- */
const guestCap=(q,s,n)=>q.user?n():limit(5,3600000)(q,s,n); // visitors without an account: 5 orders per hour per address
app.post('/api/orders',optAuth,guestCap,limit(20),wrap(async(q,s)=>{
  if(eff().paused)throw fail(400,'We are not taking new orders right now. Please check back soon.');
  const c=q.body.customer||{},cu={name:clean(c.name,80),phone:clean(c.phone,20),address:clean(c.address,200),city:clean(c.city,60),pay:['Cash on Delivery','Bank Transfer','Online Payment'].includes(c.pay)?c.pay:'Cash on Delivery',note:clean(c.note,200)};
  if(!cu.name||!cu.phone||!cu.address||!cu.city)throw fail(400,'Please fill in all details');
  const ph=normPhone(cu.phone);if(!ph)throw fail(400,'Enter a valid mobile number, like 0771234567');cu.phone=ph;
  const guest=!q.user,email=guest?clean(c.email,120).toLowerCase():(q.user.email||'');
  if(email&&!/^\S+@\S+\.\S+$/.test(email))throw fail(400,'Enter a valid email address');cu.email=email;
  const online=cu.pay==='Online Payment';if(online&&!PH.on)throw fail(400,'Online payment is not available right now');
  if(online&&!email)throw fail(400,'Please enter your email address to pay by card');
  const want=new Map();
  for(const i of (Array.isArray(q.body.items)?q.body.items:[]).slice(0,50)){const n=Math.min(99,Math.floor(+i.q)),id=String(i.id);if(n>0&&/^[a-z0-9]+$/i.test(id))want.set(id,(want.get(id)||0)+n)}
  if(!want.size)throw fail(400,'Your cart is empty');
  const code=normCode(q.body.coupon);
  const o=await db.runTransaction(async t=>{
    const ids=[...want.keys()],snaps=await Promise.all(ids.map(id=>t.get(P.doc(id)))),items=[],ups=[];
    const cs=code?await t.get(C.doc(code)):null,prev=code?await t.get(guest?O.where('customer.phone','==',cu.phone).where('coupon','==',code):O.where('uid','==',q.user.uid).where('coupon','==',code)):null;
    snaps.forEach((d,k)=>{if(!d.exists)throw fail(400,'A product is no longer available');const p=shape(d.data()),n=want.get(ids[k]);
      if(!p.active)throw fail(400,'A product is no longer available');
      if(p.stock<n)throw fail(400,`${p.n}: only ${p.stock} left in stock`);
      items.push({id:p.id,sku:p.sku,n:p.n,p:p.p,q:n,img:p.images[0]||''});ups.push([d.ref,p.stock-n])});
    const sub=items.reduce((a,i)=>a+i.p*i.q,0);let discount=0;
    if(code){const c=cs.exists?cs.data():null,r=couponDiscount(c,sub);if(!r.ok)throw fail(400,r.msg);
      if(prev.docs.some(x=>x.data().status!=='Cancelled'))throw fail(400,'You have already used this coupon');
      discount=r.discount;t.update(cs.ref,{used:(c.used||0)+1})}
    ups.forEach(([ref,st])=>t.update(ref,{stock:st}));
    const net=sub-discount,fee=delivery(net);
    const o={id:'ORD'+Date.now().toString().slice(-6)+crypto.randomInt(10,99),uid:guest?'':q.user.uid,login:guest?'guest':(q.user.email||q.user.uid),claimToken:guest?crypto.randomBytes(12).toString('hex'):'',customer:cu,items,sub,discount,coupon:discount?code:'',fee,total:net+fee,status:'Placed',payStatus:online?'Pending':'',waSent:false,createdAt:Date.now()};
    t.set(O.doc(o.id),o);return o});
  if(!guest){const pd=await U.doc(q.user.uid).get();if(!pd.exists)await U.doc(q.user.uid).set({name:cu.name,phone:cu.phone,address:cu.address,city:cu.city,email:q.user.email||'',updatedAt:Date.now()},{merge:true})}
  if(online){o.payForm=payForm(o,q,q.user)} // WhatsApp alert is sent once the payment is confirmed
  else{try{await sendWA(o);await O.doc(o.id).update({waSent:true});o.waSent=true}catch(e){console.error('WhatsApp failed:',e.message)}}
  s.json(o);
}));
app.post('/api/orders/:id/cancel',need,limit(20),wrap(async(q,s)=>{
  const ref=O.doc(q.params.id);
  await db.runTransaction(async t=>{
    const d=await t.get(ref);if(!d.exists)throw fail(404,'Order not found');const o=d.data();
    if(o.uid!==q.user.uid)throw fail(403,'Not allowed');
    if(o.status!=='Placed')throw fail(400,'This order can no longer be cancelled here. Please contact us on WhatsApp.');
    if(o.payStatus==='Paid')throw fail(400,'This order is already paid. Please contact us on WhatsApp to cancel it.');
    await cancelTx(t,ref,o,{cancelledBy:'customer'});
  });
  s.json({ok:true});
}));
app.get('/api/orders',need,wrap(async(q,s)=>{
  const sn=await O.where('uid','==',q.user.uid).get();
  s.json(sn.docs.map(d=>d.data()).sort((a,b)=>b.createdAt-a.createdAt));
}));

/* ---------- PayHere online payment ---------- */
function payForm(o,q,user){
  const base=(E.SITE_URL||`${q.protocol}://${q.get('host')}`).replace(/\/$/,''),amount=Number(o.total).toFixed(2),[first,...rest]=o.customer.name.split(/\s+/);
  const fields={merchant_id:PH.id,return_url:`${base}${o.uid?'/orders.html?new=':'/thanks.html?id='}${o.id}&paid=1`,cancel_url:`${base}${o.uid?'/orders.html?new=':'/thanks.html?id='}${o.id}&cancelled=1`,notify_url:`${base}/api/payhere/notify`,
    order_id:o.id,items:`${STORE} order ${o.id}`,currency:'LKR',amount,first_name:first,last_name:rest.join(' ')||first,email:(user&&user.email)||o.customer.email||'',phone:o.customer.phone,address:o.customer.address,city:o.customer.city,country:'Sri Lanka',custom_1:o.uid};
  fields.hash=md5u(PH.id+o.id+amount+'LKR'+md5u(PH.secret));
  return {action:PH.sandbox?'https://sandbox.payhere.lk/pay/checkout':'https://www.payhere.lk/pay/checkout',fields};
}
/* checks a PayHere server callback; returns {ok,status,update} */
function verifyNotify(b,o){
  const sig=md5u(String(b.merchant_id)+b.order_id+b.payhere_amount+b.payhere_currency+b.status_code+md5u(PH.secret));
  if(String(b.merchant_id)!==String(PH.id)||sig!==String(b.md5sig||'').toUpperCase())return {ok:false,status:400,msg:'bad signature'};
  if(!o)return {ok:false,status:404,msg:'order not found'};
  if(Number(b.payhere_amount).toFixed(2)!==Number(o.total).toFixed(2)||b.payhere_currency!=='LKR')return {ok:false,status:400,msg:'amount mismatch'};
  const st={'2':'Paid','0':'Pending','-1':'Cancelled','-2':'Failed','-3':'Chargedback'}[String(b.status_code)];
  if(!st||(o.payStatus==='Paid'&&st!=='Chargedback'))return {ok:true,status:200,update:null};
  return {ok:true,status:200,update:{payStatus:st,payId:String(b.payment_id||''),payAt:Date.now()}};
}
app.post('/api/payhere/notify',express.urlencoded({extended:false,limit:'20kb'}),wrap(async(q,s)=>{
  if(!PH.on)return s.status(404).end();
  const b=q.body||{},ref=O.doc(String(b.order_id||'x')),d=await ref.get(),r=verifyNotify(b,d.exists?d.data():null);
  if(!r.ok)return s.status(r.status).end(r.msg);
  if(r.update){
    await ref.update(r.update);
    if(r.update.payStatus==='Paid'){try{await sendWA({...d.data(),...r.update});await ref.update({waSent:true})}catch(e){console.error('WhatsApp failed:',e.message)}}
  }
  s.end('OK');
}));
app.post('/api/orders/:id/pay',need,wrap(async(q,s)=>{ // "Pay now" again for an unpaid online order
  if(!PH.on)throw fail(400,'Online payment is not available right now');
  const d=await O.doc(q.params.id).get();if(!d.exists)throw fail(404,'Order not found');const o=d.data();
  if(o.uid!==q.user.uid)throw fail(403,'Not allowed');
  if(o.customer.pay!=='Online Payment'||o.payStatus==='Paid'||o.status==='Cancelled')throw fail(400,'This order cannot be paid online');
  s.json(payForm(o,q,q.user));
}));

/* ---------- guest orders: placed without an account, linked to Google later ---------- */
const same=(a,b)=>{a=Buffer.from(String(a));b=Buffer.from(String(b));return a.length===b.length&&crypto.timingSafeEqual(a,b)};
const guestOrder=async(id,token)=>{const d=await O.doc(String(id||'x')).get();if(!d.exists)throw fail(404,'Order not found');const o=d.data();
  if(o.uid)throw fail(409,'This order is already linked to an account');if(!o.claimToken||!same(o.claimToken,token))throw fail(403,'Not allowed');return o};
app.post('/api/guest/order/status',limit(60),wrap(async(q,s)=>{const o=await guestOrder(q.body.id,q.body.token);s.json({id:o.id,total:o.total,status:o.status,pay:o.customer.pay,payStatus:o.payStatus||''})}));
app.post('/api/guest/order/pay',limit(20),wrap(async(q,s)=>{
  if(!PH.on)throw fail(400,'Online payment is not available right now');
  const o=await guestOrder(q.body.id,q.body.token);
  if(o.customer.pay!=='Online Payment'||o.payStatus==='Paid'||o.status==='Cancelled')throw fail(400,'This order cannot be paid online');
  s.json(payForm(o,q,null));
}));
app.post('/api/orders/claim',need,limit(20),wrap(async(q,s)=>{
  const claimed=[];
  for(const x of (Array.isArray(q.body.orders)?q.body.orders:[]).slice(0,20)){try{const o=await guestOrder(x.id,x.token);await O.doc(o.id).update({uid:q.user.uid,login:q.user.email||q.user.uid,claimToken:''});claimed.push(o.id)}catch(e){}}
  s.json({claimed});
}));

/* ---------- invoice PDF ---------- */
function drawInvoice(doc,o){
  const L=48,R=547,ac='#d4470d',ink='#1c1b19',mu='#6c6a65',money=n=>'Rs. '+Number(n).toLocaleString('en-US');
  const lg=A('logo-full-dark.png');
  if(lg)doc.image(lg,L,36,{height:70});else doc.font('Helvetica-Bold').fontSize(20).fillColor(ink).text(STORE,L,44);
  doc.font('Helvetica-Bold').fontSize(26).fillColor(ink).text('INVOICE',L,42,{width:R-L,align:'right'});
  doc.font('Helvetica').fontSize(10).fillColor(mu).text(`No. ${o.id}`,L,76,{width:R-L,align:'right'});
  doc.text(new Date(o.createdAt).toLocaleString('en-GB',{timeZone:'Asia/Colombo',dateStyle:'medium',timeStyle:'short'}),L,90,{width:R-L,align:'right'});
  doc.moveTo(L,120).lineTo(R,120).lineWidth(1.5).strokeColor(ac).stroke();
  let y=138;
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(mu).text('BILLED TO',L,y).text('PAYMENT',330,y);
  doc.font('Helvetica-Bold').fontSize(11).fillColor(ink).text(o.customer.name,L,y+14,{width:250});
  doc.font('Helvetica').fontSize(10.5).text(o.customer.phone,L,doc.y+2,{width:250}).text(`${o.customer.address}, ${o.customer.city}`,L,doc.y+2,{width:250});
  const leftEnd=doc.y;
  doc.font('Helvetica').fontSize(10.5).fillColor(ink).text(o.customer.pay,330,y+14,{width:217}).text(`Order status: ${o.status}`,330,doc.y+2,{width:217});
  if(o.customer.pay==='Online Payment')doc.text(`Payment: ${o.payStatus==='Paid'?'PAID':'Awaiting payment'}`,330,doc.y+2,{width:217});
  if(o.customer.note)doc.fillColor(mu).fontSize(9.5).text(`Note: ${o.customer.note}`,330,doc.y+2,{width:217});
  y=Math.max(leftEnd,doc.y)+26;
  const head=yy=>{doc.rect(L,yy,R-L,24).fill('#f1ede6');doc.font('Helvetica-Bold').fontSize(8.5).fillColor(ink).text('ITEM',L+10,yy+8).text('QTY',318,yy+8,{width:40,align:'right'}).text('UNIT PRICE',366,yy+8,{width:80,align:'right'}).text('AMOUNT',452,yy+8,{width:R-452-10,align:'right'});return yy+32};
  y=head(y);
  for(const i of o.items){
    doc.font('Helvetica').fontSize(10.5);const h=doc.heightOfString(i.n,{width:250});
    if(y+h+34>770){doc.addPage();y=head(48)}
    doc.fillColor(ink).text(i.n,L+10,y,{width:250});
    doc.fontSize(8.5).fillColor(mu).text(`SKU ${i.sku||'-'}`,L+10,y+h+1,{width:250});
    doc.font('Helvetica').fontSize(10.5).fillColor(ink).text(String(i.q),318,y,{width:40,align:'right'}).text(money(i.p),366,y,{width:80,align:'right'}).text(money(i.p*i.q),452,y,{width:R-452-10,align:'right'});
    y+=h+24;doc.moveTo(L,y-8).lineTo(R,y-8).lineWidth(.5).strokeColor('#e5e2dc').stroke();
  }
  if(y+110>780){doc.addPage();y=48}
  const row=(lab,val,yy,bold)=>{doc.font(bold?'Helvetica-Bold':'Helvetica').fontSize(bold?13:10.5).fillColor(bold?ac:ink).text(lab,330,yy,{width:110}).text(val,440,yy,{width:R-440-10,align:'right'})};
  row('Subtotal',money(o.sub??o.total-(o.fee||0)),y+4);row('Delivery',o.fee?money(o.fee):'Free',y+22);
  doc.moveTo(330,y+42).lineTo(R,y+42).lineWidth(1).strokeColor(ink).stroke();
  row('Total',money(o.total),y+50,true);
  doc.font('Helvetica').fontSize(10).fillColor(mu).text(`Thank you for shopping with ${STORE}.`,L,y+110,{width:R-L,align:'center'});
  if(E.OWNER_WA)doc.text(`Questions about your order? WhatsApp +${E.OWNER_WA}`,L,y+126,{width:R-L,align:'center'});
}
app.get('/api/orders/:id/invoice',need,wrap(async(q,s)=>{
  const d=await O.doc(q.params.id).get();if(!d.exists)throw fail(404,'Order not found');const o=d.data();
  if(o.uid!==q.user.uid&&!isAdmin(q.user))throw fail(403,'Not allowed');
  s.set({'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="${o.id}-invoice.pdf"`});
  const doc=new PDFDocument({size:'A4',margin:48,info:{Title:`Invoice ${o.id}`,Author:STORE}});
  doc.pipe(s);drawInvoice(doc,o);doc.end();
}));

/* ---------- admin ---------- */
const prod=b=>({n:clean(b.n,100),p:Math.max(0,Math.round(+b.p||0)),old:Math.round(+b.old||0)>Math.round(+b.p||0)?Math.round(+b.old):0,c:clean(b.c,40)||'General',desc:text(b.desc,3000),specs:text(b.specs,1000),
  images:(Array.isArray(b.images)?b.images:[]).map(x=>String(x).trim()).filter(okImg).slice(0,8),stock:Math.max(0,Math.floor(+b.stock||0)),active:b.active!==false});
app.get('/api/admin/products',need,adm,wrap(async(q,s)=>s.json((await allProducts()).sort((a,b)=>a.n.localeCompare(b.n)))));
app.post('/api/admin/products',need,adm,wrap(async(q,s)=>{
  const d=prod(q.body);if(!d.n||!d.p)throw fail(400,'Name and price are required');
  let id=String(q.body.id||''),sku,createdAt=Date.now();
  if(id){if(!/^[a-z0-9]+$/i.test(id))throw fail(400,'Bad id');const old=await P.doc(id).get();if(!old.exists)throw fail(404,'Product not found');const o=shape(old.data());sku=o.sku;createdAt=o.createdAt||0;await dropImages(o.images.filter(u=>!d.images.includes(u)))}
  else{const k=code();id='RP'+k;sku='RP-'+k}
  await P.doc(id).set({id,sku,createdAt,...d});s.json({id,sku});
}));
app.delete('/api/admin/products/:id',need,adm,wrap(async(q,s)=>{
  const r=P.doc(q.params.id),d=await r.get();if(d.exists)await dropImages(shape(d.data()).images);await r.delete();s.json({ok:true});
}));
app.get('/api/admin/orders',need,adm,wrap(async(q,s)=>{const sn=await O.orderBy('createdAt','desc').limit(200).get();s.json(sn.docs.map(d=>d.data()))}));
app.post('/api/admin/orders/:id/ship',need,adm,wrap(async(q,s)=>{ // save courier + waybill (manual for now; an API call can be added here later)
  const courier=clean(q.body.courier,40),waybill=clean(q.body.waybill,40);
  if(!/^[A-Za-z0-9-]{3,40}$/.test(waybill))throw fail(400,'Enter a valid waybill number');
  const ref=O.doc(q.params.id),d=await ref.get();if(!d.exists)throw fail(404,'Order not found');const o=d.data();
  if(o.status==='Cancelled')throw fail(400,'A cancelled order cannot be shipped');
  const upd={courier,waybill,shippedAt:Date.now()};if(['Placed','Confirmed'].includes(o.status))upd.status='Shipped';
  await ref.update(upd);s.json({ok:true});
}));
app.post('/api/admin/orders/:id/status',need,adm,wrap(async(q,s)=>{
  const st=q.body.status;if(!STAT.includes(st))throw fail(400,'Bad status');
  const ref=O.doc(q.params.id);
  await db.runTransaction(async t=>{
    const d=await t.get(ref);if(!d.exists)throw fail(404,'Order not found');const o=d.data();
    if(o.status==='Cancelled')throw fail(400,'A cancelled order cannot be changed');
    if(st==='Cancelled')await cancelTx(t,ref,o);else t.update(ref,{status:st});
  });
  s.json({ok:true});
}));

/* ---------- reviews (verified buyers only) ---------- */
const shortName=n=>{const p=String(n||'').trim().split(/\s+/).filter(Boolean);return p.length?p[0]+(p[1]?' '+p[1][0]+'.':''):'Customer'};
async function recalc(pid){const sn=await R.where('pid','==',pid).get(),n=sn.size,avg=n?sn.docs.reduce((a,d)=>a+d.data().rating,0)/n:0;await P.doc(pid).update({rating:Math.round(avg*10)/10,rc:n}).catch(()=>{})}
const delivered=async(uid,pid)=>(await O.where('uid','==',uid).where('status','==','Delivered').get()).docs.some(d=>d.data().items.some(i=>i.id===pid));
app.get('/api/products/:key/reviews',optAuth,wrap(async(q,s)=>{
  const p=await findProduct(q.params.key);if(!p)throw fail(404,'Product not found');
  const sn=await R.where('pid','==',p.id).get(),list=sn.docs.map(d=>d.data()).sort((a,b)=>b.createdAt-a.createdAt).slice(0,50).map(r=>({name:r.name,rating:r.rating,text:r.text,createdAt:r.createdAt}));
  s.json({reviews:list,rating:p.rating||0,count:p.rc||0,canReview:!!q.user&&await delivered(q.user.uid,p.id)});
}));
app.post('/api/reviews',need,limit(10),wrap(async(q,s)=>{
  const pid=String(q.body.pid||''),rating=Math.floor(+q.body.rating);
  if(!/^[a-z0-9]+$/i.test(pid)||!(rating>=1&&rating<=5))throw fail(400,'Please choose a star rating');
  if(!(await P.doc(pid).get()).exists)throw fail(404,'Product not found');
  if(!(await delivered(q.user.uid,pid)))throw fail(403,'Only customers who have received this product can leave a review');
  await R.doc(pid+'_'+q.user.uid).set({pid,uid:q.user.uid,name:shortName(q.user.name||(q.user.email||'').split('@')[0]),rating,text:text(q.body.text,500),createdAt:Date.now()});
  await recalc(pid);s.json({ok:true});
}));
app.get('/api/admin/reviews',need,adm,wrap(async(q,s)=>{const sn=await R.orderBy('createdAt','desc').limit(100).get(),ps=new Map((await allProducts()).map(p=>[p.id,p.n]));s.json(sn.docs.map(d=>({id:d.id,...d.data(),product:ps.get(d.data().pid)||d.data().pid})))}));
app.delete('/api/admin/reviews/:id',need,adm,wrap(async(q,s)=>{const r=R.doc(q.params.id),d=await r.get();if(d.exists){await r.delete();await recalc(d.data().pid)}s.json({ok:true})}));

/* ---------- admin: coupons, dashboard numbers, CSV export ---------- */
app.get('/api/admin/coupons',need,adm,wrap(async(q,s)=>s.json((await C.get()).docs.map(d=>d.data()).sort((a,b)=>String(a.code).localeCompare(b.code)))));
app.post('/api/admin/coupons',need,adm,wrap(async(q,s)=>{
  const code=normCode(q.body.code),type=q.body.type==='fixed'?'fixed':'percent',value=Math.max(0,Math.round(+q.body.value||0));
  if(code.length<3)throw fail(400,'Coupon code must be at least 3 letters or numbers');
  if(!value||(type==='percent'&&value>100))throw fail(400,type==='percent'?'Percent must be between 1 and 100':'Enter the discount amount');
  const old=await C.doc(code).get(),exp=q.body.expires?new Date(q.body.expires+'T23:59:59+05:30').getTime():0;
  await C.doc(code).set({code,type,value,minOrder:Math.max(0,Math.round(+q.body.minOrder||0)),maxUses:Math.max(0,Math.floor(+q.body.maxUses||0)),expires:Number.isFinite(exp)?exp:0,active:q.body.active!==false,used:old.exists?(old.data().used||0):0});
  s.json({ok:true});
}));
app.delete('/api/admin/coupons/:code',need,adm,wrap(async(q,s)=>{await C.doc(normCode(q.params.code)||'x').delete();s.json({ok:true})}));
app.get('/api/admin/stats',need,adm,wrap(async(q,s)=>{
  const os=(await O.orderBy('createdAt','desc').limit(1000).get()).docs.map(d=>d.data()),off=330*60000,day=ms=>Math.floor((ms+off)/86400000),today=day(Date.now());
  const live=os.filter(o=>o.status!=='Cancelled'),sum=a=>a.reduce((x,o)=>x+o.total,0),inDays=n=>live.filter(o=>day(o.createdAt)>today-n),agg=a=>({orders:a.length,revenue:sum(a)});
  const days=Array.from({length:7},(_,i)=>{const d=today-6+i,l=live.filter(o=>day(o.createdAt)===d);return {day:new Date(d*86400000).toISOString().slice(5,10),orders:l.length,revenue:sum(l)}});
  const byStatus={};os.forEach(o=>{byStatus[o.status]=(byStatus[o.status]||0)+1});
  const top={};inDays(30).forEach(o=>o.items.forEach(i=>{const t=top[i.id]||(top[i.id]={n:i.n,sku:i.sku,q:0,rev:0});t.q+=i.q;t.rev+=i.q*i.p}));
  let customers=0;try{customers=(await U.count().get()).data().count}catch(e){}
  s.json({today:agg(inDays(1)),week:agg(inDays(7)),month:agg(inDays(30)),days,byStatus,customers,awaitingPayment:live.filter(o=>o.payStatus==='Pending').length,
    top:Object.values(top).sort((a,b)=>b.q-a.q).slice(0,5),low:(await allProducts()).filter(p=>p.active&&p.stock<=5).sort((a,b)=>a.stock-b.stock).slice(0,10).map(p=>({n:p.n,sku:p.sku,stock:p.stock}))});
}));
app.get('/api/admin/orders.csv',need,adm,wrap(async(q,s)=>{
  const cell=v=>{v=String(v??'').replace(/"/g,'""');return /^[=+\-@\t\r]/.test(v)?`"'${v}"`:`"${v}"`}; // stops spreadsheet formula injection
  const rows=[['Order ID','Date','Name','Phone','Address','City','Items','Total','COD amount','Payment','Payment status','Status','Courier','Waybill']];
  (await O.orderBy('createdAt','desc').limit(1000).get()).docs.forEach(d=>{const o=d.data();rows.push([o.id,new Date(o.createdAt).toLocaleString('en-GB',{timeZone:'Asia/Colombo'}),o.customer.name,o.customer.phone,o.customer.address,o.customer.city,o.items.map(i=>`${i.n} x${i.q}`).join('; '),o.total,o.customer.pay==='Cash on Delivery'?o.total:0,o.customer.pay,o.payStatus||'',o.status,o.courier||'',o.waybill||''])});
  s.set({'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="orders.csv"'});
  s.send('\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n'));
}));

app.get('/api/admin/settings',need,adm,(q,s)=>s.json(eff()));
app.post('/api/admin/settings',need,adm,wrap(async(q,s)=>{
  const b=q.body||{},n=v=>Math.max(0,Math.round(+v||0)),tu=String(b.trackUrl||'').trim();
  const d={fee:n(b.fee),freeOver:n(b.freeOver),announce:clean(b.announce,200),paused:!!b.paused,courier:clean(b.courier,40),trackUrl:/^https:\/\/\S{3,300}$/.test(tu)?tu:''};
  await S.set(d,{merge:true});SET={...SET,...d};s.json(eff());
}));
app.get('/api/admin/customers',need,adm,wrap(async(q,s)=>{
  const us=(await U.limit(500).get()).docs,os=(await O.orderBy('createdAt','desc').limit(1000).get()).docs.map(d=>d.data()).filter(o=>o.status!=='Cancelled'),agg={};
  os.forEach(o=>{const a=agg[o.uid]||(agg[o.uid]={n:0,spent:0,last:0});a.n++;a.spent+=o.total;a.last=Math.max(a.last,o.createdAt)});
  s.json(us.map(d=>({id:d.id,...d.data(),orders:(agg[d.id]||{}).n||0,spent:(agg[d.id]||{}).spent||0,last:(agg[d.id]||{}).last||0})).sort((a,b)=>b.spent-a.spent));
}));

/* ---------- promotion banners (home page slider) ---------- */
const BN=db.collection('banners'),okLink=u=>!u||/^\/(?!\/)[\w\-./?=&%#]*$/.test(u)||/^https:\/\/\S{4,300}$/.test(u);
const bsort=a=>a.sort((x,y)=>(x.order||0)-(y.order||0));
app.get('/api/banners',wrap(async(q,s)=>s.json(bsort((await BN.get()).docs.map(d=>d.data()).filter(b=>b.active)))));
app.get('/api/admin/banners',need,adm,wrap(async(q,s)=>s.json(bsort((await BN.get()).docs.map(d=>d.data())))));
app.post('/api/admin/banners',need,adm,wrap(async(q,s)=>{
  const b=q.body||{},image=String(b.image||'').trim(),link=String(b.link||'').trim();
  if(!okImg(image))throw fail(400,'Please upload a banner image');
  if(!okLink(link))throw fail(400,'The link must start with / or https://');
  const id=String(b.id||'')||'b'+crypto.randomBytes(4).toString('hex');if(!/^[a-z0-9]+$/i.test(id))throw fail(400,'Bad id');
  const old=await BN.doc(id).get();if(old.exists&&old.data().image!==image)await dropImages([old.data().image]);
  await BN.doc(id).set({id,image,title:clean(b.title,80),text:clean(b.text,160),btn:clean(b.btn,30),link,order:Math.round(+b.order||0),active:b.active!==false});
  s.json({id});
}));
app.delete('/api/admin/banners/:id',need,adm,wrap(async(q,s)=>{const r=BN.doc(q.params.id),d=await r.get();if(d.exists){await dropImages([d.data().image]);await r.delete()}s.json({ok:true})}));

/* ---------- search engines ---------- */
app.get('/robots.txt',(q,s)=>s.type('text/plain').send(`User-agent: *\nDisallow: /admin.html\nDisallow: /api/\nSitemap: ${base(q)}/sitemap.xml\n`));
app.get('/sitemap.xml',wrap(async(q,s)=>{
  const b=base(q),u=['/','/about.html','/terms.html','/privacy.html','/returns.html',...(await allProducts()).filter(p=>p.active).map(p=>'/'+p.sku)];
  s.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${u.map(x=>`<url><loc>${esc(b+x)}</loc></url>`).join('')}</urlset>`);
}));

app.listen(E.PORT||3000,()=>console.log(`${STORE} running on http://localhost:${E.PORT||3000}`));
