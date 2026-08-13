const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, 'apps/backend/data/scenarios.json');
const db = JSON.parse(fs.readFileSync(dbPath, 'utf-8'));

if (!db['destha']) {
  db['destha'] = {};
}

// Data unit skenario papua
const DP_YONIF = { lat: -4.0150, lng: 137.6400 }; 
const GARIS_AWAL = { lat: -4.0050, lng: 137.6550 }; 
const SASARAN_1 = { lat: -3.9900, lng: 137.6700 }; 
const SASARAN_2 = { lat: -3.9850, lng: 137.6750 }; 
const currentTime = Date.now();
const travelTimeDPtoGA = 3600000;
const travelTimeGAtoSasaran = 7200000;
const depTimeDP = currentTime;
const arrTimeGA = depTimeDP + travelTimeDPtoGA;
const arrTimeSasaran = arrTimeGA + travelTimeGAtoSasaran;

const units = {
  [`unit_ton1_${currentTime}`]: {
    id: `unit_ton1_${currentTime}`,
    name: "Pleton 1 Kipan A",
    force: "BLUE",
    echelon: "PLATOON",
    type: "INFANTRY",
    strength: "30 Orang",
    weapon: "RIFLE",
    lat: DP_YONIF.lat,
    lng: DP_YONIF.lng,
    owner: "GUEST",
    status: "WAITING",
    hp: 100, maxHp: 100,
    waypoints: [GARIS_AWAL, SASARAN_1],
    departureTime: depTimeDP,
    arrivalTime: arrTimeSasaran,
    routeName: "Poros Serangan Ton 1",
    hideAtStart: false, hideAtEnd: false,
    originLat: DP_YONIF.lat, originLng: DP_YONIF.lng,
    currentWaypointIndex: 0
  },
  [`unit_ton2_${currentTime}`]: {
    id: `unit_ton2_${currentTime}`,
    name: "Pleton 2 Kipan A",
    force: "BLUE",
    echelon: "PLATOON",
    type: "INFANTRY",
    strength: "30 Orang",
    weapon: "RIFLE",
    lat: DP_YONIF.lat,
    lng: DP_YONIF.lng,
    owner: "GUEST",
    status: "WAITING",
    hp: 100, maxHp: 100,
    waypoints: [GARIS_AWAL, SASARAN_2],
    departureTime: depTimeDP,
    arrivalTime: arrTimeSasaran,
    routeName: "Poros Serangan Ton 2",
    hideAtStart: false, hideAtEnd: false,
    originLat: DP_YONIF.lat, originLng: DP_YONIF.lng,
    currentWaypointIndex: 0
  },
  [`unit_ton3_${currentTime}`]: {
    id: `unit_ton3_${currentTime}`,
    name: "Pleton 3 Kipan A",
    force: "BLUE",
    echelon: "PLATOON",
    type: "INFANTRY",
    strength: "30 Orang",
    weapon: "RIFLE",
    lat: DP_YONIF.lat,
    lng: DP_YONIF.lng,
    owner: "GUEST",
    status: "WAITING",
    hp: 100, maxHp: 100,
    waypoints: [GARIS_AWAL],
    departureTime: depTimeDP,
    arrivalTime: arrTimeGA,
    routeName: "Pergerakan Ton 3 Cadangan",
    hideAtStart: false, hideAtEnd: false,
    originLat: DP_YONIF.lat, originLng: DP_YONIF.lng,
    currentWaypointIndex: 0
  },
  [`unit_kksb1_${currentTime}`]: {
    id: `unit_kksb1_${currentTime}`,
    name: "Kelompok Separatis 1",
    force: "RED",
    echelon: "SQUAD",
    type: "INFANTRY",
    strength: "15 Orang",
    weapon: "RIFLE",
    lat: SASARAN_1.lat,
    lng: SASARAN_1.lng,
    owner: "GUEST",
    status: "IDLE",
    hp: 100, maxHp: 100,
    waypoints: []
  },
  [`unit_kksb2_${currentTime}`]: {
    id: `unit_kksb2_${currentTime}`,
    name: "Kelompok Separatis 2",
    force: "RED",
    echelon: "SQUAD",
    type: "INFANTRY",
    strength: "15 Orang",
    weapon: "RIFLE",
    lat: SASARAN_2.lat,
    lng: SASARAN_2.lng,
    owner: "GUEST",
    status: "IDLE",
    hp: 100, maxHp: 100,
    waypoints: []
  }
};

db['destha']['Skenario Operasi Papua'] = {
  units: units,
  updatedAt: new Date().toISOString()
};

fs.writeFileSync(dbPath, JSON.stringify(db, null, 2), 'utf-8');
console.log("Scenario directly injected to JSON.");
