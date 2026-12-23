// A plan changed (created, edited, paused, levelled up…). Home listens so its habit
// list and plan card refresh without reloading on every tab switch.
type Listener = () => void;
const listeners = new Set<Listener>();

export const planEvents = {
  emit: () => listeners.forEach(l => l()),
  on: (l: Listener) => { listeners.add(l); return () => { listeners.delete(l); }; },
};
