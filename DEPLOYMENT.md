# Saanjh public karan di guide (simple steps)

App taiyaar hai. Public karan layi sirf ik hosting account chahida hai — oh tusi aap bnaoge,
kyunki ohde vich tuhada email/card lagda hai. **Card ja password kise nu na pejo, Muse nu v nahi.**

## Option 1: Render.com (sab to easy, shuruaat free)
1. render.com kholo → Sign up (Google/GitHub naal ho janda hai).
2. Code GitHub te pao (github.com account bna ke `saanjh-app` folder upload karo),
   ja Render vich "New → Web Service" karke repo choose karo.
3. Settings: Runtime Node, Build command khaali/`echo ok`, Start command `node server.js`.
4. Environment vich eh pao:
   - `SESSION_SECRET` = koi lambi random line (Render "Generate" v kar dinda hai)
   - `OWNER_SETUP_CODE` = apna ik code rakho (eh kise nu na daso) — is naal tusi
     `gurpartapsinghhk` da password pehli vaar set karoge.
5. Deploy dabao. Thodi der baad link milega, jive `https://saanjh.onrender.com` — eh hi public link hai.
6. **Persistent disk zaroor lao** (Render → Disks, mount path `/app/data`):
   nahi ta server restart hon te database/photo/reel udd sakdiya ne.
   Free plan te disk nahi milda te app sutta v rehnda hai (pehli vaar kholan te der lagdi hai).
   Paid chhota plan lagbhag **US$7/month (~HK$55)** to shuru hunda hai, disk alag ~US$1/month.
   Price deploy karan to pehla site te dobara check kar lena, badal sakde ne.

## Option 2: Railway.app ja Fly.io
- Railway: railway.app → Sign up → New Project → GitHub repo → volume `/app/data` lao.
  Lagbhag **US$5/month (~HK$39)** to shuru.
- Fly.io: fly.io → Sign up (card mangda hai) → `fly launch` → volume lao. Chhoti app ~US$2–5/month.

## Option 3: Apna VPS (baad vich, jad lok vadhan)
- Hetzner/DigitalOcean chhota server ~US$4–6/month. Zyada control, par setup zyada hai.
- Domain naam (jive saanjh.app) alag: lagbhag US$10–15/year. Shuruaat vich bina domain v chalega.

## Server live hon to baad
1. Public link khol ke test karo: nava account bnao, photo pao, reel pao.
2. Owner password set karo: `OWNER_SETUP_CODE` naal ik vaar (Muse nu daso, step-by-step karawanga —
   code/password chat vich na pejo, aap type karoge).
3. Android app: Muse nu server link daso — `START_URL` wali ik line badal ke nava APK bna dewanga,
   fer phone screen te logo wala Saanjh asli server naal chalega.
4. Public nu nava link + APK share karo. Purana Muse link sirf vekhan layi si, oh chhad do.

## Play Store (baad vich)
1. Google Play developer account: **US$25 ik vaar (~HK$195)**, card + government ID verify (tusi aap karoge).
2. Personal account layi pehla **12 testers naal 14 din closed test** karna painda hai, fer public.
3. App file (AAB) Muse bna dewega, tusi Play Console vich upload karoge.
4. Privacy policy page chahida hai — oh v bna dewanga.

## Kharcha summary
- Shuruaat test: **HK$0** (Render free, par app sutta rehnda hai + data disk nahi)
- Sahi public shuruaat: **~HK$40–60/month** hosting + disk
- Play Store: **US$25 ik vaar** (jad tusi kaho)
- Domain (optional): ~US$10–15/year
