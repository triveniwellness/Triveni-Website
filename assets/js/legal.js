// Legal pages: fill contact details from site-content.md and render header/footer
import { loadContent, applyContent } from "./content.js";
import { renderChrome } from "./site-chrome.js";
const C = await loadContent();
renderChrome(C, "../");
applyContent(C);
