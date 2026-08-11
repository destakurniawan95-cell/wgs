const fs = require('fs');
let content = fs.readFileSync('C:/Users/wgsse/OneDrive/Documents/war gaming/apps/frontend/src/components/MapEngine.tsx', 'utf-8');

// 1. Add Room state and Role selection
content = content.replace(
  /const \[deployMode, setDeployMode\] = useState<boolean>\(false\);/,
  `const [deployMode, setDeployMode] = useState<boolean>(false);
  const [drawingMode, setDrawingMode] = useState<boolean>(false);
  const [roomCodeInput, setRoomCodeInput] = useState<string>('');
  const [roomPasswordInput, setRoomPasswordInput] = useState<string>('');
  const [roomErrorMsg, setRoomErrorMsg] = useState<string>('');
  const [roomUsers, setRoomUsers] = useState<{username: string, role: string}[]>([]);
  const [isRoomActive, setIsRoomActive] = useState<boolean>(false);
  const [hasJoinedRoom, setHasJoinedRoom] = useState<boolean>(false);`
);

// 2. Add Portal Target
content = content.replace(
  /const \[leftPortalTarget, setLeftPortalTarget\] = useState<HTMLElement \| null>\(null\);/,
  `const [leftPortalTarget, setLeftPortalTarget] = useState<HTMLElement | null>(null);
  const [roomPortalTarget, setRoomPortalTarget] = useState<HTMLElement | null>(null);`
);
content = content.replace(
  /setLeftPortalTarget\(document.getElementById\('left-panel-controls'\)\);/,
  `setLeftPortalTarget(document.getElementById('left-panel-controls'));
    setRoomPortalTarget(document.getElementById('room-controls-portal'));`
);

