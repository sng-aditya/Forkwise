export function playerInitials(name: string | null | undefined, color: 'w' | 'b'): string {
  const words = (name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return color.toUpperCase();
  return (words.length === 1 ? Array.from(words[0])[0] :
    Array.from(words[0])[0] + Array.from(words[words.length - 1])[0]).toLocaleUpperCase();
}
