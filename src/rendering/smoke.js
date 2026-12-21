// The smoke page exercises the actual game rather than a second implementation.
import "../main.js";

const game = window.koulesGame;
const result = document.createElement("p");
result.id = "smoke-result";
result.style.cssText = "position:fixed;bottom:0;left:0;right:0;margin:0;padding:6px;background:#10232c;color:#c0edf1;font:11px monospace;text-align:center;z-index:20";
document.body.appendChild(result);
requestAnimationFrame(() => {
  const renderer = game.view?.renderer;
  const passed = Boolean(renderer?.isWebGLRenderer && renderer.info.render.calls > 0 && game.view.views.size === game.gameEngine.objects.length);
  result.textContent = passed ? "PASS · Three.js WebGL renderer · Arena meshes rendered · Shared game engine loaded" : "FAIL · Check the browser console for initialization errors";
  result.dataset.result = passed ? "pass" : "fail";
});