// 3. Add Socket Event Listeners
content = content.replace(
  /newSocket\.on\('unitUpdated', \(updatedUnit: UnitState\) => \{/,
  `newSocket.on('roomStatus', (data: { isActive: boolean }) => {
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

    newSocket.on('unitUpdated', (updatedUnit: UnitState) => {`
);

// 4. Update createRoom/joinRoom Payload
content = content.replace(
  /const handleCreateRoom = \(\) => \{[\s\S]*?setHasJoinedRoom\(true\);\s*\};/,
  `const handleCreateRoom = () => {
    if (!roomCodeInput || !roomPasswordInput) return setRoomErrorMsg('Kode dan Password harus diisi');
    socket?.emit('createRoom', { code: roomCodeInput, password: roomPasswordInput, username, role: userRole });
    setHasJoinedRoom(true);
  };`
);
content = content.replace(
  /const handleJoinRoom = \(\) => \{[\s\S]*?\};/,
  `const handleJoinRoom = () => {
    if (!roomCodeInput || !roomPasswordInput) return setRoomErrorMsg('Kode dan Password harus diisi');
    socket?.emit('joinRoom', { code: roomCodeInput, password: roomPasswordInput, username, role: userRole });
  };`
);

// 5. Inject Overlay and Portal
content = content.replace(
  /    <div \s*style=\{\{ width: '100%', height: '100%', position: 'relative' \}\}\s*onContextMenu=\{\(e\) => e\.preventDefault\(\)\}\s*>\s*<Map/,
  `    <div 
      style={{ width: '100%', height: '100%', position: 'relative' }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* ROOM BLOCKING OVERLAY */}
      {!hasJoinedRoom && (
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', zIndex: 9999, display: 'flex', justifyContent: 'center', alignItems: 'center', flexDirection: 'column' }}>
          <div style={{ background: '#222', padding: '30px', borderRadius: '8px', border: '1px solid #444', textAlign: 'center', minWidth: '320px', boxShadow: '0 10px 25px rgba(0,0,0,0.8)' }}>
            <h2 style={{ color: '#fff', marginBottom: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
              {userRole === 'WASDAL' ? 'MENU BUAT ROOM (WASDAL)' : 'BERGABUNG KE ROOM'}
            </h2>
            
            {(!isRoomActive && userRole !== 'WASDAL') ? (
              <div style={{ padding: '20px', background: '#333', borderRadius: '8px', border: '1px solid #555' }}>
                <p style={{ color: '#fbbf24', margin: 0, fontWeight: 'bold' }}>Menunggu WASDAL membuat Room...</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', textAlign: 'left' }}>
                  <label style={{ color: '#aaa', fontSize: '0.75rem', fontWeight: 'bold' }}>KODE ROOM</label>
                  <input type="text" placeholder="Masukkan Kode..." value={roomCodeInput} onChange={e => setRoomCodeInput(e.target.value)} style={{ padding: '12px', background: '#111', color: '#fff', border: '1px solid #555', borderRadius: '4px', fontSize: '1rem', letterSpacing: '2px', textAlign: 'center' }} />
                </div>
                
                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', textAlign: 'left' }}>
                  <label style={{ color: '#aaa', fontSize: '0.75rem', fontWeight: 'bold' }}>PASSWORD</label>
                  <input type="password" placeholder="Masukkan Sandi..." value={roomPasswordInput} onChange={e => setRoomPasswordInput(e.target.value)} style={{ padding: '12px', background: '#111', color: '#fff', border: '1px solid #555', borderRadius: '4px', fontSize: '1rem', textAlign: 'center' }} />
                </div>

                {userRole !== 'WASDAL' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', textAlign: 'left' }}>
                    <label style={{ color: '#aaa', fontSize: '0.75rem', fontWeight: 'bold' }}>PILIH PERAN</label>
                    <select value={userRole === 'BLUE_FORCE' || userRole === 'RED_FORCE' ? userRole : 'BLUE_FORCE'} onChange={e => {
                        window.dispatchEvent(new CustomEvent('updateRole', { detail: e.target.value }));
                    }} style={{ padding: '12px', background: '#111', color: '#fff', border: '1px solid #555', borderRadius: '4px', fontSize: '1rem', textAlign: 'center' }}>
                      <option value="BLUE_FORCE">BLUE FORCE (Kubu Biru)</option>
                      <option value="RED_FORCE">RED FORCE (Kubu Merah)</option>
                    </select>
                  </div>
                )}

                {roomErrorMsg && <p style={{ color: '#ef4444', fontSize: '0.8rem', margin: 0, padding: '5px', background: 'rgba(239, 68, 68, 0.1)', borderRadius: '4px' }}>{roomErrorMsg}</p>}
                
                {userRole === 'WASDAL' ? (
                  <button onClick={handleCreateRoom} style={{ padding: '12px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', marginTop: '10px' }}>
                    BUAT & MASUK ROOM
                  </button>
                ) : (
                  <button onClick={handleJoinRoom} style={{ padding: '12px', background: '#22c55e', color: '#000', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', marginTop: '10px' }}>
                    GABUNG ROOM
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
      <Map`
);

content = content.replace(
  /<NavigationControl position="bottom-left" \/>/,
  `<NavigationControl position="bottom-left" />

        {/* Room Controls Portal */}
        {roomPortalTarget && createPortal(
          <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
            <span style={{ color: hasJoinedRoom ? '#22c55e' : '#ef4444', fontWeight: 'bold', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '5px' }}>
              <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: hasJoinedRoom ? '#22c55e' : '#ef4444' }}></div>
              {hasJoinedRoom ? 'ROOM AKTIF' : 'OFFLINE'}
            </span>
            {hasJoinedRoom && userRole === 'WASDAL' && (
              <span style={{ background: '#333', padding: '4px 8px', borderRadius: '4px', fontSize: '0.75rem', border: '1px solid #555', color: '#ccc' }}>
                KODE ROOM: <strong style={{ color: '#fff' }}>{roomCodeInput || '***'}</strong>
              </span>
            )}
            {hasJoinedRoom && roomUsers.length > 0 && (
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', background: 'rgba(0,0,0,0.5)', padding: '4px 10px', borderRadius: '4px', fontSize: '0.75rem' }}>
                <span style={{ color: '#ccc' }}>{roomUsers.length} Terhubung:</span>
                <div style={{ display: 'flex', gap: '6px' }}>
                  {roomUsers.map((u, i) => (
                    <span key={i} style={{ color: u.role === 'BLUE_FORCE' ? '#60a5fa' : u.role === 'RED_FORCE' ? '#f87171' : '#fbbf24' }}>
                      {u.username}({u.role === 'BLUE_FORCE' ? 'blue force' : u.role === 'RED_FORCE' ? 'red force' : 'wasdal'})
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>,
          roomPortalTarget
        )}`
);

fs.writeFileSync('C:/Users/wgsse/OneDrive/Documents/war gaming/apps/frontend/src/components/MapEngine.tsx', content);
