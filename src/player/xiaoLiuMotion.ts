import { Mesh, Object3D, Quaternion, Vector3 } from "three";
import { setEyesState } from "./cleanEye";
import { attachMouthInterior, MouthInterior } from "./mouthCavity";
import { Easing } from "./tween";

export type XiaoLiuAction =
    | "idle"
    | "wave"
    | "talk"
    | "present_right"
    | "present_left"
    | "nod"
    | "bow"
    | "shake_head"
    | "cheer"
    | "think"
    | "shrug"
    | "thumbs_up"
    | "walk_left"
    | "walk_right"
    | "run_left"
    | "run_right"
    | "keynote_steeple"
    | "one_more_thing"
    | "big_vision"
    | "counting"
    | "are_you_ok"
    | "clap"
    | "mic_hold"
    | "mic_crowd"
    | "air_punch"
    | "rock_on"
    | "stage_walk"
    | "curtain_call";

export type XiaoLiuExpression = "neutral" | "smile" | "happy" | "wink" | "surprised" | "sad" | "angry";
export type XiaoLiuViseme = "rest" | "a" | "o" | "e" | "u" | "i" | "m";

export type XiaoLiuCommand =
    | { type: "action"; name: XiaoLiuAction }
    | { type: "expression"; name: XiaoLiuExpression }
    | { type: "speak"; value: boolean }
    | { type: "viseme"; name: XiaoLiuViseme }
    | { type: "blink" }
    | { type: "camera"; yaw?: number; pitch?: number; distance?: number; targetY?: number }
    | { type: "sequence"; steps: { action: XiaoLiuAction; duration: number }[] }
    | { type: "reset" };

export type CameraRig = {
    yaw: number;
    pitch: number;
    distance: number;
    targetY: number;
};

const ACTION_LIST: { id: XiaoLiuAction; label: string }[] = [
    { id: "idle", label: "Idle" },
    { id: "wave", label: "Wave" },
    { id: "talk", label: "Talk" },
    { id: "present_right", label: "Present R" },
    { id: "present_left", label: "Present L" },
    { id: "nod", label: "Nod" },
    { id: "bow", label: "Bow" },
    { id: "shake_head", label: "Shake" },
    { id: "cheer", label: "Cheer" },
    { id: "think", label: "Think" },
    { id: "shrug", label: "Shrug" },
    { id: "thumbs_up", label: "Like" },
    { id: "walk_left", label: "Walk L" },
    { id: "walk_right", label: "Walk R" },
    { id: "run_left", label: "Run L" },
    { id: "run_right", label: "Run R" },
    { id: "keynote_steeple", label: "Steeple" },
    { id: "one_more_thing", label: "1 More" },
    { id: "big_vision", label: "Vision" },
    { id: "counting", label: "1-2-3" },
    { id: "are_you_ok", label: "R U OK" },
    { id: "clap", label: "Applause" },
    { id: "mic_hold", label: "Mic Hold" },
    { id: "mic_crowd", label: "Sing!" },
    { id: "air_punch", label: "Drop It" },
    { id: "rock_on", label: "Rock On" },
    { id: "stage_walk", label: "Strut" },
    { id: "curtain_call", label: "Encore" },
];

/**
 * World-space procedural speech/presentation motion engine and JSON-serializable
 * LLM command director for Xiao Liu's 65-joint Mixamo rig.
 * Uses world-space `bendToward` from each bone's saved relaxed rest pose so joints
 * never twist regardless of individual Mixamo bone local axis orientations.
 */
export class XiaoLiuDirector {
    readonly actions = ACTION_LIST;
    readonly camera: CameraRig;
    private readonly model: Object3D;
    private readonly onChange?: () => void;
    private readonly restQuat = new Map<string, Quaternion>();
    private readonly prevQuat = new Map<string, Quaternion>();
    private readonly bones = new Map<string, Object3D>();

    private current: XiaoLiuAction = "idle";
    private expr: XiaoLiuExpression = "neutral";
    private speaking = false;
    private manualViseme: XiaoLiuViseme | undefined;
    private blinkTimer = 0;
    private autoBlink = 3.2;
    private actionTime = 0;
    private clock = 0;
    private baseYaw = -Math.PI / 2;
    private basePosY = 0;
    private curYaw = -Math.PI / 2;
    private mouthMesh: Mesh | undefined;
    private mouthInterior: MouthInterior | undefined;
    private faceMesh: Mesh | undefined;
    private browL: Mesh | undefined;
    private browR: Mesh | undefined;
    private mouthRest: Float32Array | undefined;
    private faceRest: Float32Array | undefined;
    private browLRest: Float32Array | undefined;
    private browRRest: Float32Array | undefined;
    private mouthCenterY = 0.696;
    private sequence: { action: XiaoLiuAction; duration: number }[] = [];
    private seqIndex = 0;
    private seqTimer = 0;

    private readonly tmpA = new Vector3();
    private readonly tmpB = new Vector3();
    private readonly tmpAxis = new Vector3();
    private readonly tmpDir = new Vector3();
    private readonly qWorld = new Quaternion();
    private readonly qParent = new Quaternion();
    private readonly qDelta = new Quaternion();
    private readonly qTarget = new Quaternion();

