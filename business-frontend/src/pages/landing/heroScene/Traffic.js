import React from 'react';
import { P, GROUND, SCENE_WIDTH, SCENE_HEIGHT } from './palette';
import { Parcel, Sack } from './parts';

// Bangladesh drives on the left: the far lane heads east, the near lane west.
const FAR_LANE = 270;
const NEAR_LANE = 295;

const Wheel = ({ cx, r = 9 }) => (
  <g>
    <circle cx={cx} cy={-r} r={r} fill={P.ink} />
    <circle cx={cx} cy={-r} r={r * 0.45} fill={P.kerb} />
    <circle className="hs-wheel" cx={cx} cy={-r} r={r * 0.7} fill="none" stroke={P.kerb} strokeWidth="1.2" strokeDasharray="3 4" />
  </g>
);

/* Each drawing faces east, with its wheels resting on y = 0. */

const DeliveryTruck = () => (
  <g>
    <rect x="0" y="-52" width="76" height="40" rx="4" fill={P.brand} />
    <rect x="0" y="-24" width="76" height="5" fill={P.amber} />
    <path d="M25 -44 L38 -50 L51 -44 L51 -31 L38 -26 L25 -31 Z M25 -44 L38 -38 L51 -44 M38 -38 V-26" fill="none" stroke={P.white} strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M78 -42 H96 Q101 -42 104 -36 L110 -26 V-12 H78 Z" fill={P.brandDark} />
    <path d="M83 -38 H95 L102 -27 H83 Z" fill={P.brandSoft} />
    <circle cx="90" cy="-31" r="4" fill={P.skin} />
    <rect x="106" y="-21" width="4" height="5" fill={P.amberSoft} />
    <rect x="0" y="-13" width="110" height="4" fill={P.ink} />
    <Wheel cx={20} />
    <Wheel cx={90} />
  </g>
);

const ParcelBike = () => (
  <g>
    <Parcel x={-2} y={-46} size={22} />
    <path d="M10 -9 L22 -22 H44 L54 -9 M44 -22 L50 -34 H57" fill="none" stroke={P.red} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M24 -24 L30 -42 Q36 -46 40 -40 L50 -32" fill="none" stroke={P.green} strokeWidth="8" strokeLinecap="round" />
    <path d="M26 -24 L40 -20 L40 -11" fill="none" stroke={P.ink} strokeWidth="4.5" strokeLinecap="round" />
    <circle cx="37" cy="-50" r="7.5" fill={P.red} />
    <path d="M37 -52 h8 v5 h-8 Z" fill={P.ink} />
    <Wheel cx={10} r={8.5} />
    <Wheel cx={54} r={8.5} />
  </g>
);

/** Pedal van loaded with sacks. */
const CycleVan = () => (
  <g>
    <Sack x={4} y={-17} />
    <Sack x={24} y={-17} fill={P.amberSoft} />
    <rect x="0" y="-19" width="50" height="6" rx="1.5" fill={P.wood} />
    <path d="M50 -15 H66 L76 -9 M66 -15 L72 -32 H78" fill="none" stroke={P.ink} strokeWidth="2.5" strokeLinecap="round" />
    <path d="M58 -22 L61 -40 Q66 -44 70 -39 L76 -31" fill="none" stroke={P.amber} strokeWidth="7" strokeLinecap="round" />
    <path d="M59 -22 L68 -16 L65 -6" fill="none" stroke={P.interior} strokeWidth="4" strokeLinecap="round" />
    <circle cx="67" cy="-47" r="6.5" fill={P.skinDark} />
    <path d="M60 -49 q7 -9 14 0 Z" fill={P.white} stroke={P.tinDark} />
    <Wheel cx={14} r={9} />
    <Wheel cx={78} r={9} />
  </g>
);

/** The green auto-rickshaw known locally as a CNG. */
const Cng = () => (
  <g>
    <path d="M2 -10 V-32 Q4 -46 22 -46 H40 Q50 -45 55 -32 L64 -22 V-10 Z" fill={P.green} />
    <path d="M10 -40 H25 V-26 H10 Z M31 -40 H42 Q47 -38 50 -27 H31 Z" fill={P.brandSoft} />
    <path d="M12 -40 V-26 M18 -40 V-26 M23 -40 V-26" stroke={P.green} strokeWidth="1.5" />
    <circle cx="37" cy="-32" r="3.5" fill={P.skin} />
    <rect x="2" y="-22" width="62" height="3" fill={P.amber} />
    <rect x="61" y="-19" width="4" height="4" fill={P.amberSoft} />
    <Wheel cx={14} r={7.5} />
    <Wheel cx={54} r={7.5} />
  </g>
);

/*
 * Vehicles in one lane share a duration and start half a lap apart, so they
 * never overlap. `rest` is where each one stands when motion is turned off.
 */
const VEHICLES = [
  { name: 'delivery-truck', Art: DeliveryTruck, direction: 'east', lane: FAR_LANE, duration: 26, delay: -6, rest: 255 },
  { name: 'parcel-bike', Art: ParcelBike, direction: 'east', lane: FAR_LANE, duration: 26, delay: -19, rest: 1160 },
  { name: 'cycle-van', Art: CycleVan, direction: 'west', lane: NEAR_LANE, duration: 36, delay: -28, rest: 380 },
  { name: 'cng', Art: Cng, direction: 'west', lane: NEAR_LANE, duration: 36, delay: -10, rest: 1290 },
];

const Traffic = () => (
  <g>
    <rect x="0" y={GROUND} width={SCENE_WIDTH} height="12" fill={P.kerb} />
    <rect data-part="road" x="0" y={GROUND + 12} width={SCENE_WIDTH} height={SCENE_HEIGHT - GROUND - 12} fill={P.road} />
    <line x1="0" y1={GROUND + 13.5} x2={SCENE_WIDTH} y2={GROUND + 13.5} stroke={P.white} strokeOpacity="0.35" strokeWidth="1.5" />
    <line x1="0" y1="272.5" x2={SCENE_WIDTH} y2="272.5" stroke={P.amberSoft} strokeWidth="2" strokeDasharray="26 22" />

    {VEHICLES.map(({ name, Art, direction, lane, duration, delay, rest }) => (
      <g key={name} transform={`translate(0 ${lane})`}>
        <g
          data-vehicle={name}
          data-direction={direction}
          className={`hs-drive-${direction}`}
          style={{ transform: `translateX(${rest}px)`, animationDuration: `${duration}s`, animationDelay: `${delay}s` }}
        >
          <g className="hs-rumble">
            <g transform={direction === 'west' ? 'scale(-1 1)' : undefined}>
              <Art />
            </g>
          </g>
        </g>
      </g>
    ))}
  </g>
);

export default Traffic;
