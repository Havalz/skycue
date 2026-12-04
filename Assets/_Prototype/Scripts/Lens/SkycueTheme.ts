// SKYCUE Lens theme (spec v1, section 3).
//
// The only place where Core design tokens (plain hex, cm, ms) become Lens values
// (vec4, Text sizes, seconds, textures). Scripts never write an inline color.
//
// Additive display: black is transparent. Things recede by lowering opacity or
// intensity, never by darkening toward black, and no dark color means "background".

import {
  AllColors,
  Intensity,
  Layout,
  Motion,
  TokenColorName,
  Typography,
  hexToRgb01,
} from "../Core/Tokens"

/** "heading" (UI polish): the console's scene name and card headlines, 0.9 deg, SemiBold. */
export type TextRole = "title" | "heading" | "body" | "label"

/**
 * Cap height / em of the UI font (Rethink Sans): OS/2 capHeight 700 / unitsPerEm 1000,
 * read from the font file. Re-measured at runtime by the ThemePreview dev test.
 */
export const FONT_CAP_TO_EM = 0.7

/** Line box / em of the UI font: hhea ascender 992 - descender -310, per 1000 units. */
export const FONT_LINE_BOX_EM = 1.302

/** World-space Text: em height in cm = Text.size / 43.886 (StudioLib, Text.size). */
const TEXT_SIZE_PER_EM_CM = 43.886

/**
 * Text.letterSpacing that adds Typography.wordmarkTracking (8 % of the em) per glyph.
 * Measured in the ThemePreview dev test: letterSpacing 1 adds 1.302 em per gap
 * (exactly the font's line box), so +8 % of the em is 0.08 / 1.302 = 0.0614.
 */
export const WORDMARK_LETTER_SPACING = 0.0614

/** Text.letterSpacing for the eyebrow's +12 % of the em (UI polish): 0.12 / 1.302. */
export const EYEBROW_LETTER_SPACING = Typography.eyebrowTracking / FONT_LINE_BOX_EM

/** Wordmark inner glow (WordmarkGlow shader parameters). */
export const WORDMARK_GLOW = {
  /**
   * Spread-normalized SDF reach inside the glyph (0 = edge, 0.5 = max). With the
   * default 0.12 em SDF spread, 0.15 keeps stroke centers in the `text` color and
   * puts the `cue` light on the inner rim only.
   */
  width: 0.15,
  /** How much the glow color replaces the fill at the glyph edge. */
  strength: 0.6,
} as const

const colorCache = new Map<string, vec4>()
let uiFont: Font | null = null

/** Token color with an opacity (alpha). On the additive display alpha reads as brightness. */
export function color(token: TokenColorName, opacity: number = 1): vec4 {
  const key = token + "@" + opacity
  const hit = colorCache.get(key)
  if (hit) {
    return hit
  }
  const {r, g, b} = hexToRgb01(AllColors[token])
  const value = new vec4(r, g, b, clamp01(opacity))
  colorCache.set(key, value)
  return value
}

/**
 * Token color scaled in intensity (rgb * k, alpha 1), for additive-blend light
 * such as glowing dots. Lowering k makes light recede; it never adds a dark color.
 */
export function light(token: TokenColorName, intensity: number = 1): vec4 {
  return lightInto(new vec4(0, 0, 0, 1), token, intensity)
}

const rgbCache = new Map<TokenColorName, {r: number; g: number; b: number}>()

/**
 * light() written into `out` (returned): for per-frame animation, so a pulse
 * or fade allocates nothing. The token's rgb is parsed once.
 */
export function lightInto(out: vec4, token: TokenColorName, intensity: number = 1): vec4 {
  let c = rgbCache.get(token)
  if (!c) {
    c = hexToRgb01(AllColors[token])
    rgbCache.set(token, c)
  }
  const k = clamp01(intensity)
  out.x = c.r * k
  out.y = c.g * k
  out.z = c.b * k
  out.w = 1
  return out
}

/** Text.size that gives the requested cap height in cm, in world space. */
export function textSizeForCap(capCm: number): number {
  return (capCm / FONT_CAP_TO_EM) * TEXT_SIZE_PER_EM_CM
}

/** Cap height of a role as a visual angle, degrees (Core tokens). */
export function capDeg(role: TextRole): number {
  switch (role) {
    case "title":
      return Typography.titleCapDeg
    case "heading":
      return Typography.headingCapDeg
    case "body":
      return Typography.bodyCapDeg
    default:
      return Typography.labelCapDeg
  }
}

