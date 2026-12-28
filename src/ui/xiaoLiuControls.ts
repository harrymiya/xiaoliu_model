import { XiaoLiuAction, XiaoLiuDirector, XiaoLiuExpression, XiaoLiuViseme } from "../player/xiaoLiuMotion";
import "./controls.css";

export function mountXiaoLiuControls(director: XiaoLiuDirector): { sync: () => void } {
    const root = document.createElement("div");
    root.className = "stage-controls";

    const actionButtons = new Map<XiaoLiuAction, HTMLElement>();
    const makeActionRow = (items: { id: XiaoLiuAction; label: string }[]): HTMLElement => {
        const row = document.createElement("div");
        row.className = "stage-row";
        for (const item of items) {
            const btn = document.createElement("button");
            btn.className = "stage-chip";
            btn.textContent = item.label;
            btn.addEventListener("click", (): void => {
                director.setAction(item.id);
            });
            actionButtons.set(item.id, btn);
            row.appendChild(btn);
        }
        return row;
    };

    const actionRow1 = makeActionRow(director.actions.slice(0, 7));
    const actionRow2 = makeActionRow(director.actions.slice(7, 12));
    const actionRow3 = makeActionRow(director.actions.slice(12, 16));
    const keynoteRow = makeActionRow(director.actions.slice(16, 22));
    const keynoteRow2 = makeActionRow(director.actions.slice(22, 29));
    const concertRow = makeActionRow(director.actions.slice(29));

    const exprRow = document.createElement("div");
    exprRow.className = "stage-row";
    const exprButtons = new Map<XiaoLiuExpression, HTMLElement>();
    const exprItems: { id: XiaoLiuExpression; label: string }[] = [
        { id: "neutral", label: "Neutral" },
        { id: "smile", label: "Smile" },
        { id: "happy", label: "Happy" },
        { id: "wink", label: "Wink" },
        { id: "surprised", label: "Wow" },
        { id: "sad", label: "Sad" },
        { id: "angry", label: "Angry" },
    ];
    for (const item of exprItems) {
        const btn = document.createElement("button");
        btn.className = "stage-chip";
        btn.textContent = item.label;
        btn.addEventListener("click", (): void => {
            director.setExpression(item.id);
        });
        exprButtons.set(item.id, btn);
        exprRow.appendChild(btn);
    }
    const blinkBtn = document.createElement("button");
    blinkBtn.className = "stage-chip";
    blinkBtn.textContent = "Blink";
    blinkBtn.addEventListener("click", (): void => {
        director.blink();
    });
    exprRow.appendChild(blinkBtn);

    const visemeRow = document.createElement("div");
    visemeRow.className = "stage-row";
    const speakBtn = document.createElement("button");
    speakBtn.className = "stage-chip";
    speakBtn.textContent = "Speak";
    speakBtn.addEventListener("click", (): void => {
        director.setSpeaking(!director.isSpeaking);
    });
    visemeRow.appendChild(speakBtn);
    const visemes: { id: XiaoLiuViseme | undefined; label: string }[] = [
        { id: undefined, label: "Auto" },
        { id: "a", label: "A" },
        { id: "o", label: "O" },
        { id: "e", label: "E" },
        { id: "i", label: "I" },
        { id: "u", label: "U" },
        { id: "m", label: "M" },
    ];
    for (const v of visemes) {
        const btn = document.createElement("button");
        btn.className = "stage-chip";
        btn.textContent = v.label;
        btn.addEventListener("click", (): void => {
            director.setViseme(v.id);
        });
        visemeRow.appendChild(btn);
    }

    root.appendChild(actionRow1);
    root.appendChild(actionRow2);
    root.appendChild(actionRow3);
    root.appendChild(keynoteRow);
    root.appendChild(keynoteRow2);
    root.appendChild(concertRow);
    root.appendChild(exprRow);
    root.appendChild(visemeRow);
    document.body.appendChild(root);

    const sync = (): void => {
        for (const [id, btn] of actionButtons.entries()) {
            if (director.currentAction === id) {
                btn.classList.add("active");
            } else {
                btn.classList.remove("active");
            }
        }
        for (const [id, btn] of exprButtons.entries()) {
            if (director.currentExpression === id) {
                btn.classList.add("active");
            } else {
                btn.classList.remove("active");
            }
        }
        if (director.isSpeaking) {
            speakBtn.classList.add("active");
        } else {
            speakBtn.classList.remove("active");
        }
    };
    sync();
    return { sync };
}
