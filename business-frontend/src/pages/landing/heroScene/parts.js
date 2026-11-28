import React from 'react';
import { P, GROUND } from './palette';

/*
 * Rule for every drawing in this folder: an element is either positioned with
 * the SVG `transform` attribute or animated with an `hs-` class, never both.
 * A CSS animation replaces the attribute and the element jumps to x = 0.
 */

/** One themed block of the street, placed at `x` and faded up on load. */
export const Zone = ({ name, x, delay, children }) => (
  <g data-zone={name} transform={`translate(${x} 0)`}>
    <g className="hs-rise" style={{ animationDelay: `${delay}s` }}>
      {children}
    </g>
  </g>
);

export const Sign = ({ x, y, width, height = 22, fill = P.brandDark, color = P.white, size = 13, children }) => (
  <g>
    <rect x={x} y={y} width={width} height={height} rx="4" fill={fill} />
    <rect x={x + 2.5} y={y + 2.5} width={width - 5} height={height - 5} rx="2.5" fill="none" stroke={color} strokeOpacity="0.35" />
    <text x={x + width / 2} y={y + height / 2} fill={color} fontSize={size} fontWeight="700" textAnchor="middle" dominantBaseline="central">
      {children}
    </text>
  </g>
);

/** A simple standing figure; (x, y) is the point between the feet. */
export const Person = ({ x, y = GROUND, shirt, lower = P.interior, skin = P.skin, scarf, lungi }) => (
  <g transform={`translate(${x} ${y})`}>
    {lungi ? (
      <>
        <path d="M-8 -24 L8 -24 L10 -3 L-10 -3 Z" fill={lower} />
        <path d="M-3 -22 L-4 -4 M4 -22 L5 -4" stroke={P.white} strokeOpacity="0.4" />
      </>
    ) : (
      <path d="M-7 -24 L7 -24 L7 -2 L2 -2 L0 -16 L-2 -2 L-7 -2 Z" fill={lower} />
    )}
    <path d="M-8 -3 h6 v3 h-6 Z M2 -3 h6 v3 h-6 Z" fill={P.ink} />
    <path d="M-10 -23 Q-11 -44 0 -44 Q11 -44 10 -23 Z" fill={shirt} />
    <path d="M-8 -38 Q-13 -30 -9 -22 M8 -38 Q13 -30 9 -22" fill="none" stroke={skin} strokeWidth="3.2" strokeLinecap="round" />
    <circle cx="0" cy="-52" r="8" fill={skin} />
    <path d="M-8 -52 Q-9 -63 0 -61 Q10 -62 8 -51 Q4 -57 -2 -56 Q-6 -56 -8 -52 Z" fill={P.hair} />
    {scarf && <path d="M-9 -49 Q-12 -66 0 -63 Q12 -65 9 -48 L13 -28 L7 -36 Q10 -57 0 -57 Q-7 -57 -9 -49 Z" fill={scarf} />}
  </g>
);

export const Parcel = ({ x, y, size = 20, fill = P.box }) => (
  <g>
    <rect x={x} y={y} width={size} height={size} rx="1.5" fill={fill} stroke={P.boxDark} strokeWidth="1.2" />
    <rect x={x + size / 2 - 2} y={y} width="4" height={size * 0.45} fill={P.amberSoft} />
    <line x1={x + 3} y1={y + size - 4} x2={x + size * 0.55} y2={y + size - 4} stroke={P.boxDark} strokeWidth="1.2" />
  </g>
);

/** A tied jute sack standing on `y`. */
export const Sack = ({ x, y = GROUND, fill = P.sack }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M2 0 Q-3 -16 6 -24 L4 -30 L18 -30 L16 -24 Q25 -16 20 0 Z" fill={fill} stroke={P.sackDark} strokeWidth="1.2" />
    <path d="M6 -24 L16 -24" stroke={P.woodDark} strokeWidth="1.6" />
    <path d="M6 -12 h10" stroke={P.sackDark} strokeWidth="1.5" />
  </g>
);

/** Coconut palm whose crown sways. */
export const Palm = ({ x, height = 100, delay = 0, y = GROUND }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d={`M-3 0 Q2 ${-height * 0.5} 8 ${-height} L12 ${-height} Q8 ${-height * 0.5} 5 0 Z`} fill={P.wood} />
    <g transform={`translate(10 ${-height})`}>
      <g className="hs-sway" style={{ animationDelay: `${delay}s` }}>
        <path d="M0 0 Q-22 -20 -42 2 Q-22 -8 0 4 Z" fill={P.leaf} />
        <path d="M0 0 Q22 -22 44 0 Q22 -9 0 4 Z" fill={P.leaf} />
        <path d="M0 0 Q-18 -34 -34 -22 Q-16 -20 0 2 Z" fill={P.leafLight} />
        <path d="M0 0 Q18 -34 34 -24 Q16 -20 0 2 Z" fill={P.leafLight} />
        <path d="M0 0 Q-4 -30 8 -34 Q4 -18 3 0 Z" fill={P.leaf} />
        <circle cx="-3" cy="5" r="4" fill={P.woodDark} />
        <circle cx="5" cy="6" r="4" fill={P.woodDark} />
      </g>
    </g>
  </g>
);

/** Corrugated tin roof, the usual cover of a village or roadside shop. */
export const TinRoof = ({ x, y, width, drop = 18, fill = P.tin, ridge = P.tinDark }) => {
  const ribs = Math.floor(width / 11);
  return (
    <g>
      <path d={`M${x + 12} ${y} L${x + width - 12} ${y} L${x + width} ${y + drop} L${x} ${y + drop} Z`} fill={fill} />
      {Array.from({ length: ribs }, (_, i) => {
        const bottom = x + 6 + (i * (width - 12)) / Math.max(ribs - 1, 1);
        const top = x + 16 + (i * (width - 32)) / Math.max(ribs - 1, 1);
        return <line key={i} x1={top} y1={y + 1} x2={bottom} y2={y + drop - 1} stroke={ridge} strokeWidth="1.4" />;
      })}
      <rect x={x} y={y + drop} width={width} height="3" fill={ridge} />
    </g>
  );
};
