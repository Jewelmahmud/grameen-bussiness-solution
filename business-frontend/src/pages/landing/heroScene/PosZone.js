import React from 'react';
import { P, GROUND } from './palette';
import { Zone, Sign, Person } from './parts';

/** A sale in progress: scan, bill on screen, printed receipt, mobile payment. */
const PosZone = ({ labels }) => (
  <Zone name="pos" x={900} delay={0.55}>
    <rect x="8" y="106" width="270" height={GROUND - 106} rx="6" fill={P.white} stroke={P.line} strokeWidth="1.5" />
    <path d="M8 130 L8 112 Q8 106 14 106 L272 106 Q278 106 278 112 L278 130 Z" fill={P.brand} />
    {Array.from({ length: 9 }, (_, i) => (
      <path key={i} d={`M${8 + i * 30} 130 q15 13 30 0 Z`} fill={i % 2 ? P.brandDark : P.brand} />
    ))}
    <Sign x={74} y={92} width={138} height={26}>{labels.pos}</Sign>

    {/* Stock shelf behind the cashier */}
    <path d="M18 166 h50 M18 188 h50" stroke={P.wood} strokeWidth="2.5" />
    {[22, 36, 52].map((x, i) => (
      <g key={x}>
        <rect x={x} y="152" width="10" height="13" rx="1.5" fill={[P.amber, P.leaf, P.red][i]} fillOpacity="0.8" />
        <rect x={x} y="175" width="10" height="12" rx="1.5" fill={[P.brand, P.red, P.amber][i]} fillOpacity="0.8" />
      </g>
    ))}

    <Person x={66} y={GROUND - 12} shirt={P.green} scarf={P.brandDark} />

    {/* Billing screen */}
    <rect x="82" y="138" width="106" height="58" rx="5" fill={P.ink} />
    <rect x="87" y="143" width="96" height="48" rx="2" fill={P.white} />
    {[0, 1, 2].map((i) => (
      <g key={i} className="hs-line" style={{ animationDelay: `${i * 0.7}s` }}>
        <rect x="92" y={147 + i * 9} width="8" height="6" rx="1" fill={[P.amber, P.leaf, P.brand][i]} />
        <rect x="104" y={148 + i * 9} width={44 - i * 6} height="4" rx="1" fill={P.line} />
        <rect x="162" y={148 + i * 9} width="16" height="4" rx="1" fill={P.tinDark} />
      </g>
    ))}
    <rect x="91" y="175" width="88" height="13" rx="2" fill={P.green} />
    <text x="135" y="181.5" fill={P.white} fontSize="9" fontWeight="700" textAnchor="middle" dominantBaseline="central">
      {labels.total}
    </text>
    <rect x="129" y="196" width="12" height="8" fill={P.ink} />

    {/* Counter */}
    <rect x="14" y="204" width="212" height={GROUND - 204} fill={P.brandSoft} />
    <rect x="10" y="201" width="220" height="7" rx="2" fill={P.brandDark} />
    <rect x="92" y="214" width="86" height="13" rx="2" fill={P.white} stroke={P.line} />
    <rect x="126" y="219" width="18" height="3.5" rx="1.5" fill={P.tinDark} />

    {/* Thermal printer feeding a receipt */}
    <g className="hs-receipt">
      <rect x="196" y="160" width="22" height="30" fill={P.white} stroke={P.line} />
      <path d="M200 166 h14 M200 172 h10 M200 178 h14" stroke={P.tinDark} strokeWidth="1.4" />
    </g>
    <rect x="192" y="186" width="30" height="16" rx="3" fill={P.ink} />
    <circle cx="215" cy="194" r="2" fill="#32d583" />

    {/* Barcode scanner over a product */}
    <rect x="16" y="182" width="18" height="19" rx="2" fill={P.amber} />
    <path d="M20 187 v9 M23 187 v9 M27 187 v9 M30 187 v9" stroke={P.ink} strokeWidth="1.2" />
    <path d="M41 201 L45 184 L59 180 L61 188 L51 190 L49 201 Z" fill={P.ink} />
    <path className="hs-laser" d="M45 186 L27 191" stroke={P.red} strokeWidth="2" strokeDasharray="4 2" />

    {/* Customer paying by phone */}
    <Person x={252} shirt={P.red} lower={P.interior} lungi skin={P.skinDark} />
    <rect x="231" y={GROUND - 46} width="12" height="20" rx="2.5" fill={P.ink} />
    <rect x="233" y={GROUND - 43} width="8" height="12" fill={P.white} />
    <path d={`M234 ${GROUND - 41} h2.5 v2.5 h-2.5 Z M238 ${GROUND - 41} h2 v2 h-2 Z M234 ${GROUND - 36} h2 v2 h-2 Z M237 ${GROUND - 37} h3 v3 h-3 Z`} fill={P.ink} />

    <g className="hs-pop">
      <rect x="204" y="136" width="96" height="22" rx="11" fill={P.white} stroke={P.green} strokeWidth="1.5" />
      <circle cx="216" cy="147" r="7" fill={P.green} />
      <path d="M212.5 147 l2.5 2.5 l4.5 -5" fill="none" stroke={P.white} strokeWidth="1.8" strokeLinecap="round" />
      <text x="260" y="147" fill={P.green} fontSize="9.5" fontWeight="700" textAnchor="middle" dominantBaseline="central">
        {labels.paid}
      </text>
    </g>
  </Zone>
);

export default PosZone;
