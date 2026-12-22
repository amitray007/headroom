import type { Section } from "./sections.ts";

/** How a block is drawn: plain, picked out, the slab under the others, or an outline of one still to come. */
type Look = "plain" | "lit" | "base" | "ghost";

/** A box on the isometric floor: its near corner, its size on the floor, and its height. */
interface Block {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly look: Look;
}

const viewBox = { width: 92, height: 72 };
const cos30 = Math.cos(Math.PI / 6);
/** Where the floor's origin sits in the drawing. */
const origin = { across: 43, down: 34 };

/** Floor position and height to a point of the drawing; `x` runs down to the right and `y` down to the left. */
function project(x: number, y: number, z: number): string {
  const across = origin.across + (x - y) * cos30;
  const down = origin.down + (x + y) / 2 - z;
  return `${across.toFixed(1)},${down.toFixed(1)}`;
}

function Prism(props: { readonly block: Block }) {
  const { x, y, width, depth, height, look } = props.block;
  const right = x + width;
  const front = y + depth;
  const faces = {
    top: [
      project(x, y, height),
      project(right, y, height),
      project(right, front, height),
      project(x, front, height),
    ],
    left: [
      project(x, front, height),
      project(right, front, height),
      project(right, front, 0),
      project(x, front, 0),
    ],
    right: [
      project(right, y, height),
      project(right, front, height),
      project(right, front, 0),
      project(right, y, 0),
    ],
  };
  return (
    <g data-look={look}>
      {Object.entries(faces).map(([face, points]) => (
        <polygon key={face} data-face={face} points={points.join(" ")} />
      ))}
    </g>
  );
}

const slab = { height: 2.5, look: "base" } as const;

const column = (x: number, y: number, height: number, look: Look = "plain"): Block => ({
  x,
  y,
  width: 11,
  depth: 11,
  height,
  look,
});

/** Days of use as columns on a calendar, today picked out. Back to front: a nearer block covers a farther one. */
const dashboard: readonly Block[] = [
  { x: -17, y: -13, width: 59, depth: 43, ...slab },
  column(-12, -8, 12),
  column(7, -8, 22),
  column(26, -8, 9),
  column(-12, 14, 6),
  column(7, 14, 11),
  column(26, 14, 24, "lit"),
];

/** Room running down to now, then what is expected: less still, and full again at the reset. */
const forecast: readonly Block[] = [
  { x: -29, y: -2, width: 81, depth: 19, ...slab },
  column(-24, 2, 20),
  column(-9, 2, 15),
  column(6, 2, 10, "lit"),
  column(21, 2, 5, "ghost"),
  column(36, 2, 20, "ghost"),
];

/** Three plan sizes in a row: the one that fits picked out between a smaller and a larger one. */
const plans: readonly Block[] = [
  { x: -22, y: -4, width: 71, depth: 27, ...slab },
  { x: -16, y: 2, width: 15, depth: 15, height: 12, look: "plain" },
  { x: 6, y: 2, width: 15, depth: 15, height: 28, look: "lit" },
  { x: 28, y: 2, width: 15, depth: 15, height: 44, look: "ghost" },
];

const blocks: Readonly<Record<Section, readonly Block[]>> = { dashboard, forecast };

function Drawing(props: { readonly blocks: readonly Block[]; readonly className: string }) {
  return (
    <svg
      className={props.className}
      viewBox={`0 0 ${viewBox.width} ${viewBox.height}`}
      aria-hidden="true"
      focusable="false"
    >
      {props.blocks.map((block) => (
        <Prism key={`${block.x},${block.y}`} block={block} />
      ))}
    </svg>
  );
}

/** The small isometric drawing on a section's selector card. */
export function SectionArt(props: { readonly section: Section }) {
  return <Drawing blocks={blocks[props.section]} className="an-art an-tab-art" />;
}

/** The drawing in the middle of Plan Changes when it has no change to suggest. */
export function PlansArt() {
  return <Drawing blocks={plans} className="an-art" />;
}
