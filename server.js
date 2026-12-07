import 'dotenv/config';
import express from 'express';
import admin from 'firebase-admin';
import nodemailer from 'nodemailer';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import {fileURLToPath} from 'url';

const E=process.env,dir=path.dirname(fileURLToPath(import.meta.url));
const STORE=E.STORE_NAME||'RP Store',FEE=+E.DELIVERY_FEE||0,FREE=+E.FREE_DELIVERY_OVER||0;
const ADMINS=(E.ADMIN_LOGINS||'').toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);
const STAT=['Placed','Confirmed','Shipped','Delivered','Cancelled'];
admin.initializeApp({credential:admin.credential.cert(JSON.parse(E.FIREBASE_SERVICE_ACCOUNT))});
const db=admin.firestore(),P=db.collection('products'),O=db.collection('orders');
const mailer=nodemailer.createTransport({host:E.SMTP_HOST,port:+E.SMTP_PORT||465,secure:(+E.SMTP_PORT||465)==465,auth:{user:E.SMTP_USER,pass:E.SMTP_PASS}});
const isAdmin=u=>ADMINS.includes((u.email||'').toLowerCase())||ADMINS.includes(u.phone_number||'');

/* sample products – first run ekata witharai. Passe /admin.html eken wenas karanna */
const SEED=[['Wireless Earbuds',4500,'Electronics','🎧'],['Smart Watch',9800,'Electronics','⌚'],['Phone Cover',850,'Accessories','📱'],['Backpack',3900,'Fashion','🎒'],['Water Bottle',1200,'Home','🧴']];
P.limit(1).get().then(async s=>{if(s.empty)for(const [n,p,c,e] of SEED){const id='p'+crypto.randomBytes(4).toString('hex');await P.doc(id).set({id,n,p,c,e,img:'',desc:'',stock:50,active:true})}}).catch(console.error);

const app=express();
app.use(express.json({limit:'50kb'}));
/* Static files: works with a public/ folder, or with all files uploaded flat in the repo root */
const pubDir=path.join(dir,'public');
if(fs.existsSync(pubDir))app.use(express.static(pubDir));
else{
  const FLAT={'/':'index.html','/index.html':'index.html','/login.html':'login.html','/cart.html':'cart.html','/checkout.html':'checkout.html','/orders.html':'orders.html','/admin.html':'admin.html','/css/style.css':'style.css','/js/app.js':'app.js','/js/config.js':'config.js','/js/i18n.js':'i18n.js','/logo.svg':'logo.svg','/logo.png':'logo.png'};
  app.get(Object.keys(FLAT),(q,s)=>{const f=path.join(dir,FLAT[q.path]);fs.existsSync(f)?s.sendFile(f):s.status(404).end()});
}
const fail=(http,message)=>Object.assign(new Error(message),{http});
const wrap=f=>(q,s)=>f(q,s).catch(e=>{console.error(e);s.status(e.http||500).json({error:e.http?e.message:'Server error'})});
const hash=c=>crypto.createHash('sha256').update(c).digest('hex');
const clean=(v,n=200)=>String(v??'').replace(/[\u0000-\u001f]/g,' ').trim().slice(0,n);
const need=async(q,s,next)=>{try{q.user=await admin.auth().verifyIdToken((q.headers.authorization||'').replace('Bearer ',''));next()}catch{s.status(401).json({error:'Please log in'})}};
const adm=(q,s,next)=>isAdmin(q.user)?next():s.status(403).json({error:'Admin only'});
const delivery=sub=>FREE&&sub>=FREE?0:FEE;

app.get('/api/config',(q,s)=>s.json({name:STORE,fee:FEE,freeOver:FREE,wa:E.OWNER_WA||'',logo:E.LOGO||'logo.svg'}));
app.get('/api/products',wrap(async(q,s)=>{const sn=await P.get();s.json(sn.docs.map(d=>d.data()).filter(p=>p.active).sort((a,b)=>a.n.localeCompare(b.n)))}));
app.get('/api/me',need,(q,s)=>s.json({admin:isAdmin(q.user)}));

