import { io } from "socket.io-client";

const socket = io("http://localhost:3000");

// Coordinates
const YONKAV_4 = { lat: -6.9288, lng: 107.6334 }; // Jl. Salak approx
const ALUN_ALUN_BDG = { lat: -6.9218, lng: 107.6062 };
const TEGALEGA = { lat: -6.9388, lng: 107.6022 };
const ALUN_ALUN_CIMAHI = { lat: -6.8727, lng: 107.5459 };
const GEDUNG_SATE = { lat: -6.9025, lng: 107.6187 };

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
  
  // If simulation is paused, we might not get syncTime repeatedly, so let's trigger a control update or just use Date.now() if it doesn't arrive
  setTimeout(() => {
    if (!timeFetched) {
      console.log("Did not get syncTime quickly, using Date.now(). Make sure to click PLAY on the UI to start simulation.");
      setupScenario(Date.now());
      timeFetched = true;
    }
  }, 1000);
});

function setupScenario(currentTime) {
  // We want Pleton 1 to arrive in 1 hour (3600000 ms) in simulation time, or let's say 2 hours
  const travelTimeMs = 3600000; // 1 hour
  const departureTime = currentTime;
  const arrivalTime = departureTime + travelTimeMs;
  
  console.log("Spawning units...");
  
  const pletonId = `unit_pleton_${Date.now()}`;
  const regu1Id = `unit_regu1_${Date.now()}`;
  const regu2Id = `unit_regu2_${Date.now()}`;
  const regu3Id = `unit_regu3_${Date.now()}`;

  // 1. Spawn Pleton 1
  socket.emit("spawnUnit", {
    id: pletonId,
    name: "Pleton 1",
    force: "BLUE",
    echelon: "PLATOON",
    type: "CAVALRY", // Yonkav is Cavalry
    strength: "30 Orang",
    weapon: "RIFLE",
    lat: YONKAV_4.lat,
    lng: YONKAV_4.lng,
    owner: "GUEST"
  });
  
  // 2. Spawn Regu 1, 2, 3 at Alun-Alun Bandung
  socket.emit("spawnUnit", {
    id: regu1Id,
    name: "Regu 1 (Eks Pleton 1)",
    force: "BLUE",
    echelon: "SQUAD",
    type: "CAVALRY",
    strength: "10 Orang",
    weapon: "RIFLE",
    lat: ALUN_ALUN_BDG.lat,
    lng: ALUN_ALUN_BDG.lng,
    owner: "GUEST"
  });
  
  socket.emit("spawnUnit", {
    id: regu2Id,
    name: "Regu 2 (Eks Pleton 1)",
    force: "BLUE",
    echelon: "SQUAD",
    type: "CAVALRY",
    strength: "10 Orang",
    weapon: "RIFLE",
    lat: ALUN_ALUN_BDG.lat,
    lng: ALUN_ALUN_BDG.lng,
    owner: "GUEST"
  });
  
  socket.emit("spawnUnit", {
    id: regu3Id,
    name: "Regu 3 (Eks Pleton 1)",
    force: "BLUE",
    echelon: "SQUAD",
    type: "CAVALRY",
    strength: "10 Orang",
    weapon: "RIFLE",
    lat: ALUN_ALUN_BDG.lat,
    lng: ALUN_ALUN_BDG.lng,
    owner: "GUEST"
  });
  
  // We need to wait a tiny bit for the server to process spawning and send back unit IDs via syncState
  // But wait! spawnUnit generates IDs like `unit_${Date.now()}` on the server.
  // Since we are creating them rapidly, we might need to listen to syncState to find their exact IDs.
  
  socket.on("syncState", (units) => {
    // Find the units we just created
    const pleton1 = units.find(u => u.name === "Pleton 1");
    const regu1 = units.find(u => u.name === "Regu 1 (Eks Pleton 1)");
    const regu2 = units.find(u => u.name === "Regu 2 (Eks Pleton 1)");
    const regu3 = units.find(u => u.name === "Regu 3 (Eks Pleton 1)");
    
    if (pleton1 && regu1 && regu2 && regu3 && !pleton1.waypoints?.length) {
      console.log("Units found in state! Setting up routes...");
      
      // Route for Pleton 1
      socket.emit("moveUnit", {
        unitId: pleton1.id,
        waypoints: [ALUN_ALUN_BDG],
        departureTime: departureTime,
        arrivalTime: arrivalTime,
        routeName: "Rute Pleton 1",
        append: false,
        hideAtStart: false,
        hideAtEnd: true // HILANG SAAT TIBA
      });
      
      // Route for Regu 1
      socket.emit("moveUnit", {
        unitId: regu1.id,
        waypoints: [TEGALEGA],
        departureTime: arrivalTime, // BERANGKAT SAAT PLETON 1 TIBA
        arrivalTime: arrivalTime + travelTimeMs,
        routeName: "Rute Regu 1",
        append: false,
        hideAtStart: true, // HILANG SEBELUM BERANGKAT
        hideAtEnd: false
      });
      
      // Route for Regu 2
      socket.emit("moveUnit", {
        unitId: regu2.id,
        waypoints: [ALUN_ALUN_CIMAHI],
        departureTime: arrivalTime,
        arrivalTime: arrivalTime + travelTimeMs,
        routeName: "Rute Regu 2",
        append: false,
        hideAtStart: true,
        hideAtEnd: false
      });
      
      // Route for Regu 3
      socket.emit("moveUnit", {
        unitId: regu3.id,
        waypoints: [GEDUNG_SATE],
        departureTime: arrivalTime,
        arrivalTime: arrivalTime + travelTimeMs,
        routeName: "Rute Regu 3",
        append: false,
        hideAtStart: true,
        hideAtEnd: false
      });
      
      // Save the scenario to the user's database
      setTimeout(() => {
        socket.emit("saveScenario", {
          username: "destha",
          scenarioName: "gerak ton"
        });
        
        socket.emit("saveScenario", {
          username: "destha ",
          scenarioName: "gerak ton"
        });
        
        console.log("Scenario saved to 'gerak ton'. You can exit this script.");
        setTimeout(() => {
          process.exit(0);
        }, 1000);
      }, 500);
    }
  });
}
