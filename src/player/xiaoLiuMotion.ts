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
    | "headache"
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
    | "unveil"
    | "point_screen"
    | "raise_point"
    | "data_peak"
    | "compare_ab"
    | "hold_product"
    | "heart_thanks"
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
    { id: "headache", label: "Headache" },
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
    { id: "unveil", label: "Unveil" },
    { id: "point_screen", label: "Screen" },
    { id: "raise_point", label: "Point Up" },
    { id: "data_peak", label: "Growth" },
    { id: "compare_ab", label: "A vs B" },
    { id: "hold_product", label: "Hold It" },
    { id: "heart_thanks", label: "Thanks" },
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
    private talkBlend = 0;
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
        // Snappy human initiation with smooth cushioned settle (no sluggish floaty transitions).
        const blend = Math.min(1, a / 0.32);
        const s = Easing.CubicOut(blend);

        // Turn slightly toward the screen (+Z) when walking/running left or right so the body reads
        // clearly sideways while head/neck naturally face the user (avoiding a 270° wrap from -PI/2 to +PI).
        const isLeft = this.current === "walk_left" || this.current === "run_left";
        const isRight = this.current === "walk_right" || this.current === "run_right";
        const isRun = this.current === "run_left" || this.current === "run_right";
        const isWalk = this.current === "walk_left" || this.current === "walk_right";
        const sideTurn = 0.52; // ~30° toward camera from pure side profile
        const targetYaw = isLeft ? -Math.PI + sideTurn : isRight ? -sideTurn : this.baseYaw;
        this.curYaw += (targetYaw - this.curYaw) * Math.min(1, dt * 8.5);
        this.model.rotation.y = this.curYaw;
        // Reset horizontal shift & vertical bounce smoothly when idle.
        this.model.position.x = 0;
        this.model.position.y = this.basePosY;
        this.model.position.z = 0;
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
        // Local model forward axis in world space (tracks current body yaw so knees & hips never twist).
        const moveDir = new Vector3(Math.cos(this.curYaw), 0, -Math.sin(this.curYaw)).normalize();

        if (this.current === "wave") {
            // Crisp, warm wave with slight forearm lag & relaxed counter-balanced left arm.
            const w = Math.sin(t * 7.2);
            const wLag = Math.sin(t * 7.2 - 0.35);
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * -0.08);
            this.rotateWorldAxis("mixamorig:Spine1", axisZ, s * (-0.03 + w * 0.015));
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", OUT_R, s * (1.16 + w * 0.05));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", UP, s * (1.26 + wLag * 0.22));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", OUT_L, s * 0.14);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", FWD, s * 0.24);
            this.rotateWorldAxis("mixamorig:Head", axisZ, s * -0.09);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * (wLag * 0.06 - 0.04));
        } else if (this.current === "talk") {
            // Lively, asymmetric two-handed explaining with crisp emphasis pulses & torso follow-through.
            const gR = 0.56 + 0.16 * Math.sin(t * 3.8) + 0.08 * Math.sin(t * 7.6 + 0.5);
            const gL = 0.46 + 0.15 * Math.cos(t * 3.1 + 0.9) + 0.07 * Math.sin(t * 6.2);
            const sway = Math.sin(t * 1.9);
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * sway * 0.08);
            this.rotateWorldAxis("mixamorig:Spine1", axisX, s * (0.02 + Math.sin(t * 3.8) * 0.025));
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.18, 0.12, 0.96), s * (0.50 + Math.sin(t * 3.8 - 0.25) * 0.10));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(0.16, 0.56, 0.80), s * gR);
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", new Vector3(0.18, 0.10, 0.96), s * (0.44 + Math.cos(t * 3.1 + 0.6) * 0.09));
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(-0.16, 0.54, 0.80), s * gL);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * (Math.sin(t * 3.4) * 0.055 + 0.02));
            this.rotateWorldAxis("mixamorig:Head", axisY, s * (sway * 0.09 + Math.sin(t * 2.7) * 0.04));
        } else if (this.current === "present_right") {
            // Crisp welcoming right-hand sweep with poised left-hand balance.
            const pulse = Math.sin(t * 2.6) * 0.05;
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * -0.14);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * -0.18);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * (pulse * 0.6 - 0.02));
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", OUT_R, s * (0.86 + pulse));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(-0.52, 0.28, 0.80), s * (0.64 + pulse * 0.8));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", FWD, s * 0.16);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", FWD, s * 0.26);
        } else if (this.current === "present_left") {
            // Crisp welcoming left-hand sweep with poised right-hand balance.
            const pulse = Math.sin(t * 2.6) * 0.05;
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * 0.14);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * 0.18);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * (pulse * 0.6 - 0.02));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", OUT_L, s * (0.86 + pulse));
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(0.52, 0.28, 0.80), s * (0.64 + pulse * 0.8));
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", FWD, s * 0.16);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", FWD, s * 0.26);
        } else if (this.current === "nod") {
            // Natural smooth double-nod cadence (no harsh |sin| bounce).
            const ph = (t * 1.15) % 1.0;
            const n = ph < 0.30 ? Math.sin(ph / 0.30 * Math.PI) : ph < 0.62 ? 0.65 * Math.sin((ph - 0.30) / 0.32 * Math.PI) : 0;
            this.rotateWorldAxis("mixamorig:Spine1", axisX, s * n * 0.035);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * (n * 0.20 - 0.02));
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", FWD, s * 0.14);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", FWD, s * 0.26);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", FWD, s * 0.18);
        } else if (this.current === "bow") {
            // Polite smooth greeting bow with poised relaxed arms.
            const settle = Math.sin(t * 1.6) * 0.02;
            this.rotateWorldAxis("mixamorig:Spine", axisX, s * (0.25 + settle));
            this.rotateWorldAxis("mixamorig:Head", axisX, s * (0.15 + settle * 0.6));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", FWD, s * 0.22);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", FWD, s * 0.22);
        } else if (this.current === "shake_head") {
            // Crisp natural head shake with subtle upper-body counter poise.
            const sh = Math.sin(t * 6.0);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * sh * 0.26);
            this.rotateWorldAxis("mixamorig:Head", axisZ, s * sh * 0.03);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", FWD, s * 0.20);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", FWD, s * 0.20);
        } else if (this.current === "cheer") {
            // Energetic celebration with snappy arm bounce & natural hip/torso lift.
            const beat = Math.sin(t * 7.6);
            this.rotateWorldAxis("mixamorig:Spine1", axisX, s * -0.06);
            this.rotateWorldAxis("mixamorig:Spine1", axisZ, s * beat * 0.035);
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", OUT_R, s * (1.28 + beat * 0.14));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", OUT_L, s * (1.28 - beat * 0.14));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", UP, s * (1.16 + Math.sin(t * 7.6 - 0.3) * 0.10));
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", UP, s * (1.16 - Math.sin(t * 7.6 - 0.3) * 0.10));
            this.rotateWorldAxis("mixamorig:Head", axisX, s * (-0.06 + beat * 0.04));
        } else if (this.current === "think") {
            // Thoughtful presenter pose with subtle pondering drift.
            const ponder = Math.sin(t * 1.8) * 0.03;
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * -0.06);
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.12, 0.22, 0.96), s * 0.94);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(0.45, 0.85, 0.25), s * (1.12 + ponder));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", FWD, s * 0.28);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(-0.6, 0.2, 0.7), s * 0.54);
            this.rotateWorldAxis("mixamorig:Head", axisZ, s * (0.11 + ponder));
            this.rotateWorldAxis("mixamorig:Head", axisY, s * (-0.09 + Math.sin(t * 1.1) * 0.04));
        } else if (this.current === "shrug") {
            // Crisp playful shrug with subtle hold-and-settle rhythm.
            const ph = (t * 0.85) % 1.0;
            const hold = ph < 0.25 ? Easing.CubicOut(ph / 0.25) : ph < 0.72 ? 1.0 : 1.0 - Easing.CubicInOut((ph - 0.72) / 0.28);
            const k = s * (0.55 + 0.45 * hold);
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.82, 0.12, 0.48), k * 0.60);
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", new Vector3(0.82, 0.12, 0.48), k * 0.60);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(-0.48, 0.36, 0.80), k * 0.82);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(0.48, 0.36, 0.80), k * 0.82);
            this.rotateWorldAxis("mixamorig:Head", axisZ, k * 0.09);
            this.rotateWorldAxis("mixamorig:Head", axisX, k * -0.04);
        } else if (this.current === "thumbs_up") {
            // Snappy confident approval gesture with relaxed left arm poise.
            const pop = Math.sin(t * 3.2) * 0.05;
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * -0.07);
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.14, 0.18, 0.96), s * (0.68 + pop));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(0.10, 0.52, 0.84), s * (0.88 + pop * 0.8));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", FWD, s * 0.14);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", FWD, s * 0.24);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * (Math.sin(t * 3.2) * 0.06 + 0.04));
        } else if (isWalk || isRun || this.current === "stage_walk") {
            // Continuous C-infinity biomechanical Fourier gait cycle for Walk L/R, Run L/R, and Strut.
            // Replaces piecewise stops (which caused a stiff "crutch" feel) with smooth human harmonics:
            //   - Continuous hip pendulum (zero mid-stride freezes)
            //   - Double-peak knee flexion (soft landing absorption + deep swing clearance)
            //   - Smooth heel-to-toe ankle rocker + phase-lagged relaxed arm & elbow follow-through
            const isStrut = this.current === "stage_walk";
            const fwd = isStrut ? new Vector3(0, 0, 1) : moveDir;
            const bck = fwd.clone().negate();
            const rightAxis = new Vector3().crossVectors(UP, fwd).normalize();
            const toeDown = new Vector3(fwd.x * 0.66, -0.75, fwd.z * 0.66).normalize();
            const rate = isRun ? 1.52 : isStrut ? 0.90 : 0.94;
            const cycle = (t * rate) % 1.0;
            const theta = cycle * Math.PI * 2;

            // Amplitudes tuned for confident, natural human proportions (never stiff or exaggerated).
            const hipAmp = isRun ? 0.44 : isStrut ? 0.25 : 0.31;
            const hipBias = isRun ? 0.06 : 0.02;
            const kneeSwing = isRun ? 0.92 : isStrut ? 0.46 : 0.56;
            const kneeAbsorb = isRun ? 0.24 : 0.14;
            const ankleAmp = isRun ? 0.36 : 0.24;
            const armAmp = isRun ? 0.62 : isStrut ? 0.30 : 0.40;
            const lean = isRun ? 0.13 : isStrut ? 0.0 : 0.02;

            // Smooth double-frequency vertical center-of-mass glide (lowest on double support, highest at mid-stance).
            const bounce = (0.5 - 0.5 * Math.cos(2 * theta - 0.28)) * (isRun ? 0.024 : 0.011) * s;
            const lateralShift = Math.sin(theta) * (isRun ? 0.004 : 0.006) * s;

            const applyLeg = (upLeg: string, knee: string, foot: string, toe: string, phaseOffset: number): void => {
                const ph = theta + phaseOffset;
                // Continuous hip curve: smooth forward reach -> steady push-back -> effortless forward swing.
                const hipAngle = hipBias + hipAmp * (Math.cos(ph) + 0.10 * Math.cos(2 * ph - 0.4));

                // Double-peak human knee curve (always >= 0.03 so knees never snap rigidly straight!):
                //   1) soft loading bend around ph ≈ 0.85 rad (heel contact absorption)
                //   2) smooth deep swing bend around ph ≈ 4.55 rad (toe clears floor effortlessly)
                const bump = (center: number, width: number): number => {
                    const d = Math.atan2(Math.sin(ph - center), Math.cos(ph - center));
                    return Math.exp(-Math.pow(d / width, 2));
                };
                const kneeAngle = 0.035 + kneeAbsorb * bump(0.82, 0.52) + kneeSwing * bump(4.52, 0.78);

                // Smooth 3-rocker ankle: toes up at heel strike (ph≈0), push-off down (ph≈3.15), relaxed lift in swing.
                const ankle = ankleAmp * (0.65 * Math.cos(ph - 0.15) + 0.35 * Math.sin(ph * 2 - 0.5));

                if (hipAngle >= 0) {
                    this.bendWorld(upLeg, knee, fwd, s * hipAngle);
                } else {
                    this.bendWorld(upLeg, knee, bck, s * -hipAngle);
                }
                if (kneeAngle > 0.005) {
                    this.bendWorld(knee, foot, bck, s * kneeAngle);
                }
                if (ankle > 0.005) {
                    this.bendWorld(foot, toe, UP, s * ankle);
                } else if (ankle < -0.005) {
                    this.bendWorld(foot, toe, toeDown, s * -ankle);
                }
            };

            // Opposite arm swing slightly lags the legs (~0.20 rad) for fluid organic follow-through.
            const armWave = Math.cos(theta - 0.20);
            const torsoTwist = Math.sin(theta - 0.20);
            const weightList = Math.sin(theta);

            // Apply smooth vertical weight glide + subtle side-to-side shift onto stance foot.
            this.model.position.y = this.basePosY + bounce;
            this.model.position.x = lateralShift * rightAxis.x;
            this.model.position.z = lateralShift * rightAxis.z;
            this.model.updateMatrixWorld(true);

            if (isStrut) {
                this.rotateWorldAxis("mixamorig:Spine", fwd, s * weightList * 0.030);
                this.rotateWorldAxis("mixamorig:Spine1", axisY, s * -armWave * 0.085);
                this.rotateWorldAxis("mixamorig:Spine1", fwd, s * -weightList * 0.022);
                this.rotateWorldAxis("mixamorig:Head", axisY, s * armWave * 0.065);
                this.rotateWorldAxis("mixamorig:Head", rightAxis, s * Math.cos(2 * theta) * 0.012);
            } else {
                // Confident, fluid posture: hip/chest counter-twist + subtle stance tilt while face stays toward user (+Z).
                const sideSign = isLeft ? 1 : -1;
                const chestTurn = sideSign * 0.21;
                const neckTurn = sideSign * 0.38;
                const headTurn = sideSign * 0.46;
                this.rotateWorldAxis("mixamorig:Spine", rightAxis, s * lean);
                this.rotateWorldAxis("mixamorig:Spine", fwd, s * weightList * (isRun ? 0.032 : 0.026));
                this.rotateWorldAxis("mixamorig:Spine1", axisY, s * (chestTurn - armWave * (isRun ? 0.095 : 0.085)));
                this.rotateWorldAxis("mixamorig:Spine1", fwd, s * -weightList * (isRun ? 0.020 : 0.018));
                this.rotateWorldAxis("mixamorig:Spine1", rightAxis, s * torsoTwist * 0.016);
                this.rotateWorldAxis("mixamorig:Neck", axisY, s * neckTurn);
                this.rotateWorldAxis("mixamorig:Head", axisY, s * (headTurn + armWave * (isRun ? 0.04 : 0.055)));
                this.rotateWorldAxis("mixamorig:Head", axisZ, sideSign * -0.015 * s);
                this.rotateWorldAxis("mixamorig:Head", axisX, s * Math.cos(2 * theta - 0.3) * 0.016);
            }

            applyLeg("mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot", "mixamorig:LeftToeBase", 0);
            applyLeg("mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot", "mixamorig:RightToeBase", Math.PI);

            // Continuous opposite arm pendulum with natural elbow bend lag (straighter on backswing, bent on fwd swing).
            const rightSwing = armWave;
            const leftSwing = -armWave;
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", rightSwing >= 0 ? fwd : bck, s * Math.abs(rightSwing) * armAmp);
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", leftSwing >= 0 ? fwd : bck, s * Math.abs(leftSwing) * armAmp);
            const rElbow = isRun ? 0.96 + 0.14 * Math.sin(theta - 0.55) : 0.14 + 0.32 * (0.5 + 0.5 * Math.cos(theta - 0.55));
            const lElbow = isRun ? 0.96 - 0.14 * Math.sin(theta - 0.55) : 0.14 + 0.32 * (0.5 - 0.5 * Math.cos(theta - 0.55));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", fwd, s * rElbow);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", fwd, s * lElbow);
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
            // Keynote bullet-point 1-2-3 cadence with smooth eased transitions between beats.
            const raw = t * 1.25;
            const beat = Math.floor(raw) % 3;
            const frac = raw - Math.floor(raw);
            const tap = Math.sin(frac * Math.PI);
            const easeBeat = (beat + Easing.CubicOut(Math.min(1, frac / 0.35))) / 2.0;
            const height = 0.54 + Math.min(1, easeBeat) * 0.38;
            this.rotateWorldAxis("mixamorig:Head", axisX, s * tap * 0.075);
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * (Math.sin(raw * Math.PI * 0.66) * -0.09));
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.22, 0.24, 0.94), s * (0.56 + height * 0.26));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(0.05, 0.68, 0.72), s * (0.64 + tap * 0.28));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", FWD, s * 0.40);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(-0.25, 0.35, 0.90), s * 0.52);
        } else if (this.current === "are_you_ok") {
            // Lei Jun energetic crowd greeting — warm sweeping right-hand hello with lagged forearm & bounce.
            const wave = Math.sin(t * 5.2);
            const waveLag = Math.sin(t * 5.2 - 0.32);
            this.rotateWorldAxis("mixamorig:Spine", axisX, s * 0.06);
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * -0.08);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * Math.sin(t * 2.4) * 0.14);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * (Math.sin(t * 5.2) * 0.05 + 0.02));
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", OUT_R, s * (0.98 + wave * 0.12));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(-0.35, 0.78, 0.52), s * (0.92 + waveLag * 0.18));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", OUT_L, s * 0.42);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", FWD, s * 0.46);
        } else if (this.current === "clap") {
            // Crisp natural keynote applause with smooth rhythmic wrist follow-through.
            const clap = 0.5 - 0.5 * Math.cos(t * 11.5);
            this.rotateWorldAxis("mixamorig:Spine1", axisX, s * 0.04);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * (0.05 + clap * 0.04));
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.18, 0.14, 0.96), s * 0.70);
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", new Vector3(0.18, 0.14, 0.96), s * 0.70);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(0.68, 0.34, 0.65), s * (0.72 + clap * 0.26));
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(-0.68, 0.34, 0.65), s * (0.72 + clap * 0.26));
        } else if (this.current === "unveil") {
            // Dramatic product reveal: pause gathered at center, then sweep both arms gracefully wide.
            const p = (t * 0.55) % 1.0;
            const open = p < 0.25 ? Easing.CubicInOut(p / 0.25) : p < 0.78 ? 1.0 : 1.0 - Easing.CubicInOut((p - 0.78) / 0.22);
            const breathe = Math.sin(t * 2.2) * 0.04;
            this.rotateWorldAxis("mixamorig:Spine1", axisX, s * (-0.06 * open + 0.02));
            this.rotateWorldAxis("mixamorig:Head", axisX, s * (-0.07 * open));
            this.rotateWorldAxis("mixamorig:Head", axisY, s * Math.sin(t * 1.1) * 0.08);
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.78 * open - 0.18, 0.22, 0.62), s * (0.62 + open * 0.38 + breathe));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", new Vector3(0.78 * open + 0.18, 0.22, 0.62), s * (0.62 + open * 0.38 + breathe));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(-0.55 * open + 0.45 * (1 - open), 0.34, 0.72), s * (0.52 + 0.28 * (1 - open)));
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(0.55 * open - 0.45 * (1 - open), 0.34, 0.72), s * (0.52 + 0.28 * (1 - open)));
        } else if (this.current === "point_screen") {
            // Presenter gesturing gracefully up toward the keynote slide behind/beside them.
            const pulse = Math.sin(t * 2.4) * 0.06;
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * -0.22);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * -0.24);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * -0.10);
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.62, 0.56, 0.52), s * (0.98 + pulse));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(-0.58, 0.68, 0.42), s * (0.42 + pulse * 0.6));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", new Vector3(0.32, 0.10, 0.92), s * 0.36);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(-0.22, 0.32, 0.90), s * 0.48);
        } else if (this.current === "raise_point") {
            // Raise right hand high to point directly at screen content above/ahead while facing the audience.
            const tap = Math.sin(t * 2.8) * 0.06;
            const glance = Math.sin(t * 1.4) * 0.05;
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * -0.06);
            this.rotateWorldAxis("mixamorig:Spine1", axisX, s * -0.03);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * (-0.11 + glance));
            this.rotateWorldAxis("mixamorig:Head", axisY, s * (-0.08 + glance * 0.6));
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.34, 0.88, 0.34), s * (1.16 + tap));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(-0.22, 0.92, 0.32), s * (0.36 + tap * 0.8));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", FWD, s * 0.24);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(-0.18, 0.26, 0.94), s * 0.38);
        } else if (this.current === "data_peak") {
            // Upward growth curve sweep illustrating surging metrics, with confident nod.
            const p = (t * 0.72) % 1.0;
            const rise = p < 0.65 ? Easing.CubicInOut(p / 0.65) : 1.0 - Easing.CubicInOut((p - 0.65) / 0.35);
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * (-0.10 + rise * 0.18));
            this.rotateWorldAxis("mixamorig:Spine", axisX, s * (-0.04 * rise + 0.03));
            this.rotateWorldAxis("mixamorig:Head", axisX, s * (-0.05 * rise + Math.sin(t * 3.0) * 0.03));
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.32 - rise * 0.22, -0.10 + rise * 0.92, 0.82), s * (0.48 + rise * 0.68));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(-0.18, 0.28 + rise * 0.68, 0.68), s * (0.55 + rise * 0.25));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", FWD, s * 0.28);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(-0.28, 0.28, 0.92), s * 0.42);
        } else if (this.current === "compare_ab") {
            // Alternating balance-scale gesture comparing Option A vs Option B / old vs new.
            const sway = Math.sin(t * 2.2);
            const rLift = Math.max(0, sway);
            const lLift = Math.max(0, -sway);
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * -sway * 0.14);
            this.rotateWorldAxis("mixamorig:Head", axisY, s * -sway * 0.16);
            this.rotateWorldAxis("mixamorig:Head", axisZ, s * sway * 0.04);
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.42, 0.08 + rLift * 0.26, 0.88), s * (0.58 + rLift * 0.22));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", new Vector3(0.42, 0.08 + lLift * 0.26, 0.88), s * (0.58 + lLift * 0.22));
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(-0.22, 0.35 + rLift * 0.30, 0.88), s * (0.72 + rLift * 0.18));
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(0.22, 0.35 + lLift * 0.30, 0.88), s * (0.72 + lLift * 0.18));
        } else if (this.current === "hold_product") {
            // Cradling an invisible flagship device at chest height, turning it gently to admire & show.
            const turn = Math.sin(t * 1.45);
            const nod = Math.sin(t * 0.9);
            this.rotateWorldAxis("mixamorig:Spine", axisX, s * 0.05);
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * turn * 0.10);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * (0.12 - Math.max(0, nod) * 0.14));
            this.rotateWorldAxis("mixamorig:Head", axisY, s * turn * 0.10);
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.28, 0.14 + Math.max(0, -turn) * 0.10, 0.94), s * 0.72);
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", new Vector3(0.28, 0.14 + Math.max(0, turn) * 0.10, 0.94), s * 0.72);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(0.56, 0.36 + Math.max(0, -turn) * 0.16, 0.72), s * 0.94);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(-0.56, 0.36 + Math.max(0, turn) * 0.16, 0.72), s * 0.94);
        } else if (this.current === "heart_thanks") {
            // Sincere closing gratitude: right hand over chest, left arm gently extended, warm bow nod.
            const breathe = Math.sin(t * 1.8) * 0.04;
            this.rotateWorldAxis("mixamorig:Spine", axisX, s * (0.10 + breathe * 0.4));
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * 0.08);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * (0.12 + breathe * 0.5));
            this.rotateWorldAxis("mixamorig:Head", axisY, s * Math.sin(t * 1.1) * 0.08);
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.14, 0.18, 0.96), s * 0.68);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(0.76, 0.56, 0.30), s * (1.12 + breathe));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", new Vector3(0.52, 0.16, 0.84), s * 0.58);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", new Vector3(0.28, 0.24, 0.92), s * 0.48);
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
        } else if (this.current === "headache") {
            // Sad, weary headache pose: slumped shoulders, lowered head, right hand gently rubbing forehead.
            const sigh = Math.sin(t * 1.8);
            const rub = Math.sin(t * 2.4) * 0.055;
            this.rotateWorldAxis("mixamorig:Spine", axisX, s * (0.14 + sigh * 0.025));
            this.rotateWorldAxis("mixamorig:Spine1", axisY, s * -0.05);
            this.rotateWorldAxis("mixamorig:Head", axisX, s * (0.24 + sigh * 0.045));
            this.rotateWorldAxis("mixamorig:Head", axisZ, s * (-0.09 + Math.sin(t * 1.2) * 0.025));
            this.rotateWorldAxis("mixamorig:Head", axisY, s * Math.sin(t * 1.1) * 0.06);
            this.bendWorld("mixamorig:RightArm", "mixamorig:RightForeArm", new Vector3(-0.26, 0.58, 0.78), s * 1.04);
            this.bendWorld("mixamorig:RightForeArm", "mixamorig:RightHand", new Vector3(0.46, 0.84, 0.28), s * (1.28 + rub));
            this.bendWorld("mixamorig:LeftArm", "mixamorig:LeftForeArm", new Vector3(0.22, -0.35, 0.65), s * 0.22);
            this.bendWorld("mixamorig:LeftForeArm", "mixamorig:LeftHand", FWD, s * 0.28);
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
        let mouthPucker = 0;
        let smileCurve = 0;
        let jawDrop = 0;
        let browArch = 1.0;

        // Distinct, cleanly opening viseme tuples: [openY, widthZ, cornerCurve, jawDrop, lipPuckerX]
        const visemeShapes = (v: XiaoLiuViseme): [number, number, number, number, number] => {
            if (v === "a") { return [1.52, 0.96, 0.0000, -0.0044, 0.0005]; }
            if (v === "o") { return [1.38, 0.78, -0.0004, -0.0032, 0.0022]; }
            if (v === "e") { return [1.26, 1.09, 0.0004, -0.0018, -0.0004]; }
            if (v === "i") { return [1.06, 1.12, 0.0005, -0.0004, -0.0005]; }
            if (v === "u") { return [1.16, 0.74, -0.0004, -0.0016, 0.0024]; }
            if (v === "m") { return [0.80, 0.94, 0.0000, 0.0002, 0.0006]; }
            return [1.00, 1.00, 0.0000, 0.0000, 0.0000];
        };

        const isTalking = this.speaking || this.current === "talk";
        // Smoothly ease in/out of speaking posture so toggling Speak/Talk never snaps.
        const targetTalkBlend = isTalking ? 1.0 : 0.0;
        this.talkBlend += (targetTalkBlend - this.talkBlend) * Math.min(1, dt * 10.0);
        // Globally soften the baked ~9mm upward smile arc across default and all expressions,
        // flattening slightly further when speaking so the mouth always stays relaxed and natural.
        const baseFlatten = -0.0046;
        const talkFlatten = baseFlatten - 0.0014 * this.talkBlend;
        smileCurve = baseFlatten;
        if (this.manualViseme !== undefined) {
            const [vy, vz, vc, vd, vp] = visemeShapes(this.manualViseme);
            mouthY = vy;
            mouthZ = vz;
            smileCurve = vc + talkFlatten;
            jawDrop = vd;
            mouthPucker = vp;
        } else if (isTalking) {
            // Varied conversational syllable sequence with natural short breath pauses.
            const seq: XiaoLiuViseme[] = [
                "a", "e", "m", "o", "u", "i", "rest",
                "a", "o", "e", "m", "i", "u", "a",
                "m", "e", "o", "rest", "i", "a",
            ];
            const rate = 4.6;
            const phrase = t * rate;
            const idx = Math.floor(phrase) % seq.length;
            const next = (idx + 1) % seq.length;
            const f = phrase - Math.floor(phrase);
            const k = f * f * (3 - 2 * f);
            const [y0, z0, c0, d0, p0] = visemeShapes(seq[idx]);
            const [y1, z1, c1, d1, p1] = visemeShapes(seq[next]);
            mouthY = 1.0 + (y0 + (y1 - y0) * k - 1.0) * this.talkBlend;
            mouthZ = 1.0 + (z0 + (z1 - z0) * k - 1.0) * this.talkBlend;
            smileCurve = (c0 + (c1 - c0) * k) * this.talkBlend + talkFlatten;
            jawDrop = (d0 + (d1 - d0) * k) * this.talkBlend;
            mouthPucker = (p0 + (p1 - p0) * k) * this.talkBlend;
            // Subtle eyebrow lift tied gently to vowel openness rather than bobbing independently.
            const talkOpen = Math.max(0, mouthY - 1.0);
            browArch = 1.02 + talkOpen * 0.16 + 0.03 * Math.sin(t * 2.2);
        }

        const smileScale = 1.0 - 0.55 * this.talkBlend;
        if (this.expr === "smile") {
            mouthZ *= 1.10;
            mouthY *= 1.06;
            smileCurve += 0.0022 * smileScale;
            browArch = Math.max(browArch, 1.12);
        } else if (this.expr === "happy") {
            mouthZ *= 1.14;
            mouthY = Math.max(mouthY, 1.30);
            jawDrop = -0.003;
            smileCurve += 0.0032 * smileScale;
            browArch = Math.max(browArch, 1.18);
        } else if (this.expr === "wink") {
            mouthZ *= 1.10;
            mouthY *= 1.06;
            smileCurve += 0.0024 * smileScale;
            browArch = Math.max(browArch, 1.12);
        } else if (this.expr === "surprised") {
            mouthY = Math.max(mouthY, 1.48);
            mouthZ *= 0.78;
            jawDrop = -0.005;
            mouthPucker = 0.0018;
            smileCurve = baseFlatten - 0.0010;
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
        } else if (this.current === "headache") {
            mouthZ *= 0.90;
            mouthY *= 0.92;
            smileCurve = baseFlatten - 0.0050;
            browArch = 0.86;
        }

        // ONE shared 3D displacement function applied identically at the lip boundary on BOTH
        // `tripo_part_35` (lips) and `tripo_part_4` (face) so the lips stay permanently fused to the skin.
        const mouthDisp = (ry: number, rz: number): [number, number, number] => {
            const corner = Math.min(1, Math.abs(rz) / 0.036);
            const relY = ry - this.mouthCenterY;
            const centerBoost = 1 - 0.55 * corner * corner;
            const dx = mouthPucker * centerBoost;
            const dy = jawDrop * (relY < 0 ? 1.0 : 0.35) + relY * (mouthY - 1.0) + smileCurve * corner * corner;
            const dz = rz * (mouthZ - 1.0);
            return [dx, dy, dz];
        };

        if (this.faceMesh !== undefined && this.faceRest !== undefined) {
            const pos = this.faceMesh.geometry.getAttribute("position");
            if (pos !== undefined) {
                for (let i = 0; i < pos.count; i++) {
                    const rx = this.faceRest[i * 3];
                    const ry = this.faceRest[i * 3 + 1];
                    const rz = this.faceRest[i * 3 + 2];
                    if (rx > 0.025 && ry > 0.635 && ry < 0.738 && Math.abs(rz) < 0.092) {
                        // Track the curved rest mouth rim so EVERY face vertex within 3mm of the lips has w = 1.000
                        // (zero gaps when opening/flattening), decay smoothly to 0 before the lower eyelids (y ≈ 0.743),
                        // and keep nose guard tightly scoped directly under the nose base (|z| < 0.022, y >= 0.7128).
                        const corner = Math.min(1, Math.abs(rz) / 0.036);
                        const rimCenterY = 0.6914 + 0.0085 * corner * corner;
                        const distY = Math.max(0, Math.abs(ry - rimCenterY) - 0.0072);
                        const distZ = Math.max(0, Math.abs(rz) - 0.039);
                        const ySpread = ry > rimCenterY ? 0.032 : 0.044;
                        const d = Math.hypot(distY / ySpread, distZ / 0.052);
                        const k = Math.max(0, 1 - d);
                        const noseSpan = 1 - Math.max(0, Math.min(1, (Math.abs(rz) - 0.017) / 0.008));
                        const underNose = Math.max(0, Math.min(1, (0.7128 - ry) / 0.011));
                        const noseGuard = 1 - noseSpan * (1 - underNose);
                        const w = k * k * (3 - 2 * k) * noseGuard;
                        const [mdx, mdy, mdz] = mouthDisp(ry, rz);
                        // Gentle secondary face linkage: subtle chin drop on open vowels & tiny cheek lift on wide vowels.
                        const cheekMask = Math.max(0, Math.min(1, (Math.abs(rz) - 0.024) / 0.028)) * k * noseGuard;
                        const wideAmt = Math.max(-0.08, Math.min(0.14, mouthZ - 1.0));
                        const cheekDy = wideAmt * 0.0045 * cheekMask;
                        const chinMask = ry < 0.688 ? Math.max(0, Math.min(1, (ry - 0.640) / 0.042)) : 0;
                        const chinDy = jawDrop * 0.35 * chinMask * (1 - w);
                        pos.setXYZ(i, rx + mdx * w, ry + mdy * w + cheekDy + chinDy, rz + mdz * w);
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
                    const [mdx, mdy, mdz] = mouthDisp(ry, rz);
                    pos.setXYZ(i, rx + mdx, ry + mdy, rz + mdz);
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
                ? Math.max(0, (mouthY - 1.02) / 0.72) + Math.max(0, -jawDrop / 0.008) * 0.32
                : 0;
            this.mouthInterior.setOpenAmount(openAmt, mouthZ, jawDrop * 0.42, mouthPucker * 0.85, mouthDisp);
        }
        // Slant eyebrows clearly for Sad (/ \) and Angry (\ /) while keeping them seated over the forehead cutout.
        const browSlant = this.expr === "sad" || this.current === "headache" ? -0.22 : this.expr === "angry" ? 0.24 : 0;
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
