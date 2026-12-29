import { useEffect, useMemo, useState } from "react";
import { NavLink } from "react-router-dom";
import { Activity, AlertTriangle, Boxes, ChevronDown, CircleHelp, Command, Cpu, LayoutDashboard, Search, Settings, Wifi, WifiOff } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { getOverview } from "./services/api.js";

const nav = [
  { label:"Overview", icon:LayoutDashboard, path:"/" },
  { label:"Devices", icon:Cpu, path:"/devices" },
  { label:"Alerts", icon:AlertTriangle, path:"/alerts" },
  { label:"Inventory", icon:Boxes, path:"/inventory" },
  { label:"Settings", icon:Settings, path:"/settings" }
];

function Sidebar() {
  return <aside className="sidebar">
    <div className="brand"><div className="brand-mark"><Activity size={19}/></div><div><div className="brand-name">OpsLens</div><div className="brand-caption">ENDPOINT OPERATIONS</div></div></div>
    <button className="workspace"><span className="workspace-dot"/> Campus network <ChevronDown size={15}/></button>
    <div className="nav-label">WORKSPACE</div>
    <nav aria-label="Main navigation">{nav.map(item => <NavLink key={item.label} to={item.path} end={item.path==="/"} className={({isActive})=>"nav-link "+(isActive?"active":"")} onClick={e=>{if(item.path!=="/"){e.preventDefault();}}} aria-disabled={item.path!=="/"} title={item.path==="/"?"Overview":"Available in a later build step"}><item.icon size={17}/><span>{item.label}</span>{item.label==="Alerts"&&<span className="nav-count">4</span>}</NavLink>)}</nav>
    <div className="sidebar-bottom"><div className="connection"><span className="live-dot"/> API connection <span className="connection-state">MOCK</span></div><div className="user-row"><div className="avatar">IT</div><div><strong>IT Administrator</strong><small>Workspace owner</small></div><CircleHelp size={16}/></div></div>
  </aside>;
}

function MetricChart({title,dataKey,color,unit,threshold}) {
  return <section className="panel chart-panel">
    <div className="panel-heading"><div><h3>{title}</h3><p>Fleet average · last 8 hours</p></div><span className="chart-unit">{unit}</span></div>
    <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={[]} margin={{top:10,right:8,left:-25,bottom:0}}>
      <defs><linearGradient id={dataKey+"Fill"} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.18}/><stop offset="100%" stopColor={color} stopOpacity={0.01}/></linearGradient></defs>
      <CartesianGrid stroke="#e8e7df" strokeDasharray="2 4" vertical={false}/><XAxis dataKey="time" tick={{fontSize:10,fill:"#898b83"}} axisLine={false} tickLine={false}/><YAxis domain={[0,100]} tick={{fontSize:10,fill:"#898b83"}} axisLine={false} tickLine={false}/><Tooltip/>
      <ReferenceLine y={threshold} stroke="#c38b3e" strokeDasharray="4 4"/><Area type="monotone" dataKey={dataKey} stroke={color} strokeWidth={2} fill={"url(#"+dataKey+"Fill)"} data={undefined}/>
    </AreaChart></ResponsiveContainer></div>
  </section>;
}

function FleetChart({title,dataKey,color,threshold,data}) {
  return <section className="panel chart-panel"><div className="panel-heading"><div><h3>{title}</h3><p>Fleet average · last 8 hours</p></div><span className="chart-unit">%</span></div>
    <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data} margin={{top:10,right:8,left:-25,bottom:0}}><defs><linearGradient id={dataKey+"Fill"} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.17}/><stop offset="100%" stopColor={color} stopOpacity={0.01}/></linearGradient></defs><CartesianGrid stroke="#e8e7df" strokeDasharray="2 4" vertical={false}/><XAxis dataKey="time" tick={{fontSize:10,fill:"#898b83"}} axisLine={false} tickLine={false}/><YAxis domain={[0,100]} tick={{fontSize:10,fill:"#898b83"}} axisLine={false} tickLine={false}/><Tooltip formatter={v=>[v+"%","Average"]}/><ReferenceLine y={threshold} stroke="#c38b3e" strokeDasharray="4 4"/><Area type="monotone" dataKey={dataKey} stroke={color} strokeWidth={2} fill={"url(#"+dataKey+"Fill)"}/></AreaChart></ResponsiveContainer></div>
  </section>;
}

