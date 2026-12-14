const $ = (selector) => document.querySelector(selector);
let mode = "login";
function setMode(next) {
  mode = next;
  document.querySelectorAll(".tab").forEach(button => button.classList.toggle("selected", button.dataset.mode === mode));
  const registering = mode === "register";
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
