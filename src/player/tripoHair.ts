import { Box3, DoubleSide, Group, Mesh, MeshStandardMaterial, Object3D, Vector3 } from "three";
import { assets } from "clay";

/**
 * Extracts only the sculpted male short-hair mesh (`tripo_part_0`) from the
 * decompressed Tripo reference GLB, strips its mottled AI texture and 65-joint
 * skinning, gives it a clean solid espresso-charcoal material, and mounts it
 * directly onto `pilot.glb`'s `Head` bone so all 158 joints, 29 animations,
 * spring physics, and curve-based facial expressions remain untouched.
 */
export function attachTripoHair(model: Object3D): Mesh | undefined {
    let headBone: Object3D | undefined;
    model.traverse((o: Object3D): void => {
        if (o.name === "Head") {
            headBone = o;
        }
    });
    if (headBone === undefined) {
        return undefined;
    }

    const ref = assets.gltf("assets/models/ref_tripo.glb").scene;
    let sourceMesh: Mesh | undefined;
    let firstMesh: Mesh | undefined;
    ref.traverse((o: Object3D): void => {
        if (o instanceof Mesh) {
            if (firstMesh === undefined) {
                firstMesh = o;
            }
            if (o.name === "tripo_part_0" || o.parent?.name === "tripo_part_0") {
                sourceMesh = o;
            }
        }
    });
    if (sourceMesh === undefined) {
        sourceMesh = firstMesh;
    }
    if (sourceMesh === undefined) {
        return undefined;
    }

    const geo = sourceMesh.geometry.clone();
    geo.deleteAttribute("skinIndex");
    geo.deleteAttribute("skinWeight");
    geo.computeBoundingBox();
    const box = geo.boundingBox ?? new Box3();
    const center = new Vector3();
    const size = new Vector3();
    box.getCenter(center);
    box.getSize(size);
    console.log("TripoHair loaded:", sourceMesh.name, "size:", size.x.toFixed(3), size.y.toFixed(3), size.z.toFixed(3), "minY:", box.min.y.toFixed(3), "headScale:", headBone.scale.x.toFixed(2), "headPos:", headBone.position.y.toFixed(3));

    // Recenter geometry around X/Z center and near bottom-middle of the hair.
    geo.translate(-center.x, -box.min.y, -center.z);
    geo.computeVertexNormals();

    const mat = new MeshStandardMaterial({
        color: 0x261c19,
        roughness: 0.72,
        metalness: 0.04,
        side: DoubleSide,
    });

    const hair = new Mesh(geo, mat);
    hair.name = "Hair";
    hair.castShadow = true;
    hair.receiveShadow = true;

    const mount = new Group();
    mount.name = "TripoHairMount";
    // Tripo model faces +X; rotate -90° around Y so it faces +Z like pilot.glb.
    mount.rotation.y = -Math.PI / 2;
    // Scale inside pilot's Head bone local space.
    mount.scale.setScalar(0.74);
    // Seat hair cleanly over the forehead/ears/nape in Head-local space.
    mount.position.set(0, -0.02, -0.01);
    mount.add(hair);

    headBone.add(mount);
    return hair;
}
