"use client";
// The controls of the FORUM page (docs/forum-seite-plan-2026-11-26.en.md, sections 4, 10 and 11): every input, choice,
// text area, box and button has a name a screen reader says and a tip that links into the help. The page's files use
// these and nothing else (tests/page.test.ts); the label sits beside its tip, never around it, so that it names the
// field and not the tip's button.
import { useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { HelpTip } from "../HelpTip.tsx";
import { TIPS, type TipId } from "../lib/tips.ts";
import type { Lang } from "../lib/theme.ts";

type Named = { label: string; tip: TipId; lang: Lang; /** the name is said, not shown (a field whose place says it) */ quiet?: boolean };

function Head({ id, label, tip, lang, quiet }: Named & { id: string }) {
	return (
		<span className={quiet ? "f__head f__head--quiet" : "f__head"}>
			<label htmlFor={id} className={quiet ? "sr" : "f__label"}>{label}</label>
			<HelpTip id={tip} lang={lang} label={label} />
		</span>
	);
}

/** A line of text, a number, a file. */
export function Field({ label, tip, lang, quiet, className, ...rest }: Named & InputHTMLAttributes<HTMLInputElement>) {
	const id = useId();
	return (
		<div className={"f" + (className ? ` ${className}` : "")}>
			<Head id={id} label={label} tip={tip} lang={lang} quiet={quiet} />
			<input id={id} {...rest} />
		</div>
	);
}

export function Area({ label, tip, lang, quiet, className, ...rest }: Named & TextareaHTMLAttributes<HTMLTextAreaElement>) {
	const id = useId();
	return (
		<div className={"f" + (className ? ` ${className}` : "")}>
			<Head id={id} label={label} tip={tip} lang={lang} quiet={quiet} />
			<textarea id={id} {...rest} />
		</div>
	);
}

export function Choice({ label, tip, lang, quiet, className, children, ...rest }: Named & SelectHTMLAttributes<HTMLSelectElement> & { children: ReactNode }) {
	const id = useId();
	return (
		<div className={"f" + (className ? ` ${className}` : "")}>
			<Head id={id} label={label} tip={tip} lang={lang} quiet={quiet} />
			<select id={id} {...rest}>{children}</select>
		</div>
	);
}

/** A box to tick, its name beside it. */
export function Tick({ label, tip, lang, className, ...rest }: Omit<Named, "quiet"> & Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
	const id = useId();
	return (
		<span className={"tick" + (className ? ` ${className}` : "")}>
			<input id={id} type="checkbox" {...rest} />
			<label htmlFor={id}>{label}</label>
			<HelpTip id={tip} lang={lang} label={label} />
		</span>
	);
}

/** A choice of a few as large buttons side by side (radio buttons): the group's name with its tip, each option its
 *  label and what it means below it. */
export function Options<V extends string>({ label, tip, lang, value, onChange, options, className }: Omit<Named, "quiet"> & { value: V; onChange: (v: V) => void; options: Array<{ value: V; label: string; detail?: ReactNode; disabled?: boolean }>; className?: string }) {
	const name = useId();
	return (
		<fieldset className={"opts" + (className ? ` ${className}` : "")}>
			<legend className="f__head"><span className="f__label">{label}</span><HelpTip id={tip} lang={lang} label={label} /></legend>
			<div className="opts__row">
				{options.map((o) => {
					const id = `${name}-${o.value}`;
					return (
						<label key={o.value} htmlFor={id} className={"opt" + (value === o.value ? " opt--on" : "") + (o.disabled ? " opt--off" : "")}>
							<input id={id} type="radio" name={name} value={o.value} checked={value === o.value} disabled={o.disabled} onChange={() => onChange(o.value)} />
							<span className="opt__label">{o.label}</span>
							{o.detail ? <span className="opt__detail">{o.detail}</span> : null}
						</label>
					);
				})}
			</div>
		</fieldset>
	);
}

/** A button: `kind` primary for the one action a place is for, danger for what takes something away. */
export function Act({ label, tip, lang, kind, className, children, ...rest }: Omit<Named, "quiet"> & ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "danger" }) {
	return (
		<span className="act">
			<button type="button" className={"b" + (kind ? ` b--${kind}` : "") + (className ? ` ${className}` : "")} aria-label={children ? label : undefined} {...rest}>{children ?? label}</button>
			<HelpTip id={tip} lang={lang} label={label} />
		</span>
	);
}

/** A grip that sets a width: dragged with the mouse (or a finger), or moved with the arrow keys (Home and End to the
 *  limits); a separator a screen reader names, with the tip's text as its title (a "?" does not fit in its few pixels). */
export function Grip({ label, tip, lang, value, min, max, onChange, className }: Omit<Named, "quiet"> & { value: number; min: number; max: number; onChange: (v: number) => void; className?: string }) {
	const clamp = (v: number) => Math.round(Math.min(max, Math.max(min, v)));
	return (
		<div role="separator" aria-orientation="vertical" aria-label={label} aria-valuenow={value} aria-valuemin={min} aria-valuemax={max}
			tabIndex={0} title={TIPS[tip].text[lang]} className={"grip" + (className ? ` ${className}` : "")}
			onPointerDown={(e) => {
				if (e.button !== 0) return;
				e.preventDefault();
				const el = e.currentTarget, from = e.clientX, start = value;
				el.setPointerCapture(e.pointerId);
				document.body.classList.add("grip-dragging");
				const move = (m: PointerEvent) => onChange(clamp(start + m.clientX - from));
				const end = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", end); el.removeEventListener("pointercancel", end); document.body.classList.remove("grip-dragging"); };
				el.addEventListener("pointermove", move);
				el.addEventListener("pointerup", end);
				el.addEventListener("pointercancel", end);
			}}
			onKeyDown={(e) => {
				const step = e.shiftKey ? 64 : 16;
				const next = e.key === "ArrowLeft" ? value - step : e.key === "ArrowRight" ? value + step : e.key === "Home" ? min : e.key === "End" ? max : null;
				if (next === null) return;
				e.preventDefault();
				onChange(clamp(next));
			}} />
	);
}
