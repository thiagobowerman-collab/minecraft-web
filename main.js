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
  updateDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const $ = (selector) => document.querySelector(selector);
const appShell = $(".shell");
const initialShellMarkup = appShell.innerHTML;
const AUTH_EMAIL_SUFFIX = "@accounts.blockworld.invalid";

let mode = "login";
let busy = false;
let currentUser = null;
let currentProfile = null;
let activePanel = "home";
let flashMessage = "";
let flashIsError = false;

const SKINS = [
  { id: "classic", name: "Clásica", description: "El estilo original de BlockWorld." },
  { id: "explorer", name: "Explorador", description: "Listo para descubrir nuevos lugares." },
  { id: "ranger", name: "Guardabosques", description: "Un estilo inspirado en la naturaleza." },
  { id: "adventurer", name: "Aventurero", description: "Preparado para cualquier desafío." }
];

function authEmail(username) {
  return username.trim().toLowerCase() + AUTH_EMAIL_SUFFIX;
}

function showAuthNotice(message, error = false) {
  const element = $("#message");
  if (!element) return;
  element.textContent = message;
  element.className = error ? "error" : "";
  element.hidden = false;
}

function setMode(nextMode) {
  mode = nextMode;
  const registering = mode === "register";

  document.querySelectorAll(".tab").forEach(button => {
    button.classList.toggle("selected", button.dataset.mode === mode);
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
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
  $("#submit").textContent = registering ? "Crear cuenta" : "Entrar";
  $("#confirm-wrap").hidden = !registering;
  $("#confirm").required = registering;
  $("#password").autocomplete = registering ? "new-password" : "current-password";
  $("#switch").innerHTML = registering
    ? '¿Ya tenés cuenta? <button type="button" data-mode="login">Iniciá sesión</button>'
    : '¿Todavía no tenés cuenta? <button type="button" data-mode="register">Registrate</button>';
  $("#message").hidden = true;
}

function restoreForm() {
  document.body.classList.remove("game-mode");
  appShell.className = "shell";
  appShell.innerHTML = initialShellMarkup;
  setMode(mode);
}

async function getOrCreateProfile(user, preferredUsername = "") {
  const reference = doc(db, "players", user.uid);
  const snapshot = await getDoc(reference);

  if (snapshot.exists()) return snapshot.data();

  const email = user.email || "";
  if (!email.endsWith(AUTH_EMAIL_SUFFIX)) {
    throw new Error("Identificador interno incorrecto.");
  }

  const username = preferredUsername || email.slice(0, -AUTH_EMAIL_SUFFIX.length);
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    throw new Error("Nombre de usuario no válido.");
  }

  await setDoc(reference, {
    username,
    skinId: "classic",
    createdAt: serverTimestamp()
  });

  return { username, skinId: "classic" };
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
      return "Firestore rechazó el guardado. Revisemos las reglas.";
    case "unavailable":
      return "Firestore no está disponible temporalmente.";
    default:
      return "No se pudo completar la operación. Revisemos el error.";
  }
}

function headerMarkup() {
  const username = escapeHtml(currentProfile?.username || "Jugador");
  return `
    <header class="game-topbar">
      <button class="game-brand" type="button" data-action="home" aria-label="Volver al menú">
        <span class="game-brand-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
        <span>BLOCK<span class="brand-accent">WORLD</span></span>
      </button>
      <div class="topbar-center"><span class="status-dot"></span> MUNDO DE BLOQUES <span class="topbar-version">BETA</span></div>
      <button class="account-chip" type="button" data-panel="account">
        <span class="account-avatar">${username.slice(0, 1).toUpperCase()}</span>
        <span class="account-name">${username}</span>
        <span class="account-chevron">⌄</span>
      </button>
    </header>`;
}

