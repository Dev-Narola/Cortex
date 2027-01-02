/** The rules of Docs/frontend/design-system.md that a program can check. */

import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

const WEB = process.cwd()
const UI = path.resolve(WEB, "../../packages/ui/src")

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((f) => f.isFile() && /(?<!\.test)\.tsx?$/.test(f.name))
    .map((f) => path.join(f.parentPath, f.name))
}

const FILES = [
  ...["app", "components", "hooks", "lib"].flatMap((d) => sources(path.join(WEB, d))),
  ...sources(UI),
]

/** Lines of code (not comments) that match, as `file:line`. */
function uses(pattern: RegExp, except: string[] = []): string[] {
  return FILES.filter((f) => !except.some((e) => f.endsWith(path.normalize(e)))).flatMap((f) =>
    readFileSync(f, "utf8")
      .split("\n")
      .flatMap((line, i) =>
        pattern.test(line) && !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line)
          ? [`${path.relative(WEB, f)}:${i + 1}`]
          : [],
      ),
  )
}

const css = readFileSync(path.join(UI, "styles/tokens.css"), "utf8")
const light = css.slice(css.indexOf(":root"), css.indexOf(".dark"))
const dark = css.slice(css.indexOf(".dark"))

function token(name: string, theme: string): string {
  const find = (part: string) => part.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`))?.[1]
  const value = find(theme) ?? find(light)
  if (!value) throw new Error(`no colour --${name}`)
  return value
}

function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r = 0, g = 0, bl = 0] = [1, 3, 5].map((i) => {
      const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** The colour that you see when a token such as `--glass: rgba(…)` lies over `below`. */
function over(name: string, below: string, theme: string): string {
  const parts = theme.match(new RegExp(`--${name}:\\s*rgba\\((.+?)\\)`))?.[1]?.split(",")
  if (!parts) throw new Error(`no transparent colour --${name}`)
  const alpha = Number(parts[3])
  return [1, 3, 5].reduce((hex, at, i) => {
    const under = Number.parseInt(below.slice(at, at + 2), 16)
    const mixed = Math.round(Number(parts[i]) * alpha + under * (1 - alpha))
    return hex + mixed.toString(16).padStart(2, "0")
  }, "#")
}

const AURORA = ["aurora-1", "aurora-2", "aurora-3", "aurora-4"]

describe.each([
  ["light", light],
  ["dark", dark],
])("contrast in the %s theme", (_name, theme) => {
  it.each([
    ...[
      "foreground",
      "muted-foreground",
      "faint",
      "brand-ink",
      "success",
      "warning",
      "error",
    ].flatMap((text) => [
      [text, "background"],
      [text, "background-2"],
    ]),
    ["foreground", "popover"],
    ["foreground", "mark-soft"],
    ["muted-foreground", "mark-soft"],
    ["brand-ink", "brand-soft"],
    ["foreground", "brand-soft"],
    ["mark-foreground", "mark"],
    ["primary-foreground", "primary"],
    ["primary-foreground", "primary-hover"],
    ["destructive-foreground", "destructive"],
  ])("%s on %s is at least 4.5", (text = "", surface = "") => {
    expect(contrast(token(text, theme), token(surface, theme))).toBeGreaterThanOrEqual(4.5)
  })

  it.each(["foreground", "muted-foreground", "faint", "brand-ink", "error"])(
    "%s is at least 4.5 on the moving light, and on glass above it",
    (text) => {
      for (const spot of AURORA.map((name) => token(name, theme))) {
        const glass = over("glass", spot, theme)
        for (const surface of [spot, glass, over("glass-strong", glass, theme)])
          expect(contrast(token(text, theme), surface)).toBeGreaterThanOrEqual(4.5)
      }
    },
  )

  it("the edge of a field and the focus ring are at least 3", () => {
    for (const line of ["input", "ring"]) {
      expect(contrast(token(line, theme), token("background", theme))).toBeGreaterThanOrEqual(3)
    }
  })
})

describe("gradient cards", () => {
  it.each(["green", "orange", "rose"])(
    "%s: ink on the light parts, large white in the middle",
    (t) => {
      const on = (text: string, part: string) =>
        contrast(token(`aura-${text}`, light), token(`aura-${t}-${part}`, light))
      expect(on("ink", "edge")).toBeGreaterThanOrEqual(4.5)
      expect(on("ink", "glow")).toBeGreaterThanOrEqual(4.5)
      // 3:1 is enough for the large numbers and drawings only; small words get a light ground.
      expect(on("paper", "core")).toBeGreaterThanOrEqual(3)
    },
  )
})

describe("components", () => {
  it("use no raw colour", () => {
    // The browser wants a literal value for its own bar.
    expect(uses(/#[0-9a-f]{6}\b|\b(rgb|hsl|oklch)a?\(/i, ["app/layout.tsx"])).toEqual([])
  })

  it("use no colour outside the tokens", () => {
    const palette =
      "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|ember|volt|ink|cloud|mist|spark"
    expect(
      uses(
        new RegExp(`\\b(bg|text|border|ring|fill|stroke|from|via|to|shadow)-(${palette})(-|\\b)`),
      ),
    ).toEqual([])
  })

  it("take gradients, glow and glass from effects.css, not from classes of their own", () => {
    // `backdrop-blur-sm` is the page behind an open dialog.
    expect(uses(/bg-gradient|bg-clip-text|backdrop-blur-(?!sm\b)|\bblur-(\d?xl|lg|\[)/)).toEqual([])
  })

  it("use no text smaller than 12 px, except in a source mark", () => {
    expect(uses(/text-\[(\d|1[01])(\.\d+)?px\]/)).toEqual([])
  })

  it("keep the keyboard order of the page: no positive tabIndex", () => {
    expect(uses(/tabIndex=\{[1-9]/)).toEqual([])
  })

  it("stop all movement for people who ask for less, and offer a way past the navigation", () => {
    const motion = readFileSync(path.join(UI, "styles/motion.css"), "utf8")
    expect(motion).toMatch(/prefers-reduced-motion: reduce[\s\S]*animation-duration: 0\.01ms/)
    expect(readFileSync(path.join(WEB, "app/layout.tsx"), "utf8")).toMatch(/href="#main"/)
  })
})
