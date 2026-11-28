import React from 'react';
import { P, GROUND, SCENE_WIDTH, SCENE_HEIGHT } from './palette';
import { Palm } from './parts';

const CLOUDS = [
  { y: 30, scale: 1, duration: 90, delay: -8, rest: 150 },
  { y: 58, scale: 0.65, duration: 120, delay: -62, rest: 560 },
  { y: 18, scale: 0.8, duration: 105, delay: -88, rest: 1010 },
  { y: 46, scale: 0.55, duration: 135, delay: -34, rest: 1440 },
];

const BIRDS = [
  { y: 50, duration: 34, delay: -6, rest: 300 },
  { y: 64, duration: 34, delay: -7.4, rest: 332 },
  { y: 40, duration: 34, delay: -8.3, rest: 356 },
];

/** Dashed links showing stock, bills and orders flowing from zone to zone. */
const LINKS = [
  { d: 'M215 70 Q445 -4 690 82', badgeX: 448, badgeY: 33, icon: 'box' },
  { d: 'M722 82 Q872 6 1020 90', badgeX: 872, badgeY: 46, icon: 'receipt' },
  { d: 'M1062 90 Q1222 -2 1386 66', badgeX: 1222, badgeY: 39, icon: 'cart' },
];

const BadgeIcon = ({ icon }) => {
  if (icon === 'box') {
    return <path d="M-7 -4 L0 -8 L7 -4 L7 5 L0 9 L-7 5 Z M-7 -4 L0 0 L7 -4 M0 0 L0 9" />;
  }
  if (icon === 'receipt') {
    return <path d="M-6 -8 L6 -8 L6 8 L3 6 L0 8 L-3 6 L-6 8 Z M-3 -4 h6 M-3 0 h6" />;
  }
  return <path d="M-9 -7 h3 l3 10 h9 l3 -7 h-13 M-2 7 h0.1 M5 7 h0.1" />;
};

const Backdrop = () => (
  <g>
    <defs>
      <linearGradient id="hsSky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={P.white} stopOpacity="0" />
        <stop offset="1" stopColor="#e9eefc" />
      </linearGradient>
    </defs>
    <rect x="0" y="0" width={SCENE_WIDTH} height={SCENE_HEIGHT} fill="url(#hsSky)" />

    {CLOUDS.map((c) => (
      <g key={c.y} className="hs-cloud" style={{ transform: `translateX(${c.rest}px)`, animationDuration: `${c.duration}s`, animationDelay: `${c.delay}s` }}>
        <g transform={`translate(0 ${c.y}) scale(${c.scale})`}>
          <path d="M0 20 Q2 6 18 8 Q24 -8 44 -2 Q60 -6 64 8 Q84 6 86 20 Z" fill="#e6ebfa" />
        </g>
      </g>
    ))}

    {BIRDS.map((b) => (
      <g key={b.y} className="hs-bird" style={{ transform: `translateX(${b.rest}px)`, animationDuration: `${b.duration}s`, animationDelay: `${b.delay}s` }}>
        <g transform={`translate(0 ${b.y})`}>
          <path className="hs-flap" d="M-7 -3 Q-3 -6 0 0 Q3 -6 7 -3" fill="none" stroke="#8792ad" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      </g>
    ))}

    {/* Far fields and the village tree line */}
    <path d={`M0 190 Q120 150 260 176 T560 168 T900 180 T1240 164 T1600 178 L1600 ${GROUND} L0 ${GROUND} Z`} fill="#dcebe3" />
    <path d={`M0 212 Q200 186 420 206 T880 204 T1320 200 T1600 208 L1600 ${GROUND} L0 ${GROUND} Z`} fill="#c9e2d4" />
    {[96, 318, 470, 610, 795, 985, 1150, 1335, 1500].map((x, i) => (
      <g key={x} transform={`translate(${x} ${200 + (i % 3) * 5})`} fill="#a9d1bc">
        <circle cx="0" cy="0" r="13" />
        <circle cx="14" cy="4" r="10" />
        <circle cx="-13" cy="5" r="9" />
      </g>
    ))}

    <Palm x={352} height={112} delay={-1.2} />
    <Palm x={514} height={86} delay={-3} />
    <Palm x={866} height={104} delay={-2.1} />
    <Palm x={1186} height={118} delay={-0.4} />
    <Palm x={1560} height={90} delay={-2.7} />

    {LINKS.map((link, i) => (
      <g key={link.icon}>
        <path className="hs-flow" d={link.d} fill="none" stroke={P.brand} strokeOpacity="0.6" strokeWidth="2" strokeDasharray="7 9" strokeLinecap="round" />
        <g transform={`translate(${link.badgeX} ${link.badgeY})`}>
          <g className="hs-float" style={{ animationDelay: `${i * -0.9}s` }}>
            <circle r="17" fill={P.white} stroke={P.brand} strokeOpacity="0.35" strokeWidth="1.5" />
            <g fill="none" stroke={P.brandDark} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <BadgeIcon icon={link.icon} />
            </g>
          </g>
        </g>
      </g>
    ))}
  </g>
);

export default Backdrop;
