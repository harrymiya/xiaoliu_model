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

    // Soft dark-burgundy inner mouth backing seated just behind tripo_part_35 (lips).
    const cavity = new Mesh(new SphereGeometry(0.028, 16, 12), matCavity);
    cavity.scale.set(0.28, 0.36, 1.18);
    cavity.position.set(0.118, 0.695, 0.0);
    group.add(cavity);

    // Clean cute upper teeth bar (rounded feel) tucked neatly under the upper lip.
    const upperTeeth = new Mesh(new BoxGeometry(0.008, 0.0075, 0.036), matTeeth);
    upperTeeth.position.set(0.1235, 0.6985, 0.0);
    group.add(upperTeeth);

    // Subtle lower teeth hint visible when wide open ("A" / "Wow").
    const lowerTeeth = new Mesh(new BoxGeometry(0.007, 0.005, 0.028), matTeeth);
    lowerTeeth.position.set(0.1225, 0.6905, 0.0);
    group.add(lowerTeeth);

    model.add(group);
    model.updateMatrixWorld(true);
    headBone.attach(group);

    // Hidden when mouth is closed at neutral rest.
    group.visible = false;

    const setOpenAmount = (open: number, widthScale: number): void => {
        const clamped = Math.max(0, Math.min(1, open));
        group.visible = clamped > 0.08;
        if (!group.visible) { return; }

        cavity.scale.set(0.28, 0.14 + clamped * 0.44, 0.92 * widthScale);
        upperTeeth.visible = clamped > 0.14;
        upperTeeth.scale.set(1, 0.75 + clamped * 0.45, Math.min(1.15, widthScale));
        lowerTeeth.visible = clamped > 0.48;
        lowerTeeth.position.y = 0.693 - clamped * 0.0065;
    };

    return { group, upperTeeth, lowerTeeth, cavity, setOpenAmount };
}
