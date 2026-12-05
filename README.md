# RP Store (Firebase Auth + WhatsApp Cloud API)

## 1. Firebase
1. console.firebase.google.com → project hadanna.
2. Authentication → Sign-in method → **Google** saha **Phone** enable karanna.
   Authentication → Settings → Authorized domains ekata oyage domain eka add karanna.
3. Firestore Database → Create (production mode).
4. Project settings → Web app add karala config eka `public/js/config.js` ekata damanna.
5. Project settings → Service accounts → Generate key → JSON eka **ekama line ekak** widiyata `.env` eke `FIREBASE_SERVICE_ACCOUNT` ekata damanna.

## 2. Email OTP
Gmail nam: Google account → 2-Step Verification on → App passwords → password eka `SMTP_PASS`, gmail eka `SMTP_USER`.

## 3. WhatsApp Cloud API (auto send)
1. developers.facebook.com → App (Business) → WhatsApp product add.
2. API Setup eken **Phone number ID** → `WA_PHONE_ID`. Permanent token (System User) → `WA_TOKEN`.
3. Message Templates → `new_order` (Utility, English) hadanna, body:
   `🛒 New order {{1}}
Name: {{2}}
Phone: {{3}}
Address: {{4}}
Items: {{5}}
Total: {{6}}`
   Approve wenna kalla inna (minutes-hours). Approve unata passe auto send wada.
4. Test number nam: recipient list ekata 94705808958 add karala verify karanna.

## 4. Run
```
cp .env.example .env   # fill karanna
npm install
npm start              # http://localhost:3000
```
Deploy: Render / Railway / VPS (Node 18+). Env vars dashboard eke danna, domain eka Firebase Authorized domains ekata add karanna.

## Notes
- Prices server eke (`server.js` PRODUCTS) – customer ta change karanna ba.
- Order eka Firestore `orders` collection eke save wenawa; WhatsApp fail unath order eka save wenawa (`waSent:false`).
- Email OTP codes memory eke thiyenne; server godak run karanawa nam Redis/Firestore use karanna.

---
# Aluth features (Full store version)
- **Admin panel**: `/admin.html` – products add/edit/delete (name, price, category, emoji/image URL, stock, hide/show), orders list, status wenas karanna (Placed → Confirmed → Shipped → Delivered / Cancelled), customer ta WhatsApp button. Cancel karoth stock eka ayeth ekathu wenawa.
- **Admin wenna**: `.env` eke `ADMIN_LOGINS=rpstoresrilanka@gmail.com` (phone nam `+94705808958`) dala, eka login wenna. Header eke "Admin" link eka enawa.
- **Stock**: order ekak place karanakota stock eka server eken kapenawa. Iwara unoth "Out of stock".
- **Delivery fee**: `.env` eke `DELIVERY_FEE`, `FREE_DELIVERY_OVER`. Store name: `STORE_NAME`.
- Product images: dan URL ekak (Imgur / Cloudinary wage). Photo upload one nam Firebase Storage passe add karanna puluwan.
- Sample products 5ka first run ekata hadenawa, `/admin.html` eken delete karala oyage products danna.
