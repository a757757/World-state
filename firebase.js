import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  getFirestore,
  doc,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

import {
  getFunctions,
  httpsCallable
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-functions.js";

const firebaseConfig = {
  apiKey: "AIzaSyBC_2cg596foJY7K2uexa9bHSiVuBwIqq4",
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
export const functions = getFunctions(app);

export const createAccount = (email, password) =>
  createUserWithEmailAndPassword(auth, email, password);

export const login = (email, password) =>
  signInWithEmailAndPassword(auth, email, password);

export const logout = () => signOut(auth);

export const observeAuth = callback =>
  onAuthStateChanged(auth, callback);

export const observeMatch = (matchId, callback, errorCallback) =>
  onSnapshot(
    doc(db, "matches", matchId),
    snapshot => callback(snapshot.exists() ? {
      id: snapshot.id,
      ...snapshot.data()
    } : null),
    errorCallback
  );

export const joinGame = httpsCallable(functions, "joinGame");
export const chooseCountry = httpsCallable(functions, "chooseCountry");
export const performAction = httpsCallable(functions, "performAction");
export const advanceMonth = httpsCallable(functions, "advanceMonth");

setPersistence(auth, browserLocalPersistence).catch(console.error);
