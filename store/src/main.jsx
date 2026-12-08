import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowDownToLine, ArrowRight, ArrowUpRight, Check, ChevronDown, Command,
  Compass, Download, Heart, LayoutGrid, LoaderCircle, Menu, RefreshCw,
  Search, ShieldCheck, Sparkles, X, Zap
} from "lucide-react";
import "./styles.css";
import { CATEGORY_NAMES, deduplicateApps, getAppKey, getTopAppRank, isTopApp } from "./catalog.js";

const PAGE_SIZE = 96;
const CATALOG_URL = "/api/catalog";

function AppIcon({ app, large = false }) {
  const [failed, setFailed] = useState(false);
  const initials = (app.name || "IPA").split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  return (
    <div className={`app-icon ${large ? "app-icon-large" : ""}`}>
      {app.iconURL && !failed ? (
        <img src={app.iconURL} alt="" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <span>{initials || "IPA"}</span>
      )}
    </div>
  );
}

function formatBundle(bundleID) {
  return bundleID || "Bundle ID not provided";
}

function AppCard({ app, favorite, onFavorite, onOpen }) {
  return (
    <article className="app-card">
      <button className="card-main" onClick={() => onOpen(app)} aria-label={`View ${app.name}`}>
        <AppIcon app={app} />
        <div className="card-copy">
          <h3 title={app.name}>{app.name}</h3>
          <p>{app.bundleID || "iOS application"}</p>
          <span className="version">Version {app.version || "—"} <i className="category-tag">{app.category}</i>{app.variants?.length > 1 ? <i className="variant-count">{app.variants.length} versions</i> : null}</span>
        </div>
      </button>
      <div className="card-actions">
        <button className={`icon-button favorite-button ${favorite ? "is-favorite" : ""}`} onClick={() => onFavorite(app)} aria-label={favorite ? "Remove from favorites" : "Add to favorites"}>
          <Heart size={17} fill={favorite ? "currentColor" : "none"} />
        </button>
        <a className="download-button" href={app.link} target="_blank" rel="noreferrer" aria-label={`Download ${app.name}`}>
          <Download size={16} /><span>Get</span>
        </a>
      </div>
    </article>
  );
}

function DetailPanel({ app, favorite, onFavorite, onClose }) {
  const [storeInfo, setStoreInfo] = useState(null);
  const [infoLoading, setInfoLoading] = useState(false);
  useEffect(() => {
    if (!app) return;
    let cancelled = false;
    setStoreInfo(null);
    setInfoLoading(true);
    const params = new URLSearchParams({ name: app.name || "", bundleID: app.bundleID || "" });
    fetch(`/api/app-info?${params}`)
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (!cancelled) setStoreInfo(data); })
      .catch(() => { if (!cancelled) setStoreInfo(null); })
      .finally(() => { if (!cancelled) setInfoLoading(false); });
    return () => { cancelled = true; };
  }, [app?.id]);
  if (!app) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="detail-panel" role="dialog" aria-modal="true" aria-label={app.name}>
        <button className="icon-button close-button" onClick={onClose} aria-label="Close"><X size={20} /></button>
        <div className="detail-top">
          <AppIcon app={app} large />
          <div className="detail-heading">
            <span className="eyebrow">APP DETAILS</span>
            <h2>{app.name}</h2>
            <p>Version {app.version || "—"}</p>
          </div>
        </div>
        <section className="app-description">
          <div className="variant-heading">ABOUT THIS APP</div>
          {infoLoading ? <p className="description-muted">Loading app description…</p> : storeInfo?.description ? <p>{storeInfo.description}</p> : <p className="description-muted">No official store description was found for this app.</p>}
          {storeInfo?.sellerName ? <span className="description-source">Developer: {storeInfo.sellerName}{storeInfo.primaryGenreName ? ` · ${storeInfo.primaryGenreName}` : ""}</span> : null}
        </section>
        <div className="detail-meta">
          <div><span>Bundle identifier</span><strong>{formatBundle(app.bundleID)}</strong></div>
          <div><span>Category</span><strong>{app.category}</strong></div>
          <div><span>Source</span><strong>iosBoom public library</strong></div>
          <div><span>Package</span><strong>IPA · iOS</strong></div>
        </div>
        {app.variants?.length > 1 ? (
          <div className="variant-list">
            <div className="variant-heading">AVAILABLE BUILDS <span>{app.variants.length}</span></div>
            {app.variants.map((variant, index) => (
              <div className="variant-row" key={variant.link || index}>
                <div><strong>{variant.name}</strong><span>Version {variant.version || "—"}</span></div>
                <a href={variant.link} target="_blank" rel="noreferrer">Download <ArrowUpRight size={13} /></a>
              </div>
            ))}
          </div>
        ) : null}
        <p className="detail-note">This downloads the source's current IPA file. A browser cannot install arbitrary IPA files directly on iPhone; use a compatible installation method. Availability and compatibility are controlled by the original publisher.</p>
        <a className="primary-download" href={app.link} target="_blank" rel="noreferrer"><ArrowDownToLine size={18} /> Download IPA <ArrowUpRight size={16} /></a>
        <button className="secondary-action" onClick={() => onFavorite(app)}><Heart size={17} fill={favorite ? "currentColor" : "none"} /> {favorite ? "Saved to favorites" : "Add to favorites"}</button>
      </section>
    </div>
  );
}

