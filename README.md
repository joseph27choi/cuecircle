# CueCircle

CueCircle is an Expo app for a small family group. Each phone shows its own battery level and, after its owner enables sharing, reports its latest location and battery level to the family. A shared feed combines chat messages with pickup and movement cues. The phone that posts a pickup cue gets a selfie prompt. A confirmed location change posts to the feed and prompts the phone's owner to do their chosen location habit.

## Use the public family server

Family server address: **https://cuecircle.choi-joseph0302.workers.dev**

This HTTPS server can be reached over Wi-Fi or cellular without keeping your laptop running. Family members join with their name and a family invite code; the family API does not require an Expo, ChatGPT, or app login. The Expo Go preview still has its own distribution requirements, so use an installed build to let family members open the app without Expo accounts.

1. On the first phone, enter the public address above in **Family server** on the welcome screen, then create a family.
2. Share the new invite code and the public server address with your family.
3. On every other phone, enter that same **Family server** address, their name, and the new invite code to join.
4. Each owner can enable sharing on their own phone to share location and battery status.

The app now uses this public API by default for new family sessions. Restart Expo with a tunnel for phones on other networks:

```sh
npx expo start --tunnel
```

An invite code belongs to the server that created it. A family created on `localhost` or your laptop's LAN address is separate from the hosted family; create a fresh family on the public server and share its new code. Local family history is not transferred automatically.

Existing sessions on the previous hosted address use the new address automatically after the client updates. Both addresses reach the same database, so the invite codes and device sessions still work. To switch a phone from a local family, start the old local API, connect the phone to the original Wi-Fi so it can reach that API, and tap **Sign out of this phone**. Then enter the public server address on the welcome screen and create or join the hosted family.

## Deploy CueCircle on Cloudflare Workers

In the Cloudflare dashboard, open **Workers & Pages → cuecircle → Settings → Build**. Connect the CueCircle GitHub repository and use these settings:

| Setting | Value |
| --- | --- |
| Git branch | `main` |
| Build command | Leave blank |
| Deploy command | `npx wrangler deploy` |
| Root directory | Leave blank |

Wrangler builds the web app and serves it from `dist`. The Worker forwards `/api/` requests to the existing family API. Subsequent pushes to `main` update the site if Workers Builds is connected to GitHub. The repository's `.node-version` sets Node.js 22 for the build. [Cloudflare Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)

To deploy manually, run `npm ci` and `npx wrangler deploy` from this folder after signing in to the Cloudflare account that owns the `cuecircle` Worker. `hosted-server/` is a separate repository for the API and database.

The browser app connects to the same family server as the installed app. Family members can use an existing invite code from that server. Location sharing starts after the user enables it and grants browser permission, and updates while the page is visible. The browser supports manual pickup cues and a local selfie preview. Automatic pickup cues and background location use the installed app. Safari lacks the battery API. Use a browser profile you control, or sign out when you finish using a shared device.

## Install without Expo Go

The build profiles in [eas.json](eas.json) already set the public family server address. These profiles are prepared; installable Android and iOS releases have not been built or submitted yet.

The publisher must first replace `com.example.cuecircle` in `app.json` with their own iOS bundle identifier and Android package name, sign in to an Expo account, and configure the EAS project:

```sh
npx eas-cli@latest login
npx eas-cli@latest build:configure
```

For Android, create a preview APK that can be downloaded and installed directly:

```sh
npx eas-cli@latest build --platform android --profile preview
```

