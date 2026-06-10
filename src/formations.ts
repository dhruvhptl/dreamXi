import type { FormationConfig, FormationId, DraftSlot, Zone } from "./types";

// ── Formation definitions ─────────────────────────────────────────────────────

export const FORMATIONS: FormationConfig[] = [
  {
    id: "4-3-3",
    label: "4-3-3",
    slots: [
      { slotIndex: 0, label: "GK",  zone: "GK",    row: 0 },
      { slotIndex: 1, label: "LB",  zone: "DEF",   row: 1 },
      { slotIndex: 2, label: "CB",  zone: "DEF",   row: 1 },
      { slotIndex: 3, label: "CB",  zone: "DEF",   row: 1 },
      { slotIndex: 4, label: "RB",  zone: "DEF",   row: 1 },
      { slotIndex: 5, label: "CM",  zone: "MID",   row: 2 },
      { slotIndex: 6, label: "CM",  zone: "MID",   row: 2 },
      { slotIndex: 7, label: "CM",  zone: "MID",   row: 2 },
      { slotIndex: 8, label: "LW",  zone: "ATK",   row: 3 },
      { slotIndex: 9, label: "ST",  zone: "ATK",   row: 3 },
      { slotIndex: 10, label: "RW", zone: "ATK",   row: 3 },
    ],
  },
  {
    id: "4-1-2-1-2",
    label: "4-1-2-1-2",
    slots: [
      { slotIndex: 0, label: "GK",  zone: "GK",    row: 0 },
      { slotIndex: 1, label: "LB",  zone: "DEF",   row: 1 },
      { slotIndex: 2, label: "CB",  zone: "DEF",   row: 1 },
      { slotIndex: 3, label: "CB",  zone: "DEF",   row: 1 },
      { slotIndex: 4, label: "RB",  zone: "DEF",   row: 1 },
      { slotIndex: 5, label: "CDM", zone: "MID_D", row: 2 },
      { slotIndex: 6, label: "CM",  zone: "MID",   row: 3 },
      { slotIndex: 7, label: "CM",  zone: "MID",   row: 3 },
      { slotIndex: 8, label: "CAM", zone: "MID_A", row: 4 },
      { slotIndex: 9, label: "ST",  zone: "ATK",   row: 5 },
      { slotIndex: 10, label: "ST", zone: "ATK",   row: 5 },
    ],
  },
  {
    id: "4-3-2-1",
    label: "4-3-2-1",
    slots: [
      { slotIndex: 0, label: "GK",  zone: "GK",    row: 0 },
      { slotIndex: 1, label: "LB",  zone: "DEF",   row: 1 },
      { slotIndex: 2, label: "CB",  zone: "DEF",   row: 1 },
      { slotIndex: 3, label: "CB",  zone: "DEF",   row: 1 },
      { slotIndex: 4, label: "RB",  zone: "DEF",   row: 1 },
      { slotIndex: 5, label: "CM",  zone: "MID",   row: 2 },
      { slotIndex: 6, label: "CM",  zone: "MID",   row: 2 },
      { slotIndex: 7, label: "CM",  zone: "MID",   row: 2 },
      { slotIndex: 8, label: "SS",  zone: "MID_A", row: 3 },
      { slotIndex: 9, label: "SS",  zone: "MID_A", row: 3 },
      { slotIndex: 10, label: "ST", zone: "ATK",   row: 4 },
    ],
  },
  {
    id: "4-3-1-2",
    label: "4-3-1-2",
    slots: [
      { slotIndex: 0, label: "GK",  zone: "GK",    row: 0 },
      { slotIndex: 1, label: "LB",  zone: "DEF",   row: 1 },
      { slotIndex: 2, label: "CB",  zone: "DEF",   row: 1 },
      { slotIndex: 3, label: "CB",  zone: "DEF",   row: 1 },
      { slotIndex: 4, label: "RB",  zone: "DEF",   row: 1 },
      { slotIndex: 5, label: "CM",  zone: "MID",   row: 2 },
      { slotIndex: 6, label: "CM",  zone: "MID",   row: 2 },
      { slotIndex: 7, label: "CM",  zone: "MID",   row: 2 },
      { slotIndex: 8, label: "CAM", zone: "MID_A", row: 3 },
      { slotIndex: 9, label: "ST",  zone: "ATK",   row: 4 },
      { slotIndex: 10, label: "ST", zone: "ATK",   row: 4 },
    ],
  },
];

export function getFormation(id: FormationId): FormationConfig {
  return FORMATIONS.find((f) => f.id === id) ?? FORMATIONS[0];
}

// ── Remap algorithm ───────────────────────────────────────────────────────────
// Zone processing order — lower zones fill first so overflow flows upward
const ZONE_ORDER: Zone[] = ["GK", "DEF", "MID_D", "MID", "MID_A", "ATK"];

// Where overflow picks go when the target formation has fewer slots in a zone
const ZONE_OVERFLOW: Partial<Record<Zone, Zone>> = {
  MID_D: "MID",
  MID_A: "MID",
  ATK:   "MID_A",
};

/**
 * Remap current draft slots onto a new formation using zone matching.
 * - Picks in the same zone map in order (left-to-right within the zone).
 * - Overflow picks try the adjacent zone; if still no room, they are dropped.
 * - Picks that land in a different zone are marked pendingRemap = true.
 * - GK and all four DEF slots map cleanly across all four formations.
 */
export function remapSlots(
  currentSlots: DraftSlot[],
  targetFormation: FormationConfig
): DraftSlot[] {
  // Build empty result from target formation
  const result: DraftSlot[] = targetFormation.slots.map((s) => ({
    slotIndex: s.slotIndex,
    label: s.label,
    zone: s.zone,
    footballer: "",
    pendingRemap: false,
  }));

  for (const zone of ZONE_ORDER) {
    const sourcePicks = currentSlots.filter(
      (s) => s.zone === zone && s.footballer.trim() !== ""
    );
    if (sourcePicks.length === 0) continue;

    const targetSlots = result.filter((s) => s.zone === zone && s.footballer === "");
    const matchCount = Math.min(sourcePicks.length, targetSlots.length);

    for (let i = 0; i < matchCount; i++) {
      targetSlots[i].footballer = sourcePicks[i].footballer;
    }

    // Overflow: picks that didn't fit in this zone
    const overflowPicks = sourcePicks.slice(matchCount);
    if (overflowPicks.length === 0) continue;

    const overflowZone = ZONE_OVERFLOW[zone];
    const overflowTargets = overflowZone
      ? result.filter((s) => s.zone === overflowZone && s.footballer === "")
      : [];

    const overflowCount = Math.min(overflowPicks.length, overflowTargets.length);
    for (let i = 0; i < overflowCount; i++) {
      overflowTargets[i].footballer = overflowPicks[i].footballer;
      overflowTargets[i].pendingRemap = true;
    }
    // Any remaining overflow is silently dropped (cannot preserve across formations)
  }

  return result;
}
