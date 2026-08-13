import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import * as fs from 'fs';
import * as path from 'path';

export interface UnitState {
  id: string;
  name: string;
  force: 'BLUE' | 'RED';
  echelon: 'SQUAD' | 'PLATOON' | 'COMPANY' | 'BATTALION' | 'BRIGADE' | 'VEHICLE';
  type: 'INFANTRY' | 'CAVALRY' | 'ARTILLERY' | 'AIR_DEFENSE' | 'ENGINEER' | 'MILITARY_POLICE' | 'LOGISTICS' | 'MEDICAL' | 'SIGNAL' | 'ORDNANCE' | 'TOPOGRAPHY' | 'FINANCE' | 'ADJUTANT' | 'LEGAL' | 'INTELLIGENCE' | 'AVIATION';
  strength?: string;
  lat: number;
  lng: number;
  status: string; // 'IDLE' | 'MOVING' | 'DESTROYED' | 'HIDDEN'
  waypoints: { lat: number, lng: number }[];
  hp: number;
  maxHp: number;
  weapon: 'LIGHT' | 'MEDIUM' | 'HEAVY' | 'NONE' | 'RIFLE' | 'CANNON' | string;
  weaponRange?: number; // Custom weapon range in meters
  owner?: string;
  departureTime?: number; // Unix timestamp in ms
  arrivalTime?: number; // Unix timestamp in ms
  calculatedSpeed?: number; // degrees per ms
  originLat?: number;
  originLng?: number;
  currentWaypointIndex?: number;
  routeName?: string;
  routeQueue?: { waypoints: { lat: number, lng: number }[], departureTime: number, arrivalTime?: number, calculatedSpeed?: number, originLat?: number, originLng?: number, routeName?: string, hideAtStart?: boolean, hideAtEnd?: boolean }[];
  hideAtStart?: boolean;
  hideAtEnd?: boolean;
}

// Weapon Definitions
const WEAPONS = {
  'LIGHT': { rangeMeters: 300, damagePerTick: 5 },
  'MEDIUM': { rangeMeters: 1000, damagePerTick: 15 },
  'HEAVY': { rangeMeters: 2500, damagePerTick: 30 },
  'RIFLE': { rangeMeters: 300, damagePerTick: 5 },
  'CANNON': { rangeMeters: 1500, damagePerTick: 20 },
  'NONE': { rangeMeters: 0, damagePerTick: 0 }
};

// Haversine formula to calculate distance in meters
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

// Format penyimpana file: { username: { scenarioName: { units: ... } } }
interface ScenariosDB {
  [username: string]: {
    [scenarioName: string]: {
      units: Record<string, UnitState>;
      updatedAt: string;
    }
  }
}

// Global Active Room State
let activeRoom = {
  isActive: false,
  code: '',
  password: ''
};

interface RoomUser {
  socketId: string;
  username: string;
  role: string;
}
let roomUsers: RoomUser[] = [];

