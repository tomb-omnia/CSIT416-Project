# Presenter notes

Hints that are deliberately not shown on screen.

## Inputs that trigger each result

| Screen | Input | Result |
| --- | --- | --- |
| Scan Link | `https://paypa1-account.com`, `http://192.168.4.20/login`, `https://bit.ly/x`, or any blocklisted domain | Malicious |
| Scan Link | `https://www.montclair.edu` | Safe |
| Scan Attachment | Use the "Sample files" buttons | Safe, malicious, password-protected, too large, wrong type |
| Verify Email Sender | `a@rnicrosoft-support.net` (blocklisted) | Known Malicious Sender |
| Verify Email Sender | `a@paypa1.com` or `a@anything.invalid` | Suspicious Sender |
| Verify Email Sender | `a@something.xyz` or `a@protonmail.com` | Unable to Verify |
| Verify Email Sender | `a@montclair.edu` | No Known threats detected |

- Password confirmation (user management): in backend mode, verifies the admin's real password (`PhishGuard2026!` for seeded accounts); in mock mode, any password is accepted except `wrong`.
- Standard login (backend mode): all seeded accounts use `PhishGuard2026!`. Entering a wrong password 5 times locks the account and notifies admins; Site Administrators can unlock it in User Management.
- Live two-window sync (backend mode): open two browser tabs (`jmorales` in one, `rokafor` or `cbrennan` in the other). Both tabs hold independent Bearer sessions and sync automatically via SSE (`Live` indicator in top bar).
- Demo Controls: the corner button or `Ctrl+Shift+D`.
- Command palette: `Ctrl+K` (or `Cmd+K` on Mac), or the search box in the top bar. Type a page name, a role ("Switch view to..."), or "theme".
- Theme: the sun/moon button in the top bar or on the login page switches between the immersive dark look and the classic light look. It is remembered per browser.

## Live phishing test -> My Inbox -> Results walkthrough (backend mode)

1. In Window B (`rokafor`), open **Phishing Tests** -> **Create Phishing Test**, pick a template, select **All General Users**, and choose **Send Now**.
2. Watch **My Inbox** in Window A (`jmorales`) receive the simulated email immediately via SSE.
3. Open it and click **Open link** (records Opened + Clicked in UC24 and opens `/aware/:testId`) or **Report Phishing** (records Reported in UC24).
4. In Window B, open the test's **Results** page to see live per-user outcomes updated in SQLite.

## Classify, block, and purge walkthrough

1. Switch view to Cybersecurity Officer and open Reported Emails Queue.
2. Open the first report, "Verify your account before it is suspended", and classify it as Phishing.
3. Choose "Block the sender domain", or "Purge this email" to remove it from four mailboxes.

An email you report yourself as a General User can also be classified and purged.

## Before Monday

- [ ] Merge into `main` so the GitHub Pages backup updates, then open the site once to check it.
- [ ] Monday morning, run `npm run db:seed`. Dates are fixed at the moment of seeding, and this also clears rehearsal changes (and anything else entered locally).
- [ ] Check that every Demo Controls failure switch is off (they survive a data reset) and that "Keep data in this browser" is off.
- [ ] Do not change the role of, deactivate, or delete the demo accounts during the presentation. Switching views depends on them.
- [ ] For phishing test results, show the seeded sent test. A newly sent test has all zeros.
- [ ] Rehearse once at the projector's resolution.
