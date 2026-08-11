const io = require("socket.io-client");
const socket = io("http://localhost:3000");

// Koordinat
const JALAN_SALAK = { lat: -6.9288, lng: 107.6334 };
const ALUN_ALUN_BDG = { lat: -6.9218, lng: 107.6062 };
const WP_SUDIRMAN = { lat: -6.9180, lng: 107.5800 };
const WP_RAJAWALI = { lat: -6.9110, lng: 107.5680 };
const WP_AMIR_MACHMUD = { lat: -6.8850, lng: 107.5400 };
const BRIGIF_15 = { lat: -6.8837, lng: 107.5312 };
const PUSDIKKAV = { lat: -6.8436, lng: 107.4939 }; // Area Padalarang

// Formasi akhir di Brigif 15 (Bershaf / Line)
const FORM_DANTON = { lat: -6.8837, lng: 107.5312 }; // Tengah
const FORM_DANRAN = { lat: -6.8837, lng: 107.5308 }; // Kiri (Barat)
const FORM_BATON = { lat: -6.8837, lng: 107.5316 }; // Kanan (Timur)
const FORM_REGU_APC = { lat: -6.8841, lng: 107.5312 }; // Belakang Danton (Selatan)

const GAP_MS = 6300; // 70 meter pada kecepatan ~40km/jam = 6.3 detik

console.log("Connecting to server...");

