// ===== Importa desde el import map definido en escenario.html =====
import * as THREE from 'three';
import { VRButton }    from 'three/addons/webxr/VRButton.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { GLTFLoader }  from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader }  from 'three/addons/loaders/KTX2Loader.js';
import { RGBELoader }  from 'three/addons/loaders/RGBELoader.js';

// ===================================================================
//  AJUSTA SOLO ESTO SI TUS NOMBRES/CARPETAS SON DIFERENTES
// ===================================================================
const SCENE_DIR  = './assets/scene/';   // Carpeta donde descomprimiste el zip
const SCENE_FILE = 'scene.gltf';        // Archivo principal (o cambia a 'scene.glb')

// Si tienes un HDRI (opcional), pon la ruta. Si no, déjalo en null.
const HDRI_PATH  = null; // p.ej. './assets/env/studio_small_09_4k.hdr'

// ===================================================================
//  Motor base
// ===================================================================
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);

const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.01, 1000);
camera.position.set(0, 1.7, 6);

// XR RIG: en VR movemos el grupo, no la cámara
const xrRig = new THREE.Group();
xrRig.add(camera);
scene.add(xrRig);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// Mantener exactamente la pose de desktop => usa 'local' (no local-floor)
renderer.xr.setReferenceSpaceType('local');
renderer.xr.enabled = true;

document.body.appendChild(renderer.domElement);
document.body.appendChild(VRButton.createButton(renderer));

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

// ===================================================================
/* Luces y suelo */
scene.add(new THREE.HemisphereLight(0xffffff, 0x1a1a1a, 0.85));

const dir = new THREE.DirectionalLight(0xffffff, 1.1);
dir.position.set(5, 10, 5);
dir.castShadow = true;
dir.shadow.mapSize.set(2048, 2048);
scene.add(dir);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(500, 500),
  new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// ===================================================================
//  Entorno (HDRI opcional)
// ===================================================================
const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();

if (HDRI_PATH) {
  new RGBELoader().load(
    HDRI_PATH,
    (hdr) => {
      const envMap = pmrem.fromEquirectangular(hdr).texture;
      scene.environment = envMap;     // iluminación PBR
      // scene.background = envMap;   // descomenta si quieres usar el HDR como fondo
      hdr.dispose();
    },
    undefined,
    (err) => console.warn('No se pudo cargar HDRI:', err)
  );
}

// ===================================================================
//  Cargadores GLTF (con DRACO/KTX2) y FBX (por si fuera necesario)
// ===================================================================
const gltfLoader = new GLTFLoader();

// DRACO para .glb/.gltf comprimidos
const draco = new DRACOLoader();
draco.setDecoderPath('https://unpkg.com/three@0.160.0/examples/jsm/libs/draco/');
gltfLoader.setDRACOLoader(draco);

// KTX2 para texturas comprimidas (si tu escena las usa)
const ktx2 = new KTX2Loader()
  .setTranscoderPath('https://unpkg.com/three@0.160.0/examples/jsm/libs/basis/')
  .detectSupport(renderer);
gltfLoader.setKTX2Loader(ktx2);

// -------------------------------------------------------------------
// MUY IMPORTANTE PARA multi-archivo (.gltf + .bin + /textures):
// forzamos que todos los recursos se resuelvan desde SCENE_DIR
// -------------------------------------------------------------------
gltfLoader.setPath(SCENE_DIR);
gltfLoader.setResourcePath(SCENE_DIR);

// ===================================================================
//  Utilidades
// ===================================================================
let root = null;
let mixers = [];

// Pose previa a VR (para restaurar al salir)
const preVR_localPos  = new THREE.Vector3();
const preVR_localQuat = new THREE.Quaternion();

// Aux para copiar la vista de desktop EXACTA al entrar a VR
function copyDesktopPoseToVRRig() {
  // Guarda la pose local actual (desktop) para restaurar luego
  preVR_localPos.copy(camera.position);
  preVR_localQuat.copy(camera.quaternion);

  // Obtén pose MUNDIAL actual de la cámara (lo que realmente ves en desktop)
  const worldPos  = new THREE.Vector3();
  const worldQuat = new THREE.Quaternion();
  camera.getWorldPosition(worldPos);
  camera.getWorldQuaternion(worldQuat);

  // Para VR, el headset controla la cámara; ponemos la cámara en el origen del rig,
  // y movemos/rotamos el RIG a la pose mundial que tenías en desktop.
  camera.position.set(0, 0, 0);
  camera.quaternion.identity();

  xrRig.position.copy(worldPos);
  xrRig.quaternion.copy(worldQuat);
}

