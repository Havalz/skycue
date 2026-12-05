// Client logos from untrusted SVG text (Logos feature, L1).
//
// Core module: engine-agnostic, no Lens APIs.
//
// A designer uploads a logo SVG to the Snap Cloud bucket "logos"; the Lens
// downloads it as text and hands it here. The text is untrusted, so the parser
// is a strict allowlist, not a general XML reader:
//
//   - at most LOGO_MAX_BYTES (64 KB, counted as UTF-8);
//   - an optional XML declaration and comments, then exactly one root <svg>;
//   - inside it only <path d="..."> elements, with the commands SvgPath.ts
//     supports (M L H V C S Q T Z, absolute and relative; no arcs);
//   - the root may carry a viewBox (four numbers, positive width and height);
//   - rejected, each with one short reason for the card ("Logo rejected ·
//     <reason>"): scripts and event handlers, images, text, transforms, any
//     external reference (href, url(...), processing instructions, DOCTYPE and
//     entities), any other element, malformed markup, too much detail, or a
//     path that draws nothing. Arcs (A) are rejected as "uses arcs".
//
// An accepted logo is normalized to the logo frame of the built-in SKYCUE
// mark (Shapes.ts): SVG y flipped to point up, centered on its bounding box,
// and scaled so the box's largest side is 1. Shapes then scales it to the
// scene's sizeM exactly as it does the mark, so a logo keeps its proportions
// and the viewBox never changes the drawing (it is only checked).
//
// The registry at the bottom holds the logos loaded this session by id (the
// file name in the bucket). The compiler looks a scene's logoId up there; a
// scene whose logo is not loaded draws the built-in mark and the compile log
// says so.

import {labelWidthCm} from "./LabelWidth"
import {type Polyline, parseSvgPath} from "./SvgPath"

/** Largest accepted file, bytes (UTF-8). */
export const LOGO_MAX_BYTES = 64 * 1024

/**
 * Most polyline vertices after flattening (curves at CURVE_STEPS each). A
 * formation is resampled from these on every build, in budgeted chunks in the
 * Lens, so the detail is capped: 8000 vertices is 250 curves.
 */
export const LOGO_MAX_POINTS = 8000

/** Short reasons, shown on the card after "Logo rejected · ". */
export const LogoReject = {
  tooLarge: "over 64 KB",
  notSvg: "not an SVG file",
  malformed: "bad markup",
  doctype: "has a DOCTYPE",
  script: "has a script",
  image: "has an image",
  text: "has text",
  transform: "has a transform",
  external: "external reference",
  element: (tag: string) => `has <${tag.length <= 10 ? tag : `${tag.slice(0, 9)}…`}>`,
  noPath: "no path",
  pathNoData: "path without data",
  arcs: "uses arcs",
  badPath: "bad path data",
  viewBox: "bad viewBox",
  tooComplex: "too much detail",
  empty: "draws nothing",
  /** Not a file check: the show with the logo failed to compile (never expected; Opening plays). */
  cannotFly: "cannot be flown",
} as const

/** The library's reason for a listed file whose download failed (not a parse check; see LogoLibrary). */
export const DOWNLOAD_FAILED = "download failed"

/**
 * One short label per rejection reason, for the Logos gallery tile only (the card keeps the full
 * reason). 19 reasons: the 17 fixed ones in LogoReject, "has <tag>" (any tag) and "download failed".
 */
const TILE_REASONS: {[reason: string]: string} = {
  [LogoReject.tooLarge]: "too large",
  [LogoReject.notSvg]: "not SVG",
  [LogoReject.malformed]: "markup",
  [LogoReject.doctype]: "doctype",
  [LogoReject.script]: "script",
  [LogoReject.image]: "image",
  [LogoReject.text]: "text",
  [LogoReject.transform]: "transform",
  [LogoReject.external]: "external",
  [LogoReject.noPath]: "no path",
  [LogoReject.pathNoData]: "no data",
  [LogoReject.arcs]: "arcs",
  [LogoReject.badPath]: "bad path",
  [LogoReject.viewBox]: "viewBox",
  [LogoReject.tooComplex]: "complex",
  [LogoReject.empty]: "empty",
  [LogoReject.cannotFly]: "can't fly",
  [DOWNLOAD_FAILED]: "download",
}

/** The tile label of "has <tag>" for any tag. */
export const TILE_REASON_ELEMENT = "tag"

/** The short label a Logos tile shows for a rejection reason; the reason itself when it is unknown. */
export function tileReason(reason: string): string {
  const known = TILE_REASONS[reason]
  if (known !== undefined) {
    return known
  }
  return /^has <.+>$/.test(reason) ? TILE_REASON_ELEMENT : reason
}