/* ---------- Email OTP ---------- */
const otps=new Map();
app.post('/api/email-otp/send',wrap(async(q,s)=>{
  const email=clean(q.body.email,120).toLowerCase();
  if(!/^\S+@\S+\.\S+$/.test(email))throw fail(400,'Invalid email address');
  const o=otps.get(email);if(o&&Date.now()-o.last<60000)throw fail(429,'Please wait a minute before requesting another code');
  const code=String(crypto.randomInt(100000,1000000));
  otps.set(email,{h:hash(code),exp:Date.now()+600000,tries:0,last:Date.now()});
  await mailer.sendMail({from:`${STORE} <${E.SMTP_USER}>`,to:email,subject:`Your ${STORE} login code`,text:`Your OTP is ${code}. It expires in 10 minutes.`});
  s.json({ok:true});
}));
app.post('/api/email-otp/verify',wrap(async(q,s)=>{
  const email=clean(q.body.email,120).toLowerCase(),o=otps.get(email);
  if(!o||Date.now()>o.exp)throw fail(400,'Code expired. Please request a new one');
  if(++o.tries>5){otps.delete(email);throw fail(429,'Too many attempts. Please request a new code')}
  if(o.h!==hash(clean(q.body.code,6)))throw fail(400,'Incorrect code');
  otps.delete(email);
  let u;try{u=await admin.auth().getUserByEmail(email)}catch{u=await admin.auth().createUser({email,emailVerified:true})}
  s.json({token:await admin.auth().createCustomToken(u.uid)});
}));

