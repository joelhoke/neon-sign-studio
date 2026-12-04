import { pathD, transformPath, type NeonDocument } from './model';
export function download(data: Blob | string, name: string, type = 'application/json') {
  const blob = typeof data === 'string' ? new Blob([data], { type }) : data;
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
const escape = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
export function toSVG(doc: NeonDocument) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${doc.width} ${doc.height}" width="${doc.width}" height="${doc.height}"><title>${escape(doc.name)}</title>${doc.nodes
    .filter((n) => n.visible && n.kind !== 'reference')
    .map(
      (n) =>
        `<g id="${escape(n.name)}" fill="none" stroke="${n.style.color}" stroke-width="${n.style.diameter}" stroke-linecap="round" stroke-linejoin="round">${n.paths.map((p) => `<path d="${pathD(transformPath(p, n.transform))}"/>`).join('')}</g>`,
    )
    .join('')}</svg>`;
}
