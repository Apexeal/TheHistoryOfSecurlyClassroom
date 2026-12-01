const appSettings = {
  backend: localStorage.getItem("cherri_backend") || "Auto (JS + Server)",
  searchEngine: localStorage.getItem("cherri_searchEngine") || "DuckDuckGo",
  decoy: localStorage.getItem("decoy") || "None",
  theme: localStorage.getItem("cherri_theme") || "default",
};

const decoyPresets = {
  Google: {
    title: "Google",
    icon: "https://www.google.com/favicon.ico",
  },
  "Google Docs": {
    title: "Untitled document - Google Docs",
    icon: "https://ssl.gstatic.com/docs/documents/images/kix-favicon-2023q4.ico",
  },
  Youtube: {
    title: "YouTube",
    icon: "https://www.youtube.com/s/desktop/014dbbed/img/favicon_32x32.png",
  },
  "Google Drive": {
    title: "My Drive - Google Drive",
    icon: "https://ssl.gstatic.com/images/branding/product/1x/drive_2020q4_32dp.png",
  },
  "Khan Academy": {
    title: "Khan Academy | Free Online Courses",
    icon: "https://www.khanacademy.org/favicon.ico",
  },
  Canvas: {
    title: "Dashboard | Canvas",
    icon: "https://community.canvaslms.com/favicon.ico",
  },
  "Google Classroom": {
    title: "Classroom",
    icon: "https://ssl.gstatic.com/classroom/favicon.png",
  },
  "Delta Math": {
    title: "Delta Math - Assignment",
    icon: "https://www.google.com/s2/favicons?domain=deltamath.com&sz=256",
  },
  Microsoft: {
    title: "Microsoft 365",
    icon: "https://www.microsoft.com/favicon.ico",
  },
  Scratch: {
    title: "Scratch - Imagine, Program, Share",
    icon: "https://scratch.mit.edu/favicon.ico",
  },
  Schoology: {
    title: "Home | Schoology",
    icon: "https://asset-cdn.schoology.com/sites/all/themes/schoology_theme/favicon.ico",
  },
};

const allBackendOptions = ["Auto (JS + Server)", "JS Proxy (Client-Side)", "Server Proxy"];
const allSearchEngineOptions = ["DuckDuckGo", "Brave", "Qwant", "Google", "Bing", "Startpage"];
const allDecoyOptions = [
  "None",
  "Google",
  "Google Docs",
  "Youtube",
  "Google Drive",
  "Khan Academy",
  "Canvas",
  "Google Classroom",
  "Delta Math",
  "Microsoft",
  "Scratch",
  "Schoology",
];
const allThemeOptions = [
  "default",
  "void",
  "ocean",
  "forest",
  "ember",
  "dunes",
  "lavendar",
  "midnight",
  "coral",
  "golden",
  "lime",
  "magenta",
  "neon",
  "royal blue",
  "sea",
  "violet",
];

function closeAllSelectors() {
  document
    .querySelectorAll(".backend-show, .search-engine-show, .decoy-show, .theme-show")
    .forEach((el) =>
      el.classList.remove("backend-show", "search-engine-show", "decoy-show", "theme-show")
    );
  document
    .querySelectorAll(
      ".backend-arrow-active, .search-engine-arrow-active, .decoy-arrow-active, .theme-arrow-active"
    )
    .forEach((el) =>
      el.classList.remove(
        "backend-arrow-active",
        "search-engine-arrow-active",
        "decoy-arrow-active",
        "theme-arrow-active"
      )
    );
}

function createSelector(
  selectorType,
  selectedEl,
  optionsEl,
  allOptions,
  currentVal,
  storageKey,
  eventName,
  successMsg
) {
  if (!selectedEl || !optionsEl || selectedEl.dataset.bound === "true") return;
  selectedEl.dataset.bound = "true";
  const resolvedVal = allOptions.includes(currentVal) ? currentVal : allOptions[0];
  selectedEl.textContent = resolvedVal;

  selectedEl.addEventListener("click", (e) => {
    e.stopPropagation();
    const wasOpen = optionsEl.classList.contains(`${selectorType}-show`);
    closeAllSelectors();

    if (!wasOpen) {
      optionsEl.textContent = "";
      allOptions.forEach((optionText) => {
        if (optionText !== selectedEl.textContent) {
          const div = document.createElement("div");
          div.textContent = optionText;
          div.addEventListener("click", function (ev) {
            ev.stopPropagation();
            const val = this.textContent;
            selectedEl.textContent = val;

            appSettings[storageKey] = val;
            localStorage.setItem(storageKey, val);
            closeAllSelectors();
            if (eventName) {
              document.dispatchEvent(new CustomEvent(eventName, { detail: val }));
            }
            if (successMsg && typeof window.showToast === "function") {
              window.showToast("success", successMsg, "ri-checkbox-circle-line");
            }
          });
          optionsEl.appendChild(div);
        }
      });
      optionsEl.classList.add(`${selectorType}-show`);
      selectedEl.classList.add(`${selectorType}-arrow-active`);
    }
  });
}

function applyDecoy(s) {
  const selected = decoyPresets[s];
  const favicon = document.querySelector("link[rel*='icon']");

  if (!s || s === "None" || !selected) {
    document.title = "Cherri";
    if (favicon) favicon.href = "assets/img/fav.png";
    return;
  }
  document.title = selected.title;
  if (favicon) favicon.href = selected.icon;
}

window.initCherriDropdowns = function initCherriDropdowns() {
  createSelector(
    "search-engine",
    document.querySelector(".search-engine-selected"),
    document.querySelector(".search-engine-options"),
    allSearchEngineOptions,
    localStorage.getItem("cherri_searchEngine") || "DuckDuckGo",
    "cherri_searchEngine",
    null,
    "Updated search engine!"
  );

  createSelector(
    "decoy",
    document.querySelector(".decoy-selected"),
    document.querySelector(".decoy-options"),
    allDecoyOptions,
    localStorage.getItem("decoy") || "None",
    "decoy",
    "decoyUpdated",
    "Updated tab cloak!"
  );

  createSelector(
    "backend",
    document.querySelector(".backend-selected"),
    document.querySelector(".backend-options"),
    allBackendOptions,
    localStorage.getItem("cherri_backend") || "Auto (JS + Server)",
    "cherri_backend",
    "backendUpdated",
    "Updated proxy mode!"
  );

  createSelector(
    "theme",
    document.querySelector(".theme-selected"),
    document.querySelector(".theme-options"),
    allThemeOptions,
    localStorage.getItem("cherri_theme") || "default",
    "cherri_theme",
    "themeUpdated",
    "Updated theme!"
  );

  applyDecoy(localStorage.getItem("decoy"));
};

document.addEventListener("click", closeAllSelectors);
document.addEventListener("decoyUpdated", (e) => applyDecoy(e.detail));
document.addEventListener("themeUpdated", (e) => {
  const link = document.getElementById("css-theme-link");
  const theme = e.detail ?? "default";
  if (!link) return;
  link.href = theme !== "default" ? `assets/css/themes/${theme}.css` : "assets/css/colors.css";
});
