import React from 'react';
import { Truck, Activity, Radio, Wrench, Map as MapIcon, DollarSign, Scale, Eye, Plane, ShieldAlert } from 'lucide-react';

interface TacticalSymbolProps {
  force: 'BLUE' | 'RED';
  echelon: 'SQUAD' | 'PLATOON' | 'COMPANY' | 'BATTALION' | 'BRIGADE';
  type: string;
  selected?: boolean;
}

export default function TacticalSymbol({ force, echelon, type, selected }: TacticalSymbolProps) {
  const color = force === 'BLUE' ? '#1e40af' : '#b91c1c'; // Darker background for contrast
  const strokeColor = selected ? '#22c55e' : (force === 'BLUE' ? '#60a5fa' : '#f87171');
  
  const getEchelonSymbol = () => {
    switch (echelon) {
      case 'SQUAD': return '•';
      case 'PLATOON': return '•••';
      case 'COMPANY': return '|';
      case 'BATTALION': return '||';
      case 'BRIGADE': return 'X';
      default: return '';
    }
  };

  const renderIcon = () => {
    const iconStyle = { width: '26px', height: '26px', color: '#ffffff' };
    
    switch (type) {
      case 'CAVALRY':
        return (
          <svg viewBox="0 0 512 512" fill="currentColor" style={iconStyle}>
            {/* Detailed Tank SVG */}
            <path d="M496 224H368V144c0-26.51-21.49-48-48-48H176c-26.51 0-48 21.49-48 48v80H80c-44.18 0-80 35.82-80 80v64c0 44.18 35.82 80 80 80h352c44.18 0 80-35.82 80-80v-64c0-44.18-35.82-80-80-80zm-160-96h-176v96h176v-96zm-224 256c-22.09 0-40-17.91-40-40s17.91-40 40-40 40 17.91 40 40-17.91 40-40 40zm112 0c-22.09 0-40-17.91-40-40s17.91-40 40-40 40 17.91 40 40-17.91 40-40 40zm112 0c-22.09 0-40-17.91-40-40s17.91-40 40-40 40 17.91 40 40-17.91 40-40 40zm112 0c-22.09 0-40-17.91-40-40s17.91-40 40-40 40 17.91 40 40-17.91 40-40 40zM496 256v32H368v-32h128z" />
          </svg>
        );
      case 'INFANTRY':
        return (
          <svg viewBox="0 0 24 24" fill="white" style={iconStyle}>
            <circle cx="12" cy="6" r="3" />
            <path d="M14 10H10c-1.66 0-3 1.34-3 3v7h2v-5h2v5h2v-7h4v-1h-5v-2z" />
            <path d="M19 11v-1h3v2h-3z" />
            <rect x="18" y="10" width="4" height="2" />
          </svg>
        );
      case 'ARTILLERY':
        return (
          <svg viewBox="0 0 24 24" fill="white" style={iconStyle}>
            <path d="M12 2L4 20h16L12 2zm0 4l4.5 11h-9L12 6z" />
            <circle cx="12" cy="16" r="2" />
            <path d="M12 16l-4-6" stroke="white" strokeWidth="1.5" />
          </svg>
        );
      case 'ENGINEER': return <Wrench style={iconStyle} />;
      case 'LOGISTICS': return <Truck style={iconStyle} />;
      case 'MEDICAL': return <Activity style={iconStyle} />;
      case 'SIGNAL': return <Radio style={iconStyle} />;
      case 'MILITARY_POLICE': return <ShieldAlert style={iconStyle} />;
      case 'TOPOGRAPHY': return <MapIcon style={iconStyle} />;
      case 'FINANCE': return <DollarSign style={iconStyle} />;
      case 'LEGAL': return <Scale style={iconStyle} />;
      case 'INTELLIGENCE': return <Eye style={iconStyle} />;
      case 'AVIATION':
      case 'AIR_DEFENSE': return <Plane style={iconStyle} />;
      default:
        return <span style={{ color: 'white', fontWeight: 'bold', fontSize: '18px' }}>?</span>;
    }
  };

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      cursor: 'pointer',
      filter: selected ? 'drop-shadow(0 0 8px rgba(34, 197, 94, 1))' : 'drop-shadow(0 2px 4px rgba(0,0,0,0.5))',
      transition: 'all 0.2s',
      transform: selected ? 'scale(1.1)' : 'scale(1)'
    }}>
      {/* Echelon Modifier */}
      <div style={{
        fontSize: '14px',
        fontWeight: 'bold',
        color: '#ffffff',
        textShadow: '1px 1px 3px rgba(0,0,0,0.8)',
        marginBottom: '2px',
        zIndex: 2
      }}>
        {getEchelonSymbol()}
      </div>

      {/* Frame / Background */}
      <div style={{
        width: '36px',
        height: '36px',
        backgroundColor: color,
        border: `3px solid ${strokeColor}`,
        borderRadius: force === 'BLUE' ? '8px' : '18px', // Blue uses rounded square, Red uses circle
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        boxShadow: 'inset 0 0 8px rgba(0,0,0,0.3)'
      }}>
        {renderIcon()}
      </div>
      
      {/* Force Indicator dot just for extra clarity */}
      <div style={{
        marginTop: '2px',
        width: '6px',
        height: '6px',
        borderRadius: '50%',
        backgroundColor: color,
        border: '1px solid white'
      }}></div>
    </div>
  );
}
