import type { GlyphName } from '../art/glyphs';
import type { PlanFamily } from '../../lib/api';

/** One glyph and accent per goal family, so a plan is recognisable at a glance. */
export const FAMILY_ART: Record<PlanFamily, { glyph: GlyphName; color: string }> = {
  hair:   { glyph: 'sparkle', color: '#E9B949' },
  skin:   { glyph: 'star',    color: '#F59E0B' },
  weight: { glyph: 'runner',  color: '#34C759' },
  sleep:  { glyph: 'moon',    color: '#8B5CF6' },
  gut:    { glyph: 'heart',   color: '#F97316' },
  focus:  { glyph: 'target',  color: '#06B6D4' },
  other:  { glyph: 'peak',    color: '#C6F432' },
};

export const artFor = (family: string | null | undefined) =>
  FAMILY_ART[(family as PlanFamily) ?? 'other'] ?? FAMILY_ART.other;
