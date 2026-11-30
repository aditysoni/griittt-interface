// Carrot balance shown on the Bunny page.
// Hard-coded for now; swap this for a value from the server once carrots
// are tracked on the backend.
export const CARROT_BALANCE = 6;

export function carrotLabel(count: number): string {
  return `${count} ${count === 1 ? 'carrot' : 'carrots'}`;
}
