import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NavLink } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Boxes,
  Check,
  Clock3,
  Cpu,
  HardDrive,
  LayoutDashboard,
  Search,
  Settings,
  WifiOff,
  X
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { getOverview } from "./services/api.js";

const navigation = [
  { label: "Overview", path: "/", icon: LayoutDashboard },
  { label: "Devices", path: "/devices", icon: Cpu },
  { label: "Alerts", path: "/alerts", icon: AlertTriangle },
  { label: "Inventory", path: "/inventory", icon: Boxes },
  { label: "Settings", path: "/settings", icon: Settings }
];

const statusLabels = {
  online: "Healthy",
  warning: "Warning",
  critical: "Critical",
  offline: "Offline"
};

const shortStatusLabels = {
  online: "OK",
  warning: "WARN",
  critical: "CRIT",
  offline: "OFF"
};

function Navigation({ query, onQueryChange }) {
  return (
    <header className="topbar">
      <NavLink to="/" className="brand" aria-label="OpsLens overview">
        <span className="brand-mark"><Activity size={20} strokeWidth={2.2} /></span>
        <span className="brand-copy">
          <strong>OpsLens</strong>
          <small>Every System. Every Detail. One View.</small>
        </span>
      </NavLink>

      <nav className="main-navigation" aria-label="Main navigation">
        {navigation.map(({ label, path, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
            end={path === "/"}
            className={({ isActive }) => `navigation-link${isActive ? " active" : ""}`}
            aria-disabled={path !== "/"}
            title={path === "/" ? undefined : "Available in a later build step"}
            onClick={(event) => {
              if (path !== "/") event.preventDefault();
            }}
          >
            <Icon size={16} aria-hidden="true" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="topbar-tools">
        <SearchBox query={query} onQueryChange={onQueryChange} />
        <span className="workspace-state"><i /> Mock workspace</span>
      </div>
    </header>
  );
}

function SearchBox({ query, onQueryChange }) {
  const inputRef = useRef(null);

  useEffect(() => {
    const handleShortcut = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
      }
      if (event.key === "Escape" && document.activeElement === inputRef.current) {
        onQueryChange("");
        inputRef.current.blur();
      }
    };

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [onQueryChange]);

  return (
    <label className="search-box">
      <Search size={16} aria-hidden="true" />
      <input
        ref={inputRef}
        type="search"
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        placeholder="Search devices"
        aria-label="Search devices by hostname or department"
      />
      {query ? (
        <button
          className="search-clear"
          type="button"
          onClick={() => {
            onQueryChange("");
            inputRef.current?.focus();
          }}
          aria-label="Clear search"
        >
          <X size={14} />
        </button>
      ) : (
        <kbd>CTRL K</kbd>
      )}
    </label>
  );
}

function MetricBar({ label, value }) {
  return (
    <div className="metric-bar">
      <div className="metric-bar-label">
        <span>{label}</span>
        <strong>{value}%</strong>
      </div>
      <div className="metric-track" role="meter" aria-label={`${label} usage`} aria-valuenow={value} aria-valuemin="0" aria-valuemax="100">
        <span style={{ width: `${Math.min(value, 100)}%` }} />
      </div>
    </div>
  );
}

function DeviceDrawer({ device, onClose, dialogRef }) {
  if (!device) return null;

  const statusLabel = statusLabels[device.status] ?? "Unknown";
  const lastSeen = device.lastSeen ?? "Just now";

  return (
    <div
      className="drawer-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        className="device-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="device-drawer-title"
        ref={dialogRef}
        tabIndex="-1"
      >
        <div className="drawer-topline">
          <span className="eyebrow">DEVICE DETAILS</span>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close device details">
            <X size={18} />
          </button>
        </div>
        <div className="drawer-title-row">
          <div>
            <p className="drawer-group">{device.group}</p>
            <h2 id="device-drawer-title" className="hostname">{device.hostname}</h2>
          </div>
          <span className={`status-pill status-${device.status}`}>
            <i />
            {statusLabel}
          </span>
        </div>

        <div className="drawer-meta">
          <div><span>Operating system</span><strong>{device.os}</strong></div>
          <div><span>Last check-in</span><strong>{lastSeen}</strong></div>
          <div><span>Endpoint ID</span><strong className="mono">{device.id}</strong></div>
        </div>

        <section className="drawer-section" aria-labelledby="resource-heading">
          <div className="drawer-section-heading">
            <h3 id="resource-heading">Resource usage</h3>
            <span>Current snapshot</span>
          </div>
          <div className="drawer-metrics">
            <MetricBar label="CPU" value={device.cpu} />
            <MetricBar label="Memory" value={device.ram} />
            <MetricBar label="Disk" value={device.disk} />
          </div>
        </section>

        {device.status !== "online" && (
          <section className={`recommended-action status-${device.status}`} aria-labelledby="next-step-heading">
            <div className="recommendation-mark"><ArrowRight size={17} /></div>
            <div>
              <span className="eyebrow">SUGGESTED NEXT STEP</span>
              <h3 id="next-step-heading">{device.nextStep ?? "Review the endpoint and confirm its current status."}</h3>
            </div>
          </section>
        )}

        <p className="drawer-footnote">Sample workspace data · Agent integration pending</p>
      </aside>
    </div>
  );
}

function StatusLegend({ devices }) {
  const counts = devices.reduce((result, device) => {
    result[device.status] = (result[device.status] ?? 0) + 1;
    return result;
  }, {});

  return (
    <div className="status-legend" aria-label="Device status legend">
      {Object.entries(statusLabels).map(([status, label]) => (
        <span className={`legend-item status-${status}`} key={status}>
          <i />
          {label}
          <b>{counts[status] ?? 0}</b>
        </span>
      ))}
    </div>
  );
}

function FleetWall({ devices, onSelectDevice }) {
  const groups = [...new Set(devices.map((device) => device.group))];

  return (
    <section className="panel fleet-panel" aria-labelledby="fleet-wall-heading">
      <div className="panel-heading fleet-heading">
        <div>
          <div className="panel-kicker">THE FLEET</div>
          <h2 id="fleet-wall-heading">Fleet wall</h2>
          <p>Every endpoint, grouped by where it lives.</p>
        </div>
        <span className="fleet-total"><strong>{devices.length}</strong><span>devices</span></span>
      </div>

      <StatusLegend devices={devices} />

      {devices.length === 0 ? (
        <div className="empty-state">
          <Search size={21} />
          <strong>No devices match that search.</strong>
          <span>Try a hostname or department name.</span>
        </div>
      ) : (
        <div className="fleet-groups">
          {groups.map((group) => {
            const groupDevices = devices.filter((device) => device.group === group);
            return (
              <section className="fleet-group" key={group} aria-label={`${group}, ${groupDevices.length} devices`}>
                <div className="fleet-group-heading">
                  <h3>{group}</h3>
                  <span>{groupDevices.length}</span>
                </div>
                <div className="device-grid">
                  {groupDevices.map((device) => (
                    <button
                      className={`device-tile status-${device.status}`}
                      key={device.id}
                      type="button"
                      onClick={(event) => onSelectDevice(device, event.currentTarget)}
                      aria-label={`${device.hostname}, ${statusLabels[device.status]}, CPU ${device.cpu}%, memory ${device.ram}%, disk ${device.disk}%. View details.`}
                      title={`${device.hostname} · ${statusLabels[device.status]}`}
                    >
                      <span className="tile-id">{device.hostname.slice(-2)}</span>
                      <span className="tile-state">{shortStatusLabels[device.status]}</span>
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}

function ProblemList({ attention, onSelectDevice }) {
  return (
    <section className="panel problem-panel" aria-labelledby="problem-list-heading">
      <div className="panel-heading">
        <div>
          <div className="panel-kicker">PRIORITY QUEUE</div>
          <h2 id="problem-list-heading">Needs attention</h2>
          <p>Ranked by severity, with a next step.</p>
        </div>
        <span className="problem-count">{attention.length.toString().padStart(2, "0")}</span>
      </div>

      {attention.length === 0 ? (
        <div className="empty-state compact-empty">
          <Check size={20} />
          <strong>Nothing needs attention.</strong>
          <span>Your fleet is looking good.</span>
        </div>
      ) : (
        <ol className="problem-list">
          {attention.map((device, index) => (
            <li className="problem-item" key={device.id}>
              <button
                type="button"
                className="problem-open"
                onClick={(event) => onSelectDevice(device, event.currentTarget)}
                aria-label={`Open ${device.hostname} details`}
              >
                <span className="problem-rank">{String(index + 1).padStart(2, "0")}</span>
                <span className={`problem-status status-${device.status}`}>
                  <i />
                  {statusLabels[device.status]}
                </span>
                <span className="problem-chevron"><ArrowRight size={15} /></span>
              </button>
              <button type="button" className="problem-device" onClick={(event) => onSelectDevice(device, event.currentTarget)}>
                <strong className="hostname">{device.hostname}</strong>
                <span>{device.group}</span>
              </button>
              <p className="problem-reason">{device.reason}</p>
              <div className="problem-next">
                <span>Next</span>
                <p>{device.nextStep}</p>
              </div>
              <div className="problem-duration"><Clock3 size={13} />{device.duration}</div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function TrendChart({ trend }) {
  const [range, setRange] = useState(8);
  const visibleTrend = trend.slice(-range);
  const ranges = [2, 4, 8];

  return (
    <section className="panel trend-panel" aria-labelledby="trend-heading">
      <div className="panel-heading trend-heading">
        <div>
          <div className="panel-kicker">RESOURCE HEALTH</div>
          <h2 id="trend-heading">Utilisation over time</h2>
          <p>Fleet averages across reporting devices.</p>
        </div>
        <div className="range-switch" role="group" aria-label="Trend time range">
          {ranges.map((hours) => (
            <button
              type="button"
              key={hours}
              className={range === hours ? "selected" : ""}
              aria-pressed={range === hours}
              onClick={() => setRange(hours)}
            >
              {hours}h
            </button>
          ))}
        </div>
      </div>

      <div className="chart-legend">
        <span><i className="legend-cpu" />CPU</span>
        <span><i className="legend-ram" />RAM</span>
        <span><i className="legend-disk" />Disk</span>
        <span className="chart-unit">PERCENT</span>
      </div>
      <div className="trend-chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={visibleTrend} margin={{ top: 10, right: 12, left: -20, bottom: 0 }}>
            <CartesianGrid stroke="#E3E5EA" strokeDasharray="3 5" vertical={false} />
            <XAxis dataKey="time" tick={{ fontSize: 11, fill: "#545B69" }} axisLine={false} tickLine={false} />
            <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={{ fontSize: 11, fill: "#545B69" }} axisLine={false} tickLine={false} />
            <Tooltip
              formatter={(value, name) => [`${value}%`, name.toUpperCase()]}
              contentStyle={{ border: "1px solid #E3E5EA", borderRadius: 8, boxShadow: "0 8px 24px #0e11161a", fontSize: 12 }}
              labelStyle={{ color: "#545B69", marginBottom: 4 }}
            />
            <Line type="monotone" dataKey="cpu" name="CPU" stroke="#2743E3" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
            <Line type="monotone" dataKey="ram" name="RAM" stroke="#5369E9" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
            <Line type="monotone" dataKey="disk" name="Disk" stroke="#8998F0" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function Overview({ query, setQuery }) {
  const [data, setData] = useState(null);
  const [loadState, setLoadState] = useState("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [selectedDevice, setSelectedDevice] = useState(null);
  const [clock, setClock] = useState(Date.now);
  const dialogRef = useRef(null);
  const triggerRef = useRef(null);

  const loadOverview = useCallback(async () => {
    setLoadState("loading");
    setErrorMessage("");
    try {
      const overview = await getOverview();
      setData(overview);
      setLoadState("ready");
    } catch (error) {
      console.error("Could not load OpsLens overview", error);
      setErrorMessage(error instanceof Error ? error.message : "An unexpected error occurred.");
      setLoadState("error");
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!selectedDevice) {
      triggerRef.current?.focus();
      return undefined;
    }

    const priorOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();

    const handleDialogKeys = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setSelectedDevice(null);
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;

      const focusable = [...dialogRef.current.querySelectorAll("button:not([disabled])")];
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleDialogKeys);
    return () => {
      document.body.style.overflow = priorOverflow;
      document.removeEventListener("keydown", handleDialogKeys);
    };
  }, [selectedDevice]);

  const filteredDevices = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!data || !normalizedQuery) return data?.devices ?? [];
    return data.devices.filter((device) =>
      `${device.hostname} ${device.group}`.toLowerCase().includes(normalizedQuery)
    );
  }, [data, query]);

  const filteredAttention = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!data || !normalizedQuery) return data?.attention ?? [];
    return data.attention.filter((device) =>
      `${device.hostname} ${device.group} ${device.reason}`.toLowerCase().includes(normalizedQuery)
    );
  }, [data, query]);

  const openDevice = (device, trigger = null) => {
    if (trigger) triggerRef.current = trigger;
    setSelectedDevice(device);
  };

  if (loadState === "loading") {
    return (
      <main className="page-shell">
        <div className="loading-state" role="status" aria-live="polite">
          <span className="loading-mark"><Activity size={22} /></span>
          <div className="skeleton-line skeleton-title" />
          <div className="skeleton-line" />
          <span>Loading your fleet overview…</span>
        </div>
      </main>
    );
  }

  if (loadState === "error") {
    return (
      <main className="page-shell">
        <div className="error-state" role="alert">
          <span className="error-icon"><WifiOff size={22} /></span>
          <div className="panel-kicker">CONNECTION ISSUE</div>
          <h1>We couldn't load your fleet.</h1>
          <p>{errorMessage || "Check the API connection, then try again."}</p>
          <button className="primary-button" type="button" onClick={loadOverview}>Try again</button>
        </div>
      </main>
    );
  }

  const attentionCount = data.attention.length;
  const updatedAt = Date.parse(data.updatedAt);
  const isStale = Number.isFinite(updatedAt) && clock - updatedAt > 5 * 60 * 1000;

  return (
    <main className="page-shell">
      <div className="page-intro">
        <div>
          <div className="page-kicker"><span>WORKSPACE</span><i /> OVERVIEW</div>
          <h1>
            <span className="headline-count">{attentionCount}</span>
            {" "}machine{attentionCount === 1 ? "" : "s"} need{attentionCount === 1 ? "s" : ""} your attention.
          </h1>
          <p className="page-subtitle">A clear view of what needs action across your infrastructure.</p>
        </div>
        <div className="fleet-health">
          <span className="health-caption">REPORTING HEALTHY</span>
          <div className="health-number">{data.online}<span>/{data.total}</span></div>
          <div className="health-foot">
            <span className="status-dot status-online" />
            {data.online} online
            <span className="health-divider" />
            <span className={`status-dot ${data.offline ? "status-offline" : "status-online"}`} />
            {data.offline} offline
          </div>
        </div>
      </div>

      <div className="overview-meta">
        <span className={`freshness ${isStale ? "stale" : ""}`}>
          <i />
          {isStale ? "Data may be stale" : "Sample data"}
          <span>·</span>
          {Number.isFinite(updatedAt) ? `Updated ${new Date(updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Update time unavailable"}
        </span>
        {query && (
          <span className="filter-summary">
            Showing {filteredDevices.length} of {data.total} devices
            <button type="button" onClick={() => setQuery("")}>Clear filter</button>
          </span>
        )}
      </div>

      <div className="overview-grid">
        <FleetWall devices={filteredDevices} onSelectDevice={openDevice} />
        <ProblemList attention={filteredAttention} onSelectDevice={openDevice} />
        <TrendChart trend={data.trend} />
      </div>

      <footer className="page-footer">
        <span>OPSLENS <i /> ENDPOINT OPERATIONS</span>
        <span>Sample workspace · FastAPI integration ready</span>
      </footer>

      <DeviceDrawer
        device={selectedDevice}
        onClose={() => setSelectedDevice(null)}
        dialogRef={dialogRef}
      />
    </main>
  );
}

export default function App() {
  const [query, setQuery] = useState("");

  return (
    <div className="app-shell">
      <Navigation query={query} onQueryChange={setQuery} />
      <Overview query={query} setQuery={setQuery} />
    </div>
  );
}
