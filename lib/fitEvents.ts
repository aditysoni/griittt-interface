// The fitness plan changed (started, a workout done, stopped). Home and the plan
// screen listen so they refresh without reloading on every tab switch.
type Listener = () => void;
const listeners = new Set<Listener>();

export const fitEvents = {
  emit: () => listeners.forEach(l => l()),
  on: (l: Listener) => { listeners.add(l); return () => { listeners.delete(l); }; },
};
