/**
 * Display list: the one description of a page that every renderer draws
 * (SVG on screen and for vector export, canvas for PNG/PDF). Text positions
 * are resolved during layout with a single measurer, so outputs match.
 */
export type FontRole = "letter" | "display" | "body" | "mono";

export interface FontSpec {
  role: FontRole;
  size: number;
  weight: number;
  italic?: boolean;
  /** Letter spacing in px. */
  tracking?: number;
}

export type Item =
  | { t: "rect"; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; sw?: number; r?: number; opacity?: number }
  | { t: "path"; d: string; fill?: string; stroke?: string; sw?: number; opacity?: number; join?: "round" | "miter" }
  | {
      t: "image";
      href: string;
      alt: string;
      frame: { x: number; y: number; w: number; h: number };
      /** Destination rect of the full image after cover-fit + framing (may exceed the frame; clipped). */
      dest: { x: number; y: number; w: number; h: number };
    }
  | {
      t: "text";
      x: number;
      y: number;
      text: string;
      font: FontSpec;
      fill: string;
      anchor?: "start" | "middle" | "end";
      stroke?: string;
      sw?: number;
      rotate?: { deg: number; cx: number; cy: number };
      opacity?: number;
    };

export interface Issue {
  severity: "warn" | "error";
  pageKey: string;
  panelId?: string;
  message: string;
}

export interface RenderedPage {
  key: string;
  kind: "cover-front" | "credits" | "story" | "back-cover";
  number: number | null;
  title: string;
  /** Panel template used (story pages on print/web formats). */
  templateId: string | null;
  width: number;
  height: number;
  items: Item[];
  /** Panel frames in reading order, for editor overlays and hit-testing. */
  panels: { panelId: string; sceneId: string; order: number; rect: { x: number; y: number; w: number; h: number } }[];
  /** Placed balloons, for the lettering editor. */
  balloons: { panelId: string; line: number; box: { x: number; y: number; w: number; h: number }; tail: { x: number; y: number } | null }[];
  issues: Issue[];
}

export type Measurer = (text: string, font: FontSpec) => number;
