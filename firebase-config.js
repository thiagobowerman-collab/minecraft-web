// Configuración pública de la aplicación web de BlockWorld.
// No incluyas aquí claves privadas ni credenciales del Admin SDK.
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBNg62UqwIX0E0OgIG_pta2OIVutZW3PUI",
  authDomain: "blockworld-d7192.firebaseapp.com",
  projectId: "blockworld-d7192",
  storageBucket: "blockworld-d7192.firebasestorage.app",
  messagingSenderId: "336720897005",
  appId: "1:336720897005:web:084298138630a4bfbdbde4"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