socket.on("connect", () => {
  console.log("Connected to server! ID:", socket.id);

  // Bersihkan state di memori server terlebih dahulu agar tidak tercampur dengan skenario lama
  socket.emit("resetScenario");

  setTimeout(() => {
    const startTime = Date.now();
    
    // MUSUH (Red Force) di Brigif 15
    const musuh1 = {
      id: `unit_musuh_1_${Date.now()}`,
      name: "Pleton 1 Infanteri Musuh",
      force: "RED",
      echelon: "PLATOON",
      type: "INFANTRY",
      strength: "30 Personil",
      weapon: "RIFLE",
      lat: BRIGIF_15.lat,
      lng: BRIGIF_15.lng,
      owner: "GUEST"
    };

    const musuh2 = {
      id: `unit_musuh_2_${Date.now()}`,
      name: "Pleton 2 Infanteri Musuh",
      force: "RED",
      echelon: "PLATOON",
      type: "INFANTRY",
      strength: "30 Personil",
      weapon: "RIFLE",
      lat: BRIGIF_15.lat - 0.0005, // Sedikit ke utara
      lng: BRIGIF_15.lng + 0.0005, // Sedikit ke timur
      owner: "GUEST"
    };

    const musuh3 = {
      id: `unit_musuh_3_${Date.now()}`,
      name: "Pleton 3 Infanteri Musuh",
      force: "RED",
      echelon: "PLATOON",
      type: "INFANTRY",
      strength: "30 Personil",
      weapon: "RIFLE",
      lat: BRIGIF_15.lat + 0.0005, // Sedikit ke selatan
      lng: BRIGIF_15.lng - 0.0005, // Sedikit ke barat
      owner: "GUEST"
    };

    socket.emit("spawnUnit", musuh1);
    socket.emit("spawnUnit", musuh2);
    socket.emit("spawnUnit", musuh3);

    // TANK MUSUH di Pusdikkav
    const tankMusuh = {
      id: `unit_musuh_tank_${Date.now()}`,
      name: "Tank Musuh Pusdikkav",
      force: "RED",
      echelon: "VEHICLE",
      type: "CAVALRY",
      strength: "3 Personil (Kanon 105mm)",
      weapon: "CANNON",
      lat: PUSDIKKAV.lat,
      lng: PUSDIKKAV.lng,
      owner: "GUEST"
    };
    socket.emit("spawnUnit", tankMusuh);

    // KAVALERI (Blue Force)
    const tankDanran = {
      id: `unit_danran_${Date.now()}`,
      name: "1. Tank Danran",
      force: "BLUE",
      echelon: "VEHICLE",
      type: "CAVALRY",
      strength: "3 Personil (Kanon 105mm)",
      weapon: "CANNON",
      lat: JALAN_SALAK.lat,
      lng: JALAN_SALAK.lng,
      owner: "GUEST"
    };
    
    const tankDanton = {
      id: `unit_danton_${Date.now()}`,
      name: "2. Tank Danton",
      force: "BLUE",
      echelon: "VEHICLE",
      type: "CAVALRY",
      strength: "3 Personil (Kanon 105mm)",
      weapon: "CANNON",
      lat: JALAN_SALAK.lat, // Nanti diatur departure timenya agar berurutan
      lng: JALAN_SALAK.lng,
      owner: "GUEST"
    };
    
    const tankBaton = {
      id: `unit_baton_${Date.now()}`,
      name: "3. Tank Baton",
      force: "BLUE",
      echelon: "VEHICLE",
      type: "CAVALRY",
      strength: "3 Personil (Kanon 105mm)",
      weapon: "CANNON",
      lat: JALAN_SALAK.lat,
      lng: JALAN_SALAK.lng,
      owner: "GUEST"
    };
    
    const tankRegu = {
      id: `unit_regu_apc_${Date.now()}`,
      name: "4. Tank Regu (APC)",
      force: "BLUE",
      echelon: "VEHICLE",
      type: "CAVALRY",
      strength: "10 Personil",
      weapon: "RIFLE", // APC
      lat: JALAN_SALAK.lat,
      lng: JALAN_SALAK.lng,
      owner: "GUEST"
    };

    socket.emit("spawnUnit", tankDanran);
    socket.emit("spawnUnit", tankDanton);
    socket.emit("spawnUnit", tankBaton);
    socket.emit("spawnUnit", tankRegu);

    // JADWAL PERGERAKAN
    const trip1TimeMs = 60 * 60 * 1000; // 1 jam simulasi ke Alun-alun
    const restTimeMs = 60 * 60 * 1000; // Istirahat 1 jam simulasi
    const trip2TimeMs = 2 * 60 * 60 * 1000; // 2 jam simulasi ke Brigif 15

    const units = [
      { unit: tankDanran, formasi: FORM_DANRAN },
      { unit: tankDanton, formasi: FORM_DANTON },
      { unit: tankBaton, formasi: FORM_BATON },
      { unit: tankRegu, formasi: FORM_REGU_APC }
    ];

    units.forEach((u, index) => {
      // ETAPE 1: Ke Alun-Alun Bandung
      const dep1 = startTime + (index * GAP_MS);
      const arr1 = dep1 + trip1TimeMs;
      
      socket.emit("moveUnit", {
        unitId: u.unit.id,
        waypoints: [ALUN_ALUN_BDG],
        departureTime: dep1,
        arrivalTime: arr1,
        routeName: `Menuju Titik Kumpul (Urutan ${index+1})`,
        append: false,
        hideAtStart: false,
        hideAtEnd: false
      });

      // ETAPE 2: Ke Brigif 15 Cimahi (setelah istirahat 1 jam)
      const dep2 = arr1 + restTimeMs;
      const arr2 = dep2 + trip2TimeMs;
      
      socket.emit("moveUnit", {
        unitId: u.unit.id,
        waypoints: [WP_SUDIRMAN, WP_RAJAWALI, WP_AMIR_MACHMUD, u.formasi],
        departureTime: dep2,
        arrivalTime: arr2,
        routeName: `Penyerangan Brigif 15 Cimahi`,
        append: true, // Masukkan ke queue rute!
        hideAtStart: false,
        hideAtEnd: false
      });

      // ETAPE 3: Ke Pusdikkav (setelah pertempuran/istirahat 1 jam di Brigif 15)
      const dep3 = arr2 + restTimeMs;
      const arr3 = dep3 + trip2TimeMs; // 2 jam perjalanan ke Pusdikkav

      const formasiPusdikkav = { lat: PUSDIKKAV.lat + (index * 0.0004), lng: PUSDIKKAV.lng + (index * 0.0004) };
      
      socket.emit("moveUnit", {
        unitId: u.unit.id,
        waypoints: [formasiPusdikkav],
        departureTime: dep3,
        arrivalTime: arr3,
        routeName: `Serangan Lanjutan ke Pusdikkav`,
        append: true,
        hideAtStart: false,
        hideAtEnd: false
      });
    });

    // Simpan skenario
    setTimeout(() => {
      socket.emit("saveScenario", {
        username: "destha",
        scenarioName: "Serangan Kavaleri"
      });
      socket.emit("saveScenario", {
        username: "destha ",
        scenarioName: "Serangan Kavaleri"
      });
      
      console.log("Scenario created and saved to Serangan Kavaleri.");
      process.exit(0);
    }, 1000);

  }, 1000); // Wait for sync
});

