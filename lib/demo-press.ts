/** Demo articles are plain paragraphs with optional [text](https://link). */
export type Piece = string | { text: string; href: string };
export const paragraphs = (body: string): Piece[][] => body.split(/\n{2,}/).map((p) => {
  const out: Piece[] = []; let last = 0;
  for (const m of p.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g)) { if (m.index > last) out.push(p.slice(last, m.index)); out.push({ text: m[1]!, href: m[2]! }); last = m.index + m[0].length; }
  if (last < p.length) out.push(p.slice(last)); return out;
});