@WebSocketGateway({
  cors: {
    origin: '*',
  },
})
export class GameGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly dbPath = path.join(process.cwd(), 'data');
  private readonly scenariosFilePath = path.join(this.dbPath, 'scenarios.json');

  private gamePhase: 'PLANNING' | 'EXECUTION' = 'PLANNING';
  private simulationState: 'PLAY' | 'PAUSE' | 'STOP' = 'PAUSE';
  private simulationSpeed: number = 1;
  private autoEngage: boolean = true;
  private initialScenarioTime: number = Date.now(); // Base time of the scenario
  private simulationTime: number = this.initialScenarioTime; // Global simulation clock
  private unitsSnapshot: Record<string, UnitState> | null = null;
  private timeSnapshot: number | null = null;
  private connectedClients: number = 0;

  // Skenario Gedung Sate Prototype
  private units: Record<string, UnitState> = {
    'red-hq': { 
      id: 'red-hq', name: 'Yonif Merah (Pertahanan)', force: 'RED', echelon: 'BATTALION', type: 'INFANTRY', 
      lat: -6.9025, lng: 107.6187, status: 'IDLE', waypoints: [], hp: 100, maxHp: 100, weapon: 'RIFLE' 
    },
    'blue-1': { 
      id: 'blue-1', name: 'Yonif Biru 1 (Penyerang)', force: 'BLUE', echelon: 'BATTALION', type: 'INFANTRY', 
      lat: -6.8900, lng: 107.6000, status: 'IDLE', waypoints: [], hp: 100, maxHp: 100, weapon: 'RIFLE'
    },
    'blue-2': { 
      id: 'blue-2', name: 'Yonkav Biru 1 (Bantuan)', force: 'BLUE', echelon: 'BATTALION', type: 'CAVALRY', 
      lat: -6.9150, lng: 107.6050, status: 'IDLE', waypoints: [], hp: 100, maxHp: 100, weapon: 'CANNON'
    },
  };

  constructor() {
    this.initDatabase();

    // Timer loop for simulating movement
    setInterval(() => {
      let stateChanged = false;
      const allUnits = Object.values(this.units);

      // --- Movement Phase (Hanya di Fase PELAKSANAAN dan State PLAY) ---
      if (this.gamePhase === 'EXECUTION' && this.simulationState === 'PLAY') {
        // Increment global simulation clock
        this.simulationTime += 100 * this.simulationSpeed;

        allUnits.forEach(unit => {
          if (unit.status === 'DESTROYED') return; // Destroyed units cannot move

        if (unit.waypoints && unit.waypoints.length > 0 && (unit.status === 'MOVING' || unit.status === 'WAITING' || unit.status === 'HIDDEN')) {
          // Check schedule
          const departureTime = unit.departureTime || 0;
          if (this.simulationTime < departureTime) {
            unit.status = unit.hideAtStart ? 'HIDDEN' : 'WAITING';
            return; // Not yet time to depart
          }
          unit.status = 'MOVING';

          const currentIndex = unit.currentWaypointIndex || 0;
          if (currentIndex < unit.waypoints.length) {
            const target = unit.waypoints[currentIndex];
            const distLat = target.lat - unit.lat;
            const distLng = target.lng - unit.lng;
            const distance = Math.sqrt(distLat * distLat + distLng * distLng);
            
            // Speed: roughly 0.0001 degrees per tick (multiplied by simulationSpeed)
            const baseSpeed = unit.calculatedSpeed 
              ? unit.calculatedSpeed * (100 * this.simulationSpeed) 
              : 0.0001 * this.simulationSpeed;
            const speed = baseSpeed;
            
            if (distance < speed) {
              // Reached waypoint
              unit.lat = target.lat;
              unit.lng = target.lng;
              unit.currentWaypointIndex = currentIndex + 1; // Move to next waypoint
              
              if (unit.currentWaypointIndex >= unit.waypoints.length) {
                if (unit.routeQueue && unit.routeQueue.length > 0) {
                  const nextRoute = unit.routeQueue.shift()!;
                  unit.waypoints = nextRoute.waypoints;
                  unit.departureTime = nextRoute.departureTime;
                  unit.arrivalTime = nextRoute.arrivalTime;
                  unit.calculatedSpeed = nextRoute.calculatedSpeed;
                  unit.originLat = nextRoute.originLat || unit.lat;
                  unit.originLng = nextRoute.originLng || unit.lng;
                  unit.currentWaypointIndex = 0;
                  unit.routeName = nextRoute.routeName;
                  unit.hideAtStart = nextRoute.hideAtStart;
                  unit.hideAtEnd = nextRoute.hideAtEnd;
                  unit.status = unit.hideAtStart ? 'HIDDEN' : 'WAITING'; // Will be evaluated next tick
                } else {
                  unit.waypoints = [];
                  unit.currentWaypointIndex = undefined;
                  unit.departureTime = undefined;
                  unit.status = unit.hideAtEnd ? 'HIDDEN' : 'IDLE';
                  unit.calculatedSpeed = undefined;
                  unit.arrivalTime = undefined;
                  unit.routeName = undefined;
                }
              }
            } else {
              // Move towards waypoint
              unit.lat += (distLat / distance) * speed;
              unit.lng += (distLng / distance) * speed;
            }
          }
          stateChanged = true;
        }
      });
    }

      // --- Combat Phase ---
      let currentCombatEvents: { attackerId: string, targetId: string }[] = [];
      if (this.gamePhase === 'EXECUTION' && this.simulationState === 'PLAY' && this.autoEngage) {
        allUnits.forEach(attacker => {
          if (attacker.status === 'DESTROYED' || !attacker.weapon || attacker.weapon === 'NONE') return;

          const weaponStats = WEAPONS[attacker.weapon];
          const currentRange = attacker.weaponRange !== undefined ? attacker.weaponRange : weaponStats.rangeMeters;
          
          // Find closest target
          let closestTarget: any = null;
          let minDistance = Infinity;

          allUnits.forEach(target => {
            if (attacker.force !== target.force && target.status !== 'DESTROYED') {
              const distanceMeters = getDistanceInMeters(attacker.lat, attacker.lng, target.lat, target.lng);
              if (distanceMeters <= currentRange && distanceMeters < minDistance) {
                closestTarget = target;
                minDistance = distanceMeters;
              }
            }
          });

          if (closestTarget) {
            // Target in range, apply damage
            closestTarget.hp -= (weaponStats.damagePerTick * this.simulationSpeed);
            currentCombatEvents.push({ attackerId: attacker.id, targetId: closestTarget.id });
            if (closestTarget.hp <= 0) {
              closestTarget.hp = 0;
              closestTarget.status = 'DESTROYED';
              closestTarget.waypoints = []; // Stop moving when destroyed
              console.log(`${closestTarget.name} destroyed by ${attacker.name}!`);
            }
            stateChanged = true;
          }
        });
      }

      if (stateChanged) {
        // Broadcast the entire state frequently for smooth animation (or broadcast updates)
        this.server.emit('syncState', Object.values(this.units));
      }
      
      if (currentCombatEvents.length > 0) {
        this.server.emit('combatEvents', currentCombatEvents);
      }
      
      // Always broadcast time if playing
      if (this.simulationState === 'PLAY') {
        this.server.emit('syncTime', this.simulationTime);
      }
    }, 100); // 100ms tick for smooth simulation (combat damage applies per tick, so it's 10x per second. Might need adjustment if too fast, but we'll use damagePerTick scaling)
  }

  private initDatabase() {
    if (!fs.existsSync(this.dbPath)) {
      fs.mkdirSync(this.dbPath, { recursive: true });
    }
    if (!fs.existsSync(this.scenariosFilePath)) {
      fs.writeFileSync(this.scenariosFilePath, JSON.stringify({}), 'utf-8');
    }
  }

  private getScenariosDB(): ScenariosDB {
    try {
      const data = fs.readFileSync(this.scenariosFilePath, 'utf-8');
      return JSON.parse(data) as ScenariosDB;
    } catch (error) {
      console.error('Error reading scenarios db', error);
      return {};
    }
  }

  private saveScenariosDB(db: ScenariosDB) {
    try {
      fs.writeFileSync(this.scenariosFilePath, JSON.stringify(db, null, 2), 'utf-8');
    } catch (error) {
      console.error('Error saving scenarios db', error);
    }
  }

  handleConnection(client: Socket) {
    this.connectedClients++;
    this.server.emit('connectionsUpdated', this.connectedClients);
    client.emit('roomStatus', { isActive: activeRoom.isActive });
    client.emit('roomUsersUpdated', roomUsers);
    
    // Send current game state so a refreshed client doesn't see an empty map
    client.emit('syncState', Object.values(this.units));
    client.emit('syncTime', this.simulationTime);
    client.emit('phaseUpdated', this.gamePhase);
    client.emit('timeControlUpdated', { state: this.simulationState, speed: this.simulationSpeed, autoEngage: this.autoEngage });
  }

  handleDisconnect(client: Socket) {
    this.connectedClients--;
    this.server.emit('connectionsUpdated', this.connectedClients);
    
    // Remove user from room
    roomUsers = roomUsers.filter(u => u.socketId !== client.id);
    this.server.emit('roomUsersUpdated', roomUsers);
    
    console.log(`Client disconnected: ${client.id}`);
  }

  private calculateTotalRouteDistance(startLat: number, startLng: number, waypoints: {lat: number, lng: number}[]): number {
    let total = 0;
    let currLat = startLat;
    let currLng = startLng;
    for (const wp of waypoints) {
      const dLat = wp.lat - currLat;
      const dLng = wp.lng - currLng;
      total += Math.sqrt(dLat * dLat + dLng * dLng);
      currLat = wp.lat;
      currLng = wp.lng;
    }
    return total;
  }



  @SubscribeMessage('moveUnit')
  handleMoveUnit(client: Socket, payload: { unitId: string; waypoints: { lat: number; lng: number }[]; departureTime?: number; arrivalTime?: number; routeName?: string; append?: boolean; hideAtStart?: boolean; hideAtEnd?: boolean }) {
    console.log(`Move unit request:`, payload);
    const unit = this.units[payload.unitId];
    if (unit) {
      let calculatedSpeed: number | undefined = undefined;
      
      if (payload.append) {
        if (!unit.routeQueue) unit.routeQueue = [];
        
        // If the unit has no active waypoints, just set it directly
        if (!unit.waypoints || unit.waypoints.length === 0) {
          unit.waypoints = payload.waypoints;
          unit.currentWaypointIndex = 0;
          unit.originLat = unit.lat;
          unit.originLng = unit.lng;
          unit.routeName = payload.routeName;
          unit.hideAtStart = payload.hideAtStart;
          unit.hideAtEnd = payload.hideAtEnd;
          if (payload.departureTime !== undefined) unit.departureTime = payload.departureTime;
          if (payload.arrivalTime !== undefined) {
             unit.arrivalTime = payload.arrivalTime;
             const dist = this.calculateTotalRouteDistance(unit.lat, unit.lng, unit.waypoints);
             const timeMs = payload.arrivalTime - (payload.departureTime || this.simulationTime);
             if (timeMs > 0) calculatedSpeed = dist / timeMs;
             unit.calculatedSpeed = calculatedSpeed;
          } else {
             unit.arrivalTime = undefined;
             unit.calculatedSpeed = undefined;
          }
          unit.status = 'WAITING';
        } else {
          // Calculate start pos for this appended route (last waypoint of previous segment)
          const lastQueue = unit.routeQueue.length > 0 ? unit.routeQueue[unit.routeQueue.length - 1] : { waypoints: unit.waypoints };
          const lastWp = lastQueue.waypoints[lastQueue.waypoints.length - 1] || { lat: unit.lat, lng: unit.lng };
          
          if (payload.arrivalTime !== undefined) {
             const dist = this.calculateTotalRouteDistance(lastWp.lat, lastWp.lng, payload.waypoints);
             const timeMs = payload.arrivalTime - (payload.departureTime || 0);
             if (timeMs > 0) calculatedSpeed = dist / timeMs;
          }
          
          // Append to queue
          const appended = {
            waypoints: payload.waypoints,
            departureTime: payload.departureTime || 0,
            arrivalTime: payload.arrivalTime,
            calculatedSpeed: calculatedSpeed,
            originLat: lastWp.lat,
            originLng: lastWp.lng,
            routeName: payload.routeName,
            hideAtStart: payload.hideAtStart,
            hideAtEnd: payload.hideAtEnd
          };
          unit.routeQueue.push(appended);
                    // Sync append to snapshot without breaking current state
            if (this.unitsSnapshot && this.unitsSnapshot[unit.id]) {
              if (!this.unitsSnapshot[unit.id].routeQueue) this.unitsSnapshot[unit.id].routeQueue = [];
              this.unitsSnapshot[unit.id].routeQueue!.push(JSON.parse(JSON.stringify(appended)));
            }
        }
      } else {
        // Overwrite
        unit.waypoints = payload.waypoints;
        unit.currentWaypointIndex = 0;
        unit.originLat = unit.lat;
        unit.originLng = unit.lng;
        unit.routeName = payload.routeName;
        unit.hideAtStart = payload.hideAtStart;
        unit.hideAtEnd = payload.hideAtEnd;
        unit.routeQueue = [];
        unit.status = 'WAITING'; // evaluate on next tick
        if (payload.departureTime !== undefined) unit.departureTime = payload.departureTime;
        if (payload.arrivalTime !== undefined) {
             unit.arrivalTime = payload.arrivalTime;
             const dist = this.calculateTotalRouteDistance(unit.lat, unit.lng, unit.waypoints);
             const timeMs = payload.arrivalTime - (payload.departureTime || this.simulationTime);
             if (timeMs > 0) calculatedSpeed = dist / timeMs;
             unit.calculatedSpeed = calculatedSpeed;
        } else {
             unit.arrivalTime = undefined;
             unit.calculatedSpeed = undefined;
        }
        
        // If overwrite is called, update snapshot to match
        if (this.unitsSnapshot && this.unitsSnapshot[unit.id]) {
            const snap = this.unitsSnapshot[unit.id];
            snap.waypoints = JSON.parse(JSON.stringify(unit.waypoints));
            snap.routeQueue = [];
            snap.originLat = unit.originLat;
            snap.originLng = unit.originLng;
            snap.routeName = unit.routeName;
            snap.hideAtStart = unit.hideAtStart;
            snap.hideAtEnd = unit.hideAtEnd;
            snap.departureTime = unit.departureTime;
            snap.arrivalTime = unit.arrivalTime;
            snap.calculatedSpeed = unit.calculatedSpeed;
            snap.lat = unit.lat; // Update snap starting pos to the new overwritten start pos
            snap.lng = unit.lng;
        }
      }
      
      this.server.emit('unitUpdated', unit);
    }
  }

  @SubscribeMessage('updateUnitPosition')
  handleUpdateUnitPosition(client: Socket, payload: { unitId: string; lat: number; lng: number }) {
    console.log(`Update unit position request:`, payload);
    const unit = this.units[payload.unitId];
    if (unit) {
      unit.lat = payload.lat;
      unit.lng = payload.lng;
      // Also broadcast the update
      this.server.emit('unitUpdated', unit);
    }
  }

  @SubscribeMessage('updateUnitName')
  handleUpdateUnitName(client: Socket, payload: { unitId: string; name: string }) {
    console.log(`Update unit name request:`, payload);
    const unit = this.units[payload.unitId];
    if (unit) {
      unit.name = payload.name;
      if (this.unitsSnapshot && this.unitsSnapshot[unit.id]) {
        this.unitsSnapshot[unit.id].name = payload.name;
      }
      this.server.emit('unitUpdated', unit);
    }
  }

  @SubscribeMessage('spawnUnit')
  handleSpawnUnit(client: Socket, payload: UnitState) {
    console.log(`Spawn unit request:`, payload);
    const isTank = payload.type === 'CAVALRY' || payload.echelon === 'VEHICLE';
    const defaultHp = isTank ? 500 : 100;
    
    const newUnit = {
      ...payload,
      waypoints: payload.waypoints || [],
      status: payload.status || 'IDLE',
      hp: payload.hp || defaultHp,
      maxHp: payload.maxHp || defaultHp,
      weapon: payload.weapon || 'RIFLE',
      owner: payload.owner
    };
    
    // Add to in-memory state
    this.units[payload.id] = newUnit;
    
    // If simulation is running, also add to snapshot so it doesn't disappear on restart/save
    if (this.unitsSnapshot) {
      this.unitsSnapshot[payload.id] = JSON.parse(JSON.stringify(newUnit));
    }
    
    // Broadcast updated state to all clients
    this.server.emit('syncState', Object.values(this.units));
  }

  @SubscribeMessage('chatMessage')
  handleChatMessage(client: Socket, payload: { sender: string; message: string; role: string }) {
    // Broadcast chat message
    this.server.emit('chatReceived', { ...payload, timestamp: new Date().toISOString() });
  }

  @SubscribeMessage('setPhase')
  handleSetPhase(client: Socket, payload: { phase: 'PLANNING' | 'EXECUTION' }) {
    console.log(`Setting game phase to: ${payload.phase}`);
    this.gamePhase = payload.phase;
    this.server.emit('phaseUpdated', this.gamePhase);
  }

  @SubscribeMessage('setSimulationControl')
  handleSetSimulationControl(client: Socket, payload: { state: 'PLAY' | 'PAUSE' | 'STOP' | 'RESTART'; speed: number }) {
    console.log(`Simulation control request:`, payload);
    
    if (payload.state === 'PLAY' && this.simulationState !== 'PLAY') {
      if (!this.unitsSnapshot || this.simulationState === 'STOP') {
        this.unitsSnapshot = JSON.parse(JSON.stringify(this.units));
        this.timeSnapshot = this.simulationTime;
      }
    }

    if (payload.state === 'RESTART') {
      if (this.unitsSnapshot) {
        this.units = JSON.parse(JSON.stringify(this.unitsSnapshot));
        this.simulationTime = this.timeSnapshot || Date.now();
        this.simulationState = 'PAUSE';
        this.server.emit('syncState', Object.values(this.units));
        this.server.emit('syncTime', this.simulationTime);
        this.server.emit('timeControlUpdated', { state: this.simulationState, speed: this.simulationSpeed, autoEngage: this.autoEngage });
      }
      return;
    }

    // If stopping, reset all movement status
    if (payload.state === 'STOP') {
      this.unitsSnapshot = null;
      Object.values(this.units).forEach(unit => {
        if (unit.waypoints && unit.waypoints.length > 0) {
          unit.waypoints = [];
          unit.status = 'IDLE';
          this.server.emit('unitUpdated', unit);
        }
      });
      // Reset simulation time to initial scenario time
      this.simulationTime = this.initialScenarioTime;
      this.server.emit('syncTime', this.simulationTime);
    }
    
    this.simulationState = payload.state;
    this.simulationSpeed = payload.speed;
    this.server.emit('timeControlUpdated', { state: this.simulationState, speed: this.simulationSpeed, autoEngage: this.autoEngage });
  }

  @SubscribeMessage('setAutoEngage')
  handleSetAutoEngage(client: Socket, payload: { enabled: boolean }) {
    console.log(`Auto Engage set to:`, payload.enabled);
    this.autoEngage = payload.enabled;
    this.server.emit('timeControlUpdated', { state: this.simulationState, speed: this.simulationSpeed, autoEngage: this.autoEngage });
  }

  @SubscribeMessage('setCustomSimulationTime')
  handleSetCustomSimulationTime(client: Socket, payload: { time: number }) {
    console.log(`Set custom simulation time:`, payload);
    this.simulationTime = payload.time;
    this.initialScenarioTime = payload.time; // Update base time if manually overridden
    this.server.emit('syncTime', this.simulationTime);
  }

  @SubscribeMessage('setInitialScenarioTime')
  handleSetInitialScenarioTime(client: Socket, payload: { time: number }) {
    console.log(`Set initial scenario time:`, payload);
    this.initialScenarioTime = payload.time;
    // Only update simulationTime if we are in STOP mode or just started
    if (this.simulationState === 'STOP' || this.simulationState === 'PAUSE') {
      this.simulationTime = payload.time;
      this.server.emit('syncTime', this.simulationTime);
    }
  }

  @SubscribeMessage('setUnitDepartureTime')
  handleSetUnitDepartureTime(client: Socket, payload: { unitId: string; departureTime: number; segmentIndex?: number }) {
    console.log(`Setting departure time for ${payload.unitId} segment ${payload.segmentIndex || 1}:`, payload.departureTime);
    const unit = this.units[payload.unitId];
    if (unit) {
      if (!payload.segmentIndex || payload.segmentIndex === 1) {
        unit.departureTime = payload.departureTime;
        if (this.unitsSnapshot && this.unitsSnapshot[unit.id]) {
          this.unitsSnapshot[unit.id].departureTime = payload.departureTime;
        }
      } else if (unit.routeQueue && unit.routeQueue[payload.segmentIndex - 2]) {
        unit.routeQueue[payload.segmentIndex - 2].departureTime = payload.departureTime;
        if (this.unitsSnapshot && this.unitsSnapshot[unit.id] && this.unitsSnapshot[unit.id].routeQueue) {
          this.unitsSnapshot[unit.id].routeQueue![payload.segmentIndex - 2].departureTime = payload.departureTime;
        }
      }
      this.server.emit('unitUpdated', unit);
    }
  }

  @SubscribeMessage('setUnitRouteName')
  handleSetUnitRouteName(client: Socket, payload: { unitId: string; routeName: string; segmentIndex: number }) {
    console.log(`Setting route name for ${payload.unitId} segment ${payload.segmentIndex}:`, payload.routeName);
    const unit = this.units[payload.unitId];
    if (unit) {
      if (payload.segmentIndex === 1) {
        unit.routeName = payload.routeName;
        if (this.unitsSnapshot && this.unitsSnapshot[unit.id]) {
          this.unitsSnapshot[unit.id].routeName = payload.routeName;
        }
      } else if (unit.routeQueue && unit.routeQueue[payload.segmentIndex - 2]) {
        unit.routeQueue[payload.segmentIndex - 2].routeName = payload.routeName;
        if (this.unitsSnapshot && this.unitsSnapshot[unit.id] && this.unitsSnapshot[unit.id].routeQueue) {
          this.unitsSnapshot[unit.id].routeQueue![payload.segmentIndex - 2].routeName = payload.routeName;
        }
      }
      this.server.emit('unitUpdated', unit);
    }
  }

  @SubscribeMessage('setUnitVisibilityMode')
  handleSetUnitVisibilityMode(client: Socket, payload: { unitId: string; hideAtStart?: boolean; hideAtEnd?: boolean }) {
    console.log(`Setting visibility mode for ${payload.unitId}: hideAtStart=${payload.hideAtStart}, hideAtEnd=${payload.hideAtEnd}`);
    const unit = this.units[payload.unitId];
    if (unit) {
      if (payload.hideAtStart !== undefined) unit.hideAtStart = payload.hideAtStart;
      if (payload.hideAtEnd !== undefined) unit.hideAtEnd = payload.hideAtEnd;
      if (this.unitsSnapshot && this.unitsSnapshot[unit.id]) {
        if (payload.hideAtStart !== undefined) this.unitsSnapshot[unit.id].hideAtStart = payload.hideAtStart;
        if (payload.hideAtEnd !== undefined) this.unitsSnapshot[unit.id].hideAtEnd = payload.hideAtEnd;
      }
      this.server.emit('unitUpdated', this.units[payload.unitId]);
    }
  }

  @SubscribeMessage('updateUnitRange')
  handleUpdateUnitRange(client: Socket, payload: { unitId: string, range: number }) {
    console.log(`Update unit range request:`, payload);
    const unit = this.units[payload.unitId];
    if (unit) {
      unit.weaponRange = payload.range;
      this.server.emit('unitUpdated', unit);
    }
  }

  @SubscribeMessage('updateUnitWeapon')
  handleUpdateUnitWeapon(client: Socket, payload: { unitId: string, weapon: string, range: number }) {
    console.log(`Update unit weapon request:`, payload);
    const unit = this.units[payload.unitId];
    if (unit) {
      unit.weapon = payload.weapon;
      unit.weaponRange = payload.range;
      this.server.emit('unitUpdated', unit);
    }
  }

  @SubscribeMessage('deleteUnit')
  handleDeleteUnit(client: Socket, payload: { unitId: string }) {
    console.log(`Deleting unit:`, payload.unitId);
    if (this.units[payload.unitId]) {
      delete this.units[payload.unitId];
      if (this.unitsSnapshot && this.unitsSnapshot[payload.unitId]) {
        delete this.unitsSnapshot[payload.unitId];
      }
      // Broadcast full state since a unit was removed
      this.server.emit('syncState', Object.values(this.units));
    }
  }

  // --- Scenario Management ---

  @SubscribeMessage('getScenarios')
  handleGetScenarios(client: Socket, payload: { username: string }) {
    const db = this.getScenariosDB();
    const userScenarios = db[payload.username] || {};
    const scenarioNames = Object.keys(userScenarios);
    client.emit('scenarioList', scenarioNames);
  }

  @SubscribeMessage('saveScenario')
  handleSaveScenario(client: Socket, payload: { username: string; scenarioName: string }) {
    const { username, scenarioName } = payload;
    if (!username || !scenarioName) return;

    const db = this.getScenariosDB();
    if (!db[username]) {
      db[username] = {};
    }
    
    // Save snapshot if it exists (meaning the simulation is running), otherwise save current units
    const stateToSave = this.unitsSnapshot || this.units;
    
    db[username][scenarioName] = {
      units: JSON.parse(JSON.stringify(stateToSave)), // Deep copy state
      updatedAt: new Date().toISOString()
    };
    
    this.saveScenariosDB(db);
    
    // Refresh client's list
    client.emit('scenarioList', Object.keys(db[username]));
    client.emit('scenarioSaved', { success: true, scenarioName });
    console.log(`Scenario '${scenarioName}' saved for user '${username}'`);
  }

  @SubscribeMessage('loadScenario')
  handleLoadScenario(client: Socket, payload: { username: string; scenarioName: string }) {
    const { username, scenarioName } = payload;
    const db = this.getScenariosDB();
    
    if (db[username] && db[username][scenarioName]) {
      this.units = JSON.parse(JSON.stringify(db[username][scenarioName].units));
      this.unitsSnapshot = null;
      console.log(`Scenario '${scenarioName}' loaded by user '${username}'`);
      
      // Stop/Pause scenario on load
      this.simulationState = 'PAUSE';
      this.server.emit('timeControlUpdated', { state: this.simulationState, speed: this.simulationSpeed, autoEngage: this.autoEngage });
      
      // Broadcast to everyone that the scenario has changed
      this.server.emit('syncState', Object.values(this.units));
      client.emit('scenarioLoaded', { success: true, scenarioName });
    }
  }

  @SubscribeMessage('deleteScenario')
  handleDeleteScenario(client: Socket, payload: { username: string; scenarioName: string }) {
    const { username, scenarioName } = payload;
    const db = this.getScenariosDB();
    
    if (db[username] && db[username][scenarioName]) {
      delete db[username][scenarioName];
      this.saveScenariosDB(db);
      console.log(`Scenario '${scenarioName}' deleted by user '${username}'`);
      
      client.emit('scenarioList', Object.keys(db[username]));
      client.emit('scenarioDeleted', { success: true, scenarioName });
    }
  }

  @SubscribeMessage('resetScenario')
  handleResetScenario(client: Socket) {
    console.log(`Scenario reset requested.`);
    // Reset units to empty
    this.units = {};
    this.unitsSnapshot = null;
    this.gamePhase = 'PLANNING';
    this.simulationState = 'PAUSE';
    
    // Broadcast reset state to everyone
    this.server.emit('syncState', []);
    this.server.emit('phaseUpdated', this.gamePhase);
    this.server.emit('timeControlUpdated', { state: this.simulationState, speed: this.simulationSpeed, autoEngage: this.autoEngage });
    
    client.emit('scenarioReset', { success: true });
  }

  // --- Room Management ---
  @SubscribeMessage('getRoomStatus')
  handleGetRoomStatus(client: Socket) {
    client.emit('roomStatus', { isActive: activeRoom.isActive });
    client.emit('roomUsersUpdated', roomUsers);
  }

  @SubscribeMessage('createRoom')
  handleCreateRoom(client: Socket, payload: { code: string, password: string, username: string, role: string }) {
    activeRoom = {
      isActive: true,
      code: payload.code,
      password: payload.password
    };
    
    roomUsers = [{ socketId: client.id, username: payload.username, role: payload.role }];
    
    this.server.emit('roomStatus', { isActive: true });
    this.server.emit('roomUsersUpdated', roomUsers);
    client.join('gameRoom');
    client.emit('joinRoomResult', { success: true });
    
    // Send initial state upon joining
    client.emit('syncState', Object.values(this.units));
    client.emit('syncTime', this.simulationTime);
    client.emit('phaseUpdated', this.gamePhase);
    client.emit('timeControlUpdated', { state: this.simulationState, speed: this.simulationSpeed, autoEngage: this.autoEngage });
  }

  @SubscribeMessage('joinRoom')
  handleJoinRoom(client: Socket, payload: { code: string, password: string, username: string, role: string }) {
    if (activeRoom.isActive && activeRoom.code === payload.code && activeRoom.password === payload.password) {
      
      // Remove previous entry if any
      roomUsers = roomUsers.filter(u => u.socketId !== client.id);
      roomUsers.push({ socketId: client.id, username: payload.username, role: payload.role });
      
      client.join('gameRoom');
      client.emit('joinRoomResult', { success: true });
      this.server.emit('roomUsersUpdated', roomUsers);

      // Send initial state upon joining
      client.emit('syncState', Object.values(this.units));
      client.emit('syncTime', this.simulationTime);
      client.emit('phaseUpdated', this.gamePhase);
      client.emit('timeControlUpdated', { state: this.simulationState, speed: this.simulationSpeed, autoEngage: this.autoEngage });
    } else {
      client.emit('joinRoomResult', { success: false, message: 'Kode atau Password salah, atau Room belum dibuat.' });
    }
  }
}

