import React from 'react';
import Svg, { G, Rect } from 'react-native-svg';
import { BG, GlyphArt, GlyphName, INK } from './glyphs';

/**
 * A kit glyph at icon size — the replacement for emoji icons, which render
 * differently on every phone.
 *
 * Two looks:
 *  - default: the glyph on a small dark rounded-square chip, exactly the kit's
 *    look (cream ink on near-black), so it reads on either app theme. Use it
 *    where an icon sits in its own bubble.
 *  - `inkColor` given: no chip, strokes redrawn in that colour. Use it inline
 *    next to text (pass theme.text / textSecondary) so it follows the theme.
 *
 * Glyph strokes are hard-coded to INK inside GlyphArt and react-native-svg
 * children ignore an inherited stroke, so recolouring rewrites the element
 * tree instead. Glyphs are pure drawings (no hooks), so calling GlyphArt as a
 * function to get that tree is safe.
 */
export function GlyphIcon({ name, color, size = 20, inkColor, bgColor }: {
  name: GlyphName;
  /** The accent fill, as everywhere in the kit. */
  color: string;
  size?: number;
  /** Stroke colour for chipless inline use. Omit for the dark chip. */
  inkColor?: string;
  /** Inline only: what the glyph sits on, for the few cut-out fills (e.g. the journal's pen). */
  bgColor?: string;
}) {
  const chip = !inkColor;
  // A 5-unit stroke in a 100 box is under 1pt at icon sizes; thicken it so small
  // icons keep the kit's chunky hand instead of going spidery.
  const weight = size <= 18 ? 1.6 : size <= 28 ? 1.35 : size <= 40 ? 1.15 : 1;
  const art = recolor(GlyphArt({ name, color }), {
    ink: inkColor ?? INK,
    bg: chip ? BG : bgColor ?? 'none',
    weight,
  });

  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {chip && <Rect x="0" y="0" width="100" height="100" rx="26" fill={BG} />}
      {chip && <Rect x="1.5" y="1.5" width="97" height="97" rx="25" fill="none" stroke={color} strokeOpacity={0.35} strokeWidth={3} />}
      {/* The chip needs breathing room around the glyph; inline it can fill the box. */}
      <G transform={chip ? 'translate(12 12) scale(0.76)' : 'translate(2 2) scale(0.96)'}>{art}</G>
    </Svg>
  );
}

type Recolor = { ink: string; bg: string; weight: number };

function recolor(node: React.ReactNode, o: Recolor): React.ReactNode {
  if (!React.isValidElement(node)) return node;
  const props = node.props as Record<string, any>;
  const next: Record<string, any> = {};
  if (props.stroke === INK) next.stroke = o.ink;
  if (props.fill === INK) next.fill = o.ink;
  if (props.fill === BG) next.fill = o.bg;
  if (props.strokeWidth != null && o.weight !== 1) next.strokeWidth = Number(props.strokeWidth) * o.weight;
  if (props.children != null) {
    next.children = React.Children.map(props.children, (c: React.ReactNode) => recolor(c, o));
  }
  return React.cloneElement(node, next);
}
