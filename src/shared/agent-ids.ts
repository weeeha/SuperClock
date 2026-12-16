// The real OpenClaw agent ids on the Mac Studio gateway. Shared so the clock's
// server can check a voice request (server/voice-token.ts) against the same
// list the Agents app shows.
export const AGENT_IDS = [
  'main', 'chat', 'health', 'selfhelp', 'builder', 'jobsearcher', 'gardener',
  'artist', 'financeer', 'speaker', 'knowledge', 'design-business',
  'dating-coach', 'filmmaker', 'lifeos',
] as const;

export type AgentId = (typeof AGENT_IDS)[number];

export function isAgentId(v: string): v is AgentId {
  return (AGENT_IDS as readonly string[]).includes(v);
}
