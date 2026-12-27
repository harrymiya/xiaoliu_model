import {
    Box3,
    CircleGeometry,
    Color,
    DirectionalLight,
    DoubleSide,
    HemisphereLight,
    Mesh,
    MeshLambertMaterial,
    MeshStandardMaterial,
    Object3D,
    PCFShadowMap,
    PerspectiveCamera,
    Quaternion,
    ShadowMaterial,
    SkinnedMesh,
    SphereGeometry,
    Vector3,
} from "three";
import { assets, input, renderer, scene } from "clay";
import { applyRosyFace, applyStripedTie, seatEarRoots, seatNoseRoot } from "./src/player/cleanDetails";
import { applyCleanEye } from "./src/player/cleanEye";
import { stitchSuitShoulders } from "./src/player/stitchShoulders";
import { CameraRig, XiaoLiuDirector } from "./src/player/xiaoLiuMotion";
import { mountXiaoLiuControls } from "./src/ui/xiaoLiuControls";
import { KEY } from "./src/world/light";

// Soft cool off-white studio backdrop matching Xiao Liu's 2D reference.
scene.background = new Color(0xeaecef);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;

const sun = new DirectionalLight(0xfff6ee, 2.15);
sun.position.copy(KEY).multiplyScalar(8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
sun.shadow.radius = 8;
sun.shadow.camera.left = -2;
sun.shadow.camera.right = 2;
sun.shadow.camera.top = 2;
sun.shadow.camera.bottom = -2;
scene.add(sun);
// Warm rosy-cream fill light matching Xiao Liu's 2D reference lighting.
scene.add(new HemisphereLight(0xfff8f4, 0xd8bfc0, 1.45));

const shadowCatcher = new Mesh(
    new CircleGeometry(3, 64),
    new ShadowMaterial({ opacity: 0.16 }),
);
shadowCatcher.rotation.x = -Math.PI / 2;
shadowCatcher.receiveShadow = true;
scene.add(shadowCatcher);

const camera = new PerspectiveCamera(28, window.innerWidth / window.innerHeight, 0.05, 100);
scene.add(camera);
renderer.camera = camera;

const source = assets.gltf("assets/models/ref_tripo.glb");
const model = source.scene;
// Tripo model faces +X in its local space; rotate -90° around Y so he faces +Z toward the camera.
model.rotation.y = -Math.PI / 2;

// Clean DoubleSide materials finely color-matched to Xiao Liu's 2D reference.
const matHair = new MeshStandardMaterial({ color: 0x312827, roughness: 0.54, metalness: 0.08, side: DoubleSide });
// Match matSkin exactly to rosyFaceMat's warm rosy glow so nose, ears, hands, and face blend with zero seam tone shift.
const matSkin = new MeshStandardMaterial({
    color: 0xffc8b2,
    emissive: 0x5c1f18,
    emissiveIntensity: 0.30,
    roughness: 0.54,
    metalness: 0.00,
    side: DoubleSide,
});
const matBrow = new MeshStandardMaterial({ color: 0x261d1a, roughness: 0.72, metalness: 0.02, side: DoubleSide });
const matMouth = new MeshStandardMaterial({ color: 0xe39486, roughness: 0.50, metalness: 0.02, side: DoubleSide });
const matShirt = new MeshStandardMaterial({ color: 0xf7f8fb, roughness: 0.72, metalness: 0.02, side: DoubleSide });
// Rich deep charcoal matte wool matching Xiao Liu's 2D reference (uniform shading, never washed out).
const matSuit = new MeshLambertMaterial({
    color: 0x222026,
    emissive: 0x161419,
    emissiveIntensity: 0.55,
    side: DoubleSide,
});
const matTie = new MeshStandardMaterial({ color: 0x292830, roughness: 0.55, metalness: 0.10, side: DoubleSide });
const matShoe = new MeshStandardMaterial({ color: 0x242228, roughness: 0.30, metalness: 0.18, side: DoubleSide });

// Replace shattered Tripo eye UVs & textures with crisp clean procedural eyes,
// apply diagonal-striped tie, soft rosy cheek blush on the face, and seal shoulder seams by extending existing sleeves.
const eyeParts = new Set<string>(["tripo_part_27", "tripo_part_29"]);
const tieParts = new Set<string>(["tripo_part_20", "tripo_part_30", "tripo_part_32", "tripo_part_33"]);

const partMaterial = new Map<string, MeshStandardMaterial | MeshLambertMaterial>([
    ["tripo_part_0", matHair],
    ["tripo_part_4", matSkin],
    ["tripo_part_12", matSkin],
    ["tripo_part_14", matSkin],
    ["tripo_part_21", matSkin],
    ["tripo_part_9", matSkin],
    ["tripo_part_10", matSkin],
    ["tripo_part_19", matBrow],
    ["tripo_part_22", matBrow],
    ["tripo_part_35", matMouth],
    // Shirt collar, both front panels & cuffs -> crisp symmetrical white.
    ["tripo_part_15", matShirt],
    ["tripo_part_16", matShirt],
    ["tripo_part_17", matShirt],
    ["tripo_part_18", matShirt],
    ["tripo_part_28", matShirt],
    ["tripo_part_31", matShirt],
    // Tie knot & blade -> deep charcoal striped tie.
    ["tripo_part_20", matTie],
    ["tripo_part_30", matTie],
    ["tripo_part_32", matTie],
    ["tripo_part_33", matTie],
    ["tripo_part_5", matShoe],
    ["tripo_part_8", matShoe],
]);

let torsoSkinned: SkinnedMesh | undefined;
let sleeveLSkinned: SkinnedMesh | undefined;
let sleeveRSkinned: SkinnedMesh | undefined;

model.traverse((o: Object3D): void => {
    if (o instanceof Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        if (eyeParts.has(o.name)) {
            applyCleanEye(o);
        } else if (o.name === "tripo_part_4") {
            applyRosyFace(o);
        } else if (tieParts.has(o.name)) {
            applyStripedTie(o);
        } else {
            o.material = partMaterial.get(o.name) ?? matSuit;
            if (o.name === "tripo_part_21" || o.name === "tripo_part_19" || o.name === "tripo_part_22") {
                if (o.name === "tripo_part_21") {
                    seatNoseRoot(o);
                }
                o.castShadow = false;
                o.receiveShadow = false;
            } else if (o.name === "tripo_part_12" || o.name === "tripo_part_14") {
                seatEarRoots(o);
            }
        }
        if (o instanceof SkinnedMesh) {
            if (o.name === "tripo_part_1") { torsoSkinned = o; }
            else if (o.name === "tripo_part_6") { sleeveLSkinned = o; }
            else if (o.name === "tripo_part_7") { sleeveRSkinned = o; }
        }
    }
});

// Stitch real skinned triangle strips between the suit torso and both sleeves.
if (torsoSkinned !== undefined && torsoSkinned.parent !== null) {
    const bridges = stitchSuitShoulders(torsoSkinned, sleeveLSkinned, sleeveRSkinned, matSuit);
    for (const b of bridges) {
        torsoSkinned.parent.add(b);
    }
}

// Tiny skin-toned inner backing tucked behind the nose root so low upward angles never show the dark interior hair hole.
const headBone = model.getObjectByName("mixamorig:Head");
if (headBone !== undefined) {
    const noseBacking = new Mesh(new SphereGeometry(0.022, 16, 12), matSkin);
    noseBacking.name = "NoseRootBacking";
    noseBacking.scale.set(0.45, 1.15, 1.22);
    // Seated slightly deeper inside behind tripo_part_21 with wider coverage, attached to Head bone so it moves with the nose.
    noseBacking.position.set(0.112, 0.734, 0.0);
    model.add(noseBacking);
    model.updateMatrixWorld(true);
    headBone.attach(noseBacking);
}

// Relax arms closer to the thighs to match the reference stance, bend forearms slightly, and curl fingers naturally.
const leftArm = model.getObjectByName("mixamorig:LeftArm");
const rightArm = model.getObjectByName("mixamorig:RightArm");
if (leftArm !== undefined) { leftArm.rotation.x = -1.40; }
if (rightArm !== undefined) { rightArm.rotation.x = -1.40; }

// Bend a bone in WORLD space so its child swings toward `target` — independent of each bone's local axes (no twisted "broken" joints).
const tmpA = new Vector3(), tmpB = new Vector3(), tmpAxis = new Vector3();
const qWorld = new Quaternion(), qParent = new Quaternion(), qDelta = new Quaternion();
function bendToward(boneName: string, childName: string, target: Vector3, angle: number): void {
    const bone = model.getObjectByName(boneName);
    const child = model.getObjectByName(childName);
    if (bone === undefined || child === undefined || bone.parent === null) { return; }
    model.updateMatrixWorld(true);
    bone.getWorldPosition(tmpA);
    child.getWorldPosition(tmpB);
    const dir = tmpB.sub(tmpA).normalize();
    tmpAxis.crossVectors(dir, target);
    if (tmpAxis.lengthSq() < 1e-8) { return; }
    tmpAxis.normalize();
    qDelta.setFromAxisAngle(tmpAxis, angle);
    bone.getWorldQuaternion(qWorld);
    bone.parent.getWorldQuaternion(qParent);
    bone.quaternion.copy(qParent.invert().multiply(qDelta.multiply(qWorld)));
}

const FORWARD = new Vector3(0, 0, 1);
for (const side of ["Left", "Right"]) {
    // Elbow: forearm swings slightly forward, like the relaxed reference stance.
    bendToward(`mixamorig:${side}ForeArm`, `mixamorig:${side}Hand`, FORWARD, 0.20);
    model.updateMatrixWorld(true);
    const hand = model.getObjectByName(`mixamorig:${side}Hand`);
    if (hand === undefined) { continue; }
    const handPos = new Vector3();
    hand.getWorldPosition(handPos);
    // Fingers curl gently toward the thigh and a little forward.
    const inward = new Vector3(-Math.sign(handPos.x), 0, 0.6).normalize();
    for (const f of ["Index", "Middle", "Ring", "Pinky"]) {
        const curl = [0.18, 0.26, 0.22];
        for (let s = 1; s <= 3; s++) {
            bendToward(`mixamorig:${side}Hand${f}${s}`, `mixamorig:${side}Hand${f}${s + 1}`, inward, curl[s - 1]);
        }
    }
    bendToward(`mixamorig:${side}HandThumb2`, `mixamorig:${side}HandThumb3`, inward, 0.12);
}

model.updateMatrixWorld(true);
const box = new Box3().setFromObject(model);
const size = new Vector3();
box.getSize(size);
model.position.y -= box.min.y;
scene.add(model);

const camRig: CameraRig = { yaw: 0.0, pitch: 0.06, distance: Math.max(2.2, size.y * 2.4), targetY: size.y * 0.52 };
let controlsSync: (() => void) | undefined;
export const director = new XiaoLiuDirector(model, camRig, (): void => {
    controlsSync?.();
});
const controls = mountXiaoLiuControls(director);
controlsSync = controls.sync;

export function update(_dt: number): void {
    if (input.pointer.isDown(0)) {
        camRig.yaw -= input.pointer.movementX * 0.006;
        camRig.pitch = Math.max(-0.2, Math.min(0.95, camRig.pitch + input.pointer.movementY * 0.004));
    }
    const wheel = input.pointer.wheelDeltaY;
    if (wheel !== 0) {
        camRig.distance = Math.max(0.8, Math.min(7.5, camRig.distance + wheel * 0.003));
    }
    if (input.keyboard.justPressed("KeyR")) {
        director.execute({ type: "reset" });
    }
}

export function lateUpdate(dt: number): void {
    director.update(dt);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    camera.position.set(
        Math.sin(camRig.yaw) * Math.cos(camRig.pitch) * camRig.distance,
        camRig.targetY + Math.sin(camRig.pitch) * camRig.distance,
        Math.cos(camRig.yaw) * Math.cos(camRig.pitch) * camRig.distance,
    );
    camera.lookAt(0, camRig.targetY, 0);
}
