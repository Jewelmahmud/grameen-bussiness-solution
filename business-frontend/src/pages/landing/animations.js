import React, { useEffect, useRef, useState } from 'react';
import { Box } from '@mui/material';
import { animate, remove } from 'animejs';

/**
 * Hook to trigger an animejs animation when an element scrolls into view.
 */
export const useScrollAnimation = (animationFn, options = {}) => {
  const elementRef = useRef(null);
  const hasAnimated = useRef(false);

  useEffect(() => {
    const el = elementRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        if (entry.isIntersecting && (!hasAnimated.current || !options.once)) {
          hasAnimated.current = true;
          if (typeof animationFn === 'function') {
            animationFn(el);
          }
          if (options.once !== false) {
            observer.unobserve(el);
          }
        }
      },
      {
        threshold: options.threshold || 0.15,
        rootMargin: options.rootMargin || '0px 0px -40px 0px',
        ...options,
      }
    );

    observer.observe(el);

    return () => {
      observer.disconnect();
      if (el) remove(el);
    };
  }, [animationFn, options]);

  return elementRef;
};

/**
 * Animated number counter powered by Anime.js
 */
export const AnimatedCounter = ({
  value,
  duration = 900,
  ease = 'outExpo',
  prefix = '',
  suffix = '',
  format = (n) => Math.round(n).toLocaleString('bn-BD'),
  sx = {},
  component: Component = 'span',
  ...props
}) => {
  const [displayValue, setDisplayValue] = useState(Number(value) || 0);
  const prevValueRef = useRef(0);
  const valObjRef = useRef({ val: 0 });

  useEffect(() => {
    const startVal = prevValueRef.current;
    const endVal = Number(value) || 0;
    valObjRef.current.val = startVal;

    const anim = animate(valObjRef.current, {
      val: endVal,
      duration: duration,
      ease: ease,
      onUpdate: () => {
        setDisplayValue(Math.round(valObjRef.current.val));
      },
      onComplete: () => {
        setDisplayValue(endVal);
        prevValueRef.current = endVal;
      },
    });

    return () => {
      if (anim && anim.pause) anim.pause();
    };
  }, [value, duration, ease]);

  return (
    <Component style={{ ...sx }} {...props}>
      {prefix}
      {format(displayValue)}
      {suffix}
    </Component>
  );
};

/**
 * Pulse indicator dot animated with animejs
 */
export const PulseDot = ({ color = '#067647', size = 8, sx = {} }) => {
  const dotRef = useRef(null);

  useEffect(() => {
    const el = dotRef.current;
    if (!el) return;
    const anim = animate(el, {
      scale: [1, 1.45, 1],
      opacity: [1, 0.65, 1],
      duration: 1800,
      ease: 'inOutQuad',
      loop: true,
      alternate: true,
    });

    return () => {
      if (anim && anim.pause) anim.pause();
      if (el) remove(el);
    };
  }, []);

  return (
    <Box
      ref={dotRef}
      sx={{
        width: size,
        height: size,
        borderRadius: '50%',
        bgcolor: color,
        display: 'inline-block',
        flexShrink: 0,
        ...sx,
      }}
    />
  );
};

/**
 * Floating decorative ambient shapes powered by animejs
 */
export const AmbientFloatingShapes = ({ dark = false }) => {
  const containerRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const shapes = container.querySelectorAll('.floating-shape');
    if (!shapes.length) return;

    const anim1 = animate(shapes[0], {
      translateY: [-10, 10],
      translateX: [-8, 8],
      rotate: [-5, 5],
      duration: 6000,
      ease: 'inOutQuad',
      loop: true,
      alternate: true,
    });

    const anim2 = animate(shapes[1], {
      translateY: [12, -12],
      translateX: [6, -6],
      rotate: [6, -6],
      duration: 7500,
      ease: 'inOutQuad',
      loop: true,
      alternate: true,
    });

    let anim3;
    if (shapes[2]) {
      anim3 = animate(shapes[2], {
        translateY: [-8, 8],
        scale: [0.95, 1.05],
        duration: 5000,
        ease: 'inOutQuad',
        loop: true,
        alternate: true,
      });
    }

    return () => {
      if (anim1 && anim1.pause) anim1.pause();
      if (anim2 && anim2.pause) anim2.pause();
      if (anim3 && anim3.pause) anim3.pause();
      if (container) remove(shapes);
    };
  }, []);

  const color1 = dark ? 'rgba(90, 103, 216, 0.12)' : 'rgba(90, 103, 216, 0.05)';
  const color2 = dark ? 'rgba(67, 65, 144, 0.18)' : 'rgba(164, 176, 255, 0.08)';

  return (
    <Box
      ref={containerRef}
      sx={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
        zIndex: 0,
      }}
    >
      <Box
        className="floating-shape"
        sx={{
          position: 'absolute',
          top: '10%',
          left: '5%',
          width: 320,
          height: 320,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${color1} 0%, rgba(255,255,255,0) 70%)`,
          filter: 'blur(30px)',
        }}
      />
      <Box
        className="floating-shape"
        sx={{
          position: 'absolute',
          bottom: '15%',
          right: '8%',
          width: 380,
          height: 380,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${color2} 0%, rgba(255,255,255,0) 70%)`,
          filter: 'blur(35px)',
        }}
      />
      <Box
        className="floating-shape"
        sx={{
          position: 'absolute',
          top: '40%',
          right: '35%',
          width: 220,
          height: 220,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${color1} 0%, rgba(255,255,255,0) 70%)`,
          filter: 'blur(25px)',
        }}
      />
    </Box>
  );
};

const animations = {
  useScrollAnimation,
  AnimatedCounter,
  PulseDot,
  AmbientFloatingShapes,
};

export default animations;
