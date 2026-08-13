import { io } from "socket.io-client";

const socket = io("http://localhost:3000");

// Koordinat Area Puncak, Papua (representatif)
const DP_YONIF = { lat: -4.0150, lng: 137.6400 }; // Daerah Persiapan
const GARIS_AWAL = { lat: -4.0050, lng: 137.6550 }; // Titik Kumpul / Garis Awal (GA)
const SASARAN_1 = { lat: -3.9900, lng: 137.6700 }; // Posisi Separatis 1
const SASARAN_2 = { lat: -3.9850, lng: 137.6750 }; // Posisi Separatis 2

console.log("Connecting to server...");

socket.on("connect", () => {
  console.log("Connected to server! ID:", socket.id);
  
  let timeFetched = false;
  socket.on("syncTime", (simTime) => {
    if (timeFetched) return;
    timeFetched = true;
    
    console.log("Got simulation time:", simTime);
    setupScenario(simTime);
  });
  
  setTimeout(() => {
    if (!timeFetched) {
      console.log("Did not get syncTime quickly, using Date.now(). Make sure to click PLAY on the UI to start simulation.");
      setupScenario(Date.now());
      timeFetched = true;
    }
  }, 1000);
});

function setupScenario(currentTime) {
  // Waktu pergerakan
  const travelTimeDPtoGA = 3600000; // 1 jam dari DP ke Garis Awal
  const travelTimeGAtoSasaran = 7200000; // 2 jam penyerangan dari GA ke Sasaran
  
  const depTimeDP = currentTime;
  const arrTimeGA = depTimeDP + travelTimeDPtoGA;
  const arrTimeSasaran = arrTimeGA + travelTimeGAtoSasaran;
  
  console.log("Spawning units...");
  
  const ton1Id = `unit_ton1_${Date.now()}`;
  const ton2Id = `unit_ton2_${Date.now()}`;
  const ton3Id = `unit_ton3_${Date.now()}`;
  const kksb1Id = `unit_kksb1_${Date.now()}`;
  const kksb2Id = `unit_kksb2_${Date.now()}`;

  // 1. Spawn BLUE FORCE (TNI - Infantri) di Daerah Persiapan (DP)
  socket.emit("spawnUnit", {
    id: ton1Id,
    name: "Pleton 1 Kipan A",
    force: "BLUE",
    echelon: "PLATOON",
    type: "INFANTRY",
    strength: "30 Orang",
    weapon: "RIFLE",
    lat: DP_YONIF.lat,
    lng: DP_YONIF.lng,
    owner: "GUEST"
  });
  
  socket.emit("spawnUnit", {
    id: ton2Id,
    name: "Pleton 2 Kipan A",
    force: "BLUE",
    echelon: "PLATOON",
    type: "INFANTRY",
    strength: "30 Orang",
    weapon: "RIFLE",
    lat: DP_YONIF.lat,
    lng: DP_YONIF.lng,
    owner: "GUEST"
  });

  socket.emit("spawnUnit", {
    id: ton3Id,
    name: "Pleton 3 Kipan A",
    force: "BLUE",
    echelon: "PLATOON",
    type: "INFANTRY",
    strength: "30 Orang",
    weapon: "RIFLE",
    lat: DP_YONIF.lat,
    lng: DP_YONIF.lng,
    owner: "GUEST"
  });

  // 2. Spawn RED FORCE (Separatis) statis di Sasaran
  socket.emit("spawnUnit", {
    id: kksb1Id,
    name: "Kelompok Separatis 1",
    force: "RED",
    echelon: "SQUAD",
    type: "INFANTRY",
    strength: "15 Orang",
    weapon: "RIFLE",
    lat: SASARAN_1.lat,
    lng: SASARAN_1.lng,
    owner: "GUEST"
  });

  socket.emit("spawnUnit", {
    id: kksb2Id,
    name: "Kelompok Separatis 2",
    force: "RED",
    echelon: "SQUAD",
    type: "INFANTRY",
    strength: "15 Orang",
    weapon: "RIFLE",
    lat: SASARAN_2.lat,
    lng: SASARAN_2.lng,
    owner: "GUEST"
  });
  
  socket.on("syncState", (units) => {
    const ton1 = units.find(u => u.id === ton1Id);
    const ton2 = units.find(u => u.id === ton2Id);
    const ton3 = units.find(u => u.id === ton3Id);
    
    if (ton1 && ton2 && ton3 && !ton1.waypoints?.length) {
      console.log("Units found in state! Setting up routes...");
      
      // Pleton 1 bergerak ke GA, lalu ke Sasaran 1
      socket.emit("moveUnit", {
        unitId: ton1.id,
        waypoints: [GARIS_AWAL, SASARAN_1],
        departureTime: depTimeDP,
        arrivalTime: arrTimeSasaran,
        routeName: "Poros Serangan Ton 1",
        append: false,
        hideAtStart: false,
        hideAtEnd: false
      });
      
      // Pleton 2 bergerak ke GA, lalu ke Sasaran 2
      socket.emit("moveUnit", {
        unitId: ton2.id,
        waypoints: [GARIS_AWAL, SASARAN_2],
        departureTime: depTimeDP,
        arrivalTime: arrTimeSasaran,
        routeName: "Poros Serangan Ton 2",
        append: false,
        hideAtStart: false,
        hideAtEnd: false
      });
      
      // Pleton 3 sebagai cadangan bergerak sampai GA saja
      socket.emit("moveUnit", {
        unitId: ton3.id,
        waypoints: [GARIS_AWAL],
        departureTime: depTimeDP,
        arrivalTime: arrTimeGA,
        routeName: "Pergerakan Ton 3 Cadangan",
        append: false,
        hideAtStart: false,
        hideAtEnd: false
      });
      
      // Save the scenario
      setTimeout(() => {
        socket.emit("saveScenario", {
          username: "destha",
          scenarioName: "Skenario Operasi Papua"
        });
        
        console.log("Scenario saved to 'Skenario Operasi Papua'. You can exit this script.");
        setTimeout(() => {
          process.exit(0);
        }, 1000);
      }, 500);
    }
  });
}
