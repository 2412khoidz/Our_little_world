// Preserve the site's west bank, path, portals and elevation while expanding the pond inward.
export function expandForestFishingPond(map) {
  if (map.width !== 28 || map.height !== 40) return;
  const locate = (name) => map.layers.find((layer) => layer.name === name)?.data;
  const water = locate('Water');
  const ground = locate('Ground');
  const collision = locate('Collision');
  const vegetation = locate('Vegetation');
  const canopy = locate('Above Player');
  if (!water || !ground || !collision || !vegetation || !canopy || water[7 * 28 + 22] !== 12423) return;
  const elevation = locate('Elevation');
  const ramps = locate('ElevationTransitions');
  for (let y = 6; y <= 14; y++) {
    for (let x = 22; x <= 26; x++) {
      const at = y * map.width + x;
      const west = x === 22;
      const east = x === 26;
      water[at] = y === 6 ? (west ? 12423 : east ? 12425 : 12424)
        : y === 14 ? (west ? 12551 : east ? 12553 : 12552)
        : west ? 12487 : east ? 12489 : 12354 + (x + y) % 3;
      ground[at] = 12355;
      vegetation[at] = 0;
      canopy[at] = 0;
      collision[at] = 1;
      if (elevation) elevation[at] = 0;
      if (ramps) ramps[at] = 0;
    }
  }
  // This decal belonged to the old shore. The western bank stays dry.
  water[10 * 28 + 21] = 0;
}

export const forestAnglerSpawn = {
  id: 102, name: 'bac_loc', type: 'npc', x: 20 * 16, y: 8 * 16, width: 16, height: 16,
  properties: [
    { name: 'role', type: 'string', value: 'fishing_guide' },
    { name: 'labelVi', type: 'string', value: 'Bác Lộc' },
    { name: 'dialogueVi', type: 'string', value: 'Bác chỉ cháu cách đọc dòng nước và giữ sức khi ghìm cá.' },
  ],
};
