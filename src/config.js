// Public identifiers for this app's Firebase project. These are not secrets: Firebase designs them to be
// visible in the app. What protects the data is sign-in plus the rules in firestore.rules.
export const firebaseConfig = {
  apiKey: 'AIzaSyBNOmCoYjaXugHtHwgVChUnn88OTqoBa-g',
  authDomain: 'health-coach-ccae5.firebaseapp.com',
  projectId: 'health-coach-ccae5',
  storageBucket: 'health-coach-ccae5.firebasestorage.app',
  messagingSenderId: '1002725289433',
  appId: '1:1002725289433:web:4072bdddc85a0d50513dc8',
};

// reCAPTCHA Enterprise site key used by Firebase App Check (also public).
export const appCheckSiteKey = '6LfhYUguAAAAAO2Rg7I-N8M5e_XHcVTk-Wl8YmfG';

// AI models to try, in order. The first one that answers is used.
export const aiModels = ['gemini-3.8-flash', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
