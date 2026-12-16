// Cloudflare Worker Server-Side Rendered Web Dashboard
// Provides real-time fleet telemetry, 3-day 0:00-24:00 overlay, extended temperature visual (10-75°C),
// battery analytics with calculated runtime estimation, INA3221 power monitor, and Web Serial flasher

export function renderDashboardHtml(workerUrl?: string): string {
  const apiBase = workerUrl || "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Solar &amp; LiPo Fleet Monitor — ESP32 Telemetry</title>
  <link rel="icon" href="data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>☀️</text></svg>">
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.2/dist/chart.umd.min.js"></script>
  <script type="module" src="https://unpkg.com/esp-web-tools@10/dist/web/install-button.js?module"></script>
  <script type="module">
    import { ESPLoader, Transport } from "./esptool.bundle.js";
    window.ESPLoader = ESPLoader;
    window.ESPTransport = Transport;
  </script>
  <script>(function(){var t="dark";try{t=localStorage.getItem("solar-theme")||"dark";}catch(e){}document.documentElement.setAttribute("data-theme",t);})();</script>
  <style>
    :root {
      --bg: #0d1117;
      --card-bg: #161b22;
      --border: #30363d;
      --text: #f0f6fc;
      --text-muted: #8b949e;
      --bg-inset: #0d1117;
      --bg-raised: #21262d;
      --grid: #21262d;
      --solar: #f59e0b;
      --solar-glow: rgba(245, 158, 11, 0.15);
      --battery: #10b981;
      --temp: #ef4444;
      --timing: #38bdf8;
      --day-today: #f59e0b;
      --day-yesterday: #22d3ee;
      --day-2ago: #94a3b8;
      color-scheme: dark;
    }

    [data-theme="light"] {
      --bg: #f6f8fa;
      --card-bg: #ffffff;
      --border: #d0d7de;
      --text: #1f2328;
      --text-muted: #57606a;
      --bg-inset: #f6f8fa;
      --bg-raised: #eaeef2;
      --grid: #d8dee4;
      --solar: #d97706;
      --solar-glow: rgba(217, 119, 6, 0.15);
      --battery: #059669;
      --temp: #dc2626;
      --timing: #0284c7;
      --day-today: #d97706;
      --day-yesterday: #0284c7;
      --day-2ago: #64748b;
      color-scheme: light;
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
      padding: 1rem;
    }

    .container { max-width: 1200px; margin: 0 auto; }

    header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
      padding-bottom: 1.5rem;
      border-bottom: 1px solid var(--border);
      margin-bottom: 1.5rem;
    }

    .title-area h1 {
      font-size: 1.6rem;
      font-weight: 700;
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }

    .subtitle { color: var(--text-muted); font-size: 0.9rem; margin-top: 0.2rem; }

    .station-controls {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      flex-wrap: wrap;
    }

    select, button {
      background: var(--card-bg);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 0.5rem 0.8rem;
      font-size: 0.9rem;
      cursor: pointer;
      transition: all 0.2s ease;
    }

    select:focus, button:focus { outline: 2px solid var(--solar); }

    .flash-btn {
      background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%);
      color: #000;
      font-weight: 700;
      border: none;
      box-shadow: 0 2px 10px rgba(245, 158, 11, 0.3);
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
    }

    .flash-btn:hover {
      background: linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%);
      transform: translateY(-1px);
      box-shadow: 0 4px 14px rgba(245, 158, 11, 0.45);
    }

    .cards-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 1rem;
      margin-bottom: 1.5rem;
    }

    .card {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 1.25rem;
      position: relative;
    }

    .card-label {
      font-size: 0.8rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-muted);
      margin-bottom: 0.4rem;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .card-value {
      font-size: 1.8rem;
      font-weight: 700;
      display: flex;
      align-items: baseline;
      gap: 0.3rem;
    }

    .card-unit { font-size: 1rem; color: var(--text-muted); font-weight: 400; }
    .card-sub { font-size: 0.8rem; color: var(--text-muted); margin-top: 0.3rem; }

    .badge {
      display: inline-block;
      padding: 0.2rem 0.5rem;
      border-radius: 9999px;
      font-size: 0.75rem;
      font-weight: 600;
    }
    .badge-green { background: rgba(16, 185, 129, 0.2); color: #34d399; }
    .badge-amber { background: rgba(245, 158, 11, 0.2); color: #fbbf24; }
    .badge-blue  { background: rgba(56, 189, 248, 0.2); color: #38bdf8; }
    .badge-purple{ background: rgba(168, 85, 247, 0.2); color: #c084fc; }

    .chart-section {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 1.25rem;
      margin-bottom: 1.5rem;
    }

    .chart-header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 0.75rem;
      margin-bottom: 1rem;
    }

    .chart-title { font-size: 1.1rem; font-weight: 600; }
    .btn-group { display: flex; gap: 0.25rem; }
    .btn-group button {
      padding: 0.35rem 0.7rem;
      font-size: 0.8rem;
      border-radius: 4px;
    }
    .btn-group button.active {
      background: var(--solar);
      color: #000;
      font-weight: 600;
      border-color: var(--solar);
    }

    .chart-container { position: relative; height: 360px; width: 100%; }

    .bench-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
      gap: 0.75rem;
      margin-top: 1rem;
      padding-top: 1rem;
      border-top: 1px solid var(--border);
    }

    .bench-item { text-align: center; }
    .bench-val { font-size: 1.15rem; font-weight: 700; color: var(--timing); }
    .bench-label { font-size: 0.75rem; color: var(--text-muted); }

    /* Collapsible RF Monitor Section */
    .collapse-toggle-btn {
      background: none;
      border: 1px solid var(--border);
      border-radius: 4px;
      color: var(--text-muted);
      font-size: 0.85rem;
      cursor: pointer;
      padding: 0.25rem 0.6rem;
      transition: transform 0.2s ease, color 0.2s ease;
    }
    .collapse-toggle-btn:hover {
      color: var(--text-main);
      border-color: var(--text-muted);
    }
    .collapse-toggle-btn.collapsed {
      transform: rotate(-90deg);
    }
    .palette-select {
      background: var(--bg-inset);
      color: var(--text-main);
      border: 1px solid var(--border);
      border-radius: 4px;
      padding: 0.35rem 0.6rem;
      font-size: 0.8rem;
      cursor: pointer;
    }
    .heatmap-container {
      position: relative;
      width: 100%;
      height: auto;
      background: var(--bg-inset);
      border: 1px solid var(--border);
      border-radius: 6px;
      overflow: hidden;
    }
    .heatmap-tooltip {
      position: absolute;
      display: none;
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 0.45rem 0.75rem;
      font-size: 0.75rem;
      color: var(--text);
      pointer-events: none;
      z-index: 100;
      box-shadow: 0 4px 14px rgba(0,0,0,0.45);
      white-space: nowrap;
      line-height: 1.4;
    }
    [data-theme="light"] .heatmap-tooltip {
      box-shadow: 0 4px 14px rgba(0,0,0,0.15);
    }

    /* Modal Dialog Styles */
    .modal-backdrop {
      display: none;
      position: fixed;
      top: 0; left: 0; right: 0; bottom: 0;
      background: rgba(0, 0, 0, 0.75);
      backdrop-filter: blur(4px);
      z-index: 9999;
      align-items: center;
      justify-content: center;
      padding: 1rem;
    }

    .modal-backdrop.active {
      display: flex;
    }

    .modal-window {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 12px;
      max-width: 720px;
      width: 100%;
      max-height: 90vh;
      overflow-y: auto;
      box-shadow: 0 20px 30px rgba(0, 0, 0, 0.6);
      display: flex;
      flex-direction: column;
    }

    .modal-header {
      padding: 1.25rem 1.5rem;
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .modal-title {
      font-size: 1.2rem;
      font-weight: 700;
      display: flex;
      align-items: center;
      gap: 0.6rem;
    }

    .modal-close-btn {
      background: transparent;
      border: none;
      color: var(--text-muted);
      font-size: 1.3rem;
      cursor: pointer;
      line-height: 1;
      padding: 0.2rem 0.5rem;
    }
    .modal-close-btn:hover { color: var(--text); }

    .modal-tabs {
      display: flex;
      border-bottom: 1px solid var(--border);
      background: var(--bg-inset);
      padding: 0 1.25rem;
    }

    .modal-tab-btn {
      background: transparent;
      border: none;
      border-bottom: 2px solid transparent;
      color: var(--text-muted);
      padding: 0.8rem 1rem;
      font-size: 0.9rem;
      font-weight: 600;
      cursor: pointer;
      border-radius: 0;
    }

    .modal-tab-btn:hover { color: var(--text); }
    .modal-tab-btn.active {
      color: var(--solar);
      border-bottom-color: var(--solar);
    }

    .modal-body {
      padding: 1.5rem;
    }

    .serial-status-banner {
      padding: 0.75rem 1rem;
      border-radius: 6px;
      margin-bottom: 1.25rem;
      font-size: 0.85rem;
      display: flex;
      align-items: center;
      gap: 0.6rem;
    }
    .serial-status-banner.supported {
      background: rgba(16, 185, 129, 0.12);
      border: 1px solid rgba(16, 185, 129, 0.3);
      color: #34d399;
    }
    .serial-status-banner.unsupported {
      background: rgba(239, 68, 68, 0.12);
      border: 1px solid rgba(239, 68, 68, 0.3);
      color: #f87171;
    }

    .mode-card {
      background: var(--bg-inset);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 0.85rem 1rem;
      cursor: pointer;
      flex: 1;
      display: flex;
      gap: 0.75rem;
      transition: all 0.2s;
    }
    .mode-card.active {
      border-color: var(--solar);
      background: rgba(245, 158, 11, 0.08);
    }
    .mode-title { font-weight: 600; font-size: 0.9rem; color: var(--text); }
    .mode-desc { font-size: 0.78rem; color: var(--text-muted); margin-top: 0.25rem; line-height: 1.4; }

    .install-button-wrapper {
      margin-top: 1.25rem;
      text-align: center;
      background: var(--bg-inset);
      border: 1px dashed var(--border);
      border-radius: 8px;
      padding: 1.5rem;
    }

    .install-action-btn {
      background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%) !important;
      color: #000 !important;
      font-size: 1.05rem !important;
      font-weight: 700 !important;
      padding: 0.75rem 1.75rem !important;
      border-radius: 8px !important;
      border: none !important;
      cursor: pointer !important;
      box-shadow: 0 4px 14px rgba(245, 158, 11, 0.4) !important;
      display: inline-flex !important;
      align-items: center !important;
      gap: 0.5rem !important;
      transition: transform 0.15s ease, box-shadow 0.15s ease !important;
    }
    .install-action-btn:hover {
      transform: translateY(-1px) !important;
      box-shadow: 0 6px 20px rgba(245, 158, 11, 0.55) !important;
    }

    .flash-guide-card {
      background: var(--bg-inset);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 1rem;
    }

    .bin-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 0.75rem;
      margin-top: 1rem;
    }

    .bin-card {
      background: var(--bg-inset);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 0.75rem 1rem;
      display: flex;
      justify-content: space-between;
      align-items: center;
      text-decoration: none;
      color: var(--text);
      transition: border-color 0.2s;
    }
    .bin-card:hover { border-color: var(--solar); }

    .cli-box {
      background: #000;
      color: #38bdf8;
      font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
      font-size: 0.8rem;
      padding: 0.75rem 1rem;
      border-radius: 6px;
      border: 1px solid var(--border);
      overflow-x: auto;
      margin-top: 0.5rem;
      line-height: 1.4;
    }

    footer {
      border-top: 1px solid var(--border);
      padding-top: 1.5rem;
      margin-top: 1.5rem;
      text-align: center;
      font-size: 0.85rem;
      color: var(--text-muted);
    }
    footer p { margin-bottom: 0.4rem; }
    footer a { color: var(--solar); text-decoration: none; }
    footer a:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div class="title-area">
        <h1>
          <span>☀️</span> Solar Telemetry Fleet
          <span class="badge badge-blue" style="font-size:0.75rem;vertical-align:middle;margin-left:0.5rem;" title="Web Dashboard Application Version">Web v1.3.3</span>
        </h1>
        <div class="subtitle" id="station-subtitle">Connecting to Cloudflare D1 Edge Ingestion...</div>
      </div>
      <div class="station-controls">
        <select id="station-select">
          <option value="">Loading stations...</option>
        </select>
        <button id="refresh-btn">🔄 Refresh</button>
        <button id="theme-btn" title="Switch light / dark mode">☀️ Light</button>
        <button id="settings-btn" onclick="openSettingsModal()" title="Configure station mode, name, prune data or delete station">⚙️ Settings</button>
        <button class="flash-btn" onclick="openFlashModal()" title="Flash firmware to ESP32 / ESP32-S3 / ESP32-C5 via Web Serial">⚡ Flash Firmware</button>
      </div>
    </header>

    <!-- Key Metrics Cards -->
    <div class="cards-grid">
      <div class="card">
        <div class="card-label">
          <span>Solar Panel</span>
        </div>
        <div class="card-value" id="solar-val">-- <span class="card-unit">V</span></div>
      </div>

      <div class="card" id="card-power">
        <div class="card-label">
          <span>Solar Power</span>
        </div>
        <div class="card-value" id="power-val">-- <span class="card-unit">mW</span></div>
      </div>

      <div class="card" id="card-lipo">
        <div class="card-label">
          <span>LiPo Battery</span>
        </div>
        <div class="card-value" id="battery-val">-- <span class="card-unit">V</span></div>
      </div>

      <div class="card">
        <div class="card-label">
          <span>Temperature</span>
        </div>
        <div class="card-value" id="temp-val">-- <span class="card-unit">°C</span></div>
      </div>

      <div class="card">
        <div class="card-label">
          <span>Active Cycle Time</span>
        </div>
        <div class="card-value" id="cycle-total">-- <span class="card-unit">ms</span></div>
      </div>
    </div>

    <!-- INA3221 Precision Power Card (Visible when INA3221 telemetry is detected) -->
    <div class="card" id="ina3221-card" style="display:none;margin-bottom:1.5rem;">
      <div class="card-label">
        <span>⚡ INA3221 Precision Current &amp; Power Monitor (I2C 0x40)</span>
        <span class="badge badge-purple">Hardware Monitor</span>
      </div>
      <div class="cards-grid" style="margin-top:0.75rem;margin-bottom:0;" id="ina3221-grid">
        <div style="background:var(--bg-inset);padding:0.85rem;border-radius:6px;border:1px solid var(--border);" id="ina-ch1-box">
          <div style="font-size:0.75rem;color:var(--text-muted);text-transform:uppercase;">CH1 Solar Panel Input</div>
          <div style="font-size:1.35rem;font-weight:700;color:var(--solar);" id="ina-solar-pwr">-- mW</div>
          <div style="font-size:0.8rem;color:var(--text-muted);" id="ina-solar-details">-- V &bull; -- mA</div>
          <div style="font-size:0.72rem;color:var(--text-muted);margin-top:0.25rem;" id="ina-ch1-minmax">24h Min/Max: -- / --</div>
        </div>
        <div style="background:var(--bg-inset);padding:0.85rem;border-radius:6px;border:1px solid var(--border);display:none;" id="ina-ch2-box">
          <div style="font-size:0.75rem;color:var(--text-muted);text-transform:uppercase;">CH2 Battery / Aux</div>
          <div style="font-size:1.35rem;font-weight:700;color:var(--battery);" id="ina-ch2-pwr">-- mW</div>
          <div style="font-size:0.8rem;color:var(--text-muted);" id="ina-ch2-details">-- V &bull; -- mA</div>
          <div style="font-size:0.72rem;color:var(--text-muted);margin-top:0.25rem;" id="ina-ch2-minmax">24h Min/Max: -- / --</div>
        </div>
        <div style="background:var(--bg-inset);padding:0.85rem;border-radius:6px;border:1px solid var(--border);" id="ina-ch3-box">
          <div style="font-size:0.75rem;color:var(--text-muted);text-transform:uppercase;">CH3 Connected Load</div>
          <div style="font-size:1.35rem;font-weight:700;color:var(--timing);" id="ina-load-pwr">-- mW</div>
          <div style="font-size:0.8rem;color:var(--text-muted);" id="ina-load-details">-- V &bull; -- mA &bull; Res: -- &Omega;</div>
          <div style="font-size:0.72rem;color:var(--text-muted);margin-top:0.25rem;" id="ina-ch3-minmax">24h Min/Max: -- / --</div>
        </div>
      </div>
    </div>

    <!-- 3-Day 0:00 - 24:00 Diurnal Overlay Chart -->
    <div class="chart-section">
      <div class="chart-header">
        <div>
          <div class="chart-title">3-Day Diurnal Overlay (0:00 — 24:00)</div>
          <div class="subtitle">Comparing diurnal curves across the last 3 days (Y-axis auto-scaled to the last 3 days of data)</div>
        </div>
        <div class="btn-group" id="overlay-metric-toggle" style="flex-wrap:wrap;">
          <button class="active" data-metric="solar">Solar Voltage</button>
          <button data-metric="power">Solar Power</button>
          <button data-metric="lipo">LiPo Battery</button>
          <button data-metric="temp">Temperature</button>
          <button class="ina-metric-btn" data-metric="ina_ch1_ma" style="display:none;">CH1 Solar (mA)</button>
          <button class="ina-metric-btn" data-metric="ina_ch2_v" style="display:none;">CH2 Bat (V)</button>
          <button class="ina-metric-btn" data-metric="ina_ch2_ma" style="display:none;">CH2 Bat (mA)</button>
          <button class="ina-metric-btn" data-metric="ina_ch3_v" style="display:none;">CH3 Load (V)</button>
          <button class="ina-metric-btn" data-metric="ina_ch3_ma" style="display:none;">CH3 Load (mA)</button>
        </div>
      </div>
      <div class="chart-container">
        <canvas id="overlayChart"></canvas>
      </div>
    </div>

    <!-- 72-Hour Continuous Timeline History Chart -->
    <div class="chart-section">
      <div class="chart-header">
        <div>
          <div class="chart-title">Continuous Telemetry Timeline</div>
          <div class="subtitle" id="history-subtitle">Solar panel, LiPo battery voltage, and local enclosure temperature</div>
        </div>
        <div class="btn-group" id="history-range-toggle">
          <button class="active" data-range="recent" data-days="0">Recent (30)</button>
          <button data-range="day" data-days="1">1 Day</button>
          <button data-range="week" data-days="7">1 Week</button>
          <button data-range="14d" data-days="14">14 Days</button>
          <button data-range="month" data-days="30">1 Month</button>
        </div>
      </div>
      <div class="chart-container">
        <canvas id="historyChart"></canvas>
      </div>
    </div>

    <!-- 365-Day Annual Telemetry Heatmap -->
    <div class="chart-section" id="annual-heatmap-section">
      <div class="chart-header">
        <div>
          <div class="chart-title">📅 365-Day Telemetry Heatmap</div>
          <div class="subtitle" id="annual-heatmap-subtitle">Daily overview over the last 365 days (auto-scaled min/max)</div>
        </div>
        <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
          <div class="btn-group" id="annual-metric-toggle">
            <button class="active" data-metric="power" onclick="setAnnualMetric('power')">Solar Power</button>
            <button data-metric="lipo" onclick="setAnnualMetric('lipo')">LiPo Battery</button>
            <button data-metric="temp" onclick="setAnnualMetric('temp')">Temperature</button>
          </div>
          <div class="btn-group" id="annual-agg-toggle">
            <button class="active" data-agg="avg" onclick="setAnnualAgg('avg')">Average</button>
            <button data-agg="max" onclick="setAnnualAgg('max')">Maximum</button>
          </div>
        </div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.6rem;flex-wrap:wrap;gap:0.5rem;">
        <div style="font-size:0.8rem;color:var(--text-muted);" id="annual-minmax-summary">Min: -- &bull; Max: --</div>
        <div style="display:flex;align-items:center;gap:0.75rem;font-size:0.72rem;color:var(--text-muted);flex-wrap:wrap;">
          <span style="display:inline-flex;align-items:center;gap:0.25rem;"><span style="width:10px;height:10px;border-radius:2px;background:#21262d;border:1px solid var(--border);display:inline-block;"></span> No data</span>
          <span style="display:inline-flex;align-items:center;gap:0.25rem;"><span style="width:10px;height:10px;border-radius:2px;background:#0b0e14;border:1px dashed var(--border);display:inline-block;"></span> Not yet</span>
          <span id="annual-legend" style="display:inline-flex;align-items:center;gap:0.4rem;"></span>
        </div>
      </div>
      <div class="heatmap-container" id="annual-heatmap-container">
        <canvas id="annualHeatmapCanvas"></canvas>
        <div class="heatmap-tooltip" id="annualHeatmapTooltip"></div>
      </div>
    </div>

    <!-- Dedicated Battery Analytics Card & Calculated Autonomy -->
    <div class="chart-section" id="battery-analytics-card">
      <div class="chart-header">
        <div>
          <div class="chart-title">🔋 LiPo Battery Autonomy &amp; Voltage Trends</div>
          <div class="subtitle">Multi-range voltage tracking and real-time battery runtime estimation</div>
        </div>
        <div style="display:flex;gap:0.5rem;align-items:center;flex-wrap:wrap;">
          <button class="btn btn-sm" id="btn-toggle-battery-graph" onclick="toggleBatteryGraph()" style="background:var(--bg-raised);border:1px solid var(--border);color:var(--text);padding:0.35rem 0.75rem;border-radius:6px;cursor:pointer;font-size:0.8rem;">📉 Hide Trend Graph</button>
          <div class="btn-group" id="battery-range-toggle" style="display:inline-flex;">
            <button class="active" data-days="1">1 Day</button>
            <button data-days="7">7 Days</button>
            <button data-days="30">30 Days</button>
            <button data-days="365">365 Days</button>
          </div>
        </div>
      </div>

      <!-- Runtime Estimate Metrics Box -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:1rem;margin-bottom:1.25rem;">
        <div class="card" style="background:var(--bg-inset);padding:1rem;">
          <div class="card-label"><span>24-Hour Runtime Est.</span><span class="badge badge-green">1 Day</span></div>
          <div class="card-value" id="est-runtime-24h" style="font-size:1.35rem;font-weight:700;color:var(--battery);">-- Days</div>
          <div class="card-sub" id="est-drop-24h">&Delta;V: -- mV / 24h</div>
        </div>
        <div class="card" style="background:var(--bg-inset);padding:1rem;">
          <div class="card-label"><span>7-Day Trend Est.</span><span class="badge badge-blue">7 Days</span></div>
          <div class="card-value" id="est-runtime-7d" style="font-size:1.35rem;font-weight:700;color:var(--battery);">-- Days</div>
          <div class="card-sub" id="est-drop-7d">&Delta;V: -- mV / day avg</div>
        </div>
        <div class="card" style="background:var(--bg-inset);padding:1rem;">
          <div class="card-label"><span>30-Day Autonomy Est.</span><span class="badge badge-amber">30 Days</span></div>
          <div class="card-value" id="est-runtime-30d" style="font-size:1.35rem;font-weight:700;color:var(--battery);">-- Days</div>
          <div class="card-sub" id="est-drop-30d">&Delta;V: -- mV / day avg</div>
        </div>
      </div>

      <div id="battery-chart-collapse" style="display:block;">
        <div class="chart-container" style="height:280px;">
          <canvas id="batteryChart"></canvas>
        </div>
      </div>
    </div>

    <!-- Execution Cycle Benchmark Breakdown Chart -->
    <div class="chart-section">
      <div class="chart-header">
        <div>
          <div class="chart-title">Uplink Latency Distribution</div>
          <div class="subtitle" id="timing-subtitle">Stage durations: Sensor measurement, Wi-Fi association, DHCP IP, and TLS telemetry upload</div>
        </div>
        <div class="btn-group" id="benchmark-range-toggle">
          <button class="active" data-range="recent" data-days="0">Recent (30)</button>
          <button data-range="day" data-days="1">1 Day</button>
          <button data-range="week" data-days="7">1 Week</button>
          <button data-range="14d" data-days="14">14 Days</button>
          <button data-range="month" data-days="30">1 Month</button>
        </div>
      </div>
      <div class="chart-container">
        <canvas id="timingChart"></canvas>
      </div>

      <!-- Execution Stage Durations Summary -->
      <div class="bench-grid">
        <div class="bench-item">
          <div class="bench-val" id="bench-measure">-- ms</div>
          <div class="bench-label">Sensor Measure</div>
        </div>
        <div class="bench-item">
          <div class="bench-val" id="bench-wifi">-- ms</div>
          <div class="bench-label">Wi-Fi Connect</div>
        </div>
        <div class="bench-item">
          <div class="bench-val" id="bench-ip">-- ms</div>
          <div class="bench-label">IP DHCP</div>
        </div>
        <div class="bench-item">
          <div class="bench-val" id="bench-dns">-- ms</div>
          <div class="bench-label">DNS Lookup</div>
        </div>
        <div class="bench-item">
          <div class="bench-val" id="bench-tcp">-- ms</div>
          <div class="bench-label">TCP Handshake</div>
        </div>
        <div class="bench-item">
          <div class="bench-val" id="bench-tls">-- ms</div>
          <div class="bench-label">TLS Handshake</div>
        </div>
        <div class="bench-item">
          <div class="bench-val" id="bench-post">-- ms</div>
          <div class="bench-label">POST &amp; Server</div>
        </div>
        <div class="bench-item">
          <div class="bench-val" id="bench-total">-- ms</div>
          <div class="bench-label">Total Active Time</div>
        </div>
      </div>
    </div>

    <!-- RF & BLE Activity Monitor Heatmap -->
    <div class="chart-section" id="rf-monitor-section" style="display: none;">
      <div class="chart-header" style="cursor: pointer;" onclick="toggleRfMonitor(event)">
        <div>
          <div class="chart-title">
            <span>📡 2.4 GHz RF &amp; BLE Environmental Activity Monitor</span>
            <span class="badge badge-amber" style="margin-left:0.5rem; font-size:0.75rem;">Mode 3 / Monitor</span>
          </div>
          <div class="subtitle" id="rf-subtitle">Today's 2.4 GHz channels (1–13, BLE) and 7-day diurnal trend comparison</div>
        </div>
        <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;" onclick="event.stopPropagation()">
          <div class="btn-group" id="rf-days-toggle" title="Select multi-day history range">
            <button class="active" data-rf-days="7" onclick="setRfDays(7)">7D</button>
            <button data-rf-days="14" onclick="setRfDays(14)">14D</button>
            <button data-rf-days="28" onclick="setRfDays(28)">28D</button>
          </div>
          <div class="btn-group" id="rf-mode-toggle" title="Toggle between 30-minute Peak and Average visualization">
            <button class="active" data-rf-mode="peak" onclick="setRfDisplayMode('peak')">Peak</button>
            <button data-rf-mode="avg" onclick="setRfDisplayMode('avg')">Average</button>
          </div>
          <select id="rf-palette-select" class="palette-select" onchange="changeRfPalette(this.value)" title="Heatmap Color Scheme">
            <option value="inferno">Inferno</option>
            <option value="viridis">Viridis</option>
            <option value="turbo">Turbo / Rainbow</option>
            <option value="amber" selected>Amber / Solar</option>
          </select>
          <button class="collapse-toggle-btn" id="rf-collapse-btn" onclick="toggleRfMonitor(event)" title="Toggle section">▼</button>
        </div>
      </div>

      <div id="rf-monitor-body">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.6rem; flex-wrap:wrap; gap:0.5rem;">
          <div style="font-size:0.8rem; color:var(--text-muted);" id="rf-legend-title">Wi-Fi &amp; BLE Environmental Radio Activity</div>
          <div class="heatmap-legend" id="rf-legend" style="display:flex; align-items:center; gap:0.5rem;"></div>
        </div>
        <div class="heatmap-container" id="rf-heatmap-container">
          <canvas id="rfHeatmapCanvas"></canvas>
          <div class="heatmap-tooltip" id="rfHeatmapTooltip"></div>
        </div>

        <div class="bench-grid" style="margin-top: 1rem;">
          <div class="bench-item">
            <div class="bench-val" id="rf-busiest-ch">--</div>
            <div class="bench-label" id="rf-busiest-ch-label">Busiest Channel</div>
          </div>
          <div class="bench-item">
            <div class="bench-val" id="rf-max-pkts">-- pkts</div>
            <div class="bench-label" id="rf-max-pkts-label">Peak Wi-Fi Activity</div>
          </div>
          <div class="bench-item">
            <div class="bench-val" id="rf-ble-count">--</div>
            <div class="bench-label" id="rf-ble-count-label">Max BLE Devices</div>
          </div>
          <div class="bench-item">
            <div class="bench-val" id="rf-cleanest-ch">--</div>
            <div class="bench-label" id="rf-cleanest-ch-label">Cleanest Channel</div>
          </div>
        </div>
      </div>
    </div>

    <footer>
      <p>ESP32 Solar Telemetry Fleet &bull; Minimal SPIFFS &bull; Dual OTA &bull; Cloudflare Edge &amp; D1 Database</p>
      <p>
        <a href="https://github.com/kreier/solar" target="_blank">kreier/solar on GitHub</a> &bull;
        <span>Website v1.3.3</span> &bull;
        <span>Firmware v<span id="fw-version">1.3.3</span> (Stable)</span> &bull;
        <span class="badge badge-green" style="padding:0.1rem 0.4rem;">v1.3.3</span> &bull;
        <a href="javascript:void(0)" onclick="openFlashModal()">Web Firmware Flasher</a>
      </p>
    </footer>
  </div>

  <!-- Firmware Flasher Modal Dialog -->
  <div id="flashModal" class="modal-backdrop" onclick="onModalBackdropClick(event)">
    <div class="modal-window" onclick="event.stopPropagation()">
      <div class="modal-header">
        <div class="modal-title">
          <span>⚡ Web Firmware Installer</span>
          <span class="badge badge-green" id="modal-ver-badge">v1.3.3 Stable</span>
        </div>
        <button class="modal-close-btn" onclick="closeFlashModal()" title="Close dialog">✕</button>
      </div>

      <div class="modal-tabs">
        <button id="tabBtnSmartOTA" class="modal-tab-btn active" onclick="switchFlashTab('smartota')">🔍 Investigate &amp; Dual-OTA Manager</button>
        <button id="tabBtnWebSerial" class="modal-tab-btn" onclick="switchFlashTab('webserial')">🧹 Factory Clean Flash</button>
        <button id="tabBtnBinaries" class="modal-tab-btn" onclick="switchFlashTab('binaries')">Direct Binaries &amp; CLI</button>
      </div>

      <div class="modal-body">
                        <!-- Tab 0: Smart Dual-OTA & Partition Inspector -->
        <div id="flashTabSmartOTA">
          <div style="background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.25);border-radius:8px;padding:0.75rem 1rem;margin-bottom:1rem;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">
            <div>
              <div style="font-weight:600;font-size:0.9rem;color:#7dd3fc;">🔍 ESP32 Dual-OTA &amp; Partition Inspector</div>
              <div style="font-size:0.78rem;color:var(--text-muted);" id="otaInspectorSub">Connect to inspect active boot slots, view serial logs, and safely update firmware without erasing NVS.</div>
            </div>
            <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
              <button id="btnConnectInspect" class="btn btn-primary" onclick="connectAndInspect()" style="padding:0.4rem 0.85rem;font-size:0.82rem;">🔍 Connect &amp; Inspect</button>
              <button id="btnToggleSerialTerm" class="btn btn-secondary" onclick="openSerialMonitor()" style="padding:0.4rem 0.85rem;font-size:0.82rem;">📟 Serial Monitor</button>
              <button id="btnDisconnectInspect" class="btn btn-secondary" onclick="disconnectInspector()" style="display:none;padding:0.4rem 0.85rem;font-size:0.82rem;">Disconnect</button>
            </div>
          </div>

          <div id="otaInspectStatus" style="font-size:0.82rem;margin-bottom:0.75rem;color:var(--text-muted);display:none;padding:0.5rem 0.8rem;border-radius:6px;"></div>

          <!-- Built-in Serial Console Terminal -->
          <div id="otaSerialTermCard" style="display:none;background:var(--bg-inset);border:1px solid var(--border);border-radius:8px;padding:0.75rem;margin-bottom:1rem;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.5rem;flex-wrap:wrap;gap:0.5rem;">
              <div style="font-weight:600;font-size:0.82rem;color:#38bdf8;">📟 ESP32 Live Serial Console (115200 baud)</div>
              <div style="display:flex;gap:0.35rem;align-items:center;flex-wrap:wrap;">
                <label style="font-size:0.75rem;color:var(--text-muted);display:flex;align-items:center;gap:0.25rem;margin-right:0.2rem;">
                  <input type="checkbox" id="otaSerialAutoScroll" checked> Auto-scroll
                </label>
                <button class="btn btn-secondary" onclick="resetBoardSerial(false)" title="Normal restart: pulses EN with IO0 HIGH to run installed application" style="padding:0.25rem 0.5rem;font-size:0.75rem;color:#10b981;">🔄 Reset Device</button>
                <button class="btn btn-secondary" onclick="resetBoardSerial(true)" title="Bootloader restart: pulses EN with IO0 LOW to enter ROM Download Mode for flashing" style="padding:0.25rem 0.5rem;font-size:0.75rem;color:#f59e0b;">⚡ Bootloader</button>
                <button class="btn btn-secondary" onclick="downloadSerialLogs()" title="Download captured console logs as a text file" style="padding:0.25rem 0.5rem;font-size:0.75rem;color:#38bdf8;">📥 Download Logs</button>
                <button class="btn btn-secondary" onclick="document.getElementById('otaSerialLogs').textContent=''" style="padding:0.25rem 0.5rem;font-size:0.75rem;">Clear</button>
                <button class="btn btn-secondary" onclick="closeSerialMonitor()" style="padding:0.25rem 0.5rem;font-size:0.75rem;color:#ef4444;">Close</button>
              </div>
            </div>
            <pre id="otaSerialLogs" style="background:#010409;color:#58a6ff;padding:0.75rem;border-radius:6px;font-family:monospace;font-size:0.78rem;line-height:1.4;height:380px;min-height:220px;max-height:650px;resize:vertical;overflow-y:auto;white-space:pre-wrap;word-break:break-all;margin:0 0 0.5rem 0;border:1px solid var(--bg-raised);"></pre>
            <div style="display:flex;gap:0.5rem;">
              <input type="text" id="otaSerialInput" placeholder="Send serial command (e.g. OTA, STATUS, HELP)..." style="flex:1;font-size:0.8rem;padding:0.35rem 0.6rem;background:var(--card-bg);border:1px solid var(--border);border-radius:6px;color:var(--text);" onkeydown="if(event.key==='Enter')sendSerialCommand()">
              <button class="btn btn-primary" onclick="sendSerialCommand()" style="padding:0.35rem 0.75rem;font-size:0.8rem;">Send</button>
            </div>
          </div>

          <!-- Inspector Device Info (Visible once connected) -->
          <div id="otaDeviceInfoCard" style="display:none;background:var(--card-bg);border:1px solid var(--border);border-radius:8px;padding:0.75rem 1rem;margin-bottom:1rem;">
            <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(130px, 1fr));gap:0.75rem;font-size:0.8rem;">
              <div><span style="color:var(--text-muted);">Chip:</span> <b id="devChipName">-</b></div>
              <div><span style="color:var(--text-muted);">Flash Size:</span> <b id="devFlashSize">-</b></div>
              <div><span style="color:var(--text-muted);">MAC:</span> <b id="devMacAddr">-</b></div>
              <div><span style="color:var(--text-muted);">Current Active Boot:</span> <b id="devActiveSlotBadge" style="color:#10b981;">Bank 0 (app0)</b></div>
            </div>
          </div>

          <!-- Dual-Bank Slot Comparison -->
          <div id="otaSlotsGrid" style="display:none;grid-template-columns:1fr 1fr;gap:0.75rem;margin-bottom:1rem;">
            <!-- Bank 0 (app0) -->
            <div id="cardSlot0" style="background:var(--card-bg);border:1px solid var(--border);border-radius:8px;padding:0.85rem;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.4rem;">
                <b style="font-size:0.9rem;">Slot 0 (app0)</b>
                <span id="badgeSlot0" class="badge badge-green" style="cursor:pointer;" onclick="setActiveSlotBadge(0)" title="Click to manually mark active">ACTIVE (Booting)</span>
              </div>
              <div style="font-size:0.75rem;color:var(--text-muted);margin-bottom:0.5rem;" id="rangeSlot0">Offset: 0x20000</div>
              <div style="background:rgba(255,255,255,0.03);border-radius:6px;padding:0.5rem;margin-bottom:0.6rem;font-size:0.8rem;">
                <div><span style="color:var(--text-muted);">Firmware:</span> <b id="fwSlot0" style="color:var(--accent);">Detecting / Saved</b></div>
                <div style="font-size:0.72rem;color:var(--text-muted);margin-top:0.2rem;" id="descSlot0">Primary Application Partition</div>
              </div>
              <button id="btnSwitchSlot0" class="btn btn-secondary" onclick="switchBootSlot(0)" style="width:100%;font-size:0.78rem;padding:0.45rem;">
                🔄 Boot from Slot 0 (Revert)
              </button>
            </div>

            <!-- Bank 1 (app1) -->
            <div id="cardSlot1" style="background:var(--card-bg);border:1px solid var(--border);border-radius:8px;padding:0.85rem;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.4rem;">
                <b style="font-size:0.9rem;">Slot 1 (app1)</b>
                <span id="badgeSlot1" class="badge badge-gray" style="cursor:pointer;" onclick="setActiveSlotBadge(1)" title="Click to manually mark active">INACTIVE</span>
              </div>
              <div style="font-size:0.75rem;color:var(--text-muted);margin-bottom:0.5rem;" id="rangeSlot1">Offset: 0x200000 / 0x420000</div>
              <div style="background:rgba(255,255,255,0.03);border-radius:6px;padding:0.5rem;margin-bottom:0.6rem;font-size:0.8rem;">
                <div><span style="color:var(--text-muted);">Firmware:</span> <b id="fwSlot1" style="color:var(--accent);">Detecting / Saved</b></div>
                <div style="font-size:0.72rem;color:var(--text-muted);margin-top:0.2rem;" id="descSlot1">Secondary Application Partition</div>
              </div>
              <button id="btnSwitchSlot1" class="btn btn-secondary" onclick="switchBootSlot(1)" style="width:100%;font-size:0.78rem;padding:0.45rem;">
                🔄 Boot from Slot 1 (Revert)
              </button>
            </div>
          </div>

          <!-- Non-Destructive Update Flasher -->
          <div id="otaFlashActionCard" style="display:none;background:rgba(16,185,129,0.06);border:1px solid rgba(16,185,129,0.25);border-radius:8px;padding:0.85rem;margin-bottom:1rem;">
            <div style="font-weight:600;font-size:0.85rem;color:#6ee7b7;margin-bottom:0.3rem;">⚡ Flash Update over USB (Non-Destructive Dual-OTA)</div>
            <div style="font-size:0.75rem;color:var(--text-muted);margin-bottom:0.6rem;">
              Directly flashes into the chosen partition slot. Preserves bootloader, partition table, and NVS Wi-Fi credentials. Automatically points otadata boot pointer to the updated slot.
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem;margin-bottom:0.6rem;">
              <div>
                <label style="font-size:0.72rem;color:var(--text-muted);display:block;margin-bottom:0.2rem;">Target Slot:</label>
                <select id="targetSlotSelect" style="width:100%;font-size:0.82rem;padding:0.4rem;background:var(--bg-inset);color:var(--text);border:1px solid var(--border);border-radius:6px;">
                  <option value="1" selected>Slot 1 (app1 - Recommended, preserves Slot 0)</option>
                  <option value="0">Slot 0 (app0)</option>
                </select>
              </div>
              <div>
                <label style="font-size:0.72rem;color:var(--text-muted);display:block;margin-bottom:0.2rem;">Firmware Version:</label>
                <select id="otaFwSelect" style="width:100%;font-size:0.82rem;padding:0.4rem;background:var(--bg-inset);color:var(--text);border:1px solid var(--border);border-radius:6px;">
                  <option value="1.3.3" selected>v1.3.3 Stable (Latest: S2 Battery Deep Sleep, EXT0/Touch Guard, Debounce &amp; NVS 24h Energy)</option>
                <option value="1.3.2">v1.3.2 Stable (S2 8MB PSRAM, NVS Flash Ring Buffer &amp; Mode 1 Deep Sleep)</option>
                <option value="1.3.1">v1.3.1 Stable (Chunked TLS POST, S2 Mode 3 &amp; INA3221 CH1 Fix)</option>
                <option value="1.3.0">v1.3.0 Stable (2-min Daytime Solar, ESP32-S2, 365d Heatmap)</option>
                  <option value="1.2.3-canary">v1.2.3 Canary (2-min Daytime Solar &amp; 14d/28d UI)</option>
                  <option value="1.2.2-canary">v1.2.2 Canary (50.6s INA3221 Hardware Averaging)</option>
                  <option value="1.2.1-canary">v1.2.1 Canary (10-Cycle INA3221 Averaging)</option>
                  <option value="1.2.0-canary">v1.2.0 Canary (Bidirectional INA3221 Current, CH2/CH3 Curves)</option>
                  <option value="1.1.13-canary">v1.1.13 Canary (Wi-Fi Fallback, Ring Buffer, Live Last Seen)</option>
                  <option value="1.1.13">v1.1.13 Stable</option>
                  <option value="1.1.11-canary">v1.1.11 Canary (RF Congestion Bar Graph, Rolling 24h)</option>
                  <option value="1.1.9-canary">v1.1.9 Canary (CH 12-13 VN, 48Ω Load)</option>
                  <option value="1.1.8-canary">v1.1.8 Canary</option>
                  <option value="1.1.7-canary">v1.1.7 Canary</option>
                  <option value="1.1.6-canary">v1.1.6 Canary</option>
                  <option value="1.1.5">v1.1.5 Stable</option>
                  <option value="1.1.4">v1.1.4 Stable</option>
                  <option value="1.0.2">v1.0.2 Stable (Legacy)</option>
                </select>
              </div>
            </div>
            <button id="btnStartSmartFlash" class="btn btn-primary" onclick="startSmartFlash()" style="width:100%;padding:0.5rem;font-size:0.82rem;background:#10b981;border-color:#10b981;">
              ⚡ Flash Selected Slot &amp; Reboot
            </button>
            <!-- Progress Bar -->
            <div id="otaProgressWrapper" style="display:none;margin-top:0.75rem;">
              <div style="display:flex;justify-content:space-between;font-size:0.75rem;margin-bottom:0.25rem;">
                <span id="otaProgressLabel">Writing...</span>
                <span id="otaProgressPercent">0%</span>
              </div>
              <div style="background:rgba(255,255,255,0.1);border-radius:4px;height:8px;overflow:hidden;">
                <div id="otaProgressBar" style="width:0%;height:100%;background:#10b981;transition:width 0.2s;"></div>
              </div>
            </div>
          </div>

          <!-- Partition Table Display (Collapsible) -->
          <details id="otaPartDetails" style="display:none;background:var(--card-bg);border:1px solid var(--border);border-radius:8px;padding:0.5rem 0.85rem;margin-bottom:1rem;">
            <summary style="font-size:0.8rem;font-weight:600;cursor:pointer;color:var(--text-muted);">📋 View Complete Flash Partition Scheme</summary>
            <div style="overflow-x:auto;margin-top:0.5rem;">
              <table style="width:100%;font-size:0.75rem;border-collapse:collapse;text-align:left;">
                <thead>
                  <tr style="border-bottom:1px solid var(--border);color:var(--text-muted);">
                    <th style="padding:0.3rem;">Name</th>
                    <th style="padding:0.3rem;">Type</th>
                    <th style="padding:0.3rem;">Offset</th>
                    <th style="padding:0.3rem;">Size</th>
                  </tr>
                </thead>
                <tbody id="otaPartTableBody"></tbody>
              </table>
            </div>
          </details>
        </div>