function homeMarkup() {
  const username = escapeHtml(currentProfile?.username || "Jugador");
  return `
    <main class="home-content">
      <section class="world-hero">
        <div class="hero-sky"></div>
        <div class="hero-sun"></div>
        <div class="hero-cloud cloud-one"></div>
        <div class="hero-cloud cloud-two"></div>
        <div class="hero-mountain mountain-one"></div>
        <div class="hero-mountain mountain-two"></div>
        <div class="hero-hills"></div>
        <div class="hero-tree tree-left"><span></span></div>
        <div class="hero-tree tree-right"><span></span></div>
        <div class="hero-ground"></div>
        <div class="hero-copy">
          <p class="hero-kicker">TU AVENTURA EMPIEZA ACÁ</p>
          <h1>Hola, ${username}<span>.</span></h1>
          <p>Un mundo nuevo está esperando que lo construyas.</p>
          <div class="hero-tags"><span>EXPLORÁ</span><span>CONSTRUÍ</span><span>COMPARTÍ</span></div>
        </div>
        <div class="hero-block hero-block-a"></div>
        <div class="hero-block hero-block-b"></div>
      </section>

      <div class="menu-section-heading">
        <div><p class="section-kicker">MENÚ PRINCIPAL</p><h2>¿Qué querés hacer?</h2></div>
        <span class="edition-label">BLOCKWORLD WEB</span>
      </div>

      <section class="menu-grid" aria-label="Opciones principales">
        <button class="menu-card card-single" type="button" data-panel="singleplayer">
          <span class="card-icon icon-single" aria-hidden="true"><i></i><i></i><i></i></span>
          <span class="card-text"><strong>Un jugador</strong><small>Creá y explorá tus propios mundos.</small></span>
          <span class="card-arrow" aria-hidden="true">↗</span>
        </button>
        <button class="menu-card card-multi" type="button" data-panel="multiplayer">
          <span class="card-icon icon-multi" aria-hidden="true"><i></i><i></i><i></i></span>
          <span class="card-text"><strong>Multijugador</strong><small>Invitá amigos con un código.</small></span>
          <span class="card-arrow" aria-hidden="true">↗</span>
        </button>
        <button class="menu-card card-skins" type="button" data-panel="skins">
          <span class="card-icon icon-skin" aria-hidden="true"><i></i><i></i><i></i></span>
          <span class="card-text"><strong>Skins</strong><small>Elegí cómo querés aparecer.</small></span>
          <span class="card-arrow" aria-hidden="true">↗</span>
        </button>
        <button class="menu-card card-account" type="button" data-panel="account">
          <span class="card-icon icon-account" aria-hidden="true">⚙</span>
          <span class="card-text"><strong>Cuenta y ajustes</strong><small>Tu perfil y las opciones del juego.</small></span>
          <span class="card-arrow" aria-hidden="true">↗</span>
        </button>
      </section>
      <footer class="game-footer"><span>BLOCKWORLD</span><span>UN PROYECTO EN DESARROLLO</span><span>VERSIÓN 0.1</span></footer>
    </main>`;
}

function panelShell(title, eyebrow, description, body) {
  return `
    <main class="panel-content">
      <button class="back-button" type="button" data-action="home"><span aria-hidden="true">←</span> Volver al menú</button>
      <section class="panel-heading"><p class="section-kicker">${eyebrow}</p><h1>${title}</h1><p>${description}</p></section>
      ${body}
    </main>`;
}

function singleplayerMarkup() {
  return panelShell(
    "Tus mundos",
    "UN JUGADOR",
    "Tus aventuras individuales van a quedar guardadas en tu cuenta.",
    `<section class="empty-worlds">
      <div class="empty-cubes" aria-hidden="true"><i></i><i></i><i></i></div>
      <h2>Tu lista de mundos está vacía</h2>
      <p>En la próxima etapa vas a poder crear tu primer mundo, elegir Supervivencia o Creativo y volver a jugarlo desde cualquier dispositivo.</p>
      <span class="feature-status">PRÓXIMAMENTE · ETAPA 2</span>
    </section>`
  );
}

