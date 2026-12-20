# Ketmon UZ — ish beruvchi va ishchilarni bog'lovchi botlar

Bitta loyiha ichida ikkita Telegram bot (bitta MongoDB bazasi bilan):

| Bot | Vazifasi |
|---|---|
| **Mijoz boti** | E'lon joylash, tezkor buyurtma, tahrirlash, ishga yozilganlarni ko'rish, qayta e'lon, profil, ishchini rag'batlantirish. Admin tasdiqlash ham shu botda. |
| **Ishga yozilish boti** | Kanaldagi «Ishga yozilish» tugmasidan keladi: ro'yxatdan o'tish, ishga yozilish, balans, taklif havolasi, ishni bekor qilish, kech qoldim. |

## 1. Tayyorlash (lokal kompyuterda)

1. **Node.js 18+** va **MongoDB** (lokal, `mongodb://127.0.0.1:27017`) o'rnatilgan bo'lsin.
2. @BotFather orqali **2 ta bot** yarating va tokenlarni oling.
3. **Kanal** yarating va **Mijoz botini kanalga ADMIN qiling** (xabar yozish va o'chirish huquqi bilan).
4. O'z Telegram ID'ingizni @userinfobot orqali bilib oling.

```bash
npm install
cp .env.example .env     # Windows: copy .env.example .env
# .env ni to'ldiring (tokenlar, CHANNEL_ID, ADMIN_IDS, MAIN_ADMIN_ID, karta)
npm start
```

Faqat bittasini ishga tushirish: `npm run client` yoki `npm run worker`.

## 2. Ish jarayoni (qisqacha)

1. Mijoz «➕ Ish qo'shish» / «⚡️ Tezkor buyurtma» orqali e'lon beradi.
2. E'lon **adminlarga** (`ADMIN_IDS`) tugmalar bilan boradi: ✅ Tasdiqlash / ❌ Rad etish.
   Mijozdagi «⏰ Admin kechikmoqda» tugmasi **bosh adminga** (`MAIN_ADMIN_ID`) eslatma yuboradi.
3. Tasdiqlangach e'lon **kanalga** chiqadi, pastida «✅ Ishga yozilish» tugmasi (Ishga yozilish botiga o'tkazadi).
4. Ishchi yoziladi:
   - balansda `SIGNUP_FEE` bo'lsa — pul darhol yechiladi;
   - bo'lmasa — chek (rasm) yuboradi, admin tasdiqlagach avtomatik yoziladi.
5. Mijozga yangi ishchi (ism, telefon, yosh) haqida xabar boradi; ishchiga mijoz telefoni va lokatsiya yuboriladi.
6. Joylar to'lganda e'lon avtomatik «🔴 Yopildi» bo'ladi, kimdir bekor qilsa — qayta ochiladi.

### Qo'shimcha mantiq (o'zim qo'shdim)
- Hamma holat (sessiya) MongoDB'da — bot qayta ishga tushsa ham jarayon yo'qolmaydi.
- Ortiqcha yozilib ketishdan himoya (atomik hisoblash), bir ishchi bir ishga ikki marta yozila olmaydi.
- To'lov tasdiqlanguncha ish to'lib qolsa — pul avtomatik **balansga** qaytariladi.
- Ishni bekor qilishda: boshlanishiga `CANCEL_REFUND_HOURS` soatdan ko'p qolsa xizmat haqi balansga qaytadi.
- E'lon tahrirlansa kanal posti yangilanadi, yozilgan ishchilarga ogohlantirish ketadi.
- Ishdan 1 soat oldin ishchiga eslatma; boshlanganiga 12 soat o'tgan e'lon avtomatik yopiladi.
- Taklif tizimi: har `REFERRAL_STEP` ta yangi ishchiga `REFERRAL_REWARD` so'm.
- Adminlar uchun `/stats` buyrug'i (Mijoz botida).

## 3. Serverga qo'yish

**PM2:**
```bash
npm install --omit=dev
npm i -g pm2
pm2 start ecosystem.config.js
pm2 save && pm2 startup
```

**Docker:** `.env` ni to'ldirib, `docker compose up -d --build` (MongoDB ham birga ko'tariladi).

> Muhim: bot **long polling** da ishlaydi — bir vaqtda faqat **bitta** nusxa ishlashi kerak
> (kompyuterda ishlayotgan bo'lsa, serverga qo'ygach uni o'chiring).

## 4. Sozlamalar (`.env`)

Karta raqami, xizmat haqi, rag'bat summasi, minimal to'ldirish, taklif bonusi va boshqalar `.env.example` da izohlari bilan.

## 5. Tuzilma

```
src/
  index.js            # ikkala botni ishga tushiradi
  config.js, db.js
  models/             # User, Job, Application, Payment, Session, Counter
  services/           # jobService (asosiy mantiq), payments, render, scheduler, tgapi
  bots/
    common.js         # sessiya, ro'yxatdan o'tish
    client/           # Mijoz boti
    worker/           # Ishga yozilish boti
```
