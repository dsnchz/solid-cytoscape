import type cytoscape from "cytoscape";

export const INK = "#0b1226";
export const TRAFFIC = "255, 214, 138";
export const FAILURE = "255, 92, 92";

const SMOOTH = {
  "transition-property": "opacity, border-color, background-color, line-color, underlay-color",
  "transition-duration": 280,
} as const;

/** How far a failure has come, one class per call: it is seen to travel up to the customers. */
const WAVES: cytoscape.StylesheetJson = [1, 2, 3, 4, 5].map((hop) => ({
  selector: `.hop${hop}`,
  style: { "transition-delay": hop * 170 },
}));

export const STYLESHEET: cytoscape.StylesheetJson = [
  {
    selector: "node[icon]",
    style: {
      ...SMOOTH,
      width: 42,
      height: 42,
      label: "data(label)",
      color: "#c9d6f2",
      "font-family": "ui-sans-serif, system-ui, sans-serif",
      "font-size": 13,
      "font-weight": 500,
      "text-valign": "bottom",
      "text-margin-y": 7,
      "text-outline-color": INK,
      "text-outline-width": 3,
      "background-color": "#1a2747",
      "border-width": 1.5,
      "border-color": "#5f86d8",
      "background-image": "data(icon)",
      "background-width": "54%",
      "background-height": "54%",
      "overlay-opacity": 0,
      "underlay-color": "#5b8cff",
      "underlay-shape": "ellipse",
      "underlay-padding": "mapData(load, 0, 100, 0, 15)",
      "underlay-opacity": "mapData(load, 0, 100, 0, 0.42)",
      // The typings only know a number for the padding.
    } as unknown as cytoscape.Css.Node,
  },
  {
    selector: "node.team",
    style: {
      label: "data(label)",
      "font-family": "ui-sans-serif, system-ui, sans-serif",
      "text-outline-color": INK,
      "text-outline-width": 3,
      "overlay-opacity": 0,
      shape: "round-rectangle",
      "background-color": "#7ea2f5",
      "background-opacity": 0.045,
      "border-width": 1,
      "border-color": "#7ea2f5",
      "border-opacity": 0.16,
      padding: "22px",
      "text-valign": "top",
      "text-margin-y": -8,
      "font-size": 12,
      color: "#7f92bd",
      events: "no",
    },
  },
  {
    selector: "edge",
    style: {
      ...SMOOTH,
      width: 1.4,
      "line-color": "#3a4f84",
      "curve-style": "unbundled-bezier",
      // An S that leaves and arrives along the flow, however far apart the two are.
      "control-point-distances": (edge: cytoscape.EdgeSingular) => {
        const [from, to] = [edge.source().position(), edge.target().position()];
        const across =
          Math.abs(to.x - from.x) > Math.abs(to.y - from.y) ? to.y - from.y : from.x - to.x;
        return `${-across * 0.22} ${across * 0.22}`;
      },
      "control-point-weights": [0.28, 0.72],
      events: "no",
    } as unknown as cytoscape.Css.Edge,
  },
  {
    selector: "node.hit",
    style: {
      "border-color": "#f5a524",
      "background-color": "#40300f",
      "underlay-color": "#f5a524",
    },
  },
  { selector: "edge.hit", style: { "line-color": "#8a6526" } },
  ...WAVES,
  {
    selector: "node.down",
    style: {
      "border-color": "#ff5c5c",
      "border-width": 2.5,
      "background-color": "#5a1722",
      "underlay-color": "#ff5c5c",
      "transition-delay": 0,
    },
  },
  { selector: "edge.down", style: { "line-color": "#a13a45", "line-style": "dashed" } },
  { selector: ".dim", style: { opacity: 0.16 } },
  { selector: "edge.traced", style: { "line-color": "#9dbcff", width: 2.2 } },
];
