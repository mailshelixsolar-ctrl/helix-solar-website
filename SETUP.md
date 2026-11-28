# Helix Solar Solutions: enquiry email setup

Folder contents
- `index.html`        the website (already set to call `/api/enquiry`)
- `api/enquiry.js`    secure backend (Vercel serverless function, sends email through Resend)
- `.env.example`      names of the environment variables (copy values into Vercel, never into code)
- `test.js`           local test of the backend with a fake email provider (`node test.js`)

## 1. Environment variables
| Name | Required | Value |
|---|---|---|
| `RESEND_API_KEY` | Yes | Your Resend API key (starts with `re_`) |
| `ENQUIRY_TO_EMAIL` | No | Receiving inbox. Default: `mails.helix.solar@gmail.com` |
| `ENQUIRY_FROM_EMAIL` | No | Sender. Default: `Helix Solar Website <onboarding@resend.dev>` |
| `ALLOWED_ORIGINS` | Only if the website is on a different domain than the API | e.g. `https://www.helixsolar.com` (comma-separated) |

## 2. Get the Resend API key
1. Go to https://resend.com and sign up **using mails.helix.solar@gmail.com** (verify the email they send you).
2. Open **API Keys** > **Create API Key**, name it `helix-website`, permission **Sending access**, then copy the key (shown once).
3. Paste it only into your hosting dashboard (step 4). Never put it in chat, in `index.html`, or on GitHub.

## 3. Receiving email and the "From" address
- Out of the box the sender is `onboarding@resend.dev`. As far as I know, Resend only allows that test sender to deliver to the email address of your own Resend account, which is why you sign up with mails.helix.solar@gmail.com. Then enquiries arrive in that inbox with no domain setup. Check Resend's current docs if this changes.
- To send from your own address (e.g. `enquiries@yourdomain.com`) or to a different inbox, verify a domain: Resend > **Domains** > **Add Domain**, add the DNS records Resend shows (SPF/DKIM) at your domain registrar, wait until it says **Verified**, then set `ENQUIRY_FROM_EMAIL=Helix Solar Website <enquiries@yourdomain.com>`.
- Gmail may put the first emails in Spam: open one and click **Not spam**, or create a filter for the subject `New Solar Enquiry`.

## 4. Deploy (recommended: Vercel, free plan is enough)
1. Put this folder in a GitHub repository (`.gitignore` already excludes `.env`).
2. At https://vercel.com choose **Add New > Project**, import the repository, keep the defaults, deploy.
3. In **Project > Settings > Environment Variables** add `RESEND_API_KEY` (and any optional ones), tick Production, then **Redeploy**.
4. Your site and `/api/enquiry` now live on the same domain. Add your own domain under **Settings > Domains** if you wish.

If you keep the website on GitHub Pages instead: GitHub Pages cannot run a backend. Deploy this folder to Vercel for the API only, then in `index.html` set `endpoint:'https://YOUR-PROJECT.vercel.app/api/enquiry'` and set `ALLOWED_ORIGINS` to your GitHub Pages address (e.g. `https://username.github.io`).

## 5. Run and test locally
1. `npm i -g vercel`, then inside this folder create a file named `.env.local` containing `RESEND_API_KEY=re_...` (never commit it).
2. Run `vercel dev` and open http://localhost:3000.
3. Submit the form. Expect: spinner, then the success message, then an email "New Solar Enquiry - HELIX SOLAR SOLUTIONS" in your inbox within a minute.
4. Also check: empty required fields and a bad mobile number show inline errors; a wrong API key shows the red error and keeps what you typed; WhatsApp opens with the pre-filled message; every quote button scrolls to the form with Customer Type and Service pre-selected.
5. Offline backend check without real email: `node test.js`.

## 6. Security notes
- API key lives only in environment variables; the browser never sees it.
- Server-side validation (name, Indian mobile, email, city, numbers, allowed dropdown values), HTML-escaped email body, hidden honeypot field, and a basic limit of 5 enquiries per IP per 10 minutes.
- The rate limit is per server instance (serverless memory). For stronger protection add Vercel Firewall rate limiting or Upstash Redis.
- Success is shown only after Resend confirms it accepted the email. Retries reuse one submission ID, so a customer never creates duplicate emails.

## 7. Troubleshooting (find the real cause in 2 minutes)
1. Open `https://YOUR-SITE/api/enquiry` in a browser (GET check).
   - Shows `{"ok":true,...,"emailKeyConfigured":true}` -> backend deployed and key present.
   - `emailKeyConfigured:false` -> add `RESEND_API_KEY` in Vercel > Settings > Environment Variables, then **Redeploy** (variables only apply to new deployments).
   - 404 page -> the `api` folder was not deployed; the repo root must contain `api/enquiry.js` (not inside another folder).
2. Submit the form with browser DevTools open (F12 > Network > `enquiry`):
   - 404/405 -> backend not reachable at that address; check `endpoint` in `index.html`.
   - 403 "Origin not allowed" -> website is on another domain; add it to `ALLOWED_ORIGINS`.
   - 502 -> Resend rejected the email; open Vercel > Project > **Logs** and read the line "Resend rejected the email, status ..." (403 usually means a sender/recipient restriction or an unverified domain; 401 means a wrong API key).
   - 429 -> rate limit hit (5 enquiries per IP per 10 minutes); wait and retry.
3. The page on claude.ai (preview link) cannot send email, because it has no backend. Test only on your deployed site or `vercel dev`.
