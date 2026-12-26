const panel = document.querySelector("dialog");
const fallback = panel.querySelector("a");
panel.querySelector("button").onclick = () => panel.close();
for (const link of document.querySelectorAll("[data-tool]")) {
  link.onclick = event => {
    if (!panel.showModal || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    for (const frame of panel.querySelectorAll("iframe")) frame.hidden = frame.src !== link.href;
    if (!panel.querySelector("iframe:not([hidden])")) {
      const frame = document.createElement("iframe");
      frame.src = link.href;
      frame.title = link.textContent.trim();
      panel.insertBefore(frame, fallback);
    }
    fallback.href = link.href;
    panel.showModal();
  };
}
