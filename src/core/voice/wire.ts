import { useNavigation } from '../navigation';
import { createCoreCommands, registerVoiceCommand, voiceCommands } from './commands';
import { createLiveKitTransport, fetchVoiceToken } from './transport';
import { configureVoice, useVoice } from './voice-store';

// Installs the real voice dependencies, once, from App.tsx. Nothing here opens
// a connection or starts a timer: a session starts only on a tap.

let wired = false;

export function wireVoice(): void {
  if (wired) return;
  wired = true;
  const nav = () => useNavigation.getState();
  const core = createCoreCommands({
    appOrder: () => nav().appOrder,
    switchToApp: (id) => nav().switchToApp(id),
    panicHome: () => nav().panicHome(),
    noteUserGesture: () => nav().noteUserGesture(),
    endSession: () => void useVoice.getState().stop(),
  });
  for (const [rpc, handler] of Object.entries(core)) registerVoiceCommand(rpc, handler);
  configureVoice({
    fetchToken: (agentId) => fetchVoiceToken(agentId),
    makeTransport: createLiveKitTransport,
    commands: voiceCommands,
    noteActivity: () => nav().noteUserGesture(),
  });
}
