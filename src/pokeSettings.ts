export const DEFAULT_POKE_TEXT = '戳了你一下';
export const POKE_TEXT_MAX = 60;

const POKE_TEXT_KEY = 'kuko.pokeText';

export function readPokeText(): string {
  try {
    return localStorage.getItem(POKE_TEXT_KEY) ?? '';
  } catch {
    return '';
  }
}

export function savePokeText(value: string): string {
  const next = Array.from(value).slice(0, POKE_TEXT_MAX).join('');
  try {
    localStorage.setItem(POKE_TEXT_KEY, next);
  } catch {
    // 本地存储不可用时忽略
  }
  return next;
}
