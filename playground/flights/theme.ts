import type cytoscape from "cytoscape";

export const INK = "#080e1f";
export const GOLD = "#ffe2a0";
const RED = "#ff4d5e";

const AIRPORT: cytoscape.StylesheetJson = [
  {
    selector: "node",
    style: {
      "background-color": "data(color)",
      label: "data(label)",
      "font-family": "ui-sans-serif, system-ui, sans-serif",
      "font-weight": 600,
      "text-valign": "top",
      "text-outline-color": INK,
      "text-outline-width": 2,
      "overlay-opacity": 0,
    },
  },
  {
    selector: "node[size]",
    style: {
      width: "data(size)",
      height: "data(size)",
      "background-opacity": 0.92,
      color: "#eaf0ff",
      "font-size": 9,
      "text-margin-y": -2,
      "min-zoomed-font-size": 7,
      "z-index": 2,
    },
  },
  {
    selector: "node.region",
    style: {
      shape: "round-rectangle",
      "corner-radius": "44px",
      "background-opacity": 0.07,
      "border-width": 1,
      "border-color": "data(color)",
      "border-opacity": 0.35,
      padding: "14px",
      color: "data(color)",
      "font-size": 14,
      "text-margin-y": -8,
      events: "no",
      "z-index": 0,
    },
  },
];

const MARKS: cytoscape.StylesheetJson = [
  { selector: "node.dim", style: { opacity: 0.18 } },
  { selector: "edge.dim", style: { "line-opacity": 0.03 } },
  { selector: "edge.lit", style: { "line-opacity": 0.75, width: 1.3, "z-index": 3 } },
  {
    selector: "node.lit",
    style: { "border-width": 1.5, "border-color": "#ffffff", "z-index": 6 },
  },
  {
    selector: "edge.way",
    style: { "line-color": GOLD, "line-opacity": 1, width: 3, "z-index": 5 },
  },
  {
    selector: "node.way",
    style: {
      "background-color": GOLD,
      "border-width": 3,
      "border-color": "#ffffff",
      "border-opacity": 0.9,
      label: "data(city)",
      "font-size": 13,
      "min-zoomed-font-size": 0,
      "text-margin-y": -5,
      "text-outline-width": 3,
      opacity: 1,
      "z-index": 9,
    },
  },
  { selector: "edge.closed", style: { "line-color": RED, "line-opacity": 0.1 } },
  {
    selector: "node.closed",
    style: {
      "background-color": INK,
      "border-width": 2.5,
      "border-color": RED,
      label: "data(city)",
      color: "#ff9aa3",
      "min-zoomed-font-size": 0,
      opacity: 1,
      "z-index": 8,
    },
  },
];

const edges = (style: cytoscape.Css.Edge): cytoscape.StylesheetJson => [
  {
    selector: "edge",
    style: {
      width: 0.8,
      "line-color": "data(color)",
      "line-opacity": 0.2,
      "overlay-opacity": 0,
      events: "no",
      "z-index": 1,
      ...style,
    },
  },
];

/** On the map, routes are arcs. */
export const ON_THE_MAP: cytoscape.StylesheetJson = [
  ...AIRPORT,
  ...edges({
    "curve-style": "unbundled-bezier",
    "control-point-distances": "data(bend)",
    "control-point-weights": 0.5,
  } as unknown as cytoscape.Css.Edge),
  { selector: "edge.wraps", style: { "line-opacity": 0.025 } },
  ...MARKS,
];

/** Anywhere else a straight line says as much, and thousands of them are drawn faster. */
export const ELSEWHERE: cytoscape.StylesheetJson = [
  ...AIRPORT,
  ...edges({ "curve-style": "straight" }),
  ...MARKS,
];
