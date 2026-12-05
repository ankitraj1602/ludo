type Child = Node | string | null | undefined | false;

/**
 * Tiny element builder. Text children are always inserted as text nodes, so
 * names typed by other players can never inject markup.
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  ...kids: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value as EventListener);
    else if (key === 'class') el.className = String(value);
    else if (key === 'style') el.style.cssText = String(value);
    else if (key === 'value') (el as unknown as HTMLInputElement).value = String(value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const kid of kids) if (kid) el.append(kid);
  return el;
}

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
