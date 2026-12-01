(function () {
  let allGames = [];
  let allApps = [];
  let allPartners = [];

  function renderGrid(containerId, items, query, onLaunch) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const q = (query || "").trim().toLowerCase();
    const filtered = q ? items.filter((item) => item.name.toLowerCase().includes(q)) : items;

    container.textContent = "";
    if (filtered.length === 0) {
      const empty = document.createElement("p");
      empty.style.opacity = "0.7";
      empty.textContent = "No matching entries found.";
      container.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    filtered.forEach((item) => {
      const card = document.createElement("div");
      card.className = "item-card";

      const img = document.createElement("img");
      img.loading = "lazy";
      img.alt = item.name;
      img.src = item.img || "assets/img/fav.png";
      img.onerror = () => {
        img.src = "assets/img/fav.png";
      };

      const label = document.createElement("span");
      label.textContent = item.name;

      card.appendChild(img);
      card.appendChild(label);

      card.addEventListener("click", () => {
        if (item.url && typeof onLaunch === "function") {
          onLaunch(item.url);
        }
      });

      fragment.appendChild(card);
    });
    container.appendChild(fragment);
  }

  async function loadCatalogs(onLaunch) {
    try {
      const [gamesRes, appsRes, partnersRes] = await Promise.all([
        fetch("assets/json/games.json"),
        fetch("assets/json/apps.json"),
        fetch("assets/json/partners.json"),
      ]);

      allGames = await gamesRes.json();
      allApps = await appsRes.json();
      allPartners = await partnersRes.json();

      const gamesPill = document.getElementById("gamesCountPill");
      const appsPill = document.getElementById("appsCountPill");
      if (gamesPill) gamesPill.textContent = `${allGames.length} Games`;
      if (appsPill) appsPill.textContent = `${allApps.length} Apps`;

      renderGrid("gamesGrid", allGames, "", onLaunch);
      renderGrid("appsGrid", allApps, "", onLaunch);
      renderGrid("partnersGrid", allPartners, "", onLaunch);

      const gamesFilter = document.getElementById("gamesFilter");
      if (gamesFilter) {
        gamesFilter.addEventListener("input", (e) => {
          renderGrid("gamesGrid", allGames, e.target.value, onLaunch);
        });
      }

      const appsFilter = document.getElementById("appsFilter");
      if (appsFilter) {
        appsFilter.addEventListener("input", (e) => {
          renderGrid("appsGrid", allApps, e.target.value, onLaunch);
        });
      }
    } catch (err) {
      console.error("Failed to load catalogs:", err);
    }
  }

  window.CherriCatalog = { loadCatalogs };
})();
