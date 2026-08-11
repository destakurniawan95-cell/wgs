import { Activity, Users, Map as MapIcon, MessageSquare, Clock, ArrowLeft, Maximize } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useRef } from 'react';
import MapEngine from '../components/MapEngine';
import './Dashboard.css';

export default function Dashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const mapContainerRef = useRef<HTMLDivElement>(null);
  
  const userRole = location.state?.role || 'WASDAL';
  const username = location.state?.username || 'GUEST';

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
              <h3>MONITORING UTAMA</h3>
              <div id="simulation-controls-portal"></div>
              <div className="panel-actions">
                <button className="small-btn" onClick={toggleFullscreen}>
                  <Maximize size={12} style={{ marginRight: '5px' }} /> FULLSCREEN
                </button>
              </div>
            </div>
            <div className="map-placeholder" style={{ padding: 0, overflow: 'hidden' }}>
              <MapEngine userRole={userRole} username={username} />
            </div>
          </div>
        </div>

        {/* Right Column - Logs */}
        <div className="col-right">
          <div className="panel log-panel">
            <h3><Clock size={18} /> TIMELINE TERAKHIR</h3>
            <ul className="log-list">
              <li>
                <span className="time">13:45</span>
                <span className="event blue">Blue Force 1 pindah ke WP-Alpha</span>
              </li>
              <li>
                <span className="time">13:42</span>
                <span className="event red">Red Force terdeteksi di Sektor 4</span>
              </li>
              <li>
                <span className="time">13:30</span>
                <span className="event system">Skenario Gladi Mako Dimulai</span>
              </li>
              <li>
                <span className="time">13:15</span>
                <span className="event system">Seluruh jaring komunikasi aktif</span>
              </li>
            </ul>
          </div>
        </div>
      </main>
    </div>
  );
}