function multiplayerMarkup() {
  return panelShell(
    "Jugá con amigos",
    "MULTIJUGADOR",
    "Compartí tus aventuras con hasta cinco jugadores.",
    `<section class="coming-panel multiplayer-panel">
      <div class="coming-art" aria-hidden="true"><span>●</span><span>●</span><span>●</span></div>
      <div class="coming-copy"><span class="feature-status">PRÓXIMAMENTE · ETAPA 4</span><h2>Los mundos compartidos están en camino</h2><p>Vamos a agregar la creación de salas, códigos de invitación y conexión entre dispositivos. Por ahora, esta sección es una vista previa.</p></div>
    </section>`
  );
}

function skinsMarkup() {
  const selected = currentProfile?.skinId || "classic";
  const cards = SKINS.map((skin, index) => `
    <button class="skin-card ${selected === skin.id ? "is-selected" : ""}" type="button" data-skin="${skin.id}" aria-pressed="${selected === skin.id}">
      <span class="skin-preview skin-${skin.id}"><i class="skin-head"></i><i class="skin-body"></i><i class="skin-arm left"></i><i class="skin-arm right"></i><i class="skin-leg left"></i><i class="skin-leg right"></i></span>
      <span class="skin-card-info"><strong>${skin.name}</strong><small>${skin.description}</small></span>
      <span class="skin-check" aria-hidden="true">${selected === skin.id ? "✓" : "+"}</span>
    </button>`).join("");

  return panelShell(
    "Elegí tu skin",
    "PERSONALIZACIÓN",
    "Tu personaje te representa en cada aventura.",
    `<p class="skins-note">Estas son las primeras skins originales de BlockWorld. Más adelante agregaremos una biblioteca más amplia y la opción de subir tus propios diseños PNG.</p>
     <section class="skins-grid" aria-label="Skins disponibles">${cards}</section>
     <p class="skin-save-hint">La selección se guarda automáticamente en tu perfil.</p>`
  );
}

function accountMarkup() {
  const username = escapeHtml(currentProfile?.username || "Jugador");
  const skin = SKINS.find(item => item.id === currentProfile?.skinId)?.name || "Clásica";
  return panelShell(
    "Tu cuenta",
    "PERFIL DEL JUGADOR",
    "Esta es la información asociada a tu cuenta de BlockWorld.",
    `<section class="account-panel">
      <div class="account-profile-avatar">${username.slice(0, 1).toUpperCase()}</div>
      <div class="account-profile-main"><span class="feature-status">CUENTA ACTIVA</span><h2>${username}</h2><p>Jugador de BlockWorld</p></div>
      <div class="account-data-row"><span>Nombre de usuario</span><strong>${username}</strong></div>
      <div class="account-data-row"><span>Skin seleccionada</span><strong>${skin}</strong></div>
      <div class="account-data-row"><span>Almacenamiento</span><strong>Perfil en la nube</strong></div>
      <button class="logout-button" type="button" data-action="logout">Cerrar sesión</button>
    </section>`
  );
}

