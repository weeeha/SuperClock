import { Suspense, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useNavigation } from '../navigation';
import { getApp } from '../registry';
import { useDeviceConfig } from '../device-config';
import { AppErrorBoundary } from './AppErrorBoundary';
import {
  SLOT_GEOMETRY,
  initialCentre,
  switcherCards,
  type SwitcherCard,
} from './app-grid-layout';

// The app switcher (spec v1 "App switcher", rules SW-1..SW-6): a carousel of
// REAL previews on a shallow arc, the app you came from large in the middle.
// The shape and its reasons live in app-grid-layout.ts, pinned by
// AppGrid.test.tsx.
//
// A preview is the app's own component, mounted with isActive false (so it
// starts no timers, KIO-1) inside a full-size 100 vmin box scaled down to the
// card. Only the five visible cards are mounted. The app's icon sits under the
// preview, so a card is never blank while its chunk loads.

const SWIPE_PX = 40;

export default function AppGrid() {
  const { switchToApp, appOrder, activeAppId } = useNavigation();
  const order = appOrder.length > 0 ? appOrder : [activeAppId];
  const [centre, setCentre] = useState(() => initialCentre(order, activeAppId));
  const cards = switcherCards(order, centre);
  const downX = useRef<number | null>(null);

  // Sideways swipe inside the switcher moves the carousel (the root gesture
  // handler does nothing with horizontal drags in grid mode).
  const onPointerDown = (e: React.PointerEvent) => {
    downX.current = e.clientX;
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (downX.current === null) return;
    const dx = e.clientX - downX.current;
    downX.current = null;
    if (Math.abs(dx) < SWIPE_PX) return;
    setCentre((c) => c + (dx < 0 ? 1 : -1));
  };

  // No mode check here: App.tsx mounts this only in grid mode, and an early
  // null return would defeat AnimatePresence's exit animation.
  return (
    <motion.div
      className="absolute inset-0 z-50 overflow-hidden bg-black"
      initial={{ opacity: 0, scale: 1.04 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 1.04 }}
      transition={{ duration: 0.25 }}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      data-testid="app-switcher"
    >
      {cards.map((card) => (
        <Card key={card.id} card={card} onOpen={() => switchToApp(card.id)} />
      ))}
    </motion.div>
  );
}

function Card({ card, onOpen }: { card: SwitcherCard; onOpen: () => void }) {
  const g = SLOT_GEOMETRY[Math.abs(card.offset) as 0 | 1 | 2];
  const side = Math.sign(card.offset);
  const app = getApp(card.id);
  const config = useDeviceConfig()?.instances.find((i) => i.appId === card.id)?.config;
  const centre = card.offset === 0;
  const name = app?.metadata.name ?? card.id;
  const Preview = app?.component;

  return (
    <motion.div
      layout
      className="absolute flex flex-col items-center"
      style={{
        left: `calc(50% + ${side * g.x - g.size / 2}vmin)`,
        top: `calc(50% + ${g.y - g.size / 2}vmin)`,
        width: `${g.size}vmin`,
        opacity: centre ? 1 : Math.abs(card.offset) === 1 ? 0.85 : 0.55,
      }}
      transition={{ type: 'spring', stiffness: 380, damping: 36 }}
    >
      <button
        type="button"
        aria-label={`Open ${name}`}
        onClick={onOpen}
        className="relative shrink-0 overflow-hidden rounded-full transition-transform active:scale-95"
        style={{
          width: `${g.size}vmin`,
          height: `${g.size}vmin`,
          boxShadow: centre ? '0 0 0 0.4vmin var(--color-accent)' : '0 0 0 0.15vmin hsl(var(--line))',
        }}
      >
        <img
          src={card.icon}
          alt=""
          draggable={false}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />
        {Preview && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 origin-top-left overflow-hidden"
            style={{ width: '100vmin', height: '100vmin', transform: `scale(${g.size / 100})` }}
          >
            {/* A preview that throws shows the icon beneath it. */}
            <AppErrorBoundary appId={card.id} appName={name} fallback={null}>
              <Suspense fallback={null}>
                <Preview isActive={false} config={config} />
              </Suspense>
            </AppErrorBoundary>
          </div>
        )}
      </button>
      <span
        className="mt-[1.4vmin] whitespace-nowrap text-center"
        style={{
          color: 'hsl(var(--sheet-ink))',
          fontSize: centre ? '3.2vmin' : '2.2vmin',
          fontWeight: centre ? 600 : 400,
        }}
      >
        {name}
      </span>
    </motion.div>
  );
}
