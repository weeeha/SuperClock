import { useEffect, useRef } from 'react';
import { AnimatePresence } from 'framer-motion';
import { useNavigation } from './core/navigation';
import { useAppGestures } from './core/hooks/useGestures';
import { useIdleReturn } from './core/hooks/useIdleReturn';
import { usePlaylistAutoRotate } from './core/playlist';
import { useApplySettings } from './core/apply-settings';
import SwipeContainer from './core/components/SwipeContainer';
import AppGrid from './core/components/AppGrid';
import QuickSettings from './core/components/QuickSettings';
import PresenceShade from './core/components/PresenceShade';
import AlertLayer from './core/alerts/AlertLayer';
import VoiceLayer from './core/voice/VoiceLayer';
import { useAlertScheduler } from './core/alerts/scheduler';
import { startConfigSync, stopConfigSync } from './shared/local-config';
import { useDeviceConfig } from './core/device-config';
import { wireVoice } from './core/voice/wire';

// Register all apps
import './apps';

// Live voice: real token fetch, LiveKit transport and the core clock commands.
wireVoice();

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const initApps = useNavigation((s) => s.initApps);
  const mode = useNavigation((s) => s.mode);
  const config = useDeviceConfig();
  const enabledApps = config?.enabledApps;

  // Re-derive the swipe order whenever the admin's enabled-apps set changes
  // (the config store returns stable snapshots, so this only fires on real
  // config updates, not on every 5s poll).
  useEffect(() => {
    initApps(enabledApps);
  }, [initApps, enabledApps]);

  useEffect(() => {
    startConfigSync();
    return () => stopConfigSync();
  }, []);

  useAppGestures(containerRef);
  useIdleReturn();
  usePlaylistAutoRotate();
  useApplySettings();
  useAlertScheduler();

  return (
    <div ref={containerRef} className="h-screen w-screen overflow-hidden bg-black">
      <SwipeContainer />
      <AnimatePresence>
        {mode === 'grid' && <AppGrid />}
      </AnimatePresence>
      <QuickSettings />
      <PresenceShade />
      <VoiceLayer />
      <AlertLayer />
      {import.meta.env.DEV && (
        <div
          id="gesture-debug"
          className="fixed top-1 right-1 z-[9999] rounded bg-black/70 px-2 py-1 font-mono text-xs text-white pointer-events-none"
        >
          ready
        </div>
      )}
    </div>
  );
}
