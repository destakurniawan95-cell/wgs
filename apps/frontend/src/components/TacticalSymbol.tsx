import React from 'react';

interface TacticalSymbolProps {
  force: 'BLUE' | 'RED';
  echelon: 'SQUAD' | 'PLATOON' | 'COMPANY' | 'BATTALION' | 'BRIGADE';
  type: 'INFANTRY' | 'CAVALRY' | 'ARTILLERY' | 'ENGINEER' | 'AIR_DEFENSE' | 'MILITARY_POLICE' | 'LOGISTICS' | 'MEDICAL' | 'SIGNAL' | 'ORDNANCE' | 'TOPOGRAPHY' | 'FINANCE' | 'ADJUTANT' | 'LEGAL' | 'INTELLIGENCE' | 'AVIATION' | string;
  selected?: boolean;
}

export default function TacticalSymbol({ force, echelon, type, selected }: TacticalSymbolProps) {
  const color = force === 'BLUE' ? '#3b82f6' : '#ef4444';
  const strokeColor = selected ? '#22c55e' : '#ffffff';
  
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

  const getTypeSymbol = () => {
    switch (type) {
      case 'INFANTRY': return 'X';
      case 'CAVALRY': return '/';
      case 'ARTILLERY': return '•';
      case 'ENGINEER': return 'E';
      case 'AIR_DEFENSE': return 'V';
      case 'MILITARY_POLICE': return 'MP';
      case 'LOGISTICS': return 'S';
      case 'MEDICAL': return '+';
      case 'SIGNAL': return 'W';
      case 'ORDNANCE': return 'M';
      case 'TOPOGRAPHY': return 'T';
      case 'FINANCE': return 'F';
      case 'ADJUTANT': return 'A';
      case 'LEGAL': return 'J';
      case 'INTELLIGENCE': return 'I';
      case 'AVIATION': return '^';
      default: return '?';
    }
  };

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      cursor: 'pointer',
      filter: selected ? 'drop-shadow(0 0 8px rgba(34, 197, 94, 0.8))' : 'drop-shadow(0 2px 4px rgba(0,0,0,0.5))',
      transition: 'all 0.2s'
    }}>
      {/* Echelon Modifier */}
      <div style={{
        fontSize: '14px',
        fontWeight: 'bold',
        color: '#ffffff',
        textShadow: '1px 1px 2px #000',
        marginBottom: '-4px',
        zIndex: 2
      }}>
        {getEchelonSymbol()}
      </div>

      {/* Frame (Rectangle for Blue, Diamond for Red) */}
      <svg width="40" height="40" viewBox="0 0 100 100">
        {force === 'BLUE' ? (
          <rect x="10" y="25" width="80" height="50" fill={color} stroke={strokeColor} strokeWidth={selected ? "6" : "3"} />
        ) : (
          <polygon points="50,10 90,50 50,90 10,50" fill={color} stroke={strokeColor} strokeWidth={selected ? "6" : "3"} />
        )}
        
        {/* Inner Role Icon */}
        <text 
          x="50" 
          y="58" 
          fontSize="40" 
          textAnchor="middle" 
          fill="#ffffff" 
          fontFamily="monospace"
          fontWeight="bold"
        >
          {getTypeSymbol()}
        </text>
      </svg>
    </div>
  );
}
