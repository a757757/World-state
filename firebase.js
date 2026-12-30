import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-functions.js";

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
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  addDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  increment,
  arrayUnion,
  arrayRemove
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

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
const functions = getFunctions(app, "me-central1");
const callable = name => httpsCallable(functions, name);
export const callJoinGame = async () => (await callable("joinGame")({})).data;
export const callChooseCountry = async code => (await callable("chooseCountry")({ code })).data;
export const callPerformAction = async (action, value) => (await callable("performAction")({ action, value })).data;
export const callAdvanceMonth = async () => (await callable("advanceMonth")({})).data;

export {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,

  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  addDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  increment,
  arrayUnion,
  arrayRemove
};

setPersistence(auth, browserLocalPersistence).catch(error => {
  console.error("Firebase persistence error:", error);
});
