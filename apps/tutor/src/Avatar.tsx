const COLORS = ['#1f5f86', '#7a4f9a', '#2e7d5b', '#a35a2a', '#9a3d5c', '#3d6b9a', '#6b7a2e', '#5a5a5a'];

/** Initial-letter avatar with a stable color per name (until pets have photos). */
export function Avatar({ name, large }: { name: string; large?: boolean }) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <span className={`avatar${large ? ' large' : ''}`} style={{ background: COLORS[h % COLORS.length] }} aria-hidden>
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
