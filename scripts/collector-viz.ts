import { sqlClient } from "@/server/db/client";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SummaryRow = {
  sides: number;
  resolved: number;
  observations: number;
  first_ts: Date | null;
  last_ts: Date | null;
  db_size: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Loopback only: open it from the laptop through `ssh -N -L 9100:127.0.0.1:9100 goodboy`.
const HOST = "127.0.0.1";
const PORT = 9100;

const PAGE = /* html */ `<!doctype html>
<html><head><meta charset="utf-8"><title>Coliseum collector</title>
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js" integrity="sha384-9nhczxUqK87bcKHh20fSQcTGD4qq5GhayNYSYWqwBkINBhOfQLg/P5HG5lF1urn4" crossorigin="anonymous"></script>
<style>
body{background:#0b0d10;color:#d6dae0;font:13px/1.4 ui-monospace,Menlo,monospace;margin:24px}
h1{font-size:16px;margin:0 0 4px}h2{font-size:13px;color:#8b95a3;margin:28px 0 8px;text-transform:uppercase;letter-spacing:.08em}
.stats{display:flex;gap:28px;flex-wrap:wrap;margin:12px 0}.stats b{display:block;font-size:20px;color:#fff}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:24px}.box{background:#12161b;border:1px solid #1f262e;padding:12px}
table{border-collapse:collapse;width:100%}td,th{padding:3px 8px;border-bottom:1px solid #1f262e;text-align:right;white-space:nowrap}
th{color:#8b95a3;cursor:pointer;position:sticky;top:0;background:#12161b}td:first-child,th:first-child,td.l{text-align:left}
tr.m:hover{background:#1a2027;cursor:pointer}.win{color:#4ade80}.loss{color:#f87171}.dim{color:#6b7480}
input,select{background:#12161b;color:#d6dae0;border:1px solid #1f262e;padding:4px 6px;font:inherit}
#list{max-height:520px;overflow:auto}
</style></head><body>
<h1>Coliseum collector</h1><div class="dim">Every Kalshi market side that hit an ask of 90c+ (spread 5c or less, volume 100+, closing within 7 days). Prices are in cents, for the tracked side.</div>
<div class="stats" id="stats"></div>
<h2>Buy at entry ask, hold to settlement</h2>
<div class="grid"><div class="box"><canvas id="byPrice"></canvas></div><div class="box"><table id="priceTable"></table></div></div>
<h2>By category</h2><div class="box"><table id="catTable"></table></div>
<h2>By series: settled sides entered at 90-98c, series with 30+ settled, best EV first</h2><div class="box" style="max-height:420px;overflow:auto"><table id="seriesTable"></table></div>
<h2>Stop-loss check: sides whose bid fell below X, and how they settled</h2><div class="box"><table id="stopTable"></table></div>
<h2>Markets</h2>
<div style="margin-bottom:8px"><input id="q" placeholder="search ticker or title" size="32"> <select id="cat"><option value="">all categories</option></select>
<select id="state"><option value="">all</option><option value="open">open</option><option value="won">won</option><option value="lost">lost</option><option value="other">scalar / aged out</option></select> <span id="count" class="dim"></span></div>
<div class="box" id="list"><table id="mkts"></table></div>
<h2 id="histTitle">Price history (click a market)</h2><div class="box"><canvas id="hist" height="90"></canvas></div>
<script>
const $ = (id) => document.getElementById(id);
// Kalshi supplies titles and tickers, so every text field is escaped before it reaches innerHTML.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const pct = (n, d) => { if (!d) return "-"; return (100 * n / d).toFixed(1) + "%"; };
let markets = [], histChart, sortKey = "entry_time", sortDir = -1;

function outcome(m) {
  if (m.resolved_at === null) return "open";
  if (m.close_price === 100) return "won";
  if (m.close_price === 0) return "lost";
  return "other";
}

function renderStats(s) {
  const items = [["sides tracked", s.sides], ["resolved", s.resolved], ["observations", s.observations],
    ["collecting since", new Date(s.first_ts).toLocaleString()], ["last sample", new Date(s.last_ts).toLocaleTimeString()], ["db size", s.db_size]];
  $("stats").innerHTML = items.map(([k, v]) => "<div><b>" + v + "</b>" + k + "</div>").join("");
}

function renderByPrice() {
  const rows = [];
  for (let p = 90; p <= 100; p++) {
    const settled = markets.filter((m) => m.entry_price === p && (outcome(m) === "won" || outcome(m) === "lost"));
    const won = settled.filter((m) => outcome(m) === "won").length;
    const lost = settled.length - won;
    const ev = settled.length ? (100 * won / settled.length - p) : null;
    rows.push({ p, n: settled.length, won, lost, ev });
  }
  $("priceTable").innerHTML = "<tr><th>entry</th><th>settled</th><th>won</th><th>lost</th><th>win rate</th><th>break-even</th><th>EV / contract</th></tr>" +
    rows.map((r) => "<tr><td>" + r.p + "c</td><td>" + r.n + "</td><td class=win>" + r.won + "</td><td class=loss>" + r.lost + "</td><td>" + pct(r.won, r.n) +
      "</td><td class=dim>" + r.p + "%</td><td class=" + (r.ev === null ? "dim" : r.ev >= 0 ? "win" : "loss") + ">" + (r.ev === null ? "-" : r.ev.toFixed(2) + "c") + "</td></tr>").join("");
  new Chart($("byPrice"), { data: { labels: rows.map((r) => r.p + "c"), datasets: [
    { type: "bar", label: "win rate %", data: rows.map((r) => r.n ? 100 * r.won / r.n : null), backgroundColor: "#3b82f6" },
    { type: "line", label: "break-even %", data: rows.map((r) => r.p), borderColor: "#f87171", pointRadius: 0 }] },
    options: { scales: { y: { max: 100 } }, plugins: { legend: { labels: { color: "#d6dae0" } } } } });
}

function renderCategories() {
  const cats = {};
  for (const m of markets) {
    const c = cats[m.category] || (cats[m.category] = { n: 0, open: 0, won: 0, lost: 0, entry: 0 });
    c.n++; c.entry += m.entry_price; const o = outcome(m);
    if (o === "open") c.open++; if (o === "won") c.won++; if (o === "lost") c.lost++;
  }
  const rows = Object.entries(cats).sort((a, b) => b[1].n - a[1].n);
  $("catTable").innerHTML = "<tr><th>category</th><th>sides</th><th>open</th><th>won</th><th>lost</th><th>win rate</th><th>avg entry</th></tr>" +
    rows.map(([k, c]) => "<tr><td>" + esc(k) + "</td><td>" + c.n + "</td><td>" + c.open + "</td><td class=win>" + c.won + "</td><td class=loss>" + c.lost +
      "</td><td>" + pct(c.won, c.won + c.lost) + "</td><td>" + (c.entry / c.n).toFixed(1) + "</td></tr>").join("");
  $("cat").innerHTML += rows.map(([k]) => "<option value=\"" + esc(k) + "\">" + esc(k) + "</option>").join("");
}

function renderSeries() {
  const groups = {};
  for (const m of markets) {
    const o = outcome(m);
    if (m.entry_price > 98 || (o !== "won" && o !== "lost")) continue;
    const g = groups[m.series_ticker] || (groups[m.series_ticker] = { cat: m.category, n: 0, won: 0, entry: 0 });
    g.n++; g.entry += m.entry_price; if (o === "won") g.won++;
  }
  const rows = Object.entries(groups).filter(([, g]) => g.n >= 30)
    .map(([k, g]) => ({ k, cat: g.cat, n: g.n, won: g.won, win: 100 * g.won / g.n, entry: g.entry / g.n }))
    .map((r) => ({ ...r, ev: r.win - r.entry })).sort((a, b) => b.ev - a.ev);
  $("seriesTable").innerHTML = "<tr><th>series</th><th>category</th><th>settled</th><th>lost</th><th>win rate</th><th>avg entry</th><th>EV / contract</th></tr>" +
    rows.map((r) => "<tr><td>" + esc(r.k) + "</td><td class=l>" + esc(r.cat) + "</td><td>" + r.n + "</td><td class=loss>" + (r.n - r.won) + "</td><td>" + r.win.toFixed(1) +
      "%</td><td>" + r.entry.toFixed(1) + "</td><td class=" + (r.ev >= 0 ? "win" : "loss") + ">" + r.ev.toFixed(2) + "c</td></tr>").join("") +
    "<tr><td colspan=7 class=dim style='text-align:left'>Markets in one event (one game) settle together, so the samples are not independent. With n near 40, a 3-point win-rate gap can be noise.</td></tr>";
}

function renderStops() {
  const settled = markets.filter((m) => m.min_bid !== null && m.entry_price <= 98 && (outcome(m) === "won" || outcome(m) === "lost"));
  const rows = [90, 85, 80, 75, 70, 60, 50].map((x) => {
    const dipped = settled.filter((m) => m.min_bid < x);
    const won = dipped.filter((m) => outcome(m) === "won").length;
    return "<tr><td>bid < " + x + "c</td><td>" + dipped.length + "</td><td class=win>" + won + "</td><td class=loss>" + (dipped.length - won) + "</td><td>" + pct(won, dipped.length) + "</td></tr>";
  });
  $("stopTable").innerHTML = "<tr><th>dipped below</th><th>sides</th><th>still won</th><th>lost</th><th>recovery rate</th></tr>" + rows.join("") +
    "<tr><td colspan=5 class=dim style='text-align:left'>Settled sides entered at 98c or below. The bid is sampled once a minute, so a faster dip can be missed.</td></tr>";
}

function renderList() {
  const q = $("q").value.toLowerCase(), cat = $("cat").value, state = $("state").value;
  const rows = markets.filter((m) => (!cat || m.category === cat) && (!state || outcome(m) === state) &&
    (!q || m.ticker.toLowerCase().includes(q) || m.title.toLowerCase().includes(q)))
    .sort((a, b) => { const x = a[sortKey], y = b[sortKey]; if (x === y) return 0; if (x === null) return 1; if (y === null) return -1; return (x < y ? -1 : 1) * sortDir; });
  $("count").textContent = rows.length + " sides";
  const cols = [["ticker", "ticker"], ["title", "title"], ["category", "category"], ["side", "side"], ["entry_price", "entry"], ["last_bid", "bid"], ["last_ask", "ask"],
    ["min_bid", "min bid"], ["obs", "samples"], ["entry_time", "entered"], ["close_time", "closes"], ["result", "result"]];
  $("mkts").innerHTML = "<tr>" + cols.map(([k, l]) => "<th data-k=" + k + ">" + l + "</th>").join("") + "</tr>" +
    rows.slice(0, 1000).map((m) => { const o = outcome(m); return "<tr class=m data-id=" + m.id + "><td>" + esc(m.ticker) + "</td><td class=l>" + esc(m.title.slice(0, 60)) + "</td><td class=l>" + esc(m.category) +
      "</td><td>" + m.side + "</td><td>" + m.entry_price + "</td><td>" + (m.last_bid ?? "-") + "</td><td>" + (m.last_ask ?? "-") + "</td><td>" + (m.min_bid ?? "-") + "</td><td>" + m.obs +
      "</td><td>" + new Date(m.entry_time).toLocaleString() + "</td><td>" + (m.close_time ? new Date(m.close_time).toLocaleString() : "-") +
      "</td><td class=" + (o === "won" ? "win" : o === "lost" ? "loss" : "dim") + ">" + esc(m.result ?? "open") + "</td></tr>"; }).join("");
}

async function showHistory(id) {
  const m = markets.find((x) => x.id === id);
  const rows = await (await fetch("/api/history?id=" + id)).json();
  $("histTitle").textContent = "Price history: " + m.ticker + " (" + m.side + ") " + m.title;
  if (histChart) histChart.destroy();
  const labels = rows.map((r) => new Date(r.ts).toLocaleString());
  histChart = new Chart($("hist"), { type: "line", data: { labels, datasets: [
    { label: "bid", data: rows.map((r) => r.bid), borderColor: "#4ade80", stepped: true, pointRadius: 0 },
    { label: "ask", data: rows.map((r) => r.ask), borderColor: "#3b82f6", stepped: true, pointRadius: 0 },
    { label: "last trade", data: rows.map((r) => r.last_price), borderColor: "#facc15", stepped: true, pointRadius: 0, borderDash: [4, 3] }] },
    options: { scales: { y: { min: 0, max: 100 }, x: { ticks: { maxTicksLimit: 10 } } }, plugins: { legend: { labels: { color: "#d6dae0" } } } } });
}

$("mkts").addEventListener("click", (e) => {
  const th = e.target.closest("th"); if (th) { const k = th.dataset.k; sortDir = sortKey === k ? -sortDir : -1; sortKey = k; renderList(); return; }
  const tr = e.target.closest("tr.m"); if (tr) showHistory(Number(tr.dataset.id));
});
for (const id of ["q", "cat", "state"]) $(id).addEventListener("input", renderList);

(async () => {
  const data = await (await fetch("/api/data")).json();
  markets = data.markets;
  renderStats(data.summary); renderByPrice(); renderCategories(); renderSeries(); renderStops(); renderList();
})();
</script></body></html>`;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function loadData(): Promise<Response> {
  const [summary] = await sqlClient<SummaryRow[]>`
    SELECT (SELECT count(*)::int FROM collector_markets) AS sides,
      (SELECT count(*)::int FROM collector_markets WHERE resolved_at IS NOT NULL) AS resolved,
      count(*)::int AS observations, min(ts) AS first_ts, max(ts) AS last_ts,
      pg_size_pretty(pg_database_size(current_database())) AS db_size
    FROM collector_observations`;
  // ponytail: full scan of observations per page load; fine for days of data, add a per-market rollup when it slows.
  const markets = await sqlClient`
    WITH agg AS (
      SELECT market_id, count(*)::int AS obs,
        min(CASE m.side WHEN 'yes' THEN o.yes_bid ELSE o.no_bid END) AS min_bid,
        (array_agg(CASE m.side WHEN 'yes' THEN o.yes_bid ELSE o.no_bid END ORDER BY o.ts DESC))[1] AS last_bid,
        (array_agg(CASE m.side WHEN 'yes' THEN o.yes_ask ELSE o.no_ask END ORDER BY o.ts DESC))[1] AS last_ask
      FROM collector_observations o JOIN collector_markets m ON m.id = o.market_id
      GROUP BY market_id
    )
    SELECT m.id, m.ticker, m.side, m.title, m.category, m.series_ticker, m.entry_price, m.entry_time, m.close_time,
      m.resolved_at, m.result, m.close_price, coalesce(agg.obs, 0) AS obs, agg.min_bid, agg.last_bid, agg.last_ask
    FROM collector_markets m LEFT JOIN agg ON agg.market_id = m.id`;
  return Response.json({ summary, markets });
}

async function loadHistory(id: number): Promise<Response> {
  if (!Number.isInteger(id)) return new Response("bad id", { status: 400 });
  const rows = await sqlClient`
    SELECT o.ts,
      -- last_price is Kalshi's YES last trade; flip it for a NO side like bid and ask.
      CASE m.side WHEN 'yes' THEN o.last_price ELSE 100 - o.last_price END AS last_price,
      CASE m.side WHEN 'yes' THEN o.yes_bid ELSE o.no_bid END AS bid,
      CASE m.side WHEN 'yes' THEN o.yes_ask ELSE o.no_ask END AS ask
    FROM collector_observations o JOIN collector_markets m ON m.id = o.market_id
    WHERE o.market_id = ${id} ORDER BY o.ts`;
  return Response.json(rows);
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

// Read-only viewer of the collector tables: one HTML page plus two JSON endpoints.
Bun.serve({
  hostname: HOST,
  port: PORT,
  routes: {
    "/": new Response(PAGE, { headers: { "content-type": "text/html" } }),
    "/api/data": () => loadData(),
    "/api/history": (req) => loadHistory(Number(new URL(req.url).searchParams.get("id"))),
  },
});
console.log(`Collector viewer on http://${HOST}:${PORT}`);