export interface SvgLogo {
  /** Subpaths in the logo frame: y up, centered, largest bounding-box side 1. */
  paths: Polyline[]
  /** The root viewBox [x, y, width, height], or null when the file has none. */
  viewBox: [number, number, number, number] | null
  pathElements: number
  /** Polyline vertices after flattening, over all subpaths. */
  points: number
  bytes: number
  /** Bounding box aspect, width / height, before normalization. */
  aspect: number
}

/** One shape for success and failure (this tsconfig does not narrow unions on `ok`). */
export interface SvgLogoResult {
  ok: boolean
  logo: SvgLogo | null
  /** Short reason when rejected ("" when accepted), from LogoReject. */
  reason: string
  /** Longer detail for the log (never shown on the card). */
  detail: string
}

function reject(reason: string, detail = ""): SvgLogoResult {
  return {ok: false, logo: null, reason, detail: detail || reason}
}

/** UTF-8 length of a string, without TextEncoder (not every runtime has it). */
export function utf8Bytes(s: string): number {
  let n = 0
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c < 0x80) {
      n += 1
    } else if (c < 0x800) {
      n += 2
    } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1)
      if (d >= 0xdc00 && d <= 0xdfff) {
        n += 4
        i++
      } else {
        n += 3
      }
    } else {
      n += 3
    }
  }
  return n
}

interface Tag {
  name: string
  attrs: Array<[string, string]>
  closing: boolean
  selfClosing: boolean
}

/** Elements that get their own reason instead of "unsupported <x>". */
const SCRIPT_TAGS = ["script", "handler", "listener"]
const IMAGE_TAGS = ["image", "feimage", "img", "picture", "video", "audio", "canvas"]
const TEXT_TAGS = ["text", "tspan", "textpath", "tref", "altglyph", "flowroot", "flowpara"]
const EXTERNAL_TAGS = ["use", "a", "foreignobject", "iframe", "link", "object", "embed", "style", "font-face-uri"]

/**
 * Parses untrusted SVG text into a logo in the logo frame, or a short reason.
 * Never throws.
 */
export function parseSvgLogo(text: unknown): SvgLogoResult {
  if (typeof text !== "string") {
    return reject(LogoReject.notSvg, "not text")
  }
  const bytes = utf8Bytes(text)
  if (bytes > LOGO_MAX_BYTES) {
    return reject(LogoReject.tooLarge, `${bytes} bytes, limit ${LOGO_MAX_BYTES}`)
  }
  try {
    return parseChecked(text, bytes)
  } catch (e) {
    return reject(LogoReject.malformed, `parser error: ${e instanceof Error ? e.message : String(e)}`)
  }
}

