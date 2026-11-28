import React from 'react';
import { P, GROUND } from './palette';
import { Zone, Sign, Person, Parcel, Sack } from './parts';

const SHELF_BOXES = [
  [50, 144], [70, 144], [100, 148], [150, 144], [170, 144],
  [50, 178], [86, 174], [106, 178], [136, 178],
];

const Forklift = () => (
  <g transform={`translate(150 ${GROUND})`}>
    <g className="hs-forklift">
      <rect x="0" y="-34" width="38" height="24" rx="4" fill={P.amber} />
      <path d="M6 -34 L9 -58 L30 -58 L33 -34" fill="none" stroke={P.ink} strokeWidth="2.5" />
      <circle cx="19" cy="-44" r="6" fill={P.skin} />
      <path d="M12 -47 Q19 -57 26 -47 Z" fill={P.red} />
      <rect x="13" y="-38" width="12" height="8" rx="2" fill={P.green} />
      <rect x="40" y="-66" width="4" height="62" fill={P.ink} />
      <g className="hs-lift">
        <rect x="43" y="-10" width="30" height="3" fill={P.ink} />
        <rect x="46" y="-15" width="26" height="5" fill={P.wood} />
        <Parcel x={48} y={-37} size={22} />
      </g>
      <circle cx="9" cy="-8" r="8" fill={P.ink} />
      <circle cx="9" cy="-8" r="3" fill={P.kerb} />
      <circle cx="33" cy="-6" r="6" fill={P.ink} />
      <circle cx="33" cy="-6" r="2.4" fill={P.kerb} />
    </g>
  </g>
);

const WarehouseZone = ({ labels }) => (
  <Zone name="warehouse" x={16} delay={0.1}>
    {/* Shed with an arched tin roof */}
    <path d={`M12 114 Q166 58 320 114 L320 ${GROUND} L12 ${GROUND} Z`} fill={P.white} stroke={P.line} strokeWidth="1.5" />
    {[226, 244, 262, 280, 298].map((x) => (
      <line key={x} x1={x} y1="112" x2={x} y2={GROUND} stroke={P.brandSoft} strokeWidth="3" />
    ))}
    <path d="M2 118 Q166 50 330 118 L330 128 Q166 66 2 128 Z" fill={P.brand} />
    <path d="M2 128 Q166 66 330 128" fill="none" stroke={P.brandDark} strokeWidth="2" />
    <Sign x={104} y={96} width={124} height={24} size={14}>{labels.warehouse}</Sign>

    {/* Open shutter door with racks of cartons */}
    <rect x="38" y="128" width="176" height={GROUND - 128} fill={P.interior} />
    <rect x="38" y="124" width="176" height="14" fill={P.kerb} />
    <path d="M38 129 h176 M38 133 h176" stroke={P.tinDark} strokeWidth="1" />
    {[44, 126, 206].map((x) => (
      <rect key={x} x={x} y="138" width="3" height={GROUND - 138} fill={P.tinDark} />
    ))}
    <path d="M44 164 h165 M44 198 h165" stroke={P.tin} strokeWidth="3" />
    {SHELF_BOXES.map(([x, y]) => (
      <Parcel key={`${x}-${y}`} x={x} y={y} size={y === 148 || y === 174 ? 16 : 20} />
    ))}

    <Forklift />

    {/* Window, rice sacks and a loader carrying a carton */}
    <rect x="236" y="138" width="70" height="30" rx="2" fill={P.brandSoft} stroke={P.line} />
    <path d="M271 138 v30 M236 153 h70" stroke={P.line} />
    <Sack x={274} />
    <Sack x={296} fill={P.amberSoft} />
    <Sack x={286} y={GROUND - 26} />
    <g className="hs-walk">
      <Person x={232} shirt={P.green} lower={P.ink} />
      <Parcel x={221} y={GROUND - 43} size={22} />
    </g>
  </Zone>
);

export default WarehouseZone;
