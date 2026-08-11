import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, Lock, User, Crosshair } from 'lucide-react';
import './Login.css';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('BLUE_FORCE');
  const navigate = useNavigate();

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (username) {
      // Pass the selected role to the dashboard
      navigate('/dashboard', { state: { username, role } });
    }
  };

  return (
    <div className="login-container">
      <div className="login-panel panel">
        <div className="login-header">
          <Shield size={48} color="var(--primary-green)" className="glow-text" />
          <h1 className="glow-text">WGS SESKOAD</h1>
          <p className="subtitle">NEXT GENERATION</p>
        </div>
        
        <form onSubmit={handleLogin} className="login-form">
          <div className="input-group">
            <User className="input-icon" size={20} />
            <input 
              type="text" 
              placeholder="Username / NRP" 
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>
          
          <div className="input-group">
            <Lock className="input-icon" size={20} />
            <input 
              type="password" 
              placeholder="Password" 
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <div className="input-group">
            <Crosshair className="input-icon" size={20} />
            <select 
              value={role} 
              onChange={(e) => setRole(e.target.value)}
              className="role-select"
            >
              <option value="WASDAL">Exercise Director (WASDAL)</option>
              <option value="BLUE_FORCE">Blue Force Commander</option>
              <option value="RED_FORCE">Red Force Commander</option>
            </select>
          </div>

          <button type="submit" className="login-btn">
            AUTHENTICATE
          </button>
        </form>
        
        <div className="login-footer">
          <p>Authorized Personnel Only</p>
          <div className="status-indicator">
            <span className="dot pulse"></span> Server Online
          </div>
        </div>
      </div>
    </div>
  );
}