<!-- Tab 1: Web Serial Install -->
        <div id="flashTabWebSerial" style="display:none;">
          <div id="serialStatusBanner" class="serial-status-banner supported">
            <div>
              <span id="serialStatusIcon">✅</span>
              <span id="serialStatusText">Web Serial API is supported in your browser! (Chrome, Edge, Brave, Opera)</span>
            </div>
          </div>

          <!-- Board & Version Selection Controls -->
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;margin-bottom:1rem;">
            <div>
              <label style="display:block;font-size:0.8rem;font-weight:600;margin-bottom:0.3rem;color:var(--text-muted);">Target Microcontroller Board:</label>
              <select id="flasherBoardSelect" style="width:100%;" onchange="updateFlasherManifest()">
                <option value="esp32" selected>ESP32 (WEMOS LOLIN32 / DevKit 4MB Flash)</option>
                <option value="esp32s2">ESP32-S2 (LilyGO T-Display S2 v1.1 4MB Flash)</option>
                <option value="esp32s3">ESP32-S3 (16MB Flash, 4MB OTA, LittleFS)</option>
                <option value="esp32c5">ESP32-C5 (Dual-Band 2.4/5GHz Wi-Fi 6)</option>
              </select>
            </div>
            <div>
              <label style="display:block;font-size:0.8rem;font-weight:600;margin-bottom:0.3rem;color:var(--text-muted);">Firmware Release Channel:</label>
              <select id="flasherVerSelect" style="width:100%;" onchange="updateFlasherManifest()">
                <option value="1.3.3" selected>v1.3.3 Stable (Latest: S2 Battery Deep Sleep, EXT0/Touch Guard, Debounce &amp; NVS 24h Energy)</option>
                <option value="1.3.2">v1.3.2 Stable (S2 8MB PSRAM, NVS Flash Ring Buffer &amp; Mode 1 Deep Sleep)</option>
                <option value="1.3.1">v1.3.1 Stable (Chunked TLS POST, S2 Mode 3 &amp; INA3221 CH1 Fix)</option>
                <option value="1.3.0">v1.3.0 Stable (2-min Daytime Solar, ESP32-S2, 365d Heatmap)</option>
                <option value="1.2.3-canary">v1.2.3 Canary (2-min Daytime Solar &amp; 14d/28d UI)</option>
                <option value="1.2.1-canary">v1.2.1 Canary (10-Cycle INA3221 Averaging)</option>
                <option value="1.2.0-canary">v1.2.0 Canary (Bidirectional INA3221 Current, CH2/CH3 Curves)</option>
                <option value="1.1.13-canary">v1.1.13 Canary (Wi-Fi Fallback, Ring Buffer, Live Last Seen)</option>
                <option value="1.1.13">v1.1.13 Stable</option>
                <option value="1.1.11-canary">v1.1.11 Canary (RF Congestion Bar Graph, Rolling 24h Spectrum)</option>
                <option value="1.1.9-canary">v1.1.9 Canary (Channels 12-13 VN Wi-Fi, 48Ω Static Ohmic Power)</option>
                <option value="1.1.8-canary">v1.1.8 Canary (Robust Multi-Manifest, Non-Destructive Update, Coredump Partition)</option>
                <option value="1.1.7-canary">v1.1.7 Canary (INA3221 CH2, Solar Power Telemetry, LiPo Autonomy Analytics)</option>
                <option value="1.1.6-canary">v1.1.6 Canary (S3 USB Update Bootloader, Soft-AP Verbose, Phy My Hung)</option>
                <option value="1.1.5">v1.1.5 Stable (Production: Reset OTA, Auto-scale, INA3221 3-CH)</option>
                <option value="1.1.4">v1.1.4 Stable</option>
                <option value="1.0.2">v1.0.2 Stable (Legacy)</option>
              </select>
            </div>
          </div>

          <div style="margin: 0.75rem 0 0.5rem; font-size: 0.85rem; color: var(--text-muted);">
            Choose your installation mode:
          </div>

          <!-- Mode Radio Selection -->
          <div style="display: flex; gap: 0.75rem; flex-wrap: wrap; margin-bottom: 0.75rem;">
            <label id="modeCleanLabel" class="mode-card active" onclick="setFlashMode('clean')">
              <input type="radio" name="flashModeRadio" value="clean" checked style="margin-top: 0.2rem;">
              <div>
                <div class="mode-title">🧹 Clean Install (Full Firmware &amp; Erase Device)</div>
                <div class="mode-desc">For new or unconfigured boards. Installs bootloader, partitions, boot_app0, and app image. Prompts before formatting flash.</div>
              </div>
            </label>

            <label id="modeUpdateLabel" class="mode-card" onclick="setFlashMode('update')">
              <input type="radio" name="flashModeRadio" value="update" style="margin-top: 0.2rem;">
              <div>
                <div class="mode-title">⚡ Update Firmware (Keep Settings &amp; Data)</div>
                <div class="mode-desc">Flashes bootloader, partitions, otadata, and app. Preserves Wi-Fi credentials, tokens, and NVS configuration. In the installer prompt, leave <b>"Erase device" unchecked</b>.</div>
              </div>
            </label>
          </div>

          <div id="updatePreserveNotice" style="display:none; margin-bottom:1rem; padding:0.6rem 0.85rem; border-radius:8px; background:rgba(56,189,248,0.1); border:1px solid rgba(56,189,248,0.3); font-size:0.8rem; color:#7dd3fc; line-height:1.4;">
            💡 <strong>Preserving Settings:</strong> When the ESP Web Tools dialog opens, <strong>leave the "Erase device" checkbox UNCHECKED</strong>. This updates your bootloader, partitions, and application code while keeping your stored Wi-Fi credentials, tokens, and NVS calibration untouched!
          </div>

          <!-- ESP Web Install Button -->
          <div class="install-button-wrapper">
            <esp-web-install-button id="espWebInstallBtn" manifest="manifest.json">
              <button slot="activate" class="install-action-btn" id="espActivateBtn">
                ⚡ Connect Board &amp; Flash Firmware
              </button>
              <span slot="unsupported" style="color:var(--temp);font-size:0.875rem;font-weight:600;">
                ⚠️ Web Serial is not supported in this browser. Please use Chrome, Edge, Brave, or Opera on desktop.
              </span>
              <span slot="not-allowed" style="color:var(--temp);font-size:0.875rem;font-weight:600;">
                ⚠️ Web Serial requires an HTTPS secure connection.
              </span>
            </esp-web-install-button>
          </div>

          <div class="flash-guide-card" style="margin-top: 1rem;">
            <div style="font-weight: 600; font-size: 0.85rem; margin-bottom: 0.4rem;">Quick Flashing Steps:</div>
            <ol style="padding-left: 1.25rem; font-size: 0.8rem; color: var(--text-muted); display: flex; flex-direction: column; gap: 0.3rem;">
              <li>Connect your board (ESP32 / ESP32-S3 / ESP32-C5) to your computer with a USB data cable.</li>
              <li>Click the button above and select your serial port (e.g. <code>CP210x</code>, <code>CH340</code>, or <code>USB JTAG/CDC</code>).</li>
              <li>In <strong>Clean Install</strong> mode, confirm flash erase. In <strong>Update</strong> mode, existing settings are preserved.</li>
              <li>Wait for flashing to reach 100%. The node will reboot automatically into normal operation!</li>
            </ol>
          </div>
        </div>

        <!-- Tab 2: Direct Binaries & CLI -->
        <div id="flashTabBinaries" style="display: none;">
          <div style="font-size: 0.85rem; color: var(--text-muted); margin-bottom: 0.75rem;">
            Download compiled binary files for manual flashing with <code>esptool.py</code> or PlatformIO across all supported architectures:
          </div>

          <div class="bin-grid">
            <a href="firmware/firmware-esp32-merged.bin" download class="bin-card">
              <div>
                <div style="font-weight: 600; font-size: 0.85rem;">firmware-esp32-merged.bin (ESP32 DevKit / LOLIN32)</div>
                <div style="font-size: 0.75rem; color: var(--text-muted);">Complete merged flash image at offset 0x0 (Standard 4MB Minimal SPIFFS)</div>
              </div>
              <span class="badge badge-amber">Download</span>
            </a>

            <a href="firmware/firmware-esp32s3-merged.bin" download class="bin-card">
              <div>
                <div style="font-weight: 600; font-size: 0.85rem;">firmware-esp32s3-merged.bin (ESP32-S3 16MB)</div>
                <div style="font-size: 0.75rem; color: var(--text-muted);">Dual 4MB OTA partitions with 8MB LittleFS at offset 0x0</div>
              </div>
              <span class="badge badge-blue">Download</span>
            </a>

            <a href="firmware/firmware-esp32c5-merged.bin" download class="bin-card">
              <div>
                <div style="font-weight: 600; font-size: 0.85rem;">firmware-esp32c5-merged.bin (ESP32-C5 Wi-Fi 6)</div>
                <div style="font-size: 0.75rem; color: var(--text-muted);">Dual-band 2.4/5GHz Wi-Fi 6 image at offset 0x0</div>
              </div>
              <span class="badge badge-purple">Download</span>
            </a>

            <a href="firmware/firmware.bin" download class="bin-card">
              <div>
                <div style="font-weight: 600; font-size: 0.85rem;">firmware.bin (OTA Application Binary Only)</div>
                <div style="font-size: 0.75rem; color: var(--text-muted);">Flash at 0x10000 or use for Over-The-Air HTTP update</div>
              </div>
              <span class="badge badge-green">Download</span>
            </a>
          </div>

          <div style="margin-top: 1.25rem;">
            <div style="font-weight: 600; font-size: 0.85rem; margin-bottom: 0.3rem;">CLI Flash Command (esptool):</div>
            <div class="cli-box">