function renderApp() {
  if (!currentUser || !currentProfile) return;
  document.body.classList.add("game-mode");
  appShell.className = "game-shell";

  let content = homeMarkup();
  if (activePanel === "singleplayer") content = singleplayerMarkup();
  if (activePanel === "multiplayer") content = multiplayerMarkup();
  if (activePanel === "skins") content = skinsMarkup();
  if (activePanel === "account") content = accountMarkup();

  appShell.innerHTML = `<div class="game-app">${headerMarkup()}${content}</div>`;
  if (flashMessage) {
    const toast = document.createElement("div");
    toast.className = `game-toast ${flashIsError ? "toast-error" : ""}`;
    toast.setAttribute("role", "status");
    toast.textContent = flashMessage;
    appShell.appendChild(toast);
    flashMessage = "";
    flashIsError = false;
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

async function selectSkin(skinId) {
  if (busy || !SKINS.some(skin => skin.id === skinId) || !currentUser) return;
  if (currentProfile?.skinId === skinId) return;

  busy = true;
  try {
    await updateDoc(doc(db, "players", currentUser.uid), { skinId });
    currentProfile = { ...currentProfile, skinId };
    flashMessage = `Skin "${SKINS.find(skin => skin.id === skinId).name}" guardada en tu perfil.`;
    activePanel = "skins";
    renderApp();
  } catch (error) {
    console.error("BlockWorld skin update:", error);
    flashMessage = error?.code === "permission-denied"
      ? "Firestore no permitió cambiar la skin. Revisemos las reglas."
      : "No se pudo guardar la skin. Probá de nuevo.";
    flashIsError = true;
    renderApp();
  } finally {
    busy = false;
  }
}

async function handleLogout(button) {
  if (busy) return;
  busy = true;
  if (button) button.disabled = true;
  try {
    await signOut(auth);
    currentUser = null;
    currentProfile = null;
    activePanel = "home";
    mode = "login";
    restoreForm();
  } catch (error) {
    console.error("BlockWorld logout:", error);
    flashMessage = "No se pudo cerrar la sesión. Probá de nuevo.";
    flashIsError = true;
    renderApp();
  } finally {
    busy = false;
  }
}

document.addEventListener("click", async event => {
  const modeButton = event.target.closest("[data-mode]");
  if (modeButton) {
    setMode(modeButton.dataset.mode);
    return;
  }

  const panelButton = event.target.closest("[data-panel]");
  if (panelButton) {
    activePanel = panelButton.dataset.panel;
    renderApp();
    return;
  }

  const skinButton = event.target.closest("[data-skin]");
  if (skinButton) {
    await selectSkin(skinButton.dataset.skin);
    return;
  }

  const actionButton = event.target.closest("[data-action]");
  if (!actionButton) return;

  if (actionButton.dataset.action === "home") {
    activePanel = "home";
    renderApp();
  } else if (actionButton.dataset.action === "logout") {
    await handleLogout(actionButton);
  }
});

document.addEventListener("submit", async event => {
  if (event.target.id !== "auth-form") return;
  event.preventDefault();
  if (busy) return;

  const username = $("#username").value.trim();
  const password = $("#password").value;
  const registering = mode === "register";

  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    showAuthNotice("Usá entre 3 y 20 caracteres: letras, números o guion bajo.", true);
    return;
  }
  if (password.length < 8) {
    showAuthNotice("La contraseña debe tener al menos 8 caracteres.", true);
    return;
  }
  if (registering && password !== $("#confirm").value) {
    showAuthNotice("Las contraseñas no coinciden.", true);
    return;
  }

  busy = true;
  const button = $("#submit");
  button.disabled = true;
  button.textContent = registering ? "Creando cuenta..." : "Iniciando sesión...";

  try {
    const credentials = registering
      ? await createUserWithEmailAndPassword(auth, authEmail(username), password)
      : await signInWithEmailAndPassword(auth, authEmail(username), password);

    currentUser = credentials.user;
    currentProfile = await getOrCreateProfile(credentials.user, username);
    activePanel = "home";
    flashMessage = registering
      ? "¡Cuenta creada! Bienvenido a BlockWorld."
      : "¡Bienvenido de nuevo!";
    renderApp();
  } catch (error) {
    if (auth.currentUser) await signOut(auth).catch(() => {});
    restoreForm();
    showAuthNotice(friendlyError(error), true);
  } finally {
    busy = false;
    const currentButton = $("#submit");
    if (currentButton) currentButton.disabled = false;
  }
});

onAuthStateChanged(auth, async user => {
  if (busy) return;

  if (!user) {
    currentUser = null;
    currentProfile = null;
    restoreForm();
    return;
  }

  busy = true;
  try {
    currentUser = user;
    currentProfile = await getOrCreateProfile(user);
    activePanel = "home";
    renderApp();
  } catch (error) {
    await signOut(auth).catch(() => {});
    currentUser = null;
    currentProfile = null;
    restoreForm();
    showAuthNotice(friendlyError(error), true);
  } finally {
    busy = false;
  }
});
