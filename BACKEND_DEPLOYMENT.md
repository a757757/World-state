# WORLDSTATE backend deployment

The browser now reads match documents from Firestore, but all world mutations are handled by authenticated Firebase callable functions. Direct client writes to `matches` and `users` are denied by `firestore.rules`.

## Deploy the backend

Deploy this branch's backend before merging the Netlify preview or expecting game actions to work.

1. Open a terminal in the repository root (for example, GitHub Codespaces).
2. Install the Firebase CLI if it is not already installed:

   ```bash
   npm install -g firebase-tools
   ```

3. Sign in and select the existing Firebase project:

   ```bash
   firebase login
   firebase use worldstate-b6704
   ```

4. Deploy the callable functions and Firestore security rules together:

   ```bash
   firebase deploy --only functions,firestore:rules
   ```

The callable functions are configured for the Doha region (me-central1), matching the Firestore location selected for this project. The Functions runtime is Node.js 22. Firebase will install the dependencies from `functions/package.json`.

**Billing requirement:** deploying Cloud Functions generally requires the Firebase project to be on the Blaze (pay-as-you-go) plan. Check the Firebase console's usage and budget alerts before enabling billing. The code does not call paid AI services or external AI APIs.

## What the backend validates

- Authentication is required for every callable.
- Match joining and country selection are performed transactionally on the server.
- A player can submit decisions only for the country assigned to their account.
- Budget allocations, policies, minister appointments, diplomacy, defence settings, conscription, and abstract conflict decisions are validated server-side.
- Only the match host can advance the simulation, with a server-side cooldown.
- Browser clients cannot create, update, or delete match or user documents directly.

## Verification

GitHub Actions runs JavaScript syntax checks for the browser modules and Cloud Functions. After deploying, test with two separate accounts or browsers: join the same world, choose different countries, submit a decision from each account, and confirm both clients receive the same live state. Confirm a non-host cannot advance the month and a player cannot submit an action for another country's state.
