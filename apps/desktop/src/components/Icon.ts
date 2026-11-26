import type { Html } from "@effect/ui/html";

export type IconData = ReadonlyArray<readonly [string, Readonly<Record<string, string | number>>]>;

const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

export const Icon = <M>(
  h: Html.H<M>,
  icon: IconData,
  options: {
    readonly class?: string;
    readonly size?: number;
    readonly strokeWidth?: number;
  } = {},
) => {
  const { size = 24, strokeWidth } = options;
  return h
    .el("svg")
    .attrs({
      xmlns: "http://www.w3.org/2000/svg",
      width: String(size),
      height: String(size),
      viewBox: "0 0 24 24",
      fill: "none",
      color: "currentColor",
      class: options.class,
      "stroke-width": strokeWidth === undefined ? undefined : String(strokeWidth),
      stroke: strokeWidth === undefined ? undefined : "currentColor",
    })
    .children(
      icon.map(([tag, { key: _key, ...attributes }]) =>
        h
          .el(tag)
          .attrs(
            Object.fromEntries(
              Object.entries(attributes).map(([name, value]) => [kebab(name), String(value)]),
            ),
          ),
      ),
    );
};