    constructor(model: Object3D, camera: CameraRig, onChange?: () => void) {
        this.model = model;
        this.camera = camera;
        this.onChange = onChange;

        const names = [
            "mixamorig:Spine",
            "mixamorig:Spine1",
            "mixamorig:Spine2",
            "mixamorig:Neck",
            "mixamorig:Head",
            "mixamorig:LeftArm",
            "mixamorig:LeftForeArm",
            "mixamorig:LeftHand",
            "mixamorig:RightArm",
            "mixamorig:RightForeArm",
            "mixamorig:RightHand",
            "mixamorig:LeftUpLeg",
            "mixamorig:LeftLeg",
            "mixamorig:LeftFoot",
            "mixamorig:LeftToeBase",
            "mixamorig:RightUpLeg",
            "mixamorig:RightLeg",
            "mixamorig:RightFoot",
            "mixamorig:RightToeBase",
        ];
        this.baseYaw = model.rotation.y;
        this.curYaw = model.rotation.y;
        this.basePosY = model.position.y;
        for (const n of names) {
            const b = model.getObjectByName(n);
            if (b !== undefined) {
                this.bones.set(n, b);
                this.restQuat.set(n, b.quaternion.clone());
            }
        }
        const m = model.getObjectByName("tripo_part_35");
        if (m instanceof Mesh) {
            m.geometry = m.geometry.clone();
            const pos = m.geometry.getAttribute("position");
            if (pos !== undefined) {
                this.mouthRest = new Float32Array(pos.array.length);
                this.mouthRest.set(pos.array);
                let cy = 0;
                for (let i = 0; i < pos.count; i++) { cy += pos.getY(i); }
                this.mouthCenterY = cy / Math.max(1, pos.count);
            }
            this.mouthMesh = m;
        }
        const fc = model.getObjectByName("tripo_part_4");
        if (fc instanceof Mesh) {
            const pos = fc.geometry.getAttribute("position");
            if (pos !== undefined) {
                this.faceRest = new Float32Array(pos.array.length);
                this.faceRest.set(pos.array);
            }
            this.faceMesh = fc;
        }
        const bl = model.getObjectByName("tripo_part_19");
        if (bl instanceof Mesh) {
            bl.geometry = bl.geometry.clone();
            const pos = bl.geometry.getAttribute("position");
            if (pos !== undefined) {
                this.browLRest = new Float32Array(pos.array.length);
                this.browLRest.set(pos.array);
            }
            this.browL = bl;
        }
        const br = model.getObjectByName("tripo_part_22");
        if (br instanceof Mesh) {
            br.geometry = br.geometry.clone();
            const pos = br.geometry.getAttribute("position");
            if (pos !== undefined) {
                this.browRRest = new Float32Array(pos.array.length);
                this.browRRest.set(pos.array);
            }
            this.browR = br;
        }
        const headBone = model.getObjectByName("mixamorig:Head");
        if (headBone !== undefined) {
            this.mouthInterior = attachMouthInterior(model, headBone);
        }
    }

    get currentAction(): XiaoLiuAction { return this.current; }
    get currentExpression(): XiaoLiuExpression { return this.expr; }
    get isSpeaking(): boolean { return this.speaking; }

    setSpeaking(on: boolean): void {
        if (this.speaking === on) { return; }
        this.speaking = on;
        this.onChange?.();
    }

    setExpression(name: XiaoLiuExpression): void {
        if (this.expr === name) { return; }
        this.expr = name;
        this.onChange?.();
    }

    setViseme(name: XiaoLiuViseme | undefined): void {
        this.manualViseme = name;
    }

    blink(): void {
        this.blinkTimer = 0.16;
    }

    setAction(name: XiaoLiuAction, clearSequence = true): void {
        if (clearSequence) {
            this.sequence = [];
            this.seqIndex = 0;
            this.seqTimer = 0;
        }
        if (this.current === name) { return; }
        // Snapshot the current bone pose so Tween easing blends smoothly into the new action (zero snapping!).
        for (const [bName, bone] of this.bones.entries()) {
            this.prevQuat.set(bName, bone.quaternion.clone());
        }
        this.current = name;
        this.actionTime = 0;
        this.onChange?.();
    }

    /** Executes a JSON-serializable command from an LLM or external UI controller. */
    execute(cmd: XiaoLiuCommand): void {
        if (cmd.type === "action") {
            this.setAction(cmd.name, true);
        } else if (cmd.type === "expression") {
            this.setExpression(cmd.name);
        } else if (cmd.type === "speak") {
            this.setSpeaking(cmd.value);
        } else if (cmd.type === "viseme") {
            this.setViseme(cmd.name);
        } else if (cmd.type === "blink") {
            this.blink();
        } else if (cmd.type === "camera") {
            if (cmd.yaw !== undefined) { this.camera.yaw = cmd.yaw; }
            if (cmd.pitch !== undefined) { this.camera.pitch = cmd.pitch; }
            if (cmd.distance !== undefined) { this.camera.distance = cmd.distance; }
            if (cmd.targetY !== undefined) { this.camera.targetY = cmd.targetY; }
        } else if (cmd.type === "sequence") {
            if (cmd.steps.length > 0) {
                this.sequence = cmd.steps.slice();
                this.seqIndex = 0;
                this.seqTimer = 0;
                this.setAction(this.sequence[0].action, false);
            }
        } else if (cmd.type === "reset") {
            this.setAction("idle", true);
            this.camera.yaw = 0.0;
            this.camera.pitch = 0.06;
            this.camera.distance = 2.4;
            this.camera.targetY = 0.52;
        }
    }

