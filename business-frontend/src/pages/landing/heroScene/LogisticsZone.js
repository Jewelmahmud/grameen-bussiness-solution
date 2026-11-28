import React from 'react';
import { P, GROUND } from './palette';
import { Zone, Sign, Person, Parcel } from './parts';

/** Parcel pickup point: tracked location, sorted cartons and a courier. */
const LogisticsZone = ({ labels }) => (
  <Zone name="logistics" x={382} delay={0.25}>
    {/* Pulsing location pin */}
    <g transform="translate(56 110)">
      <ellipse className="hs-ping" cx="0" cy="24" rx="20" ry="6" fill="none" stroke={P.red} strokeWidth="2" />
      <g className="hs-bounce">
        <path d="M0 22 C-12 6 -16 0 -16 -8 A16 16 0 1 1 16 -8 C16 0 12 6 0 22 Z" fill={P.red} />
        <circle cx="0" cy="-8" r="6" fill={P.white} />
      </g>
    </g>

    {/* Sorting shade */}
    <rect x="6" y="152" width="3" height={GROUND - 152} fill={P.tinDark} />
    <rect x="109" y="152" width="3" height={GROUND - 152} fill={P.tinDark} />
    <rect x="9" y="158" width="100" height={GROUND - 158} fill={P.white} fillOpacity="0.8" />
    <Sign x={2} y={142} width={114} fill={P.green}>{labels.delivery}</Sign>

    <Parcel x={16} y={GROUND - 24} size={24} />
    <Parcel x={42} y={GROUND - 24} size={24} fill={P.amberSoft} />
    <Parcel x={28} y={GROUND - 48} size={22} />
    <g className="hs-hop">
      <Parcel x={72} y={GROUND - 20} size={20} />
    </g>

    {/* Courier with a hand trolley */}
    <Person x={116} shirt={P.red} lower={P.ink} skin={P.skinDark} />
    <path d={`M128 ${GROUND - 34} L140 ${GROUND - 6} h22`} fill="none" stroke={P.ink} strokeWidth="2.5" strokeLinecap="round" />
    <Parcel x={142} y={GROUND - 24} size={18} />
    <Parcel x={144} y={GROUND - 40} size={14} fill={P.amberSoft} />
    <circle cx="141" cy={GROUND - 4} r="4" fill={P.ink} />
  </Zone>
);

export default LogisticsZone;
