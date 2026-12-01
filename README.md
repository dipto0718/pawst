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

## Before a public launch

- Replace the sample caretakers, vets, products and pets. They are fictional and labelled in the app.
- Connect a payment provider. The shop only records test orders today.
- Host over HTTPS and set `PUBLIC_URL`. Browsers require HTTPS for camera, microphone and location on anything other than localhost.
- Add a TURN server for video calls. Calls between some strict networks cannot connect with STUN alone.
- Move from the JSON data file to a real database before you have many users.
- Have a veterinarian review the Pawramedic rules and prompt in `src/triage.js`.
- Add a privacy policy and terms. The app stores owner details, and location searches use public map services.

---
© 2026 **Diptanil Chakraborty** · part of [Aflame-d-Blue](https://dipto0718.github.io) · code MIT, brand names and artwork all rights reserved (see [LICENSE](LICENSE)).
