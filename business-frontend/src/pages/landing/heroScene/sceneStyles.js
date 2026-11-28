const loop = (name, seconds, timing = 'ease-in-out', extra = '') =>
  `${name} ${seconds}s ${timing} infinite ${extra}`.trim();

// Scale and rotate around the element itself, not the SVG origin.
const own = (origin) => ({ transformBox: 'fill-box', transformOrigin: origin });

const sceneStyles = {
  width: '100%',
  lineHeight: 0,
  overflow: 'hidden',
  pointerEvents: 'none',
  userSelect: 'none',

  '& svg': { display: 'block', width: '100%', height: 'auto' },

  '& .hs-rise': { animation: 'hsRise 0.9s cubic-bezier(0.2, 0.8, 0.2, 1) both' },
  '& .hs-cloud': { animation: loop('hsAcross', 100, 'linear') },
  '& .hs-bird': { animation: loop('hsBird', 34, 'linear') },
  '& .hs-flap': { ...own('center'), animation: loop('hsFlap', 0.7) },
  '& .hs-sway': { transformOrigin: '0 0', animation: loop('hsSway', 3.6, 'ease-in-out', 'alternate') },
  '& .hs-flow': { animation: loop('hsFlow', 1.2, 'linear') },
  '& .hs-float': { animation: loop('hsFloat', 2.4, 'ease-in-out', 'alternate') },
  '& .hs-forklift': { animation: loop('hsForklift', 7) },
  '& .hs-lift': { animation: loop('hsLift', 7) },
  '& .hs-walk': { animation: loop('hsWalk', 6) },
  '& .hs-ping': { ...own('center'), animation: loop('hsPing', 1.8, 'ease-out') },
  '& .hs-bounce': { animation: loop('hsFloat', 0.9, 'ease-in-out', 'alternate') },
  '& .hs-hop': { animation: loop('hsHop', 3.2) },
  '& .hs-swing': { ...own('top center'), animation: loop('hsSway', 2.2, 'ease-in-out', 'alternate') },
  '& .hs-steam': { ...own('center'), opacity: 0.6, animation: loop('hsSteam', 3, 'ease-out') },
  '& .hs-bob': { animation: loop('hsBob', 1.8, 'ease-in-out', 'alternate') },
  '& .hs-line': { animation: loop('hsLine', 4.2, 'ease-out', 'both') },
  '& .hs-receipt': { ...own('bottom center'), animation: loop('hsReceipt', 4.2) },
  '& .hs-laser': { animation: loop('hsBlink', 0.7, 'ease-in-out', 'alternate') },
  '& .hs-pop': { ...own('center'), animation: loop('hsPop', 4.2, 'ease-out') },
  '& .hs-toshop': { opacity: 0, animation: loop('hsToShop', 4.5) },
  '& .hs-card': { ...own('center'), animation: loop('hsCard', 4) },
  '& .hs-notify': { ...own('center'), animation: loop('hsPop', 5, 'ease-out') },
  '& .hs-drive-east': { animation: loop('hsDriveEast', 26, 'linear') },
  '& .hs-drive-west': { animation: loop('hsDriveWest', 36, 'linear') },
  '& .hs-rumble': { animation: loop('hsRumble', 0.35, 'linear', 'alternate') },
  '& .hs-wheel': { ...own('center'), animation: loop('hsSpin', 0.8, 'linear') },

  '@keyframes hsRise': { from: { opacity: 0, transform: 'translateY(22px)' }, to: { opacity: 1, transform: 'translateY(0)' } },
  '@keyframes hsAcross': { from: { transform: 'translateX(-120px)' }, to: { transform: 'translateX(1720px)' } },
  '@keyframes hsBird': {
    '0%': { transform: 'translate(-40px, 0)' },
    '25%': { transform: 'translate(400px, -14px)' },
    '50%': { transform: 'translate(840px, 4px)' },
    '75%': { transform: 'translate(1260px, -12px)' },
    '100%': { transform: 'translate(1700px, 0)' },
  },
  '@keyframes hsFlap': { '0%, 100%': { transform: 'scaleY(1)' }, '50%': { transform: 'scaleY(0.2)' } },
  '@keyframes hsSway': { from: { transform: 'rotate(-4deg)' }, to: { transform: 'rotate(4deg)' } },
  '@keyframes hsFlow': { from: { strokeDashoffset: 32 }, to: { strokeDashoffset: 0 } },
  '@keyframes hsFloat': { from: { transform: 'translateY(3px)' }, to: { transform: 'translateY(-5px)' } },
  '@keyframes hsForklift': { '0%, 100%': { transform: 'translateX(-70px)' }, '45%, 65%': { transform: 'translateX(4px)' } },
  '@keyframes hsLift': { '0%, 40%, 100%': { transform: 'translateY(0)' }, '55%, 75%': { transform: 'translateY(-30px)' } },
  '@keyframes hsWalk': {
    '0%, 100%': { transform: 'translate(0, 0)' },
    '12%, 38%, 62%, 88%': { transform: 'translate(10px, -2px)' },
    '25%, 75%': { transform: 'translate(20px, 0)' },
    '50%': { transform: 'translate(36px, 0)' },
  },
  '@keyframes hsPing': { from: { opacity: 0.9, transform: 'scale(0.4)' }, to: { opacity: 0, transform: 'scale(1.7)' } },
  '@keyframes hsHop': { '0%, 60%, 100%': { transform: 'translateY(0)' }, '75%': { transform: 'translateY(-16px)' } },
  '@keyframes hsSteam': {
    '0%': { opacity: 0, transform: 'translate(0, 0) scale(0.5)' },
    '30%': { opacity: 0.75 },
    '100%': { opacity: 0, transform: 'translate(8px, -32px) scale(1.6)' },
  },
  '@keyframes hsBob': { from: { transform: 'translateY(0)' }, to: { transform: 'translateY(-3px)' } },
  '@keyframes hsLine': { '0%': { opacity: 0, transform: 'translateX(-6px)' }, '10%, 85%': { opacity: 1, transform: 'translateX(0)' }, '100%': { opacity: 0 } },
  '@keyframes hsReceipt': { '0%, 35%': { transform: 'scaleY(0.15)' }, '60%, 92%': { transform: 'scaleY(1)' }, '100%': { transform: 'scaleY(0.15)' } },
  '@keyframes hsBlink': { from: { opacity: 0.2 }, to: { opacity: 1 } },
  '@keyframes hsPop': {
    '0%, 45%': { opacity: 0, transform: 'scale(0.6)' },
    '55%': { opacity: 1, transform: 'scale(1.08)' },
    '60%, 92%': { opacity: 1, transform: 'scale(1)' },
    '100%': { opacity: 0, transform: 'scale(0.9)' },
  },
  '@keyframes hsToShop': {
    '0%': { opacity: 0, transform: 'translate(-20px, 20px)' },
    '15%': { opacity: 1 },
    '70%': { opacity: 1, transform: 'translate(52px, -28px)' },
    '85%, 100%': { opacity: 0, transform: 'translate(78px, -8px)' },
  },
  '@keyframes hsCard': { '0%, 70%, 100%': { transform: 'scale(1)' }, '80%': { transform: 'scale(1.12)' } },
  '@keyframes hsDriveEast': { from: { transform: 'translateX(-160px)' }, to: { transform: 'translateX(1640px)' } },
  '@keyframes hsDriveWest': { from: { transform: 'translateX(1800px)' }, to: { transform: 'translateX(-40px)' } },
  '@keyframes hsRumble': { from: { transform: 'translateY(0)' }, to: { transform: 'translateY(-1.2px)' } },
  '@keyframes hsSpin': { from: { transform: 'rotate(0deg)' }, to: { transform: 'rotate(360deg)' } },

  // Narrow screens keep the scene readable and pan across it instead of shrinking it.
  '@media (max-width: 899.95px)': {
    '& svg': { width: 1000, maxWidth: 'none', animation: 'hsPan 30s ease-in-out infinite alternate' },
  },
  '@keyframes hsPan': {
    '0%, 5%': { transform: 'translateX(0)' },
    '95%, 100%': { transform: 'translateX(min(0px, calc(100vw - 100%)))' },
  },

  // Declared last so that it also overrides the narrow-screen rule.
  '@media (prefers-reduced-motion: reduce)': {
    '& *': { animation: 'none !important' },
    '& svg': { width: '100%' },
    '& .hs-toshop': { opacity: 1 },
  },
};

export default sceneStyles;
