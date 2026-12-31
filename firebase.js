import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {
  getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, onAuthStateChanged, setPersistence, browserLocalPersistence
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {
  getFirestore, collection, doc, onSnapshot
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { createSparkBackend } from "./spark-backend.js?v=20270101-1";

const firebaseConfig = {
  apiKey: "AIzaSyBC_2cg596foJY7J2uexa9bHSiVuBwIqq4",
  authDomain: "worldstate-b6704.firebaseapp.com",
  projectId: "worldstate-b6704",
  storageBucket: "worldstate-b6704.firebasestorage.app",
  messagingSenderId: "688162294345",
  appId: "1:688162294345:web:2f179423a044c53fe5cd98",
  measurementId: "G-0N1BD1DRHQ"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
const backend = createSparkBackend(db);

export const callJoinGame = () => backend.joinGame(auth.currentUser);
export const callChooseCountry = code => backend.chooseCountry(auth.currentUser, code);
export const callPerformAction = (action, value) => backend.performAction(auth.currentUser, action, value);
export const callAdvanceMonth = () => backend.advanceMonth(auth.currentUser);

export {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut,
  onAuthStateChanged, collection, doc, onSnapshot
};

setPersistence(auth, browserLocalPersistence).catch(error => {
  console.error("Firebase persistence error:", error);
});
