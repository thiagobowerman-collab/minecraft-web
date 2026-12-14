const $ = (selector) => document.querySelector(selector);
let mode = "login";
function setMode(next) {
  mode = next;
  document.querySelectorAll(".tab").forEach(button => button.classList.toggle("selected", button.dataset.mode === mode));
  const registering = mode import { auth, db } from "./firebase-config.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const $ = (selector) => document.querySelector(selector);
const formBox = $(".formbox");
const originalFormMarkup = formBox.innerHTML;
const AUTH_EMAIL_SUFFIX = "@accounts.blockworld.invalid";

let mode = "login";
let authOperationInProgress = false;

function usernameToAuthEmail(username) {
  return username.trim().toLowerCase() + AUTH_EMAIL_SUFFIX;
}

function showNotice(message, type = "info") {
  const notice = $("#message");
  notice.textContent = message;
  notice.className = type === "error" ? "error" : "";
  notice.hidden = false;
}

function setMode(nextMode) {
  mode = nextMode;
  const registering = mode === "register";

  document.querySelectorAll(".tab").forEach((button) => {
    const active = button.dataset.mode === mode;
    button.classList.toggle("selected", active);
    button.setAttribute("aria-pressed", String(active));
  });

  $("#eyebrow").textContent = registering
    ? "EMPEZÁ TU AVENTURA"
    : "QUÉ BUENO VERTE DE NUEVO";
  $("#heading").textContent = registering
    ? "Creá tu cuenta."
    : "Entrá a tu mundo.";
  $("#subtitle").textContent = registering
    ? "Elegí un nombre para tu próxima aventura."
    : "Ingresá tus datos para continuar.";
  $("#submit").innerHTML = registering
    ? "Crear cuenta <b>↗</b>"
    : "Entrar <b>↗</b>";

  $("#confirm-wrap").hidden = !registering;
  $("#confirm").required = registering;
  $("#password").autocomplete = registering
    ? "new-password"
    : "current-password";

  $("#switch").innerHTML = registering
    ? '¿Ya tenés cuenta? <button type="button" data-mode="login">Iniciá sesión</button>'
    : '¿Todavía no tenés cuenta? <button type="button" data-mode="register">Registrate</button>';

  $("#message").hidden = true;
}

function restoreAuthForm() {
  formBox.innerHTML = originalFormMarkup;
  setMode(mode);
}

function showProfile(profile) {
  const safeUsername = String(profile.username || "Jugador");
  formBox.innerHTML = `
    <section class="profile-view">
      <div class="profile-avatar" aria-hidden="true">▦</div>
      <p class="profile-kicker">SESIÓN INICIADA</p>
      <h2>¡Hola, ${safeUsername}!</h2>
      <p class="profile-description">Tu cuenta de BlockWorld está conectada.</p>
      <div class="profile-detail">
        <span class="profile-swatch"></span>
        <div>
          <strong>Skin actual</strong>
          <small>Clásica · ${String(profile.skinId || "classic")}</small>
        </div>
      </div>
      <p class="profile-note">Tus datos de perfil se guardan en tu cuenta. No compartas tu contraseña.</p>
      <button type="button" class="submit" data-action="logout">Cerrar sesión</button>
    </section>
  `;
  $("#message").hidden = true;
}

function authErrorMessage(error) {
  console.error("BlockWorld authentication error:", error);

  switch (error?.code) {
    case "auth/email-already-in-use":
      return "Ese nombre de usuario ya está registrado. Probá iniciar sesión.";
    case "auth/invalid-credential":
    case "auth/user-not-found":
    case "auth/wrong-password":
      return "El nombre de usuario o la contraseña no son correctos.";
    case "auth/weak-password":
      return "La contraseña es demasiado débil. Usá al menos 8 caracteres.";
    case "auth/invalid-email":
      return "Firebase no aceptó el identificador interno. Avisame para revisar la configuración.";
    case "auth/operation-not-allowed":
      return "El acceso con correo y contraseña no está habilitado en Firebase.";
    case "auth/too-many-requests":
      return "Hubo demasiados intentos. Esperá un poco antes de volver a probar.";
    case "auth/network-request-failed":
      return "No se pudo conectar con Firebase. Revisá tu conexión a Internet.";
    case "permission-denied":
      return "Firebase Authentication respondió, pero Firestore rechazó el perfil. Tenemos que revisar las reglas publicadas.";
    case "unavailable":
      return "Firestore no está disponible temporalmente. Probá de nuevo más tarde.";
    default:
      return "No se pudo completar la operación. Revisá la conexión y avisame si vuelve a ocurrir.";
  }
}

async function getOrCreateProfile(user, preferredUsername = "") {
  const profileRef = doc(db, "players", user.uid);
  const existingProfile = await getDoc(profileRef);

  if (existingProfile.exists()) {
    return existingProfile.data();
  }

  const email = user.email || "";
  if (!email.endsWith(AUTH_EMAIL_SUFFIX)) {
    throw new Error("La cuenta no tiene el identificador interno esperado.");
  }

  const usernameFromAuth = email.slice(0, -AUTH_EMAIL_SUFFIX.length);
  const username = preferredUsername || usernameFromAuth;

  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    throw new Error("El nombre de usuario de esta cuenta no es válido.");
  }

  const profile = {
    username,
    skinId: "classic",
    createdAt: serverTimestamp()
  };

  await setDoc(profileRef, profile);
  return { ...profile, skinId: "classic" };
}

