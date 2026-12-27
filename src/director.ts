import { AnimationAction, AnimationClip, AnimationMixer, Object3D } from "three";
import { Face } from "./player/face";
import { attachTripoHair } from "./player/tripoHair";

export type ExpressionPreset = "neutral" | "smile" | "sleep";

export type DirectorCommand =
    | { type: "action"; name: string; fade?: number }
    | { type: "expression"; preset: ExpressionPreset }
    | { type: "mood"; value: number }
    | { type: "blink" }
    | { type: "part"; name: string; visible: boolean }
    | { type: "camera"; yaw?: number; pitch?: number; distance?: number; targetY?: number };

export type CameraRig = {
    yaw: number;
    pitch: number;
    distance: number;
    targetY: number;
};

/**
 * Clean JSON-serializable runtime API for driving the restored original
 * `anime-pilot` character's animations, shader facial expressions, and modular
 * parts (`Coat`, `Hair`, `Torso`, `Legs`, `Pistol`).
 */
export class CharacterDirector {
    readonly clipNames: string[];
    readonly partNames: string[];
    readonly camera: CameraRig;
    private readonly mixer: AnimationMixer;
    private readonly face: Face;
    private readonly actions = new Map<string, AnimationAction>();
    private readonly parts = new Map<string, Object3D[]>();
    private readonly partState = new Map<string, boolean>();
    private readonly onChange?: () => void;
    private activeName = "";
    private expression: ExpressionPreset = "neutral";

    constructor(
        model: Object3D,
        clips: AnimationClip[],
        mixer: AnimationMixer,
        face: Face,
        camera: CameraRig,
        onChange?: () => void,
    ) {
        this.mixer = mixer;
        this.face = face;
        this.camera = camera;
        this.onChange = onChange;

        for (const clip of clips) {
            this.actions.set(clip.name, this.mixer.clipAction(clip));
        }
        this.clipNames = clips.map((c: AnimationClip): string => c.name);

        // Group each modular mesh with its matching "<Name> outline" sibling.
        const names = ["Coat", "Hair", "Torso", "Legs", "Face", "Pistol"];
        for (const name of names) {
            const group: Object3D[] = [];
            model.traverse((o: Object3D): void => {
                if (o.name === name || o.name === name + " outline") {
                    group.push(o);
                }
            });
            if (group.length > 0) {
                this.parts.set(name, group);
                this.partState.set(name, true);
            }
        }
        this.partNames = Array.from(this.parts.keys());

        // Hide the optional Body mesh and replace original Hair with the clean Tripo hair mounted on Head bone.
        model.traverse((o: Object3D): void => {
            if (o.name === "Body" || o.name === "Body outline" || o.name === "Hair" || o.name === "Hair outline") {
                o.visible = false;
            }
        });
        const tripoHair = attachTripoHair(model);
        if (tripoHair !== undefined) {
            this.parts.set("Hair", [tripoHair]);
            this.partState.set("Hair", true);
        }

        if (this.actions.has("Idle_Loop")) {
            this.setAction("Idle_Loop", 0);
        } else if (this.clipNames.length > 0) {
            this.setAction(this.clipNames[0], 0);
        }
        // Subtle default warm smile matching Step A1, and hide pistol by default (Step B1).
        this.face.mood = 0.65;
        if (this.parts.has("Pistol")) {
            this.setPartVisible("Pistol", false);
        }
    }

    get currentAction(): string { return this.activeName; }
    get currentExpression(): ExpressionPreset { return this.expression; }

    isPartVisible(name: string): boolean { return this.partState.get(name) ?? false; }

    setAction(name: string, fade = 0.25): boolean {
        const next = this.actions.get(name);
        if (next === undefined) { return false; }
        if (this.activeName === name) { return true; }
        const prev = this.actions.get(this.activeName);
        if (prev !== undefined) { prev.fadeOut(fade); }
        this.activeName = name;
        next.reset().fadeIn(fade).play();
        this.onChange?.();
        return true;
    }

    setExpression(preset: ExpressionPreset): void {
        this.expression = preset;
        if (preset === "neutral") {
            this.face.asleep = false;
            this.face.mood = 0;
        } else if (preset === "smile") {
            this.face.asleep = false;
            this.face.mood = 1;
        } else if (preset === "sleep") {
            this.face.asleep = true;
        }
        this.onChange?.();
    }

    setMood(value: number): void {
        this.face.asleep = false;
        this.face.mood = Math.max(0, Math.min(1, value));
        this.expression = this.face.mood >= 0.5 ? "smile" : "neutral";
        this.onChange?.();
    }

    blink(): void {
        this.face.blink();
    }

    setPartVisible(name: string, visible: boolean): boolean {
        const group = this.parts.get(name);
        if (group === undefined) { return false; }
        for (const obj of group) { obj.visible = visible; }
        this.partState.set(name, visible);
        this.onChange?.();
        return true;
    }

    apply(cmd: DirectorCommand): boolean {
        if (cmd.type === "action") { return this.setAction(cmd.name, cmd.fade ?? 0.25); }
        if (cmd.type === "expression") { this.setExpression(cmd.preset); return true; }
        if (cmd.type === "mood") { this.setMood(cmd.value); return true; }
        if (cmd.type === "blink") { this.blink(); return true; }
        if (cmd.type === "part") { return this.setPartVisible(cmd.name, cmd.visible); }
        if (cmd.type === "camera") {
            if (cmd.yaw !== undefined) { this.camera.yaw = cmd.yaw; }
            if (cmd.pitch !== undefined) { this.camera.pitch = Math.max(-0.2, Math.min(1.0, cmd.pitch)); }
            if (cmd.distance !== undefined) { this.camera.distance = Math.max(1.2, Math.min(8.0, cmd.distance)); }
            if (cmd.targetY !== undefined) { this.camera.targetY = Math.max(0.2, Math.min(1.65, cmd.targetY)); }
            return true;
        }
        return false;
    }
}
