import type { RTMClient } from 'agora-rtm';
import type { TranslateModel, TranslateToCode } from '@/lib/gemini-translate';

export interface AgoraTokenData {
  token: string;
  uid: string;
  channel: string;
  agentId?: string;
}

export interface ClientStartRequest {
  requester_id: string;
  channel_name: string;
  /** Optional; the only accepted value is `gemini-4-live-translate`. Anything else is a 400. */
  model?: TranslateModel;
  /** Target language from the vendor allow-list; defaults to `es`. */
  translate_to?: TranslateToCode;
  /** Also speak when the input is already in the target language; defaults to false. */
  echo_target_language?: boolean;
}

export interface StopConversationRequest {
  agent_id: string;
}

export interface AgentResponse {
  agent_id: string;
  create_ts: number;
  state: string;
}

export interface AgoraRenewalTokens {
  rtcToken: string;
  rtmToken: string;
}

export interface ConversationComponentProps {
  agoraData: AgoraTokenData;
  rtmClient: RTMClient;
  onTokenWillExpire: (uid: string) => Promise<AgoraRenewalTokens>;
  onEndConversation: () => void;
}