/* ---------- WhatsApp Cloud API ---------- */
async function sendWA(o){
  const items=o.items.map(i=>`${i.n} x${i.q}`).join(' | '),addr=`${o.customer.address}, ${o.customer.city}`,tot=`Rs. ${o.total} (delivery Rs. ${o.fee}, ${o.customer.pay})`;
  const body=E.WA_TEMPLATE
    ?{messaging_product:'whatsapp',to:E.OWNER_WA,type:'template',template:{name:E.WA_TEMPLATE,language:{code:E.WA_LANG||'en'},
       components:[{type:'body',parameters:[o.id,o.customer.name,o.customer.phone,addr,items,tot].map(t=>({type:'text',text:String(t).replace(/\s+/g,' ')}))}]}}
    :{messaging_product:'whatsapp',to:E.OWNER_WA,type:'text',text:{body:`🛒 NEW ORDER ${o.id}\nName: ${o.customer.name}\nPhone: ${o.customer.phone}\nAddress: ${addr}\nNote: ${o.customer.note||'-'}\n\n${o.items.map(i=>`• ${i.n} x${i.q} = Rs. ${i.p*i.q}`).join('\n')}\n\nDelivery: Rs. ${o.fee}\nTOTAL: Rs. ${o.total}\nPayment: ${o.customer.pay}`}};
  const r=await fetch(`https://graph.facebook.com/v20.0/${E.WA_PHONE_ID}/messages`,{method:'POST',headers:{Authorization:`Bearer ${E.WA_TOKEN}`,'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!r.ok)throw new Error(await r.text());
}

/* ---------- Customer orders ---------- */
app.post('/api/orders',need,wrap(async(q,s)=>{
  const c=q.body.customer||{},cu={name:clean(c.name,80),phone:clean(c.phone,20),address:clean(c.address,200),city:clean(c.city,60),pay:['Cash on Delivery','Bank Transfer'].includes(c.pay)?c.pay:'Cash on Delivery',note:clean(c.note,200)};
  if(!cu.name||!cu.phone||!cu.address||!cu.city)throw fail(400,'Please fill in all details');
  const want=new Map();
  for(const i of (Array.isArray(q.body.items)?q.body.items:[]).slice(0,50)){const n=Math.min(99,Math.floor(+i.q));if(n>0&&/^[a-z0-9]+$/i.test(String(i.id)))want.set(String(i.id),(want.get(String(i.id))||0)+n)}
  if(!want.size)throw fail(400,'Your cart is empty');
  const o=await db.runTransaction(async t=>{
    const ids=[...want.keys()],snaps=await Promise.all(ids.map(id=>t.get(P.doc(id)))),items=[];
    snaps.forEach((d,k)=>{const p=d.data(),n=want.get(ids[k]);
      if(!d.exists||!p.active)throw fail(400,'A product is no longer available');
      if(p.stock<n)throw fail(400,`${p.n}: only ${p.stock} left in stock`);
      items.push({id:p.id,n:p.n,p:p.p,q:n});t.update(d.ref,{stock:p.stock-n})});
    const sub=items.reduce((a,i)=>a+i.p*i.q,0),fee=delivery(sub);
    const o={id:'ORD'+Date.now().toString().slice(-6)+crypto.randomInt(10,99),uid:q.user.uid,login:q.user.email||q.user.phone_number||q.user.uid,customer:cu,items,sub,fee,total:sub+fee,status:'Placed',waSent:false,createdAt:Date.now()};
    t.set(O.doc(o.id),o);return o});
  try{await sendWA(o);await O.doc(o.id).update({waSent:true});o.waSent=true}catch(e){console.error('WhatsApp failed:',e.message)}
  s.json(o);
}));
app.get('/api/orders',need,wrap(async(q,s)=>{
  const sn=await O.where('uid','==',q.user.uid).get();
  s.json(sn.docs.map(d=>d.data()).sort((a,b)=>b.createdAt-a.createdAt));
}));

/* ---------- Admin ---------- */
const prod=b=>({n:clean(b.n,80),p:Math.max(0,Math.round(+b.p||0)),c:clean(b.c,40)||'General',e:clean(b.e,4)||'📦',img:/^https?:\/\//.test(b.img)?clean(b.img,500):'',desc:clean(b.desc,500),stock:Math.max(0,Math.floor(+b.stock||0)),active:b.active!==false});
app.get('/api/admin/products',need,adm,wrap(async(q,s)=>{const sn=await P.get();s.json(sn.docs.map(d=>d.data()).sort((a,b)=>a.n.localeCompare(b.n)))}));
app.post('/api/admin/products',need,adm,wrap(async(q,s)=>{
  const id=q.body.id||'p'+crypto.randomBytes(4).toString('hex');if(!/^[a-z0-9]+$/i.test(id))throw fail(400,'Bad id');
  const d=prod(q.body);if(!d.n||!d.p)throw fail(400,'Name and price are required');
  await P.doc(id).set({id,...d});s.json({id});
}));
app.delete('/api/admin/products/:id',need,adm,wrap(async(q,s)=>{await P.doc(q.params.id).delete();s.json({ok:true})}));
app.get('/api/admin/orders',need,adm,wrap(async(q,s)=>{const sn=await O.orderBy('createdAt','desc').limit(200).get();s.json(sn.docs.map(d=>d.data()))}));
app.post('/api/admin/orders/:id/status',need,adm,wrap(async(q,s)=>{
  const st=q.body.status;if(!STAT.includes(st))throw fail(400,'Bad status');
  const ref=O.doc(q.params.id);
  await db.runTransaction(async t=>{
    const d=await t.get(ref);if(!d.exists)throw fail(404,'Order not found');const o=d.data();
    if(o.status==='Cancelled')throw fail(400,'A cancelled order cannot be changed');
    const ps=st==='Cancelled'?await Promise.all(o.items.map(i=>t.get(P.doc(String(i.id))))):[];
    ps.forEach((p,k)=>p.exists&&t.update(p.ref,{stock:p.data().stock+o.items[k].q}));
    t.update(ref,{status:st});
  });
  s.json({ok:true});
}));

app.listen(E.PORT||3000,()=>console.log(`${STORE} running on http://localhost:${E.PORT||3000}`));