function parseChecked(src: string, bytes: number): SvgLogoResult {
  // A leading byte-order mark is allowed; nothing else may precede the markup.
  let i = src.charCodeAt(0) === 0xfeff ? 1 : 0
  let rootSeen = false
  let rootOpen = false
  let rootClosed = false
  let viewBox: [number, number, number, number] | null = null
  const dataList: string[] = []
  let openPath = false
  let firstNode = true

  while (i < src.length) {
    const lt = src.indexOf("<", i)
    const textRun = lt < 0 ? src.slice(i) : src.slice(i, lt)
    if (/\S/.test(textRun)) {
      // Character data: only whitespace is allowed anywhere (no text content, no entities).
      return reject(rootSeen ? LogoReject.text : LogoReject.notSvg, "character data outside tags")
    }
    if (lt < 0) {
      break
    }
    i = lt
    if (src.startsWith("<!--", i)) {
      const end = src.indexOf("-->", i + 4)
      if (end < 0) {
        return reject(LogoReject.malformed, "unterminated comment")
      }
      i = end + 3
      continue
    }
    if (src.startsWith("<?", i)) {
      const end = src.indexOf("?>", i + 2)
      if (end < 0) {
        return reject(LogoReject.malformed, "unterminated processing instruction")
      }
      const body = src.slice(i + 2, end)
      // Only the XML declaration, and only first. Anything else (xml-stylesheet) can reach outside.
      if (!firstNode || !/^xml(\s|$)/.test(body)) {
        return reject(LogoReject.external, `processing instruction <?${body.slice(0, 20)}`)
      }
      firstNode = false
      i = end + 2
      continue
    }
    firstNode = false
    if (src.startsWith("<!DOCTYPE", i) || src.startsWith("<!doctype", i) || src.startsWith("<!ENTITY", i)) {
      return reject(LogoReject.doctype)
    }
    if (src.startsWith("<![CDATA[", i)) {
      return reject(rootSeen ? LogoReject.text : LogoReject.notSvg, "CDATA section")
    }
    if (src.startsWith("<!", i)) {
      return reject(LogoReject.malformed, "markup declaration")
    }
    const parsed = readTag(src, i)
    if (!parsed) {
      return reject(LogoReject.malformed, `unreadable tag at character ${i}`)
    }
    const {tag, end} = parsed
    i = end
    const name = tag.name.toLowerCase()

    if (tag.closing) {
      if (name === "path" && openPath) {
        openPath = false
        continue
      }
      if (name === "svg" && rootOpen && !openPath) {
        rootOpen = false
        rootClosed = true
        continue
      }
      return reject(LogoReject.malformed, `unexpected </${tag.name}>`)
    }

    if (rootClosed) {
      return reject(LogoReject.malformed, `<${tag.name}> after </svg>`)
    }
    if (!rootSeen) {
      if (tag.name !== "svg") {
        return reject(LogoReject.notSvg, `root element <${tag.name}>`)
      }
      const bad = checkAttrs(tag)
      if (bad) {
        return bad
      }
      for (const [key, value] of tag.attrs) {
        if (key === "viewBox") {
          const nums = value.trim().split(/[\s,]+/).map(Number)
          if (nums.length !== 4 || !nums.every((n) => Number.isFinite(n)) || nums[2] <= 0 || nums[3] <= 0) {
            return reject(LogoReject.viewBox, `viewBox "${value.slice(0, 40)}"`)
          }
          viewBox = [nums[0], nums[1], nums[2], nums[3]]
        }
      }
      rootSeen = true
      rootOpen = !tag.selfClosing
      if (tag.selfClosing) {
        rootClosed = true
      }
      continue
    }
    if (openPath) {
      // Nothing may nest inside a path (not even an <animate>).
      return reject(elementReason(name), `<${tag.name}> inside <path>`)
    }
    if (tag.name !== "path") {
      return reject(elementReason(name), `<${tag.name}>`)
    }
    const bad = checkAttrs(tag)
    if (bad) {
      return bad
    }
    const d = tag.attrs.find(([k]) => k === "d")
    if (!d || d[1].trim().length === 0) {
      return reject(LogoReject.pathNoData)
    }
    dataList.push(d[1])
    openPath = !tag.selfClosing
  }

  if (!rootSeen) {
    return reject(LogoReject.notSvg, "no <svg> element")
  }
  if (rootOpen || openPath) {
    return reject(LogoReject.malformed, "unclosed element")
  }
  if (dataList.length === 0) {
    return reject(LogoReject.noPath)
  }

  // Path data, through the same parser as the built-in mark.
  const raw: Polyline[] = []
  let points = 0
  for (const d of dataList) {
    let line = ""
    const parsed = parseSvgPath(d.replace(/\s+/g, " ").trim(), (l) => (line = l))
    if (!parsed) {
      if (/draws nothing/.test(line)) {
        continue
      }
      // Arcs are the one SVG path command SvgPath.ts does not flatten; anything else unreadable is bad data.
      return reject(/unsupported command "[Aa]"/.test(line) ? LogoReject.arcs : LogoReject.badPath, line)
    }
    for (const p of parsed) {
      points += p.pts.length
      if (points > LOGO_MAX_POINTS) {
        return reject(LogoReject.tooComplex, `more than ${LOGO_MAX_POINTS} points after flattening`)
      }
      raw.push(p)
    }
  }
  if (raw.length === 0) {
    return reject(LogoReject.empty, "no drawn segment")
  }

  // Normalize to the logo frame: y up, centered on the bounding box, largest side 1.
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const p of raw) {
    for (const q of p.pts) {
      if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) {
        return reject(LogoReject.badPath, "a coordinate is not finite")
      }
      minX = Math.min(minX, q.x)
      maxX = Math.max(maxX, q.x)
      minY = Math.min(minY, q.y)
      maxY = Math.max(maxY, q.y)
    }
  }
  const w = maxX - minX
  const h = maxY - minY
  const side = Math.max(w, h)
  if (!(side > 0) || !Number.isFinite(side)) {
    return reject(LogoReject.empty, "zero-size drawing")
  }
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const paths: Polyline[] = raw.map((p) => ({
    pts: p.pts.map((q) => ({x: (q.x - cx) / side, y: -(q.y - cy) / side, z: 0})),
    closed: p.closed,
  }))
  return {
    ok: true,
    logo: {paths, viewBox, pathElements: dataList.length, points, bytes, aspect: h > 0 ? w / h : Infinity},
    reason: "",
    detail: "",
  }
}

function elementReason(name: string): string {
  if (SCRIPT_TAGS.includes(name)) {
    return LogoReject.script
  }
  if (IMAGE_TAGS.includes(name)) {
    return LogoReject.image
  }
  if (TEXT_TAGS.includes(name)) {
    return LogoReject.text
  }
  if (EXTERNAL_TAGS.includes(name)) {
    return LogoReject.external
  }
  return LogoReject.element(name)
}

