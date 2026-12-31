import { devices, attention, trend } from "../data/mockData.js";

// Keep UI data access behind this service. Replace these mock implementations with fetch()
// calls to the FastAPI endpoints without changing the Overview components.
export async function getOverview() {
  const online = devices.filter(d => d.status === "online").length;
  const offline = devices.filter(d => d.status === "offline").length;
  return {
    devices,
    attention,
    trend,
    total: devices.length,
    online,
    offline,
    updatedAt: new Date().toISOString()
  };
}