function restoreDesktopPoseFromVRRig() {
  // Devuelve cámara a su pose local previa (desktop)
  camera.position.copy(preVR_localPos);
  camera.quaternion.copy(preVR_localQuat);

  // RIG vuelve a identidad (no afecta desktop)
  xrRig.position.set(0, 0, 0);
  xrRig.quaternion.identity();
}

function centerAndAutoscale(object3d, targetDiameter = 40) {
  const box = new THREE.Box3().setFromObject(object3d);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  const scale  = targetDiameter / maxDim;

  // Centrar en origen
  object3d.position.sub(center);
  // Escalar globalmente
  object3d.scale.multiplyScalar(scale);

  // Volver a medir y apoyar sobre el suelo (Y = 0)
  object3d.updateMatrixWorld(true);
  const newBox = new THREE.Box3().setFromObject(object3d);
  if (isFinite(newBox.min.y)) {
    object3d.position.y += -newBox.min.y;
  }
}

function loadGLTF_FromDir(filename) {
  return new Promise((resolve, reject) => {
    gltfLoader.load(filename, resolve, undefined, reject);
  });
}

// ===================================================================
//  Carga principal
// ===================================================================
(async () => {
  try {
    // Si usas GLB de un solo archivo:
    //   - Pon SCENE_FILE = 'scene.glb'
    //   - También puedes evitar setPath/setResourcePath (no son necesarios).
    //
    // Para GLTF multi-archivo: dejalo como está y respeta:
    //   assets/scene/
    //     - scene.gltf
    //     - scene.bin
    //     - textures/...
    //
    const isGLB = SCENE_FILE.toLowerCase().endsWith('.glb');

    if (isGLB) {
      // Carga GLB en SCENE_DIR + SCENE_FILE
      // (setPath está activo; también funcionaría con ruta absoluta)
      const gltf = await loadGLTF_FromDir(SCENE_FILE);
      root = gltf.scene || gltf.scenes?.[0];
      if (!root) throw new Error('GLB sin escena.');

      root.traverse((n) => {
        if (n.isMesh) {
          n.castShadow = true; n.receiveShadow = true;
          if (n.material?.map) n.material.map.colorSpace = THREE.SRGBColorSpace;
        }
      });

      scene.add(root);
      centerAndAutoscale(root, 40);

      if (gltf.animations?.length) {
        const mixer = new THREE.AnimationMixer(root);
        gltf.animations.forEach(clip => mixer.clipAction(clip).play());
        mixers.push(mixer);
      }

    } else {
      // GLTF multi-archivo (.gltf + .bin + /textures)
      const gltf = await loadGLTF_FromDir(SCENE_FILE);
      root = gltf.scene || gltf.scenes?.[0];
      if (!root) throw new Error('GLTF sin escena.');

      root.traverse((n) => {
        if (n.isMesh) {
          n.castShadow = true; n.receiveShadow = true;
          if (n.material?.map) n.material.map.colorSpace = THREE.SRGBColorSpace;
        }
      });

      scene.add(root);
      centerAndAutoscale(root, 40);

      if (gltf.animations?.length) {
        const mixer = new THREE.AnimationMixer(root);
        gltf.animations.forEach(clip => mixer.clipAction(clip).play());
        mixers.push(mixer);
      }
    }

  } catch (err) {
    console.error('Error cargando escenario:', err);
    alert(`No se pudo cargar el escenario desde: ${SCENE_DIR}${SCENE_FILE}\n\n` +
          `• Verifica el nombre del archivo principal\n` +
          `• Mantén las rutas relativas del zip (scene.bin, textures/...)\n` +
          `• Respeta mayúsculas/minúsculas y .jpg vs .jpeg\n` +
          `• No uses file:// (usa Live Server o HTTPS)\n`);
  }
})();

// ===================================================================
//  VR: misma posición/orientación que en modo normal
// ===================================================================
renderer.xr.addEventListener('sessionstart', () => {
  controls.enabled = false;
  // Clona exactamente la vista de desktop en el rig VR
  copyDesktopPoseToVRRig();
});

renderer.xr.addEventListener('sessionend',   () => {
  controls.enabled = true;
  // Restaura la cámara a su pose de desktop
  restoreDesktopPoseFromVRRig();
});

// ===================================================================
//  Resize
// ===================================================================
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ===================================================================
//  Loop
// ===================================================================
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  mixers.forEach(m => m.update(dt));
  controls.update();
  renderer.render(scene, camera);
});