    /** Restores a bone to its saved relaxed rest pose, then smoothly blends a world-space delta. */
    private resetBones(): void {
        for (const [name, bone] of this.bones.entries()) {
            const rq = this.restQuat.get(name);
            if (rq !== undefined) {
                bone.quaternion.copy(rq);
            }
        }
        this.model.updateMatrixWorld(true);
    }

    private bendWorld(boneName: string, childName: string, targetDir: Vector3, angle: number): void {
        if (Math.abs(angle) < 1e-4) { return; }
        const bone = this.bones.get(boneName);
        const child = this.bones.get(childName);
        if (bone === undefined || child === undefined || bone.parent === null) { return; }
        bone.getWorldPosition(this.tmpA);
        child.getWorldPosition(this.tmpB);
        const dir = this.tmpB.sub(this.tmpA).normalize();
        this.tmpDir.copy(targetDir).normalize();
        this.tmpAxis.crossVectors(dir, this.tmpDir);
        if (this.tmpAxis.lengthSq() < 1e-8) { return; }
        this.tmpAxis.normalize();
        this.qDelta.setFromAxisAngle(this.tmpAxis, angle);
        bone.getWorldQuaternion(this.qWorld);
        bone.parent.getWorldQuaternion(this.qParent);
        this.qTarget.copy(this.qParent.invert().multiply(this.qDelta.multiply(this.qWorld)));
        bone.quaternion.copy(this.qTarget);
        this.model.updateMatrixWorld(true);
    }

    private rotateWorldAxis(boneName: string, axis: Vector3, angle: number): void {
        if (Math.abs(angle) < 1e-4) { return; }
        const bone = this.bones.get(boneName);
        if (bone === undefined || bone.parent === null) { return; }
        this.qDelta.setFromAxisAngle(axis, angle);
        bone.getWorldQuaternion(this.qWorld);
        bone.parent.getWorldQuaternion(this.qParent);
        bone.quaternion.copy(this.qParent.invert().multiply(this.qDelta.multiply(this.qWorld)));
        this.model.updateMatrixWorld(true);
    }

