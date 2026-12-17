// DEAD GROUND startup loader
// Load the stylesheet before importing the game module.
const stylesheet = document.createElement("link");
stylesheet.rel = "stylesheet";
stylesheet.href = new URL("./style.css", import.meta.url).href;

const stylesheetReady = new Promise((resolve, reject) => {
  stylesheet.onload = resolve;
  stylesheet.onerror = () => reject(new Error("Failed to load style.css"));
});
document.head.appendChild(stylesheet);

try {
  await stylesheetReady;
  await import("./script.js");
} catch (error) {
  console.error("DEAD GROUND failed to start:", error);
}
