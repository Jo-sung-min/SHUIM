import type { PavilionSeat } from "./bamboo-trail";

export const HIDEOUT_FIRE = { x: .76, z: .34 } as const;
export const HIDEOUT_SEAT_REACH = 2.5;
export const HIDEOUT_LEAN_BACK = .36;
const { atan2, hypot } = Math;

// Slot order, position and facing match BeachRoom.PAVILIONS. avatarY is the
// height of the compressed cushion at the hips, independent of the model pivot.
function pair(pavilionId: string, name: string, poses: [x: number, z: number, yaw: number, y: number][]) {
  const spotId = "seahideout-" + (pavilionId === "window" ? "window-bench" : pavilionId);
  const spot = { spotId, name, kind: "bench" } as const;
  const seats: PavilionSeat[] = poses.map(([x,z,yaw,avatarY], slot) => ({
    id: `${pavilionId}-seat-${slot}`, pavilionId, ...spot, slot,
    x, z, yaw, avatarY, baseY: 0, incline: 0,
  }));
  return { spot, seats };
}
const places = [
  pair("window", "창가", [[-3.5,-.87,0,.55], [-1.9,-.87,0,.55]]),
  pair("daybed", "왼쪽 침대", [[-5.1,1.2,atan2(-1,.18),.93], [-5.1,2.6,atan2(-1,.42),.80]]),
  pair("quilt", "안쪽 이불 더미", [[-2.05,5.03,0,.49], [-.48,5.03,0,.35]]),
  pair("hearth", "모닥불 옆", [[-.22,1.88,atan2(-.98,1.54),.36], [1.12,1.92,atan2(.36,1.58),.36]]),
];
export const HIDEOUT_SEATS = places.flatMap(place => place.seats);
export const HEARTH_CUSHIONS = HIDEOUT_SEATS.filter(seat => seat.pavilionId === "hearth");
const forSpot = (id: string | null | undefined) => places.find(p => p.spot.spotId === id)?.spot ?? null;
export const isHideoutSpot = (id: string | null | undefined) => forSpot(id) !== null;

export function claimedHideoutSeat(state: { pose?: string; spotId?: string | null; slot?: number | null }) {
  return state.pose === "sitting"
    ? HIDEOUT_SEATS.find(seat => seat.spotId === state.spotId && seat.slot === state.slot) ?? null : null;
}

export const hideoutSeats = {
  seats: HIDEOUT_SEATS, claimed: claimedHideoutSeat, forSpot,
  // Ranges overlap in a small room. Offer the nearest free seat first, then
  // show the occupied spot if there are no reachable vacancies.
  nearby(x: number, z: number, occupied?: ReadonlySet<PavilionSeat>) {
    let best = Infinity, id: string | undefined;
    for (const seat of HIDEOUT_SEATS) {
      const distance = hypot(x - seat.x, z - seat.z);
      if (distance > HIDEOUT_SEAT_REACH) continue;
      const score = distance + (occupied?.has(seat) ? HIDEOUT_SEAT_REACH + 1 : 0);
      if (score < best) { best = score; id = seat.spotId; }
    }
    return forSpot(id);
  },
};

// Overlapping strips keep the passage continuous around the blind corner. Extents include avatar clearance.
const approach = [
  [3.4, 8.6, 3.9, 5.6], [6.6, 8.6, 4, 8.2],
  [6.7, 15.4, 6.2, 8.2], [12.6, 15.4, -9.5, 8.2],
] as const;
// The window mattress, daybed and two stacks of bedding follow the room perimeter.
const floors = [
  [-4.45, 2.14, -.38, 4.7], [1.68, 3.6, 2.52, 5.0],
  [HIDEOUT_FIRE.x, 2.14, -1.45, -.3], ...approach,
] as const;

const obstacles = [
  { ...HIDEOUT_FIRE, radius: 1.02 },
  ...HEARTH_CUSHIONS.map(({ x, z }) => ({ x, z, radius: .57 })),
];

export function resolveHideoutWalk(x: number, z: number): [number, number] {
  let px = x, pz = z, best = Infinity;
  for (const [left, right, front, back] of floors) {
    const cx = Math.max(left, Math.min(right, x)), cz = Math.max(front, Math.min(back, z));
    const distance = (cx - x) ** 2 + (cz - z) ** 2;
    if (distance < best) { px = cx; pz = cz; best = distance; }
  }
  // Slide around the stone hearth and the two padded floor seats. At the
  // corner of the stove alcove the tangent must stay on the walkable mat.
  for (const { x: cx, z: cz, radius } of obstacles) {
    const dx = px - cx, dz = pz - cz, d = hypot(dx, dz);
    if (d >= radius) continue;
    px = cx + (d ? dx / d : 0) * radius;
    pz = cz + (d ? dz / d : 1) * radius;
    if (px < HIDEOUT_FIRE.x && pz < -.38) {
      pz = -.38;
      px = cx - Math.sqrt(radius ** 2 - (pz - cz) ** 2);
    }
  }
  return [px, pz];
}
// For seats against a wall, the third-person camera swings in an arc on
// the room side. The pair of floor cushions has an unrestricted orbit.
export function hideoutOrbit(seat: PavilionSeat, yaw: number) {
  if (seat.pavilionId === "hearth") return yaw;
  const center = seat.pavilionId === "daybed" ? Math.PI/2 : seat.pavilionId === "quilt" ? Math.PI : 0;
  const limit = seat.pavilionId === "daybed" ? 1.15 : seat.pavilionId === "quilt" ? 1.37 : 1.87;
  const offset = atan2(Math.sin(yaw-center), Math.cos(yaw-center));
  return center + Math.max(-limit, Math.min(limit, offset));
}
export function hideoutCeiling(x: number, z: number) {
  if (x >= 6.6 || z <= -3.35 || z >= 6.6) return null;
  return z < -1.72 ? 2.01 : 2.28;
}
export function hideoutCameraFree(x: number, y: number, z: number) {
  if (y <= .18 || y >= (hideoutCeiling(x, z) ?? Infinity) - .14) return false;
  if (approach.some(([l,r,f,b]) => x >= l-.12 && x <= r+.12 && z >= f-.12 && z <= b+.12)) return true;
  if (x < -5.48 || x > 3.68 || z > 5.56 || z < -2.37) return false;
  if (z < -1.72 && (x < -4.12 || x > -1.24)) return false;
  if (y < 1.36 && hypot(x - HIDEOUT_FIRE.x, z - HIDEOUT_FIRE.z) < .76) return false;
  if (hypot(x + 5.09, z - 3.88) < .31 && y > 1.52) return false;
  if (z > 4.7 && y < 1.07) return false;
  if (x < -4.45 || (x > 2.14 && z < 2.52)) return y > 1.35;
  return y > (z < -.38 ? .95 : .18);
}
