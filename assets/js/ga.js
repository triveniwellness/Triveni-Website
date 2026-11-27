// Google Analytics 4 (G-4M14M047PH).
// Kept in a file (not inline) so the site's Content-Security-Policy can stay strict.
// Only reports from the live domain, so local testing doesn't pollute the stats.
window.dataLayer = window.dataLayer || [];
function gtag() {
  dataLayer.push(arguments);
}
if (/(^|\.)triveniwellness\.com$/.test(location.hostname)) {
  gtag("js", new Date());
  gtag("config", "G-4M14M047PH");
}
