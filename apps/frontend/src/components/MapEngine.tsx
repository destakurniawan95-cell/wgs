import { useRef, useEffect, useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import Map, { NavigationControl, Marker, Source, Layer } from 'react-map-gl/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';
import TacticalSymbol from './TacticalSymbol';
import { io, Socket } from 'socket.io-client';
import { Play, Pause, Square, FastForward, Clock, Calendar, RotateCcw } from 'lucide-react';
import { playGunshotSound, playCannonSound, startEngineRumble, startInfantryMarching } from '../utils/audio';

const MAP_STYLE = {
  version: 8,
  sources: {
    'google-satellite': {
      type: 'raster',
      tiles: [
        'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}'
      ],
      tileSize: 256,
      attribution: '&copy; Google Maps'
    }
  },
  layers: [
    {
      id: 'google-satellite-layer',
      type: 'raster',
      source: 'google-satellite',
      minzoom: 0,
      maxzoom: 22
    }
  ]
};

interface UnitState {
  id: string;
  name: string;
  force: 'BLUE' | 'RED';
  echelon: 'SQUAD' | 'PLATOON' | 'COMPANY' | 'BATTALION' | 'BRIGADE' | 'VEHICLE';
  type: 'INFANTRY' | 'CAVALRY' | 'ARTILLERY' | 'ENGINEER' | 'AIR_DEFENSE';
  strength?: string;
  lat: number;
  lng: number;
  status: string;
  waypoints?: { lat: number, lng: number }[];
  hp?: number;
  maxHp?: number;
  weapon?: 'RIFLE' | 'CANNON' | 'NONE';
  weaponRange?: number;
  owner?: string;
  departureTime?: number;
  arrivalTime?: number;
  calculatedSpeed?: number;
  originLat?: number;
  originLng?: number;
  currentWaypointIndex?: number;
  routeQueue?: { waypoints: { lat: number, lng: number }[], departureTime: number, arrivalTime?: number, calculatedSpeed?: number, originLat?: number, originLng?: number, routeName?: string, hideAtStart?: boolean, hideAtEnd?: boolean }[];
  hideAtStart?: boolean;
  hideAtEnd?: boolean;
  routeName?: string;
}

interface MapEngineProps {
  userRole?: string;
  username?: string;
}

const WEAPONS = {
  'RIFLE': { rangeMeters: 300, damagePerTick: 5 },
  'CANNON': { rangeMeters: 1500, damagePerTick: 20 },
  'NONE': { rangeMeters: 0, damagePerTick: 0 }
};

function getDistanceInMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371e3; // Earth radius in meters
  const phi1 = lat1 * Math.PI / 180;
  const phi2 = lat2 * Math.PI / 180;
  const deltaPhi = (lat2 - lat1) * Math.PI / 180;
  const deltaLambda = (lon2 - lon1) * Math.PI / 180;

  const a = Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
            Math.cos(phi1) * Math.cos(phi2) *
            Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

const formatMilitaryDate = (timeMs: number) => {
  const dateObj = new Date(timeMs);
  const dayStr = dateObj.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
  const year = dateObj.getFullYear();
  const militaryYear = `202${String.fromCharCode(65 + (year % 10))}`;
  return `${dayStr} ${militaryYear}`;
};

// Custom DateTimePicker to fix controlled input typing issues
const DateTimePicker = ({ value, onChange, disabled, style }: { value: number, onChange: (time: number) => void, disabled?: boolean, style?: React.CSSProperties }) => {
  const [localValue, setLocalValue] = useState<string>('');
  
  useEffect(() => {
    // Sync external value to local string only if not currently typing
    const dateObj = new Date(value);
    const tzOffset = dateObj.getTimezoneOffset() * 60000;
    const localISOTime = (new Date(dateObj.getTime() - tzOffset)).toISOString().slice(0,16);
    setLocalValue(localISOTime);
  }, [value]);

  return (
    <input 
      type="datetime-local" 
      value={localValue}
      disabled={disabled}
      onChange={(e) => {
        setLocalValue(e.target.value);
        const newTime = new Date(e.target.value).getTime();
        if (!isNaN(newTime)) {
          onChange(newTime);
        }
      }}
      style={style}
    />
  );
};

const getDistanceMeters = (lng1: number, lat1: number, lng2: number, lat2: number) => {
  const R = 6378137;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

const generateCirclePolygon = (centerLng: number, centerLat: number, radiusMeters: number, points = 64) => {
  if (radiusMeters <= 0) return [[[centerLng, centerLat]]];
  const coords = [];
  const earthRadius = 6378137;
  const lat = (centerLat * Math.PI) / 180;
  const lng = (centerLng * Math.PI) / 180;
  const d = radiusMeters / earthRadius;

  for (let i = 0; i <= points; i++) {
      const bearing = (i * 360) / points;
      const bearingRad = (bearing * Math.PI) / 180;
      
      const targetLat = Math.asin(
          Math.sin(lat) * Math.cos(d) +
          Math.cos(lat) * Math.sin(d) * Math.cos(bearingRad)
      );
      const targetLng = lng + Math.atan2(
          Math.sin(bearingRad) * Math.sin(d) * Math.cos(lat),
          Math.cos(d) - Math.sin(lat) * Math.sin(targetLat)
      );
      
      coords.push([
          (targetLng * 180) / Math.PI,
          (targetLat * 180) / Math.PI
      ]);
  }
  return [coords];
};

export default function MapEngine({ userRole = 'WASDAL', username = 'GUEST' }: MapEngineProps) {
  const mapRef = useRef<any>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [units, setUnits] = useState<Record<string, UnitState>>({});
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [draftWaypoints, setDraftWaypoints] = useState<{lat: number, lng: number}[]>([]);
  const [gamePhase, setGamePhase] = useState<'PLANNING' | 'EXECUTION'>('PLANNING');
  const [simulationState, setSimulationState] = useState<'PLAY' | 'PAUSE' | 'STOP'>('PAUSE');
  const [simulationSpeed, setSimulationSpeed] = useState<number>(1);
  const [autoEngage, setAutoEngage] = useState<boolean>(true);
  const [simulationTime, setSimulationTime] = useState<number>(Date.now());
  const [currentZoom, setCurrentZoom] = useState<number>(13);
  const [draftDepartureTime, setDraftDepartureTime] = useState<number | null>(null);
  const [draftArrivalTime, setDraftArrivalTime] = useState<number | null>(null);
  const [draftRouteName, setDraftRouteName] = useState<string>('');
  const [draftHideAtStart, setDraftHideAtStart] = useState<boolean>(false);
  const [draftHideAtEnd, setDraftHideAtEnd] = useState<boolean>(false);
  const [checkpointMenu, setCheckpointMenu] = useState<{unitId: string, lat: number, lng: number} | null>(null);
  const [unitContextMenu, setUnitContextMenu] = useState<{unitId: string, lat: number, lng: number, x: number, y: number} | null>(null);
  
  // UI States
  const [isEditingTime, setIsEditingTime] = useState<boolean>(false);
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [editingUnitName, setEditingUnitName] = useState<string>('');
  const [showScheduleMenu, setShowScheduleMenu] = useState<boolean>(false);
  const [activeLasers, setActiveLasers] = useState<{ attackerId: string, targetId: string, timestamp: number }[]>([]);

  // Spawn Unit States
  const [deployMode, setDeployMode] = useState<boolean>(false);
  const [drawingMode, setDrawingMode] = useState<boolean>(false);
  const [drawings, setDrawings] = useState<{type: string, color: string, size?: number, text?: string, coordinates: any[]}[]>([]);
  const [activeDrawing, setActiveDrawing] = useState<[number, number][]>([]);
  const [currentDrawType, setCurrentDrawType] = useState<'PENCIL' | 'LINE' | 'CIRCLE' | 'TEXT'>('PENCIL');
  const [currentDrawColor, setCurrentDrawColor] = useState<string>('#ef4444');
  const [currentDrawSize, setCurrentDrawSize] = useState<number>(4);
  const [currentDrawText, setCurrentDrawText] = useState<string>('');
  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const [roomCodeInput, setRoomCodeInput] = useState<string>('');
  const [roomPasswordInput, setRoomPasswordInput] = useState<string>('');
  const [roomErrorMsg, setRoomErrorMsg] = useState<string>('');
  const [roomUsers, setRoomUsers] = useState<{username: string, role: string}[]>([]);
  const [isRoomActive, setIsRoomActive] = useState<boolean>(false);
  const [hasJoinedRoom, setHasJoinedRoom] = useState<boolean>(false);
  const [spawnName, setSpawnName] = useState<string>('');
  const [spawnForce, setSpawnForce] = useState<'BLUE' | 'RED'>('BLUE');
  const [spawnEchelon, setSpawnEchelon] = useState<'SQUAD' | 'PLATOON' | 'COMPANY' | 'BATTALION' | 'BRIGADE'>('PLATOON');
  const [spawnType, setSpawnType] = useState<'INFANTRY' | 'CAVALRY' | 'ARTILLERY' | 'ENGINEER' | 'AIR_DEFENSE'>('INFANTRY');
  const [spawnWeapon, setSpawnWeapon] = useState<'RIFLE' | 'CANNON' | 'NONE'>('RIFLE');
  const [spawnWeaponRange, setSpawnWeaponRange] = useState<string>('');
  const [spawnStrength, setSpawnStrength] = useState<string>('10 Personel');
  const [isPlacingNewUnit, setIsPlacingNewUnit] = useState<boolean>(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [isAppendingRoute, setIsAppendingRoute] = useState<boolean>(false);

  // Scenario Management
  const [scenarioMode, setScenarioMode] = useState<boolean>(false);
  const [scenarios, setScenarios] = useState<string[]>([]);
  const [saveName, setSaveName] = useState<string>('');
  const [selectedScenario, setSelectedScenario] = useState<string>('');

  // Portal Targets
  const [leftPortalTarget, setLeftPortalTarget] = useState<HTMLElement | null>(null);
  const [simPortalTarget, setSimPortalTarget] = useState<HTMLElement | null>(null);
  const [showRoomMenu, setShowRoomMenu] = useState<boolean>(false);

  useEffect(() => {
    setLeftPortalTarget(document.getElementById('left-panel-controls'));
    setSimPortalTarget(document.getElementById('sim-controls-portal'));
  }, []);

  // Remove the old stateRef approach completely
  useEffect(() => {
    // Connect to WebSocket Game Server dynamically based on current host
    const backendUrl = import.meta.env.VITE_BACKEND_URL || `http://${window.location.hostname}:3000`;
    const newSocket = io(backendUrl);
    setSocket(newSocket);

    newSocket.on('syncState', (initialUnits: UnitState[]) => {
      console.log('Received sync state:', initialUnits);
      const unitsMap: Record<string, UnitState> = {};
      initialUnits.forEach(u => unitsMap[u.id] = u);
      setUnits(unitsMap);
    });

    newSocket.on('roomStatus', (data: { isActive: boolean }) => {
      setIsRoomActive(data.isActive);
    });

    newSocket.on('roomUsersUpdated', (users: {username: string, role: string}[]) => {
      setRoomUsers(users);
    });

    newSocket.on('joinRoomResult', (data: { success: boolean, message?: string }) => {
      if (data.success) {
        setHasJoinedRoom(true);
        setRoomErrorMsg('');
      } else {
        setRoomErrorMsg(data.message || 'Gagal masuk room');
      }
    });

    newSocket.on('unitUpdated', (updatedUnit: UnitState) => {
      console.log('Unit updated:', updatedUnit);
      setUnits(prev => ({ ...prev, [updatedUnit.id]: updatedUnit }));
    });

    newSocket.on('syncTime', (time: number) => {
      setSimulationTime(time);
    });

    newSocket.on('combatEvents', (events: { attackerId: string, targetId: string }[]) => {
      setActiveLasers(events.map(e => ({ ...e, timestamp: Date.now() })));
      if (events.length > 0) {
        playGunshotSound();
      }
    });

    newSocket.on('scenarioList', (scenarioNames: string[]) => {
      setScenarios(scenarioNames);
      if (scenarioNames.length > 0 && !selectedScenario) {
        setSelectedScenario(scenarioNames[0]);
      }
    });

    newSocket.on('scenarioSaved', (response: { success: boolean, scenarioName: string }) => {
      if (response.success) {
        setSaveName('');
        setSelectedScenario(response.scenarioName);
        setSaveSuccessMsg(`Proyek '${response.scenarioName}' tersimpan!`);
        setTimeout(() => setSaveSuccessMsg(null), 3000);
      }
    });

    newSocket.on('scenarioLoaded', (response: { success: boolean, scenarioName: string }) => {
      if (response.success) {
        setScenarioMode(false);
      }
    });

    newSocket.on('scenarioDeleted', (response: { success: boolean, scenarioName: string }) => {
      if (response.success) {
        if (selectedScenario === response.scenarioName) {
          setSelectedScenario('');
        }
      }
    });

    newSocket.on('scenarioReset', (response: { success: boolean }) => {
      if (response.success) {
        setScenarioMode(false);
      }
    });

    newSocket.on('phaseUpdated', (phase: 'PLANNING' | 'EXECUTION') => {
      setGamePhase(phase);
    });

    newSocket.on('timeControlUpdated', (data: { state: 'PLAY' | 'PAUSE' | 'STOP', speed: number, autoEngage?: boolean }) => {
      setSimulationState(data.state);
      setSimulationSpeed(data.speed);
      if (data.autoEngage !== undefined) setAutoEngage(data.autoEngage);
    });

    // Request scenarios for the logged in user
    newSocket.emit('getScenarios', { username });
    newSocket.emit('getRoomStatus');

    return () => {
      newSocket.close();
    };
  }, [userRole, username]);

  // Audio effects for movement
  const stopRumbleRef = useRef<(() => void) | null>(null);
  const stopMarchingRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    // Determine if any vehicle is currently moving
    const isVehicleMoving = Object.values(units).some(u => 
      (u.type === 'CAVALRY' || u.echelon === 'VEHICLE') && u.status === 'MOVING' && !u.hideAtStart
    );
    
    if (isVehicleMoving && !stopRumbleRef.current) {
      stopRumbleRef.current = startEngineRumble();
    } else if (!isVehicleMoving && stopRumbleRef.current) {
      stopRumbleRef.current();
      stopRumbleRef.current = null;
    }

    // Determine if any infantry is currently moving
    const isInfantryMoving = Object.values(units).some(u => 
      u.type === 'INFANTRY' && u.status === 'MOVING' && !u.hideAtStart
    );

    if (isInfantryMoving && !stopMarchingRef.current) {
      stopMarchingRef.current = startInfantryMarching();
    } else if (!isInfantryMoving && stopMarchingRef.current) {
      stopMarchingRef.current();
      stopMarchingRef.current = null;
    }
  }, [units]);

  // Handle zooming map to scenario
  useEffect(() => {
    if (activeLasers.length > 0) {
      const timer = setTimeout(() => {
        setActiveLasers([]);
      }, 150); // Lasers stay visible for 150ms
      return () => clearTimeout(timer);
    }
  }, [activeLasers]);

  const handleMapClick = (e: any) => {
    const { lng, lat } = e.lngLat;

    if (deployMode && isPlacingNewUnit) {
      // Spawn new unit
      const newId = `unit-${Date.now()}`;
      
      const parsedRange = parseInt(spawnWeaponRange);
      const newUnit: UnitState = {
        id: newId,
        name: spawnName || `Pasukan ${newId.substring(0, 4)}`,
        force: spawnForce,
        echelon: spawnEchelon,
        type: spawnType,
        strength: spawnStrength,
        lat,
        lng,
        status: 'IDLE',
        waypoints: [],
        hp: 100,
        maxHp: 100,
        weapon: spawnWeapon,
        weaponRange: !isNaN(parsedRange) ? parsedRange : undefined,
        owner: username
      };

      // Optimistic Update: Render instantly on screen!
      setUnits(prev => ({ ...prev, [newId]: newUnit }));

      if (socket && hasJoinedRoom) {
        socket.emit('spawnUnit', newUnit);
      } else if (!socket) {
        alert("Peringatan: Tidak terhubung ke server! Pasukan hanya tampil secara offline sementara.");
      }

      setSpawnName(''); // Clear name so they know to enter a new one next time
      setIsPlacingNewUnit(false);
      setDeployMode(false);
      setSelectedUnitId(newId);
    } else if (!deployMode && selectedUnitId) {
      console.log(`Adding waypoint for ${selectedUnitId} at`, lat, lng);
      setDraftWaypoints([...draftWaypoints, { lat, lng }]);
    }
  };

  // Bulletproof ref to ALWAYS get the latest handleMapClick without stale closures
  const mapClickHandlerRef = useRef(handleMapClick);
  useEffect(() => {
    mapClickHandlerRef.current = handleMapClick;
  });

  const executeMovement = () => {
    if (socket && selectedUnitId) {
      // Use standard lat/lng
      const waypointsToSend = draftWaypoints.map(wp => ({
        lat: wp.lat,
        lng: wp.lng
      }));

      socket.emit('moveUnit', {
        unitId: selectedUnitId,
        waypoints: waypointsToSend,
        departureTime: draftDepartureTime !== null ? draftDepartureTime : simulationTime,
        arrivalTime: draftArrivalTime !== null ? draftArrivalTime : undefined,
        routeName: draftRouteName || undefined,
        append: false,
        hideAtStart: draftHideAtStart,
        hideAtEnd: draftHideAtEnd
      });

      setDraftWaypoints([]);
      // setSelectedUnitId(null); // Biarkan tetap terpilih setelah save
      setDraftDepartureTime(null);
      setDraftArrivalTime(null);
      setDraftRouteName('');
      setDraftHideAtStart(false);
      setDraftHideAtEnd(false);
      setIsAppendingRoute(false);
    }
  };

  const executeMovementAppend = () => {
    if (socket && selectedUnitId && draftWaypoints.length > 0) {
      const waypointsToSend = draftWaypoints.map(wp => ({
        lat: wp.lat,
        lng: wp.lng
      }));

      socket.emit('moveUnit', {
        unitId: selectedUnitId,
        waypoints: waypointsToSend,
        departureTime: draftDepartureTime !== null ? draftDepartureTime : simulationTime,
        arrivalTime: draftArrivalTime !== null ? draftArrivalTime : undefined,
        routeName: draftRouteName || undefined,
        append: true,
        hideAtStart: draftHideAtStart,
        hideAtEnd: draftHideAtEnd
      });

      setDraftWaypoints([]);
      // setSelectedUnitId(null); // Biarkan tetap terpilih setelah save
      setDraftDepartureTime(null);
      setDraftArrivalTime(null);
      setDraftRouteName('');
      setDraftHideAtStart(false);
      setDraftHideAtEnd(false);
      setIsAppendingRoute(false);
    }
  };

  const clearWaypoints = () => {
    setDraftWaypoints([]);
    setIsAppendingRoute(false);
    setDraftDepartureTime(null);
    setDraftArrivalTime(null);
    setDraftRouteName('');
    setDraftHideAtStart(false);
    setDraftHideAtEnd(false);
  };

  const undoLastWaypoint = () => {
    setDraftWaypoints(prev => prev.slice(0, -1));
  };

  const saveScenario = () => {
    const targetName = saveName.trim() || selectedScenario;
    if (socket && targetName) {
      socket.emit('saveScenario', { username, scenarioName: targetName });
    } else {
      alert("Masukkan nama skenario terlebih dahulu atau buka skenario yang sudah ada.");
    }
  };

  const loadScenario = () => {
    if (socket && selectedScenario) {
      socket.emit('loadScenario', { username, scenarioName: selectedScenario });
    }
  };

  const deleteScenario = () => {
    if (socket && selectedScenario) {
      const confirmDelete = window.confirm(`Apakah Anda yakin ingin menghapus proyek '${selectedScenario}'?`);
      if (confirmDelete) {
        socket.emit('deleteScenario', { username, scenarioName: selectedScenario });
      }
    }
  };

  const resetScenario = () => {
    if (socket) {
      const confirmReset = window.confirm("PERINGATAN: Membuat proyek baru akan mengosongkan peta dari SEMUA pasukan (termasuk pemain lain). Lanjutkan?");
      if (confirmReset) {
        socket.emit('resetScenario');
      }
    }
  };

  const visibleUnits = Object.values(units).filter(unit => {
    // 0. Pasukan yang HIDDEN tidak terlihat oleh siapapun
    if (unit.status === 'HIDDEN') return false;
    
    // Pasukan dengan hideAtStart yang masih menunggu giliran bergerak juga dihilangkan
    if (unit.hideAtStart && unit.status === 'WAITING') return false;

    // 1. WASDAL selalu melihat semuanya
    if (userRole === 'WASDAL') return true;

    // 2. Pemain selalu melihat pasukannya sendiri (satu kubu)
    if (userRole === 'BLUE_FORCE' && unit.force === 'BLUE') return true;
    if (userRole === 'RED_FORCE' && unit.force === 'RED') return true;

    // 3. Jika fase PELAKSANAAN, cek jarak musuh
    if (gamePhase === 'EXECUTION') {
      const myForce = userRole === 'BLUE_FORCE' ? 'BLUE' : 'RED';
      if (unit.force !== myForce) {
        const myUnits = Object.values(units).filter(u => u.force === myForce && u.status !== 'DESTROYED');
        
        for (const myUnit of myUnits) {
          const myWeaponRange = myUnit.weaponRange !== undefined ? myUnit.weaponRange : (myUnit.weapon ? WEAPONS[myUnit.weapon].rangeMeters : 0);
          const enemyWeaponRange = unit.weaponRange !== undefined ? unit.weaponRange : (unit.weapon ? WEAPONS[unit.weapon].rangeMeters : 0);
          const distance = getDistanceInMeters(unit.lat, unit.lng, myUnit.lat, myUnit.lng);
          
          // Jarak pandang adalah jarak serang terjauh antara kedua unit
          const visibilityRange = Math.max(myWeaponRange, enemyWeaponRange);
          
          if (distance <= visibilityRange) {
            return true; // Musuh terlihat karena masuk radius!
          }
        }
      }
    }
    
    // Selain kondisi di atas, musuh tidak terlihat (Fog of War)
    return false;
  });

  // Create GeoJSON for draft route (always a valid FeatureCollection)
  const draftRouteGeojson = useMemo(() => {
    if (selectedUnitId && units[selectedUnitId] && draftWaypoints.length > 0) {
      const unit = units[selectedUnitId];
      let startLng = unit.lng;
      let startLat = unit.lat;
      
      if (unit.routeQueue && unit.routeQueue.length > 0) {
        const lastQueue = unit.routeQueue[unit.routeQueue.length - 1];
        if (lastQueue.waypoints && lastQueue.waypoints.length > 0) {
          const lastWp = lastQueue.waypoints[lastQueue.waypoints.length - 1];
          startLng = lastWp.lng;
          startLat = lastWp.lat;
        }
      } else if (unit.waypoints && unit.waypoints.length > 0) {
        const lastWp = unit.waypoints[unit.waypoints.length - 1];
        startLng = lastWp.lng;
        startLat = lastWp.lat;
      }

      return {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { force: unit.force },
            geometry: {
              type: 'LineString',
              coordinates: [
                [startLng, startLat], 
                ...draftWaypoints.map(wp => [wp.lng, wp.lat])
              ]
            }
          }
        ]
      };
    }
    return { type: 'FeatureCollection', features: [] };
  }, [selectedUnitId, units, draftWaypoints]);

  // Create GeoJSON for active server routes
  const activeRoutesGeojson = useMemo(() => {
    // Show routes even for units that are HIDDEN
    const validUnits = Object.values(units).filter(u => {
      // Still respect WASDAL/Faction visibility rules
      if (userRole !== 'WASDAL') {
        const myForce = userRole === 'BLUE_FORCE' ? 'BLUE' : 'RED';
        if (u.force !== myForce) return false; // Never show enemy routes to a player
      }
      return (u.waypoints && u.waypoints.length > 0) || (u.routeQueue && u.routeQueue.length > 0);
    });
    return {
      type: 'FeatureCollection',
      features: validUnits.map(u => {
        const originLng = u.originLng !== undefined ? u.originLng : u.lng;
        const originLat = u.originLat !== undefined ? u.originLat : u.lat;
        const coords = [[originLng, originLat]];
        
        if (u.waypoints && u.waypoints.length > 0) {
          u.waypoints.forEach(wp => coords.push([wp.lng, wp.lat]));
        }
        if (u.routeQueue && u.routeQueue.length > 0) {
          u.routeQueue.forEach(rq => {
             if (rq.waypoints) {
               rq.waypoints.forEach(wp => coords.push([wp.lng, wp.lat]));
             }
          });
        }
        
        return {
          type: 'Feature',
          properties: { force: u.force },
          geometry: {
            type: 'LineString',
            coordinates: coords
          }
        };
      })
    };
  }, [units, userRole, gamePhase]);

  // Create GeoJSON for combat lasers
  const lasersGeojson = useMemo(() => {
    return {
      type: 'FeatureCollection',
      features: activeLasers.map(laser => {
        const attacker = units[laser.attackerId];
        const target = units[laser.targetId];
        if (attacker && target) {
          return {
            type: 'Feature',
            properties: { force: attacker.force },
            geometry: {
              type: 'LineString',
              coordinates: [
                [attacker.lng, attacker.lat],
                [target.lng, target.lat]
              ]
            }
          };
        }
        return null;
      }).filter(f => f !== null)
    };
  }, [activeLasers, units]);

  const syncOfflineUnits = () => {
    Object.values(units).forEach(u => {
      socket?.emit('spawnUnit', u);
      if (u.waypoints && u.waypoints.length > 0) {
        socket?.emit('updateUnitRoute', { unitId: u.id, waypoints: u.waypoints });
      }
    });
  };

  const handleCreateRoom = () => {
    if (!roomCodeInput || !roomPasswordInput) return setRoomErrorMsg('Kode dan Password harus diisi');
    syncOfflineUnits();
    socket?.emit('createRoom', { code: roomCodeInput, password: roomPasswordInput, username, role: userRole });
  };

  const handleJoinRoom = () => {
    if (!roomCodeInput || !roomPasswordInput) return setRoomErrorMsg('Kode dan Password harus diisi');
    syncOfflineUnits();
    const localRole = userRole === 'WASDAL' ? 'BLUE_FORCE' : userRole;
    socket?.emit('joinRoom', { code: roomCodeInput, password: roomPasswordInput, username, role: localRole });
  };

  useEffect(() => {
    if (hasJoinedRoom) setShowRoomMenu(false);
  }, [hasJoinedRoom]);

  return (
    <div 
      style={{ width: '100%', height: '100%', position: 'relative' }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* DELETED ROOM JOIN PANEL */}

      <Map
        ref={mapRef}
        initialViewState={{
          longitude: 107.6187,
          latitude: -6.9025,
          zoom: 13
        }}
        mapStyle={MAP_STYLE as any}
        style={{ width: '100%', height: '100%' }}
        onMouseDown={(e) => {
          if (drawingMode && currentDrawType === 'PENCIL') {
            setIsDrawing(true);
            setActiveDrawing([[e.lngLat.lng, e.lngLat.lat]]);
          } else if (drawingMode && currentDrawType === 'CIRCLE') {
            setIsDrawing(true);
            setActiveDrawing([[e.lngLat.lng, e.lngLat.lat], [e.lngLat.lng, e.lngLat.lat]]);
          }
        }}
        onMouseMove={(e) => {
          if (drawingMode && isDrawing && currentDrawType === 'PENCIL') {
            setActiveDrawing(prev => [...prev, [e.lngLat.lng, e.lngLat.lat]]);
          } else if (drawingMode && isDrawing && currentDrawType === 'CIRCLE') {
            setActiveDrawing(prev => [prev[0], [e.lngLat.lng, e.lngLat.lat]]);
          }
        }}
        onMouseUp={() => {
          if (drawingMode && isDrawing && currentDrawType === 'PENCIL') {
            setIsDrawing(false);
            if (activeDrawing.length > 1) {
              setDrawings(prev => [...prev, { type: 'PENCIL', color: currentDrawColor, size: currentDrawSize, coordinates: activeDrawing }]);
            }
            setActiveDrawing([]);
          } else if (drawingMode && isDrawing && currentDrawType === 'CIRCLE') {
            setIsDrawing(false);
            if (activeDrawing.length === 2 && (activeDrawing[0][0] !== activeDrawing[1][0] || activeDrawing[0][1] !== activeDrawing[1][1])) {
              setDrawings(prev => [...prev, { type: 'CIRCLE', color: currentDrawColor, size: currentDrawSize, coordinates: activeDrawing }]);
            }
            setActiveDrawing([]);
          }
        }}
        onClick={(e) => {
          if (checkpointMenu) setCheckpointMenu(null);
          if (unitContextMenu) setUnitContextMenu(null);
          if (drawingMode) {
            if (currentDrawType === 'LINE') {
              setActiveDrawing(prev => [...prev, [e.lngLat.lng, e.lngLat.lat]]);
            } else if (currentDrawType === 'TEXT') {
              if (currentDrawText.trim()) {
                setDrawings(prev => [...prev, { type: 'TEXT', color: currentDrawColor, size: currentDrawSize, text: currentDrawText, coordinates: [[e.lngLat.lng, e.lngLat.lat]] }]);
              } else {
                alert("Masukkan teks terlebih dahulu di menu kiri!");
              }
            }
          } else {
            mapClickHandlerRef.current(e);
          }
        }}
        onContextMenu={(e) => {
          if (e.originalEvent) e.originalEvent.preventDefault();
          if (checkpointMenu) setCheckpointMenu(null);
          if (unitContextMenu) setUnitContextMenu(null);
          if (drawingMode && currentDrawType === 'LINE' && activeDrawing.length > 0) {
            setDrawings(prev => [...prev, { type: 'LINE', color: currentDrawColor, size: currentDrawSize, coordinates: activeDrawing }]);
            setActiveDrawing([]);
          }
        }}
        onMove={(e) => setCurrentZoom(e.viewState.zoom)}
        doubleClickZoom={false}
        dragPan={!(drawingMode && (currentDrawType === 'PENCIL' || currentDrawType === 'CIRCLE'))}
        cursor={drawingMode ? 'crosshair' : ((deployMode && isPlacingNewUnit) ? 'crosshair' : (!deployMode && selectedUnitId ? 'crosshair' : 'grab'))}
      >
        <NavigationControl position="bottom-left" />

        {simPortalTarget ? createPortal(
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', rowGap: '8px' }}>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <div 
                style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', background: 'rgba(0,0,0,0.5)', padding: '5px 10px', borderRadius: '4px', border: '1px solid #444' }}
                onClick={() => setShowRoomMenu(!showRoomMenu)}
              >
                <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: hasJoinedRoom ? '#22c55e' : '#ef4444' }}></div>
                <span style={{ color: '#fff', fontWeight: 'bold', fontSize: '0.85rem' }}>
                  {hasJoinedRoom ? 'ROOM AKTIF' : 'ROOM OFFLINE'}
                </span>
              </div>
              
              {showRoomMenu && (
                <div style={{ position: 'absolute', top: '100%', left: 0, marginTop: '10px', background: '#222', padding: '20px', borderRadius: '8px', border: '1px solid #444', textAlign: 'center', minWidth: '300px', boxShadow: '0 10px 25px rgba(0,0,0,0.8)', zIndex: 10000 }}>
                  <h3 style={{ color: '#fff', margin: '0 0 15px 0', fontSize: '1.1rem' }}>
                    {userRole === 'WASDAL' ? 'BUAT / MASUK ROOM' : 'GABUNG ROOM'}
                  </h3>
                  
                  {(!isRoomActive && userRole !== 'WASDAL') ? (
                    <div style={{ padding: '15px', background: '#333', borderRadius: '4px', border: '1px solid #555' }}>
                      <p style={{ color: '#fbbf24', margin: 0, fontSize: '0.9rem' }}>Menunggu WASDAL membuat Room...</p>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', textAlign: 'left' }}>
                        <label style={{ color: '#aaa', fontSize: '0.75rem', fontWeight: 'bold' }}>KODE ROOM</label>
                        <input type="text" placeholder="Kode..." value={roomCodeInput} onChange={e => setRoomCodeInput(e.target.value)} style={{ padding: '8px', background: '#111', color: '#fff', border: '1px solid #555', borderRadius: '4px', textAlign: 'center' }} />
                      </div>
                      
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', textAlign: 'left' }}>
                        <label style={{ color: '#aaa', fontSize: '0.75rem', fontWeight: 'bold' }}>PASSWORD</label>
                        <input type="password" placeholder="Sandi..." value={roomPasswordInput} onChange={e => setRoomPasswordInput(e.target.value)} style={{ padding: '8px', background: '#111', color: '#fff', border: '1px solid #555', borderRadius: '4px', textAlign: 'center' }} />
                      </div>

                      {roomErrorMsg && <p style={{ color: '#ef4444', fontSize: '0.8rem', margin: 0 }}>{roomErrorMsg}</p>}
                      
                      {userRole === 'WASDAL' ? (
                        <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                          <button onClick={handleCreateRoom} style={{ flex: 1, padding: '10px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.85rem' }}>
                            BUAT ROOM
                          </button>
                          <button onClick={handleJoinRoom} style={{ flex: 1, padding: '10px', background: '#22c55e', color: '#000', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.85rem' }}>
                            MASUK ROOM
                          </button>
                        </div>
                      ) : (
                        <button onClick={handleJoinRoom} style={{ padding: '10px', background: '#22c55e', color: '#000', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', marginTop: '10px' }}>
                          GABUNG ROOM
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {hasJoinedRoom && userRole === 'WASDAL' && (
                <span style={{ background: '#333', padding: '4px 8px', borderRadius: '4px', fontSize: '0.75rem', border: '1px solid #555', color: '#ccc' }}>
                  KODE: <strong style={{ color: '#fff' }}>{roomCodeInput || '***'}</strong>
                </span>
              )}
              {hasJoinedRoom && roomUsers.length > 0 && (
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', background: 'rgba(0,0,0,0.5)', padding: '4px 10px', borderRadius: '4px', fontSize: '0.75rem' }}>
                  <span style={{ color: '#ccc' }}>{roomUsers.length} Users:</span>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    {roomUsers.map((u, i) => (
                      <span key={i} style={{ color: u.role === 'BLUE_FORCE' ? '#60a5fa' : u.role === 'RED_FORCE' ? '#f87171' : '#fbbf24' }} title={u.role}>
                        {u.username}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#fff', fontSize: '0.9rem', fontWeight: 'bold', background: 'rgba(0,0,0,0.5)', padding: '5px 10px', borderRadius: '4px', position: 'relative' }}>
              <Clock size={14} color="#fbbf24" style={{ cursor: 'pointer' }} onClick={() => setIsEditingTime(!isEditingTime)} title="Ubah Waktu Custom" />
              {formatMilitaryDate(simulationTime)}
              <span style={{ color: '#3b82f6', marginLeft: '5px' }}>{new Date(simulationTime).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
              
              {isEditingTime && (
                <div style={{ position: 'absolute', top: '100%', left: 0, marginTop: '5px', background: '#222', border: '1px solid #444', padding: '10px', borderRadius: '4px', zIndex: 50, display: 'flex', gap: '5px' }}>
                  <input 
                    type="datetime-local" 
                    onChange={(e) => {
                      const newTime = new Date(e.target.value).getTime();
                      if (!isNaN(newTime)) {
                        socket?.emit('setCustomSimulationTime', { time: newTime });
                        setIsEditingTime(false);
                      }
                    }}
                    style={{ background: '#333', color: 'white', border: '1px solid #555', padding: '4px', borderRadius: '4px' }}
                  />
                  <button onClick={() => setIsEditingTime(false)} style={{ background: '#ef4444', color: 'white', border: 'none', borderRadius: '4px', padding: '4px 8px', cursor: 'pointer' }}>X</button>
                </div>
              )}
            </div>
            
            <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
              <button 
                onClick={() => {
                  if (simulationState !== 'PLAY') {
                    socket?.emit('setPhase', { phase: 'EXECUTION' });
                    socket?.emit('setSimulationControl', { state: 'PLAY', speed: simulationSpeed });
                  } else {
                    socket?.emit('setSimulationControl', { state: 'PAUSE', speed: simulationSpeed });
                  }
                }}
                style={{ 
                  background: simulationState === 'PLAY' ? '#22c55e' : '#eab308', 
                  color: '#000', 
                  border: 'none', 
                  borderRadius: '20px', 
                  padding: '4px 12px',
                  display: 'flex', alignItems: 'center', gap: '5px',
                  cursor: 'pointer',
                  fontWeight: 'bold',
                  boxShadow: simulationState === 'PLAY' ? '0 0 10px rgba(34, 197, 94, 0.5)' : '0 0 10px rgba(234, 179, 8, 0.5)'
                }}
                title={simulationState === 'PLAY' ? 'Pause Simulasi' : 'Mulai Simulasi'}
              >
                {simulationState === 'PLAY' ? (
                  <><Pause size={14} fill="currentColor" /> PAUSE</>
                ) : (
                  <><Play size={14} fill="currentColor" /> PLAY</>
                )}
              </button>
              
              <button 
                onClick={() => {
                    if (confirm('Yakin ingin merestart posisi dan waktu simulasi?')) {
                      socket?.emit('setSimulationControl', { state: 'RESTART', speed: simulationSpeed });
                    }
                }}
                style={{ 
                  background: '#3b82f6', 
                  color: '#fff', 
                  border: 'none', 
                  borderRadius: '20px', 
                  padding: '4px 12px',
                  display: 'flex', alignItems: 'center', gap: '5px',
                  cursor: 'pointer',
                  fontWeight: 'bold',
                  boxShadow: '0 0 10px rgba(59, 130, 246, 0.5)'
                }}
                title="Restart Simulasi"
              >
                <RotateCcw size={14} /> RESTART
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginLeft: '5px', background: '#333', padding: '4px 10px', borderRadius: '20px', border: '1px solid #555' }}>
                <span style={{ fontSize: '0.75rem', color: autoEngage ? '#22c55e' : '#aaa', fontWeight: 'bold' }}>{autoEngage ? 'AUTO ATTACK' : 'HOLD FIRE'}</span>
                <div 
                  onClick={() => socket?.emit('setAutoEngage', { enabled: !autoEngage })}
                  style={{ width: '36px', height: '18px', background: autoEngage ? '#22c55e' : '#555', borderRadius: '9px', position: 'relative', cursor: 'pointer', transition: 'background 0.3s' }}
                  title={autoEngage ? "Matikan untuk Manual Fire" : "Nyalakan untuk Auto Fire"}
                >
                  <div style={{ width: '14px', height: '14px', background: 'white', borderRadius: '50%', position: 'absolute', top: '2px', left: autoEngage ? '20px' : '2px', transition: 'left 0.3s' }} />
                </div>
              </div>

              <button 
                onClick={() => {
                    if (confirm('Yakin ingin membatalkan semua rute?')) {
                      socket?.emit('setSimulationControl', { state: 'STOP', speed: simulationSpeed });
                    }
                }}
                style={{ background: 'transparent', color: '#ef4444', border: '1px solid #ef4444', borderRadius: '50%', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                title="Hapus Rute"
              >
                <Square size={12} fill="currentColor" />
              </button>
            </div>
            
            <select 
              value={simulationSpeed}
              onChange={(e) => socket?.emit('setSimulationControl', { state: simulationState, speed: parseFloat(e.target.value) })}
              style={{ background: 'transparent', color: '#3b82f6', border: '1px solid #444', borderRadius: '4px', padding: '4px', outline: 'none', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.8rem' }}
              title="Kecepatan Waktu"
            >
              <option value="1" style={{ color: 'black' }}>1x</option>
              <option value="5" style={{ color: 'black' }}>5x</option>
              <option value="10" style={{ color: 'black' }}>10x</option>
              <option value="50" style={{ color: 'black' }}>50x</option>
              <option value="100" style={{ color: 'black' }}>100x</option>
            </select>

            <div style={{ position: 'relative' }}>
              <div style={{ display: 'flex', gap: '10px' }}>
                <button 
                  onClick={() => setShowScheduleMenu(!showScheduleMenu)}
                  style={{ background: showScheduleMenu ? '#3b82f6' : '#333', color: 'white', border: 'none', borderRadius: '4px', padding: '6px 12px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.8rem' }}
                >
                  JADWAL RUTE
                </button>
                
                <button 
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!selectedUnitId || draftWaypoints.length === 0) return;
                    if (isAppendingRoute) {
                      executeMovementAppend();
                    } else {
                      executeMovement();
                    }
                  }}
                  style={{ 
                    background: (selectedUnitId && draftWaypoints.length > 0) ? '#10b981' : '#555', 
                    color: (selectedUnitId && draftWaypoints.length > 0) ? 'white' : '#999', 
                    border: 'none', 
                    borderRadius: '4px', 
                    padding: '2px 8px', 
                    cursor: (selectedUnitId && draftWaypoints.length > 0) ? 'pointer' : 'not-allowed', 
                    fontWeight: 'bold', 
                    fontSize: '0.7rem', 
                    display: 'flex', 
                    alignItems: 'center', 
                    gap: '5px' 
                  }}
                  title="Simpan Rute Cepat"
                >
                  💾 QUICK SAVE RUTE
                </button>

                {selectedScenario && (
                  <button 
                    onClick={saveScenario}
                    style={{ background: '#10b981', color: 'white', border: 'none', borderRadius: '4px', padding: '6px 12px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '5px' }}
                    title={`Simpan langsung ke proyek '${selectedScenario}'`}
                  >
                    💾 QUICK SAVE
                  </button>
                )}
                
                {saveSuccessMsg && (
                  <div style={{ background: '#22c55e', color: 'black', padding: '6px 12px', borderRadius: '4px', fontSize: '0.8rem', fontWeight: 'bold', display: 'flex', alignItems: 'center' }}>
                    ✅ Tersimpan
                  </div>
                )}
              </div>
              
              {showScheduleMenu && (
                <div style={{ 
                  position: 'absolute', 
                  top: '100%', 
                  right: 0, 
                  marginTop: '10px', 
                  background: 'rgba(20, 20, 20, 0.95)', 
                  border: '1px solid rgba(255,255,255,0.2)', 
                  padding: '15px', 
                  borderRadius: '8px', 
                  zIndex: 100, 
                  width: '600px', 
                  maxWidth: 'calc(100vw - 32px)',
                  overflowX: 'auto',
                  boxShadow: '0 4px 15px rgba(0,0,0,0.5)' 
                }}>
                  <span style={{ fontSize: '0.85rem', color: '#fbbf24', fontWeight: 'bold', display: 'block', marginBottom: '10px', borderBottom: '1px solid #444', paddingBottom: '5px' }}>TIME TABLE PERGERAKAN PASUKAN</span>
                  {Object.values(units).some(u => u.waypoints && u.waypoints.length > 0) ? (
                    <div style={{ maxHeight: '400px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '15px' }}>
                      {Object.values(units).filter(u => u.waypoints && u.waypoints.length > 0).map(unit => {
                        // Gather all segments for this unit
                        const segments = [
                          {
                            segmentIndex: 1,
                            name: unit.routeName || 'Rute Awal',
                            departureTime: unit.departureTime || simulationTime,
                            arrivalTime: unit.arrivalTime,
                            wpCount: unit.waypoints?.length || 0
                          },
                          ...(unit.routeQueue || []).map((rq, idx) => ({
                            segmentIndex: idx + 2,
                            name: rq.routeName || `Segmen ${idx + 2}`,
                            departureTime: rq.departureTime,
                            arrivalTime: rq.arrivalTime,
                            wpCount: rq.waypoints?.length || 0
                          }))
                        ];

                        return (
                          <div key={unit.id} style={{ background: '#333', borderRadius: '6px', overflowX: 'auto', border: `1px solid ${unit.force === 'BLUE' ? '#3b82f6' : '#ef4444'}` }}>
                            <div style={{ background: unit.force === 'BLUE' ? 'rgba(59, 130, 246, 0.2)' : 'rgba(239, 68, 68, 0.2)', padding: '8px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span style={{ color: unit.force === 'BLUE' ? '#60a5fa' : '#f87171', fontWeight: 'bold', fontSize: '0.9rem' }}>
                                {unit.name}
                              </span>
                              <span style={{ fontSize: '0.75rem', color: '#ccc' }}>Total: {segments.length} Segmen</span>
                            </div>
                            
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem', textAlign: 'left', color: '#ddd' }}>
                              <thead>
                                <tr style={{ background: '#222', borderBottom: '1px solid #444' }}>
                                  <th style={{ padding: '6px 8px', width: '25%' }}>Nama Rute</th>
                                  <th style={{ padding: '6px 8px', width: '35%' }}>Waktu Berangkat</th>
                                  <th style={{ padding: '6px 8px', width: '25%' }}>Waktu Tiba</th>
                                  <th style={{ padding: '6px 8px', width: '15%', textAlign: 'center' }}>Titik</th>
                                </tr>
                              </thead>
                              <tbody>
                                {segments.map((seg) => (
                                  <tr key={seg.segmentIndex} style={{ borderBottom: '1px solid #444' }}>
                                    <td style={{ padding: '8px', fontWeight: 'bold', color: '#10b981' }}>
                                      <input 
                                        type="text" 
                                        value={seg.name}
                                        onChange={(e) => {
                                          socket?.emit('setUnitRouteName', { unitId: unit.id, segmentIndex: seg.segmentIndex, routeName: e.target.value });
                                        }}
                                        style={{ background: 'transparent', color: '#10b981', border: '1px solid transparent', borderBottom: '1px solid #555', outline: 'none', width: '100%', padding: '2px 4px', fontSize: '0.75rem', fontWeight: 'bold' }}
                                        title="Ubah nama rute"
                                      />
                                    </td>
                                    <td style={{ padding: '8px' }}>
                                      <DateTimePicker 
                                        value={seg.departureTime}
                                        onChange={(newTime) => {
                                          socket?.emit('setUnitDepartureTime', { unitId: unit.id, departureTime: newTime, segmentIndex: seg.segmentIndex });
                                        }}
                                        style={{ background: '#111', color: '#fbbf24', border: '1px solid #555', borderRadius: '4px', padding: '4px', fontSize: '0.75rem', width: '100%' }}
                                      />
                                    </td>
                                    <td style={{ padding: '8px', color: '#60a5fa' }}>
                                      {seg.arrivalTime ? new Date(seg.arrivalTime - new Date().getTimezoneOffset() * 60000).toISOString().slice(0,16).replace('T', ' ') : '-'}
                                    </td>
                                    <td style={{ padding: '8px', textAlign: 'center', color: '#aaa' }}>{seg.wpCount}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div style={{ fontSize: '0.8rem', color: '#aaa' }}>Belum ada pasukan yang dijadwalkan.</div>
                  )}
                </div>
              )}
            </div>
          </div>,
          simPortalTarget
        ) : null}

        {/* Draw active server routes */}
        <Source id="source-active-routes" type="geojson" data={activeRoutesGeojson as any}>
          <Layer 
            id="layer-active-routes-line" 
            type="line" 
            source="source-active-routes"
            paint={{
              'line-color': ['match', ['get', 'force'], 'RED', '#ff0000', 'BLUE', '#0000ff', '#ffffff'],
              'line-width': 4,
              'line-opacity': 1.0
            }} 
            layout={{
              'line-cap': 'round',
              'line-join': 'round'
            }}
          />
        </Source>

        {/* Draw draft route */}
        <Source id="source-draft-route" type="geojson" data={draftRouteGeojson as any}>
          <Layer 
            id="layer-draft-route-line" 
            type="line" 
            source="source-draft-route"
            paint={{
              'line-color': '#ffff00', // Yellow for draft/planning
              'line-width': 4,
              'line-dasharray': [2, 2] // Dashed line for draft
            }} 
            layout={{
              'line-cap': 'round',
              'line-join': 'round'
            }}
          />
        </Source>
        
        {/* Draw active lasers (combat) */}
        <Source id="source-active-lasers" type="geojson" data={lasersGeojson as any}>
          <Layer 
            id="layer-active-lasers" 
            type="line" 
            source="source-active-lasers"
            paint={{
              'line-color': ['match', ['get', 'force'], 'RED', '#ff5555', 'BLUE', '#5555ff', '#ffff00'],
              'line-width': 3,
              'line-opacity': 0.8,
              'line-dasharray': [1, 2]
            }} 
          />
        </Source>
        
        {/* Titik-titik Rencana Rute (Titik Plot) */}
        {selectedUnitId && units[selectedUnitId] && draftWaypoints.map((wp, idx) => (
          <Marker key={`draft-${idx}`} longitude={wp.lng} latitude={wp.lat} anchor="center">
            <div style={{ 
              width: '12px', 
              height: '12px', 
              background: units[selectedUnitId].force === 'BLUE' ? '#3b82f6' : '#ef4444', 
              borderRadius: '50%', 
              border: '2px solid white',
              boxShadow: '0 0 5px rgba(0,0,0,0.5)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '8px',
              color: 'white',
              fontWeight: 'bold'
            }}>
              {idx + 1}
            </div>
          </Marker>
        ))}

        {/* Popup untuk Simpan Rute Langsung di Peta Dihapus sesuai permintaan pengguna */}

        
        {/* Titik-titik Rencana Rute (Titik Plot) - Server Side */}
        {visibleUnits.map(unit => {
          const markers = [];
          if (unit.waypoints && unit.waypoints.length > 0) {
            unit.waypoints.forEach((wp, idx) => {
              const isLastInSegment = idx === unit.waypoints!.length - 1;
              const isCheckpoint = isLastInSegment;
              
              markers.push(
                <Marker key={`active-wp-${unit.id}-${idx}`} longitude={wp.lng} latitude={wp.lat} anchor="center">
                  <div 
                    onContextMenu={(e) => {
                      if (isCheckpoint) {
                        e.preventDefault();
                        e.stopPropagation();
                        setCheckpointMenu({ unitId: unit.id, lat: wp.lat, lng: wp.lng });
                      }
                    }}
                    style={{ 
                    width: isCheckpoint ? '16px' : '12px', 
                    height: isCheckpoint ? '16px' : '12px', 
                    background: unit.force === 'BLUE' ? '#3b82f6' : '#ef4444', 
                    borderRadius: isCheckpoint ? '4px' : '50%', 
                    border: '2px solid white',
                    boxShadow: isCheckpoint ? '0 0 10px rgba(251, 191, 36, 0.8)' : '0 0 5px rgba(0,0,0,0.5)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: isCheckpoint ? '10px' : '8px', 
                    color: 'white', fontWeight: 'bold', opacity: 0.9
                  }}>
                    {isCheckpoint ? '🛑' : idx + 1}
                  </div>
                </Marker>
              );
            });
          }
          if (unit.routeQueue && unit.routeQueue.length > 0) {
            unit.routeQueue.forEach((rq, qIdx) => {
              if (rq.waypoints && rq.waypoints.length > 0) {
                rq.waypoints.forEach((wp, idx) => {
                  const isLastInSegment = idx === rq.waypoints.length - 1;
                  const isCheckpoint = isLastInSegment;
                  
                  markers.push(
                    <Marker key={`active-wp-q-${unit.id}-${qIdx}-${idx}`} longitude={wp.lng} latitude={wp.lat} anchor="center">
                      <div 
                        onContextMenu={(e) => {
                          if (isCheckpoint) {
                            e.preventDefault();
                            e.stopPropagation();
                            setCheckpointMenu({ unitId: unit.id, lat: wp.lat, lng: wp.lng });
                          }
                        }}
                        style={{ 
                        width: isCheckpoint ? '16px' : '12px', 
                        height: isCheckpoint ? '16px' : '12px', 
                        background: unit.force === 'BLUE' ? '#3b82f6' : '#ef4444', 
                        borderRadius: isCheckpoint ? '4px' : '50%', 
                        border: '2px solid white',
                        boxShadow: isCheckpoint ? '0 0 10px rgba(251, 191, 36, 0.8)' : '0 0 5px rgba(0,0,0,0.5)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: isCheckpoint ? '10px' : '8px', 
                        color: 'white', fontWeight: 'bold', opacity: 0.9
                      }}>
                        {isCheckpoint ? '🛑' : idx + 1}
                      </div>
                    </Marker>
                  );
                });
              }
            });
          }
          return markers;
        })}
        
        {/* Menu Context untuk Checkpoint (Klik Kanan di Checkpoint) */}
        {checkpointMenu && (
          <Marker 
            longitude={checkpointMenu.lng} 
            latitude={checkpointMenu.lat} 
            anchor="bottom"
            offset={[0, -10]}
          >
            <div 
              style={{ background: 'rgba(20, 20, 20, 0.95)', padding: '10px', borderRadius: '8px', border: '1px solid #fbbf24', display: 'flex', flexDirection: 'column', gap: '5px', boxShadow: '0 4px 15px rgba(0,0,0,0.5)', zIndex: 1000 }}
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              <div style={{ color: 'white', fontSize: '0.8rem', fontWeight: 'bold', marginBottom: '5px', textAlign: 'center' }}>
                Checkpoint Pasukan
              </div>
              <button 
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedUnitId(checkpointMenu.unitId);
                  setDraftWaypoints([]);
                  setIsAppendingRoute(true);
                  setCheckpointMenu(null);
                }}
                style={{ background: '#3b82f6', color: 'white', border: 'none', padding: '8px', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.8rem' }}
              >
                + Tambah Rute Lanjutan
              </button>
            </div>
          </Marker>
        )}

        {/* unitContextMenu rendered via portal outside <Map> below */}
        
        {/* Draw Drawings */}
        {drawings.map((d, i) => {
          if (d.type === 'PENCIL' || d.type === 'LINE') {
            return (
              <Source key={`draw-${i}`} id={`source-draw-${i}`} type="geojson" data={{
                type: 'Feature', geometry: { type: 'LineString', coordinates: d.coordinates }, properties: {}
              } as any}>
                <Layer id={`layer-draw-${i}`} type="line" paint={{ 'line-color': d.color, 'line-width': d.size || 3 }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />
              </Source>
            );
          } else if (d.type === 'CIRCLE') {
            const radius = getDistanceMeters(d.coordinates[0][0], d.coordinates[0][1], d.coordinates[1][0], d.coordinates[1][1]);
            const circlePoly = generateCirclePolygon(d.coordinates[0][0], d.coordinates[0][1], radius);
            return (
              <Source key={`draw-${i}`} id={`source-draw-${i}`} type="geojson" data={{
                type: 'Feature', geometry: { type: 'Polygon', coordinates: circlePoly }, properties: {}
              } as any}>
                <Layer id={`layer-draw-fill-${i}`} type="fill" paint={{ 'fill-color': d.color, 'fill-opacity': 0.2 }} />
                <Layer id={`layer-draw-line-${i}`} type="line" paint={{ 'line-color': d.color, 'line-width': d.size || 3 }} />
              </Source>
            );
          } else if (d.type === 'TEXT') {
            return (
              <Marker key={`draw-${i}`} longitude={d.coordinates[0][0]} latitude={d.coordinates[0][1]}>
                <div style={{ color: d.color, fontSize: `${d.size || 14}px`, fontWeight: 'bold', textShadow: '1px 1px 2px black', whiteSpace: 'nowrap' }}>
                  {d.text}
                </div>
              </Marker>
            );
          }
          return null;
        })}

        {/* Active Drawing */}
        {drawingMode && activeDrawing.length > 1 && currentDrawType !== 'TEXT' && (
          <Source id="source-active-drawing" type="geojson" data={{
            type: 'Feature', 
            geometry: currentDrawType === 'CIRCLE'
              ? { type: 'Polygon', coordinates: generateCirclePolygon(activeDrawing[0][0], activeDrawing[0][1], getDistanceMeters(activeDrawing[0][0], activeDrawing[0][1], activeDrawing[1][0], activeDrawing[1][1])) }
              : { type: 'LineString', coordinates: activeDrawing }, 
            properties: {}
          } as any}>
            <Layer id="layer-active-draw-line" type="line" paint={{ 'line-color': currentDrawColor, 'line-width': currentDrawSize, 'line-dasharray': currentDrawType === 'LINE' ? [2, 2] : undefined }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />
            {currentDrawType === 'CIRCLE' && <Layer id="layer-active-draw-fill" type="fill" paint={{ 'fill-color': currentDrawColor, 'fill-opacity': 0.2 }} />}
          </Source>
        )}
        
        {/* Draw Units */}
        {visibleUnits.map((unit) => (
          <Marker 
            key={unit.id} 
            longitude={unit.lng} 
            latitude={unit.lat} 
            anchor="center"
            draggable={gamePhase === 'PLANNING' && (userRole === 'WASDAL' || userRole === `${unit.force}_FORCE`)}
            onDragEnd={(e) => {
              if (socket) {
                socket.emit('updateUnitPosition', { unitId: unit.id, lat: e.lngLat.lat, lng: e.lngLat.lng });
              }
            }}
            onClick={(e) => {
              e.originalEvent.stopPropagation();
              if (unit.status === 'DESTROYED') {
                return; // Cannot select destroyed unit
              }
              
              const isOwner = unit.owner === username;
              const isUnowned = !unit.owner; // Untuk pasukan default bawaan purwarupa
              
              // Only allow selection if WASDAL, atau jika pasukan ini milik dia
              if (userRole === 'WASDAL' || (userRole === `${unit.force}_FORCE` && (isOwner || isUnowned))) {
                if (selectedUnitId !== unit.id) {
                  setSelectedUnitId(unit.id);
                  setDraftWaypoints([]); // Reset waypoints when selecting new unit
                }
                // Jika unit sudah terpilih, biarkan saja (jangan dideselect) agar pengguna tidak bingung
              } else {
                alert(`Anda tidak memiliki akses! Pasukan ini dibuat dan dikendalikan oleh akun lain.`);
              }
            }}
            style={{ filter: unit.status === 'DESTROYED' ? 'grayscale(100%) opacity(0.5)' : 'none' }}
          >
            <div 
              onMouseDown={(e) => {
                if (e.button === 2) {
                  e.stopPropagation();
                  e.nativeEvent.stopPropagation();
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                e.nativeEvent.stopPropagation();
                const isOwner = unit.owner === username;
                const isUnowned = !unit.owner;
                if (userRole === 'WASDAL' || (userRole === `${unit.force}_FORCE` && (isOwner || isUnowned))) {
                  setCheckpointMenu(null);
                  setUnitContextMenu({ unitId: unit.id, lat: unit.lat, lng: unit.lng, x: e.clientX, y: e.clientY });
                }
              }}
              style={{ 
              transform: `scale(${Math.max(0.4, Math.min(2.0, currentZoom / 13.5))})`, 
              transformOrigin: 'bottom center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center'
            }}>
              {unit.status === 'DESTROYED' && (
                <div style={{ position: 'absolute', top: '-10px', left: '50%', transform: 'translateX(-50%)', color: 'red', fontSize: '24px', fontWeight: 'bold', zIndex: 10 }}>
                  ❌
                </div>
              )}
              {unit.status === 'DESTROYED' || (unit.hp !== undefined && unit.hp <= 0) ? (
                  <>
                    <div className="explosion"></div>
                    <div className="fire-effect"></div>
                  </>
                ) : null}
              <TacticalSymbol 
                force={unit.force} 
                echelon={unit.echelon} 
                type={unit.type} 
                selected={selectedUnitId === unit.id} 
              />
              <div style={{ fontSize: '12px', color: 'white', marginTop: '2px', fontWeight: 'bold', textShadow: '1px 1px 2px black', textAlign: 'center' }}>
                {unit.name}
              </div>
              {unit.hp !== undefined && unit.maxHp !== undefined && unit.status !== 'DESTROYED' && (
                <div style={{ width: '40px', height: '4px', background: 'red', marginTop: '2px', borderRadius: '2px', overflow: 'hidden' }}>
                  <div style={{ width: `${Math.max(0, (unit.hp / unit.maxHp) * 100)}%`, height: '100%', background: '#22c55e' }} />
                </div>
              )}
              {unit.strength && (
                <div style={{ fontSize: '10px', color: '#fbbf24', fontWeight: 'bold', textShadow: '1px 1px 2px black', textAlign: 'center' }}>
                  {unit.strength} {unit.weapon && unit.weapon !== 'NONE' && `(${unit.weapon === 'LIGHT' ? 'S.Ringan' : unit.weapon === 'MEDIUM' ? 'S.Sedang' : unit.weapon === 'HEAVY' ? 'S.Berat' : ''})`}
                </div>
              )}
            </div>
          </Marker>
        ))}
      </Map>

      {/* Unit Context Menu Portal (outside <Map> so MapLibre never clips or swallows events) */}
      {unitContextMenu && units[unitContextMenu.unitId] && typeof document !== 'undefined' ? createPortal(
        (() => {
          const menuWidth = 220;
          const menuHeight = 220;
          const left = Math.max(8, Math.min(unitContextMenu.x, window.innerWidth - menuWidth - 8));
          const showAbove = unitContextMenu.y > menuHeight + 16;
          const top = showAbove
            ? unitContextMenu.y - 8
            : Math.min(unitContextMenu.y + 8, Math.max(8, window.innerHeight - menuHeight - 8));
          const targetUnit = units[unitContextMenu.unitId];

          return (
            <div
              style={{
                position: 'fixed',
                top,
                left,
                background: 'rgba(20, 20, 20, 0.97)',
                padding: '10px',
                borderRadius: '8px',
                border: '1px solid #ef4444',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                boxShadow: '0 4px 20px rgba(0,0,0,0.75)',
                zIndex: 99999,
                minWidth: `${menuWidth}px`,
                transform: showAbove ? 'translateY(-100%)' : 'none',
                animation: 'fadeInMenu 0.1s ease-out',
                pointerEvents: 'auto'
              }}
              onMouseDown={(e) => { e.stopPropagation(); e.nativeEvent.stopPropagation(); }}
              onTouchStart={(e) => { e.stopPropagation(); e.nativeEvent.stopPropagation(); }}
              onClick={(e) => { e.stopPropagation(); e.nativeEvent.stopPropagation(); }}
              onDoubleClick={(e) => { e.stopPropagation(); e.nativeEvent.stopPropagation(); }}
              onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopPropagation(); }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #444', paddingBottom: '5px', marginBottom: '2px' }}>
                <span style={{ color: '#fbbf24', fontSize: '0.78rem', fontWeight: 'bold', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '170px' }}>
                  {targetUnit.name}
                </span>
                <button
                  type="button"
                  onClick={() => setUnitContextMenu(null)}
                  style={{ background: 'transparent', color: '#aaa', border: 'none', padding: '0 4px', cursor: 'pointer', fontSize: '0.85rem', lineHeight: 1 }}
                  title="Tutup"
                >
                  ✕
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', marginBottom: '4px' }}>
                <label style={{ color: 'white', fontSize: '0.7rem' }}>Jenis Senjata:</label>
                <select 
                  value={targetUnit.weapon || 'NONE'}
                  onChange={(e) => {
                    const newWeapon = e.target.value;
                    let newRange = 0;
                    if (newWeapon === 'LIGHT') newRange = 300;
                    else if (newWeapon === 'MEDIUM') newRange = 1000;
                    else if (newWeapon === 'HEAVY') newRange = 2500;
                    if (hasJoinedRoom) socket?.emit('updateUnitWeapon', { unitId: unitContextMenu.unitId, weapon: newWeapon, range: newRange });
                    else {
                      setUnits(prev => ({
                        ...prev,
                        [unitContextMenu.unitId]: {
                          ...prev[unitContextMenu.unitId],
                          weapon: newWeapon as any,
                          weaponRange: newRange
                        }
                      }));
                    }
                  }}
                  style={{ padding: '4px', borderRadius: '4px', border: '1px solid #555', background: '#333', color: 'white', fontSize: '0.8rem', marginBottom: '5px' }}
                >
                  <option value="LIGHT">Senjata Ringan (300m)</option>
                  <option value="MEDIUM">Senjata Sedang (1000m)</option>
                  <option value="HEAVY">Senjata Berat (2500m)</option>
                  <option value="NONE">Tanpa Senjata</option>
                </select>

                <label style={{ color: 'white', fontSize: '0.7rem' }}>Radius Senjata (m):</label>
                <input 
                  type="number" 
                  key={`range-${targetUnit.weapon}-${targetUnit.weaponRange}`}
                  defaultValue={targetUnit.weaponRange ?? ((targetUnit.weapon as any) === 'HEAVY' ? 2500 : (targetUnit.weapon as any) === 'MEDIUM' ? 1000 : (targetUnit.weapon as any) === 'LIGHT' ? 300 : 0)}
                  onBlur={(e) => {
                    const val = parseInt(e.target.value);
                    if (!isNaN(val)) {
                      if (hasJoinedRoom) socket?.emit('updateUnitRange', { unitId: unitContextMenu.unitId, range: val });
                      else {
                        setUnits(prev => ({ ...prev, [unitContextMenu.unitId]: { ...prev[unitContextMenu.unitId], weaponRange: val } }));
                      }
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      const val = parseInt(e.currentTarget.value);
                      if (!isNaN(val)) {
                        if (hasJoinedRoom) socket?.emit('updateUnitRange', { unitId: unitContextMenu.unitId, range: val });
                        else {
                          setUnits(prev => ({ ...prev, [unitContextMenu.unitId]: { ...prev[unitContextMenu.unitId], weaponRange: val } }));
                        }
                      }
                    }
                  }}
                  style={{ padding: '4px', borderRadius: '4px', border: '1px solid #555', background: '#333', color: 'white', width: '100%', fontSize: '0.8rem' }}
                />
              </div>
              <button 
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirm('Apakah Anda yakin ingin menghapus pasukan ini dari peta?')) {
                    if (hasJoinedRoom) socket?.emit('deleteUnit', { unitId: unitContextMenu.unitId });
                    else {
                      setUnits(prev => {
                        const newU = { ...prev };
                        delete newU[unitContextMenu.unitId];
                        return newU;
                      });
                    }
                    if (selectedUnitId === unitContextMenu.unitId) setSelectedUnitId(null);
                  }
                  setUnitContextMenu(null);
                }}
                style={{ background: '#ef4444', color: 'white', border: 'none', padding: '8px', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.8rem', marginTop: '4px', width: '100%' }}
              >
                🗑️ Hapus Pasukan
              </button>
            </div>
          );
        })(),
        document.body
      ) : null}
      
      {/* HUD Overlay / Left Panel Portal */}
      {leftPortalTarget ? createPortal(
        <div style={{
          padding: '10px',
          color: 'var(--text-light)',
          fontSize: '0.9rem',
          borderRadius: '4px',
          width: '100%'
        }}>
          <div style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '10px', marginBottom: '10px' }}>
            <strong>KENDALI OPERASI</strong>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '5px' }}>
              <button 
                onClick={() => { setDeployMode(false); setScenarioMode(false); setDrawingMode(false); }}
                style={{ padding: '8px', background: (!deployMode && !scenarioMode && !drawingMode) ? 'var(--primary-green)' : '#333', color: (!deployMode && !scenarioMode && !drawingMode) ? '#000' : '#fff', border: 'none', cursor: 'pointer', borderRadius: '4px', fontWeight: 'bold', fontSize: '0.8rem' }}
              >
                RUTE
              </button>
              <button 
                onClick={() => { setDeployMode(true); setScenarioMode(false); setDrawingMode(false); setSelectedUnitId(null); setDraftWaypoints([]); }}
                style={{ padding: '8px', background: deployMode ? 'var(--primary-green)' : '#333', color: deployMode ? '#000' : '#fff', border: 'none', cursor: 'pointer', borderRadius: '4px', fontWeight: 'bold', fontSize: '0.8rem' }}
              >
                DEPLOY
              </button>
              <button 
                onClick={() => { setDrawingMode(true); setDeployMode(false); setScenarioMode(false); setSelectedUnitId(null); setDraftWaypoints([]); }}
                style={{ padding: '8px', background: drawingMode ? 'var(--primary-green)' : '#333', color: drawingMode ? '#000' : '#fff', border: 'none', cursor: 'pointer', borderRadius: '4px', fontWeight: 'bold', fontSize: '0.8rem' }}
              >
                GAMBAR
              </button>
              <button 
                onClick={() => { setScenarioMode(true); setDeployMode(false); setDrawingMode(false); setSelectedUnitId(null); setDraftWaypoints([]); }}
                style={{ padding: '8px', background: scenarioMode ? 'var(--primary-green)' : '#333', color: scenarioMode ? '#000' : '#fff', border: 'none', cursor: 'pointer', borderRadius: '4px', fontWeight: 'bold', fontSize: '0.8rem' }}
              >
                📁 PROYEK
              </button>
            </div>
          </div>

          {drawingMode ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <strong style={{ fontSize: '0.8rem', color: '#fbbf24' }}>MODE GAMBAR TIKTIS</strong>
              
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '5px' }}>
                <button onClick={() => { setCurrentDrawType('PENCIL'); setCurrentDrawSize(4); }} style={{ padding: '6px', background: currentDrawType === 'PENCIL' ? '#3b82f6' : '#333', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 'bold' }}>PENSIL</button>
                <button onClick={() => { setCurrentDrawType('LINE'); setCurrentDrawSize(4); }} style={{ padding: '6px', background: currentDrawType === 'LINE' ? '#3b82f6' : '#333', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 'bold' }}>GARIS</button>
                <button onClick={() => { setCurrentDrawType('CIRCLE'); setCurrentDrawSize(4); }} style={{ padding: '6px', background: currentDrawType === 'CIRCLE' ? '#3b82f6' : '#333', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 'bold' }}>LINGKARAN</button>
                <button onClick={() => { setCurrentDrawType('TEXT'); setCurrentDrawSize(16); }} style={{ padding: '6px', background: currentDrawType === 'TEXT' ? '#3b82f6' : '#333', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 'bold' }}>TEKS</button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                <label style={{ fontSize: '0.75rem', color: '#aaa', fontWeight: 'bold' }}>WARNA:</label>
                <input 
                  type="color" 
                  value={currentDrawColor} 
                  onChange={(e) => setCurrentDrawColor(e.target.value)} 
                  style={{ width: '100%', height: '36px', padding: '0', border: 'none', borderRadius: '4px', cursor: 'pointer', background: 'transparent' }} 
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                <label style={{ fontSize: '0.75rem', color: '#aaa', fontWeight: 'bold' }}>UKURAN / KETEBALAN:</label>
                <input type="range" min="2" max="48" value={currentDrawSize} onChange={e => setCurrentDrawSize(parseInt(e.target.value))} />
                <div style={{ fontSize: '0.7rem', color: '#ccc' }}>{currentDrawSize}px</div>
              </div>

              {currentDrawType === 'TEXT' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                  <label style={{ fontSize: '0.75rem', color: '#aaa', fontWeight: 'bold' }}>TEKS:</label>
                  <input type="text" value={currentDrawText} onChange={e => setCurrentDrawText(e.target.value)} placeholder="Ketik teks..." style={{ padding: '6px', borderRadius: '4px', border: '1px solid #555', background: '#222', color: 'white' }} />
                </div>
              )}

              <div style={{ fontSize: '0.75rem', color: '#aaa', lineHeight: '1.4', background: '#222', padding: '8px', borderRadius: '4px', border: '1px solid #444' }}>
                {currentDrawType === 'PENCIL' && <span><strong>Pensil:</strong> Klik & tahan (drag) di peta untuk menggambar bebas.</span>}
                {currentDrawType === 'LINE' && <span><strong>Garis:</strong> Klik di peta untuk titik garis, klik Kanan untuk selesai.</span>}
                {currentDrawType === 'CIRCLE' && <span><strong>Lingkaran:</strong> Klik & tahan dari tengah lingkaran, tarik untuk mengatur ukuran, lalu lepas.</span>}
                {currentDrawType === 'TEXT' && <span><strong>Teks:</strong> Ketik teks di atas, lalu klik di peta untuk meletakkan teks.</span>}
              </div>

              {currentDrawType === 'LINE' && activeDrawing.length > 0 && (
                <div style={{ display: 'flex', gap: '5px' }}>
                  <button onClick={() => setActiveDrawing([])} style={{ flex: 1, padding: '6px', background: '#ef4444', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.75rem' }}>BATALKAN</button>
                  <button onClick={() => { setDrawings([...drawings, { type: currentDrawType, color: currentDrawColor, size: currentDrawSize, coordinates: activeDrawing }]); setActiveDrawing([]); }} style={{ flex: 1, padding: '6px', background: '#22c55e', color: 'black', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.75rem' }}>SELESAI</button>
                </div>
              )}

              <div style={{ display: 'flex', gap: '5px', marginTop: '10px' }}>
                <button 
                  onClick={() => setDrawings(prev => prev.slice(0, -1))} 
                  disabled={drawings.length === 0}
                  style={{ flex: 1, padding: '8px', background: 'transparent', color: drawings.length === 0 ? '#555' : '#fbbf24', border: `1px solid ${drawings.length === 0 ? '#555' : '#fbbf24'}`, borderRadius: '4px', cursor: drawings.length === 0 ? 'not-allowed' : 'pointer', fontWeight: 'bold', fontSize: '0.75rem' }}
                >
                  ↩ UNDO (Hapus Terakhir)
                </button>
                <button 
                  onClick={() => { if(window.confirm('Apakah Anda yakin ingin menghapus SEMUA gambar?')) setDrawings([]) }} 
                  disabled={drawings.length === 0}
                  style={{ flex: 1, padding: '8px', background: 'transparent', color: drawings.length === 0 ? '#555' : '#ef4444', border: `1px solid ${drawings.length === 0 ? '#555' : '#ef4444'}`, borderRadius: '4px', cursor: drawings.length === 0 ? 'not-allowed' : 'pointer', fontWeight: 'bold', fontSize: '0.75rem' }}
                >
                  🗑 HAPUS SEMUA
                </button>
              </div>
            </div>
          ) : deployMode ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
              <strong style={{ fontSize: '0.8rem', marginBottom: '5px' }}>TAMBAH PASUKAN</strong>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <label style={{ fontSize: '0.75rem', color: '#fbbf24', fontWeight: 'bold' }}>Nama Pasukan:</label>
                <input type="text" value={spawnName} onChange={e => setSpawnName(e.target.value)} placeholder="Contoh: Peleton 1, Batalyon A..." style={{ padding: '6px', background: '#222', color: 'white', border: '1px solid #555', borderRadius: '4px', fontSize: '0.85rem' }} />
              </div>
              <select value={spawnForce} onChange={e => setSpawnForce(e.target.value as any)} style={{ padding: '4px', background: '#222', color: 'white', border: '1px solid #444', borderRadius: '4px', fontSize: '0.8rem' }}>
                <option value="BLUE">Kawan (BLUE FORCE)</option>
                <option value="RED">Lawan (RED FORCE)</option>
              </select>

              <select value={spawnType} onChange={e => setSpawnType(e.target.value as any)} style={{ padding: '4px', background: '#222', color: 'white', border: '1px solid #444', borderRadius: '4px', fontSize: '0.8rem' }}>
                <option value="INFANTRY">Infanteri (INF)</option>
                <option value="CAVALRY">Kavaleri (KAV)</option>
                <option value="ARTILLERY">Artileri Medan (ARM)</option>
                <option value="AIR_DEFENSE">Artileri Pertahanan Udara (ARH)</option>
                <option value="ENGINEER">Zeni (CZI)</option>
                <option value="MILITARY_POLICE">Polisi Militer (CPM)</option>
                <option value="LOGISTICS">Pembekalan Angkutan (CBA)</option>
                <option value="MEDICAL">Kesehatan Militer (CKM)</option>
                <option value="SIGNAL">Perhubungan (CHB)</option>
                <option value="ORDNANCE">Peralatan (CPL)</option>
                <option value="TOPOGRAPHY">Topografi (CTP)</option>
                <option value="FINANCE">Keuangan (CKU)</option>
                <option value="ADJUTANT">Ajudan Jenderal (CAJ)</option>
                <option value="LEGAL">Hukum (CHK)</option>
                <option value="INTELLIGENCE">Intelijen (INTEL)</option>
                <option value="AVIATION">Penerbad (CPN)</option>
              </select>

              <select value={spawnEchelon} onChange={e => setSpawnEchelon(e.target.value as any)} style={{ padding: '4px', background: '#222', color: 'white', border: '1px solid #444', borderRadius: '4px', fontSize: '0.8rem' }}>
                <option value="SQUAD">Regu</option>
                <option value="PLATOON">Peleton</option>
                <option value="COMPANY">Kompi</option>
                <option value="BATTALION">Batalyon</option>
                <option value="BRIGADE">Brigade</option>
              </select>

              <select value={spawnWeapon} onChange={e => setSpawnWeapon(e.target.value as any)} style={{ padding: '4px', background: '#222', color: 'white', border: '1px solid #444', borderRadius: '4px', fontSize: '0.8rem' }}>
                <option value="LIGHT">Senjata Ringan (Radius Default 300m)</option>
                <option value="MEDIUM">Senjata Sedang (Radius Default 1km)</option>
                <option value="HEAVY">Senjata Berat (Radius Default 2.5km)</option>
                <option value="NONE">Tanpa Senjata</option>
              </select>

              <input type="number" value={spawnWeaponRange} onChange={e => setSpawnWeaponRange(e.target.value)} placeholder="Radius Khusus (m) (Kosong=Default)" style={{ padding: '4px', background: '#222', color: 'white', border: '1px solid #444', borderRadius: '4px', fontSize: '0.8rem' }} />

              <input type="text" value={spawnStrength} onChange={e => setSpawnStrength(e.target.value)} placeholder="Kekuatan (Cth: 10 Personel)" style={{ padding: '4px', background: '#222', color: 'white', border: '1px solid #444', borderRadius: '4px', fontSize: '0.8rem' }} />
              
              <button 
                onClick={() => setIsPlacingNewUnit(true)}
                style={{
                  marginTop: '5px',
                  padding: '8px',
                  background: isPlacingNewUnit ? '#eab308' : '#3b82f6',
                  color: 'white',
                  border: 'none',
                  cursor: 'pointer',
                  borderRadius: '4px',
                  fontWeight: 'bold',
                  boxShadow: '0 4px 6px rgba(0,0,0,0.3)'
                }}
              >
                {isPlacingNewUnit ? 'KLIK LOKASI DI PETA...' : 'LETAKKAN PASUKAN'}
              </button>

              {isPlacingNewUnit && (
                <div style={{ color: '#eab308', fontSize: '0.85rem', marginTop: '5px', textAlign: 'center', fontWeight: 'bold' }}>
                  Arahkan kursor ke area peta lalu klik kiri.
                </div>
              )}
            </div>
          ) : scenarioMode ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                <strong style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>BUAT PROYEK BARU</strong>
                <button 
                  onClick={resetScenario}
                  style={{ padding: '8px', background: '#22c55e', color: 'black', border: 'none', cursor: 'pointer', borderRadius: '4px', fontWeight: 'bold' }}
                >
                  + MULAI PROYEK BARU
                </button>
              </div>

              <div style={{ borderTop: '1px solid #444', paddingTop: '15px', display: 'flex', flexDirection: 'column', gap: '5px' }}>
                <strong style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>LANJUTKAN PROYEK</strong>
                {scenarios.length > 0 ? (
                  <>
                    <select 
                      value={selectedScenario} 
                      onChange={e => setSelectedScenario(e.target.value)} 
                      style={{ padding: '8px', background: '#222', color: 'white', border: '1px solid #444', borderRadius: '4px', fontSize: '0.85rem' }}
                    >
                      {scenarios.map(s => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                    <div style={{ display: 'flex', gap: '10px', width: '100%' }}>
                      <button 
                        onClick={loadScenario}
                        style={{ flex: 1, padding: '8px', background: '#eab308', color: 'black', border: 'none', cursor: 'pointer', borderRadius: '4px', fontWeight: 'bold' }}
                      >
                        BUKA
                      </button>
                      <button 
                        onClick={deleteScenario}
                        style={{ flex: 1, padding: '8px', background: '#b91c1c', color: 'white', border: 'none', cursor: 'pointer', borderRadius: '4px', fontWeight: 'bold' }}
                      >
                        HAPUS
                      </button>
                    </div>
                  </>
                ) : (
                  <div style={{ color: '#ef4444', fontSize: '0.85rem' }}>Belum ada proyek yang tersimpan.</div>
                )}
              </div>

              <div style={{ borderTop: '1px solid #444', paddingTop: '15px', display: 'flex', flexDirection: 'column', gap: '5px' }}>
                <strong style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>SIMPAN PROYEK SAAT INI</strong>
                <input 
                  type="text" 
                  value={saveName} 
                  onChange={e => setSaveName(e.target.value)} 
                  placeholder="Nama Proyek (Skenario)" 
                  style={{ padding: '8px', background: '#222', color: 'white', border: '1px solid #444', borderRadius: '4px', fontSize: '0.85rem' }} 
                />
                <button 
                  onClick={saveScenario}
                  style={{ width: '100%', padding: '8px', background: '#3b82f6', color: 'white', border: 'none', cursor: 'pointer', borderRadius: '4px', fontWeight: 'bold' }}
                >
                  SIMPAN
                </button>
                {saveSuccessMsg && (
                  <div style={{ padding: '8px', background: '#22c55e', color: 'black', borderRadius: '4px', fontSize: '0.85rem', fontWeight: 'bold', textAlign: 'center', marginTop: '5px' }}>
                    ✅ {saveSuccessMsg}
                  </div>
                )}
              </div>

              <div style={{ marginTop: '10px', width: '100%' }}>
                <button 
                  onClick={() => setScenarioMode(false)}
                  style={{ width: '100%', padding: '8px', background: '#ef4444', color: 'white', border: 'none', cursor: 'pointer', borderRadius: '4px', fontWeight: 'bold' }}
                >
                  TUTUP MENU
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div style={{ color: gamePhase === 'EXECUTION' ? '#ef4444' : '#3b82f6', fontWeight: 'bold', marginBottom: '10px', fontSize: '0.85rem' }}>
                FASE LATIHAN: {gamePhase === 'EXECUTION' ? 'PELAKSANAAN (COMBAT AKTIF)' : 'PERENCANAAN (FOG OF WAR)'}
              </div>
              <div style={{ color: simulationState === 'PLAY' ? '#22c55e' : simulationState === 'PAUSE' ? '#eab308' : '#ef4444', fontWeight: 'bold', marginBottom: '10px' }}>
                STATUS: {simulationState === 'PLAY' ? 'WAKTU BERJALAN (PLAY)' : simulationState === 'PAUSE' ? 'WAKTU DIJEDA (PAUSE)' : 'WAKTU BERHENTI (STOP)'}
              </div>

              {gamePhase === 'PLANNING' && (
                <div style={{ padding: '10px', background: '#222', borderRadius: '4px', border: '1px solid #444', marginBottom: '10px' }}>
                  <strong style={{ fontSize: '0.8rem', color: '#fbbf24' }}>WAKTU AWAL SKENARIO</strong>
                  <div style={{ display: 'flex', gap: '5px', marginTop: '5px' }}>
                    <DateTimePicker 
                      value={simulationTime}
                      onChange={(newTime) => {
                        if (socket) {
                          socket.emit('setInitialScenarioTime', { time: newTime });
                        }
                      }}
                      style={{ flex: 1, background: '#333', color: 'white', border: '1px solid #555', borderRadius: '4px', padding: '6px', fontSize: '0.85rem' }}
                    />
                  </div>
                </div>
              )}
              
              <div style={{ padding: '10px', background: '#222', borderRadius: '4px', border: '1px solid #444' }}>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>UNIT TERPILIH:</div>
                {editingUnitId === selectedUnitId && selectedUnitId ? (
                  <div style={{ display: 'flex', gap: '5px', marginTop: '3px' }}>
                    <input 
                      type="text" 
                      value={editingUnitName} 
                      onChange={(e) => setEditingUnitName(e.target.value)}
                      style={{ flex: 1, padding: '4px', background: '#333', color: 'white', border: '1px solid #555', borderRadius: '4px', fontSize: '0.9rem' }}
                    />
                    <button 
                      onClick={() => {
                        socket?.emit('updateUnitName', { unitId: selectedUnitId, name: editingUnitName });
                        setEditingUnitId(null);
                      }}
                      style={{ background: '#22c55e', color: 'black', border: 'none', borderRadius: '4px', padding: '0 8px', fontWeight: 'bold', cursor: 'pointer' }}
                    >
                      SIMPAN
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{ color: selectedUnitId ? 'white' : 'var(--text-muted)', fontWeight: 'bold', fontSize: '1.1rem' }}>
                      {selectedUnitId ? units[selectedUnitId]?.name : 'BELUM ADA'}
                    </div>
                    {selectedUnitId && (
                      <button 
                        onClick={() => { setEditingUnitId(selectedUnitId); setEditingUnitName(units[selectedUnitId]?.name || ''); }}
                        style={{ background: 'transparent', color: '#3b82f6', border: 'none', cursor: 'pointer', padding: 0 }}
                        title="Edit Nama"
                      >
                        ✎
                      </button>
                    )}
                  </div>
                )}
                {selectedUnitId && units[selectedUnitId]?.strength && (
                  <div style={{ color: '#fbbf24', fontSize: '0.9rem', marginTop: '4px' }}>
                    Kekuatan: {units[selectedUnitId].strength}
                  </div>
                )}
                {selectedUnitId && units[selectedUnitId]?.weapon && (
                  <div style={{ color: '#ef4444', fontSize: '0.85rem', marginTop: '2px' }}>
                    Senjata: {units[selectedUnitId].weapon === 'LIGHT' ? 'Senjata Ringan (300m)' : units[selectedUnitId].weapon === 'MEDIUM' ? 'Senjata Sedang (1km)' : units[selectedUnitId].weapon === 'HEAVY' ? 'Senjata Berat (2.5km)' : 'Tidak Ada'}
                  </div>
                )}
                {selectedUnitId && units[selectedUnitId]?.hp !== undefined && units[selectedUnitId]?.maxHp !== undefined && (
                  <div style={{ marginTop: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: '2px' }}>
                      <span>NYAWA (HP)</span>
                      <span>{Math.floor(units[selectedUnitId].hp!)} / {units[selectedUnitId].maxHp}</span>
                    </div>
                    <div style={{ width: '100%', height: '8px', background: 'red', borderRadius: '4px', overflow: 'hidden' }}>
                      <div style={{ width: `${Math.max(0, (units[selectedUnitId].hp! / units[selectedUnitId].maxHp!) * 100)}%`, height: '100%', background: '#22c55e', transition: 'width 0.3s' }} />
                    </div>
                  </div>
                )}
              </div>
              
              <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: '15px', lineHeight: '1.4' }}>
                <strong>Cara Memplot Rute Pasukan:</strong><br/>
                1. Klik salah satu unit di peta (hingga bersinar).<br/>
                2. Klik berulang di atas peta kosong untuk menggambar titik-titik jalur pergerakan.<br/>
                3. Tentukan Waktu Keberangkatan.<br/>
                4. Tekan <strong>SIMPAN RUTE</strong>.
              </div>

              {draftWaypoints.length === 0 && Object.values(units).some(u => (u.waypoints && u.waypoints.length > 0) || (u.routeQueue && u.routeQueue.length > 0)) && (
                <div style={{ marginTop: '15px', borderTop: '1px solid #444', paddingTop: '15px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <strong style={{ fontSize: '0.85rem', color: '#3b82f6' }}>DAFTAR RUTE AKTIF</strong>
                  <div style={{ maxHeight: '200px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    {Object.values(units).filter(u => (u.waypoints && u.waypoints.length > 0) || (u.routeQueue && u.routeQueue.length > 0)).map(unit => (
                      <div key={`rute-${unit.id}`} style={{ background: 'rgba(0,0,0,0.4)', padding: '8px', borderRadius: '4px', borderLeft: `3px solid ${unit.force === 'BLUE' ? '#3b82f6' : '#ef4444'}` }}>
                        <div style={{ fontWeight: 'bold', fontSize: '0.85rem', color: 'white' }}>{unit.name}</div>
                        {unit.waypoints && unit.waypoints.length > 0 && (
                          <div style={{ marginTop: '4px', paddingLeft: '8px', borderLeft: '2px solid #555' }}>
                            <div style={{ fontSize: '0.75rem', color: '#fbbf24' }}>
                              Segmen 1: {unit.departureTime ? (
                                <>
                                  {new Date(unit.departureTime).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })} 
                                  {' - '} 
                                  {new Date(unit.departureTime).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                                </>
                              ) : 'Langsung'}
                              {unit.arrivalTime && (
                                <span style={{ color: '#60a5fa', marginLeft: '5px' }}>
                                  ➔ Tiba: {new Date(unit.arrivalTime).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '0.7rem', color: '#aaa' }}>{unit.waypoints.length} Waypoint</div>
                          </div>
                        )}
                        {unit.routeQueue && unit.routeQueue.length > 0 && unit.routeQueue.map((rq, idx) => (
                          <div key={idx} style={{ marginTop: '4px', paddingLeft: '8px', borderLeft: '2px solid #555' }}>
                            <div style={{ fontSize: '0.75rem', color: '#fbbf24' }}>
                              Segmen {idx + 2}: {rq.departureTime ? (
                                <>
                                  {new Date(rq.departureTime).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })} 
                                  {' - '} 
                                  {new Date(rq.departureTime).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                                </>
                              ) : 'Langsung'}
                              {rq.arrivalTime && (
                                <span style={{ color: '#60a5fa', marginLeft: '5px' }}>
                                  ➔ Tiba: {new Date(rq.arrivalTime).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '0.7rem', color: '#aaa' }}>{rq.waypoints.length} Waypoint</div>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              
              {(draftWaypoints.length > 0 || selectedUnitId) && (
                <div style={{ marginTop: '15px', display: 'flex', gap: '10px', flexDirection: 'column', background: 'rgba(0,0,0,0.5)', padding: '10px', borderRadius: '8px', border: '1px solid #3b82f6' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <label style={{ fontSize: '0.8rem', color: '#10b981', fontWeight: 'bold' }}>Nama Rute (Opsional):</label>
                    <input 
                      type="text"
                      value={draftRouteName}
                      onChange={(e) => setDraftRouteName(e.target.value)}
                      placeholder="Contoh: Menuju Alpha Base"
                      style={{ background: '#222', color: 'white', border: '1px solid #555', borderRadius: '4px', padding: '6px', fontSize: '0.85rem' }}
                    />
                  </div>
                  
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <label style={{ fontSize: '0.8rem', color: '#fbbf24', fontWeight: 'bold' }}>Waktu Keberangkatan:</label>
                    <DateTimePicker 
                      value={draftDepartureTime || simulationTime}
                      onChange={(newTime) => {
                        setDraftDepartureTime(newTime);
                      }}
                      style={{ background: '#222', color: 'white', border: '1px solid #555', borderRadius: '4px', padding: '6px', fontSize: '0.85rem' }}
                    />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label style={{ fontSize: '0.8rem', color: '#60a5fa', fontWeight: 'bold' }}>Waktu Tiba (Opsional):</label>
                      {draftArrivalTime && (
                        <button 
                          onClick={() => setDraftArrivalTime(null)}
                          style={{ fontSize: '0.65rem', background: 'transparent', color: '#ef4444', border: 'none', cursor: 'pointer', padding: 0 }}
                        >
                          Hapus Target Tiba
                        </button>
                      )}
                    </div>
                    <DateTimePicker 
                      value={draftArrivalTime || (draftDepartureTime || simulationTime) + 3600000} // Default +1 hour if undefined
                      onChange={(newTime) => {
                        setDraftArrivalTime(newTime);
                      }}
                      style={{ background: draftArrivalTime ? '#222' : '#333', color: draftArrivalTime ? '#60a5fa' : '#888', border: '1px solid #555', borderRadius: '4px', padding: '6px', fontSize: '0.85rem' }}
                    />
                    {!draftArrivalTime && (
                       <div style={{ fontSize: '0.7rem', color: '#aaa', fontStyle: 'italic' }}>
                         *Pilih untuk menghitung kecepatan secara otomatis
                       </div>
                    )}
                    {selectedUnitId && units[selectedUnitId] && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px', fontSize: '0.8rem', color: '#ddd' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                          <input 
                            type="checkbox" 
                            checked={draftHideAtStart} 
                            onChange={(e) => setDraftHideAtStart(e.target.checked)} 
                          />
                          Hilang Sebelum Berangkat
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                          <input 
                            type="checkbox" 
                            checked={draftHideAtEnd} 
                            onChange={(e) => setDraftHideAtEnd(e.target.checked)} 
                          />
                          Hilang Setelah Tiba
                        </label>
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: '5px' }}>
                    {!isAppendingRoute && (
                      <button 
                        onClick={executeMovement}
                        style={{ flex: 1, background: '#22c55e', color: 'white', border: 'none', padding: '12px', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '1rem', marginTop: '5px' }}
                        title={draftWaypoints.length > 0 ? "Simpan sebagai rute utama (menimpa rute lama jika ada)" : "Simpan pengaturan waktu untuk pasukan ini"}
                      >
                        {draftWaypoints.length > 0 ? 'SIMPAN RUTE' : 'SIMPAN PENGATURAN'}
                      </button>
                    )}
                    {((units[selectedUnitId!]?.waypoints?.length || units[selectedUnitId!]?.routeQueue?.length) && isAppendingRoute) ? (
                      <button 
                        onClick={executeMovementAppend}
                        style={{ flex: 1, background: '#3b82f6', color: 'white', border: 'none', padding: '12px', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.9rem', marginTop: '5px' }}
                        title="Tambahkan rute ini ke jadwal setelah rute sebelumnya selesai"
                      >
                        SIMPAN RUTE LANJUTAN
                      </button>
                    ) : null}
                    {((units[selectedUnitId!]?.waypoints?.length || units[selectedUnitId!]?.routeQueue?.length) && !isAppendingRoute) ? (
                      <button 
                        onClick={executeMovementAppend}
                        style={{ flex: 1, background: '#3b82f6', color: 'white', border: 'none', padding: '12px', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.9rem', marginTop: '5px' }}
                        title="Tambahkan rute ini ke jadwal setelah rute sebelumnya selesai"
                      >
                        + RUTE LANJUTAN
                      </button>
                    ) : null}
                  </div>
                  <button 
                    onClick={undoLastWaypoint}
                    style={{ background: 'transparent', color: '#eab308', border: '1px solid #eab308', padding: '8px', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
                  >
                    HAPUS TITIK TERAKHIR
                  </button>
                  <button 
                    onClick={clearWaypoints}
                    style={{ background: 'transparent', color: '#ef4444', border: '1px solid #ef4444', padding: '8px', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
                  >
                    BATALKAN RUTE
                  </button>
                </div>
              )}
            </div>
          )}
        </div>,
        leftPortalTarget
      ) : null}
    </div>
  );
}
