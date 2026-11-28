import React from 'react';
import { P, GROUND } from './palette';
import { Zone, Sign, Person, Parcel, TinRoof } from './parts';

/** A basket heaped with produce, standing on `y`. */
const Basket = ({ x, y, fill }) => (
  <g transform={`translate(${x} ${y})`}>
    {[[6, -13], [13, -16], [20, -13], [10, -10], [17, -10]].map(([cx, cy]) => (
      <circle key={`${cx}${cy}`} cx={cx} cy={cy} r="4.5" fill={fill} />
    ))}
    <path d="M0 -10 L26 -10 L22 0 L4 0 Z" fill={P.box} stroke={P.woodDark} />
    <path d="M2 -6 h22" stroke={P.woodDark} />
  </g>
);

const PRODUCTS = [
  [262, 136, P.amber], [298, 136, P.leaf],
  [262, 168, P.red], [298, 168, P.brand],
];

/** Grameen Bazaar: the market stall, the same goods online, and the doorstep. */
const BazaarZone = ({ labels }) => (
  <Zone name="bazaar" x={1206} delay={0.7}>
    {/* Market stall */}
    <rect x="12" y="136" width="4" height={GROUND - 136} fill={P.woodDark} />
    <rect x="182" y="136" width="4" height={GROUND - 136} fill={P.woodDark} />
    <TinRoof x={0} y={112} width={198} fill={P.red} ridge="#b23c36" />
    {Array.from({ length: 9 }, (_, i) => (
      <path key={i} d={`M${i * 22} 133 q11 14 22 0 Z`} fill={i % 2 ? P.green : P.red} />
    ))}
    <Sign x={26} y={86} width={146} height={28} fill={P.green} size={15}>{labels.bazaar}</Sign>

    <Person x={100} y={GROUND - 20} shirt={P.brandDark} lower={P.ink} />
    <rect x="18" y="196" width="162" height="7" rx="1.5" fill={P.wood} />
    <Basket x={22} y={196} fill={P.red} />
    <Basket x={52} y={196} fill={P.leaf} />
    <Basket x={120} y={196} fill={P.amber} />
    <Basket x={150} y={196} fill="#8a4f9e" />
    <rect x="24" y="203" width="150" height={GROUND - 203} fill={P.amberSoft} />
    <Basket x={34} y={GROUND} fill={P.leafLight} />
    <Basket x={84} y={GROUND} fill={P.terracotta} />
    <Basket x={134} y={GROUND} fill={P.leaf} />

    {/* Products travelling from the stall into the online shop */}
    {[P.red, P.leaf, P.amber].map((fill, i) => (
      <g key={fill} className="hs-toshop" style={{ animationDelay: `${i * -1.5}s` }}>
        <rect x="180" y="156" width="17" height="17" rx="4" fill={P.white} stroke={fill} strokeWidth="2" />
        <circle cx="188.5" cy="164.5" r="4" fill={fill} />
      </g>
    ))}

    {/* The online shop on a phone */}
    <rect x="248" y="92" width="94" height={GROUND - 92} rx="13" fill={P.ink} />
    <rect x="253" y="100" width="84" height={GROUND - 108} rx="7" fill={P.white} />
    <rect x="280" y="95" width="30" height="3" rx="1.5" fill={P.interior} />
    <rect x="259" y="107" width="72" height="22" rx="4" fill={P.green} />
    <path d="M266 113 h3 l2.5 8 h8 l2.5 -6 h-11.5 M272 124 h0.1 M278 124 h0.1" fill="none" stroke={P.white} strokeWidth="1.6" strokeLinecap="round" />
    <rect x="289" y="115" width="34" height="6" rx="3" fill={P.white} fillOpacity="0.75" />
    {PRODUCTS.map(([x, y, fill], i) => (
      <g key={`${x}${y}`} className="hs-card" style={{ animationDelay: `${i * 0.5}s` }}>
        <rect x={x} y={y} width="30" height="27" rx="3" fill={P.brandSoft} />
        <circle cx={x + 15} cy={y + 11} r="7" fill={fill} />
        <rect x={x + 5} y={y + 21} width="20" height="3" rx="1.5" fill={P.tinDark} />
      </g>
    ))}
    <rect x="262" y="202" width="66" height="14" rx="7" fill={P.brand} />

    <g className="hs-notify">
      <rect x="296" y="66" width="92" height="24" rx="12" fill={P.white} stroke={P.brand} strokeWidth="1.5" />
      <circle cx="309" cy="78" r="7" fill={P.amber} />
      <path d="M306 80 q0 -7 3 -7 q3 0 3 7 Z M308 82 h2" stroke={P.white} strokeWidth="1.3" fill={P.white} />
      <text x="351" y="78" fill={P.brandDark} fontSize="9.5" fontWeight="700" textAnchor="middle" dominantBaseline="central">
        {labels.newOrder}
      </text>
    </g>

    {/* Parcel received at the door */}
    <path d="M342 176 L364 158 L386 176 Z" fill={P.terracotta} />
    <rect x="346" y="176" width="36" height={GROUND - 176} fill={P.white} stroke={P.line} />
    <rect x="356" y="196" width="16" height={GROUND - 196} fill={P.brandSoft} stroke={P.brand} />
    <g className="hs-bob">
      <Person x={366} shirt={P.leaf} lower={P.brandDark} scarf={P.amber} />
      <Parcel x={347} y={GROUND - 40} size={16} />
    </g>
  </Zone>
);

export default BazaarZone;
