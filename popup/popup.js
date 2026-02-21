const showTimeEl = document.getElementById("showTime");
const showUIEl = document.getElementById("showUI");

// Load existing settings
browser.storage.local.get(
  {
    showTime: true,
    showUI: true
  },
  (settings) => {
    showTimeEl.checked = settings.showTime;
    showUIEl.checked = settings.showUI;
  }
);

// Save on change
showTimeEl.addEventListener("change", () => {
  browser.storage.local.set({ showTime: showTimeEl.checked });
});

showUIEl.addEventListener("change", () => {
  browser.storage.local.set({ showUI: showUIEl.checked });
});