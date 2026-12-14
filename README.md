# RP Store

Online store: Google login (customers add their delivery details after first sign-in), product pages with photo galleries, cart, checkout,
order tracking, PDF invoices, WhatsApp order alerts, admin panel (/admin.html). English / Sinhala / Tamil, light and dark mode.

## Setup
1. Firebase: enable Google sign-in, create Firestore, put the web config in `public/js/config.js`.
2. Copy `.env.example` to `.env` and fill it in (service account JSON, store settings, admin login, WhatsApp).
3. `npm install` then `npm start`.

## Notes
- Product photos are uploaded from the admin panel and stored in Firestore (no paid storage plan needed).
- Every product gets an automatic SKU (RP-XXXXXX) and its own link: /p/RP-XXXXXX
- Delivery charge = DELIVERY_FEE, free above FREE_DELIVERY_OVER.
- WhatsApp auto-send needs WA_PHONE_ID and WA_TOKEN (Meta WhatsApp Cloud API). Until then orders are still saved.

## Features
Google login + profile, product pages with photo galleries and zoom, SKU links (/RP-XXXXXX), wishlist, cart with coupons and free-delivery bar,
checkout (cash on delivery, bank transfer, PayHere card payments), PDF invoices, order tracking with courier waybill, customer cancel,
verified-buyer reviews, admin dashboard / products / orders (CSV export) / coupons / reviews, About, Terms, Privacy and Returns pages,
English / Sinhala / Tamil, dark mode, Christmas theme (Dec 1 - Jan 6), installable on phones (PWA), sitemap.xml and robots.txt.
Optional settings: RETURN_DAYS, CONTACT_EMAIL, CONTACT_ADDRESS, COURIER_NAME, TRACK_URL, PAYHERE_* (see .env.example).