document.addEventListener("click", async (event) => {
  const modeButton = event.target.closest("[data-mode]");
  if (modeButton) {
    setMode(modeButton.dataset.mode);
    return;
  }

  const actionButton = event.target.closest('[data-action="logout"]');
  if (actionButton) {
    if (authOperationInProgress) return;

    authOperationInProgress = true;
    actionButton.disabled = true;
    try {
      await signOut(auth);
      restoreAuthForm();
      showNotice("Sesión cerrada correctamente.");
    } catch (error) {
      showNotice(authErrorMessage(error), "error");
      actionButton.disabled = false;
    } finally {
      authOperationInProgress = false;
    }
  }
});

document.addEventListener("submit", async (event) => {
  if (event.target.id !== "auth-form") return;
  event.preventDefault();
  if (authOperationInProgress) return;

  const username = $("#username").value.trim();
  const password = $("#password").value;
  const registering = mode === "register";

  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    showNotice("Usá entre 3 y 20 caracteres: letras, números o guion bajo.", "error");
    return;
  }

  if (password.length < 8) {
    showNotice("La contraseña debe tener al menos 8 caracteres.", "error");
    return;
  }

  if (registering && password !== $("#confirm").value) {
    showNotice("Las contraseñas no coinciden.", "error");
    return;
  }

  const submitButton = $("#submit");
  authOperationInProgress = true;
  submitButton.disabled = true;
  submitButton.textContent = registering ? "Creando cuenta..." : "Iniciando sesión...";

  try {
    const internalEmail = usernameToAuthEmail(username);
    let userCredential;

    if (registering) {
      userCredential = await createUserWithEmailAndPassword(
        auth,
        internalEmail,
        password
      );
    } else {
      userCredential = await signInWithEmailAndPassword(
        auth,
        internalEmail,
        password
      );
    }

    const profile = await getOrCreateProfile(userCredential.user, username);
    showProfile(profile);
    showNotice(
      registering
        ? "¡Cuenta creada! Ya podés entrar a BlockWorld desde este dispositivo."
        : "¡Bienvenido de nuevo! Iniciaste sesión correctamente."
    );
  } catch (error) {
    // Si Auth inició sesión pero el perfil falló, cerramos la sesión.
    // La cuenta de Auth permanece; al volver a entrar se reintentará crear el perfil.
    if (auth.currentUser) {
      await signOut(auth).catch(() => {});
    }
    restoreAuthForm();
    showNotice(authErrorMessage(error), "error");
  } finally {
    authOperationInProgress = false;
    const button = $("#submit");
    if (button) button.disabled = false;
  }
});

onAuthStateChanged(auth, async (user) => {
  if (authOperationInProgress) return;

  if (!user) {
    restoreAuthForm();
    return;
  }

  try {
    const profile = await getOrCreateProfile(user);
    showProfile(profile);
  } catch (error) {
    await signOut(auth).catch(() => {});
    restoreAuthForm();
    showNotice(authErrorMessage(error), "error");
  }
});
=== "register";
  $("#eyebrow").textContent = registering ? "EMPEZÁ TU AVENTURA" : "QUÉ BUENO VERTE DE NUEVO";
  $("#heading").textContent = registering ? "Creá tu cuenta." : "Entrá a tu mundo.";
  $("#subtitle").textContent = registering ? "Elegí un nombre para tu próxima aventura." : "Ingresá tus datos para continuar.";
  $("#submit").innerHTML = registering ? "Crear cuenta <b>↗</b>" : "Entrar <b>↗</b>";
  $("#confirm-wrap").hidden = !registering;
  $("#confirm").required = registering;
  $("#password").autocomplete = registering ? "new-password" : "current-password";
  $("#switch").innerHTML = registering ? '¿Ya tenés cuenta? <button type="button" data-mode="login">Iniciá sesión</button>' : '¿Todavía no tenés cuenta? <button type="button" data-mode="register">Registrate</button>';
  $("#message").hidden = true;
}
document.addEventListener("click", event => {
  const button = event.target.closest("[data-mode]");
  if (button) setMode(button.dataset.mode);
});
$("#auth-form").addEventListener("submit", event => {
  event.preventDefault();
  const username = $("#username").value.trim();
  const password = $("#password").value;
  const message = $("#message");
  const error = text => { message.textContent = text; message.className = "error"; message.hidden = false; };
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return error("Usá entre 3 y 20 caracteres: letras, números o guion bajo.");
  if (password.length < 8) return error("La contraseña debe tener al menos 8 caracteres.");
  if (mode === "register" && password !== $("#confirm").value) return error("Las contraseñas no coinciden.");
  message.className = "";
  message.textContent = mode === "register" ? "Pantalla lista. Falta conectar el servicio seguro para crear tu cuenta." : "Pantalla lista. Falta conectar el servicio seguro para iniciar sesión.";
  message.hidden = false;
});
// No guardamos credenciales. La autenticación real se habilitará al configurar el backend seguro.
