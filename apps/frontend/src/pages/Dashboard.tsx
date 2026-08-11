import { Activity, Users, Map as MapIcon, MessageSquare, Clock, ArrowLeft, Maximize } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useRef, useState, useEffect } from 'react';
import MapEngine from '../components/MapEngine';
import './Dashboard.css';

export default function Dashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const mapContainerRef = useRef<HTMLDivElement>(null);
  
  const [userRole, setUserRole] = useState<'WASDAL' | 'BLUE_FORCE' | 'RED_FORCE'>(location.state?.role || 'WASDAL');
  const [username, setUsername] = useState<string>(location.state?.username || 'GUEST');

  useEffect(() => {
    const handleUpdateRole = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail) setUserRole(customEvent.detail);
    };
    window.addEventListener('updateRole', handleUpdateRole);
    return () => window.removeEventListener('updateRole', handleUpdateRole);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      if (mapContainerRef.current?.requestFullscreen) {
        mapContainerRef.current.requestFullscreen();
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  return (
    <div className="dashboard-container">
      <header className="dashboard-header">
        <div className="header-left">
          <h1 className="glow-text">WGS SESKOAD</h1>
          <span className="badge">EXERCISE DIRECTOR</span>
        </div>
        <div className="header-right">
          <div id="room-controls-portal" style={{ marginRight: '15px' }}></div>
          <div className="status-item">
            <span className="status-label">USER ROLE</span>
            <span className={`status-value ${userRole === 'BLUE_FORCE' ? 'blue' : userRole === 'RED_FORCE' ? 'red' : 'green'}`}>
              {userRole.replace('_', ' ')}
            </span>
          </div>
          <div className="status-item">
            <span className="status-label">LOGGED IN AS</span>
            <span className="status-value">{username}</span>
          </div>
          <button className="logout-btn" onClick={() => navigate('/login')}>
            <ArrowLeft size={16} /> LOGOUT
          </button>
          <div className="time-display">
            {new Date().toLocaleTimeString('id-ID', { hour12: false })} WIB
          </div>
        </div>
      </header>

      <main className="dashboard-grid">
        {/* Left Column */}
        <div className="col-left">
          <div className="panel control-panel" id="left-panel-controls" style={{ marginTop: '0px' }}>
            {/* The Map Engine HUD will render here via React Portal */}
          </div>
          
          <div className="panel chat-panel" style={{ marginTop: '20px' }}>
            <h3><MessageSquare size={18} /> CHAT GLOBAL</h3>
            <div className="chat-messages" style={{ maxHeight: '150px', overflowY: 'auto' }}>
              <div className="msg"><span className="sender wasdal">[WASDAL]</span> Latihan dimulai, pastikan jaring komunikasi aman.</div>
              <div className="msg"><span className="sender blue">[BLUE CMD]</span> Roger, jaring aman.</div>
            </div>
            <div className="chat-input-area">
              <input type="text" placeholder="Ketik pesan..." />
              <button>KIRIM</button>
            </div>
          </div>
        </div>

        {/* Center Column - Map / Main View */}
        <div className="col-center">
          <div className="panel map-preview-panel" ref={mapContainerRef}>
            <div className="panel-header">
              <div className="header-controls">
                <div id="room-controls-portal"></div>
                <div id="sim-controls-portal"></div>
            
                <div className="user-profile">
                  <button className="small-btn" onClick={toggleFullscreen}>
                    <Maximize size={12} style={{ marginRight: '5px' }} /> FULLSCREEN
                  </button>
                </div>
              </div>
            </div>
            <div className="map-placeholder" style={{ padding: 0, overflow: 'hidden' }}>
              <MapEngine userRole={userRole} username={username} />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
