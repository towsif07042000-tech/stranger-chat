# Stranger Chat (prothom version)

Random ekjon strangerer sathe text chat. Ekhon sudhu tomar nijer computer-e chalbe.

## Chalabe kivabe

1. Zip ta Extract koro (right click, Extract All).
2. VS Code khulo, **File, Open Folder** diye extract kora `stranger-chat` folder ta open koro.
3. VS Code-er upore **Terminal, New Terminal** e click koro.
4. Terminal-e eta likhe Enter chapo (shudhu prothombar lagbe):

   ```
   npm install
   ```

5. Tarpor eta likhe Enter chapo:

   ```
   npm start
   ```

   `Server is running: http://localhost:3000` dekhale bujhbe server chalu.
6. Browser-e `http://localhost:3000` kholo. Arekta browser tab (ba incognito window) khule ekoi address-e jao.
7. Duita tab-e "চ্যাট শুরু করো" chapo, duto tab-e match hobe. Duijon hoye chat koro.

Server bondho korte terminal-e `Ctrl + C` chapo.

## Test chalate (optional)

```
npm test
```

Server-er sob kaj (match, mesage, Next, rate limit) automatic check kore.

## Nijer site-er nam bodlabe kivabe

`public/config.js` file-e `name` bodlao. Onno kono chat site-er nam ba logo-r moto nam diyo na.

## Ki ki ache

- Random match, real-time chat, typing indicator
- "Next" (duibar chapte hoy), "End", ar "Talk to someone new"
- 18+ confirm, Bangla ar English
- Ek sathe beshi mesage pathale thamiye dey (rate limit), mesage max 500 okkhor
- Server mesage kothao jomay na

## Ki nai (public-e dewar age ei gulo korte hobe)

**Ei version ekhono public internet-e dewar moto na.** Ager step gulo baki:

- Report ar Block
- Phone number, link ar gali block kora (message filter)
- Bot check (Cloudflare Turnstile)
- Ban system ar admin page
- Privacy Policy ar Terms
- HTTPS, domain, hosting

Report system banale oi chat-er kichu mesage rakhte hobe. Tokhon "amra mesage joma rakhi na" lekha ta `public/app.js`-e update korte hobe.

## Folder-er file gulo

- `server.js`: pura server (match kora, mesage pathano)
- `public/index.html`, `style.css`, `app.js`: browser-e ja dekha jay
- `public/config.js`: site-er nam
- `tests/smoke.js`: automatic test
