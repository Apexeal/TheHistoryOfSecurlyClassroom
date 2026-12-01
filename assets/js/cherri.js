(function () {
  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, val] of Object.entries(attrs)) {
      if (val === undefined || val === null) continue;
      if (key === "className") {
        node.className = val;
      } else if (key === "text") {
        node.textContent = val;
      } else if (key === "dataset") {
        for (const [dk, dv] of Object.entries(val)) {
          node.dataset[dk] = dv;
        }
      } else if (key.startsWith("on") && typeof val === "function") {
        node.addEventListener(key.slice(2).toLowerCase(), val);
      } else {
        node.setAttribute(key, String(val));
      }
    }
    const list = Array.isArray(children) ? children : [children];
    for (const child of list) {
      if (child === null || child === undefined) continue;
      if (typeof child === "string" || typeof child === "number") {
        node.appendChild(document.createTextNode(String(child)));
      } else {
        node.appendChild(child);
      }
    }
    return node;
  }

  function makeDropdownCard(title, description, selectorPrefix, defaultText) {
    return el("div", { className: "settings-card" }, [
      el("h3", { text: title }),
      el("p", { text: description }),
      el("div", { className: `${selectorPrefix}-selector` }, [
        el("div", { className: `${selectorPrefix}-selected`, text: defaultText }),
        el("div", { className: `${selectorPrefix}-options` }),
      ]),
    ]);
  }

  function buildAppShell(root) {
    root.textContent = "";

    const particles = el("div", { id: "particles-js" });
    const bgGrid = el("div", { className: "bg-grid" });

    // Sidebar
    const activeThemeLabel = el("span", { id: "activeThemeLabel", text: "Theme: default" });
    const backLink = el("a", { href: "./" }, [
      el("i", { className: "ri-arrow-left-line" }),
      " Back to Wikeperida",
    ]);

    const browserDot = el("span", { id: "browserActiveDot", className: "nav-badge" });

    const navItems = [
      { id: "home", icon: "ri-home-5-line", label: "Home", active: true },
      { id: "browser", icon: "ri-compass-3-line", label: "Browser", badge: browserDot },
      { id: "games", icon: "ri-gamepad-line", label: "Games" },
      { id: "apps", icon: "ri-apps-2-line", label: "Apps" },
      { id: "partners", icon: "ri-team-line", label: "Partners" },
      { id: "settings", icon: "ri-settings-3-line", label: "Settings" },
    ];

    const sidebar = el("aside", { className: "sidebar" }, [
      el("div", { className: "brand" }, [
        el("img", { src: "assets/img/fav.png", alt: "Cherri logo" }),
        el("span", { className: "brand-name", text: "cherri" }),
      ]),
      ...navItems.map((item) =>
        el(
          "button",
          {
            type: "button",
            className: item.active ? "nav-btn active" : "nav-btn",
            dataset: { view: item.id },
          },
          [
            el("i", { className: item.icon }),
            el("span", { text: item.label }),
            item.badge || null,
          ]
        )
      ),
      el("div", { className: "sidebar-footer" }, [activeThemeLabel, backLink]),
    ]);

    // Home View
    const homeSearchInput = el("input", {
      id: "homeSearchInput",
      type: "text",
      placeholder: "Search the web or enter a URL (e.g. wikipedia.org)...",
      autocomplete: "off",
    });

    const homeView = el("section", { id: "view-home", className: "view active" }, [
      el("div", { className: "hero" }, [
        el("img", { className: "hero-logo", src: "assets/img/fav.png", alt: "Cherri" }),
        el("h1", { text: "cherri" }),
        el("div", { id: "splash", text: "loading..." }),
        el("form", { id: "homeSearchForm", className: "search-box" }, [
          homeSearchInput,
          el("button", { type: "submit", className: "search-btn" }, [
            el("i", { className: "ri-global-line" }),
            el("span", { text: "Browse" }),
          ]),
        ]),
        el("div", { className: "quick-stats" }, [
          el(
            "div",
            {
              className: "stat-pill",
              id: "pillWikipedia",
            },
            [el("i", { className: "ri-book-open-line" }), el("span", { text: "Wikipedia" })]
          ),
          el("div", { className: "stat-pill", id: "pillGames" }, [
            el("i", { className: "ri-gamepad-line" }),
            el("span", { id: "gamesCountPill", text: "Games" }),
          ]),
          el("div", { className: "stat-pill", id: "pillApps" }, [
            el("i", { className: "ri-apps-2-line" }),
            el("span", { id: "appsCountPill", text: "Apps" }),
          ]),
          el("div", { className: "stat-pill", id: "pillSettings" }, [
            el("i", { className: "ri-palette-line" }),
            el("span", { text: "Themes & Cloaks" }),
          ]),
        ]),
      ]),
    ]);

    // Browser View
    const browserBackBtn = el(
      "button",
      { id: "browserBackBtn", className: "browser-icon-btn", type: "button", title: "Back", disabled: true },
      [el("i", { className: "ri-arrow-left-line" })]
    );
    const browserFwdBtn = el(
      "button",
      { id: "browserFwdBtn", className: "browser-icon-btn", type: "button", title: "Forward", disabled: true },
      [el("i", { className: "ri-arrow-right-line" })]
    );
    const browserReloadBtn = el(
      "button",
      { id: "browserReloadBtn", className: "browser-icon-btn", type: "button", title: "Reload", disabled: true },
      [el("i", { className: "ri-refresh-line" })]
    );
    const browserUrlInput = el("input", {
      id: "browserUrlInput",
      type: "text",
      placeholder: "Enter URL or search...",
      autocomplete: "off",
    });
    const browserCloseBtn = el(
      "button",
      { id: "browserCloseBtn", className: "browser-icon-btn", type: "button", title: "Back to Home" },
      [el("i", { className: "ri-close-line" })]
    );

    const quickChips = [
      { label: "Wikipedia", url: "https://en.wikipedia.org" },
      { label: "DuckDuckGo", url: "https://lite.duckduckgo.com/lite/" },
      { label: "Hacker News", url: "https://news.ycombinator.com" },
      { label: "Example.com", url: "https://example.com" },
    ];

    const browserEmpty = el("div", { id: "browserEmpty", className: "browser-empty" }, [
      el("i", { className: "ri-compass-3-line" }),
      el("h3", { style: "margin:0;color:var(--bright-text);", text: "Cherri Web Proxy" }),
      el("p", {
        style: "margin:0;max-width:440px;opacity:0.8;",
        text: "Type any URL or search query above to load pages directly inside Cherri.",
      }),
      el(
        "div",
        { className: "browser-quick-chips" },
        quickChips.map((chip) =>
          el("button", {
            className: "browser-chip",
            type: "button",
            text: chip.label,
            dataset: { url: chip.url },
          })
        )
      ),
    ]);

    const proxyFrame = el("iframe", {
      id: "proxyFrame",
      title: "Cherri Proxied Browser",
      sandbox: "allow-scripts allow-forms allow-same-origin allow-popups allow-modals",
    });

    const browserView = el("section", { id: "view-browser", className: "view" }, [
      el("div", { className: "browser-toolbar" }, [
        browserBackBtn,
        browserFwdBtn,
        browserReloadBtn,
        el("form", { id: "browserUrlForm", className: "browser-url-form" }, [
          el("i", { className: "ri-lock-line" }),
          browserUrlInput,
          el("button", { type: "submit", className: "browser-go-btn", text: "Go" }),
        ]),
        browserCloseBtn,
      ]),
      el("div", { className: "browser-frame-wrap" }, [
        el("div", { id: "browserProgress", className: "browser-progress" }),
        browserEmpty,
        proxyFrame,
      ]),
    ]);

    // Games View
    const gamesView = el("section", { id: "view-games", className: "view" }, [
      el("div", { className: "section-header" }, [
        el("div", { className: "section-title" }, [
          el("h2", { text: "Games" }),
          el("p", { text: "Web games launched directly through Cherri" }),
        ]),
        el("input", {
          id: "gamesFilter",
          className: "filter-input",
          type: "search",
          placeholder: "Filter games...",
        }),
      ]),
      el("div", { id: "gamesGrid", className: "cards-grid" }),
    ]);

    // Apps View
    const appsView = el("section", { id: "view-apps", className: "view" }, [
      el("div", { className: "section-header" }, [
        el("div", { className: "section-title" }, [
          el("h2", { text: "Apps" }),
          el("p", { text: "Launch web apps directly inside the Cherri proxy browser" }),
        ]),
        el("input", {
          id: "appsFilter",
          className: "filter-input",
          type: "search",
          placeholder: "Filter apps...",
        }),
      ]),
      el("div", { id: "appsGrid", className: "cards-grid" }),
    ]);

    // Partners View
    const partnersView = el("section", { id: "view-partners", className: "view" }, [
      el("div", { className: "section-header" }, [
        el("div", { className: "section-title" }, [
          el("h2", { text: "Partners" }),
          el("p", { text: "Featured partner networks" }),
        ]),
      ]),
      el("div", { id: "partnersGrid", className: "cards-grid" }),
    ]);

    // Settings View
    const proxyServerCard = el("div", { className: "settings-card" }, [
      el("h3", { text: "Custom Server URL (Optional)" }),
      el("p", {
        text: "Auto mode uses server.js on Node and pure browser JavaScript on GitHub Pages. Optionally connect a separate Node server URL below:",
      }),
      el("form", { id: "proxyServerForm", className: "proxy-server-form" }, [
        el("input", {
          id: "proxyServerInput",
          type: "url",
          placeholder: "https://your-node-server.example",
        }),
        el("button", { type: "submit", text: "Save" }),
      ]),
    ]);

    const settingsView = el("section", { id: "view-settings", className: "view" }, [
      el("div", { className: "section-header" }, [
        el("div", { className: "section-title" }, [
          el("h2", { text: "Settings" }),
          el("p", { text: "Customize theme, search engine, tab cloaking, and JS proxy mode" }),
        ]),
      ]),
      el("div", { className: "settings-grid" }, [
        makeDropdownCard("Theme", "Switch color palettes across the entire interface.", "theme", "default"),
        makeDropdownCard("Search Engine", "Select the default search provider for the proxy bar.", "search-engine", "DuckDuckGo"),
        makeDropdownCard("Tab Cloak (Decoy)", "Mask the browser tab title and icon.", "decoy", "None"),
        makeDropdownCard("Proxy Mode", "Switch between Auto, pure browser JS Proxy, or Server Proxy.", "backend", "Auto (JS + Server)"),
        proxyServerCard,
      ]),
    ]);

    const mainArea = el("main", { id: "mainArea", className: "main" }, [
      homeView,
      browserView,
      gamesView,
      appsView,
      partnersView,
      settingsView,
    ]);

    const shell = el("div", { className: "shell" }, [sidebar, mainArea]);
    root.append(particles, bgGrid, shell);
  }

  function initCherri() {
    const root = document.getElementById("app");
    if (!root) return;

    buildAppShell(root);

    const proxyHistory = [];
    let proxyHistoryIdx = -1;
    let suppressNextPush = false;

    const proxyFrame = document.getElementById("proxyFrame");
    const browserUrlInput = document.getElementById("browserUrlInput");
    const browserEmpty = document.getElementById("browserEmpty");
    const browserProgress = document.getElementById("browserProgress");
    const browserBackBtn = document.getElementById("browserBackBtn");
    const browserFwdBtn = document.getElementById("browserFwdBtn");
    const browserReloadBtn = document.getElementById("browserReloadBtn");
    const browserActiveDot = document.getElementById("browserActiveDot");
    const mainArea = document.getElementById("mainArea");
    const proxyServerInput = document.getElementById("proxyServerInput");

    function switchView(viewName) {
      document.querySelectorAll(".nav-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.view === viewName);
      });
      document.querySelectorAll(".view").forEach((sec) => {
        sec.classList.toggle("active", sec.id === `view-${viewName}`);
      });
      mainArea.classList.toggle("browser-mode", viewName === "browser");
    }

    function updateBrowserNavButtons() {
      browserBackBtn.disabled = proxyHistoryIdx <= 0;
      browserFwdBtn.disabled = proxyHistoryIdx < 0 || proxyHistoryIdx >= proxyHistory.length - 1;
      browserReloadBtn.disabled = proxyHistoryIdx < 0;
    }

    function openInProxy(rawInput, fromHistory = false) {
      const targetUrl = window.CherriProxy.resolveInputToUrl(rawInput);
      if (!targetUrl) return;

      if (!fromHistory) {
        if (proxyHistoryIdx < proxyHistory.length - 1) {
          proxyHistory.splice(proxyHistoryIdx + 1);
        }
        if (proxyHistory[proxyHistoryIdx] !== targetUrl) {
          proxyHistory.push(targetUrl);
          proxyHistoryIdx = proxyHistory.length - 1;
        }
      }

      suppressNextPush = true;
      browserUrlInput.value = targetUrl;
      browserEmpty.classList.add("hidden");
      browserActiveDot.classList.add("visible");
      browserProgress.classList.add("loading");
      updateBrowserNavButtons();
      switchView("browser");

      window.CherriProxy.navigate(targetUrl, proxyFrame, () => {
        browserProgress.classList.remove("loading");
      });
    }

    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });

    document.getElementById("pillWikipedia").addEventListener("click", () => openInProxy("https://en.wikipedia.org"));
    document.getElementById("pillGames").addEventListener("click", () => switchView("games"));
    document.getElementById("pillApps").addEventListener("click", () => switchView("apps"));
    document.getElementById("pillSettings").addEventListener("click", () => switchView("settings"));

    document.querySelectorAll(".browser-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        if (chip.dataset.url) openInProxy(chip.dataset.url);
      });
    });

    proxyFrame.addEventListener("load", () => {
      browserProgress.classList.remove("loading");
    });

    window.addEventListener("message", (event) => {
      const isSameOrigin = event.origin === window.location.origin;
      const isFrameSource = event.source === proxyFrame.contentWindow;
      if (!isSameOrigin && !isFrameSource) return;

      const data = event.data;
      if (!data) return;

      if (data.type === "cherri-js-nav" && typeof data.url === "string") {
        openInProxy(data.url);
        return;
      }

      if (data.type === "cherri-js-fetch" && typeof data.url === "string" && data.id) {
        window.CherriProxy.handleChildFetch(data.id, data.url, event.source);
        return;
      }

      if (data.type === "cherri-set-proxy-server" && typeof data.serverUrl === "string") {
        try {
          const parsed = new URL(data.serverUrl.trim());
          if (parsed.protocol === "http:" || parsed.protocol === "https:") {
            const clean = parsed.origin + parsed.pathname.replace(/\/+$/, "");
            localStorage.setItem("cherri_proxyServer", clean);
            if (proxyServerInput) proxyServerInput.value = clean;
            if (typeof data.retryUrl === "string") {
              openInProxy(data.retryUrl, true);
            }
          }
        } catch {
          // Ignore malformed URL
        }
        return;
      }

      if (data.type === "cherri-proxy-nav" && typeof data.url === "string") {
        try {
          const u = new URL(data.url);
          if (u.protocol !== "http:" && u.protocol !== "https:") return;
        } catch {
          return;
        }

        browserUrlInput.value = data.url;
        if (suppressNextPush) {
          suppressNextPush = false;
          if (proxyHistoryIdx >= 0) {
            proxyHistory[proxyHistoryIdx] = data.url;
          }
        } else if (proxyHistory[proxyHistoryIdx] !== data.url) {
          if (proxyHistoryIdx < proxyHistory.length - 1) {
            proxyHistory.splice(proxyHistoryIdx + 1);
          }
          proxyHistory.push(data.url);
          proxyHistoryIdx = proxyHistory.length - 1;
        }
        updateBrowserNavButtons();
      }
    });

    browserBackBtn.addEventListener("click", () => {
      if (proxyHistoryIdx > 0) {
        proxyHistoryIdx -= 1;
        openInProxy(proxyHistory[proxyHistoryIdx], true);
      }
    });

    browserFwdBtn.addEventListener("click", () => {
      if (proxyHistoryIdx < proxyHistory.length - 1) {
        proxyHistoryIdx += 1;
        openInProxy(proxyHistory[proxyHistoryIdx], true);
      }
    });

    browserReloadBtn.addEventListener("click", () => {
      if (proxyHistoryIdx >= 0) {
        openInProxy(proxyHistory[proxyHistoryIdx], true);
      }
    });

    browserCloseBtn.addEventListener("click", () => switchView("home"));

    document.getElementById("browserUrlForm").addEventListener("submit", (e) => {
      e.preventDefault();
      openInProxy(browserUrlInput.value);
    });

    document.getElementById("homeSearchForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const raw = document.getElementById("homeSearchInput").value.trim();
      if (!raw) return;
      openInProxy(raw);
    });

    document.getElementById("proxyServerForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const raw = proxyServerInput.value.trim();
      if (!raw) {
        localStorage.removeItem("cherri_proxyServer");
        if (typeof window.showToast === "function") {
          window.showToast("success", "Cleared custom server URL.", "ri-checkbox-circle-line");
        }
        return;
      }
      try {
        const u = new URL(raw);
        if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Invalid protocol");
        const clean = u.origin + u.pathname.replace(/\/+$/, "");
        localStorage.setItem("cherri_proxyServer", clean);
        proxyServerInput.value = clean;
        if (typeof window.showToast === "function") {
          window.showToast("success", "Saved server URL!", "ri-checkbox-circle-line");
        }
      } catch {
        if (typeof window.showToast === "function") {
          window.showToast("error", "Enter a valid http:// or https:// URL.", "ri-close-circle-line");
        }
      }
    });

    document.addEventListener("themeUpdated", (e) => {
      const lbl = document.getElementById("activeThemeLabel");
      if (lbl) lbl.textContent = `Theme: ${e.detail || "default"}`;
    });

    const savedTheme = localStorage.getItem("cherri_theme") || "default";
    const themeLabel = document.getElementById("activeThemeLabel");
    if (themeLabel) themeLabel.textContent = `Theme: ${savedTheme}`;
    if (proxyServerInput) {
      proxyServerInput.value = window.CherriProxy.getProxyServerBase();
    }

    if (typeof window.initCherriDropdowns === "function") window.initCherriDropdowns();
    if (typeof window.initCherriSplash === "function") window.initCherriSplash();
    if (window.CherriCatalog) window.CherriCatalog.loadCatalogs(openInProxy);
    if (typeof particlesJS === "function") {
      particlesJS.load("particles-js", "assets/json/config/particles.json");
    }

    const params = new URLSearchParams(window.location.search);
    const launchUrl = params.get("url");
    if (launchUrl) {
      openInProxy(launchUrl);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initCherri);
  } else {
    initCherri();
  }
})();
