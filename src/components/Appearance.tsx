import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import {
  AnimatePresence,
  LazyMotion,
  MotionConfig,
  domMax,
  m,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import { usePhone } from '@/lib/device';
import { Moon, Sun } from 'lucide-react';

export const spring = { type: 'spring', stiffness: 415, damping: 36, mass: 0.86 } as const;
const Theme = createContext({ day: false, toggle: () => {} });

// Local copies from Unsplash. https://unsplash.com/license
// images.unsplash.com/photo-1519681393784-d120267933ba and photo-1464822759023-fed622ff2c3b
function Landscape({ day }: { day: boolean }) {
  const phone = usePhone();
  const src = '/' + (day ? 'valley' : 'summit') + (phone ? '-mobile' : '') + '.webp';
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 580], [0, -44]);
  const reduced = useReducedMotion();
  return (
    <div className="landscape" aria-hidden>
      <AnimatePresence initial={false}>
        <m.img
          key={src}
          src={src}
          alt=""
          fetchPriority="low"
          decoding="async"
          style={{ y: reduced || phone ? 0 : y }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.42 }}
        />
      </AnimatePresence>
    </div>
  );
}

export function Appearance({ children }: { children: ReactNode }) {
  const [day, setDay] = useState(() => {
    try {
      return localStorage.getItem('lumina-appearance') === 'day';
    } catch {
      return false;
    }
  });
  useLayoutEffect(() => {
    document.documentElement.dataset.appearance = day ? 'day' : 'night';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', day ? '#dce9f8' : '#121b34');
  }, [day]);
  return (
    <LazyMotion features={domMax}>
      <MotionConfig reducedMotion="user" transition={spring}>
        <Theme.Provider
          value={{
            day,
            toggle: () => {
              try {
                localStorage.setItem('lumina-appearance', day ? 'night' : 'day');
              } catch {
                /* Private browsing can restrict storage. */
              }
              setDay(!day);
            },
          }}
        >
          <Landscape day={day} />
          {children}
        </Theme.Provider>
      </MotionConfig>
    </LazyMotion>
  );
}

export function ThemeButton() {
  const { day, toggle } = useContext(Theme);
  const label = day ? '切换至深色外观' : '切换至浅色外观';
  const Icon = day ? Moon : Sun;
  return (
    <m.button
      type="button"
      className="icon-btn theme-button"
      onClick={toggle}
      whileTap={{ scale: 0.9 }}
      aria-label={label}
      title={label}
    >
      <m.span key={label} initial={{ rotate: -65, scale: 0.5, opacity: 0 }} animate={{ rotate: 0, scale: 1, opacity: 1 }}>
        <Icon size={19} strokeWidth={1.8} />
      </m.span>
    </m.button>
  );
}

export function Selection({ id }: { id: string }) {
  return <m.i aria-hidden layoutId={id} className="selection" transition={spring} />;
}
