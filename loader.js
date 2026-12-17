
const stylesheet = document.createElement('link');
stylesheet.rel = 'stylesheet';
stylesheet.href = new URL('./style.css', import.meta.url).href;

stylesheet.onload = async () => {
  try {
    await import('./script.js');
    console.log('[DEAD GROUND] Website loaded successfully.');
  } catch (error) {
    console.error('[DEAD GROUND] Failed to start script.js:', error);
  }
};

stylesheet.onerror = () => {
  console.error('[DEAD GROUND] Failed to load style.css.');
};

document.head.appendChild(stylesheet);
