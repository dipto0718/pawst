# PAWST · Pawstation

The funky dreamworld social platform for pets. Powered by **PAWTHER**.

## Run it

```powershell
cd D:\Desktop\pawst\pawstation
npm start
```

Open http://localhost:3377.

The first run creates the PAWTHER admin login in `data/PAWTHER-LOGIN.txt`. Save the password somewhere safe, then delete that file.

## What's inside

| Area | Feature |
| --- | --- |
| Dreamworld | Dreamfeed, Pawfiles, Boops, Woofbacks, Sniff Match, Bark Translator, Daily Quests, Treats, badges, Sunrise and Midnight modes |
| Care | Pawramedic emergency AI, Pet Care Unit video calls, Health Vault, Paw School, Pawsitters |
| Community | Treat Bazaar, Paw Angels (nearby NGOs), Lost Paw SOS |
| Admin | PAWTHER Console for moderation, pets, sitters, orders, catalog, vets and tutorial videos |

## Turn on the optional services

Copy `.env.example` to `.env`, fill in the keys you have, and restart.

- **Pawramedic AI:** add `ANTHROPIC_API_KEY`. Without it, the built-in red-flag first-aid rules still work.
- **Verified Instagram and Facebook login:** create a Meta developer app, add its keys, and register `<PUBLIC_URL>/auth/instagram/callback` and `<PUBLIC_URL>/auth/facebook/callback`. Instagram login works with professional accounts. Without keys, owners can add an unverified username link.

## Backups

A compressed backup of the data and photos is saved in `data/backups` at first start, then every 6 hours if something changed. The newest 8 are kept, plus one a day for 30 days. PAWTHER can also save one from **PAWTHER Console > Health**.

To go back to a backup, stop the app first. List the backups:

```powershell
npm run restore
```

Restore the newest one:

```powershell
npm run restore -- latest
```

The data from before the restore is kept next to it, and everyone has to log in again. These backups are on the same disk as the app, so set `PAWST_BACKUP_DIR` to another drive or a synced folder to survive a disk failure.

## Tests

```powershell
npm test
```

Tests use temporary data folders and stand-ins for outside services, so they never touch your real data.

## Health and logs

- `GET /api/health` answers 200 when the app is working and 503 when it cannot save data. Point an uptime monitor at it.
- **PAWTHER Console > Health** shows response times (including p95), the slowest requests and the last backup.
- Logs are one JSON line per request with a request id. They leave out emails, search words, message text and call codes.

## Before a public launch

- If a proxy or hosting platform sits in front of the app, set `TRUST_PROXY=1`, so login limits apply to each visitor and not to everyone at once.

- Replace the sample caretakers, vets, products and pets. They are fictional and labelled in the app.
- Connect a payment provider. The shop only records test orders today.
- Host over HTTPS and set `PUBLIC_URL`. Browsers require HTTPS for camera, microphone and location on anything other than localhost.
- Add a TURN server for video calls. Calls between some strict networks cannot connect with STUN alone.
- Move from the JSON data file to a real database before you have many users. Running several servers, load balancing, Redis and job queues only make sense after that.
- Have a veterinarian review the Pawramedic rules and prompt in `src/triage.js`.
- Add a privacy policy and terms. The app stores owner details, and location searches use public map services.

---
© 2026 **Diptanil Chakraborty** · part of [Aflame-d-Blue](https://dipto0718.github.io) · code MIT, brand names and artwork all rights reserved (see [LICENSE](LICENSE)).
