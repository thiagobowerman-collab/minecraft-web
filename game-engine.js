const WORLD_RADIUS = 18;
const PLAYER_RADIUS = 0.30;
const PLAYER_HEIGHT = 1.78;
const BLOCK_LABELS = { 1: "Césped", 2: "Tierra", 3: "Piedra", 4: "Madera" };

export async function startWorldGame(container, options = {}) {
  const THREE = await import("https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js");
  if (!container) throw new Error("No se encontró el contenedor del mundo.");

  const gameMode = options.gameMode === "creative" ? "creative" : "survival";
  const seed = Number.isFinite(options.seed) ? options.seed : 12345;
  const overrides = new Map();
  for (const edit of options.edits || []) {
    if (Number.isInteger(edit.x) && Number.isInteger(edit.y) && Number.isInteger(edit.z)) {
      overrides.set(blockKey(edit.x, edit.y, edit.z), Number(edit.type) || 0);
    }
  }

  let disposed = false;
  let animationFrame = 0;
  let lastFrame = performance.now();
  let yaw = 0;
  let pitch = 0;
  let selectedBlock = 1;
  let velocityY = 0;
  let grounded = false;
  let pointerLocked = false;
  let touchLookPointer = null;
  let lastTouchLook = null;
  let saveState = "saved";
  const keys = new Set();
  const meshes = [];
  const instanceBlocks = new WeakMap();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#9fc5cf");
  scene.fog = new THREE.Fog("#9fc5cf", 28, 65);

  const camera = new THREE.PerspectiveCamera(72, 1, 0.1, 100);
  camera.rotation.order = "YXZ";

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = "bw-world-canvas";
  renderer.domElement.setAttribute("aria-label", "Mundo 3D de BlockWorld. Usá WASD para moverte.");
  renderer.domElement.style.touchAction = "none";

  scene.add(new THREE.HemisphereLight("#e7f4ff", "#62704a", 2.0));
  const sunlight = new THREE.DirectionalLight("#fff2d7", 2.1);
  sunlight.position.set(-12, 25, 10);
  scene.add(sunlight);

  const blockGeometry = new THREE.BoxGeometry(1, 1, 1);
  const materials = {
    1: new THREE.MeshLambertMaterial({ color: "#78a94d" }),
    2: new THREE.MeshLambertMaterial({ color: "#936b45" }),
    3: new THREE.MeshLambertMaterial({ color: "#858b8a" }),
    4: new THREE.MeshLambertMaterial({ color: "#8c6038" })
  };

  const player = {
    x: 0,
    y: terrainHeight(0, 0, seed) + 1.02,
    z: 0
  };

  const ui = document.createElement("div");
  ui.className = "bw-game-ui";
  ui.innerHTML = `
    <div class="bw-hud-top">
      <div class="bw-world-heading">
        <strong>${escapeText(options.name || "Mi mundo")}</strong>
        <span>${gameMode === "creative" ? "CREATIVO" : "SUPERVIVENCIA"}</span>
      </div>
      <div class="bw-hud-actions">
        <span class="bw-save-indicator" id="bw-save-indicator">● Guardado</span>
        <button type="button" class="bw-exit-button" data-engine-exit>Salir</button>
      </div>
    </div>
    <div class="bw-crosshair" aria-hidden="true"><i></i><b></b></div>
    <div class="bw-block-name" id="bw-block-name">${BLOCK_LABELS[selectedBlock]}</div>
    <div class="bw-hotbar" aria-label="Bloques para colocar">
      <button type="button" class="is-selected" data-block-type="1"><span class="bw-block-swatch grass"></span><small>1</small></button>
      <button type="button" data-block-type="2"><span class="bw-block-swatch dirt"></span><small>2</small></button>
      <button type="button" data-block-type="3"><span class="bw-block-swatch stone"></span><small>3</small></button>
      <button type="button" data-block-type="4"><span class="bw-block-swatch wood"></span><small>4</small></button>
    </div>
    <div class="bw-desktop-help">W A S D: moverse · ${gameMode === "creative" ? "ESPACIO: subir · SHIFT: bajar" : "ESPACIO: saltar"} · Clic izquierdo: romper · Clic derecho: colocar · 1–4: bloques · ESC: liberar el mouse</div>
    <div class="bw-mobile-controls" aria-label="Controles táctiles">
      <div class="bw-dpad">
        <button type="button" data-hold-key="w" aria-label="Avanzar">▲</button>
        <div><button type="button" data-hold-key="a" aria-label="Mover a la izquierda">◀</button><button type="button" data-hold-key="s" aria-label="Retroceder">▼</button><button type="button" data-hold-key="d" aria-label="Mover a la derecha">▶</button></div>
      </div>
      <div class="bw-mobile-actions">
        <button type="button" data-hold-key=" " aria-label="Saltar">Saltar</button>
        <button type="button" data-engine-mine>Romper</button>
        <button type="button" data-engine-place>Colocar</button>
      </div>
    </div>
    <div class="bw-start-overlay" id="bw-start-overlay">
      <div class="bw-start-card"><span>BLOCKWORLD</span><h2>Tu mundo está listo</h2><p>Hacé clic para empezar a jugar.</p><small>WASD para moverte · Mouse para mirar</small></div>
    </div>
  `;

  container.classList.add("bw-game-mount");
  container.innerHTML = "";
  container.append(renderer.domElement, ui);

  const isTouchDevice = window.matchMedia?.("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
  const startOverlay = ui.querySelector("#bw-start-overlay");
  const saveIndicator = ui.querySelector("#bw-save-indicator");
  if (isTouchDevice) startOverlay.classList.add("is-hidden");

  function blockKey(x, y, z) {
    return `${x},${y},${z}`;
  }

  function terrainHeight(x, z, worldSeed) {
    const offset = (worldSeed % 997) / 997;
    const wave = Math.sin((x + offset * 9) * 0.28) * 1.15
      + Math.cos((z - offset * 7) * 0.25) * 1.05
      + Math.sin((x + z + offset * 13) * 0.13) * 0.75;
    return Math.max(1, Math.min(6, Math.floor(3 + wave)));
  }

  function generatedBlock(x, y, z) {
    if (x < -WORLD_RADIUS || x > WORLD_RADIUS || z < -WORLD_RADIUS || z > WORLD_RADIUS || y < 0) return 0;
    const height = terrainHeight(x, z, seed);
    if (y > height) return 0;
    if (y === height) return 1;
    if (y >= height - 2) return 2;
    return 3;
  }

  function getBlock(x, y, z) {
    const key = blockKey(x, y, z);
    return overrides.has(key) ? overrides.get(key) : generatedBlock(x, y, z);
  }

  function blockIntersectsPlayer(x, y, z) {
    return x + 0.5 > player.x - PLAYER_RADIUS
      && x - 0.5 < player.x + PLAYER_RADIUS
      && y + 0.5 > player.y
      && y - 0.5 < player.y + PLAYER_HEIGHT
      && z + 0.5 > player.z - PLAYER_RADIUS
      && z - 0.5 < player.z + PLAYER_RADIUS;
  }

  function setBlock(x, y, z, type) {
    if (y < 0 || y > 24 || Math.abs(x) > WORLD_RADIUS || Math.abs(z) > WORLD_RADIUS) return;
    const key = blockKey(x, y, z);
    overrides.set(key, type);
    rebuildBlockMeshes();
    setSaveIndicator("saving");
    Promise.resolve(options.onBlockChange?.({ x, y, z, type })).then(() => {
      setSaveIndicator("saved");
    }).catch(error => {
      console.error("BlockWorld: no se pudo guardar el bloque", error);
      setSaveIndicator("error");
      options.onSaveStatus?.(false, "No se pudo guardar este cambio en la nube.");
    });
  }

  function setSaveIndicator(state) {
    if (!saveIndicator) return;
    saveIndicator.classList.toggle("is-saving", !options.temporary && state === "saving");
    saveIndicator.classList.toggle("is-error", !options.temporary && state === "error");
    saveIndicator.textContent = options.temporary ? "● Temporal" : state === "saving" ? "● Guardando…" : state === "error" ? "● Error al guardar" : "● Guardado";
  }

  function rebuildBlockMeshes() {
    for (const mesh of meshes) scene.remove(mesh);
    meshes.length = 0;

    const buckets = new Map([[1, []], [2, []], [3, []], [4, []]]);
    for (let x = -WORLD_RADIUS; x <= WORLD_RADIUS; x++) {
      for (let z = -WORLD_RADIUS; z <= WORLD_RADIUS; z++) {
        for (let y = 0; y <= 24; y++) {
          const type = getBlock(x, y, z);
          if (type > 0 && buckets.has(type)) buckets.get(type).push({ x, y, z });
        }
      }
    }

    for (const [type, blocks] of buckets) {
      if (!blocks.length) continue;
      const mesh = new THREE.InstancedMesh(blockGeometry, materials[type], blocks.length);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const dummy = new THREE.Object3D();
      blocks.forEach((block, index) => {
        dummy.position.set(block.x, block.y, block.z);
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.userData.blockType = type;
      instanceBlocks.set(mesh, blocks);
      scene.add(mesh);
      meshes.push(mesh);
    }
  }

  function collidesAt(x, feetY, z) {
    const minX = Math.floor(x - PLAYER_RADIUS - 0.5);
    const maxX = Math.floor(x + PLAYER_RADIUS + 0.5);
    const minY = Math.floor(feetY - 0.5);
    const maxY = Math.floor(feetY + PLAYER_HEIGHT + 0.5);
    const minZ = Math.floor(z - PLAYER_RADIUS - 0.5);
    const maxZ = Math.floor(z + PLAYER_RADIUS + 0.5);
    for (let bx = minX; bx <= maxX; bx++) {
      for (let by = minY; by <= maxY; by++) {
        for (let bz = minZ; bz <= maxZ; bz++) {
          if (getBlock(bx, by, bz) <= 0) continue;
          const overlapsX = x + PLAYER_RADIUS > bx - 0.5 && x - PLAYER_RADIUS < bx + 0.5;
          const overlapsY = feetY + PLAYER_HEIGHT > by - 0.5 && feetY < by + 0.5;
          const overlapsZ = z + PLAYER_RADIUS > bz - 0.5 && z - PLAYER_RADIUS < bz + 0.5;
          if (overlapsX && overlapsY && overlapsZ) return true;
        }
      }
    }
    return false;
  }

  function setSelectedBlock(type) {
    if (!BLOCK_LABELS[type]) return;
    selectedBlock = type;
    ui.querySelectorAll("[data-block-type]").forEach(button => {
      button.classList.toggle("is-selected", Number(button.dataset.blockType) === type);
    });
    const name = ui.querySelector("#bw-block-name");
    if (name) name.textContent = BLOCK_LABELS[type];
  }

  const raycaster = new THREE.Raycaster();
  const screenCenter = new THREE.Vector2(0, 0);

  function targetBlock() {
    raycaster.setFromCamera(screenCenter, camera);
    const hits = raycaster.intersectObjects(meshes, false);
    return hits.find(hit => hit.distance <= 6 && Number.isInteger(hit.instanceId)) || null;
  }

  function mineOrPlace(action) {
    const hit = targetBlock();
    if (!hit) return;
    const blockList = instanceBlocks.get(hit.object);
    const target = blockList?.[hit.instanceId];
    if (!target) return;

    if (action === "mine") {
      if (target.y === 0) return;
      setBlock(target.x, target.y, target.z, 0);
      return;
    }

    const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    const x = target.x + Math.round(normal.x);
    const y = target.y + Math.round(normal.y);
    const z = target.z + Math.round(normal.z);
    if (getBlock(x, y, z) > 0) return;
    if (gameMode === "survival" && blockIntersectsPlayer(x, y, z)) return;
    setBlock(x, y, z, selectedBlock);
  }

  function updateCamera() {
    camera.position.set(player.x, player.y + 1.62, player.z);
    camera.rotation.y = yaw;
    camera.rotation.x = pitch;
  }

  function onResize() {
    if (disposed) return;
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  function onKeyDown(event) {
    const key = event.key.toLowerCase();
    if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) event.preventDefault();
    if (/^[1-4]$/.test(key)) setSelectedBlock(Number(key));
    keys.add(key);
    if (key === " " && gameMode === "survival" && grounded) {
      velocityY = 8.3;
      grounded = false;
    }
  }

  function onKeyUp(event) {
    keys.delete(event.key.toLowerCase());
  }

  function onMouseMove(event) {
    if (!pointerLocked) return;
    yaw -= event.movementX * 0.0022;
    pitch -= event.movementY * 0.0022;
    pitch = Math.max(-1.45, Math.min(1.45, pitch));
  }

  function onPointerLockChange() {
    pointerLocked = document.pointerLockElement === renderer.domElement;
    startOverlay.classList.toggle("is-hidden", pointerLocked || isTouchDevice);
  }

  function onCanvasClick() {
    if (!isTouchDevice && !pointerLocked) {
      renderer.domElement.requestPointerLock?.();
    }
  }

  function onMouseDown(event) {
    if (!pointerLocked) return;
    event.preventDefault();
    if (event.button === 0) mineOrPlace("mine");
    if (event.button === 2) mineOrPlace("place");
  }

  function onContextMenu(event) {
    event.preventDefault();
  }

  function onTouchPointerDown(event) {
    if (!isTouchDevice || event.pointerType !== "touch") return;
    touchLookPointer = event.pointerId;
    lastTouchLook = { x: event.clientX, y: event.clientY };
  }

  function onTouchPointerMove(event) {
    if (!isTouchDevice || event.pointerId !== touchLookPointer || !lastTouchLook) return;
    const dx = event.clientX - lastTouchLook.x;
    const dy = event.clientY - lastTouchLook.y;
    yaw -= dx * 0.006;
    pitch = Math.max(-1.45, Math.min(1.45, pitch - dy * 0.006));
    lastTouchLook = { x: event.clientX, y: event.clientY };
  }

  function onTouchPointerUp(event) {
    if (event.pointerId === touchLookPointer) {
      touchLookPointer = null;
      lastTouchLook = null;
    }
  }

  function holdKeyStart(event) {
    event.preventDefault();
    const key = event.currentTarget.dataset.holdKey;
    if (!key) return;
    keys.add(key);
    if (key === " " && gameMode === "survival" && grounded) {
      velocityY = 8.3;
      grounded = false;
    }
  }

  function holdKeyEnd(event) {
    const key = event.currentTarget.dataset.holdKey;
    if (key) keys.delete(key);
  }

  function onExitClick() {
    if (document.pointerLockElement) document.exitPointerLock?.();
    dispose();
    options.onExit?.();
  }

  function updatePlayer(delta) {
    const forwardInput = (keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0);
    const sideInput = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
    const length = Math.hypot(forwardInput, sideInput) || 1;
    const speed = gameMode === "creative" ? 8 : 5.2;
    const forwardX = -Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const moveX = (forwardX * forwardInput + rightX * sideInput) / length * speed * delta;
    const moveZ = (forwardZ * forwardInput + rightZ * sideInput) / length * speed * delta;

    const nextX = Math.max(-WORLD_RADIUS + 0.35, Math.min(WORLD_RADIUS - 0.35, player.x + moveX));
    const nextZ = Math.max(-WORLD_RADIUS + 0.35, Math.min(WORLD_RADIUS - 0.35, player.z + moveZ));

    if (gameMode === "creative") {
      player.x = nextX;
      player.z = nextZ;
      const vertical = (keys.has(" ") ? 1 : 0) - (keys.has("shift") || keys.has("shiftleft") ? 1 : 0);
      player.y += vertical * speed * delta;
    } else {
      if (!collidesAt(nextX, player.y, player.z)) player.x = nextX;
      if (!collidesAt(player.x, player.y, nextZ)) player.z = nextZ;
      velocityY -= 22 * delta;
      const nextY = player.y + velocityY * delta;
      if (!collidesAt(player.x, nextY, player.z)) {
        player.y = nextY;
        grounded = false;
      } else {
        if (velocityY < 0) {
          grounded = true;
          let attempts = 0;
          while (collidesAt(player.x, player.y, player.z) && attempts < 100) {
            player.y += 0.02;
            attempts++;
          }
        }
        velocityY = 0;
      }
      if (player.y < -10) {
        player.y = terrainHeight(0, 0, seed) + 1.02;
        player.x = 0;
        player.z = 0;
        velocityY = 0;
      }
    }
  }

  function animate(now) {
    if (disposed) return;
    animationFrame = requestAnimationFrame(animate);
    const delta = Math.min((now - lastFrame) / 1000, 0.05);
    lastFrame = now;
    updatePlayer(delta);
    updateCamera();
    renderer.render(scene, camera);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(animationFrame);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    document.removeEventListener("mousemove", onMouseMove);
    document.removeEventListener("pointerlockchange", onPointerLockChange);
    renderer.domElement.removeEventListener("click", onCanvasClick);
    renderer.domElement.removeEventListener("mousedown", onMouseDown);
    renderer.domElement.removeEventListener("contextmenu", onContextMenu);
    renderer.domElement.removeEventListener("pointerdown", onTouchPointerDown);
    renderer.domElement.removeEventListener("pointermove", onTouchPointerMove);
    renderer.domElement.removeEventListener("pointerup", onTouchPointerUp);
    renderer.domElement.removeEventListener("pointercancel", onTouchPointerUp);
    ui.querySelectorAll("[data-hold-key]").forEach(button => {
      button.removeEventListener("pointerdown", holdKeyStart);
      button.removeEventListener("pointerup", holdKeyEnd);
      button.removeEventListener("pointerleave", holdKeyEnd);
      button.removeEventListener("pointercancel", holdKeyEnd);
    });
    ui.querySelector("[data-engine-exit]")?.removeEventListener("click", onExitClick);
    ui.querySelector("[data-engine-mine]")?.removeEventListener("click", () => mineOrPlace("mine"));
    ui.querySelector("[data-engine-place]")?.removeEventListener("click", () => mineOrPlace("place"));
    ui.querySelectorAll("[data-block-type]").forEach(button => button.removeEventListener("click", selectBlockHandler));
    if (document.pointerLockElement === renderer.domElement) document.exitPointerLock?.();
    for (const mesh of meshes) scene.remove(mesh);
    blockGeometry.dispose();
    Object.values(materials).forEach(material => material.dispose());
    renderer.dispose();
    container.innerHTML = "";
    container.classList.remove("bw-game-mount");
  }

  function selectBlockHandler(event) {
    setSelectedBlock(Number(event.currentTarget.dataset.blockType));
  }

  setSaveIndicator("saved");
  rebuildBlockMeshes();
  onResize();
  updateCamera();

  window.addEventListener("resize", onResize);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  document.addEventListener("mousemove", onMouseMove);
  document.addEventListener("pointerlockchange", onPointerLockChange);
  renderer.domElement.addEventListener("click", onCanvasClick);
  renderer.domElement.addEventListener("mousedown", onMouseDown);
  renderer.domElement.addEventListener("contextmenu", onContextMenu);
  renderer.domElement.addEventListener("pointerdown", onTouchPointerDown);
  renderer.domElement.addEventListener("pointermove", onTouchPointerMove);
  renderer.domElement.addEventListener("pointerup", onTouchPointerUp);
  renderer.domElement.addEventListener("pointercancel", onTouchPointerUp);
  ui.querySelector("[data-engine-exit]").addEventListener("click", onExitClick);
  ui.querySelector("[data-engine-mine]").addEventListener("click", () => mineOrPlace("mine"));
  ui.querySelector("[data-engine-place]").addEventListener("click", () => mineOrPlace("place"));
  ui.querySelectorAll("[data-block-type]").forEach(button => button.addEventListener("click", selectBlockHandler));
  ui.querySelectorAll("[data-hold-key]").forEach(button => {
    button.addEventListener("pointerdown", holdKeyStart);
    button.addEventListener("pointerup", holdKeyEnd);
    button.addEventListener("pointerleave", holdKeyEnd);
    button.addEventListener("pointercancel", holdKeyEnd);
  });
  startOverlay.addEventListener("click", () => renderer.domElement.requestPointerLock?.());

  animationFrame = requestAnimationFrame(animate);
  return { dispose };
}

function escapeText(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}
