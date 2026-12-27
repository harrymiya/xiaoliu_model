import { Box3, Color, DirectionalLight, HemisphereLight, PCFShadowMap, PerspectiveCamera, Vector3 } from "three";
import { assets, renderer, scene } from "clay";
import { KEY } from "../src/world/light";

scene.background = new Color(0xe4e7ee);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
const sun = new DirectionalLight(0xffffff, 2.2);
sun.position.copy(KEY).multiplyScalar(8);
scene.add(sun);
scene.add(new HemisphereLight(0xffffff, 0x9aa0aa, 1.25));

const model = assets.gltf("assets/models/ref_tripo.glb").scene;
scene.add(model);
model.updateMatrixWorld(true);
const box = new Box3().setFromObject(model);
const center = new Vector3();
const size = new Vector3();
box.getCenter(center);
box.getSize(size);
const dist = Math.max(size.x, size.y, size.z) * 2.1;

const camera = new PerspectiveCamera(30, 1280 / 720, 0.01, 100);
camera.position.set(center.x, center.y + size.y * 0.05, center.z - dist);
camera.lookAt(center);
camera.updateMatrixWorld(true);
renderer.camera = camera;