Share the resulting download link with family members. They do not need Expo accounts when the EAS project's default **Unauthenticated access to internal builds** setting is enabled. Android may ask them to allow installs from the app used to download the APK. See [Expo's internal distribution instructions](https://docs.expo.dev/build/internal-distribution/).

For iPhone, the publisher needs an Apple Developer Program membership and App Store Connect setup. Build and submit the production profile for TestFlight:

```sh
npx eas-cli@latest build --platform ios --profile production
npx eas-cli@latest submit --platform ios --profile production
```

After Apple processes the build, configure an external testing group in App Store Connect and share its TestFlight invitation link once the first beta build is approved. Family testers use their own Apple ID and the TestFlight app; they do not need an Expo account. TestFlight builds expire after 90 days and need replacement builds. See [Expo's TestFlight instructions](https://docs.expo.dev/submit/testflight/) and [Apple's TestFlight overview](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/).

Installed preview and production apps contain their own UI bundle and connect to the public family server. Your laptop and Expo development server can be off while family members use them.

## Run locally

Requires Node.js 22, npm, and an iOS or Android device or emulator.

1. Install dependencies: `npm install`
2. Start the family API in one terminal: `npm run server`
3. Start Expo in another: `npm start`
4. Open the app on each phone. Create a family on the first phone; share its invite code **and the same server address** with the others.

New sessions default to the public server. To use the local API, enter `http://localhost:8787` for an iOS simulator on the same computer, `http://10.0.2.2:8787` for an Android emulator, or the computer's LAN address, such as `http://192.168.1.5:8787`, for physical phones on the same trusted Wi-Fi. You can enter the address on the welcome screen or set `EXPO_PUBLIC_API_URL` before `npm start`. A remote server needs HTTPS. The mobile app accepts plain HTTP only for local network addresses.

For background location on iOS or Android, install a native development build using `npm run ios` or `npm run android` with the corresponding native toolchain. Expo Go can preview foreground screens, but it does not provide the full background location behavior. Before distributing a build, replace the example iOS bundle identifier and Android package name in `app.json` and host the API behind HTTPS. The server stores its data in `server/data.json` by default; that file is ignored by Git.

## How cues work

- **Pickup:** Foreground accelerometer movement after a brief rest can create an inferred pickup cue. Reopening the app after at least 30 seconds creates a separately labeled app-open cue. The user can also log a pickup manually. The owner gets a selfie prompt and optional local notification. Photos are previewed locally and are never uploaded to the family feed.
- **Location:** Sharing must be enabled on each phone. The app uses foreground location updates and, when permission is granted in a native build, background updates. Two accurate readings after moving at least about 250 metres, separated by at least one minute, create a family feed event. A ten-minute cooldown and server deduplication reduce GPS noise. The owner receives a local notification with their saved location habit action.
- **Battery:** The app reads the device battery percentage when opened and every minute while active. It shows the local value even when family sharing is paused; other members only see it while sharing is on.
- **Chat:** Messages and cue events are stored on the family API. Open apps check for new feed items every five seconds. The feed is available when a member later reopens the app.

The app displays its screens after reading the saved family session on the phone. Battery readings, permission checks, and family server requests run without holding up the screen. If the family server is unreachable, the app stays visible and reports the connection error; opening the app through an Expo tunnel does not make a local family server accessible over cellular.

Phone operating systems do not provide a dependable third-party event for **every physical pickup**, especially when the app is closed. Background location delivery also depends on OS permissions and may stop after app termination. Cue text in the app identifies what was observed instead of claiming certainty.

## Data and access

Location cards show the nearest named street or a nearby area. The app downloads sections of the public Protomaps archive and matches the road locally. Raw GPS coordinates are still sent to the family API for status updates and movement cues.

Family membership uses an invite code and one bearer token per phone. The API checks membership on every read and write, stores token hashes, and starts location and battery sharing off. Pausing clears current shared status and stops new automatic cues; prior feed events remain in family history. Signing out clears status and revokes that phone's token while online. The hosted API uses persistent database storage. The local development API stores data in `server/data.json`; back up that file if you want to preserve local families. The current app does not offer account recovery; keep your family invite code and server address so a phone can join again.

## Checks

`npm run typecheck` validates the app's TypeScript. `npm test` runs the API, cue logic, and startup tests, including startup with a stalled family server. `EXPO_NO_TELEMETRY=1 npx expo export --platform ios --platform android` checks that both mobile bundles compile.

API details are in [server/README.md](server/README.md).

The current dependency audit reports 23 transitive advisories in the Expo and React Native toolchain, including 16 marked high. `npm audit fix --dry-run` found no compatible updates. Review those advisories and update the mobile SDK before a public release.
