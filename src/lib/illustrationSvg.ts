/**
 * Client- & server-safe SVG sanitization and Data URI utilities for
 * AI-generated reading passage illustrations.
 */

const MAX_SVG_BYTES = 48_000;

/**
 * Strips any scriptable, interactive, or external-fetching constructs from an
 * SVG string and enforces a clean 16:9 vector viewBox so it can be safely
 * rendered inside an <img> data URI at any zoom level.
 */
export function sanitizeIllustrationSvg(rawSvg: unknown): string {
  if (typeof rawSvg !== "string") return "";

  let cleaned = rawSvg
    .trim()
    .replace(/^```(?:svg|xml|html)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const startIdx = cleaned.search(/<svg\b/i);
  const endIdx = cleaned.search(/<\/svg\s*>/i);
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return "";
  }
  cleaned = cleaned.slice(startIdx, endIdx + 6);

  // Strip dangerous / external-loading elements completely
  const blockedTagPairs = [
    "script",
    "foreignObject",
    "iframe",
    "object",
    "embed",
    "audio",
    "video",
    "canvas",
    "link",
    "meta",
    "style",
    "animate",
    "set",
  ];
  for (const tag of blockedTagPairs) {
    const pairRe = new RegExp(`<${tag}\\b[\\s\\S]*?<\\/${tag}\\s*>`, "gi");
    const selfRe = new RegExp(`<${tag}\\b[^>]*\\/?>`, "gi");
    cleaned = cleaned.replace(pairRe, "").replace(selfRe, "");
  }

  // Strip <image ...> tags so no external URLs or nested data blobs can load
  cleaned = cleaned.replace(/<image\b[^>]*\/?>(?:<\/image\s*>)?/gi, "");

  // Remove inline event handlers (onload, onclick, etc.)
  cleaned = cleaned.replace(
    /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
    ""
  );

  // Remove javascript:, vbscript:, data:text/html, and external http(s):// hrefs
  cleaned = cleaned.replace(
    /\s+(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript:|vbscript:|data:|https?:|\/\/)[^"]*"|'\s*(?:javascript:|vbscript:|data:|https?:|\/\/)[^']*')/gi,
    ""
  );

  // Strip external url(...) references inside style/fill/etc. (keep local url(#id))
  cleaned = cleaned.replace(
    /url\(\s*['"]?\s*(?:https?:|\/\/|javascript:|data:)[^)]*\)/gi,
    "none"
  );

  // Normalize opening <svg ...> tag attributes
  cleaned = cleaned.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
    let nextAttrs = attrs
      .replace(/\s+width\s*=\s*(?:"[^"]*"|'[^']*')/gi, "")
      .replace(/\s+height\s*=\s*(?:"[^"]*"|'[^']*')/gi, "");

    if (!/\bxmlns\s*=/i.test(nextAttrs)) {
      nextAttrs = ` xmlns="http://www.w3.org/2000/svg"${nextAttrs}`;
    }
    if (!/\bviewBox\s*=/i.test(nextAttrs)) {
      nextAttrs = `${nextAttrs} viewBox="0 0 960 540"`;
    }
    if (!/\bpreserveAspectRatio\s*=/i.test(nextAttrs)) {
      nextAttrs = `${nextAttrs} preserveAspectRatio="xMidYMid slice"`;
    }
    return `<svg${nextAttrs}>`;
  });

  // Verify there are actual drawable vector shapes inside
  const shapeMatches = cleaned.match(
    /<(?:path|rect|circle|ellipse|polygon|polyline|line)\b/gi
  );
  if (!shapeMatches || shapeMatches.length < 4) {
    return "";
  }

  if (cleaned.length > MAX_SVG_BYTES) {
    return "";
  }

  return cleaned;
}

/**
 * Encodes a sanitized SVG string into a safe UTF-8 Data URI for use in <img>.
 * Rendering SVG via <img> guarantees browsers never execute scripts inside the SVG.
 */
export function svgToDataUri(svg: string): string {
  const safe = sanitizeIllustrationSvg(svg);
  if (!safe) return "";
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safe)}`;
}