/**
 * Cap height in cm that gives a role its visual angle at `distanceCm` from the
 * eye. Product UI passes its real distance from the start pose; review boards
 * use the review distance.
 */
export function capCm(role: TextRole, distanceCm: number = Typography.reviewDistanceCm): number {
  return distanceCm * Math.tan((capDeg(role) * Math.PI) / 180)
}

export function textSize(role: TextRole, distanceCm: number = Typography.reviewDistanceCm): number {
  return textSizeForCap(capCm(role, distanceCm))
}

/** SemiBold 600 for titles and headings, Medium 500 for everything else. Never below 500. */
export function fontWeight(role: TextRole): number {
  return role === "title" || role === "heading" ? Typography.weightTitle : Typography.weightBody
}

/**
 * The eyebrow (UI polish): caps at the label size, +12 % letter spacing, textMuted, Medium.
 * The caller sets the text in caps.
 */
export function styleEyebrowAt(text: Text, distanceCm: number): void {
  styleTextAt(text, "label", "textMuted", distanceCm)
  text.letterSpacing = EYEBROW_LETTER_SPACING
}

/**
 * Registers the UI font (Assets/_Prototype/Fonts/RethinkSans-Variable.ttf). The
 * font is wired as a scene @input on the calling component and handed over here,
 * because requireAsset resolves paths from the component script, not this module.
 */
export function useFont(font: Font): void {
  uiFont = font
}

/** The UI font. Throws if no component has called useFont() yet. */
export function loadFont(): Font {
  if (uiFont === null) {
    throw new Error("[SkycueTheme] No UI font: call useFont() with the Rethink Sans asset first")
  }
  return uiFont
}

/** Applies font, size, weight and color for a role, at the review distance. Numbers render tabular in this font. */
export function styleText(text: Text, role: TextRole, token: TokenColorName, opacity: number = 1): void {
  styleTextAt(text, role, token, Typography.reviewDistanceCm, opacity)
}

/** Same as styleText, sized for the text's real distance from the start pose (cm). */
export function styleTextAt(text: Text, role: TextRole, token: TokenColorName, distanceCm: number, opacity: number = 1): void {
  text.font = loadFont()
  text.size = textSize(role, distanceCm)
  text.weight = fontWeight(role)
  text.textFill.color = color(token, opacity)
}

/**
 * Styles the "SKYCUE" wordmark: title size, SemiBold, +8 % tracking, and the
 * WordmarkGlow custom material whose inner glow uses the `cue` token.
 */
export function styleWordmark(text: Text, glowMaterial: Material): void {
  styleText(text, "title", "text")
  text.letterSpacing = WORDMARK_LETTER_SPACING
  const pass = glowMaterial.mainPass as any
  pass.glowColor = color("cue")
  pass.glowWidth = WORDMARK_GLOW.width
  pass.glowStrength = WORDMARK_GLOW.strength
  text.customMaterial = glowMaterial
}

/** Motion tokens in seconds, for Lens timers and tweens. */
export const MotionS = {
  uiFade: Motion.uiFadeMs / 1000,
  uiScaleFrom: Motion.uiScaleFrom,
  uiStagger: Motion.uiStaggerMs / 1000,
  hoverLiftCm: Motion.hoverLiftCm,
  loadingPulseHz: Motion.loadingPulseHz,
  dronePowerOn: Motion.dronePowerOnMs / 1000,
  resolveRipple: Motion.resolveRippleMs / 1000,
  consoleDimDelay: Motion.consoleDimDelayMs / 1000,
  statusHold: Motion.statusHoldMs / 1000,
  conflictPulseHz: Motion.conflictPulseHz,
  twinkleAmplitude: Motion.twinkleAmplitude,
  twinkleHzMin: Motion.twinkleHzMin,
  twinkleHzMax: Motion.twinkleHzMax,
} as const

export const LayoutCm = Layout
export const Opacity = Intensity

/**
 * Draws an imported SVG (VectorComposite) into a new square render-target texture.
 * Custom icons are authored as single-color white SVGs and tinted from tokens by
 * the material that samples the returned texture.
 */
export async function renderVectorIcon(asset: VectorComposite, pixels: number): Promise<Texture> {
  await asset.ready()
  const texture = global.scene.createRenderTargetTexture()
  const provider = texture.control as RenderTargetProvider
  provider.useScreenResolution = false
  provider.resolution = new vec2(pixels, pixels)
  provider.clearColor = new vec4(0, 0, 0, 0)
  new VectorRenderer().render(texture, asset, null)
  return texture
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x
}
