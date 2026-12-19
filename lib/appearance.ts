import { refit } from "./measure";
import { getState, updateSettings, useStore } from "./store";
import { backgroundOf, FONT_LIST, fontStack, isLightColor } from "./style";
import type { Appearance } from "./types";

const prefersDark = () => matchMedia("(prefers-color-scheme: dark)");

const isDark = (theme: Appearance["theme"]) =>
  theme === "system" ? prefersDark().matches : theme === "dark";

/** Changes the theme. The canvas goes along, unless it has a colour of its own. */
export function setTheme(theme: Appearance["theme"]) {
  const { background } = getState().settings;
  const own = background !== "dark" && background !== "light";
  updateSettings({ theme, background: own ? background : isDark(theme) ? "dark" : "light" });
}

/** Puts the settings on the page, where the style sheet picks them up. */
function applyToPage() {
  const { settings, shownFont } = getState();
  const root = document.documentElement;
  const background = backgroundOf(settings.background);
  root.dataset.theme = isDark(settings.theme) ? "dark" : "light";
  root.dataset.density = settings.density;
  root.dataset.size = settings.fontSize;
  root.dataset.canvas = isLightColor(background) ? "light" : "dark";
  root.style.setProperty("--canvas-background", background);
  root.style.setProperty("--app-font", fontStack(shownFont));
  const bar = getComputedStyle(root).getPropertyValue("--color-bar").trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bar || background);
}

/** Switches fonts once the new one is there. Measuring with a missing font would be wrong. */
async function showFont(font: Appearance["font"]) {
  const { family } = FONT_LIST[font];
  if (family) {
    await Promise.all(
      [400, 500, 600].map((weight) => document.fonts.load(`${weight} 15px "${family}"`)),
    ).catch(() => {});
  }
  if (getState().settings.font === font) useStore.setState({ shownFont: font });
}

/** Keeps page and canvas in line with the settings. Resolves once everything looks right. */
export async function startAppearance() {
  applyToPage();
  await showFont(getState().settings.font);
  applyToPage();
  refit();

  useStore.subscribe((s, before) => {
    if (s.settings !== before.settings) {
      if (s.settings.font !== s.shownFont) void showFont(s.settings.font);
      applyToPage();
    }
    if (s.shownFont !== before.shownFont) applyToPage();
    if (s.shownFont !== before.shownFont || s.settings.fontSize !== before.settings.fontSize) refit();
  });
  prefersDark().addEventListener("change", () => {
    if (getState().settings.theme === "system") setTheme("system");
  });
}
