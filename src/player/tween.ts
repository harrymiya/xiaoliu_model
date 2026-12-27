/**
 * Lightweight Tween.js-compatible easing curves for smooth, natural bone and
 * expression transitions inside Clay's strict TypeScript runtime.
 */
export const Easing = {
    Linear: (k: number): number => k,

    QuadraticInOut: (k: number): number => {
        const t = k * 2;
        if (t < 1) { return 0.5 * t * t; }
        return -0.5 * ((t - 1) * (t - 3) - 1);
    },

    CubicOut: (k: number): number => {
        const t = k - 1;
        return t * t * t + 1;
    },

    CubicInOut: (k: number): number => {
        const t = k * 2;
        if (t < 1) { return 0.5 * t * t * t; }
        const u = t - 2;
        return 0.5 * (u * u * u + 2);
    },

    SineInOut: (k: number): number => 0.5 * (1 - Math.cos(Math.PI * k)),

    BackOut: (k: number): number => {
        const s = 1.70158;
        const t = k - 1;
        return t * t * ((s + 1) * t + s) + 1;
    },
};

export type EasingFn = (k: number) => number;

export class ScalarTween {
    private from = 0;
    private to = 0;
    private duration = 0.4;
    private elapsed = 0.4;
    private ease: EasingFn = Easing.CubicInOut;

    start(from: number, to: number, duration = 0.42, ease: EasingFn = Easing.CubicInOut): void {
        this.from = from;
        this.to = to;
        this.duration = Math.max(0.01, duration);
        this.elapsed = 0;
        this.ease = ease;
    }

    update(dt: number): number {
        if (this.elapsed >= this.duration) {
            return this.to;
        }
        this.elapsed = Math.min(this.duration, this.elapsed + dt);
        const k = this.ease(this.elapsed / this.duration);
        return this.from + (this.to - this.from) * k;
    }

    get done(): boolean { return this.elapsed >= this.duration; }
}
