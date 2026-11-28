import React from 'react';
import { P, GROUND } from './palette';
import { Zone, Sign, Person, Sack, TinRoof } from './parts';

const TeaStall = ({ label }) => (
  <g>
    {/* Bamboo posts, back wall and tin roof */}
    <rect x="10" y="150" width="108" height={GROUND - 150} fill="#f3e4cf" />
    <rect x="8" y="148" width="5" height={GROUND - 148} fill={P.woodDark} />
    <rect x="115" y="148" width="5" height={GROUND - 148} fill={P.woodDark} />
    <TinRoof x={-2} y={128} width={132} fill={P.terracotta} ridge={P.woodDark} />
    <Sign x={14} y={108} width={100} height={20} fill={P.woodDark} size={12}>{label}</Sign>

    {/* Hanging banana bunch and biscuit packets */}
    <g className="hs-swing">
      <path d="M26 172 v8" stroke={P.woodDark} strokeWidth="1.5" />
      <path d="M26 180 q-9 4 -7 14 q5 -3 7 -10 q0 9 4 12 q4 -6 0 -13 q5 3 9 9 q1 -10 -13 -12 Z" fill={P.amber} />
    </g>
    {[92, 101].map((x) => (
      <rect key={x} x={x} y="175" width="7" height="14" rx="1" fill={x === 92 ? P.red : P.brand} />
    ))}

    <Person x={64} y={GROUND - 8} shirt={P.white} lower={P.brandDark} skin={P.skinDark} />

    {/* Counter, kettle with steam, tea glasses */}
    <rect x="16" y="204" width="96" height={GROUND - 204} fill={P.wood} />
    <rect x="12" y="200" width="104" height="6" rx="1.5" fill={P.woodDark} />
    <path d="M34 214 v14 M52 214 v14 M70 214 v14 M88 214 v14" stroke={P.woodDark} strokeWidth="1.5" />
    <path d="M28 200 Q26 184 38 184 Q50 184 48 200 Z M48 192 l9 -6" fill={P.tin} stroke={P.tinDark} strokeWidth="2" />
    <path d="M32 185 q6 -8 12 0" fill="none" stroke={P.ink} strokeWidth="1.8" />
    {[0, 1, 2].map((i) => (
      <circle key={i} className="hs-steam" style={{ animationDelay: `${i * -1}s` }} cx={56 + i * 3} cy="180" r="4" fill="#b8c1da" />
    ))}
    {[82, 92, 102].map((x) => (
      <g key={x}>
        <rect x={x} y="189" width="6" height="11" rx="1" fill={P.white} stroke={P.tinDark} />
        <rect x={x + 1} y="193" width="4" height="6" fill={P.terracotta} />
      </g>
    ))}
  </g>
);

const GroceryShop = ({ label }) => (
  <g>
    <rect x="142" y="126" width="182" height={GROUND - 126} fill={P.white} stroke={P.line} strokeWidth="1.5" />
    <TinRoof x={134} y={104} width={198} />
    <Sign x={168} y={128} width={130} height={22} fill={P.green}>{label}</Sign>

    {/* Striped awning */}
    <path d="M138 154 L328 154 L322 166 L144 166 Z" fill={P.green} />
    {Array.from({ length: 6 }, (_, i) => (
      <path key={i} d={`M${154 + i * 32} 154 h15 l-1 12 h-14 Z`} fill={P.white} fillOpacity="0.85" />
    ))}

    {/* Shelves of jars and packets */}
    <rect x="150" y="168" width="166" height={GROUND - 168} fill={P.brandSoft} />
    <path d="M150 184 h166 M150 202 h166" stroke={P.wood} strokeWidth="2.5" />
    {Array.from({ length: 11 }, (_, i) => {
      const x = 155 + i * 14.5;
      const fill = [P.red, P.amber, P.brand, P.leaf][i % 4];
      return (
        <g key={x}>
          <rect x={x} y="172" width="9" height="11" rx="2" fill={fill} fillOpacity="0.85" />
          <rect x={x + 1} y="189" width="8" height="12" rx="1" fill={[P.amber, P.leaf, P.red][i % 3]} fillOpacity="0.8" />
        </g>
      );
    })}

    <Person x={222} y={GROUND - 6} shirt={P.brand} lower={P.ink} />
    <rect x="186" y="208" width="76" height={GROUND - 208} fill={P.wood} />
    <rect x="182" y="204" width="84" height="6" rx="1.5" fill={P.woodDark} />

    {/* Open sacks of rice, lentils and spices */}
    <Sack x={146} />
    <Sack x={164} fill={P.amberSoft} />
    <ellipse cx="157" cy={GROUND - 30} rx="7" ry="3" fill={P.white} />
    <ellipse cx="175" cy={GROUND - 30} rx="7" ry="3" fill={P.amber} />

    {/* A customer buying */}
    <g className="hs-bob">
      <Person x={288} shirt={P.amber} lower={P.red} scarf={P.red} />
      <rect x="297" y={GROUND - 24} width="13" height="15" rx="2" fill={P.brandDark} />
      <path d={`M300 ${GROUND - 24} q3.5 -7 7 0`} fill="none" stroke={P.brandDark} strokeWidth="1.5" />
    </g>
  </g>
);

const ShopsZone = ({ labels }) => (
  <Zone name="shops" x={546} delay={0.4}>
    <TeaStall label={labels.teaStall} />
    <GroceryShop label={labels.grocery} />
  </Zone>
);

export default ShopsZone;
