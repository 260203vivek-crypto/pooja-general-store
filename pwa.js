const installButton = document.getElementById("installButton");
let installPrompt;

function appIsInstalled() {
  return window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
}

if (installButton) {
  if (appIsInstalled()) {
    installButton.hidden = true;
  }

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
  });

  installButton.addEventListener("click", async () => {
    if (!installPrompt) {
      alert("Chrome ke ⋮ menu par tap karein, phir 'Install app' ya 'Add to Home screen' chunein.");
      return;
    }
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
  });

  window.addEventListener("appinstalled", () => {
    installButton.hidden = true;
    installPrompt = null;
  });
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(error => {
      console.error("App setup failed:", error);
    });
  });
}
