const groups = [
  { name: "Computer lab 1", prefix: "LAB1-PC", count: 12 },
  { name: "Computer lab 2", prefix: "LAB2-PC", count: 12 },
  { name: "Accounts", prefix: "ACC-WS-", count: 8 },
  { name: "Staff laptops", prefix: "ACC-LT-", count: 8 },
  { name: "Library", prefix: "LIB-PC-", count: 8 }
];

const overrides = {
  "LAB2-PC07": { status:"critical", cpu:42, ram:76, disk:94, reason:"Disk 94% full", duration:"18 min" },
  "ACC-LT-03": { status:"warning", cpu:36, ram:88, disk:61, reason:"Memory usage at 88%", duration:"7 min" },
  "LAB1-PC11": { status:"warning", cpu:79, ram:54, disk:48, reason:"CPU usage at 79%", duration:"4 min" },
  "LIB-PC-02": { status:"offline", cpu:18, ram:42, disk:67, reason:"Device is offline", duration:"Last seen 26 min ago" },
  "LAB2-PC03": { status:"offline", cpu:11, ram:39, disk:52 },
  "ACC-WS-08": { status:"offline", cpu:8, ram:31, disk:43 },
  "LAB1-PC04": { status:"warning", cpu:68, ram:72, disk:70, reason:"CPU usage elevated", duration:"3 min" }
};

export const devices = groups.flatMap((group, g) =>
  Array.from({ length: group.count }, (_, i) => {
    const suffix = group.prefix.includes("-") && group.prefix.endsWith("-") ? String(i + 1).padStart(2,"0") : String(i + 1).padStart(2,"0");
    const hostname = group.prefix + suffix;
    const base = { id: hostname, hostname, group: group.name, os: g === 3 ? "Windows 11" : "Windows 10", status:"online",
      cpu: 18 + ((i * 13 + g * 7) % 43), ram: 32 + ((i * 9 + g * 5) % 39), disk: 28 + ((i * 11 + g * 3) % 47),
      lastSeen: "Just now" };
    return { ...base, ...(overrides[hostname] || {}) };
  })
);

export const attention = devices.filter(d => d.status !== "online").sort((a,b) => {
  const rank = { critical:0, warning:1, offline:2 }; return rank[a.status] - rank[b.status];
});

export const trend = [
  {time:"09:00",cpu:31,ram:48,disk:56},{time:"10:00",cpu:34,ram:49,disk:56},
  {time:"11:00",cpu:29,ram:50,disk:57},{time:"12:00",cpu:38,ram:51,disk:57},
  {time:"13:00",cpu:36,ram:50,disk:58},{time:"14:00",cpu:41,ram:53,disk:58},
  {time:"15:00",cpu:37,ram:52,disk:59},{time:"16:00",cpu:35,ram:54,disk:59}
];