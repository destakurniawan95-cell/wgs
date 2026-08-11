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
    const svgProps = { viewBox: "0 0 100 100", style: { width: '100%', height: '100%', position: 'absolute', top: 0, left: 0 } as any };
    const strokeProps = { stroke: "white", strokeWidth: 8, fill: "none" };
    
    switch (type) {
      case 'INFANTRY':
        return (
          <svg {...svgProps}>
            <line x1="0" y1="0" x2="100" y2="100" {...strokeProps} />
            <line x1="100" y1="0" x2="0" y2="100" {...strokeProps} />
          </svg>
        );
      case 'CAVALRY':
        return (
          <svg {...svgProps}>
            <ellipse cx="50" cy="50" rx="35" ry="20" {...strokeProps} />
          </svg>
        );
      case 'ARTILLERY':
        return (
          <svg {...svgProps}>
            <circle cx="50" cy="50" r="15" fill="white" />
          </svg>
        );
      case 'AIR_DEFENSE':
        return (
          <svg {...svgProps}>
            <path d="M 20,80 A 30,30 0 0,1 80,80" {...strokeProps} />
            <line x1="50" y1="50" x2="50" y2="20" {...strokeProps} />
          </svg>
        );
      case 'ENGINEER':
        return (
          <svg {...svgProps}>
            <polyline points="20,80 50,20 80,80" {...strokeProps} />
          </svg>
        );
      case 'MEDICAL':
        return (
          <svg {...svgProps}>
            <line x1="50" y1="20" x2="50" y2="80" {...strokeProps} />
            <line x1="20" y1="50" x2="80" y2="50" {...strokeProps} />
          </svg>
        );
      case 'SIGNAL':
        return (
          <svg {...svgProps}>
            <polyline points="60,20 40,50 60,50 40,80" {...strokeProps} strokeLinejoin="bevel" />
          </svg>
        );
      case 'LOGISTICS':
        return (
          <svg {...svgProps}>
            <line x1="10" y1="80" x2="90" y2="80" {...strokeProps} />
          </svg>
        );
      default:
        let abbr = '?';
        if (type === 'MILITARY_POLICE') abbr = 'PM';
        if (type === 'TOPOGRAPHY') abbr = 'CTP';
        if (type === 'FINANCE') abbr = 'KU';
        if (type === 'LEGAL') abbr = 'HK';
        if (type === 'INTELLIGENCE') abbr = 'INT';
        if (type === 'AVIATION') abbr = 'AV';
        return <div style={{ color: 'white', fontWeight: 'bold', fontSize: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%' }}>{abbr}</div>;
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
        width: '40px',
        height: '32px', // standard tactical symbol is usually slightly rectangular
        backgroundColor: color,
        border: `3px solid ${strokeColor}`,
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        position: 'relative',
        boxShadow: 'inset 0 0 5px rgba(0,0,0,0.5)'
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
