# WORLDSTATE — Firebase Spark deployment

WORLDSTATE now uses Firebase Spark (free) and does not require Cloud Functions.

## What changed
- Multiplayer actions run in the browser and write shared state to Cloud Firestore.
- Authentication and real-time match subscriptions remain on Firebase.
- The website creates worlds, joins players, assigns countries, submits government actions and advances the monthly simulation directly through Firestore transactions.
- No Cloud Functions are deployed or required.

## Apply the Firestore rules
Open Firebase Console → Firestore Database → Rules, replace the rules with the contents of \`firestore.rules\`, and click Publish.

The frontend will be served by the existing Netlify deployment when this branch is merged/deployed.

## Important limitations
Spark supports multiplayer within Firestore's free quotas. Because the game logic runs in each player's browser, determined players can manipulate requests or game state. The rules restrict access to authenticated users and world members, but they cannot provide the same trusted validation as Cloud Functions. Do not treat this version as cheat-proof.

Firestore free quotas currently include daily read/write limits and 1 GiB storage; check Firebase's current usage page for the exact project allowance.
