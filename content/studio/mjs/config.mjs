/**
 * @fileoverview Studio's configuration: the product's name and the addresses
 * it links to. No code writes the name as a literal.
 */

/** The product's name, wherever Studio shows it. */
export const PRODUCT_NAME = 'PaperPCB';

/** The app's own name: the page's title. */
export const APP_NAME = PRODUCT_NAME + ' Studio';

/** The site's documentation. */
export const DOCS_URL = '/docs';

/** The community's Discord. */
export const DISCORD_URL = 'https://discord.gg/jXWFuZHdEQ';

/** The video the Inspector's welcome card opens, as an embed address. */
export const WELCOME_VIDEO_URL = 'https://www.youtube.com/embed/3dW4dJ7X9Tw?si=KGWnng4CcCq8j_Y0';

/**
 * The Firebase project's web configuration: the values Firebase Hosting
 * serves at /__/firebase/init.json, plus the database's address. None of it
 * is secret: the database rules are what protect the data
 * (research/studio/SECURITY.md "Rules"). With apiKey empty Studio runs with
 * no accounts, and the account button is not shown except on localhost
 * with ?emulator.
 */
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCgkjoalO5q3wBn5A5y-BHyWsOU5TEezmY',
  // Our own domain, so Google's window says "to continue to paperpcb.org"
  // and sign-in stays first-party. Hosting serves Firebase's handler there,
  // at /__/auth/handler, and the Google client lists that address among its
  // authorized redirect URIs (research/studio/SECURITY.md "Accounts").
  authDomain: 'paperpcb.org',
  databaseURL: 'https://paperpcb-default-rtdb.firebaseio.com',
  projectId: 'paperpcb',
  storageBucket: 'paperpcb.firebasestorage.app',
  messagingSenderId: '367652992804',
};

/**
 * The Google OAuth client id One Tap signs in with: the web client Firebase
 * made for Google sign-in. Not a secret. Empty: no One Tap card, and the
 * panel's own Continue with Google button still works.
 */
export const GOOGLE_CLIENT_ID = '367652992804-c3cvlserqesuhc54so8c1ujsih8bnkil.apps.googleusercontent.com';
