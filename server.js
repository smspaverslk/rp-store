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
admin.initializeApp({credential:admin.credential.cert(JSON.parse(E.FIREBASE_SERVICE_ACCOUNT))});
const db=admin.firestore(),P=db.collection('products'),O=db.collection('orders'),IM=db.collection('images'),U=db.collection('users');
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
const delivery=sub=>FREE&&sub>=FREE?0:FEE;
const need=async(q,s,next)=>{try{q.user=await admin.auth().verifyIdToken((q.headers.authorization||'').replace('Bearer ',''));next()}catch{s.status(401).json({error:'Please log in'})}};
const adm=(q,s,next)=>isAdmin(q.user)?next():s.status(403).json({error:'Admin only'});
const allProducts=async()=>(await P.get()).docs.map(d=>shape(d.data()));
const findProduct=async key=>{const k=normKey(key);return (await allProducts()).find(p=>p.active&&(normKey(p.sku)===k||normKey(p.id)===k))};

/* sample products – first run only. Replace them from /admin.html */
const SEED=[['Wireless Earbuds',4500,'Electronics'],['Smart Watch',9800,'Electronics'],['Phone Cover',850,'Accessories'],['Backpack',3900,'Fashion'],['Water Bottle',1200,'Home']];
P.limit(1).get().then(async s=>{if(s.empty)for(const [n,p,c] of SEED){const k=code(),id='RP'+k;await P.doc(id).set({id,sku:'RP-'+k,n,p,c,desc:'',specs:'',images:[],stock:50,active:true})}}).catch(console.error);

const app=express();
app.set('trust proxy',1);
const jsonSmall=express.json({limit:'50kb'});
app.use((q,s,n)=>q.path==='/api/admin/images'?n():jsonSmall(q,s,n));

/* ---------- static files ---------- */
const pubDir=path.join(dir,'public');
if(fs.existsSync(pubDir))app.use(express.static(pubDir));
else app.use((q,s,n)=>{ // flat repo layout: everything uploaded to the repo root
  if(q.method!=='GET')return n();
  const p=q.path==='/'?'/index.html':q.path,f=path.basename(p);
  if(!/^[\w.-]+\.(html|css|js|png|svg|jpg|jpeg|webp|ico)$/i.test(f)||f==='server.js')return n();
  if(!(p==='/'+f||p==='/css/'+f||p==='/js/'+f))return n();
  const fp=path.join(dir,f);fs.existsSync(fp)?s.sendFile(fp):n();
});

app.get('/api/config',(q,s)=>s.json({name:STORE,fee:FEE,freeOver:FREE,wa:E.OWNER_WA||''}));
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
app.get('/p/:key',wrap(async(q,s)=>{ // /p/RP-XXXXXX : opens the product page; adds a rich preview for WhatsApp/Facebook links
  const f=A('product.html');if(!f)throw fail(404,'Not found');
  let html=fs.readFileSync(f,'utf8');const p=await findProduct(q.params.key);
  if(p){
    const base=`${q.protocol}://${q.get('host')}`,im=p.images[0]||'',img=im?(im.startsWith('/')?base+im:im):base+'/favicon.png';
    const title=`${p.n} | ${STORE}`,desc=(p.desc||`Rs. ${Number(p.p).toLocaleString('en-US')} - order now at ${STORE}`).replace(/\s+/g,' ').slice(0,160);
    html=html.replace('<!--OG-->',`<title>${esc(title)}</title><meta property="og:type" content="product"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${esc(img)}"><meta property="og:url" content="${esc(base+'/p/'+p.sku)}"><meta name="twitter:card" content="summary_large_image">`);
  }
  s.type('html').send(html);
}));

/* ---------- WhatsApp Cloud API ---------- */
async function sendWA(o){
  const items=o.items.map(i=>`${i.n} x${i.q}`).join(' | '),addr=`${o.customer.address}, ${o.customer.city}`,tot=`Rs. ${o.total} (delivery Rs. ${o.fee}, ${o.customer.pay})`;
  const body=E.WA_TEMPLATE
    ?{messaging_product:'whatsapp',to:E.OWNER_WA,type:'template',template:{name:E.WA_TEMPLATE,language:{code:E.WA_LANG||'en'},
       components:[{type:'body',parameters:[o.id,o.customer.name,o.customer.phone,addr,items,tot].map(t=>({type:'text',text:String(t).replace(/\s+/g,' ')}))}]}}
    :{messaging_product:'whatsapp',to:E.OWNER_WA,type:'text',text:{body:`NEW ORDER ${o.id}\nName: ${o.customer.name}\nPhone: ${o.customer.phone}\nAddress: ${addr}\nNote: ${o.customer.note||'-'}\n\n${o.items.map(i=>`- ${i.n} (${i.sku}) x${i.q} = Rs. ${i.p*i.q}`).join('\n')}\n\nDelivery: Rs. ${o.fee}\nTOTAL: Rs. ${o.total}\nPayment: ${o.customer.pay}`}};
  const r=await fetch(`https://graph.facebook.com/${E.WA_API_VERSION||'v23.0'}/${E.WA_PHONE_ID}/messages`,{method:'POST',headers:{Authorization:`Bearer ${E.WA_TOKEN}`,'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!r.ok)throw new Error(await r.text());
}

/* ---------- customer orders ---------- */
app.post('/api/orders',need,wrap(async(q,s)=>{
  const c=q.body.customer||{},cu={name:clean(c.name,80),phone:clean(c.phone,20),address:clean(c.address,200),city:clean(c.city,60),pay:['Cash on Delivery','Bank Transfer'].includes(c.pay)?c.pay:'Cash on Delivery',note:clean(c.note,200)};
  if(!cu.name||!cu.phone||!cu.address||!cu.city)throw fail(400,'Please fill in all details');
  const want=new Map();
  for(const i of (Array.isArray(q.body.items)?q.body.items:[]).slice(0,50)){const n=Math.min(99,Math.floor(+i.q)),id=String(i.id);if(n>0&&/^[a-z0-9]+$/i.test(id))want.set(id,(want.get(id)||0)+n)}
  if(!want.size)throw fail(400,'Your cart is empty');
  const o=await db.runTransaction(async t=>{
    const ids=[...want.keys()],snaps=await Promise.all(ids.map(id=>t.get(P.doc(id)))),items=[];
    snaps.forEach((d,k)=>{if(!d.exists)throw fail(400,'A product is no longer available');const p=shape(d.data()),n=want.get(ids[k]);
      if(!p.active)throw fail(400,'A product is no longer available');
      if(p.stock<n)throw fail(400,`${p.n}: only ${p.stock} left in stock`);
      items.push({id:p.id,sku:p.sku,n:p.n,p:p.p,q:n,img:p.images[0]||''});t.update(d.ref,{stock:p.stock-n})});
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
const prod=b=>({n:clean(b.n,100),p:Math.max(0,Math.round(+b.p||0)),c:clean(b.c,40)||'General',desc:text(b.desc,3000),specs:text(b.specs,1000),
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
