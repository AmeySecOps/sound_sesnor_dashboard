import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInAnonymously
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import {
  getDatabase,
  onValue,
  ref
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-database.js";

const REQUIRED_CONFIG_KEYS = ["apiKey", "authDomain", "databaseURL", "projectId", "appId"];

const defaultStatus = {
  configured: false,
  firebase: false,
  auth: false,
  realtime: false,
  uid: null,
  error: ""
};

function hasValidConfig(config) {
  return Boolean(
    config &&
      REQUIRED_CONFIG_KEYS.every((key) => typeof config[key] === "string" && config[key].trim())
  );
}

function normalizeSoundData(rawData) {
  const data = rawData && typeof rawData === "object" ? rawData : {};
  return {
    exists: Object.prototype.hasOwnProperty.call(data, "value"),
    value: Number.isFinite(Number(data.value)) ? Number(data.value) : 0,
    detected: Boolean(data.detected),
    timestamp: Number.isFinite(Number(data.timestamp)) ? Number(data.timestamp) : 0,
    clientReceivedAt: Date.now()
  };
}

export function createVoiceBirdFirebase({ onSoundData, onStatus, onError }) {
  const config = window.VOICEBIRD_FIREBASE_CONFIG;
  let status = { ...defaultStatus, configured: hasValidConfig(config) };
  let unsubscribeSound = null;
  let unsubscribeAuth = null;
  let hasStarted = false;

  function publishStatus(nextStatus) {
    status = { ...status, ...nextStatus };
    onStatus?.({ ...status });
  }

  async function connect() {
    if (hasStarted) {
      return;
    }

    hasStarted = true;
    publishStatus(status);

    if (!status.configured) {
      publishStatus({
        error: "Create frontend/config.local.js from config.example.js."
      });
      return;
    }

    try {
      const app = initializeApp(config);
      const auth = getAuth(app);
      const database = getDatabase(app);
      publishStatus({ firebase: true, error: "" });

      unsubscribeAuth = onAuthStateChanged(auth, (user) => {
        publishStatus({
          auth: Boolean(user),
          uid: user?.uid ?? null,
          error: user ? "" : status.error
        });
      });

      await signInAnonymously(auth);

      unsubscribeSound = onValue(
        ref(database, "soundData"),
        (snapshot) => {
          publishStatus({ realtime: true, error: "" });
          onSoundData?.(normalizeSoundData(snapshot.val()));
        },
        (error) => {
          publishStatus({ realtime: false, error: error.message });
          onError?.(error);
        }
      );
    } catch (error) {
      publishStatus({
        firebase: false,
        auth: false,
        realtime: false,
        error: error.message
      });
      onError?.(error);
    }
  }

  function disconnect() {
    unsubscribeSound?.();
    unsubscribeAuth?.();
    unsubscribeSound = null;
    unsubscribeAuth = null;
    hasStarted = false;
    publishStatus({ realtime: false });
  }

  return {
    connect,
    disconnect,
    isConfigured: () => status.configured,
    getStatus: () => ({ ...status })
  };
}
