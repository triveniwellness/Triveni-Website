// Safety net: if the admin script fails to start (old cached file, network or code error),
// show what happened instead of an endless spinner.
(function () {
  var errors = [];
  window.addEventListener(
    "error",
    function (e) {
      errors.push(
        (e && (e.message || (e.error && e.error.message))) || "Script error",
      );
    },
    true,
  );
  window.addEventListener("unhandledrejection", function (e) {
    errors.push(
      String((e && e.reason && (e.reason.message || e.reason)) || "Error"),
    );
  });
  setTimeout(function () {
    var root = document.getElementById("root");
    if (!root || !root.querySelector(".gate .spinner")) return; // started fine
    var box = document.createElement("div");
    box.className = "gate";
    box.innerHTML =
      '<h1 class="center" style="font-size:26px">Admin panel could not start</h1>' +
      '<p class="muted small">Usually the browser is using an old copy of a file. Press <b>Ctrl + Shift + R</b>, or open this page in an incognito window.</p>' +
      '<p class="muted small">Still stuck? Press <b>F12</b>, open <b>Console</b>, and send a screenshot of the red lines.</p>' +
      '<pre class="small" style="white-space:pre-wrap;background:#f6f1e8;border-radius:10px;padding:10px;color:#b04a3a"></pre>' +
      '<button class="btn btn-primary btn-block" type="button">Reload</button>';
    box.querySelector("pre").textContent = errors.length
      ? errors.slice(-3).join("\n")
      : "No error message was reported (the connection may be slow or blocked).";
    box.querySelector("button").onclick = function () {
      location.reload();
    };
    root.innerHTML = "";
    root.appendChild(box);
  }, 12000);
})();
