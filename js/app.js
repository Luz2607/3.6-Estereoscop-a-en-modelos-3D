import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { VRButton } from 'three/addons/webxr/VRButton.js';

const MODEL_PATH = encodeURI('./assets/models/Taunt (1).fbx');

// Escena
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);

// Cámara (altura ojos)
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.01, 200);
camera.position.set(0, 1.6, 3);

// Renderer + WebXR
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// *** VR: referencia de piso (mantiene altura real en visores) ***
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.enabled = true;

document.body.appendChild(renderer.domElement);
document.body.appendChild(VRButton.createButton(renderer));

// Luces
scene.add(new THREE.HemisphereLight(0xffffff, 0x202030, 0.9));

const dir = new THREE.DirectionalLight(0xffffff, 1.15);
dir.position.set(4, 8, 4);
dir.castShadow = true;
dir.shadow.mapSize.set(2048, 2048);
scene.add(dir);

// Piso
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(100, 100),
  new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Cargar FBX
const loader = new FBXLoader();
let model = null, mixer = null;
let modelY0 = 0; // <-- rotación original para restaurar al salir de VR

function centerAndAutoscale(obj, targetHeight = 1.7) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  obj.position.sub(center);
  obj.position.y += size.y / 2;

  if (size.y > 0) {
    const s = targetHeight / size.y;
    obj.scale.setScalar(s);
  }
}

loader.load(
  MODEL_PATH,
  (obj) => {
    model = obj;
    model.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        if (child.material && child.material.map) {
          child.material.map.colorSpace = THREE.SRGBColorSpace;
        }
      }
    });

    if (model.animations && model.animations.length > 0) {
      mixer = new THREE.AnimationMixer(model);
      mixer.clipAction(model.animations[0]).play();
    }

    scene.add(model);
    centerAndAutoscale(model, 1.7);

    // Guarda rotación Y original (para restaurar al salir de VR)
    modelY0 = model.rotation.y;
  },
  undefined,
  (err) => {
    console.error('Error al cargar FBX:', err);
    alert('No se pudo cargar "assets/models/Taunt (1).fbx". Verifica la ruta y que no abras con file://');
  }
);

// *** SOLO VR: voltear al entrar y restaurar al salir ***
renderer.xr.addEventListener('sessionstart', () => {
  if (model) {
    // En muchos FBX, el frente es +Z; en VR miras -Z => gíralo 180°
    model.rotation.y = modelY0 + Math.PI;
  }
});
renderer.xr.addEventListener('sessionend', () => {
  if (model) {
    // Restaura la orientación original para la vista normal
    model.rotation.y = modelY0;
  }
});

// Resize
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Animación
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  if (mixer) mixer.update(dt);
  renderer.render(scene, camera);
});