    update(dt: number): void {
        this.clock += dt;
        this.actionTime += dt;

        if (this.sequence.length > 0) {
            this.seqTimer += dt;
            const step = this.sequence[this.seqIndex];
            if (this.seqTimer >= step.duration) {
                this.seqTimer = 0;
                this.seqIndex += 1;
                if (this.seqIndex >= this.sequence.length) {
                    this.sequence = [];
                    this.setAction("idle", false);
                } else {
                    this.setAction(this.sequence[this.seqIndex].action, false);
                }
            }
        }

        const t = this.clock;
        const a = this.actionTime;
        const blend = Math.min(1, a / 0.44);
        const s = Easing.CubicInOut(blend);

        // Smoothly turn character to face walk/run direction (-X left, +X right), or back to front (+Z).
        const isLeft = this.current === "walk_left" || this.current === "run_left";
        const isRight = this.current === "walk_right" || this.current === "run_right";
        const isRun = this.current === "run_left" || this.current === "run_right";
        const isWalk = this.current === "walk_left" || this.current === "walk_right";
        const targetYaw = isLeft ? Math.PI : isRight ? 0 : this.baseYaw;
        this.curYaw += (targetYaw - this.curYaw) * Math.min(1, dt * 8.5);
        this.model.rotation.y = this.curYaw;
        // Reset vertical bounce smoothly when idle.
        this.model.position.y = this.basePosY;
        this.model.updateMatrixWorld(true);

        this.resetBones();

        // Subtle living breathing sway in every state.
        const axisX = new Vector3(1, 0, 0);
        const axisY = new Vector3(0, 1, 0);
        const axisZ = new Vector3(0, 0, 1);
        this.rotateWorldAxis("mixamorig:Spine1", axisX, Math.sin(t * 2.0) * 0.018);
        this.rotateWorldAxis("mixamorig:Head", axisY, Math.sin(t * 0.9) * 0.04);

        // Correct slight toe-out (duck-foot) subtly on both feet so shoes track parallel forward.
        this.rotateWorldAxis("mixamorig:LeftFoot", axisY, -0.18);
        this.rotateWorldAxis("mixamorig:RightFoot", axisY, 0.18);

        const UP = new Vector3(0, 1, 0);
        const FWD = new Vector3(0, 0, 1);
        const OUT_R = new Vector3(-0.7, 0.3, 0.6);
        const OUT_L = new Vector3(0.7, 0.3, 0.6);
        // Local model forward axis in world space (for side walk/run cycles).
        const moveDir = new Vector3(isLeft ? -1 : isRight ? 1 : 0, 0, isLeft || isRight ? 0 : 1);
        const backDir = moveDir.clone().negate();

        if (this.current === "wave") {
            // Viewer-left arm = character's right arm: raise up & wave cheerfully.
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", OUT_R, s * 1.15);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", UP, s * (1.25 + Math.sin(t * 6.5) * 0.16));
            this.rotateWorldAxis("mixamorig:Head", axisZ, s * -0.10);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * Math.sin(t * 3.0) * 0.08);
        } else if (this.current === "talk") {
            // Natural animated two-handed speaking & explaining rhythm.
            const gR = 0.55 + Math.sin(t * 3.2) * 0.16;
            const gL = 0.42 + Math.cos(t * 2.6 + 0.6) * 0.16;
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", FWD, s * 0.48);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(0.15, 0.55, 0.8), s * gR);
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", FWD, s * 0.42);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(-0.15, 0.55, 0.8), s * gL);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * Math.sin(t * 2.8) * 0.07);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * Math.sin(t * 1.4) * 0.10);
        } else if (this.current === "present_right") {
            // Open welcoming right-hand gesture toward the right side.
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", OUT_R, s * 0.85);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(-0.55, 0.25, 0.80), s * 0.65);
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * -0.12);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * -0.16);
        } else if (this.current === "present_left") {
            // Open welcoming left-hand gesture toward the left side.
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", OUT_L, s * 0.85);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(0.55, 0.25, 0.80), s * 0.65);
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * 0.12);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * 0.16);
        } else if (this.current === "nod") {
            // Friendly affirming nod.
            this.rotateWorldAxis("mixamorig:Head", axisX, s * (Math.abs(Math.sin(t * 3.8)) * 0.24 - 0.04));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", FWD, s * 0.25);
        } else if (this.current === "bow") {
            // Polite slight greeting bow.
            this.rotateWorldAxis("mixamorig:Spine", axisX, s * 0.24);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * 0.16);
        } else if (this.current === "shake_head") {
            // Gentle friendly head shake.
            this.rotateWorldAxis("mixamorig:Head", axisY, s * Math.sin(t * 5.2) * 0.28);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", FWD, s * 0.18);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", FWD, s * 0.18);
        } else if (this.current === "cheer") {
            // Happy celebration with both arms raised & lively rhythmic bounce.
            const beat = Math.sin(t * 7.2) * 0.14;
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", OUT_R, s * (1.28 + beat));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", OUT_L, s * (1.28 - beat));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", UP, s * 1.15);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", UP, s * 1.15);
            this.rotateWorldAxis("mixamorig:Spine1", axisX, s * -0.06);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * -0.06 + Math.sin(t * 7.2) * 0.04);
        } else if (this.current === "think") {
            // Thoughtful presenter pose: right hand up toward chin, subtle head tilt.
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", FWD, s * 0.92);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(0.45, 0.85, 0.25), s * 1.10);
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", FWD, s * 0.28);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(-0.6, 0.2, 0.7), s * 0.55);
            this.rotateWorldAxis("mixamorig:Head", axisZ, s * 0.12);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * -0.10);
        } else if (this.current === "shrug") {
            // Playful both-arms open shrug.
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.85, 0.10, 0.45), s * 0.58);
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", new Vector3(0.85, 0.10, 0.45), s * 0.58);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(-0.5, 0.35, 0.8), s * 0.78);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(0.5, 0.35, 0.8), s * 0.78);
            this.rotateWorldAxis("mixamorig:Head", axisZ, s * 0.09);
        } else if (this.current === "thumbs_up") {
            // Friendly approval gesture forward.
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", FWD, s * 0.65);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(0.1, 0.5, 0.85), s * 0.85);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * (Math.abs(Math.sin(t * 3.4)) * 0.14 - 0.02));
        } else if (isWalk || isRun) {
            // Smooth procedural walk/run stride cycle facing left (-X) or right (+X).
            const freq = isRun ? 10.5 : 5.6;
            const ph = t * freq;
            const swing = Math.sin(ph);
            const legAmp = isRun ? 0.72 : 0.42;
            const kneeAmp = isRun ? 0.95 : 0.45;
            const armAmp = isRun ? 0.78 : 0.40;
            const elbowBend = isRun ? 1.05 : 0.30;
            const lean = isRun ? 0.16 : 0.05;
            const bounce = Math.abs(Math.sin(ph)) * (isRun ? 0.032 : 0.010) * s;

            this.model.position.y = this.basePosY + bounce;
            this.model.updateMatrixWorld(true);

            // Slight forward lean while walking/running.
            this.rotateWorldAxis("mixamorig:Spine", axisZ, (isLeft ? 1 : -1) * lean * s);

            // Alternating legs + knee bends.
            if (swing >= 0) {
                this.bendWorld("mixamorig:LeftUpLeg", "mixamorig:LeftLeg", moveDir, s * swing * legAmp);
                this.bendWorld("mixamorig:RightUpLeg", "mixamorig:RightLeg", backDir, s * swing * legAmp * 0.85);
                this.bendWorld("mixamorig:LeftLeg", "mixamorig:LeftFoot", backDir, s * swing * kneeAmp * 0.55);
                this.bendWorld("mixamorig:RightLeg", "mixamorig:RightFoot", backDir, s * swing * kneeAmp);
                // Natural ankle articulation: left heel lifts slightly up, right toe pushes off down.
                this.bendWorld("mixamorig:LeftFoot", "mixamorig:LeftToeBase", UP, s * swing * (isRun ? 0.28 : 0.18));
                this.bendWorld("mixamorig:RightFoot", "mixamorig:RightToeBase", new Vector3(moveDir.x, -0.8, moveDir.z).normalize(), s * swing * (isRun ? 0.42 : 0.26));
            } else {
                const aSwing = -swing;
                this.bendWorld("mixamorig:RightUpLeg", "mixamorig:RightLeg", moveDir, s * aSwing * legAmp);
                this.bendWorld("mixamorig:LeftUpLeg", "mixamorig:LeftLeg", backDir, s * aSwing * legAmp * 0.85);
                this.bendWorld("mixamorig:RightLeg", "mixamorig:RightFoot", backDir, s * aSwing * kneeAmp * 0.55);
                this.bendWorld("mixamorig:LeftLeg", "mixamorig:LeftFoot", backDir, s * aSwing * kneeAmp);
                // Natural ankle articulation: right heel lifts slightly up, left toe pushes off down.
                this.bendWorld("mixamorig:RightFoot", "mixamorig:RightToeBase", UP, s * aSwing * (isRun ? 0.28 : 0.18));
                this.bendWorld("mixamorig:LeftFoot", "mixamorig:LeftToeBase", new Vector3(moveDir.x, -0.8, moveDir.z).normalize(), s * aSwing * (isRun ? 0.42 : 0.26));
            }

            // Opposite arm swing + bent elbows.
            if (swing >= 0) {
                this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", moveDir, s * swing * armAmp);
                this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", backDir, s * swing * armAmp * 0.85);
            } else {
                const aSwing = -swing;
                this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", moveDir, s * aSwing * armAmp);
                this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", backDir, s * aSwing * armAmp * 0.85);
            }
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", moveDir, s * elbowBend);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", moveDir, s * elbowBend);
        } else if (this.current === "keynote_steeple") {
            // Steve Jobs classic poised founder "steeple" — forearms symmetrically angled inward before chest.
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.35, 0.08, 0.90), s * 0.62);
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", new Vector3(0.35, 0.08, 0.90), s * 0.62);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(0.75, 0.35, 0.55), s * 0.96);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(-0.75, 0.35, 0.55), s * 0.96);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * Math.sin(t * 0.8) * 0.09);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * 0.04);
        } else if (this.current === "one_more_thing") {
            // Steve Jobs "One more thing..." reveal gesture — subtle pause & confident raised right hand.
            const pulse = Math.sin(t * 2.1) * 0.08;
            this.rotateWorldAxis("mixamorig:Spine", axisX, s * 0.05);
            this.rotateWorldAxis("mixamorig:Head", axisZ, s * -0.07);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * -0.08);
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.35, 0.32, 0.88), s * 0.82);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(0.05, 0.90, 0.42), s * (0.98 + pulse));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", FWD, s * 0.25);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", FWD, s * 0.42);
        } else if (this.current === "big_vision") {
            // Elon Musk wide big-picture sweep — expansive open arms & upward horizon gaze.
            const sweep = Math.sin(t * 1.6) * 0.14;
            this.rotateWorldAxis("mixamorig:Spine1", axisX, s * -0.06);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * -0.10);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * Math.sin(t * 0.9) * 0.14);
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", OUT_R, s * (0.86 + sweep));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", OUT_L, s * (0.86 + sweep));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(-0.65, 0.35, 0.68), s * 0.48);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(0.65, 0.35, 0.68), s * 0.48);
        } else if (this.current === "counting") {
            // Keynote bullet-point 1-2-3 cadence.
            const beat = Math.floor(t * 1.35) % 3;
            const tap = Math.max(0, Math.sin(t * 1.35 * Math.PI * 2));
            const height = beat === 0 ? 0.58 : beat === 1 ? 0.78 : 0.96;
            this.rotateWorldAxis("mixamorig:Head", axisX, s * tap * 0.09);
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * (beat - 1) * -0.08);
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.22, 0.25, 0.94), s * (0.55 + height * 0.28));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(0.05, 0.68, 0.72), s * (0.65 + tap * 0.32));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", FWD, s * 0.45);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(-0.25, 0.35, 0.90), s * 0.58);
        } else if (this.current === "are_you_ok") {
            // Lei Jun energetic crowd greeting — warm sweeping right-hand hello & friendly nod.
            const wave = Math.sin(t * 4.6) * 0.16;
            this.rotateWorldAxis("mixamorig:Spine", axisX, s * 0.07);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * Math.sin(t * 2.3) * 0.14);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * (Math.abs(Math.sin(t * 4.6)) * 0.08 - 0.02));
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", OUT_R, s * (0.98 + wave));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(-0.35, 0.78, 0.52), s * (0.92 + wave));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", OUT_L, s * 0.52);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", FWD, s * 0.55);
        } else if (this.current === "clap") {
            // Warm appreciative keynote applause (rhythmically opening/closing without clipping).
            const clap = Math.abs(Math.sin(t * 6.0));
            this.rotateWorldAxis("mixamorig:Head", axisX, s * (0.06 + clap * 0.05));
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.18, 0.12, 0.96), s * 0.68);
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", new Vector3(0.18, 0.12, 0.96), s * 0.68);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(0.68, 0.32, 0.65), s * (0.68 + clap * 0.28));
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(-0.68, 0.32, 0.65), s * (0.68 + clap * 0.28));
        } else if (this.current === "mic_hold") {
            // Confident singer holding mic near mouth, swaying with smooth stage presence.
            const sway = Math.sin(t * 2.1);
            this.rotateWorldAxis("mixamorig:Spine", axisZ, s * sway * 0.06);
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * sway * 0.12);
            this.rotateWorldAxis("mixamorig:Head", axisZ, s * -sway * 0.07);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * Math.sin(t * 4.2) * 0.05);
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.18, 0.35, 0.90), s * 0.85);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(0.28, 0.88, 0.35), s * 1.15);
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", OUT_L, s * (0.38 + Math.max(0, -sway) * 0.32));
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(0.45, 0.25, 0.85), s * 0.55);
        } else if (this.current === "mic_crowd") {
            // Arena star reaching mic out to the cheering crowd ("Sing it with me!").
            this.rotateWorldAxis("mixamorig:Spine", axisX, s * 0.08);
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * -0.14);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * -0.06);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * Math.sin(t * 1.6) * 0.18);
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.15, 0.32, 0.94), s * 1.12);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(0.0, 0.28, 0.96), s * 0.25);
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", OUT_L, s * (0.78 + Math.sin(t * 3.0) * 0.10));
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", UP, s * 0.58);
        } else if (this.current === "air_punch") {
            // High-energy beat drop — rhythmic skyward fist pump + energetic knee bounce.
            const beat = t * 6.8;
            const pump = Math.sin(beat) * 0.5 + 0.5;
            const bounce = pump * 0.024 * s;
            this.model.position.y = this.basePosY + bounce;
            this.model.updateMatrixWorld(true);
            this.rotateWorldAxis("mixamorig:Spine", axisX, s * (0.04 - pump * 0.08));
            this.rotateWorldAxis("mixamorig:Head", axisX, s * Math.sin(beat) * 0.10);
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.32, 0.88, 0.32), s * (1.05 + pump * 0.38));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", UP, s * (0.45 + pump * 0.45));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", OUT_L, s * 0.42);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", FWD, s * 0.65);
            this.bendWorld("mixamorig:RightUpLeg", "mixamorig:RightLeg", FWD, s * pump * 0.20);
            this.bendWorld("mixamorig:LeftUpLeg", "mixamorig:LeftLeg", FWD, s * pump * 0.20);
            this.bendWorld("mixamorig:RightLeg", "mixamorig:RightFoot", new Vector3(0, 0, -1), s * pump * 0.32);
            this.bendWorld("mixamorig:LeftLeg", "mixamorig:LeftFoot", new Vector3(0, 0, -1), s * pump * 0.32);
        } else if (this.current === "rock_on") {
            // Dramatic concert rock-star stance — confident lean & soaring arms.
            const sway = Math.sin(t * 3.8);
            this.rotateWorldAxis("mixamorig:Spine", axisZ, s * -0.09);
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * 0.18);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * -0.16);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * Math.sin(t * 7.6) * 0.08);
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.65, 0.72, 0.25), s * (1.18 + sway * 0.10));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", new Vector3(0.75, 0.45, 0.48), s * (0.85 - sway * 0.10));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", UP, s * 0.55);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(0.55, 0.55, 0.62), s * 0.45);
        } else if (this.current === "stage_walk") {
            // Biomechanically accurate 4-phase forward walk facing audience:
            // Heel Strike (toes up) -> Foot Flat -> Heel-Off / Toe Push -> Knee-bent Swing.
            const cycle = (t * 0.92) % 1.0;
            const legFwd = new Vector3(0, 0, 1);
            const legBack = new Vector3(0, 0, -1);
            const toeDown = new Vector3(0, -0.75, 0.66).normalize();
            const smooth = (u: number): number => {
                const c = Math.max(0, Math.min(1, u));
                return c * c * (3 - 2 * c);
            };
            const applyLeg = (upLeg: string, knee: string, foot: string, toe: string, p: number): void => {
                const q = ((p % 1) + 1) % 1;
                let hipAngle = 0;
                let kneeAngle = 0;
                let ankleUp = 0;
                let ankleDown = 0;
                if (q < 0.22) {
                    // Heel strike -> lowering to flat
                    const u = smooth(q / 0.22);
                    hipAngle = 0.34 * (1 - u * 0.35);
                    kneeAngle = 0.04 * (1 - u);
                    ankleUp = 0.30 * (1 - u);
                } else if (q < 0.50) {
                    // Weight-bearing flat foot -> rolling backward
                    const u = smooth((q - 0.22) / 0.28);
                    hipAngle = 0.22 - u * 0.44;
                    kneeAngle = 0.05 * Math.sin(u * Math.PI);
                    ankleDown = 0.0;
                } else if (q < 0.74) {
                    // Heel lifts off, pushing forward from toes
                    const u = smooth((q - 0.50) / 0.24);
                    hipAngle = -0.22 - u * 0.14;
                    kneeAngle = u * 0.48;
                    ankleDown = u * 0.38;
                } else {
                    // Swing forward with knee bent into next heel strike
                    const u = smooth((q - 0.74) / 0.26);
                    hipAngle = -0.36 + u * 0.70;
                    kneeAngle = 0.48 * (1 - u);
                    ankleUp = u * 0.30;
                }
                if (hipAngle >= 0) {
                    this.bendWorld(upLeg, knee, legFwd, s * hipAngle);
                } else {
                    this.bendWorld(upLeg, knee, legBack, s * -hipAngle);
                }
                if (kneeAngle > 0.005) {
                    this.bendWorld(knee, foot, legBack, s * kneeAngle);
                }
                if (ankleUp > 0.005) {
                    this.bendWorld(foot, toe, UP, s * ankleUp);
                } else if (ankleDown > 0.005) {
                    this.bendWorld(foot, toe, toeDown, s * ankleDown);
                }
            };

            const sway = Math.sin(cycle * Math.PI * 2);
            this.model.position.y = this.basePosY + Math.abs(Math.sin(cycle * Math.PI * 2)) * 0.012 * s;
            this.model.updateMatrixWorld(true);
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * -sway * 0.06);
            this.rotateWorldAxis("mixamorig:Spine", axisZ, s * sway * 0.02);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * sway * 0.05);

            // Left and right legs are 180° out of phase.
            applyLeg("mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot", "mixamorig:LeftToeBase", cycle);
            applyLeg("mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot", "mixamorig:RightToeBase", cycle + 0.5);

            // Smooth opposite arm swing.
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", sway >= 0 ? legFwd : legBack, s * Math.abs(sway) * 0.28);
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", sway >= 0 ? legBack : legFwd, s * Math.abs(sway) * 0.28);
        } else if (this.current === "curtain_call") {
            // Concert encore finale — sweeping open arms to soak in applause, warm appreciative bow.
            const sweep = Math.sin(t * 1.4) * 0.08;
            this.rotateWorldAxis("mixamorig:Spine", axisX, s * 0.14);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * -0.06);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * Math.sin(t * 1.1) * 0.18);
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", OUT_R, s * (1.02 + sweep));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", OUT_L, s * (1.02 + sweep));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", UP, s * 0.38);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", UP, s * 0.38);
        }

        // Smoothly tween-slerp every bone from the snapshot pose into the target pose during action transitions.
        if (blend < 1) {
            const k = Easing.CubicInOut(blend);
            for (const [bName, bone] of this.bones.entries()) {
                const pq = this.prevQuat.get(bName);
                if (pq !== undefined) {
                    bone.quaternion.slerpQuaternions(pq, bone.quaternion.clone(), k);
                }
            }
            this.model.updateMatrixWorld(true);
        }

        // Real-time blink & expression eye states (zero flicker, locked to Head bone!).
        this.autoBlink -= dt;
        if (this.autoBlink <= 0) {
            this.blink();
            this.autoBlink = 2.8 + (Math.sin(t * 7.3) * 0.5 + 0.5) * 2.2;
        }
        const isBlinking = this.blinkTimer > 0;
        if (isBlinking) {
            this.blinkTimer = Math.max(0, this.blinkTimer - dt);
        }
        if (isBlinking) {
            setEyesState(true, true);
        } else if (this.expr === "wink") {
            setEyesState(true, false);
        } else {
            setEyesState(false, false);
        }

        // Real-time syllable visemes (a / o / e / u / i / m) + expression shapes.
        let mouthY = 1.0;
        let mouthZ = 1.0;
        let smileCurve = 0;
        let jawDrop = 0;
        let browArch = 1.0;

        const visemeShapes = (v: XiaoLiuViseme): [number, number, number, number] => {
            if (v === "a") { return [1.45, 0.98, 0.000, -0.004]; }
            if (v === "o") { return [1.40, 0.78, 0.000, -0.003]; }
            if (v === "e") { return [1.28, 1.08, 0.001, -0.002]; }
            if (v === "i") { return [1.14, 1.14, 0.003, 0.000]; }
            if (v === "u") { return [1.22, 0.74, 0.000, -0.002]; }
            if (v === "m") { return [0.84, 0.96, 0.000, 0.000]; }
            return [1.0, 1.0, 0.0, 0.0];
        };

        const isTalking = this.speaking || this.current === "talk";
        if (this.manualViseme !== undefined) {
            const [vy, vz, vc, vd] = visemeShapes(this.manualViseme);
            mouthY = vy;
            mouthZ = vz;
            smileCurve = vc;
            jawDrop = vd;
        } else if (isTalking) {
            // Smooth natural speaking syllable sequence with brief breath pauses.
            const seq: XiaoLiuViseme[] = ["a", "e", "m", "o", "i", "a", "u", "e", "o", "m", "rest", "a", "i", "o", "e", "m"];
            const rate = 5.4;
            const idx = Math.floor(t * rate) % seq.length;
            const next = (idx + 1) % seq.length;
            const f = (t * rate) - Math.floor(t * rate);
            const k = f * f * (3 - 2 * f);
            const [y0, z0, c0, d0] = visemeShapes(seq[idx]);
            const [y1, z1, c1, d1] = visemeShapes(seq[next]);
            mouthY = y0 + (y1 - y0) * k;
            mouthZ = z0 + (z1 - z0) * k;
            smileCurve = c0 + (c1 - c0) * k;
            jawDrop = d0 + (d1 - d0) * k;
            browArch = 1.06 + 0.10 * Math.sin(t * 3.1);
        }

        if (this.expr === "smile") {
            mouthZ *= 1.12;
            mouthY *= 1.08;
            smileCurve += 0.0035;
            browArch = Math.max(browArch, 1.12);
        } else if (this.expr === "happy") {
            mouthZ *= 1.16;
            mouthY = Math.max(mouthY, 1.32);
            jawDrop = -0.003;
            smileCurve += 0.005;
            browArch = Math.max(browArch, 1.18);
        } else if (this.expr === "wink") {
            mouthZ *= 1.12;
            mouthY *= 1.08;
            smileCurve += 0.004;
            browArch = Math.max(browArch, 1.12);
        } else if (this.expr === "surprised") {
            mouthY = Math.max(mouthY, 1.48);
            mouthZ *= 0.78;
            jawDrop = -0.005;
            smileCurve = 0;
            browArch = Math.max(browArch, 1.28);
        } else if (this.expr === "sad") {
            mouthZ *= 0.86;
            mouthY *= 0.90;
            smileCurve = -0.011;
            browArch = 0.84;
            this.rotateWorldAxis("mixamorig:Head", axisX, 0.14);
        } else if (this.expr === "angry") {
            mouthZ *= 0.90;
            mouthY *= 0.68;
            smileCurve = -0.008;
            browArch = 0.72;
            this.rotateWorldAxis("mixamorig:Head", axisX, 0.08);
        }

        // ONE shared displacement function applied identically at the lip boundary on BOTH
        // `tripo_part_35` (lips) and `tripo_part_4` (face) so the lips stay permanently fused to the skin.
        const mouthDisp = (ry: number, rz: number): [number, number] => {
            const corner = Math.min(1, Math.abs(rz) / 0.036);
            const relY = ry - this.mouthCenterY;
            const dy = jawDrop * (relY < 0 ? 1.0 : 0.35) + relY * (mouthY - 1.0) + smileCurve * corner * corner;
            const dz = rz * (mouthZ - 1.0);
            return [dy, dz];
        };

        if (this.faceMesh !== undefined && this.faceRest !== undefined) {
            const pos = this.faceMesh.geometry.getAttribute("position");
            if (pos !== undefined) {
                for (let i = 0; i < pos.count; i++) {
                    const rx = this.faceRest[i * 3];
                    const ry = this.faceRest[i * 3 + 1];
                    const rz = this.faceRest[i * 3 + 2];
                    if (rx > 0.025 && ry > 0.635 && ry < 0.712 && Math.abs(rz) < 0.088) {
                        // Weight = 1.0 right at the mouth rim, decaying smoothly into cheeks & chin,
                        // and clamped strictly to 0 near the nose base so skin under the nose never tears open.
                        const distY = Math.max(0, Math.abs(ry - this.mouthCenterY) - 0.008);
                        const distZ = Math.max(0, Math.abs(rz) - 0.034);
                        const d = Math.hypot(distY / 0.040, distZ / 0.048);
                        const k = Math.max(0, 1 - d);
                        const noseGuard = Math.max(0, Math.min(1, (0.712 - ry) / 0.016));
                        const w = k * k * (3 - 2 * k) * noseGuard;
                        const [mdy, mdz] = mouthDisp(ry, rz);
                        pos.setXYZ(i, rx, ry + mdy * w, rz + mdz * w);
                    } else {
                        pos.setXYZ(i, rx, ry, rz);
                    }
                }
                pos.needsUpdate = true;
            }
        }

        if (this.mouthMesh !== undefined && this.mouthRest !== undefined) {
            const pos = this.mouthMesh.geometry.getAttribute("position");
            if (pos !== undefined) {
                for (let i = 0; i < pos.count; i++) {
                    const rx = this.mouthRest[i * 3];
                    const ry = this.mouthRest[i * 3 + 1];
                    const rz = this.mouthRest[i * 3 + 2];
                    const [mdy, mdz] = mouthDisp(ry, rz);
                    pos.setXYZ(i, rx, ry + mdy, rz + mdz);
                }
                pos.needsUpdate = true;
            }
        }
        if (this.mouthInterior !== undefined) {
            // Keep Smile and Wink cleanly closed (sweet smile curve); only open cavity for Talk, Happy, Wow, or explicit open visemes.
            const shouldOpen = this.manualViseme !== undefined
                ? this.manualViseme !== "m" && this.manualViseme !== "rest"
                : (isTalking || this.expr === "happy" || this.expr === "surprised");
            const openAmt = shouldOpen
                ? Math.max(0, (mouthY - 1.05) / 0.90) + Math.max(0, -jawDrop / 0.010) * 0.35
                : 0;
            this.mouthInterior.setOpenAmount(openAmt, mouthZ);
        }
        // Slant eyebrows clearly for Sad (/ \) and Angry (\ /) while keeping them seated over the forehead cutout.
        const browSlant = this.expr === "sad" ? -0.22 : this.expr === "angry" ? 0.24 : 0;
        if (this.browL !== undefined && this.browLRest !== undefined) {
            const pos = this.browL.geometry.getAttribute("position");
            if (pos !== undefined) {
                const baseY = 0.790;
                for (let i = 0; i < pos.count; i++) {
                    const ry = this.browLRest[i * 3 + 1];
                    const rz = this.browLRest[i * 3 + 2];
                    const inner = Math.max(0, Math.min(1, (0.085 - Math.abs(rz)) / 0.060));
                    const slantDy = (inner - 0.5) * 0.018 * -browSlant;
                    pos.setY(i, baseY + Math.max(0, ry - baseY) * browArch + Math.min(0, ry - baseY) + slantDy);
                }
                pos.needsUpdate = true;
            }
        }
        if (this.browR !== undefined && this.browRRest !== undefined) {
            const pos = this.browR.geometry.getAttribute("position");
            if (pos !== undefined) {
                const baseY = 0.790;
                for (let i = 0; i < pos.count; i++) {
                    const ry = this.browRRest[i * 3 + 1];
                    const rz = this.browRRest[i * 3 + 2];
                    const inner = Math.max(0, Math.min(1, (0.085 - Math.abs(rz)) / 0.060));
                    const slantDy = (inner - 0.5) * 0.018 * -browSlant;
                    pos.setY(i, baseY + Math.max(0, ry - baseY) * browArch + Math.min(0, ry - baseY) + slantDy);
                }
                pos.needsUpdate = true;
            }
        }
    }
}
