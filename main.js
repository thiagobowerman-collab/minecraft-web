
import { auth, db } from "./firebase-config.js";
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
const initialFormMarkup = formBox.innerHTML;
const AUTH_EMAIL_SUFFIX = "@accounts.blockworld.invalid";

let mode = "login";
let busy = false;

function toAuthEmail(username) {
  return username.trim().toLowerCase() + AUTH_EMAIL_SUFFIX;
}

function showNotice(message, type = "success") {
  const notice = $("#message");
  if (!notice) return;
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

function restoreForm() {
  formBox.innerHTML = initialFormMarkup;
  setMode(mode);
}

function renderProfile(profile) {
  const username = String(profile.username || "Jugador");
  const skinId = String(profile.skinId || "classic");

  formBox.innerHTML = `
    <section class="profile-view">
      <div class="profile-avatar">▦</div>
      <p class="profile-kicker">SESIÓN INICIADA</p>
      <h2>¡Hola, ${username}!</h2>
      <p class="profile-description">
        Tu cuenta de BlockWorld está conectada.
      </p>

      <div class="profile-detail">
        <span class="profile-swatch"></span>
        <div>
          <strong>Skin actual</strong>
          <small>Clásica · ${skinId}</small>
        </div>
      </div>

      <p class="profile-note">
        Tu perfil está guardado en tu cuenta.
        No compartas tu contraseña.
      </p>

      <div id="message" role="status" hidden></div>

      <button type="button" class="submit" data-action="logout">
        Cerrar sesión
      </button>
    </section>
  `;
}

async function getOrCreateProfile(user, preferredUsername = "") {
  const profileRef = doc(db, "players", user.uid);
  const snapshot = await getDoc(profileRef);

  if (snapshot.exists()) {
    return snapshot.data();
  }

  const email = user.email || "";

  if (!email.endsWith(AUTH_EMAIL_SUFFIX)) {
    throw new Error("Identificador interno incorrecto.");
  }

  const usernameFromAuth = email.slice(
    0,
    -AUTH_EMAIL_SUFFIX.length
  );

  const username = preferredUsername || usernameFromAuth;

  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    throw new Error("Nombre de usuario no válido.");
  }

  const profile = {
    username,
    skinId: "classic",
    createdAt: serverTimestamp()
  };

  await setDoc(profileRef, profile);

  return {
    username,
    skinId: "classic"
  };
}

function friendlyError(error) {
  console.error("BlockWorld:", error);

  switch (error?.code) {
    case "auth/email-already-in-use":
      return "Ese nombre ya está registrado. Probá iniciar sesión.";

    case "auth/invalid-credential":
    case "auth/user-not-found":
    case "auth/wrong-password":
      return "El nombre o la contraseña son incorrectos.";

    case "auth/weak-password":
      return "La contraseña debe tener al menos 8 caracteres.";

    case "auth/invalid-email":
      return "Firebase rechazó el identificador interno.";

    case "auth/operation-not-allowed":
      return "El acceso con contraseña no está habilitado.";

    case "auth/too-many-requests":
      return "Hubo demasiados intentos. Esperá un poco.";

    case "auth/network-request-failed":
      return "No se pudo conectar con Firebase.";

    case "permission-denied":
      return "Firestore rechazó el guardado del perfil. Revisemos las reglas.";

    case "unavailable":
      return "Firestore no está disponible temporalmente.";

    default:
      return error?.message || "No se pudo completar la operación.";
  }
}

document.addEventListener("click", async (event) => {
  const modeButton = event.target.closest("[data-mode]");

  if (modeButton) {
    setMode(modeButton.dataset.mode);
    return;
  }

  const logoutButton = event.target.closest(
    '[data-action="logout"]'
  );

  if (!logoutButton || busy) return;

  busy = true;
  logoutButton.disabled = true;

  try {
    await signOut(auth);
    restoreForm();
    showNotice("Sesión cerrada correctamente.");
  } catch (error) {
    showNotice(friendlyError(error), "error");
    logoutButton.disabled = false;
  } finally {
    busy = false;
  }
});

document.addEventListener("submit", async (event) => {
  if (event.target.id !== "auth-form") return;

  event.preventDefault();

  if (busy) return;

  const username = $("#username").value.trim();
  const password = $("#password").value;
  const registering = mode === "register";

  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    showNotice(
      "Usá entre 3 y 20 caracteres: letras, números o guion bajo.",
      "error"
    );
    return;
  }

  if (password.length < 8) {
    showNotice(
      "La contraseña debe tener al menos 8 caracteres.",
      "error"
    );
    return;
  }

  if (registering && password !== $("#confirm").value) {
    showNotice("Las contraseñas no coinciden.", "error");
    return;
  }

  busy = true;

  const submitButton = $("#submit");
  submitButton.disabled = true;
  submitButton.textContent = registering
    ? "Creando cuenta..."
    : "Iniciando sesión...";

  try {
    const authEmail = toAuthEmail(username);

    const credentials = registering
      ? await createUserWithEmailAndPassword(
          auth,
          authEmail,
          password
        )
      : await signInWithEmailAndPassword(
          auth,
          authEmail,
          password
        );

    const profile = await getOrCreateProfile(
      credentials.user,
      username
    );

    renderProfile(profile);

    showNotice(
      registering
        ? "¡Cuenta creada correctamente! Tu perfil ya está guardado."
        : "¡Bienvenido de nuevo! Iniciaste sesión correctamente."
    );

  } catch (error) {
    if (auth.currentUser) {
      await signOut(auth).catch(() => {});
    }

    restoreForm();
    showNotice(friendlyError(error), "error");

  } finally {
    busy = false;

    const button = $("#submit");
    if (button) button.disabled = false;
  }
});

onAuthStateChanged(auth, async (user) => {
  if (busy) return;

  if (!user) {
    restoreForm();
    return;
  }

  busy = true;

  try {
    const profile = await getOrCreateProfile(user);
    renderProfile(profile);

  } catch (error) {
    await signOut(auth).catch(() => {});
    restoreForm();
    showNotice(friendlyError(error), "error");

  } finally {
    busy = false;
  }
});
