// Copy this file to config.local.js and fill in your Firebase web app config.
// The web Firebase config is not a database password, but keep your local
// project details out of source control for classroom/project submissions.
window.VOICEBIRD_FIREBASE_CONFIG = {
  apiKey: "YOUR_FIREBASE_WEB_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  databaseURL: "https://YOUR_PROJECT_ID-default-rtdb.firebaseio.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId: "YOUR_FIREBASE_APP_ID"
};

window.SOUND_DASHBOARD_CONFIG = {
  threshold: 100,
  maxValue: 1024,
  historySize: 90
};