/** Attribute checks shared by the root and every path. */
function checkAttrs(tag: Tag): SvgLogoResult | null {
  for (const [key, value] of tag.attrs) {
    const k = key.toLowerCase()
    if (k.startsWith("on")) {
      return reject(LogoReject.script, `event handler ${key}`)
    }
    if (k === "transform" || k === "patterntransform" || k === "gradienttransform") {
      return reject(LogoReject.transform, `${key} on <${tag.name}>`)
    }
    if (k === "href" || k.endsWith(":href") || k === "src" || k === "xml:base") {
      return reject(LogoReject.external, `${key} on <${tag.name}>`)
    }
    if (/url\s*\(|@import|javascript:|data:/i.test(value)) {
      return reject(LogoReject.external, `${key} value on <${tag.name}>`)
    }
    if (value.includes("&")) {
      // Character and entity references are never needed for path data or presentation values.
      return reject(LogoReject.malformed, `reference in ${key}`)
    }
  }
  return null
}

/**
 * Reads one start or end tag at src[at] === "<". Attribute values must be
 * quoted. Returns null on anything malformed.
 */
function readTag(src: string, at: number): {tag: Tag; end: number} | null {
  let i = at + 1
  let closing = false
  if (src[i] === "/") {
    closing = true
    i++
  }
  const nameMatch = /^[A-Za-z_][\w:.-]*/.exec(src.slice(i, i + 64))
  if (!nameMatch) {
    return null
  }
  const name = nameMatch[0]
  i += name.length
  const attrs: Array<[string, string]> = []
  const seen = new Set<string>()
  for (;;) {
    while (i < src.length && /\s/.test(src[i])) {
      i++
    }
    if (i >= src.length) {
      return null
    }
    if (src[i] === ">") {
      return {tag: {name, attrs, closing, selfClosing: false}, end: i + 1}
    }
    if (src[i] === "/" && src[i + 1] === ">") {
      if (closing) {
        return null
      }
      return {tag: {name, attrs, closing, selfClosing: true}, end: i + 2}
    }
    if (closing) {
      return null
    }
    const keyMatch = /^[A-Za-z_][\w:.-]*/.exec(src.slice(i, i + 64))
    if (!keyMatch) {
      return null
    }
    const key = keyMatch[0]
    i += key.length
    while (i < src.length && /\s/.test(src[i])) {
      i++
    }
    if (src[i] !== "=") {
      return null
    }
    i++
    while (i < src.length && /\s/.test(src[i])) {
      i++
    }
    const quote = src[i]
    if (quote !== '"' && quote !== "'") {
      return null
    }
    const close = src.indexOf(quote, i + 1)
    if (close < 0) {
      return null
    }
    const value = src.slice(i + 1, close)
    if (value.includes("<")) {
      return null
    }
    if (seen.has(key)) {
      return null
    }
    seen.add(key)
    attrs.push([key, value])
    i = close + 1
    if (i < src.length && !/[\s/>]/.test(src[i])) {
      return null
    }
  }
}

// ---------------------------------------------------------------- session registry

const registry = new Map<string, SvgLogo>()

/** Makes a parsed logo available to the compiler under `id` (the file name in the bucket). */
export function registerLogo(id: string, logo: SvgLogo): void {
  registry.set(id, logo)
}

/** The logo loaded under `id`, or null. */
export function registeredLogo(id: string): SvgLogo | null {
  return registry.get(id) ?? null
}

/** Tests only: forget every loaded logo. */
export function clearRegisteredLogos(): void {
  registry.clear()
}

/** A file name as a logo's name: no folder, no ".svg", no control characters ("logo" if nothing is left). */
export function logoBaseName(fileName: string): string {
  const base = fileName.replace(/^.*\//, "").replace(/\.svg$/i, "").replace(/[\u0000-\u001f\u007f]/g, "").trim()
  return base.length > 0 ? base : "logo"
}

/**
 * The longest start of a logo's name, with "…" when cut, such that
 * `make(name)` fits `widthCm` at a label cap height of `capCm` (measured with
 * LabelWidth, an upper bound). Text is never shrunk below the label size: the
 * name gives way instead (L1, "Logo · <name> · N drones" on the 19 cm status
 * row). At least one character is kept.
 */
export function fitLogoName(fileName: string, make: (name: string) => string, widthCm: number, capCm: number): string {
  const base = logoBaseName(fileName)
  if (labelWidthCm(make(base), capCm) <= widthCm) {
    return base
  }
  for (let n = base.length - 1; n >= 1; n--) {
    const cut = base.slice(0, n).replace(/[\s._-]+$/, "")
    if (cut.length === 0) {
      continue
    }
    const name = `${cut}…`
    if (labelWidthCm(make(name), capCm) <= widthCm) {
      return name
    }
  }
  return `${base.slice(0, 1)}…`
}