function Overview({query}) {
  const [data,setData]=useState(null); const [error,setError]=useState(false);
  useEffect(()=>{getOverview().then(setData).catch(()=>setError(true));},[]);
  const filtered=useMemo(()=>data?.devices.filter(d=>(d.hostname+" "+d.group).toLowerCase().includes(query.toLowerCase()))||[],[data,query]);
  if(error) return <div className="state-panel"><WifiOff/><h2>Overview unavailable</h2><p>Could not load the fleet summary. Check the API connection and try again.</p></div>;
  if(!data) return <div className="state-panel"><Activity/><h2>Loading fleet data</h2><p>Preparing the latest device summary…</p></div>;
  const statusText=d=>d.status==="offline"?"Offline":d.status==="critical"?"Critical":"Warning";
  return <main className="content">
    <div className="page-heading"><div><div className="eyebrow">FLEET STATUS / OVERVIEW</div><h1>Infrastructure overview</h1><p className="page-subtitle">A current view of the systems across your workspace.</p></div><div className="refresh-info"><span className="live-dot"/> Last refreshed <strong>just now</strong></div></div>
    <div className="summary-line"><strong>{data.attention.length} machines need attention.</strong> {data.online} of {data.total} devices are online.</div>
    <section className="attention-section"><div className="section-heading"><div><h2>Needs attention</h2><p>Highest priority first · {data.attention.length} devices</p></div><span className="section-note">ACTION REQUIRED</span></div>
      <div className="attention-list">{data.attention.filter(d=>(d.hostname+" "+d.group).toLowerCase().includes(query.toLowerCase())).map(d=><article className={"attention-row "+d.status} key={d.id}><span className={"severity-mark "+d.status}/><div className="attention-device"><strong>{d.hostname}</strong><small>{d.group}</small></div><div className="attention-reason">{d.reason||"Device is offline"}</div><div className="attention-duration">{d.duration||"Last seen 26 min ago"}</div><span className={"status-label "+d.status}>{statusText(d)}</span></article>)}</div>
    </section>
    <section className="fleet-section"><div className="section-heading"><div><h2>Fleet map</h2><p>Endpoint status by department · {filtered.length} shown</p></div><div className="legend"><span><i className="legend-online"/>Online</span><span><i className="legend-warning"/>Warning</span><span><i className="legend-critical"/>Critical</span><span><i className="legend-offline"/>Offline</span></div></div>
      <div className="fleet-groups">{["Computer lab 1","Computer lab 2","Accounts","Staff laptops","Library"].map(group=><div className="fleet-group" key={group}><div className="fleet-group-name">{group}<span>{filtered.filter(d=>d.group===group).length} endpoints</span></div><div className="device-grid">{filtered.filter(d=>d.group===group).map(d=><div key={d.id} className={"device-tile "+d.status} tabIndex="0" aria-label={d.hostname+", "+statusText(d)+", CPU "+d.cpu+"%, RAM "+d.ram+"%, disk "+d.disk+"%"}><span className="tile-tooltip"><strong>{d.hostname}</strong><span>CPU {d.cpu}% · RAM {d.ram}%</span><span>Disk {d.disk}% · {statusText(d)}</span>{d.status==="offline"&&<em>Last known values</em>}</span></div>)}</div></div>)}</div>
    </section>
    <section className="trends-section"><div className="section-heading"><div><h2>Fleet performance</h2><p>Average resource utilisation across reporting devices</p></div><span className="section-note">LAST 8 HOURS</span></div><div className="charts-grid"><FleetChart title="CPU utilisation" dataKey="cpu" color="#28766b" threshold={80} data={data.trend}/><FleetChart title="Memory utilisation" dataKey="ram" color="#557b9a" threshold={85} data={data.trend}/><FleetChart title="Disk utilisation" dataKey="disk" color="#9a8150" threshold={90} data={data.trend}/></div></section>
    <footer className="page-footer">OpsLens · Endpoint operations <span>Sample workspace data · API integration pending</span></footer>
  </main>;
}

export default function App() {
  const [query,setQuery]=useState("");
  return <div className="app-shell"><Sidebar/><div className="main-area"><header className="topbar"><div className="mobile-brand"><Activity size={18}/> OpsLens</div><label className="search-box"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search hostname or department…" aria-label="Search hostname or department"/><kbd>⌘ K</kbd></label><div className="topbar-meta"><span className="topbar-status"><span className="live-dot"/> Workspace active</span><span className="topbar-divider"/><span className="mono">29 DEC 2026</span></div></header><Overview query={query}/></div></div>;
}