/**
 * BUG-1664: sanitizes an uploaded SVG (signature / stamp) before it is drawn. Allow-list of drawing
 * elements and attributes; scripts, event handlers, foreignObject, external references (href / url()
 * to anything but a local #id or an embedded PNG/JPEG data URL), <style> with @import and DOCTYPE /
 * entity tricks are dropped. The result is only ever drawn through an <img> (no scripts, no network
 * there either) and rasterized to PNG, so this is defence in depth.
 */
const ELEMENTS = new Set([
  "svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "tspan", "defs", "lineargradient", "radialgradient",
  "stop", "clippath", "mask", "pattern", "use", "symbol", "title", "desc", "image", "style",
]);
const ATTRS = new Set([
  "viewbox", "width", "height", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "d", "points", "fill", "fill-opacity", "fill-rule",
  "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-opacity", "stroke-dasharray", "stroke-miterlimit", "opacity", "transform",
  "id", "class", "offset", "stop-color", "stop-opacity", "gradientunits", "gradienttransform", "clip-path", "clip-rule", "mask", "font-family",
  "font-size", "font-weight", "font-style", "text-anchor", "dominant-baseline", "letter-spacing", "preserveaspectratio", "href", "xlink:href",
  "patternunits", "patterncontentunits", "clippathunits", "maskunits", "style", "xmlns", "xmlns:xlink", "version", "fx", "fy", "spreadmethod", "dx", "dy",
]);
const SAFE_HREF = /^(#[\w.-]+|data:image\/(png|jpeg);base64,[a-z0-9+/=\s]+)$/i;
const BAD_CSS = /@import|url\s*\(\s*(?!["']?#)|expression\s*\(|javascript:|behavior\s*:/i;

export function sanitizeSvg(src: string): string | null {
  if (src.length > 2_000_000 || /<!DOCTYPE|<!ENTITY/i.test(src)) return null;
  const doc = new DOMParser().parseFromString(src, "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== "svg" || doc.getElementsByTagName("parsererror").length) return null;
  const walk = (el: Element) => {
    for (const child of Array.from(el.children)) {
      if (!ELEMENTS.has(child.nodeName.toLowerCase())) {
        child.remove();
        continue;
      }
      walk(child);
    }
    for (const a of Array.from(el.attributes)) {
      const n = a.name.toLowerCase();
      const v = a.value.trim();
      if (!ATTRS.has(n) || n.startsWith("on")) el.removeAttribute(a.name);
      else if ((n === "href" || n === "xlink:href") && !SAFE_HREF.test(v)) el.removeAttribute(a.name);
      else if (BAD_CSS.test(v)) el.removeAttribute(a.name);
    }
    if (el.nodeName.toLowerCase() === "style" && BAD_CSS.test(el.textContent || "")) el.remove();
  };
  walk(root);
  for (const a of Array.from(root.attributes)) if (!ATTRS.has(a.name.toLowerCase()) || a.name.toLowerCase().startsWith("on")) root.removeAttribute(a.name);
  // give the image a size when it only has a viewBox (img needs one to rasterize)
  if (!root.getAttribute("width") || !root.getAttribute("height")) {
    const vb = (root.getAttribute("viewBox") || "").split(/[\s,]+/).map(Number);
    const w = vb.length === 4 && vb[2] > 0 ? vb[2] : 600;
    const h = vb.length === 4 && vb[3] > 0 ? vb[3] : 200;
    const k = 1200 / Math.max(w, h);
    root.setAttribute("width", String(Math.round(w * k)));
    root.setAttribute("height", String(Math.round(h * k)));
  }
  root.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  return new XMLSerializer().serializeToString(root);
}
