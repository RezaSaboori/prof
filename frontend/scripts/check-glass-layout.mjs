import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import postcss from "postcss";

const source = fileURLToPath(new URL("../src/", import.meta.url));
const geometryStyles = join(source, "styles", "containers.css");
const glassStyles = join(source, "styles", "glass.css");
const shells = new Set([".container", ".card_container", ".modal_container", ".grid_container"]);
const compensatedClips = new Set([
  ".container-scroll-frame > .container-scroll-viewport",
  ".container-scroll-frame > .container-scroll-viewport::-webkit-scrollbar-track",
  ".container-scroll-viewport > .container-scroll-stack",
  ".container-scroll-pad",
  ".modal_container > .container__body",
]);
const structuralProperty = /^(?:(?:padding|margin|gap|row-gap|column-gap|border-radius|(?:min-|max-)?(?:width|height|inline-size|block-size))(?:-|$)|--(?:spacing-|container-padding\b|container-radius\b|page-gutter))/;
const spacingProperty = /^(?:padding|margin|gap|row-gap|column-gap)(?:-|$)/;
const glassShadowTokens = new Set(["--glass-outer-shadow", "--glass-colored-shadow", "--glass-shadow-color"]);
const paintTokens = new Set([...glassShadowTokens, "--container-scroll-clearance"]);
const sharedClips = new Set([
  ".container__clip",
  ":where(.container-scroll-viewport)",
  ".container-scroll-viewport > .container-scroll-stack",
  ".modal_container > .container__body",
]);

function isGenericShell(selector) {
  if (shells.has(selector)) return true;
  const group = selector.match(/^:(?:is|where)\((.+)\)$/s);

  return group && group[1].split(",").every((member) => shells.has(member.trim()));
}

function clipsPaint(property, value) {
  if (/^overflow(?:-|$)/.test(property)) return /\b(?:clip|hidden|auto|scroll)\b/.test(value);
  if (property === "contain") return /\b(?:paint|content|strict)\b/.test(value);
  if (property === "content-visibility") return value !== "visible";

  return /^(?:-webkit-)?(?:clip-path|mask|mask-image)$/.test(property) && value !== "none";
}

const errors = [];
const stylesheets = [];

for (const entry of readdirSync(source, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !entry.name.endsWith(".css")) continue;
  const file = join(entry.parentPath, entry.name);
  stylesheets.push({ file, stylesheet: postcss.parse(readFileSync(file, "utf8"), { from: file }) });
}

function referencesPaint(value) {
  return [...value.matchAll(/var\(\s*(--[\w-]+)/g)].some(([, token]) => paintTokens.has(token));
}

// Follow custom-property aliases before checking where those values affect layout.
let previousSize;
do {
  previousSize = paintTokens.size;
  for (const { stylesheet } of stylesheets) {
    stylesheet.walkDecls(/^--/, ({ prop, value }) => {
      if (referencesPaint(value)) paintTokens.add(prop);
    });
  }
} while (paintTokens.size > previousSize);

function hasReason(node, flag) {
  const previous = node.prev();
  return previous?.type === "comment" && previous.text.startsWith(`${flag}: `) &&
    previous.text.slice(flag.length + 2).trim().length > 0;
}

for (const { file, stylesheet } of stylesheets) {

  stylesheet.walkDecls((declaration) => {
    const rule = declaration.parent;
    if (rule.type !== "rule") return;
    const location = `${relative(source, file)}:${declaration.source.start.line}`;
    const { prop, value } = declaration;

    if (glassShadowTokens.has(prop) && file !== glassStyles) {
      errors.push(`${location} Define glass shadows in glass.css and use the shared material here.`);
    }

    if (clipsPaint(prop, value)) {
      const ellipsis = /^overflow(?:-|$)/.test(prop) && value === "hidden" &&
        rule.nodes.some((node) => node.prop === "text-overflow" && node.value === "ellipsis");
      const decoration = rule.selectors.every((selector) => /::(?:before|after)$/.test(selector));
      const owned = file === geometryStyles && sharedClips.has(rule.selector);

      if (rule.selectors.some(isGenericShell)) {
        errors.push(`${location} Move clipping from the generic shell to the content that needs it.`);
      } else if (!owned && !ellipsis && !decoration && !hasReason(rule, "glass-layout-clip")) {
        errors.push(`${location} Remove the clip or document the layer that needs it with glass-layout-clip.`);
      }
    }

    if (structuralProperty.test(prop) && referencesPaint(value) &&
      !(file === geometryStyles && compensatedClips.has(rule.selector))) {
      errors.push(`${location} Keep paint tokens out of structural spacing and sizing.`);
    }

    if (spacingProperty.test(prop) && [...value.matchAll(/(-?(?:\d*\.)?\d+)px\b/g)]
      .some(([, length]) => Number(length) !== 0) && !hasReason(declaration, "glass-layout-spacing")) {
      errors.push(`${location} Use a spacing token or document the optical exception with glass-layout-spacing.`);
    }
  });
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log("Glass layout CSS checks passed.");
}
