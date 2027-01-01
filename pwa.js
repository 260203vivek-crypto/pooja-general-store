const installButton = document.getElementById("installButton");
let installPrompt;

const updateNotice = document.createElement("aside");
updateNotice.className = "app-update-notice";
updateNotice.setAttribute("role", "status");
updateNotice.hidden = true;
const updateMessage = document.createElement("span");
updateMessage.textContent = "App ka naya version available hai.";
const updateButton = document.createElement("button");
updateButton.type = "button";
updateButton.textContent = "Update karein";
updateNotice.append(updateMessage, updateButton);
document.body.append(updateNotice);

let waitingWorker = null;
let refreshing = false;
let hasController = Boolean(navigator.serviceWorker?.controller);

updateButton.addEventListener("click", () => {
  if (!waitingWorker) return;
  updateButton.disabled = true;
  updateButton.textContent = "Update ho raha hai...";
  waitingWorker.postMessage({ type: "SKIP_WAITING" });
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hasController) {
      hasController = true;
      return;
    }
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });
}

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
    navigator.serviceWorker.register("./sw.js").then(registration => {
      function showWaitingUpdate() {
        if (!registration.waiting || !navigator.serviceWorker.controller) return;
        waitingWorker = registration.waiting;
        updateButton.disabled = false;
        updateButton.textContent = "Update karein";
        updateNotice.hidden = false;
      }

      function watchInstallingWorker() {
        const worker = registration.installing;
        if (!worker) {
          showWaitingUpdate();
          return;
        }
        worker.addEventListener("statechange", () => {
          if (worker.state === "installed") showWaitingUpdate();
        });
      }

      registration.addEventListener("updatefound", watchInstallingWorker);
      showWaitingUpdate();

      const checkForUpdates = () => {
        registration.update().catch(error => {
          console.error("App update check failed:", error);
        });
      };
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") checkForUpdates();
      });
      setInterval(checkForUpdates, 60 * 60 * 1000);
    }).catch(error => {
      console.error("App setup failed:", error);
    });
  });
}
