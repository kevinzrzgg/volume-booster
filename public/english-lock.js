(function () {
  var OPENING = "Opening checkout…";
  var UNAVAILABLE = "Purchases are temporarily unavailable. You can stay here and try again later.";
  var CJK = /[\u4e00-\u9fff]/;
  function english() {
    if (document.documentElement && document.documentElement.lang !== "en") {
      document.documentElement.lang = "en";
    }
    var nodes = document.querySelectorAll("[data-shipsite-checkout-notice]");
    for (var i = 0; i < nodes.length; i++) {
      var text = nodes[i].textContent || "";
      if (!CJK.test(text)) continue;
      nodes[i].textContent = text.length > 40 ? UNAVAILABLE : OPENING;
    }
  }
  english();
  if (typeof MutationObserver === "function" && document.documentElement) {
    new MutationObserver(english).observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["lang"],
    });
  }
})();
