// =============================================================
//  CRM Nature Brique Construction — Initialisation Firebase
//  Projet Firebase : crm-nature-brique-constr-af7c8 (nom affiché : crm-nature-brique-construction)
//  À placer à la racine du dépôt GitHub, puis à importer dans les pages :
//    <script type="module" src="firebase-config.js"></script>
//  ou dans un autre module :
//    import { auth, db } from "./firebase-config.js";
// =============================================================

// Version du SDK : si Firebase affiche un numéro plus récent dans
// l'onglet « Utiliser une balise <script> », remplacez 12.0.0 partout.
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCqdvERg4Go4MdLyJRGPfJWKQXSFputJDA",
  authDomain: "crm-nature-brique-constr-af7c8.firebaseapp.com",
  projectId: "crm-nature-brique-constr-af7c8",
  storageBucket: "crm-nature-brique-constr-af7c8.firebasestorage.app",
  messagingSenderId: "873008093564",
  appId: "1:873008093564:web:b087ea2d9b4d8746aeacf9"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// ---------- Connexion / déconnexion ----------
export async function connexion(email, motDePasse) {
  const cred = await signInWithEmailAndPassword(auth, email, motDePasse);
  const profil = await lireProfil(cred.user.uid);
  if (!profil || profil.actif !== true) {
    await signOut(auth);
    throw new Error("Compte non autorisé. Contactez l'administrateur.");
  }
  return profil;
}

export function deconnexion() {
  return signOut(auth);
}

// Profil stocké dans la collection « utilisateurs » (document = UID)
// Champs : nom, email, role ("admin" | "commercial" | "lecture"), actif (true/false)
export async function lireProfil(uid) {
  const snap = await getDoc(doc(db, "utilisateurs", uid));
  return snap.exists() ? { uid, ...snap.data() } : null;
}

// ---------- Protection des pages ----------
// À appeler en haut de chaque page du CRM (sauf la page de connexion).
// Redirige vers login.html si personne n'est connecté ou si le compte est inactif.
export function protegerPage(callback, pageConnexion = "login.html") {
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      window.location.href = pageConnexion;
      return;
    }
    const profil = await lireProfil(user.uid);
    if (!profil || profil.actif !== true) {
      await signOut(auth);
      window.location.href = pageConnexion;
      return;
    }
    if (typeof callback === "function") callback(profil);
  });
}
