import {
    BoxGeometry,
    DoubleSide,
    Group,
    Mesh,
    MeshStandardMaterial,
    Object3D,
    SphereGeometry,
} from "three";

export type MouthInterior = {
    group: Group;
    upperTeeth: Mesh;
    lowerTeeth: Mesh;
    cavity: Mesh;
    setOpenAmount: (open: number, widthScale: number) => void;
};

/**
 * Adds a cute, clean inner mouth cavity and rounded upper/lower ivory teeth
 * attached directly to `mixamorig:Head` so Xiao Liu genuinely shows teeth and
 * mouth depth whenever talking (`Talk`, `A`/`O`/`E`/`I`/`U`) or doing `Wow` / `Smile`.
 */
export function attachMouthInterior(model: Object3D, headBone: Object3D): MouthInterior {
    const group = new Group();
    group.name = "XiaoLiuMouthInterior";

    const matCavity = new MeshStandardMaterial({
        color: 0x4f1b19,
        roughness: 0.90,
        metalness: 0.0,
        side: DoubleSide,
    });
    const matTeeth = new MeshStandardMaterial({
        color: 0xf8f6f2,
        emissive: 0x241e1a,
        emissiveIntensity: 0.25,
        roughness: 0.35,
        metalness: 0.02,
        side: DoubleSide,
    });

    // Sleek, recessed dark-burgundy inner mouth opening (never protrudes like a blob over the chin).
    const cavity = new Mesh(new SphereGeometry(0.020, 16, 12), matCavity);
    cavity.scale.set(0.18, 0.24, 0.90);
    cavity.position.set(0.121, 0.6955, 0.0);
    group.add(cavity);

    // Keep teeth meshes in the group for future optional use, hidden by default.
    const upperTeeth = new Mesh(new BoxGeometry(0.008, 0.0075, 0.036), matTeeth);
    upperTeeth.position.set(0.121, 0.6985, 0.0);
    upperTeeth.visible = false;
    group.add(upperTeeth);

    const lowerTeeth = new Mesh(new BoxGeometry(0.007, 0.005, 0.028), matTeeth);
    lowerTeeth.position.set(0.120, 0.6905, 0.0);
    lowerTeeth.visible = false;
    group.add(lowerTeeth);

    model.add(group);
    model.updateMatrixWorld(true);
    headBone.attach(group);

    // Hidden when mouth is closed at neutral rest.
    group.visible = false;

    const setOpenAmount = (open: number, widthScale: number): void => {
        const clamped = Math.max(0, Math.min(1, open));
        group.visible = clamped > 0.12;
        if (!group.visible) { return; }

        // Flat, neatly proportioned open oval that stays cleanly inside the parted lips.
        cavity.scale.set(0.18, 0.12 + clamped * 0.28, 0.82 * Math.min(1.12, widthScale));
        cavity.position.y = 0.696 - clamped * 0.0025;
        upperTeeth.visible = false;
        lowerTeeth.visible = false;
    };

    return { group, upperTeeth, lowerTeeth, cavity, setOpenAmount };
}