export default function App() {
  const [apps, setApps] = useState([]);
  const [sourceApps, setSourceApps] = useState([]);
  const [query, setQuery] = useState("");
  const [activeView, setActiveView] = useState("all");
  const [activeCategory, setActiveCategory] = useState("All apps");
  const [sort, setSort] = useState("az");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [favorites, setFavorites] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem("open-ipa-favorites") || "[]")); }
    catch { return new Set(); }
  });
  const [selectedApp, setSelectedApp] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);

  async function loadCatalog() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(CATALOG_URL, { cache: "no-store" });
      if (!response.ok) throw new Error("Catalog request failed");
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error("Unexpected catalog format");
      setSourceApps(data);
      setApps(deduplicateApps(data));
      setLastUpdated(new Date());
    } catch {
      setError("We couldn't load the app library. Please try again in a moment.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadCatalog(); }, []);
  useEffect(() => {
    localStorage.setItem("open-ipa-favorites", JSON.stringify([...favorites]));
  }, [favorites]);

  const filteredApps = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const topMode = activeCategory === "Top Apps";
    const source = topMode ? sourceApps : apps;
    let result = source.filter((app) => {
      const favoriteKey = app.id || getAppKey(app);
      if (activeView === "favorites" && !favorites.has(favoriteKey)) return false;
      if (topMode && !isTopApp(app)) return false;
      if (activeCategory !== "All apps" && activeCategory !== "Top Apps" && app.category !== activeCategory) return false;
      if (!needle) return true;
      return [app.name, app.bundleID, app.version, ...(app.variants || []).map((variant) => variant.name)].some((value) => String(value || "").toLowerCase().includes(needle));
    });
    result = [...result].sort((a, b) => topMode
      ? getTopAppRank(a) - getTopAppRank(b) || a.name.localeCompare(b.name)
      : sort === "za" ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name));
    return result;
  }, [apps, sourceApps, query, activeView, activeCategory, favorites, sort]);

  function toggleFavorite(app) {
    const key = app.id || getAppKey(app);
    setFavorites((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  const favoriteCount = apps.filter((app) => favorites.has(app.id || getAppKey(app))).length;
  const categoryCounts = apps.reduce((counts, app) => {
    counts[app.category] = (counts[app.category] || 0) + 1;

    return counts;
  }, {});
  categoryCounts["Top Apps"] = sourceApps.filter(isTopApp).length;
  const shownApps = filteredApps.slice(0, visibleCount);

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Open IPA Store home">
          <span className="brand-mark"><Command size={21} strokeWidth={2.5} /></span>
          <span>open<span className="brand-light">ipa</span><b>store</b></span>
        </a>
        <nav className="top-nav"><a className="nav-active" href="#discover">Discover</a><a href="#library">Library</a><a href="https://github.com/Wormplay/Open-ipa-Library" target="_blank" rel="noreferrer">About <ArrowUpRight size={13} /></a></nav>
        <div className="top-actions"><span className="live-dot" /> <span className="live-label">Library online</span><button className="icon-button mobile-menu" aria-label="Open menu"><Menu size={19} /></button></div>
      </header>

      <main>
        <section className="hero" id="discover">
          <div className="hero-glow" />
          <div className="hero-content">
            <div className="hero-kicker"><span className="kicker-icon"><Sparkles size={13} /></span> YOUR NEXT FAVORITE APP IS HERE</div>
            <h1>Discover more.<br /><span>Download freely.</span></h1>
            <p className="hero-description">A growing library of iOS apps, gathered in one place. Find what you need and get the IPA in a tap.</p>
            <div className="hero-buttons"><a className="hero-primary" href="#library">Explore the library <ArrowRight size={17} /></a><span className="hero-secondary"><ShieldCheck size={16} /> Direct source links</span></div>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="orbit orbit-one" /><div className="orbit orbit-two" />
            <div className="floating-tile tile-one"><span className="tile-symbol">✦</span></div>
            <div className="floating-tile tile-two"><LayoutGrid size={24} /></div>
            <div className="floating-tile tile-three"><Zap size={24} /></div>
            <div className="hero-device"><div className="device-island" /><div className="device-screen"><div className="screen-glow" /><div className="screen-app app-a">A</div><div className="screen-app app-b">✳</div><div className="screen-app app-c">◈</div><div className="screen-app app-d">N</div><div className="screen-line line-a" /><div className="screen-line line-b" /><div className="screen-pill" /></div></div>
          </div>
          <div className="hero-bottom"><span>CURATED FROM IOSBOOM</span><span className="hero-bottom-line" /><span>BUILT FOR EXPLORERS</span></div>
        </section>

        <section className="stats-row" aria-label="Library statistics">
          <div className="stat"><strong>{loading ? "—" : apps.length.toLocaleString("en-US")}</strong><span>Available apps</span></div>
          <div className="stat-divider" />
          <div className="stat"><strong>{loading ? "—" : favoriteCount.toLocaleString("en-US")}</strong><span>Your favorites</span></div>
          <div className="stat-divider" />
          <div className="stat"><strong><span className="stat-live-dot" /> Live</strong><span>Catalog status</span></div>
        </section>

        <section className="library-section" id="library">
          <div className="section-heading">
            <div><div className="eyebrow">THE COLLECTION</div><h2>Explore the library<span className="heading-period">.</span></h2><p>Find your next essential app.</p></div>
            <button className="refresh-button" onClick={loadCatalog} disabled={loading}><RefreshCw size={15} className={loading ? "spin" : ""} /> Refresh library</button>
          </div>
          <div className="toolbar">
            <div className="search-box"><Search size={18} /><input value={query} onChange={(event) => { setQuery(event.target.value); setVisibleCount(PAGE_SIZE); }} placeholder="Search apps or bundle IDs..." aria-label="Search apps" /><kbd>⌘ K</kbd>{query && <button className="clear-search" onClick={() => setQuery("")} aria-label="Clear search"><X size={15} /></button>}</div>
            <div className="view-tabs"><button className={activeView === "all" ? "tab-active" : ""} onClick={() => { setActiveView("all"); setActiveCategory("All apps"); }}><LayoutGrid size={15} /> All apps</button><button className={activeView === "favorites" ? "tab-active" : ""} onClick={() => setActiveView("favorites")}><Heart size={15} /> Saved <span>{favoriteCount}</span></button></div>
            <label className="sort-select"><span>Sort</span><select value={sort} onChange={(event) => setSort(event.target.value)}><option value="az">A to Z</option><option value="za">Z to A</option></select><ChevronDown size={14} /></label>
          </div>

          <div className="category-bar" aria-label="App categories">
            {CATEGORY_NAMES.map((category) => (
              <button key={category} className={`category-chip ${activeCategory === category ? "category-selected" : ""}`} onClick={() => { setActiveCategory(category); setVisibleCount(PAGE_SIZE); }}>
                {category}<span>{category === "All apps" ? apps.length : categoryCounts[category] || 0}</span>
              </button>
            ))}
          </div>
          <div className="results-caption">{filteredApps.length.toLocaleString("en-US")} apps{activeCategory !== "All apps" ? ` in ${activeCategory}` : ""}</div>
          {loading && apps.length === 0 ? <div className="state-panel"><LoaderCircle className="spin" size={28} /><strong>Loading the library</strong><span>Fetching the latest public app catalog…</span></div> : null}
          {error ? <div className="state-panel error-panel"><strong>Couldn't load the library</strong><span>{error}</span><button className="hero-primary" onClick={loadCatalog}>Try again <RefreshCw size={15} /></button></div> : null}
          {!loading && !error && filteredApps.length === 0 ? <div className="state-panel"><Search size={26} /><strong>{activeView === "favorites" ? "No saved apps yet" : "No apps found"}</strong><span>{activeView === "favorites" ? "Tap the heart on any app to save it here." : "Try another app name or bundle identifier."}</span></div> : null}

          {shownApps.length > 0 && <div className="app-grid">{shownApps.map((app, index) => <AppCard key={app.id || app.bundleID || app.name + index} app={app} favorite={favorites.has(app.id || getAppKey(app))} onFavorite={toggleFavorite} onOpen={setSelectedApp} />)}</div>}
          {filteredApps.length > visibleCount && <div className="load-more-wrap"><button className="load-more" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>Load more apps <span>{Math.min(visibleCount, filteredApps.length).toLocaleString()} of {filteredApps.length.toLocaleString()}</span><ArrowDownToLine size={16} /></button></div>}
          <div className="catalog-footnote"><span><ShieldCheck size={14} /> Links are resolved by the source at download time.</span><span>{lastUpdated ? `Updated just now · ${apps.length.toLocaleString()} entries` : "Source: iosBoom"}</span></div>
        </section>
      </main>

      <footer className="footer"><a className="brand footer-brand" href="#"><span className="brand-mark"><Command size={18} /></span><span>open<span className="brand-light">ipa</span><b>store</b></span></a><span>Independent app discovery. <span className="footer-muted">Not affiliated with Apple or iosBoom.</span></span><a href="https://github.com/Wormplay/Open-ipa-Library" target="_blank" rel="noreferrer">Open source <ArrowUpRight size={13} /></a></footer>
      <DetailPanel app={selectedApp} favorite={selectedApp ? favorites.has(selectedApp.id || getAppKey(selectedApp)) : false} onFavorite={toggleFavorite} onClose={() => setSelectedApp(null)} />
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
