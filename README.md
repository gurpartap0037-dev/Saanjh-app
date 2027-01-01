# Saanjh — standalone app (apna server)

Instagram-warga social app, Saanjh naam/logo naal. Muse link to alag: ehda apna backend hai,
is layi public lok profile bana sakde ne, login, photo/reel pa sakde ne — sab save hunda hai.

## Chalao (local test)
```
cd ~/workspace/saanjh-app
node server.js        # http://localhost:8080
npm test              # 25 end-to-end test
```
Node 22+ chahida hai. Koi npm install nahi — zero dependencies (SQLite Node de andar hi hai).

## Ki ki hai
- Signup / login (password hash, token), profile photo, bio, country, language (English/Punjabi/中文/हिन्दी)
- Feed + stories, full-screen reels (swipe), explore/search
- Photo/video post, like, comment, save, follow/unfollow, private account + follow request approve/reject
- Messages, notifications, settings (privacy, password change)
- Owner account `gurpartapsinghhk` seed hai, ohdiya 5 reels (Gurdwara, To Kwa Wan, Badmash Dog 1-2, Monkey) pehla to paiya ne
- Owner password asi set nahi kita: server te `OWNER_SETUP_CODE` env rakho, fer app/API to
  `POST /api/owner-setup {code, password}` naal ik vaar apna password set karo. Code kise nu na daso.

## Files
- `server.js` — backend API + database (SQLite `data/saanjh.db`, uploads `data/uploads/`)
- `public/index.html` — app screen (feed/profile/reels sab), `public/logo.png` — Saanjh logo
- `test/e2e.js` — end-to-end test
- `Dockerfile`, `render.yaml` — hosting layi taiyaar
- `DEPLOYMENT.md` — public karan de steps (Roman Punjabi)

## Dhyaan
- Database hale SQLite hai: chhoti shuruaat layi theek. Lok vadhan te hosted Postgres te le jaana pavega.
- Uploads server di disk te ne: hosting te persistent disk/volume zaroor lao, nahi ta restart te photo/reel udd sakdiya ne.
- Android APK (`~/workspace/saanjh-uploads/Saanjh.apk`) hale Muse link kholda hai.
  Server live hon to baad `~/workspace/android-build/saanjh/src/com/gurpartap/saanjh/MainActivity.java`
  vich `START_URL` wali ik line badal ke APK dobara bnao — fer app vich signup/login sab chalega.