esptool.py --chip esp32 --port /dev/ttyUSB0 --baud 921600 write_flash 0x0 firmware-esp32-merged.bin
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- Station Settings & Admin Login Modal -->
  <div id="settingsModal" class="modal-backdrop" onclick="onSettingsModalBackdropClick(event)">
    <div class="modal-window" onclick="event.stopPropagation()" style="max-width: 600px;">
      <!-- Modal Header (Adapts dynamically to login vs settings) -->
      <div class="modal-header">
        <div class="modal-title" style="display: flex; align-items: center; justify-content: space-between; width: 100%; margin-right: 0.5rem;">
          <div style="display: flex; align-items: center; gap: 0.5rem;">
            <span id="settings-title-text">⚙️ Station Settings</span>
            <span class="badge badge-blue" id="settings-station-badge">Station</span>
          </div>
          <button type="button" id="admin-logout-btn" onclick="logoutAdmin()" style="display: none; font-size: 0.75rem; padding: 0.25rem 0.6rem; background: rgba(255,255,255,0.08); border: 1px solid var(--border); color: var(--text-muted); cursor: pointer; border-radius: 4px;">🚪 Log Out</button>
        </div>
        <button class="modal-close-btn" onclick="closeSettingsModal()" title="Close dialog">✕</button>
      </div>

      <div class="modal-body" style="padding: 1.5rem;">
        <!-- 1. Admin Login View (Shown when not authenticated) -->
        <div id="settings-login-view" style="display: none; flex-direction: column; gap: 1.1rem;">
          <div style="font-size: 0.85rem; color: var(--text-muted); line-height: 1.45;">
            Administrator credentials are required to configure station operating modes, manage device parameters, prune records, or delete stations.
          </div>

          <div id="admin-login-error" style="display: none; background: rgba(239, 68, 68, 0.15); border: 1px solid #ef4444; color: #fca5a5; padding: 0.6rem 0.8rem; border-radius: 6px; font-size: 0.85rem;"></div>

          <div>
            <label style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); display: block; margin-bottom: 0.35rem;">Username</label>
            <input type="text" id="admin-username" placeholder="Enter admin username" autocomplete="username" style="width: 100%; background: var(--bg); border: 1px solid var(--border); border-radius: 6px; padding: 0.55rem 0.8rem; color: var(--text);" onkeydown="if(event.key==='Enter') submitAdminLogin()">
          </div>

          <div>
            <label style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); display: block; margin-bottom: 0.35rem;">Password</label>
            <input type="password" id="admin-password" placeholder="Enter admin password" autocomplete="current-password" style="width: 100%; background: var(--bg); border: 1px solid var(--border); border-radius: 6px; padding: 0.55rem 0.8rem; color: var(--text);" onkeydown="if(event.key==='Enter') submitAdminLogin()">
          </div>

          <div style="display: flex; justify-content: flex-end; gap: 0.75rem; margin-top: 0.5rem;">
            <button type="button" class="btn-sm" onclick="closeSettingsModal()" style="padding: 0.5rem 1rem;">Cancel</button>
            <button type="button" id="admin-login-btn" class="btn-sm" onclick="submitAdminLogin()" style="background: var(--solar); color: #000; font-weight: 700; border: none; padding: 0.5rem 1.25rem; display: flex; align-items: center; gap: 0.4rem;">
              <span>🔑 Sign In</span>
            </button>
          </div>
        </div>

        <!-- 2. Station Configuration View (Shown when authenticated) -->
        <div id="settings-config-view" style="display: none; flex-direction: column; gap: 1.25rem;">
          <!-- General Station Info & Config -->
          <div>
            <label style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); display: block; margin-bottom: 0.35rem;">Station ID</label>
            <input type="text" id="settings-station-id" readonly style="width: 100%; background: var(--bg-inset); border: 1px solid var(--border); border-radius: 6px; padding: 0.5rem 0.8rem; color: var(--text-muted); font-family: monospace;">
          </div>

          <div>
            <label style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); display: block; margin-bottom: 0.35rem;">Location</label>
            <input type="text" id="settings-location" placeholder="e.g. Roof Top, District 7" style="width: 100%; background: var(--bg); border: 1px solid var(--border); border-radius: 6px; padding: 0.5rem 0.8rem; color: var(--text);">
          </div>

          <div>
            <label style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); display: block; margin-bottom: 0.35rem;">Operational Mode (Synchronized via OTA check)</label>
            <select id="settings-power-mode" style="width: 100%; background: var(--bg); border: 1px solid var(--border); border-radius: 6px; padding: 0.5rem 0.8rem; color: var(--text);">
              <option value="0">0. Low Power (Deep Sleep, 2m day / 10m night, 1h Wi-Fi burst upload, 24h OTA)</option>
              <option value="1">1. Active (Deep Sleep / USB-Active, 30s sample, 10m avg upload, 1h OTA)</option>
              <option value="2">2. Verbose (Active + 30s serial diagnostics)</option>
              <option value="3">3. Monitor (Active + 2.4GHz RF &amp; BLE occupancy scan)</option>
            </select>
          </div>

          <div>
            <label style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); display: block; margin-bottom: 0.35rem;">Solar Ohmic Load (Ω) (For stations without INA3221)</label>
            <input type="number" step="0.1" min="1" max="1000" id="settings-static-load" placeholder="48.0" style="width: 100%; background: var(--bg); border: 1px solid var(--border); border-radius: 6px; padding: 0.5rem 0.8rem; color: var(--text);">
            <div style="font-size: 0.72rem; color: var(--text-muted); margin-top: 0.25rem;">Used to derive solar power (P = V² / R) when no INA3221 is installed. Preset to 48.0 Ω. Synchronized on OTA check.</div>
          </div>

          <div style="display: flex; flex-direction: column; gap: 0.6rem;">
            <label class="checkbox-label" style="display: flex; align-items: center; gap: 0.5rem; cursor: pointer;">
              <input type="checkbox" id="settings-enable-lipo" value="1" style="width: auto;">
              <span>Enable LiPo Battery Voltage Telemetry</span>
            </label>
            <label class="checkbox-label" style="display: flex; align-items: center; gap: 0.5rem; cursor: pointer;">
              <input type="checkbox" id="settings-is-canary" value="1" style="width: auto;">
              <span>Accept Canary Firmware Releases (v1.1.4-canary OTA)</span>
            </label>
          </div>

          <div>
            <label style="font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); display: block; margin-bottom: 0.35rem;">Target Firmware Version Override (Optional)</label>
            <input type="text" id="settings-target-version" placeholder="Leave blank for automatic release channel default" style="width: 100%; background: var(--bg); border: 1px solid var(--border); border-radius: 6px; padding: 0.5rem 0.8rem; color: var(--text);">
          </div>

          <div style="display: flex; justify-content: flex-end; gap: 0.75rem; margin-top: 0.5rem;">
            <button type="button" class="btn-sm" onclick="closeSettingsModal()" style="padding: 0.5rem 1rem;">Cancel</button>
            <button type="button" class="btn-sm" onclick="saveStationSettings()" style="background: var(--solar); color: #000; font-weight: 700; border: none; padding: 0.5rem 1.25rem;">💾 Save Settings</button>
          </div>

          <!-- Prune Telemetry Data Section -->
          <div style="border-top: 1px solid var(--border); padding-top: 1.25rem; margin-top: 0.5rem;">
            <div style="font-size: 0.95rem; font-weight: 600; color: var(--solar); margin-bottom: 0.35rem;">🧹 Prune Telemetry Records</div>
            <div style="font-size: 0.8rem; color: var(--text-muted); margin-bottom: 0.75rem;">Free database space by purging historical telemetry points older than a specified duration:</div>
            <div style="display: flex; gap: 0.75rem; align-items: center;">
              <select id="prune-older-than" style="flex: 1; background: var(--bg); border: 1px solid var(--border); border-radius: 6px; padding: 0.5rem 0.8rem; color: var(--text);">
                <option value="2">Older than 2 days</option>
                <option value="7">Older than 7 days</option>
                <option value="14">Older than 14 days</option>
                <option value="30">Older than 30 days</option>
              </select>
              <button type="button" onclick="pruneStationTelemetry()" style="background: #374151; color: var(--text); border: 1px solid var(--border); padding: 0.5rem 1rem; border-radius: 6px;">🗑️ Prune Data</button>
            </div>
          </div>

          <!-- Danger Zone Section -->
          <div style="border-top: 1px solid rgba(239, 68, 68, 0.3); background: rgba(239, 68, 68, 0.05); padding: 1rem; border-radius: 6px; margin-top: 0.5rem;">
            <div style="font-size: 0.95rem; font-weight: 600; color: #ef4444; margin-bottom: 0.25rem;">🚨 Danger Zone: Delete Station</div>
            <div style="font-size: 0.8rem; color: var(--text-muted); margin-bottom: 0.75rem;">Permanently remove this station and all of its recorded measurements from Cloudflare D1. This action is irreversible.</div>
            <button type="button" onclick="deleteCurrentStation()" style="background: #ef4444; color: #fff; font-weight: 700; border: none; padding: 0.5rem 1rem; border-radius: 6px;">🗑️ Delete Station &amp; Data</button>
          </div>
        </div>
      </div>
    </div>
  </div>

  <script>
    const API_BASE = "${apiBase}";

    let currentStationId = "";
    let cachedHistory = [];
    let allStations = [];
    let currentStationRecord = null;
    let activeMetric = "solar";
    let batteryRangeDays = 1;
    let benchmarkRange = "recent";
    let historyRange = "recent";

    function cssVar(name) {
      return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    }

    function isLightTheme() {
      return document.documentElement.getAttribute("data-theme") === "light";
    }

    function updateThemeButton() {
      const b = document.getElementById("theme-btn");
      if (b) b.textContent = isLightTheme() ? "🌙 Dark" : "☀️ Light";
    }

    function toggleTheme() {
      const next = isLightTheme() ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem("solar-theme", next); } catch (e) {}
      updateThemeButton();
      // Re-render charts so canvas colours follow the theme
      try { renderOverlayChart(cachedHistory, activeMetric); } catch (e) { console.error(e); }
      ["#history-range-toggle", "#benchmark-range-toggle", "#battery-range-toggle"].forEach(sel => {
        const b = document.querySelector(sel + " button.active");
        if (b) b.click();
      });
      const rf = document.getElementById("rf-monitor-section");
      if (rf && rf.style.display !== "none") { try { renderRfHeatmap(cachedRfRecords.length ? cachedRfRecords : cachedHistory); } catch (e) { console.error(e); } }
      try { renderAnnualHeatmap(cachedAnnualRecords); } catch (e) { console.error(e); }
    }

    let overlayChart = null;
    let historyChart = null;
    let timingChart = null;
    let batteryChart = null;

    async function init() {
      setupEventListeners();
      checkSerialSupport();
      await loadStations();

      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get("flash") === "1" || urlParams.get("flash") === "true") {
        setTimeout(openFlashModal, 250);
      }
    }

    function setupEventListeners() {
      document.getElementById("station-select").addEventListener("change", (e) => {
        currentStationId = e.target.value;
        loadStationData(currentStationId);
      });

      updateThemeButton();
      document.getElementById("theme-btn").addEventListener("click", toggleTheme);

      document.getElementById("refresh-btn").addEventListener("click", () => {
        if (currentStationId) loadStationData(currentStationId);
      });

      document.querySelectorAll("#overlay-metric-toggle button").forEach(btn => {
        btn.addEventListener("click", (e) => {
          document.querySelectorAll("#overlay-metric-toggle button").forEach(b => b.classList.remove("active"));
          btn.classList.add("active");
          activeMetric = btn.dataset.metric;
          renderOverlayChart(cachedHistory, activeMetric);
        });
      });

      document.querySelectorAll("#battery-range-toggle button").forEach(btn => {
        btn.addEventListener("click", async (e) => {
          document.querySelectorAll("#battery-range-toggle button").forEach(b => b.classList.remove("active"));
          btn.classList.add("active");
          batteryRangeDays = parseInt(btn.dataset.days, 10);
          await loadBatteryHistory(currentStationId, batteryRangeDays);
        });
      });

      document.querySelectorAll("#history-range-toggle button").forEach(btn => {
        btn.addEventListener("click", async (e) => {
          document.querySelectorAll("#history-range-toggle button").forEach(b => b.classList.remove("active"));
          btn.classList.add("active");
          historyRange = btn.dataset.range;
          await loadTimelineHistory(currentStationId, historyRange, parseInt(btn.dataset.days, 10));
        });
      });

      document.querySelectorAll("#benchmark-range-toggle button").forEach(btn => {
        btn.addEventListener("click", async (e) => {
          document.querySelectorAll("#benchmark-range-toggle button").forEach(b => b.classList.remove("active"));
          btn.classList.add("active");
          benchmarkRange = btn.dataset.range;
          const days = parseInt(btn.dataset.days, 10);
          await loadBenchmarkHistory(currentStationId, benchmarkRange, days);
        });
      });

      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          closeFlashModal();
          closeSettingsModal();
        }
      });
    }

    function getAdminToken() {
      return sessionStorage.getItem("solar_admin_token");
    }

    function showSettingsLoginView(errMsg) {
      const loginView = document.getElementById("settings-login-view");
      const configView = document.getElementById("settings-config-view");
      const logoutBtn = document.getElementById("admin-logout-btn");
      const titleText = document.getElementById("settings-title-text");
      const badge = document.getElementById("settings-station-badge");
      const errBox = document.getElementById("admin-login-error");

      if (loginView) loginView.style.display = "flex";
      if (configView) configView.style.display = "none";
      if (logoutBtn) logoutBtn.style.display = "none";
      if (titleText) titleText.textContent = "🔒 Admin Login";
      if (badge) badge.style.display = "none";

      if (errBox) {
        if (errMsg) {
          errBox.textContent = errMsg;
          errBox.style.display = "block";
        } else {
          errBox.style.display = "none";
        }
      }

      setTimeout(() => {
        const userInput = document.getElementById("admin-username");
        if (userInput) userInput.focus();
      }, 100);
    }

    function showSettingsConfigView() {
      const loginView = document.getElementById("settings-login-view");
      const configView = document.getElementById("settings-config-view");
      const logoutBtn = document.getElementById("admin-logout-btn");
      const titleText = document.getElementById("settings-title-text");
      const badge = document.getElementById("settings-station-badge");

      if (loginView) loginView.style.display = "none";
      if (configView) configView.style.display = "flex";
      if (logoutBtn) logoutBtn.style.display = "inline-block";
      if (titleText) titleText.textContent = "⚙️ Station Settings";
      if (badge) {
        badge.textContent = currentStationId;
        badge.style.display = "inline-block";
      }

      document.getElementById("settings-station-id").value = currentStationId;
      const st = allStations.find(s => s.station_id === currentStationId) || currentStationRecord || {};
      document.getElementById("settings-location").value = st.location || "";
      document.getElementById("settings-power-mode").value = (st.power_mode !== undefined && st.power_mode !== null) ? String(st.power_mode) : "0";
      document.getElementById("settings-static-load").value = (st.static_load_ohm !== undefined && st.static_load_ohm !== null) ? String(st.static_load_ohm) : "48.0";
      document.getElementById("settings-enable-lipo").checked = (st.enable_lipo === 1);
      document.getElementById("settings-is-canary").checked = (st.is_canary === 1);
      document.getElementById("settings-target-version").value = st.target_version || "";
    }

    async function submitAdminLogin() {
      const usernameInput = document.getElementById("admin-username");
      const passwordInput = document.getElementById("admin-password");
      const errBox = document.getElementById("admin-login-error");
      const loginBtn = document.getElementById("admin-login-btn");

      const username = usernameInput ? usernameInput.value.trim() : "";
      const password = passwordInput ? passwordInput.value : "";

      if (!username || !password) {
        if (errBox) {
          errBox.textContent = "Please enter both username and password.";
          errBox.style.display = "block";
        }
        return;
      }

      if (loginBtn) {
        loginBtn.disabled = true;
        loginBtn.innerHTML = "<span>⏳ Signing in...</span>";
      }

      try {
        const resp = await fetch(API_BASE + "/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, password })
        });

        if (resp.ok) {
          const data = await resp.json();
          sessionStorage.setItem("solar_admin_token", data.token);
          sessionStorage.setItem("solar_admin_user", data.username);
          if (passwordInput) passwordInput.value = "";
          showSettingsConfigView();
        } else {
          const data = await resp.json().catch(() => ({}));
          showSettingsLoginView(data.error || "Invalid username or password.");
        }
      } catch (err) {
        showSettingsLoginView("Connection error: " + err.message);
      } finally {
        if (loginBtn) {
          loginBtn.disabled = false;
          loginBtn.innerHTML = "<span>🔑 Sign In</span>";
        }
      }
    }

    function logoutAdmin() {
      sessionStorage.removeItem("solar_admin_token");
      sessionStorage.removeItem("solar_admin_user");
      showSettingsLoginView("Signed out successfully.");
    }

    function openSettingsModal() {
      if (!currentStationId || currentStationId === "demo") {
        alert("Please select a live station to configure settings.");
        return;
      }
      const modal = document.getElementById("settingsModal");
      if (!modal) return;

      if (!getAdminToken()) {
        showSettingsLoginView();
      } else {
        showSettingsConfigView();
      }

      modal.classList.add("active");
      document.body.style.overflow = "hidden";
    }

    function closeSettingsModal() {
      const modal = document.getElementById("settingsModal");
      if (modal) {
        modal.classList.remove("active");
        document.body.style.overflow = "";
      }
    }

    function onSettingsModalBackdropClick(e) {
      if (e.target.id === "settingsModal") closeSettingsModal();
    }

    async function saveStationSettings() {
      if (!currentStationId) return;
      const token = getAdminToken();
      if (!token) {
        showSettingsLoginView("Please log in to save settings.");
        return;
      }

      const location = document.getElementById("settings-location").value.trim();
      const powerMode = parseInt(document.getElementById("settings-power-mode").value, 10);
      const staticLoad = parseFloat(document.getElementById("settings-static-load").value) || 48.0;
      const enableLipo = document.getElementById("settings-enable-lipo").checked ? 1 : 0;
      const isCanary = document.getElementById("settings-is-canary").checked ? 1 : 0;
      const targetVersion = document.getElementById("settings-target-version").value.trim() || null;

      try {
        const resp = await fetch(API_BASE + "/api/station/settings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + token
          },
          body: JSON.stringify({
            station_id: currentStationId,
            location,
            power_mode: powerMode,
            enable_lipo: enableLipo,
            is_canary: isCanary,
            target_version: targetVersion,
            static_load_ohm: staticLoad
          })
        });

        if (resp.status === 401) {
          logoutAdmin();
          showSettingsLoginView("Session expired or invalid credentials. Please sign in again.");
          return;
        }

        if (!resp.ok) throw new Error("HTTP " + resp.status);
        closeSettingsModal();
        alert("✅ Station settings saved! Station " + currentStationId + " will adopt mode " + powerMode + " on its next check.");
        await loadStations();
      } catch (err) {
        alert("❌ Failed to save settings: " + err.message);
      }
    }

    async function pruneStationTelemetry() {
      if (!currentStationId) return;
      const token = getAdminToken();
      if (!token) {
        showSettingsLoginView("Please log in to prune telemetry data.");
        return;
      }

      const olderThanDays = parseInt(document.getElementById("prune-older-than").value, 10);
      if (!confirm("Are you sure you want to prune telemetry data older than " + olderThanDays + " days for " + currentStationId + "?")) {
        return;
      }
      try {
        const resp = await fetch(API_BASE + "/api/station/prune", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + token
          },
          body: JSON.stringify({
            station_id: currentStationId,
            older_than_days: olderThanDays
          })
        });

        if (resp.status === 401) {
          logoutAdmin();
          showSettingsLoginView("Session expired or invalid credentials. Please sign in again.");
          return;
        }

        if (!resp.ok) throw new Error("HTTP " + resp.status);
        const res = await resp.json();
        alert("✅ Pruned " + (res.deleted_measurements ?? 0) + " telemetry points older than " + olderThanDays + " days.");
        loadStationData(currentStationId);
      } catch (err) {
        alert("❌ Failed to prune telemetry: " + err.message);
      }
    }

    async function deleteCurrentStation() {
      if (!currentStationId) return;
      const token = getAdminToken();
      if (!token) {
        showSettingsLoginView("Please log in to delete this station.");
        return;
      }

      if (!confirm("🚨 WARNING: Are you sure you want to PERMANENTLY DELETE station '" + currentStationId + "' and ALL its data? This cannot be undone!")) {
        return;
      }
      try {
        const resp = await fetch(API_BASE + "/api/station/delete", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + token
          },
          body: JSON.stringify({ station_id: currentStationId })
        });

        if (resp.status === 401) {
          logoutAdmin();
          showSettingsLoginView("Session expired or invalid credentials. Please sign in again.");
          return;
        }

        if (!resp.ok) throw new Error("HTTP " + resp.status);
        closeSettingsModal();
        alert("✅ Station '" + currentStationId + "' and its measurements were deleted.");
        await loadStations();
      } catch (err) {
        alert("❌ Failed to delete station: " + err.message);
      }
    }

    function openFlashModal() {
      const modal = document.getElementById("flashModal");
      if (modal) {
        modal.classList.add("active");
        document.body.style.overflow = "hidden";
      }
      checkSerialSupport();
      updateFlasherManifest();
    }

            function closeFlashModal() {
      disconnectInspector();
      closeSerialMonitor();
      const modal = document.getElementById("flashModal");
      if (modal) {
        modal.classList.remove("active");
        document.body.style.overflow = "";
      }
    }

    function onModalBackdropClick(e) {
      if (e.target.id === "flashModal") closeFlashModal();
    }

    function switchFlashTab(tab) {
      disconnectInspector();
      closeSerialMonitor();
      document.getElementById("flashTabSmartOTA").style.display = (tab === "smartota") ? "block" : "none";
      document.getElementById("flashTabWebSerial").style.display = (tab === "webserial") ? "block" : "none";
      document.getElementById("flashTabBinaries").style.display = (tab === "binaries") ? "block" : "none";
      document.getElementById("tabBtnSmartOTA").classList.toggle("active", tab === "smartota");
      document.getElementById("tabBtnWebSerial").classList.toggle("active", tab === "webserial");
      document.getElementById("tabBtnBinaries").classList.toggle("active", tab === "binaries");
    }

    function espCrc32(seq) {
      let crc = 0;
      const bytes = [seq & 0xff, (seq >> 8) & 0xff, (seq >> 16) & 0xff, (seq >> 24) & 0xff];
      for (const b of bytes) {
        crc ^= b;
        for (let i = 0; i < 8; i++) {
          crc = (crc & 1) ? ((crc >>> 1) ^ 0xEDB88320) : (crc >>> 1);
        }
      }
      return (crc ^ 0xFFFFFFFF) >>> 0;
    }

    function buildOtaSector(seq) {
      const buf = new Uint8Array(4096).fill(0xff);
      buf[0] = seq & 0xff;
      buf[1] = (seq >> 8) & 0xff;
      buf[2] = (seq >> 16) & 0xff;
      buf[3] = (seq >> 24) & 0xff;
      buf[24] = 0xff; buf[25] = 0xff; buf[26] = 0xff; buf[27] = 0xff;
      const crc = espCrc32(seq);
      buf[28] = crc & 0xff;
      buf[29] = (crc >> 8) & 0xff;
      buf[30] = (crc >> 16) & 0xff;
      buf[31] = (crc >> 24) & 0xff;
      return buf;
    }

    let otaEsploader = null;
    let otaTransport = null;
    let otaPort = null;
    let otaPartitions = [];
    let otaDataOffset = 0xE000;
    let otaSlot0Part = null;
    let otaSlot1Part = null;
    let otaActiveSlot = 0;
    let otaMac = "";

    // Live Web Serial Console State
    let serialMonitorPort = null;
    let serialMonitorReader = null;
    let serialMonitorWriter = null;
    let serialMonitorRunning = false;

    function setActiveSlotBadge(slot) {
      otaActiveSlot = slot;
      const isSlot0 = (slot === 0);
      const badge0 = document.getElementById("badgeSlot0");
      const badge1 = document.getElementById("badgeSlot1");
      const devBadge = document.getElementById("devActiveSlotBadge");
      const btnSw0 = document.getElementById("btnSwitchSlot0");
      const btnSw1 = document.getElementById("btnSwitchSlot1");
      const targetSelect = document.getElementById("targetSlotSelect");

      if (badge0) {
        badge0.className = isSlot0 ? "badge badge-green" : "badge badge-gray";
        badge0.textContent = isSlot0 ? "ACTIVE (Booting)" : "INACTIVE";
      }
      if (badge1) {
        badge1.className = !isSlot0 ? "badge badge-green" : "badge badge-gray";
        badge1.textContent = !isSlot0 ? "ACTIVE (Booting)" : "INACTIVE";
      }
      if (devBadge) {
        devBadge.textContent = isSlot0 ? "Slot 0 (app0)" : "Slot 1 (app1)";
        devBadge.style.color = isSlot0 ? "#10b981" : "#38bdf8";
      }
      if (btnSw0) btnSw0.textContent = isSlot0 ? "🟢 Currently Booting" : "🔄 Boot from Slot 0 (Revert)";
      if (btnSw1) btnSw1.textContent = !isSlot0 ? "🟢 Currently Booting" : "🔄 Boot from Slot 1 (Revert)";

      if (targetSelect) {
        targetSelect.value = isSlot0 ? "1" : "0";
      }

      if (otaMac) {
        localStorage.setItem("solar_boot_slot_" + otaMac, slot.toString());
      }
    }

    async function openSerialMonitor() {
      const termCard = document.getElementById("otaSerialTermCard");
      const termLogs = document.getElementById("otaSerialLogs");
      const btnToggle = document.getElementById("btnToggleSerialTerm");

      if (serialMonitorRunning) {
        await closeSerialMonitor();
        return;
      }

      if (otaPort || otaEsploader) {
        await disconnectInspector();
        await new Promise(r => setTimeout(r, 150));
      }

      try {
        if (!("serial" in navigator)) {
          alert("Web Serial is not supported in this browser. Please use Chrome, Edge, Brave, or Opera.");
          return;
        }

        termCard.style.display = "block";
        btnToggle.textContent = "⏹️ Close Serial";
        btnToggle.classList.remove("btn-secondary");
        btnToggle.classList.add("btn-danger");
        termLogs.textContent = "[System] Requesting serial port at 115200 baud...\\n";

        serialMonitorPort = await navigator.serial.requestPort();
        await serialMonitorPort.open({ baudRate: 115200 });
        serialMonitorRunning = true;
        termLogs.textContent += "[System] Connected! Listening to serial output...\\n";

        const textDecoder = new TextDecoderStream();
        serialMonitorPort.readable.pipeTo(textDecoder.writable);
        serialMonitorReader = textDecoder.readable.getReader();

        const textEncoder = new TextEncoderStream();
        textEncoder.readable.pipeTo(serialMonitorPort.writable);
        serialMonitorWriter = textEncoder.writable.getWriter();

        readSerialLoop();
      } catch (err) {
        console.error("Serial Monitor error:", err);
        termLogs.textContent += "[System Error] " + err.message + "\\n";
        await closeSerialMonitor();
      }
    }

    async function readSerialLoop() {
      const termLogs = document.getElementById("otaSerialLogs");
      const autoScroll = document.getElementById("otaSerialAutoScroll");
      let lineBuf = "";

      try {
        while (serialMonitorRunning && serialMonitorReader) {
          const { value, done } = await serialMonitorReader.read();
          if (done) break;
          if (value) {
            termLogs.textContent += value;
            if (autoScroll && autoScroll.checked) {
              termLogs.scrollTop = termLogs.scrollHeight;
            }

            lineBuf += value;
            const lines = lineBuf.split("\\n");
            lineBuf = lines.pop();

            for (const line of lines) {
              const partMatch = line.match(/Loaded app from partition at offset (0x[0-9a-fA-F]+)/i);
              if (partMatch) {
                const off = parseInt(partMatch[1], 16);
                if (off === 0x420000 || off === 0x200000) {
                  setActiveSlotBadge(1);
                } else if (off === 0x20000 || off === 0x10000) {
                  setActiveSlotBadge(0);
                }
              }

              const fwMatch = line.match(/Solar Telemetry Monitor v(1\\.[0-9]+\\.[0-9]+(?:-[a-z0-9]+)?)/i);
              if (fwMatch) {
                const ver = "v" + fwMatch[1];
                if (otaActiveSlot === 1) {
                  document.getElementById("fwSlot1").textContent = ver;
                  if (otaMac) localStorage.setItem("solar_slot1_ver_" + otaMac, ver);
                } else {
                  document.getElementById("fwSlot0").textContent = ver;
                  if (otaMac) localStorage.setItem("solar_slot0_ver_" + otaMac, ver);
                }
              }
            }
          }
        }
      } catch (err) {
        console.warn("Serial read loop closed:", err);
      } finally {
        if (serialMonitorRunning) await closeSerialMonitor();
      }
    }

    async function resetBoardSerial(toBootloader = false) {
      if (!serialMonitorPort) return;
      const termLogs = document.getElementById("otaSerialLogs");
      try {
        if (toBootloader) {
          termLogs.textContent += "\\n[System] Restarting into ROM Download Mode (IO0=LOW, pulsing EN)...\\n";
          // ROM Download Mode: pull EN low (RTS=true), then pull IO0 low (DTR=true) while releasing EN (RTS=false)
          // The ESP32 hardware samples IO0 at the rising edge of EN
          await serialMonitorPort.setSignals({ dataTerminalReady: false, requestToSend: true });
          await new Promise(r => setTimeout(r, 120));
          await serialMonitorPort.setSignals({ dataTerminalReady: true, requestToSend: false });
          await new Promise(r => setTimeout(r, 120));
          await serialMonitorPort.setSignals({ dataTerminalReady: false, requestToSend: false });
        } else {
          termLogs.textContent += "\\n[System] Normal Device Restart (pulsing EN, keeping IO0=HIGH)...\\n";
          // Normal restart: keep DTR false so IO0 stays pulled HIGH by external resistor, and pulse RTS (EN) LOW
          await serialMonitorPort.setSignals({ dataTerminalReady: false, requestToSend: true });
          await new Promise(r => setTimeout(r, 150));
          await serialMonitorPort.setSignals({ dataTerminalReady: false, requestToSend: false });
        }
      } catch (e) {
        termLogs.textContent += "[Reset Error] " + e.message + "\\n";
      }
    }

    function downloadSerialLogs() {
      const termLogs = document.getElementById("otaSerialLogs");
      const text = termLogs ? termLogs.textContent : "";
      if (!text || text.trim().length === 0) {
        alert("No logs captured yet to download.");
        return;
      }
      const chipEl = document.getElementById("devChipName");
      const chip = chipEl && chipEl.textContent && chipEl.textContent !== "-" ? chipEl.textContent.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "") : "esp32";
      const now = new Date();
      const dateStr = now.toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const filename = "solar-" + chip + "-serial-logs-" + dateStr + ".txt";
      
      const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    async function sendSerialCommand() {
      const input = document.getElementById("otaSerialInput");
      const cmd = input.value.trim();
      if (!cmd || !serialMonitorWriter) return;
      const termLogs = document.getElementById("otaSerialLogs");
      termLogs.textContent += "> " + cmd + "\\n";
      await serialMonitorWriter.write(cmd + "\\r\\n");
      input.value = "";
    }

    async function closeSerialMonitor() {
      serialMonitorRunning = false;
      try {
        if (serialMonitorReader) {
          await serialMonitorReader.cancel();
          serialMonitorReader = null;
        }
        if (serialMonitorWriter) {
          await serialMonitorWriter.close();
          serialMonitorWriter = null;
        }
        if (serialMonitorPort) {
          await serialMonitorPort.close();
          serialMonitorPort = null;
        }
      } catch (e) {
        console.warn("Error closing serial monitor:", e);
      }
      const termCard = document.getElementById("otaSerialTermCard");
      if (termCard) termCard.style.display = "none";
      const btnToggle = document.getElementById("btnToggleSerialTerm");
      if (btnToggle) {
        btnToggle.textContent = "📟 Serial Monitor";
        btnToggle.classList.remove("btn-danger");
        btnToggle.classList.add("btn-secondary");
      }
    }

    async function disconnectInspector() {
      try {
        if (otaEsploader && otaEsploader.transport) {
          await otaEsploader.transport.disconnect();
        } else if (otaPort) {
          await otaPort.close();
        }
      } catch (e) {
        console.warn("Inspector disconnect:", e);
      } finally {
        otaEsploader = null;
        otaTransport = null;
        otaPort = null;
        const btnDisc = document.getElementById("btnDisconnectInspect");
        if (btnDisc) btnDisc.style.display = "none";
        const btnConn = document.getElementById("btnConnectInspect");
        if (btnConn) btnConn.textContent = "🔍 Connect & Inspect";
      }
    }

    async function connectAndInspect() {
      await closeSerialMonitor();

      const statusEl = document.getElementById("otaInspectStatus");
      statusEl.style.display = "block";
      statusEl.className = "serial-status-banner supported";
      statusEl.textContent = "Requesting USB serial port...";

      if (otaPort) {
        await disconnectInspector();
        await new Promise(r => setTimeout(r, 200));
      }

      try {
        if (!("serial" in navigator)) {
          alert("Web Serial is not supported in this browser. Please use Chrome, Edge, Brave, or Opera.");
          return;
        }

        if (!window.ESPLoader || !window.ESPTransport) {
          statusEl.textContent = "Loading esptool engine...";
          const mod = await import("./esptool.bundle.js").catch(() => import("https://unpkg.com/esptool-js@0.7.1/bundle.js"));
          window.ESPLoader = mod.ESPLoader;
          window.ESPTransport = mod.Transport;
        }

        otaPort = await navigator.serial.requestPort();
        statusEl.textContent = "Connecting to ESP32 bootloader (115200 baud)...";
        otaTransport = new window.ESPTransport(otaPort);
        otaEsploader = new window.ESPLoader({
          transport: otaTransport,
          baudrate: 115200,
          romBaudrate: 115200,
          terminal: {
            clean() {},
            writeLine(s) { console.log(s); },
            write(s) { console.log(s); }
          }
        });

        await otaEsploader.main();

        statusEl.textContent = "Detecting chip and partition scheme...";

        const chipName = otaEsploader.chip.CHIP_NAME || "ESP32";
        let flashSize = "4MB";
        try { flashSize = (await otaEsploader.detectFlashSize()) || "4MB"; } catch (e) {}
        let macStr = "-";
        try { macStr = await otaEsploader.chip.readMac(otaEsploader); } catch (e) {}

        otaMac = macStr.toLowerCase().replace(/[^a-f0-9]/g, "");

        document.getElementById("devChipName").textContent = chipName;
        document.getElementById("devFlashSize").textContent = flashSize;
        document.getElementById("devMacAddr").textContent = macStr;

        const isS3 = chipName.toUpperCase().includes("S3");
        otaDataOffset = 0xE000;

        if (isS3) {
          otaPartitions = [
            { label: "nvs", type: 1, subtype: 2, offset: 0x9000, size: 0x5000 },
            { label: "otadata", type: 1, subtype: 0, offset: 0xE000, size: 0x2000 },
            { label: "app0", type: 0, subtype: 16, offset: 0x20000, size: 0x400000 },
            { label: "app1", type: 0, subtype: 17, offset: 0x420000, size: 0x400000 },
            { label: "spiffs", type: 1, subtype: 130, offset: 0x820000, size: 0x7E0000 }
          ];
          otaSlot0Part = otaPartitions[2];
          otaSlot1Part = otaPartitions[3];
        } else {
          otaPartitions = [
            { label: "nvs", type: 1, subtype: 2, offset: 0x9000, size: 0x5000 },
            { label: "otadata", type: 1, subtype: 0, offset: 0xE000, size: 0x2000 },
            { label: "app0", type: 0, subtype: 16, offset: 0x20000, size: 0x1E0000 },
            { label: "app1", type: 0, subtype: 17, offset: 0x200000, size: 0x1E0000 },
            { label: "spiffs", type: 1, subtype: 130, offset: 0x3D0000, size: 0x20000 },
            { label: "coredump", type: 1, subtype: 3, offset: 0x3F0000, size: 0x10000 }
          ];
          otaSlot0Part = otaPartitions[2];
          otaSlot1Part = otaPartitions[3];
        }

        if (!isS3) {
          try {
            const partBytes = await otaEsploader.readFlash(0x8000, 3072);
            const dynamicParts = [];
            for (let i = 0; i < partBytes.length; i += 32) {
              if (partBytes[i] !== 0xaa || partBytes[i + 1] !== 0x50) break;
              const type = partBytes[i + 2];
              const subtype = partBytes[i + 3];
              const offset = (partBytes[i + 4] | (partBytes[i + 5] << 8) | (partBytes[i + 6] << 16) | (partBytes[i + 7] << 24)) >>> 0;
              const size = (partBytes[i + 8] | (partBytes[i + 9] << 8) | (partBytes[i + 10] << 16) | (partBytes[i + 11] << 24)) >>> 0;
              let label = "";
              for (let j = 12; j < 28; j++) {
                if (partBytes[i + j] === 0) break;
                label += String.fromCharCode(partBytes[i + j]);
              }
              dynamicParts.push({ label, type, subtype, offset, size });
            }
            if (dynamicParts.length > 0) {
              otaPartitions = dynamicParts;
              const p0 = otaPartitions.find(p => p.label === "app0" || (p.type === 0 && p.subtype === 16));
              const p1 = otaPartitions.find(p => p.label === "app1" || (p.type === 0 && p.subtype === 17));
              if (p0) otaSlot0Part = p0;
              if (p1) otaSlot1Part = p1;
              const oP = otaPartitions.find(p => p.label === "otadata");
              if (oP) otaDataOffset = oP.offset;
            }

            // Read otadata to see true active boot slot
            try {
              const otaBytes = await otaEsploader.readFlash(otaDataOffset, 32);
              const seq0 = (otaBytes[0] | (otaBytes[1] << 8) | (otaBytes[2] << 16) | (otaBytes[3] << 24)) >>> 0;
              const crc0 = (otaBytes[28] | (otaBytes[29] << 8) | (otaBytes[30] << 16) | (otaBytes[31] << 24)) >>> 0;
              const valid0 = (crc0 === espCrc32(seq0));

              let valid1 = false;
              let seq1 = 0;
              try {
                const ota1Bytes = await otaEsploader.readFlash(otaDataOffset + 4096, 32);
                seq1 = (ota1Bytes[0] | (ota1Bytes[1] << 8) | (ota1Bytes[2] << 16) | (ota1Bytes[3] << 24)) >>> 0;
                const crc1 = (ota1Bytes[28] | (ota1Bytes[29] << 8) | (ota1Bytes[30] << 16) | (ota1Bytes[31] << 24)) >>> 0;
                valid1 = (crc1 === espCrc32(seq1));
              } catch (e1) {}

              let detectedSlot = 0;
              if (valid1 && (!valid0 || seq1 > seq0)) {
                detectedSlot = 1;
              } else if (valid0) {
                detectedSlot = 0;
              }
              setActiveSlotBadge(detectedSlot);
              if (otaMac) {
                localStorage.setItem("solar_boot_slot_" + otaMac, detectedSlot.toString());
                const maxSeq = Math.max(valid0 ? seq0 : 1, valid1 ? seq1 : 1);
                localStorage.setItem("solar_ota_seq_" + otaMac, maxSeq.toString());
              }
            } catch (eOta) {
              console.warn("Could not read otadata from flash:", eOta);
            }
          } catch (e) {
            console.warn("Flash table read skipped:", e);
          }
        }

        document.getElementById("otaDeviceInfoCard").style.display = "block";
        document.getElementById("otaSlotsGrid").style.display = "grid";
        document.getElementById("otaFlashActionCard").style.display = "block";
        document.getElementById("otaPartDetails").style.display = "block";
        document.getElementById("btnDisconnectInspect").style.display = "inline-block";
        document.getElementById("btnConnectInspect").textContent = "🔄 Re-scan Device";

        document.getElementById("rangeSlot0").textContent = \`Offset: 0x\${otaSlot0Part.offset.toString(16)} • Size: \${(otaSlot0Part.size / (1024*1024)).toFixed(2)} MB\`;
        document.getElementById("rangeSlot1").textContent = \`Offset: 0x\${otaSlot1Part.offset.toString(16)} • Size: \${(otaSlot1Part.size / (1024*1024)).toFixed(2)} MB\`;

        // Restore saved firmware versions and active slot
        const savedSlot = localStorage.getItem("solar_boot_slot_" + otaMac);
        const savedVer0 = localStorage.getItem("solar_slot0_ver_" + otaMac);
        const savedVer1 = localStorage.getItem("solar_slot1_ver_" + otaMac);

        if (savedVer0) {
          document.getElementById("fwSlot0").textContent = savedVer0;
        } else {
          // If classic ESP32, factory Slot 0 is usually v1.0.2 Stable or fleet version
          const fleetSt = (window.allStations || []).find(s => !s.station_id.toUpperCase().includes("S3"));
          document.getElementById("fwSlot0").textContent = fleetSt && fleetSt.firmware_version ? ("v" + fleetSt.firmware_version) : "v1.0.2 Stable";
        }

        if (savedVer1) {
          document.getElementById("fwSlot1").textContent = savedVer1;
        } else {
          // If S3 and unflashed in this browser, show latest canary fleet version or prompt
          const s3St = (window.allStations || []).find(s => s.station_id.toUpperCase().includes("S3"));
          document.getElementById("fwSlot1").textContent = isS3 && s3St && s3St.firmware_version ? ("v" + s3St.firmware_version) : "Detecting / Saved";
        }

        if (savedSlot !== null) {
          setActiveSlotBadge(parseInt(savedSlot, 10));
        }

        const tb = document.getElementById("otaPartTableBody");
        tb.innerHTML = "";
        otaPartitions.forEach(p => {
          const tr = document.createElement("tr");
          tr.style.borderBottom = "1px solid rgba(255,255,255,0.05)";
          tr.innerHTML = \`
            <td style="padding:0.3rem;"><b>\${p.label}</b></td>
            <td style="padding:0.3rem;">\${p.type === 0 ? "app" : "data"} (0x\${p.subtype.toString(16)})</td>
            <td style="padding:0.3rem;"><code>0x\${p.offset.toString(16)}</code></td>
            <td style="padding:0.3rem;">\${(p.size / 1024).toFixed(0)} KB (\${(p.size / (1024*1024)).toFixed(2)} MB)</td>
          \`;
          tb.appendChild(tr);
        });

        statusEl.className = "serial-status-banner supported";
        statusEl.textContent = \`✅ Connected to \${chipName} (\${flashSize}). Ready to switch boot slots, view logs, or flash updates over USB!\`;
      } catch (err) {
        console.error(err);
        statusEl.className = "serial-status-banner unsupported";
        statusEl.textContent = "Error investigating ESP32: " + (err.message || err);
        await disconnectInspector();
      }
    }

    async function switchBootSlot(targetSlot) {
      if (!otaEsploader) return;
      if (!confirm(\`Switch boot slot to Slot \${targetSlot} (\${targetSlot === 0 ? "app0" : "app1"}) and reboot?\`)) return;

      const statusEl = document.getElementById("otaInspectStatus");
      statusEl.textContent = \`Setting otadata pointer to boot from Slot \${targetSlot}...\`;

      try {
        let currentSeq = parseInt(localStorage.getItem("solar_ota_seq_" + otaMac) || "1", 10);
        let nextSeq = currentSeq + 1;
        if (targetSlot === 0 && (nextSeq % 2 === 0)) nextSeq++;
        if (targetSlot === 1 && (nextSeq % 2 !== 0)) nextSeq++;
        if (otaMac) localStorage.setItem("solar_ota_seq_" + otaMac, nextSeq.toString());

        const fileArray = [];
        if (targetSlot === 0) {
          fileArray.push({ data: buildOtaSector(nextSeq), address: otaDataOffset });
          if (nextSeq <= 1) {
            fileArray.push({ data: new Uint8Array(4096).fill(0x00), address: otaDataOffset + 4096 });
          }
        } else {
          fileArray.push({ data: buildOtaSector(nextSeq), address: otaDataOffset + 4096 });
        }

        await otaEsploader.writeFlash({
          fileArray: fileArray,
          flashSize: "keep",
          flashMode: "keep",
          flashFreq: "keep",
          eraseAll: false,
          compress: true
        });

        setActiveSlotBadge(targetSlot);
        statusEl.textContent = \`✅ Successfully pointed bootloader to Slot \${targetSlot}! Resetting board...\`;
        await otaEsploader.after("hard_reset");
        alert(\`Device is rebooting from Slot \${targetSlot}!\`);
        await disconnectInspector();
      } catch (err) {
        console.error(err);
        statusEl.textContent = "Error switching boot slot: " + (err.message || err);
        await disconnectInspector();
      }
    }

    async function startSmartFlash() {
      if (!otaEsploader) return;
      const ver = document.getElementById("otaFwSelect").value;
      const chip = (otaEsploader.chip.CHIP_NAME || "ESP32").toLowerCase().replace(/[^a-z0-9]/g, "");
      const chipFamily = chip.includes("s3") ? "esp32s3" : (chip.includes("s2") ? "esp32s2" : (chip.includes("c") ? "esp32c5" : "esp32"));

      const targetSlot = parseInt(document.getElementById("targetSlotSelect").value, 10);
      const targetPart = (targetSlot === 0) ? otaSlot0Part : otaSlot1Part;

      if (!targetPart) {
        alert("Target slot partition not configured!");
        return;
      }

      if (!confirm(\`Flash firmware v\${ver} into Slot \${targetSlot} (\${targetPart.label} at 0x\${targetPart.offset.toString(16)}) without touching NVS credentials or bootloader?\`)) return;

      const progressWrap = document.getElementById("otaProgressWrapper");
      const progressBar = document.getElementById("otaProgressBar");
      const progressLabel = document.getElementById("otaProgressLabel");
      const progressPercent = document.getElementById("otaProgressPercent");
      progressWrap.style.display = "block";
      progressLabel.textContent = \`Downloading firmware-\${chipFamily}-v\${ver}.bin...\`;
      progressBar.style.width = "10%";

      try {
        const binUrl = \`\${API_BASE}/api/ota/download/firmware-\${chipFamily}-v\${ver}.bin\`;
        const binResp = await fetch(binUrl);
        if (!binResp.ok) throw new Error(\`Failed to download firmware binary (\${binResp.status}): \${binUrl}\`);
        const binBuf = new Uint8Array(await binResp.arrayBuffer());

        if (binBuf.length > targetPart.size) {
          throw new Error(\`Firmware size (\${(binBuf.length / (1024*1024)).toFixed(2)} MB) exceeds partition size (\${(targetPart.size / (1024*1024)).toFixed(2)} MB)!\`);
        }

        progressLabel.textContent = \`Writing firmware into Slot \${targetSlot} at 0x\${targetPart.offset.toString(16)}...\`;

        await otaEsploader.writeFlash({
          fileArray: [{ data: binBuf, address: targetPart.offset }],
          flashSize: "keep",
          flashMode: "keep",
          flashFreq: "keep",
          eraseAll: false,
          compress: true,
          reportProgress: (fileIndex, written, total) => {
            const pct = Math.floor((written / total) * 100);
            progressBar.style.width = pct + "%";
            progressPercent.textContent = pct + "%";
            progressLabel.textContent = \`Writing to Slot \${targetSlot}: \${written} / \${total} bytes\`;
          }
        });

        progressLabel.textContent = \`Updating otadata to boot from Slot \${targetSlot}...\`;
        let currentSeq = parseInt(localStorage.getItem("solar_ota_seq_" + otaMac) || "1", 10);
        let nextSeq = currentSeq + 1;
        if (targetSlot === 0 && (nextSeq % 2 === 0)) nextSeq++;
        if (targetSlot === 1 && (nextSeq % 2 !== 0)) nextSeq++;
        if (otaMac) localStorage.setItem("solar_ota_seq_" + otaMac, nextSeq.toString());

        const otaFiles = [];
        if (targetSlot === 0) {
          otaFiles.push({ data: buildOtaSector(nextSeq), address: otaDataOffset });
          if (nextSeq <= 1) {
            otaFiles.push({ data: new Uint8Array(4096).fill(0x00), address: otaDataOffset + 4096 });
          }
        } else {
          otaFiles.push({ data: buildOtaSector(nextSeq), address: otaDataOffset + 4096 });
        }

        await otaEsploader.writeFlash({
          fileArray: otaFiles,
          flashSize: "keep",
          flashMode: "keep",
          flashFreq: "keep",
          eraseAll: false,
          compress: true
        });

        if (targetSlot === 1) {
          document.getElementById("fwSlot1").textContent = "v" + ver;
          if (otaMac) localStorage.setItem("solar_slot1_ver_" + otaMac, "v" + ver);
        } else {
          document.getElementById("fwSlot0").textContent = "v" + ver;
          if (otaMac) localStorage.setItem("solar_slot0_ver_" + otaMac, "v" + ver);
        }
        setActiveSlotBadge(targetSlot);

        progressBar.style.width = "100%";
        progressPercent.textContent = "100%";
        progressLabel.textContent = "Flashing complete! Resetting board...";

        await otaEsploader.after("hard_reset");
        alert(\`Flashing complete! Board rebooted into Slot \${targetSlot} (v\${ver}). Working firmware remains safely in Slot \${targetSlot === 0 ? 1 : 0} and can be reverted anytime!\`);
        await disconnectInspector();
      } catch (err) {
        console.error(err);
        alert("Smart flash failed: " + (err.message || err));
        progressLabel.textContent = "Error: " + (err.message || err);
        await disconnectInspector();
      }
    }

let currentFlashMode = "clean";
    function setFlashMode(mode) {
      currentFlashMode = mode;
      document.getElementById("modeCleanLabel").classList.toggle("active", mode === "clean");
      document.getElementById("modeUpdateLabel").classList.toggle("active", mode === "update");
      const notice = document.getElementById("updatePreserveNotice");
      if (notice) notice.style.display = (mode === "update") ? "block" : "none";
      updateFlasherManifest();
    }

    function updateFlasherManifest() {
      const board = document.getElementById("flasherBoardSelect").value;
      const ver = document.getElementById("flasherVerSelect").value;
      const isUpdate = (currentFlashMode === "update");

      const btn = document.getElementById("espWebInstallBtn");
      const manifestFile = (API_BASE ? API_BASE + "/" : "") + (isUpdate ? \`manifest-v\${ver}-update.json\` : \`manifest-v\${ver}.json\`);
      btn.manifest = manifestFile;
      btn.setAttribute("manifest", manifestFile);

      const channelLabel = ver.includes("canary") ? "Canary" : "Stable";
      document.getElementById("modal-ver-badge").textContent = \`v\${ver} \${channelLabel} (\${board.toUpperCase()})\`;
      const actBtn = document.getElementById("espActivateBtn");
      if (actBtn) {
        actBtn.textContent = isUpdate ? \`⚡ Connect & Update Firmware (\${board.toUpperCase()})\` : \`⚡ Connect & Flash Full Firmware (\${board.toUpperCase()})\`;
      }
    }

    function checkSerialSupport() {
      const banner = document.getElementById("serialStatusBanner");
      const icon = document.getElementById("serialStatusIcon");
      const text = document.getElementById("serialStatusText");

      if ("serial" in navigator) {
        banner.className = "serial-status-banner supported";
        icon.textContent = "✅";
        text.textContent = "Web Serial API is ready! Connect via Chrome, Edge, Brave, or Opera.";
      } else {
        banner.className = "serial-status-banner unsupported";
        icon.textContent = "⚠️";
        text.textContent = "Web Serial API is not supported in this browser. Use Chrome or Edge on desktop.";
      }
    }

    async function loadStations() {
      try {
        const resp = await fetch(API_BASE + "/api/stations");
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        const stations = await resp.json();
        allStations = stations || [];

        const select = document.getElementById("station-select");
        select.innerHTML = "";

        if (stations && stations.length > 0) {
          stations.forEach((st) => {
            const opt = document.createElement("option");
            opt.value = st.station_id;
            opt.textContent = st.station_id;
            select.appendChild(opt);
          });

          // Check for URL query param or select S3 / first station
          const urlParams = new URLSearchParams(window.location.search);
          const urlStation = urlParams.get("station");
          if (urlStation && stations.some(s => s.station_id.toLowerCase() === urlStation.toLowerCase())) {
            currentStationId = stations.find(s => s.station_id.toLowerCase() === urlStation.toLowerCase()).station_id;
          } else {
            currentStationId = stations[0].station_id;
          }
          select.value = currentStationId;
          loadStationData(currentStationId);
        } else {
          document.getElementById("station-subtitle").textContent = "No registered stations found in D1 database.";
        }
      } catch (err) {
        console.warn("Failed to load stations from edge API, loading demo mode:", err);
        const select = document.getElementById("station-select");
        select.innerHTML = '<option value="demo">Demo Station</option>';
        currentStationId = "demo";
        const mock = loadMockData(7);
        cachedHistory = mock;
        document.getElementById("station-subtitle").innerHTML =
          "<div>Station: <b>demo</b> • Location: <b>Demo Mode</b> • <span class='badge badge-amber'>Node FW v1.1.5</span></div>" +
          "<div style='font-size:0.8rem; color:var(--text-muted); margin-top:3px;'>⏱️ Uptime: <b>7 days, 0 hours</b> • <b>1008</b> demo telemetry points recorded</div>";
        updateSummaryCards({ station_id: "demo", location: "Demo Mode", firmware_version: "1.1.5" }, mock[mock.length - 1]);
        updateInaMetricButtons(mock);
        renderOverlayChart(mock, activeMetric);
        renderHistoryChart(mock);
        renderTimingChart(mock, benchmarkRange);
        renderBatteryAnalytics(mock);
        const rfSec = document.getElementById("rf-monitor-section");
        if (rfSec) rfSec.style.display = "block";
        renderRfHeatmap(mock);
      }
    }

    let lastSeenIso = null;
    let lastSeenTimer = null;

    function formatLastSeen(isoTimestamp) {
      if (!isoTimestamp) return "never";
      const tsMs = new Date(isoTimestamp).getTime();
      if (isNaN(tsMs)) return "unknown";
      const diffSec = Math.max(0, Math.floor((Date.now() - tsMs) / 1000));
      if (diffSec < 60) return "just now";
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return diffMin + (diffMin === 1 ? " min ago" : " mins ago");
      const diffHours = Math.floor(diffMin / 60);
      const remMins = diffMin % 60;
      if (diffHours < 24) return remMins > 0 ? \`\${diffHours}h \${remMins}m ago\` : \`\${diffHours}h ago\`;
      const diffDays = Math.floor(diffHours / 24);
      const remHours = diffHours % 24;
      return remHours > 0 ? \`\${diffDays}d \${remHours}h ago\` : \`\${diffDays}d ago\`;
    }

    function updateLiveLastSeen() {
      const el = document.getElementById("live-last-seen");
      if (el && lastSeenIso) {
        el.innerHTML = "last seen: <b>" + formatLastSeen(lastSeenIso) + "</b>";
      }
    }

    function formatUptime(uptimeSecondsOrIso) {
      if (!uptimeSecondsOrIso && uptimeSecondsOrIso !== 0) return "0 hours";
      let totalSeconds = 0;
      if (typeof uptimeSecondsOrIso === "number") {
        totalSeconds = Math.max(0, Math.floor(uptimeSecondsOrIso));
      } else if (!isNaN(Number(uptimeSecondsOrIso)) && typeof uptimeSecondsOrIso === "string" && !uptimeSecondsOrIso.includes("-") && !uptimeSecondsOrIso.includes("T")) {
        totalSeconds = Math.max(0, Math.floor(Number(uptimeSecondsOrIso)));
      } else {
        const startMs = new Date(uptimeSecondsOrIso).getTime();
        totalSeconds = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
      }
      const days = Math.floor(totalSeconds / 86400);
      const hours = Math.floor((totalSeconds % 86400) / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      const dayStr = days === 1 ? "1 day" : \`\${days} days\`;
      const hrStr = hours === 1 ? "1 hour" : \`\${hours} hours\`;
      const minStr = minutes === 1 ? "1 min" : \`\${minutes} mins\`;
      if (days > 0) return \`\${dayStr}, \${hrStr}\`;
      if (hours > 0) return \`\${hrStr}, \${minStr}\`;
      return \`\${minStr}\`;
    }

    function computeVoltageMax(maxV) {
      if (!maxV || maxV <= 0) return 5;
      const target = maxV * 1.08;
      if (target <= 5) return 5;
      if (target <= 6) return 6;
      if (target <= 7) return 7;
      if (target <= 8) return 8;
      return Math.ceil(target);
    }

    function computePowerMax(maxP) {
      if (!maxP || maxP <= 0) return 500;
      const target = maxP * 1.15;
      if (target <= 100) return 100;
      if (target <= 250) return 250;
      if (target <= 500) return 500;
      if (target <= 1000) return 1000;
      if (target <= 2000) return 2000;
      if (target <= 5000) return 5000;
      return Math.ceil(target / 500) * 500;
    }

    function parseRawPayload(r) {
      if (!r) return null;
      if (r._parsedRaw !== undefined) return r._parsedRaw;
      let raw = null;
      if (r.raw_payload) {
        try {
          raw = typeof r.raw_payload === "string" ? JSON.parse(r.raw_payload) : r.raw_payload;
        } catch (_) { raw = null; }
      }
      r._parsedRaw = raw;
      return raw;
    }

    function extractInaChannel(r, ch) {
      const raw = parseRawPayload(r);
      const ina = raw?.ina3221;
      if (!ina) return null;
      if (ch === 1) return ina.ch1_solar || ina.ch1 || null;
      if (ch === 2) return ina.ch2_battery || ina.ch2_bat || ina.ch2_lipo || ina.ch2_aux || ina.ch2 || ina.ch2_load || null;
      if (ch === 3) return ina.ch3_load || ina.ch3 || null;
      return null;
    }

    function hasInaHistory(records) {
      return (records || []).some(r => {
        if (r && r._ina) return true;
        const raw = parseRawPayload(r);
        return Boolean(raw && raw.ina3221);
      });
    }

    function updateInaMetricButtons(records) {
      const show = hasInaHistory(records);
      document.querySelectorAll("#overlay-metric-toggle .ina-metric-btn").forEach(btn => {
        btn.style.display = show ? "" : "none";
      });
      if (!show && activeMetric.startsWith("ina_")) {
        activeMetric = "solar";
        document.querySelectorAll("#overlay-metric-toggle button").forEach(b => {
          b.classList.toggle("active", b.dataset.metric === "solar");
        });
      }
    }

    function extractPowerMw(r) {
      if (!r) return 0;
      if (r.power_mw != null && !isNaN(r.power_mw)) return Number(r.power_mw);
      const raw = parseRawPayload(r);
      if (raw?.power_mw != null && !isNaN(raw.power_mw)) return Number(raw.power_mw);
      const ch1 = extractInaChannel(r, 1);
      if (ch1?.power_mw != null && !isNaN(ch1.power_mw)) return Number(ch1.power_mw);
      if (ch1?.voltage_v != null && ch1?.current_ma != null) {
        return Number((ch1.voltage_v * ch1.current_ma).toFixed(1));
      }
      return 0;
    }

    function toggleBatteryGraph() {
      const collapseEl = document.getElementById("battery-chart-collapse");
      const toggleBtn = document.getElementById("btn-toggle-battery-graph");
      const rangeToggle = document.getElementById("battery-range-toggle");
      if (!collapseEl) return;
      if (collapseEl.style.display === "none" || collapseEl.style.display === "") {
        collapseEl.style.display = "block";
        if (rangeToggle) rangeToggle.style.display = "inline-flex";
        if (toggleBtn) toggleBtn.textContent = "📉 Hide Trend Graph";
        if (cachedHistory && cachedHistory.length > 0) {
          renderBatteryAnalytics(cachedHistory);
        }
      } else {
        collapseEl.style.display = "none";
        if (rangeToggle) rangeToggle.style.display = "none";
        if (toggleBtn) toggleBtn.textContent = "📈 Show Trend Graph";
      }
    }

    async function loadStationData(stationId) {
      document.getElementById("station-subtitle").textContent = "Fetching telemetry for " + stationId + "...";
      try {
        const resp = await fetch(API_BASE + "/api/history?station_id=" + encodeURIComponent(stationId) + "&days=7");
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        const data = await resp.json();

        cachedHistory = data.measurements || [];
        currentStationRecord = data.station || null;
        try { updateSummaryCards(data.station, cachedHistory[cachedHistory.length - 1]); } catch(e) { console.error("updateSummaryCards error:", e); }
        try { updateInaMetricButtons(cachedHistory); } catch(e) { console.error("updateInaMetricButtons error:", e); }
        try { renderOverlayChart(cachedHistory, activeMetric); } catch(e) { console.error("renderOverlayChart error:", e); }
        try { renderHistoryChart(cachedHistory, historyRange); } catch(e) { console.error("renderHistoryChart error:", e); }
        if (historyRange === "month") { loadTimelineHistory(stationId, historyRange, 30); }
        try { renderTimingChart(cachedHistory, benchmarkRange); } catch(e) { console.error("renderTimingChart error:", e); }
        try { renderBatteryAnalytics(cachedHistory); } catch(e) { console.error("renderBatteryAnalytics error:", e); }
        loadAnnualHeatmap(stationId);

        const hasRf = cachedHistory.some(r =>
          (r.wifi_channels_json && r.wifi_channels_json !== "null" && r.wifi_channels_json !== "[]") ||
          (r.wifi_max_packets && r.wifi_max_packets > 0) ||
          (r.ble_unique_devices && r.ble_unique_devices > 0)
        ) || (data.station && (data.station.power_mode === 3 || data.station.station_id === "demo"));

        const rfSec = document.getElementById("rf-monitor-section");
        if (rfSec) {
          rfSec.style.display = hasRf ? "block" : "none";
        }
        if (hasRf) {
          try { renderRfHeatmap(cachedHistory); } catch(e) { console.error("renderRfHeatmap error:", e); }
        }

        const nodeFw = (data.station && data.station.firmware_version) ? ("Node FW v" + data.station.firmware_version) : "Node FW v1.1.13";
        const canaryBadge = (data.station && data.station.is_canary) ? " <span class='badge badge-blue'>Canary</span>" : "";
        const uptimeVal = (data.station?.uptime_s !== undefined && data.station?.uptime_s !== null && data.station.uptime_s > 0)
          ? data.station.uptime_s
          : (data.station?.created_at || (cachedHistory.length > 0 ? cachedHistory[0].timestamp : null));
        const uptimeStr = formatUptime(uptimeVal);
        lastSeenIso = data.station?.last_seen || (cachedHistory.length > 0 ? cachedHistory[cachedHistory.length - 1].timestamp : null);
        document.getElementById("station-subtitle").innerHTML =
          "<div>Station: <b>" + stationId + "</b> • Location: <b>" + (data.station?.location || "Solar Site") + "</b>" +
          " • <span class='badge badge-amber'>" + nodeFw + "</span>" + canaryBadge + "</div>" +
          "<div style='font-size:0.8rem; color:var(--text-muted); margin-top:3px;'>" +
          "⏱️ Uptime: <b>" + uptimeStr + "</b> • <b>" + cachedHistory.length + "</b> telemetry points recorded • <span id='live-last-seen'>last seen: <b>" + formatLastSeen(lastSeenIso) + "</b></span></div>";
        if (!lastSeenTimer) {
          lastSeenTimer = setInterval(updateLiveLastSeen, 15000);
        }
      } catch (err) {
        console.warn("API request failed:", err);
        document.getElementById("station-subtitle").innerHTML =
          "<span style='color:#ef4444;'>Failed to load telemetry for " + stationId + ". (" + err.message + ")</span>";
      }
    }

    async function loadBatteryHistory(stationId, days) {
      if (!stationId) return;
      try {
        const resp = await fetch(API_BASE + "/api/history?station_id=" + encodeURIComponent(stationId) + "&days=" + days);
        if (resp.ok) {
          const data = await resp.json();
          renderBatteryAnalytics(data.measurements || []);
          return;
        }
      } catch (e) {
        console.warn("Failed to fetch extended battery history, falling back to cached telemetry:", e);
      }
      renderBatteryAnalytics(cachedHistory);
    }

    async function loadTimelineHistory(stationId, range, days) {
      if (!stationId) return;
      if (days <= 7) {
        renderHistoryChart(cachedHistory, range);
        return;
      }
      try {
        const resp = await fetch(API_BASE + "/api/history?station_id=" + encodeURIComponent(stationId) + "&days=" + days);
        if (resp.ok) {
          const data = await resp.json();
          renderHistoryChart(data.measurements || [], range);
          return;
        }
      } catch (e) {
        console.warn("Failed to fetch extended timeline data, falling back:", e);
      }
      renderHistoryChart(cachedHistory, range);
    }

    async function loadBenchmarkHistory(stationId, range, days) {
      if (!stationId) return;
      if (range === "recent" || (days <= 7 && cachedHistory.length >= 10)) {
        renderTimingChart(cachedHistory, range);
        return;
      }
      try {
        const resp = await fetch(API_BASE + "/api/history?station_id=" + encodeURIComponent(stationId) + "&days=" + days);
        if (resp.ok) {
          const data = await resp.json();
          renderTimingChart(data.measurements || [], range);
          return;
        }
      } catch (e) {
        console.warn("Failed to fetch extended benchmark data, falling back:", e);
      }
      if (days > 3) {
        const mockExt = loadMockData(days);
        renderTimingChart(mockExt, range);
        renderRfHeatmap(mockExt);
      } else {
        renderTimingChart(cachedHistory, range);
        renderRfHeatmap(cachedHistory);
      }
    }

    function updateSummaryCards(station, latest) {
      if (!latest && !station) return;

      // Check if LiPo telemetry is disabled
      const isLipoDisabled = (station && station.enable_lipo === 0 && (!station.battery_mv || station.battery_mv <= 0) && (!latest || !latest.lipo_mv || latest.lipo_mv <= 0));

      const lipoCard = document.getElementById("card-lipo");
      const batteryAnalyticsCard = document.getElementById("battery-analytics-card");
      const lipoToggleBtn = document.querySelector('#overlay-metric-toggle button[data-metric="lipo"]');

      if (isLipoDisabled) {
        if (lipoCard) lipoCard.style.display = "none";
        if (batteryAnalyticsCard) batteryAnalyticsCard.style.display = "none";
        if (lipoToggleBtn) lipoToggleBtn.style.display = "none";
        if (activeMetric === "lipo") {
          activeMetric = "solar";
          document.querySelectorAll("#overlay-metric-toggle button").forEach(b => {
            b.classList.toggle("active", b.dataset.metric === "solar");
          });
        }
      } else {
        if (lipoCard) lipoCard.style.display = "block";
        if (batteryAnalyticsCard) batteryAnalyticsCard.style.display = "block";
        if (lipoToggleBtn) lipoToggleBtn.style.display = "inline-block";
      }

      const solarMv = latest ? latest.solar_mv : (station.solar_mv || 0);
      const lipoMv  = latest ? latest.lipo_mv  : (station.battery_mv || 3800);
      const tempC   = latest ? latest.temp_c   : (station.temp_c || 28.5);

      const solarV = (solarMv / 1000).toFixed(2);
      const lipoV  = (lipoMv / 1000).toFixed(2);

      const solarEl = document.getElementById("solar-val");
      if (solarEl) solarEl.innerHTML = solarV + ' <span class="card-unit">V</span>';

      // Solar Power metric
      const powerMw = extractPowerMw(latest);
      const powerEl = document.getElementById("power-val");
      if (powerEl) {
        if (powerMw >= 1000) {
          powerEl.innerHTML = (powerMw / 1000).toFixed(2) + ' <span class="card-unit">W</span>';
        } else {
          powerEl.innerHTML = Math.round(powerMw) + ' <span class="card-unit">mW</span>';
        }
      }

      const batteryEl = document.getElementById("battery-val");
      if (batteryEl) batteryEl.innerHTML = lipoV + ' <span class="card-unit">V</span>';

      const tempEl = document.getElementById("temp-val");
      if (tempEl) tempEl.innerHTML = tempC.toFixed(1) + ' <span class="card-unit">°C</span>';

      const cycleEl = document.getElementById("cycle-total");
      if (cycleEl) {
        if (latest && (latest.cycle_total_ms || latest.cycle_wifi_ms || latest.cycle_measure_ms)) {
          const total = latest.cycle_total_ms || ((latest.cycle_measure_ms || 0) + (latest.cycle_wifi_ms || 0) + (latest.cycle_ip_ms || 0) + (latest.cycle_upload_ms || 0));
          cycleEl.innerHTML = total + ' <span class="card-unit">ms</span>';
        } else {
          cycleEl.innerHTML = '-- <span class="card-unit">ms</span>';
        }
      }

      // Check for INA3221 Telemetry in raw payload (CH1, CH2, CH3)
      const inaCard = document.getElementById("ina3221-card");
      let hasIna = false;
      if (latest && latest.raw_payload) {
        try {
          const raw = typeof latest.raw_payload === "string" ? JSON.parse(latest.raw_payload) : latest.raw_payload;
          if (raw && raw.ina3221) {
            const ina = raw.ina3221;
            hasIna = true;
            if (inaCard) {
              inaCard.style.display = "block";

              // Compute 24h min/max for CH1, CH2, CH3 from cachedHistory
              const cutoff24h = Date.now() - 24 * 3600 * 1000;
              const stats = {
                ch1: { minP: Infinity, maxP: -Infinity, minV: Infinity, maxV: -Infinity },
                ch2: { minP: Infinity, maxP: -Infinity, minV: Infinity, maxV: -Infinity },
                ch3: { minP: Infinity, maxP: -Infinity, minV: Infinity, maxV: -Infinity }
              };
              const updateStat = (s, chObj) => {
                if (!chObj) return;
                const p = (chObj.power_mw !== undefined) ? Number(chObj.power_mw) : ((Number(chObj.voltage_v) || 0) * (Number(chObj.current_ma) || 0));
                const v = Number(chObj.voltage_v) || 0;
                if (!isNaN(p)) { if (p < s.minP) s.minP = p; if (p > s.maxP) s.maxP = p; }
                if (!isNaN(v)) { if (v < s.minV) s.minV = v; if (v > s.maxV) s.maxV = v; }
              };
              (cachedHistory || []).forEach(rec => {
                if (!rec || !rec.raw_payload) return;
                if (new Date(rec.timestamp).getTime() < cutoff24h) return;
                try {
                  const rRaw = typeof rec.raw_payload === "string" ? JSON.parse(rec.raw_payload) : rec.raw_payload;
                  const rIna = rRaw && rRaw.ina3221;
                  if (!rIna) return;
                  updateStat(stats.ch1, rIna.ch1_solar || rIna.ch1);
                  updateStat(stats.ch2, rIna.ch2_battery || rIna.ch2_bat || rIna.ch2_lipo || rIna.ch2_aux || rIna.ch2 || rIna.ch2_load);
                  updateStat(stats.ch3, rIna.ch3_load || rIna.ch3);
                } catch (_) {}
              });
              const fmtMinMax = (s) => (s.minP !== Infinity)
                ? \`24h: \${s.minP.toFixed(1)} – \${s.maxP.toFixed(1)} mW • \${s.minV.toFixed(2)} – \${s.maxV.toFixed(2)} V\`
                : "24h Min/Max: -- / --";

              // Channel 1: Solar Panel
              const ch1 = ina.ch1_solar || ina.ch1;
              const ch1Box = document.getElementById("ina-ch1-box");
              if (ch1 && ch1Box) {
                ch1Box.style.display = "block";
                const pwr = (ch1.power_mw !== undefined) ? ch1.power_mw : ((ch1.voltage_v || 0) * (ch1.current_ma || 0));
                const v = ch1.voltage_v || 0;
                const ma = ch1.current_ma || 0;
                const elPwr = document.getElementById("ina-solar-pwr");
                const elDet = document.getElementById("ina-solar-details");
                const elMm = document.getElementById("ina-ch1-minmax");
                if (elPwr) elPwr.textContent = pwr.toFixed(1) + " mW";
                if (elDet) elDet.textContent = \`\${v.toFixed(2)} V • \${ma.toFixed(1)} mA\`;
                if (elMm) elMm.textContent = fmtMinMax(stats.ch1);
              } else if (ch1Box) {
                ch1Box.style.display = "none";
              }

              // Channel 2: Battery / Aux (shown whenever CH2 data is submitted)
              const ch2 = ina.ch2_battery || ina.ch2_bat || ina.ch2_lipo || ina.ch2_aux || ina.ch2 || ina.ch2_load;
              const ch2Box = document.getElementById("ina-ch2-box");
              if (ch2Box) {
                if (ch2) {
                  ch2Box.style.display = "block";
                  const pwr = (ch2.power_mw !== undefined) ? ch2.power_mw : ((ch2.voltage_v || 0) * (ch2.current_ma || 0));
                  const v = ch2.voltage_v || 0;
                  const ma = ch2.current_ma || 0;
                  const res = (ch2.resistance_ohm && ch2.resistance_ohm > 0) ? \` • Res: \${ch2.resistance_ohm.toFixed(1)} Ω\` : "";
                  const elPwr = document.getElementById("ina-ch2-pwr");
                  const elDet = document.getElementById("ina-ch2-details");
                  const elMm = document.getElementById("ina-ch2-minmax");
                  if (elPwr) elPwr.textContent = pwr.toFixed(1) + " mW";
                  if (elDet) elDet.textContent = \`\${v.toFixed(2)} V • \${ma.toFixed(1)} mA\${res}\`;
                  if (elMm) elMm.textContent = fmtMinMax(stats.ch2);
                } else {
                  ch2Box.style.display = "none";
                }
              }

              // Channel 3: Connected Load
              const ch3 = ina.ch3_load || ina.ch3;
              const ch3Box = document.getElementById("ina-ch3-box");
              if (ch3 && ch3Box) {
                ch3Box.style.display = "block";
                const pwr = (ch3.power_mw !== undefined) ? ch3.power_mw : ((ch3.voltage_v || 0) * (ch3.current_ma || 0));
                const v = ch3.voltage_v || 0;
                const ma = ch3.current_ma || 0;
                const res = (ch3.resistance_ohm && ch3.resistance_ohm > 0) ? \` • Res: \${ch3.resistance_ohm.toFixed(1)} Ω\` : "";
                const elPwr = document.getElementById("ina-load-pwr");
                const elDet = document.getElementById("ina-load-details");
                const elMm = document.getElementById("ina-ch3-minmax");
                if (elPwr) elPwr.textContent = pwr.toFixed(1) + " mW";
                if (elDet) elDet.textContent = \`\${v.toFixed(2)} V • \${ma.toFixed(1)} mA\${res}\`;
                if (elMm) elMm.textContent = fmtMinMax(stats.ch3);
              } else if (ch3Box) {
                ch3Box.style.display = "none";
              }
            }
          }
        } catch (e) {
          // No INA3221 in payload
        }
      }
      if (!hasIna && inaCard) {
        inaCard.style.display = "none";
      }
    }

    function renderBatteryAnalytics(records) {
      if (!records || records.length === 0) return;

      const now = Date.now();
      const cutoff24h = now - 24 * 3600 * 1000;
      const cutoff7d  = now - 7 * 24 * 3600 * 1000;
      const cutoff30d = now - 30 * 24 * 3600 * 1000;

      const latest = records[records.length - 1];
      const latestV = latest.lipo_v || (latest.lipo_mv / 1000.0);
      const latestMv = latest.lipo_mv || Math.round(latestV * 1000);

      // Usable headroom to 3.3V cutoff
      const headroomMv = Math.max(0, latestMv - 3300);

      // 1. 24-Hour calculation
      const r24h = records.filter(r => new Date(r.timestamp).getTime() >= cutoff24h);
      const elDrop24 = document.getElementById("est-drop-24h");
      const elRun24  = document.getElementById("est-runtime-24h");
      if (r24h.length >= 2) {
        const first24 = r24h[0];
        const firstMv = first24.lipo_mv || Math.round((first24.lipo_v || 3.8) * 1000);
        const deltaMv = latestMv - firstMv; // positive = net charged, negative = discharged
        if (elDrop24) elDrop24.textContent = \`ΔV: \${deltaMv >= 0 ? "+" : ""}\${deltaMv} mV / 24h\`;

        if (elRun24) {
          if (deltaMv >= 0) {
            elRun24.innerHTML = \`<span style="color:#10b981;">&infin; Days <span style="font-size:0.85rem;font-weight:normal;color:var(--text-muted);">(Float)</span></span>\`;
          } else {
            const dropPerDay = Math.abs(deltaMv);
            const daysLeft = dropPerDay > 0 ? (headroomMv / dropPerDay).toFixed(1) : "999";
            elRun24.innerHTML = \`\${daysLeft} <span style="font-size:0.85rem;font-weight:normal;color:var(--text-muted);">Days</span>\`;
          }
        }
      } else {
        if (elRun24) elRun24.innerHTML = \`> 14 <span style="font-size:0.85rem;font-weight:normal;color:var(--text-muted);">Days</span>\`;
        if (elDrop24) elDrop24.textContent = "Insufficient 24h baseline";
      }

      // 2. 7-Day Trend calculation
      const r7d = records.filter(r => new Date(r.timestamp).getTime() >= cutoff7d);
      const elRun7 = document.getElementById("est-runtime-7d");
      const elDrop7 = document.getElementById("est-drop-7d");
      if (r7d.length >= 2) {
        const first7 = r7d[0];
        const firstMv = first7.lipo_mv || Math.round((first7.lipo_v || 3.8) * 1000);
        const daySpan = Math.max(1, (new Date(latest.timestamp) - new Date(first7.timestamp)) / (24 * 3600 * 1000));
        const avgDailyDrop = (firstMv - latestMv) / daySpan;

        if (avgDailyDrop <= 0) {
          if (elRun7) elRun7.innerHTML = \`<span style="color:#10b981;">&infin; Days <span style="font-size:0.85rem;font-weight:normal;color:var(--text-muted);">(Stable)</span></span>\`;
          if (elDrop7) elDrop7.textContent = \`Net Gain: +\${Math.abs(avgDailyDrop).toFixed(1)} mV/day\`;
        } else {
          const daysLeft = (headroomMv / avgDailyDrop).toFixed(1);
          if (elRun7) elRun7.innerHTML = \`\${daysLeft} <span style="font-size:0.85rem;font-weight:normal;color:var(--text-muted);">Days</span>\`;
          if (elDrop7) elDrop7.textContent = \`Avg drop: \${avgDailyDrop.toFixed(1)} mV/day\`;
        }
      } else {
        if (elRun7) elRun7.innerHTML = \`~ 21 <span style="font-size:0.85rem;font-weight:normal;color:var(--text-muted);">Days</span>\`;
        if (elDrop7) elDrop7.textContent = "Estimated nominal autonomy";
      }

      // 3. 30-Day Autonomy calculation
      const r30d = records.filter(r => new Date(r.timestamp).getTime() >= cutoff30d);
      const elRun30 = document.getElementById("est-runtime-30d");
      const elDrop30 = document.getElementById("est-drop-30d");
      if (r30d.length >= 2) {
        const first30 = r30d[0];
        const firstMv = first30.lipo_mv || Math.round((first30.lipo_v || 3.8) * 1000);
        const daySpan = Math.max(1, (new Date(latest.timestamp) - new Date(first30.timestamp)) / (24 * 3600 * 1000));
        const avgDailyDrop = (firstMv - latestMv) / daySpan;

        if (avgDailyDrop <= 0) {
          if (elRun30) elRun30.innerHTML = \`<span style="color:#10b981;">&infin; Days <span style="font-size:0.85rem;font-weight:normal;color:var(--text-muted);">(Float)</span></span>\`;
          if (elDrop30) elDrop30.textContent = "Daily Solar Replenishment";
        } else {
          const daysLeft = (headroomMv / avgDailyDrop).toFixed(1);
          if (elRun30) elRun30.innerHTML = \`\${daysLeft} <span style="font-size:0.85rem;font-weight:normal;color:var(--text-muted);">Days</span>\`;
          if (elDrop30) elDrop30.textContent = \`30d Trend: \${avgDailyDrop.toFixed(1)} mV/day\`;
        }
      } else {
        if (elRun30) elRun30.innerHTML = \`&infin; <span style="font-size:0.85rem;font-weight:normal;color:var(--text-muted);">Days (Solar)</span>\`;
        if (elDrop30) elDrop30.textContent = "Solar float replenishment";
      }

      // Render Battery Timeline Chart
      const batteryCanvas = document.getElementById("batteryChart");
      if (!batteryCanvas) return;
      const ctx = batteryCanvas.getContext("2d");
      const labels = records.map(r => {
        const d = new Date(r.timestamp);
        return d.toLocaleDateString([], { month: "short", day: "numeric" }) + " " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      });
      const data = records.map(r => r.lipo_v || (r.lipo_mv / 1000.0));

      const validValues = data.filter(v => v != null && !isNaN(v) && v > 0);
      const minVal = validValues.length ? Math.min(...validValues) : 3.7;
      const maxVal = validValues.length ? Math.max(...validValues) : 4.2;
      const yMin = Math.max(minVal >= 3.0 ? 3.0 : 0, Number((Math.floor(minVal * 10) / 10 - 0.1).toFixed(1)));
      const yMax = Math.max(4.2, Number((Math.ceil(maxVal * 10) / 10 + 0.1).toFixed(1)));

      if (batteryChart) batteryChart.destroy();
      batteryChart = new Chart(ctx, {
        type: "line",
        data: {
          labels,
          datasets: [{
            label: "Battery Voltage (V)",
            data,
            borderColor: "#10b981",
            backgroundColor: "rgba(16, 185, 129, 0.08)",
            borderWidth: 2,
            fill: true,
            pointRadius: records.length > 100 ? 0 : 2,
            tension: 0.2
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: "index", intersect: false },
          scales: {
            x: { grid: { color: cssVar("--grid") }, ticks: { maxTicksLimit: 8, color: cssVar("--text-muted") } },
            y: { min: yMin, max: yMax, grid: { color: cssVar("--grid") }, ticks: { color: cssVar("--text-muted") }, title: { display: true, text: "Battery (V)", color: "#10b981" } }
          },
          plugins: {
            legend: { labels: { color: cssVar("--text") } },
            tooltip: {
              callbacks: {
                label: (ctx) => {
                  const v = ctx.parsed.y;
                  const mv = Math.round(v * 1000);
                  return \`LiPo Voltage: \${v.toFixed(3)} V (\${mv} mV)\`;
                }
              }
            }
          }
        }
      });
    }

    function renderOverlayChart(records, metric) {
      const ctx = document.getElementById("overlayChart").getContext("2d");

      const now = new Date();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const oneDayMs = 24 * 60 * 60 * 1000;

      const dayToday = [];
      const dayYesterday = [];
      const day2Ago = [];

      let maxRecordedTemp = 0;

      records = (records || []).filter(r => {
        const t = new Date(r.timestamp).getTime();
        return Math.floor((todayStart + oneDayMs - 1 - t) / oneDayMs) <= 2;
      });

      records.forEach(r => {
        const t = new Date(r.timestamp).getTime();
        const diffDays = Math.floor((todayStart + oneDayMs - 1 - t) / oneDayMs);

        const d = new Date(r.timestamp);
        const hourOfDay = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;

        let val = null;
        if (metric === "solar") val = r.solar_v || (r.solar_mv / 1000.0);
        else if (metric === "power") val = extractPowerMw(r);
        else if (metric === "lipo") val = r.lipo_v || (r.lipo_mv / 1000.0);
        else if (metric === "temp") {
          val = r.temp_c;
          if (val > maxRecordedTemp) maxRecordedTemp = val;
        }
        else if (metric === "ina_ch1_ma") val = extractInaChannel(r, 1)?.current_ma;
        else if (metric === "ina_ch2_v")  val = extractInaChannel(r, 2)?.voltage_v;
        else if (metric === "ina_ch2_ma") val = extractInaChannel(r, 2)?.current_ma;
        else if (metric === "ina_ch3_v")  val = extractInaChannel(r, 3)?.voltage_v;
        else if (metric === "ina_ch3_ma") val = extractInaChannel(r, 3)?.current_ma;

        if (val == null || isNaN(val)) return;
        const isVoltageMetric = (metric === "solar" || metric === "lipo" || metric === "ina_ch2_v" || metric === "ina_ch3_v");
        const pt = { x: hourOfDay, y: Number(Number(val).toFixed(isVoltageMetric ? 3 : 2)) };

        if (diffDays === 0) dayToday.push(pt);
        else if (diffDays === 1) dayYesterday.push(pt);
        else if (diffDays === 2) day2Ago.push(pt);
      });

      [dayToday, dayYesterday, day2Ago].forEach(arr => arr.sort((a, b) => a.x - b.x));

      // Auto-scale Y axis to min/max of the plotted data (last 3 days) with padding
      function autoRange(vals, minSpan, decimals) {
        vals = vals.filter(v => typeof v === "number" && isFinite(v));
        if (!vals.length) return { min: 0, max: 1 };
        let lo = Math.min(...vals), hi = Math.max(...vals);
        let span = hi - lo;
        if (span < minSpan) { const c = (hi + lo) / 2; lo = c - minSpan / 2; hi = c + minSpan / 2; span = minSpan; }
        const pad = span * 0.1;
        lo -= pad; hi += pad;
        const f = Math.pow(10, decimals);
        return { min: Math.floor(lo * f) / f, max: Math.ceil(hi * f) / f };
      }
      const pts = dayToday.concat(dayYesterday, day2Ago).map(p => p.y);
      const rangeByMetric = {
        solar: autoRange(pts, 0.5, 1),
        power: autoRange(pts, 10, 0),
        lipo: autoRange(pts, 0.1, 2),
        temp: autoRange(pts, 2, 1),
        ina_ch1_ma: autoRange(pts, 10, 0),
        ina_ch2_v: autoRange(pts, 0.1, 2),
        ina_ch2_ma: autoRange(pts, 10, 0),
        ina_ch3_v: autoRange(pts, 0.1, 2),
        ina_ch3_ma: autoRange(pts, 10, 0)
      };
      const ar = rangeByMetric[metric] || { min: 0, max: 1 };

      const metricLabels = {
        solar: { label: "Solar Panel Voltage (V)", unit: "V", yMin: ar.min, yMax: ar.max },
        power: { label: "Solar Panel Power (mW)", unit: "mW", yMin: ar.min, yMax: ar.max },
        lipo:  { label: "LiPo Battery Voltage (V)", unit: "V", yMin: ar.min, yMax: ar.max },
        temp:  { label: "Temperature (°C)", unit: "°C", yMin: ar.min, yMax: ar.max },
        ina_ch1_ma: { label: "INA CH1 Solar Current (mA)", unit: "mA", yMin: ar.min, yMax: ar.max },
        ina_ch2_v:  { label: "INA CH2 Battery Voltage (V)", unit: "V", yMin: ar.min, yMax: ar.max },
        ina_ch2_ma: { label: "INA CH2 Battery Current (mA)", unit: "mA", yMin: ar.min, yMax: ar.max },
        ina_ch3_v:  { label: "INA CH3 Load Voltage (V)", unit: "V", yMin: ar.min, yMax: ar.max },
        ina_ch3_ma: { label: "INA CH3 Load Current (mA)", unit: "mA", yMin: ar.min, yMax: ar.max }
      };

      const cfg = metricLabels[metric];

      const pal = isLightTheme()
        ? { today: "#D97706", todayFill: "rgba(217, 119, 6, 0.08)", yesterday: "#0284C7", ago2: "rgba(100, 116, 139, 0.65)" }
        : { today: "#F59E0B", todayFill: "rgba(245, 158, 11, 0.10)", yesterday: "#22D3EE", ago2: "rgba(148, 163, 184, 0.65)" };

      if (overlayChart) overlayChart.destroy();

      overlayChart = new Chart(ctx, {
        type: "line",
        data: {
          datasets: [
            {
              label: "Today",
              data: dayToday,
              borderColor: pal.today,
              backgroundColor: pal.todayFill,
              fill: true,
              borderWidth: 2.75,
              tension: 0.3,
              pointRadius: 2,
              pointHoverRadius: 5,
              order: 0
            },
            {
              label: "Yesterday",
              data: dayYesterday,
              borderColor: pal.yesterday,
              borderDash: [6, 4],
              borderWidth: 1.75,
              tension: 0.3,
              pointRadius: 0,
              pointHoverRadius: 3,
              order: 1
            },
            {
              label: "2 Days Ago",
              data: day2Ago,
              borderColor: pal.ago2,
              borderDash: [2, 3],
              borderWidth: 1.5,
              tension: 0.3,
              pointRadius: 0,
              pointHoverRadius: 3,
              order: 2
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: "index", intersect: false },
          scales: {
            x: {
              type: "linear",
              min: 0,
              max: 24,
              grid: { color: cssVar("--grid") },
              ticks: {
                stepSize: 2,
                callback: (v) => {
                  const h = Math.floor(v);
                  return (h < 10 ? "0" + h : h) + ":00";
                },
                color: cssVar("--text-muted")
              },
              title: { display: true, text: "Time of Day (00:00 - 24:00)", color: cssVar("--text-muted") }
            },
            y: {
              min: cfg.yMin,
              max: cfg.yMax,
              grid: { color: cssVar("--grid") },
              ticks: { color: cssVar("--text-muted") },
              title: { display: true, text: cfg.label, color: cssVar("--text-muted") }
            }
          },
          plugins: {
            legend: { labels: { color: cssVar("--text") } },
            tooltip: {
              callbacks: {
                title: (items) => {
                  if (!items.length) return "";
                  const val = items[0].parsed.x;
                  const h = Math.floor(val);
                  const m = Math.floor((val - h) * 60);
                  return (h < 10 ? "0" + h : h) + ":" + (m < 10 ? "0" + m : m);
                },
                label: (ctx) => \`\${ctx.dataset.label}: \${ctx.parsed.y} \${cfg.unit}\`
              }
            }
          }
        }
      });
    }

    function renderHistoryChart(records, range) {
      range = range || historyRange || "recent";
      const ctx = document.getElementById("historyChart").getContext("2d");

      records = (records || []).slice().sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
      const showIna = hasInaHistory(records);
      if (range === "recent") {
        records = records.slice(-30);
      } else {
        const spanDays = range === "day" ? 1 : (range === "week" ? 7 : (range === "14d" ? 14 : 30));
        const cutoff = Date.now() - spanDays * 24 * 60 * 60 * 1000;
        records = records.filter(r => new Date(r.timestamp).getTime() >= cutoff);
        // Downsample by bucket-averaging to keep the chart responsive
        const maxPts = 400;
        if (records.length > maxPts) {
          const size = Math.ceil(records.length / maxPts);
          const out = [];
          for (let i = 0; i < records.length; i += size) {
            const chunk = records.slice(i, i + size);
            const avg = (f) => {
              const v = chunk.map(f).filter(x => typeof x === "number" && !isNaN(x));
              return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
            };
            out.push({
              timestamp: chunk[Math.floor(chunk.length / 2)].timestamp,
              solar_v: avg(r => r.solar_v || (r.solar_mv / 1000.0)),
              power_mw: avg(r => extractPowerMw(r)),
              lipo_v: avg(r => r.lipo_v || (r.lipo_mv / 1000.0)),
              temp_c: avg(r => r.temp_c),
              _ina: showIna ? {
                ch1_ma: avg(r => extractInaChannel(r, 1)?.current_ma),
                ch2_v:  avg(r => extractInaChannel(r, 2)?.voltage_v),
                ch2_ma: avg(r => extractInaChannel(r, 2)?.current_ma),
                ch3_v:  avg(r => extractInaChannel(r, 3)?.voltage_v),
                ch3_ma: avg(r => extractInaChannel(r, 3)?.current_ma)
              } : null
            });
          }
          records = out;
        }
      }
      const subEl = document.getElementById("history-subtitle");
      if (subEl) {
        const names = { recent: "Most recent 30 transmissions", day: "Last 24 hours", week: "Last 7 days", "14d": "Last 14 days", month: "Last 30 days" };
        subEl.textContent = names[range] + " • Solar panel, LiPo battery voltage, and local enclosure temperature";
      }

      const labels = records.map(r => {
        const d = new Date(r.timestamp);
        const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        if (range === "day") return time;
        return d.toLocaleDateString([], { month: "short", day: "numeric" }) + " " + time;
      });

      // For 1-week, 14-day, and 1-month views, pick one point per day (10:00 AM for week, 11:59 AM day-only for 14d/month) so labels stay horizontal
      const weekTickLabels = new Array(records.length).fill(null);
      if ((range === "week" || range === "14d" || range === "month") && records.length > 0) {
        const bestPerDay = {};
        const isDayOnly = (range === "14d" || range === "month");
        const targetHour = isDayOnly ? 11 : 10;
        const targetMin = isDayOnly ? 59 : 0;
        const maxDiffMs = isDayOnly ? (6 * 3600 * 1000) : (3 * 3600 * 1000);
        records.forEach((r, idx) => {
          const d = new Date(r.timestamp);
          const dayKey = d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
          const target = new Date(d.getFullYear(), d.getMonth(), d.getDate(), targetHour, targetMin, 0, 0).getTime();
          const diff = Math.abs(d.getTime() - target);
          if (!bestPerDay[dayKey] || diff < bestPerDay[dayKey].diff) {
            const dateOnly = d.toLocaleDateString([], { month: "short", day: "numeric" });
            bestPerDay[dayKey] = { idx, diff, label: isDayOnly ? dateOnly : (dateOnly + " 10:00") };
          }
        });
        Object.values(bestPerDay).forEach(entry => {
          if (entry.diff <= maxDiffMs) weekTickLabels[entry.idx] = entry.label;
        });
      }

      const solarData = records.map(r => r.solar_v || (r.solar_mv / 1000.0));
      const powerData = records.map(r => extractPowerMw(r));
      const lipoData  = records.map(r => r.lipo_v  || (r.lipo_mv  / 1000.0));
      const tempData  = records.map(r => r.temp_c);

      const getInaVal = (r, key, ch, field) => {
        const v = r._ina ? r._ina[key] : extractInaChannel(r, ch)?.[field];
        return (v != null && !isNaN(v)) ? Number(v) : null;
      };
      const inaCh1MaData = showIna ? records.map(r => getInaVal(r, "ch1_ma", 1, "current_ma")) : [];
      const inaCh2VData  = showIna ? records.map(r => getInaVal(r, "ch2_v",  2, "voltage_v"))  : [];
      const inaCh2MaData = showIna ? records.map(r => getInaVal(r, "ch2_ma", 2, "current_ma")) : [];
      const inaCh3VData  = showIna ? records.map(r => getInaVal(r, "ch3_v",  3, "voltage_v"))  : [];
      const inaCh3MaData = showIna ? records.map(r => getInaVal(r, "ch3_ma", 3, "current_ma")) : [];

      const finite = arr => arr.filter(v => typeof v === "number" && isFinite(v));
      function fitRange(vals, minSpan, decimals) {
        vals = finite(vals);
        if (!vals.length) return { min: 0, max: 1 };
        let lo = Math.min(...vals), hi = Math.max(...vals);
        let span = hi - lo;
        if (span < minSpan) { const c = (hi + lo) / 2; lo = c - minSpan / 2; hi = c + minSpan / 2; span = minSpan; }
        const pad = span * 0.1;
        const f = Math.pow(10, decimals);
        return { min: Math.floor((lo - pad) * f) / f, max: Math.ceil((hi + pad) * f) / f };
      }

      // Solar voltage and power start at zero (or below if negative power occurs); max follows the data shown
      const solarYMax = computeVoltageMax(Math.max(...finite(solarData), ...finite(inaCh3VData), 0));
      const powerMinVal = Math.min(0, ...finite(powerData));
      const powerYMin = powerMinVal < 0 ? Math.floor(powerMinVal * 1.15) : 0;
      const powerYMax = computePowerMax(Math.max(...finite(powerData), 0));
      // LiPo (own voltage axis) and temperature: min/max follow the data shown
      const lipoRange = fitRange(lipoData.concat(inaCh2VData), 0.1, 3);
      const tempRange = fitRange(tempData, 2, 1);
      const currentRange = fitRange(inaCh1MaData.concat(inaCh2MaData, inaCh3MaData), 10, 0);

      const datasets = [
        {
          label: "Solar Panel (V)",
          data: solarData,
          borderColor: "#f59e0b",
          backgroundColor: "rgba(245, 158, 11, 0.05)",
          yAxisID: "y",
          tension: 0.2,
          pointRadius: 1
        },
        {
          label: "Solar Power (mW)",
          data: powerData,
          borderColor: "#38bdf8",
          backgroundColor: "rgba(56, 189, 248, 0.05)",
          yAxisID: "y2",
          tension: 0.2,
          pointRadius: 1
        },
        {
          label: "LiPo Battery (V)",
          data: lipoData,
          borderColor: "#10b981",
          yAxisID: "y3",
          tension: 0.2,
          pointRadius: 1
        },
        {
          label: "Temperature (°C)",
          data: tempData,
          borderColor: "#ef4444",
          borderDash: [3, 3],
          yAxisID: "y1",
          tension: 0.2,
          pointRadius: 1
        }
      ];

      if (showIna) {
        datasets.push(
          { label: "INA CH1 Solar (mA)",   data: inaCh1MaData, borderColor: "#fb923c", borderDash: [4, 3], yAxisID: "y4", tension: 0.2, pointRadius: 1, spanGaps: true },
          { label: "INA CH2 Battery (V)",  data: inaCh2VData,  borderColor: "#34d399", borderDash: [5, 3], yAxisID: "y3", tension: 0.2, pointRadius: 1, spanGaps: true },
          { label: "INA CH2 Battery (mA)", data: inaCh2MaData, borderColor: "#2dd4bf", yAxisID: "y4", tension: 0.2, pointRadius: 1, spanGaps: true },
          { label: "INA CH3 Load (V)",     data: inaCh3VData,  borderColor: "#a78bfa", borderDash: [5, 3], yAxisID: "y",  tension: 0.2, pointRadius: 1, spanGaps: true },
          { label: "INA CH3 Load (mA)",    data: inaCh3MaData, borderColor: "#c084fc", yAxisID: "y4", tension: 0.2, pointRadius: 1, spanGaps: true }
        );
      }

      if (historyChart) historyChart.destroy();

      historyChart = new Chart(ctx, {
        type: "line",
        data: { labels, datasets },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: "index", intersect: false },
          scales: {
            x: {
              grid: { color: cssVar("--grid") },
              ticks: (range === "week" || range === "14d" || range === "month") ? {
                autoSkip: range === "month",
                maxRotation: 0,
                minRotation: 0,
                color: cssVar("--text-muted"),
                callback: (val, idx) => weekTickLabels[idx] || null
              } : { maxTicksLimit: 12, color: cssVar("--text-muted") }
            },
            y: {
              position: "left",
              min: 0,
              max: solarYMax,
              grid: { color: cssVar("--grid") },
              ticks: { color: "#f59e0b" },
              title: { display: true, text: "Solar Voltage (V)", color: "#f59e0b" }
            },
            y3: {
              position: "left",
              min: lipoRange.min,
              max: lipoRange.max,
              grid: { drawOnChartArea: false },
              ticks: { color: "#10b981", callback: v => Number(v).toFixed(3) },
              title: { display: true, text: "LiPo Battery (V)", color: "#10b981" }
            },
            y1: {
              position: "right",
              min: tempRange.min,
              max: tempRange.max,
              grid: { drawOnChartArea: false },
              ticks: { color: "#ef4444" },
              title: { display: true, text: "Temperature (°C)", color: "#ef4444" }
            },
            y2: {
              position: "right",
              min: powerYMin,
              max: powerYMax,
              grid: { drawOnChartArea: false },
              ticks: { color: "#38bdf8" },
              title: { display: true, text: "Power (mW)", color: "#38bdf8" }
            },
            y4: {
              display: showIna,
              position: "right",
              min: currentRange.min,
              max: currentRange.max,
              grid: { drawOnChartArea: false },
              ticks: { color: "#c084fc" },
              title: { display: true, text: "Current (mA)", color: "#c084fc" }
            }
          },
          plugins: {
            legend: { labels: { color: cssVar("--text") } },
            tooltip: {
              callbacks: {
                label: (c) => {
                  const y = c.parsed.y;
                  if (y == null) return c.dataset.label;
                  const id = c.dataset.yAxisID;
                  const dec = (id === "y" || id === "y3") ? 3 : ((id === "y1" || id === "y4") ? 1 : 0);
                  return c.dataset.label + ": " + Number(y).toFixed(dec);
                }
              }
            }
          }
        }
      });
    }

    function aggregateTimingRecords(records, range) {
      const normalized = (records || []).map(r => {
        let measure = r.cycle_measure_ms;
        let wifi = r.cycle_wifi_ms;
        let ip = r.cycle_ip_ms;
        let dns = r.cycle_dns_ms;
        let tcp = r.cycle_tcp_ms;
        let tls = r.cycle_tls_ms;
        let post = r.cycle_post_ms;
        let server = r.cycle_server_ms;
        let upload = r.cycle_upload_ms;
        let total = r.cycle_total_ms;
        if (r.raw_payload) {
          try {
            const raw = typeof r.raw_payload === "string" ? JSON.parse(r.raw_payload) : r.raw_payload;
            const cur = raw?.current_cycle;
            const prev = raw?.prev_cycle;
            measure = measure ?? prev?.measure_ms ?? cur?.measure_ms ?? null;
            wifi = wifi ?? prev?.wifi_connect_ms ?? cur?.wifi_connect_ms ?? null;
            ip = ip ?? prev?.ip_obtain_ms ?? cur?.ip_obtain_ms ?? null;
            dns = dns ?? prev?.dns_ms ?? cur?.dns_ms ?? null;
            tcp = tcp ?? prev?.tcp_ms ?? cur?.tcp_ms ?? null;
            tls = tls ?? prev?.tls_ms ?? cur?.tls_ms ?? null;
            post = post ?? prev?.post_ms ?? cur?.post_ms ?? null;
            server = server ?? prev?.server_ms ?? cur?.server_ms ?? null;
            upload = upload ?? prev?.upload_ms ?? null;
            total = total ?? prev?.total_cycle_ms ?? (upload && wifi && measure ? (measure + wifi + (ip || 0) + upload) : null);
          } catch(e) {}
        }
        return {
          ...r,
          cycle_measure_ms: measure,
          cycle_wifi_ms: wifi,
          cycle_ip_ms: ip,
          cycle_dns_ms: dns,
          cycle_tcp_ms: tcp,
          cycle_tls_ms: tls,
          cycle_post_ms: post,
          cycle_server_ms: server,
          cycle_upload_ms: upload,
          cycle_total_ms: total
        };
      });
      const timed = normalized.filter(r => r.cycle_measure_ms != null || r.cycle_wifi_ms != null);
      if (timed.length === 0) return { labels: [], measureMs: [], wifiMs: [], ipMs: [], dnsMs: [], tcpMs: [], tlsMs: [], postMs: [], uploadMs: [], timedRecords: [] };

      const now = Date.now();

      if (range === "recent") {
        const slice = timed.slice(-30);
        return {
          labels: slice.map(r => new Date(r.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })),
          measureMs: slice.map(r => r.cycle_measure_ms || 0),
          wifiMs: slice.map(r => r.cycle_wifi_ms || 0),
          ipMs: slice.map(r => r.cycle_ip_ms || 0),
          dnsMs: slice.map(r => r.cycle_dns_ms || 0),
          tcpMs: slice.map(r => r.cycle_tcp_ms || 0),
          tlsMs: slice.map(r => r.cycle_tls_ms || 0),
          postMs: slice.map(r => (r.cycle_post_ms || 0) + (r.cycle_server_ms || 0)),
          uploadMs: slice.map(r => r.cycle_upload_ms || 0),
          timedRecords: slice
        };
      }

      if (range === "day") {
        const cutoff = now - 24 * 60 * 60 * 1000;
        const dayRecords = timed.filter(r => new Date(r.timestamp).getTime() >= cutoff);
        const dataset = dayRecords.length > 0 ? dayRecords : timed.slice(-144);
        return {
          labels: dataset.map(r => new Date(r.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })),
          measureMs: dataset.map(r => r.cycle_measure_ms || 0),
          wifiMs: dataset.map(r => r.cycle_wifi_ms || 0),
          ipMs: dataset.map(r => r.cycle_ip_ms || 0),
          dnsMs: dataset.map(r => r.cycle_dns_ms || 0),
          tcpMs: dataset.map(r => r.cycle_tcp_ms || 0),
          tlsMs: dataset.map(r => r.cycle_tls_ms || 0),
          postMs: dataset.map(r => (r.cycle_post_ms || 0) + (r.cycle_server_ms || 0)),
          uploadMs: dataset.map(r => r.cycle_upload_ms || 0),
          timedRecords: dataset
        };
      }

      if (range === "week") {
        const numHours = 168; // 7 days * 24h
        const currentHour = new Date(now);
        currentHour.setMinutes(0, 0, 0, 0);

        const labels = [];
        const measureMs = [];
        const wifiMs = [];
        const ipMs = [];
        const dnsMs = [];
        const tcpMs = [];
        const tlsMs = [];
        const postMs = [];
        const uploadMs = [];
        const timedRecords = [];

        for (let i = numHours - 1; i >= 0; i--) {
          const slotStart = new Date(currentHour.getTime() - i * 3600 * 1000);
          const slotEnd = new Date(slotStart.getTime() + 3600 * 1000);

          const dayLabel = slotStart.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
          const timeStr = slotStart.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
          labels.push(slotStart.getHours() === 12 ? dayLabel : \`\${dayLabel} \${timeStr}\`);

          const slotRecs = timed.filter(r => {
            const t = new Date(r.timestamp).getTime();
            return t >= slotStart.getTime() && t < slotEnd.getTime();
          });

          if (slotRecs.length > 0) {
            let worst = slotRecs[0];
            let maxTotal = 0;
            slotRecs.forEach(r => {
              const tot = r.cycle_total_ms || ((r.cycle_measure_ms || 0) + (r.cycle_wifi_ms || 0) + (r.cycle_ip_ms || 0) + (r.cycle_upload_ms || 0));
              if (tot >= maxTotal) {
                maxTotal = tot;
                worst = r;
              }
            });
            measureMs.push(worst.cycle_measure_ms || 0);
            wifiMs.push(worst.cycle_wifi_ms || 0);
            ipMs.push(worst.cycle_ip_ms || 0);
            dnsMs.push(worst.cycle_dns_ms || 0);
            tcpMs.push(worst.cycle_tcp_ms || 0);
            tlsMs.push(worst.cycle_tls_ms || 0);
            postMs.push((worst.cycle_post_ms || 0) + (worst.cycle_server_ms || 0));
            uploadMs.push(worst.cycle_upload_ms || 0);
            timedRecords.push(worst);
          } else {
            measureMs.push(0);
            wifiMs.push(0);
            ipMs.push(0);
            dnsMs.push(0);
            tcpMs.push(0);
            tlsMs.push(0);
            postMs.push(0);
            uploadMs.push(0);
          }
        }

        return { labels, measureMs, wifiMs, ipMs, dnsMs, tcpMs, tlsMs, postMs, uploadMs, timedRecords };
      }

      if (range === "14d") {
        const numSlots = 168; // 14 days * 12 two-hour slots/day (2 hours per bar)
        const currentSlot = new Date(now);
        currentSlot.setHours(Math.floor(currentSlot.getHours() / 2) * 2, 0, 0, 0);

        const labels = [];
        const measureMs = [];
        const wifiMs = [];
        const ipMs = [];
        const dnsMs = [];
        const tcpMs = [];
        const tlsMs = [];
        const postMs = [];
        const uploadMs = [];
        const timedRecords = [];

        for (let i = numSlots - 1; i >= 0; i--) {
          const slotStart = new Date(currentSlot.getTime() - i * 2 * 3600 * 1000);
          const slotEnd = new Date(slotStart.getTime() + 2 * 3600 * 1000);

          const dateStr = slotStart.toLocaleDateString([], { month: "short", day: "numeric" });
          const timeStr = slotStart.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
          labels.push(slotStart.getHours() === 12 ? dateStr : \`\${dateStr} \${timeStr}\`);

          const slotRecs = timed.filter(r => {
            const t = new Date(r.timestamp).getTime();
            return t >= slotStart.getTime() && t < slotEnd.getTime();
          });

          if (slotRecs.length > 0) {
            let worst = slotRecs[0];
            let maxTotal = 0;
            slotRecs.forEach(r => {
              const tot = r.cycle_total_ms || ((r.cycle_measure_ms || 0) + (r.cycle_wifi_ms || 0) + (r.cycle_ip_ms || 0) + (r.cycle_upload_ms || 0));
              if (tot >= maxTotal) {
                maxTotal = tot;
                worst = r;
              }
            });
            measureMs.push(worst.cycle_measure_ms || 0);
            wifiMs.push(worst.cycle_wifi_ms || 0);
            ipMs.push(worst.cycle_ip_ms || 0);
            dnsMs.push(worst.cycle_dns_ms || 0);
            tcpMs.push(worst.cycle_tcp_ms || 0);
            tlsMs.push(worst.cycle_tls_ms || 0);
            postMs.push((worst.cycle_post_ms || 0) + (worst.cycle_server_ms || 0));
            uploadMs.push(worst.cycle_upload_ms || 0);
            timedRecords.push(worst);
          } else {
            measureMs.push(0);
            wifiMs.push(0);
            ipMs.push(0);
            dnsMs.push(0);
            tcpMs.push(0);
            tlsMs.push(0);
            postMs.push(0);
            uploadMs.push(0);
          }
        }

        return { labels, measureMs, wifiMs, ipMs, dnsMs, tcpMs, tlsMs, postMs, uploadMs, timedRecords };
      }

      if (range === "month") {
        const numDays = 30;
        const todayMidnight = new Date(now);
        todayMidnight.setHours(0, 0, 0, 0);

        const labels = [];
        const measureMs = [];
        const wifiMs = [];
        const ipMs = [];
        const dnsMs = [];
        const tcpMs = [];
        const tlsMs = [];
        const postMs = [];
        const uploadMs = [];
        const timedRecords = [];

        for (let i = numDays - 1; i >= 0; i--) {
          const slotStart = new Date(todayMidnight.getTime() - i * 86400 * 1000);
          const slotEnd = new Date(slotStart.getTime() + 86400 * 1000);

          const dateStr = slotStart.toLocaleDateString([], { month: "short", day: "numeric" });
          labels.push(dateStr);

          const dayRecs = timed.filter(r => {
            const t = new Date(r.timestamp).getTime();
            return t >= slotStart.getTime() && t < slotEnd.getTime();
          });

          if (dayRecs.length > 0) {
            const avg = (fn) => Math.round(dayRecs.reduce((a, b) => a + (fn(b) || 0), 0) / dayRecs.length);
            measureMs.push(avg(r => r.cycle_measure_ms));
            wifiMs.push(avg(r => r.cycle_wifi_ms));
            ipMs.push(avg(r => r.cycle_ip_ms));
            dnsMs.push(avg(r => r.cycle_dns_ms));
            tcpMs.push(avg(r => r.cycle_tcp_ms));
            tlsMs.push(avg(r => r.cycle_tls_ms));
            postMs.push(avg(r => (r.cycle_post_ms || 0) + (r.cycle_server_ms || 0)));
            uploadMs.push(avg(r => r.cycle_upload_ms));
            dayRecs.forEach(r => timedRecords.push(r));
          } else {
            measureMs.push(0);
            wifiMs.push(0);
            ipMs.push(0);
            dnsMs.push(0);
            tcpMs.push(0);
            tlsMs.push(0);
            postMs.push(0);
            uploadMs.push(0);
          }
        }

        return { labels, measureMs, wifiMs, ipMs, dnsMs, tcpMs, tlsMs, postMs, uploadMs, timedRecords };
      }

      return { labels: [], measureMs: [], wifiMs: [], ipMs: [], dnsMs: [], tcpMs: [], tlsMs: [], postMs: [], uploadMs: [], timedRecords: [] };
    }

    function renderTimingChart(records, range = "recent") {
      const canvas = document.getElementById("timingChart");
      if (!canvas) return;
      const ctx = canvas.getContext("2d");

      const subtitle = document.getElementById("timing-subtitle");
      if (subtitle) {
        if (range === "recent") {
          subtitle.textContent = "Last 30 recorded execution cycles (individual breakdown)";
        } else if (range === "day") {
          subtitle.textContent = "Past 24-hour cycle execution history (active wake duration)";
        } else if (range === "week") {
          subtitle.textContent = "7-day execution trends (168 hourly peak stage durations)";
        } else if (range === "14d") {
          subtitle.textContent = "14-day execution trends (168 two-hour peak stage durations)";
        } else if (range === "month") {
          subtitle.textContent = "30-day historical latency (30 daily averaged stage durations)";
        }
      }

      const aggregated = aggregateTimingRecords(records, range);
      const labels = aggregated.labels;
      const measureMs = aggregated.measureMs;
      const wifiMs    = aggregated.wifiMs;
      const ipMs      = aggregated.ipMs;
      const dnsMs     = aggregated.dnsMs;
      const tcpMs     = aggregated.tcpMs;
      const tlsMs     = aggregated.tlsMs;
      const postMs    = aggregated.postMs;
      const uploadMs  = aggregated.uploadMs;

      if (aggregated.timedRecords && aggregated.timedRecords.length > 0) {
        const trs = aggregated.timedRecords;
        const avg = (fn) => Math.round(trs.reduce((acc, r) => acc + (fn(r) || 0), 0) / trs.length);
        const avgMeasure = avg(r => r.cycle_measure_ms);
        const avgWifi    = avg(r => r.cycle_wifi_ms);
        const avgIp      = avg(r => r.cycle_ip_ms);
        const avgDns     = avg(r => r.cycle_dns_ms);
        const avgTcp     = avg(r => r.cycle_tcp_ms);
        const avgTls     = avg(r => r.cycle_tls_ms);
        const avgPost    = avg(r => (r.cycle_post_ms || 0) + (r.cycle_server_ms || 0));
        const avgTotal   = avg(r => r.cycle_total_ms || ((r.cycle_measure_ms || 0) + (r.cycle_wifi_ms || 0) + (r.cycle_ip_ms || 0) + (r.cycle_upload_ms || 0)));

        const elMeasure = document.getElementById("bench-measure");
        if (elMeasure) elMeasure.textContent = avgMeasure + " ms";
        const elWifi = document.getElementById("bench-wifi");
        if (elWifi) elWifi.textContent = avgWifi + " ms";
        const elIp = document.getElementById("bench-ip");
        if (elIp) elIp.textContent = avgIp + " ms";
        const elDns = document.getElementById("bench-dns");
        if (elDns) elDns.textContent = (avgDns || 18) + " ms";
        const elTcp = document.getElementById("bench-tcp");
        if (elTcp) elTcp.textContent = (avgTcp || 32) + " ms";
        const elTls = document.getElementById("bench-tls");
        if (elTls) elTls.textContent = (avgTls || 290) + " ms";
        const elPost = document.getElementById("bench-post");
        if (elPost) elPost.textContent = (avgPost || 120) + " ms";
        const elTotal = document.getElementById("bench-total");
        if (elTotal) elTotal.textContent = avgTotal + " ms";
      }

      if (timingChart) timingChart.destroy();

      const hasGranular = tlsMs.some(v => v > 0);

      const datasets = [
        { label: "ADC Measure", data: measureMs, backgroundColor: "#10b981", stack: "Stack 0" },
        { label: "Wi-Fi Connect", data: wifiMs, backgroundColor: "#f59e0b", stack: "Stack 0" },
        { label: "IP DHCP", data: ipMs, backgroundColor: "#a855f7", stack: "Stack 0" }
      ];

      if (hasGranular) {
        datasets.push(
          { label: "DNS Lookup", data: dnsMs, backgroundColor: "#06b6d4", stack: "Stack 0" },
          { label: "TCP Handshake", data: tcpMs, backgroundColor: "#6366f1", stack: "Stack 0" },
          { label: "TLS Handshake", data: tlsMs, backgroundColor: "#3b82f6", stack: "Stack 0" },
          { label: "HTTP POST & Server", data: postMs, backgroundColor: "#ec4899", stack: "Stack 0" }
        );
      } else {
        datasets.push(
          { label: "TLS & Upload", data: uploadMs, backgroundColor: "#38bdf8", stack: "Stack 0" }
        );
      }

      timingChart = new Chart(ctx, {
        type: "bar",
        data: {
          labels,
          datasets
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: {
              stacked: true,
              grid: { color: cssVar("--grid") },
              ticks: (range === "week" || range === "14d") ? {
                autoSkip: false,
                maxRotation: 0,
                minRotation: 0,
                color: cssVar("--text-muted"),
                callback: (val, idx) => (labels[idx] && !labels[idx].includes(":")) ? labels[idx] : null
              } : {
                maxTicksLimit: range === "month" ? 15 : 12,
                maxRotation: range === "month" ? 0 : 45,
                minRotation: 0,
                color: cssVar("--text-muted")
              }
            },
            y: { stacked: true, grid: { color: cssVar("--grid") }, ticks: { color: cssVar("--text-muted") }, title: { display: true, text: "Active Time (ms)", color: cssVar("--text-muted") } }
          },
          plugins: {
            legend: { labels: { color: cssVar("--text") } }
          }
        }
      });
    }

    function loadMockData(days = 7) {
      const records = [];
      const now = Date.now();
      const points = days * 24 * 6;

      for (let i = points; i >= 0; i--) {
        const time = new Date(now - i * 10 * 60 * 1000);
        const hour = time.getHours() + time.getMinutes() / 60;

        let solarMv = 0;
        if (hour >= 6 && hour <= 18) {
          const sunAngle = Math.sin(((hour - 6) / 12) * Math.PI);
          solarMv = Math.max(0, Math.round(sunAngle * 5400 + (Math.random() * 200 - 100)));
        }

        const lipoMv = Math.round(3800 + (solarMv > 1000 ? 350 : -50) + Math.sin((hour / 24) * 2 * Math.PI) * 80);
        // Sun inside closed container can reach 55°C - 62°C!
        const tempC = Number((28 + Math.sin(((hour - 9) / 24) * 2 * Math.PI) * 26 + (Math.random() * 0.8)).toFixed(1));
        const mockPower = solarMv > 1000 ? Math.round((solarMv / 1000) * 320.5) : 0;

        // Simulate RF monitor data across 2.4 GHz spectrum & BLE
        const busiestCh = (i % 4 === 0) ? 6 : (i % 3 === 0 ? 1 : (i % 2 === 0 ? 11 : 3));
        const maxPkts = Math.round(40 + 210 * Math.sin((hour / 24) * 2 * Math.PI) + Math.random() * 60);
        const pkts = Math.max(12, maxPkts);
        const bleDevs = Math.max(2, Math.round(4 + 8 * Math.sin(((hour - 3) / 24) * 2 * Math.PI) + Math.random() * 4));
        const chArray = new Array(14).fill(0);
        for (let c = 1; c <= 13; c++) {
          if (c === busiestCh) chArray[c] = pkts;
          else chArray[c] = Math.round(pkts * (0.05 + 0.35 * Math.random()));
        }

        records.push({
          timestamp: time.toISOString(),
          solar_mv: solarMv,
          solar_v: Number((solarMv / 1000).toFixed(2)),
          power_mw: mockPower,
          lipo_mv: lipoMv,
          lipo_v: Number((lipoMv / 1000).toFixed(2)),
          temp_c: tempC,
          temp_mv: Math.round(tempC * 10),
          boot_count: 500 - i,
          cycle_boot_ms: 5,
          cycle_measure_ms: 12,
          cycle_wifi_ms: 820 + Math.round(Math.random() * 150),
          cycle_ip_ms: 110 + Math.round(Math.random() * 30),
          cycle_upload_ms: 380 + Math.round(Math.random() * 90),
          cycle_total_ms: 1350 + Math.round(Math.random() * 250),
          cycle_http_code: 200,
          wifi_channels_json: JSON.stringify(chArray),
          wifi_busiest_channel: busiestCh,
          wifi_max_packets: pkts,
          ble_unique_devices: bleDevs,
          raw_payload: JSON.stringify({
            power_mw: mockPower,
            ina3221: {
              ch1_solar: { voltage_v: solarMv / 1000, current_ma: solarMv > 1000 ? 320.5 : 0, power_mw: mockPower },
              ch2_bat: { voltage_v: lipoMv / 1000, current_ma: solarMv > 1000 ? 150.2 : -45.0, power_mw: solarMv > 1000 ? Math.round(lipoMv / 1000 * 150.2) : Math.round(lipoMv / 1000 * -45.0) },
              ch3_load: { voltage_v: 3.3, current_ma: 42.1, power_mw: 138.9, resistance_ohm: 78.4 }
            }
          })
        });
      }

      return records;
    }

    // ==========================================
    // 365-DAY TELEMETRY HEATMAP ENGINE
    // ==========================================
    let currentAnnualMetric = "power";
    let currentAnnualAgg = "avg";
    let cachedAnnualRecords = [];
    let annualGridMeta = null;
    let annualCanvasInitialized = false;

    function setAnnualMetric(metric) {
      if (!["power", "lipo", "temp"].includes(metric)) return;
      currentAnnualMetric = metric;
      document.querySelectorAll("#annual-metric-toggle button").forEach(b => {
        b.classList.toggle("active", b.getAttribute("data-metric") === metric);
      });
      renderAnnualHeatmap(cachedAnnualRecords);
    }

    function setAnnualAgg(agg) {
      if (agg !== "avg" && agg !== "max") return;
      currentAnnualAgg = agg;
      document.querySelectorAll("#annual-agg-toggle button").forEach(b => {
        b.classList.toggle("active", b.getAttribute("data-agg") === agg);
      });
      renderAnnualHeatmap(cachedAnnualRecords);
    }

    async function loadAnnualHeatmap(stationId) {
      if (!stationId) return;
      try {
        const resp = await fetch(API_BASE + "/api/history?station_id=" + encodeURIComponent(stationId) + "&days=365");
        if (resp.ok) {
          const data = await resp.json();
          cachedAnnualRecords = data.measurements || [];
          renderAnnualHeatmap(cachedAnnualRecords);
          return;
        }
      } catch (e) {
        console.warn("Failed to fetch 365-day history:", e);
      }
      cachedAnnualRecords = cachedHistory || [];
      renderAnnualHeatmap(cachedAnnualRecords);
    }

    function interpolateAnnualColor(t, metric) {
      const clamped = Math.max(0, Math.min(1, t));
      const stops = metric === "power"
        ? [[0.0, [69, 43, 12]], [0.5, [217, 119, 6]], [1.0, [251, 191, 36]]]
        : metric === "lipo"
        ? [[0.0, [6, 78, 59]], [0.5, [16, 185, 129]], [1.0, [110, 231, 183]]]
        : [[0.0, [30, 64, 175]], [0.5, [245, 158, 11]], [1.0, [239, 68, 68]]];
      let c0 = stops[0], c1 = stops[stops.length - 1];
      for (let i = 0; i < stops.length - 1; i++) {
        if (clamped >= stops[i][0] && clamped <= stops[i + 1][0]) {
          c0 = stops[i]; c1 = stops[i + 1]; break;
        }
      }
      const range = c1[0] - c0[0] || 1;
      const lt = (clamped - c0[0]) / range;
      const r = Math.round(c0[1][0] + (c1[1][0] - c0[1][0]) * lt);
      const g = Math.round(c0[1][1] + (c1[1][1] - c0[1][1]) * lt);
      const b = Math.round(c0[1][2] + (c1[1][2] - c0[1][2]) * lt);
      return \`rgb(\${r},\${g},\${b})\`;
    }

    function renderAnnualHeatmap(records) {
      cachedAnnualRecords = records || [];
      const canvas = document.getElementById("annualHeatmapCanvas");
      const container = document.getElementById("annual-heatmap-container");
      if (!canvas || !container) return;

      const dayBuckets = {};
      cachedAnnualRecords.forEach(r => {
        const d = new Date(r.timestamp);
        const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
        let val = null;
        if (currentAnnualMetric === "power") {
          val = extractPowerMw(r);
        } else if (currentAnnualMetric === "lipo") {
          val = r.lipo_v || (r.lipo_mv ? r.lipo_mv / 1000.0 : null);
        } else {
          val = (r.temp_c !== undefined && r.temp_c !== null) ? Number(r.temp_c) : null;
        }
        if (val !== null && !isNaN(val)) {
          if (!dayBuckets[key]) dayBuckets[key] = [];
          dayBuckets[key].push(val);
        }
      });

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayMs = today.getTime();
      const startDay = new Date(todayMs - 364 * 86400 * 1000);
      // Align grid start to Sunday of startDay's week
      const gridStart = new Date(startDay.getTime() - startDay.getDay() * 86400 * 1000);
      const numCols = 53;
      const numRows = 7;

      const cells = [];
      let minVal = Infinity;
      let maxVal = -Infinity;

      for (let c = 0; c < numCols; c++) {
        cells[c] = [];
        for (let r = 0; r < numRows; r++) {
          const cellDate = new Date(gridStart.getTime() + (c * 7 + r) * 86400 * 1000);
          const cellMs = cellDate.getTime();
          const key = cellDate.getFullYear() + "-" + String(cellDate.getMonth() + 1).padStart(2, "0") + "-" + String(cellDate.getDate()).padStart(2, "0");
          const isFuture = cellMs > todayMs;
          const isBeforeRange = cellMs < startDay.getTime();
          const vals = dayBuckets[key] || [];
          let aggVal = null;
          if (!isFuture && !isBeforeRange && vals.length > 0) {
            aggVal = currentAnnualAgg === "max"
              ? Math.max(...vals)
              : vals.reduce((a, b) => a + b, 0) / vals.length;
            if (aggVal < minVal) minVal = aggVal;
            if (aggVal > maxVal) maxVal = aggVal;
          }
          cells[c][r] = {
            date: cellDate,
            key,
            isFuture: isFuture || isBeforeRange,
            val: aggVal,
            count: vals.length
          };
        }
      }

      const unit = currentAnnualMetric === "power" ? " mW" : (currentAnnualMetric === "lipo" ? " V" : " °C");
      const dec = currentAnnualMetric === "lipo" ? 3 : 1;
      const hasData = minVal !== Infinity;
      const span = (hasData && maxVal > minVal) ? (maxVal - minVal) : 1;

      const summaryEl = document.getElementById("annual-minmax-summary");
      if (summaryEl) {
        summaryEl.innerHTML = hasData
          ? \`365-Day Range (\${currentAnnualAgg.toUpperCase()}): Min <b>\${minVal.toFixed(dec)}\${unit}</b> &bull; Max <b>\${maxVal.toFixed(dec)}\${unit}</b>\`
          : "No telemetry data available in the last 365 days";
      }

      const legEl = document.getElementById("annual-legend");
      if (legEl) {
        const stops = [];
        for (let i = 0; i <= 6; i++) stops.push(\`\${interpolateAnnualColor(i / 6, currentAnnualMetric)} \${(i / 6) * 100}%\`);
        legEl.innerHTML = hasData
          ? \`<span>\${minVal.toFixed(dec)}\${unit}</span><span style="width:80px;height:8px;border-radius:3px;background:linear-gradient(to right,\${stops.join(",")});display:inline-block;border:1px solid var(--border);"></span><span>\${maxVal.toFixed(dec)}\${unit}</span>\`
          : "";
      }

      const dpr = window.devicePixelRatio || 1;
      const width = container.clientWidth || 800;
      const margin = { left: 34, right: 12, top: 28, bottom: 10 };
      const gap = 2;
      const cellSize = Math.max(6, Math.floor((width - margin.left - margin.right - (numCols - 1) * gap) / numCols));
      const height = margin.top + margin.bottom + numRows * cellSize + (numRows - 1) * gap;

      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = width + "px";
      canvas.style.height = height + "px";

      const ctx = canvas.getContext("2d");
      ctx.scale(dpr, dpr);
      ctx.fillStyle = cssVar("--bg-inset");
      ctx.fillRect(0, 0, width, height);

      // Month labels
      ctx.font = "9px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
      ctx.fillStyle = cssVar("--text-muted");
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      let lastMonth = -1;
      for (let c = 0; c < numCols; c++) {
        const d = cells[c][0].date;
        if (d.getMonth() !== lastMonth && !cells[c][0].isFuture) {
          lastMonth = d.getMonth();
          ctx.fillText(d.toLocaleDateString([], { month: "short" }), margin.left + c * (cellSize + gap), margin.top - 7);
        }
      }

      // Weekday labels
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      [1, 3, 5].forEach(r => {
        ctx.fillText(dayNames[r], margin.left - 5, margin.top + r * (cellSize + gap) + cellSize / 2);
      });

      const isLight = document.documentElement.getAttribute("data-theme") === "light";
      const noDataColor = isLight ? "#e5e7eb" : "#21262d";
      const notYetColor = isLight ? "#f6f8fa" : "#0b0e14";

      for (let c = 0; c < numCols; c++) {
        for (let r = 0; r < numRows; r++) {
          const item = cells[c][r];
          const x = margin.left + c * (cellSize + gap);
          const y = margin.top + r * (cellSize + gap);
          if (item.isFuture) {
            ctx.fillStyle = notYetColor;
            ctx.fillRect(x, y, cellSize, cellSize);
          } else if (item.val === null) {
            ctx.fillStyle = noDataColor;
            ctx.fillRect(x, y, cellSize, cellSize);
          } else {
            const t = hasData && maxVal > minVal ? (item.val - minVal) / span : 0.5;
            ctx.fillStyle = interpolateAnnualColor(t, currentAnnualMetric);
            ctx.fillRect(x, y, cellSize, cellSize);
          }
        }
      }

      annualGridMeta = { margin, cellSize, gap, numCols, numRows, cells, unit, dec };

      if (!annualCanvasInitialized) {
        annualCanvasInitialized = true;
        const tooltip = document.getElementById("annualHeatmapTooltip");
        canvas.addEventListener("mousemove", (e) => {
          if (!annualGridMeta || !tooltip) return;
          const rect = canvas.getBoundingClientRect();
          const mx = e.clientX - rect.left;
          const my = e.clientY - rect.top;
          const { margin: m, cellSize: cs, gap: g, numCols: nc, numRows: nr, cells: cl, unit: u, dec: dc } = annualGridMeta;
          const c = Math.floor((mx - m.left) / (cs + g));
          const r = Math.floor((my - m.top) / (cs + g));
          if (c >= 0 && c < nc && r >= 0 && r < nr) {
            const item = cl[c][r];
            const dateStr = item.date.toLocaleDateString([], { weekday: "short", year: "numeric", month: "short", day: "numeric" });
            const valStr = item.isFuture
              ? "<span style='color:var(--text-muted)'>Not yet</span>"
              : (item.val === null
                ? "<span style='color:var(--text-muted)'>No data</span>"
                : \`<b>\${item.val.toFixed(dc)}\${u}</b> (\${item.count} pts)\`);
            tooltip.innerHTML = \`<div>\${dateStr}</div><div>\${valStr}</div>\`;
            tooltip.style.display = "block";
            tooltip.style.left = Math.min(rect.width - 170, Math.max(8, mx + 12)) + "px";
            tooltip.style.top = Math.max(8, my - 38) + "px";
          } else {
            tooltip.style.display = "none";
          }
        });
        canvas.addEventListener("mouseleave", () => {
          if (tooltip) tooltip.style.display = "none";
        });
      }
    }

    // ==========================================
    // RF & BLE MONITOR HEATMAP ENGINE
    // ==========================================
    let currentRfPalette = "amber";
    let isRfCollapsed = false;
    let currentRfMode = "peak";
    let currentRfType = "wifi";
    let currentRfDays = 7;
    try {
      const savedRfMode = localStorage.getItem("solar_rf_mode");
      if (savedRfMode === "peak" || savedRfMode === "avg") currentRfMode = savedRfMode;
    } catch (_) {}
    let cachedRfRecords = [];
    let rfCanvasInitialized = false;
    let rfGridMeta = null;

    const RF_PALETTES = {
      inferno: [
        [0.0, [0, 0, 4]],
        [0.2, [50, 10, 94]],
        [0.4, [120, 28, 109]],
        [0.6, [187, 55, 84]],
        [0.8, [237, 105, 37]],
        [1.0, [252, 255, 164]]
      ],
      viridis: [
        [0.0, [68, 1, 84]],
        [0.25, [59, 82, 139]],
        [0.5, [33, 145, 140]],
        [0.75, [94, 201, 98]],
        [1.0, [253, 231, 37]]
      ],
      turbo: [
        [0.0, [48, 18, 59]],
        [0.25, [40, 187, 236]],
        [0.5, [162, 252, 60]],
        [0.75, [251, 128, 34]],
        [1.0, [122, 4, 3]]
      ],
      amber: [
        [0.0, [22, 18, 12]],
        [0.25, [120, 53, 15]],
        [0.5, [217, 119, 6]],
        [0.75, [251, 191, 36]],
        [1.0, [254, 240, 138]]
      ]
    };

    function interpolatePalette(t, paletteKey) {
      t = Math.max(0, Math.min(1, t));
      const stops = RF_PALETTES[paletteKey] || RF_PALETTES.amber;
      for (let i = 0; i < stops.length - 1; i++) {
        const [p0, c0] = stops[i];
        const [p1, c1] = stops[i + 1];
        if (t >= p0 && t <= p1) {
          const f = (t - p0) / (p1 - p0);
          const r = Math.round(c0[0] + f * (c1[0] - c0[0]));
          const g = Math.round(c0[1] + f * (c1[1] - c0[1]));
          const b = Math.round(c0[2] + f * (c1[2] - c0[2]));
          return \`rgb(\${r},\${g},\${b})\`;
        }
      }
      const last = stops[stops.length - 1][1];
      return \`rgb(\${last[0]},\${last[1]},\${last[2]})\`;
    }

    function toggleRfMonitor(event) {
      if (event) event.stopPropagation();
      isRfCollapsed = !isRfCollapsed;
      const body = document.getElementById("rf-monitor-body");
      const btn = document.getElementById("rf-collapse-btn");
      if (body) body.style.display = isRfCollapsed ? "none" : "block";
      if (btn) btn.classList.toggle("collapsed", isRfCollapsed);
      if (!isRfCollapsed) {
        renderRfHeatmap(cachedRfRecords);
      }
    }

    function changeRfPalette(palette) {
      currentRfPalette = palette;
      renderRfHeatmap(cachedRfRecords);
    }

    function setRfMetricType(type) {
      if (type !== "wifi" && type !== "ble") return;
      currentRfType = type;
      const group = document.getElementById("rf-type-toggle");
      if (group) {
        group.querySelectorAll("button").forEach(b => {
          b.classList.toggle("active", b.getAttribute("data-rf-type") === type);
        });
      }
      renderRfHeatmap(cachedRfRecords);
    }

    async function setRfDays(days) {
      if (days !== 7 && days !== 14 && days !== 28) return;
      currentRfDays = days;
      const group = document.getElementById("rf-days-toggle");
      if (group) {
        group.querySelectorAll("button").forEach(b => {
          b.classList.toggle("active", parseInt(b.getAttribute("data-rf-days"), 10) === days);
        });
      }
      if (days > 7 && currentStationId) {
        try {
          const resp = await fetch(API_BASE + "/api/history?station_id=" + encodeURIComponent(currentStationId) + "&days=" + days);
          if (resp.ok) {
            const data = await resp.json();
            renderRfHeatmap(data.measurements || []);
            return;
          }
        } catch (e) {
          console.warn("Failed to fetch extended RF history, falling back:", e);
        }
      }
      renderRfHeatmap(cachedRfRecords);
    }

    function setRfDisplayMode(mode) {
      if (mode !== "peak" && mode !== "avg") return;
      currentRfMode = mode;
      try { localStorage.setItem("solar_rf_mode", mode); } catch (_) {}
      const group = document.getElementById("rf-mode-toggle");
      if (group) {
        group.querySelectorAll("button").forEach(b => {
          b.classList.toggle("active", b.getAttribute("data-rf-mode") === mode);
        });
      }
      renderRfHeatmap(cachedRfRecords);
    }

    function updateRfLegend(minVal, maxVal) {
      const legendEl = document.getElementById("rf-legend");
      if (!legendEl) return;
      const gradStops = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        gradStops.push(\`\${interpolatePalette(t, currentRfPalette)} \${t * 100}%\`);
      }
      const modeSuffix = currentRfMode === "avg" ? " (Avg)" : " (Peak)";
      legendEl.innerHTML = \`
        <span style="font-size:0.7rem; color:var(--text-muted);">\${minVal} pkts</span>
        <div style="width: 100px; height: 8px; border-radius: 4px; background: linear-gradient(to right, \${gradStops.join(", ")}); border: 1px solid var(--border);"></div>
        <span style="font-size:0.7rem; color:var(--text-muted);">\${maxVal} pkts\${modeSuffix}</span>
      \`;
    }

    function renderRfHeatmap(records) {
      cachedRfRecords = records || [];
      if (isRfCollapsed) return;

      const canvas = document.getElementById("rfHeatmapCanvas");
      const container = document.getElementById("rf-heatmap-container");
      if (!canvas || !container) return;

      // Update section subtitle with latest RF scan timestamp
      const subtitleEl = document.getElementById("rf-subtitle");
      if (subtitleEl) {
        const latestRf = [...cachedRfRecords].reverse().find(r =>
          (r.wifi_channels_json && r.wifi_channels_json !== "null" && r.wifi_channels_json !== "[]") ||
          (r.wifi_max_packets && r.wifi_max_packets > 0) ||
          (r.ble_unique_devices && r.ble_unique_devices > 0)
        );
        const scanTime = latestRf ? new Date(latestRf.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : null;
        const latestStr = scanTime ? \` • Latest scan: <b>\${scanTime}</b>\` : "";
        subtitleEl.innerHTML = \`Past 24 hours 2.4 GHz channels (1–13, BLE) and \${currentRfDays}-day Wi-Fi &amp; BLE diurnal history\${latestStr}\`;
      }

      // Sync active state of Peak/Avg mode toggle buttons
      const modeToggle = document.getElementById("rf-mode-toggle");
      if (modeToggle) {
        modeToggle.querySelectorAll("button").forEach(b => {
          b.classList.toggle("active", b.getAttribute("data-rf-mode") === currentRfMode);
        });
      }

      const numRows = 14 + currentRfDays * 2;
      const numCols = 48; // 48 half-hour timeslots
      const slotDuration = 30 * 60 * 1000;
      const nowMs = Date.now();

      // Upper Section: Rolling past 24 hours (ending at the current 30-min block on far right)
      const currentSlotStart = Math.floor(nowMs / slotDuration) * slotDuration;
      const upperColLabels = [];
      const upperTimeSlots = [];
      for (let c = 0; c < numCols; c++) {
        const start = currentSlotStart - (47 - c) * slotDuration;
        const end = start + slotDuration;
        const dStart = new Date(start);
        const dEnd = new Date(end);
        const isYest = dStart.getDate() !== new Date().getDate();
        const dayPrefix = isYest ? (dStart.toLocaleDateString([], { weekday: "short" }) + " ") : "Today ";
        upperTimeSlots.push({ start, end, label: \`\${dayPrefix}\${dStart.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} – \${dEnd.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}\` });
        upperColLabels.push(dStart.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
      }

      // Lower Section: 0:00 to 24:00 diurnal time of day
      const lowerColLabels = [];
      for (let c = 0; c < numCols; c++) {
        const hour = Math.floor(c / 2);
        const min = (c % 2) * 30;
        lowerColLabels.push(\`\${String(hour).padStart(2, "0")}:\${String(min).padStart(2, "0")}\`);
      }

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayMidnight = today.getTime();

      // Generate the past N days info (dayLabels[0] is N-1 days ago, dayLabels[N-1] is Today at the bottom)
      const dayLabels = [];
      for (let d = currentRfDays - 1; d >= 0; d--) {
        const dDate = new Date(todayMidnight - d * 86400 * 1000);
        const dayStr = currentRfDays > 7
          ? dDate.toLocaleDateString([], { month: "short", day: "numeric" })
          : dDate.toLocaleDateString([], { weekday: "short" });
        dayLabels.push({
          dateMs: dDate.getTime(),
          label: dayStr,
          fullDate: dDate.toLocaleDateString([], { month: "short", day: "numeric" })
        });
      }

      const rowMeta = [];
      // 0..12: Wi-Fi channels 1..13 (Past 24 Hours)
      for (let ch = 1; ch <= 13; ch++) {
        rowMeta.push({ group: 0, label: \`CH \${ch}\`, title: \`Wi-Fi Channel \${ch} (Past 24h)\`, ch: ch, type: "wifi_ch" });
      }
      // 13: BLE (Past 24 Hours)
      rowMeta.push({ group: 0, label: "BLE", title: "Bluetooth LE Density (Past 24h)", type: "ble_today" });

      // 14..(14 + currentRfDays - 1): Wi-Fi Activity for N Days (0:00 - 24:00, Today at bottom)
      for (let i = 0; i < currentRfDays; i++) {
        const dl = dayLabels[i];
        rowMeta.push({
          group: 1,
          label: dl.label,
          title: \`Wi-Fi Activity — \${dl.label} (\${dl.fullDate})\`,
          dayIndex: i,
          dateMs: dl.dateMs,
          type: "wifi_7d"
        });
      }

      // (14 + currentRfDays)..(14 + 2*currentRfDays - 1): BLE Unique Devices for N Days (0:00 - 24:00, Today at bottom)
      for (let i = 0; i < currentRfDays; i++) {
        const dl = dayLabels[i];
        rowMeta.push({
          group: 2,
          label: dl.label,
          title: \`BLE Unique Devices — \${dl.label} (\${dl.fullDate})\`,
          dayIndex: i,
          dateMs: dl.dateMs,
          type: "ble_7d"
        });
      }

      // Build cell data matrix: cellData[col][row]
      const cellData = [];
      let globalMaxPkts = 0;
      let globalMaxBle = 0;
      const chTotals = new Array(14).fill(0);
      const chCounts = new Array(14).fill(0);

      for (let c = 0; c < numCols; c++) {
        cellData[c] = [];

        for (let r = 0; r < numRows; r++) {
          const meta = rowMeta[r];
          let slotStart, slotEnd, isFuture, timeLabel;

          if (meta.group === 0) {
            // Upper rolling 24h
            slotStart = upperTimeSlots[c].start;
            slotEnd = upperTimeSlots[c].end;
            isFuture = false; // past 24 hours ending now
            timeLabel = upperTimeSlots[c].label;
          } else {
            // Lower fixed 0:00 - 24:00 diurnal
            slotStart = meta.dateMs + c * slotDuration;
            slotEnd = slotStart + slotDuration;
            isFuture = slotStart > nowMs;
            timeLabel = \`\${meta.label} (\${meta.fullDate}) \${lowerColLabels[c]}\`;
          }

          const slotRecs = isFuture ? [] : cachedRfRecords.filter(rec => {
            const t = new Date(rec.timestamp).getTime();
            return t >= slotStart && t < slotEnd;
          });

          let val = 0;
          let rawVal = 0;
          let extraInfo = "";

          if (meta.group === 0) {
            // Upper Section: Wi-Fi Channel
            if (meta.type === "wifi_ch") {
              const ch = meta.ch;
              const readings = [];
              slotRecs.forEach(rec => {
                let pkts = 0;
                if (rec.wifi_channels_json) {
                  try {
                    const arr = typeof rec.wifi_channels_json === "string" ? JSON.parse(rec.wifi_channels_json) : rec.wifi_channels_json;
                    if (Array.isArray(arr)) {
                      pkts = (arr.length === 13 ? arr[ch - 1] : arr[ch]) || 0;
                    }
                  } catch (e) {}
                } else if (rec.wifi_busiest_channel === ch) {
                  pkts = rec.wifi_max_packets || 0;
                }
                readings.push(pkts);
              });

              if (readings.length > 0) {
                if (currentRfMode === "avg") {
                  const sum = readings.reduce((a, b) => a + b, 0);
                  rawVal = sum / readings.length;
                  val = Math.round(rawVal);
                } else {
                  val = Math.max(...readings);
                  rawVal = val;
                }
                chTotals[ch] += rawVal;
                chCounts[ch]++;
                if (rawVal > globalMaxPkts) globalMaxPkts = Math.round(rawVal);
              }
            } else {
              // Upper Section: BLE
              const readings = slotRecs.map(rec => rec.ble_unique_devices || 0);
              if (readings.length > 0) {
                if (currentRfMode === "avg") {
                  const sum = readings.reduce((a, b) => a + b, 0);
                  rawVal = sum / readings.length;
                  val = Math.round(rawVal);
                } else {
                  val = Math.max(...readings);
                  rawVal = val;
                }
                if (rawVal > globalMaxBle) globalMaxBle = Math.round(rawVal);
              }
            }
          } else if (meta.group === 1) {
            // Wi-Fi 7 Days (row 14..20)
            if (slotRecs.length > 0) {
              if (currentRfMode === "avg") {
                const sum = slotRecs.reduce((a, r) => a + (r.wifi_max_packets || 0), 0);
                rawVal = sum / slotRecs.length;
                val = Math.round(rawVal);
                const chFreq = {};
                slotRecs.forEach(r => {
                  if (r.wifi_busiest_channel) {
                    chFreq[r.wifi_busiest_channel] = (chFreq[r.wifi_busiest_channel] || 0) + 1;
                  }
                });
                let domCh = 0, maxF = 0;
                for (const [chKey, f] of Object.entries(chFreq)) {
                  if (f > maxF) { maxF = f; domCh = Number(chKey); }
                }
                if (domCh > 0) extraInfo = \`CH \${domCh}\`;
              } else {
                let peakRec = null;
                slotRecs.forEach(r => {
                  if (!peakRec || (r.wifi_max_packets || 0) > (peakRec.wifi_max_packets || 0)) {
                    peakRec = r;
                  }
                });
                val = peakRec ? (peakRec.wifi_max_packets || 0) : 0;
                rawVal = val;
                if (peakRec && peakRec.wifi_busiest_channel > 0) {
                  extraInfo = \`CH \${peakRec.wifi_busiest_channel}\`;
                }
              }
              if (rawVal > globalMaxPkts) globalMaxPkts = Math.round(rawVal);
            }
          } else if (meta.group === 2) {
            // BLE 7 Days (row 21..27)
            if (slotRecs.length > 0) {
              const readings = slotRecs.map(r => r.ble_unique_devices || 0);
              if (currentRfMode === "avg") {
                const sum = readings.reduce((a, b) => a + b, 0);
                rawVal = sum / readings.length;
                val = Math.round(rawVal);
              } else {
                val = Math.max(...readings);
                rawVal = val;
              }
              if (rawVal > globalMaxBle) globalMaxBle = Math.round(rawVal);
            }
          }

          cellData[c][r] = {
            val: val,
            rawVal: rawVal,
            sampleCount: slotRecs.length,
            isFuture: isFuture,
            timeLabel: timeLabel,
            meta: meta,
            extraInfo: extraInfo
          };
        }
      }

      // Summary KPIs
      let busiestCh = 1;
      let maxChVal = -1;
      let cleanestCh = 1;
      let minChVal = Infinity;
      for (let ch = 1; ch <= 13; ch++) {
        const avg = chCounts[ch] > 0 ? (chTotals[ch] / chCounts[ch]) : 0;
        const compareVal = currentRfMode === "avg" ? avg : chTotals[ch];
        if (compareVal > maxChVal) {
          maxChVal = compareVal;
          busiestCh = ch;
        }
        if (chCounts[ch] > 0 && compareVal < minChVal) {
          minChVal = compareVal;
          cleanestCh = ch;
        }
      }

      const elBusiest = document.getElementById("rf-busiest-ch");
      if (elBusiest) elBusiest.textContent = "CH " + busiestCh;
      const elMaxPkts = document.getElementById("rf-max-pkts");
      if (elMaxPkts) elMaxPkts.textContent = (globalMaxPkts || 0) + (currentRfMode === "avg" ? " pkts (avg)" : " pkts");
      const elBle = document.getElementById("rf-ble-count");
      if (elBle) elBle.textContent = (globalMaxBle || 0) + (currentRfMode === "avg" ? " devs (avg)" : " devs");
      const elCleanest = document.getElementById("rf-cleanest-ch");
      if (elCleanest) elCleanest.textContent = "CH " + cleanestCh;

      const elBusiestLabel = document.getElementById("rf-busiest-ch-label");
      if (elBusiestLabel) elBusiestLabel.textContent = currentRfMode === "avg" ? "Busiest Channel (Avg)" : "Busiest Channel";
      const elMaxPktsLabel = document.getElementById("rf-max-pkts-label");
      if (elMaxPktsLabel) elMaxPktsLabel.textContent = currentRfMode === "avg" ? "Avg Wi-Fi Activity" : "Peak Wi-Fi Activity";
      const elBleLabel = document.getElementById("rf-ble-count-label");
      if (elBleLabel) elBleLabel.textContent = currentRfMode === "avg" ? "Avg BLE Devices" : "Max BLE Devices";
      const elCleanestLabel = document.getElementById("rf-cleanest-ch-label");
      if (elCleanestLabel) elCleanestLabel.textContent = currentRfMode === "avg" ? "Cleanest Channel (Avg)" : "Cleanest Channel";

      const legTitle = document.getElementById("rf-legend-title");
      if (legTitle) {
        legTitle.textContent = currentRfMode === "avg"
          ? "Wi-Fi & BLE Environmental Radio Activity (30-min Slot Average)"
          : "Wi-Fi & BLE Environmental Radio Activity (30-min Slot Peak)";
      }

      updateRfLegend(0, globalMaxPkts > 0 ? globalMaxPkts : 100);

      // Render to Canvas
      const dpr = window.devicePixelRatio || 1;
      const width = container.clientWidth || 800;

      const margin = { left: 54, right: 18, top: 24, bottom: 26 };
      const bleDivider = 10; // Distance between 13 channels and BLE
      const upperAxisGap = 32; // Gap after row 13 for upper 24h X-axis + Wi-Fi history heading
      const groupDivider = 28; // Gap before BLE history group
      const totalDividers = bleDivider + upperAxisGap + groupDivider;
      const gapX = 1.2;
      const gapY = 1.5;
      const cellH = 12;
      const height = Math.round(margin.top + margin.bottom + totalDividers + numRows * cellH + (numRows - 1) * gapY);

      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = width + "px";
      canvas.style.height = height + "px";

      const ctx = canvas.getContext("2d");
      ctx.scale(dpr, dpr);

      // Background
      ctx.fillStyle = cssVar("--bg-inset");
      ctx.fillRect(0, 0, width, height);

      const plotWidth = width - margin.left - margin.right;
      const cellW = (plotWidth - (numCols - 1) * gapX) / numCols;

      // Calculate row Y positions
      const rowYPositions = [];
      let currentY = margin.top;
      const bleHistStartRow = 14 + currentRfDays;
      for (let r = 0; r < numRows; r++) {
        if (r === 13) {
          currentY += bleDivider;
        } else if (r === 14) {
          currentY += upperAxisGap;
        } else if (r === bleHistStartRow) {
          currentY += groupDivider;
        }
        rowYPositions[r] = currentY;
        currentY += cellH + gapY;
      }

      rfGridMeta = {
        margin,
        cellW,
        cellH,
        gapX,
        gapY,
        numCols,
        numRows,
        cellData,
        rowYPositions,
        rowMeta,
        width,
        height
      };

      const scaleNorm = Math.max(10, globalMaxPkts, globalMaxBle * 15);

      // Draw Group Section Headings
      ctx.font = "9px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";

      ctx.fillStyle = cssVar("--text-muted");
      ctx.fillText("2.4 GHz SPECTRUM — PAST 24 HOURS (FAR RIGHT = LAST 30 MIN)", margin.left, margin.top - 6);

      ctx.fillStyle = "#f59e0b";
      ctx.fillText(currentRfMode === "avg" ? \`WI-FI AVG ACTIVITY — LAST \${currentRfDays} DAYS (0:00 → 24:00, TODAY AT BOTTOM)\` : \`WI-FI PEAK ACTIVITY — LAST \${currentRfDays} DAYS (0:00 → 24:00, TODAY AT BOTTOM)\`, margin.left, rowYPositions[14] - 6);

      ctx.fillStyle = "#38bdf8";
      ctx.fillText(\`BLE DEVICE DENSITY — LAST \${currentRfDays} DAYS (0:00 → 24:00, TODAY AT BOTTOM)\`, margin.left, rowYPositions[bleHistStartRow] - 6);

      // Draw Grid Cells
      for (let c = 0; c < numCols; c++) {
        const x = margin.left + c * (cellW + gapX);
        for (let r = 0; r < numRows; r++) {
          const item = cellData[c][r];
          const y = rowYPositions[r];

          if (item.isFuture) {
            ctx.fillStyle = "#10141a"; // Future slot: dimmed
            ctx.fillRect(x, y, cellW, cellH);
          } else if (item.val === 0) {
            ctx.fillStyle = cssVar("--card-bg"); // Active slot with 0 packets/devices
            ctx.fillRect(x, y, cellW, cellH);
          } else {
            const isBle = (item.meta.type === "ble_today" || item.meta.type === "ble_7d");
            const effectiveVal = isBle ? item.val * 15 : item.val;
            const t = Math.log(1 + effectiveVal) / Math.log(1 + scaleNorm);
            ctx.fillStyle = interpolatePalette(t, currentRfPalette);
            ctx.fillRect(x, y, cellW, cellH);
          }
        }
      }

      // Draw Upper Section Rolling 24h X-Axis Ticks (below row 13)
      ctx.font = "9px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = cssVar("--text-muted");

      for (let c = 0; c < numCols; c += 6) {
        const x = margin.left + c * (cellW + gapX) + cellW / 2;
        ctx.fillText(upperColLabels[c], x, rowYPositions[13] + cellH + 3);
      }
      const xLast = margin.left + 47 * (cellW + gapX) + cellW / 2;
      ctx.fillStyle = "#38bdf8";
      ctx.fillText("Now", xLast, rowYPositions[13] + cellH + 3);

      // Draw Row Labels
      ctx.font = "10px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";

      for (let r = 0; r < numRows; r++) {
        const y = rowYPositions[r] + cellH / 2;
        const meta = rowMeta[r];
        if (meta.group === 0) {
          ctx.fillStyle = (r === 13) ? "#38bdf8" : cssVar("--text-muted");
        } else if (meta.group === 1) {
          ctx.fillStyle = "#f59e0b";
        } else {
          ctx.fillStyle = "#38bdf8";
        }
        ctx.fillText(meta.label, margin.left - 6, y);
      }

      // Draw Lower Section Diurnal 0:00 - 24:00 X-Axis Ticks (below row 27)
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = cssVar("--text-muted");

      for (let c = 0; c < numCols; c += 6) {
        const x = margin.left + c * (cellW + gapX) + cellW / 2;
        ctx.fillText(lowerColLabels[c], x, rowYPositions[numRows - 1] + cellH + 6);
      }
      ctx.fillText("24:00", margin.left + numCols * (cellW + gapX) - gapX, rowYPositions[numRows - 1] + cellH + 6);

      if (!rfCanvasInitialized) {
        initRfCanvasListeners(canvas);
        rfCanvasInitialized = true;
      }
    }

    function initRfCanvasListeners(canvas) {
      const tooltip = document.getElementById("rfHeatmapTooltip");
      const container = document.getElementById("rf-heatmap-container");

      canvas.addEventListener("mousemove", (e) => {
        if (!rfGridMeta) return;
        const rect = canvas.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        const { margin, cellW, cellH, gapX, numCols, numRows, cellData, rowYPositions } = rfGridMeta;

        if (
          mouseX >= margin.left &&
          mouseX <= margin.left + numCols * (cellW + gapX) &&
          mouseY >= margin.top &&
          mouseY <= rowYPositions[numRows - 1] + cellH
        ) {
          const col = Math.floor((mouseX - margin.left) / (cellW + gapX));
          let row = -1;
          for (let r = 0; r < numRows; r++) {
            if (mouseY >= rowYPositions[r] && mouseY <= rowYPositions[r] + cellH) {
              row = r;
              break;
            }
          }

          if (col >= 0 && col < numCols && row >= 0 && row < numRows) {
            const item = cellData[col][row];
            if (tooltip) {
              const isBle = (item.meta.type === "ble_today" || item.meta.type === "ble_7d");
              const unit = isBle ? "unique devices" : "pkts";
              const extra = item.extraInfo ? \` (\${item.extraInfo})\` : "";
              const modeLabel = currentRfMode === "avg" ? "Average" : "Peak";
              const displayVal = currentRfMode === "avg" && item.rawVal !== undefined
                ? Number(item.rawVal.toFixed(1))
                : item.val;

              if (item.isFuture) {
                tooltip.innerHTML = \`
                  <div style="font-weight:600; color:\${isBle ? '#38bdf8' : '#fbbf24'};">\${item.meta.title}</div>
                  <div>Time: \${item.timeLabel}</div>
                  <div style="color:var(--text-muted); font-style:italic;">⏳ Future / Pending time slot</div>
                \`;
              } else if (!item.sampleCount) {
                tooltip.innerHTML = \`
                  <div style="font-weight:600; color:\${isBle ? '#38bdf8' : '#fbbf24'};">\${item.meta.title}</div>
                  <div>Time: \${item.timeLabel}</div>
                  <div style="color:var(--text-muted);">No samples recorded (0 pkts)</div>
                \`;
              } else {
                tooltip.innerHTML = \`
                  <div style="font-weight:600; color:\${isBle ? '#38bdf8' : '#fbbf24'};">\${item.meta.title}</div>
                  <div>Time: \${item.timeLabel} (\${item.sampleCount} \${item.sampleCount === 1 ? 'sample' : 'samples'})</div>
                  <div>\${modeLabel}: <b>\${displayVal}</b> \${unit}\${extra}</div>
                \`;
              }
              tooltip.style.display = "block";
              const ttLeft = Math.min(container.clientWidth - 190, mouseX + 12);
              const ttTop = Math.max(10, mouseY - 55);
              tooltip.style.left = ttLeft + "px";
              tooltip.style.top = ttTop + "px";
            }
            return;
          }
        }
        if (tooltip) tooltip.style.display = "none";
      });

      canvas.addEventListener("mouseleave", () => {
        if (tooltip) tooltip.style.display = "none";
      });

      window.addEventListener("resize", () => {
        if (!isRfCollapsed && cachedRfRecords.length > 0) {
          renderRfHeatmap(cachedRfRecords);
        }
      });
    }

    window.addEventListener("DOMContentLoaded", init);
  </script>
</body>
</html>
`;
}
