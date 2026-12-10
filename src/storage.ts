// What the game keeps on the device between sessions. There are no accounts:
// the player's key, name and record against the computer live here and nowhere
// else, along with the phone's copy of what the game server keeps.

export const store = {
  get(key: string, fallback = ''): string {
    try {
      return localStorage.getItem(`ludo.${key}`) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(`ludo.${key}`, value);
    } catch {
      /* storage unavailable */
    }
  },
};

/** Read a value kept as JSON. Anything missing or unreadable comes back as null. */
export function load(key: string): unknown {
  try {
    return JSON.parse(store.get(key, 'null'));
  } catch {
    return null;
  }
}

export const save = (key: string, value: unknown): void => store.set(key, JSON.stringify(value));
