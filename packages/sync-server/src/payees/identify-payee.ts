// Identifies the business behind a bank's imported payee string (such as
// "SQ *JOES CFE 4432 PORTLAND OR") by asking Claude, with web search, for the
// most likely candidates. Only the imported string is sent: never the budget's
// payees, amounts or accounts.
//
// It is configured with ANTHROPIC_API_KEY on the server. Without it the
// endpoint answers that identification is not set up.

import Anthropic from '@anthropic-ai/sdk';
import type {
  ContentBlock,
  Message,
  MessageCreateParamsNonStreaming,
  MessageParam,
  Tool,
} from '@anthropic-ai/sdk/resources/messages/messages';

const CANDIDATE_COUNT = 10;
// The longest imported payee accepted; bank strings are far shorter.
const MAX_IMPORTED_PAYEE_LENGTH = 200;
const MODEL = 'claude-haiku-5-5';
// A turn with web search can pause to be resumed; this bounds the resumes.
const MAX_TURNS = 4;
const MAX_SEARCHES = 5;

export type PayeeCandidate = {
  name: string;
  summary: string;
};

export class IdentifyPayeeError extends Error {}

type MessagesClient = {
  create: (params: MessageCreateParamsNonStreaming) => Promise<Message>;
};

const REPORT_TOOL: Tool = {
  name: 'report_candidates',
  description: `Report up to ${CANDIDATE_COUNT} businesses or people that could be behind the imported payee, most likely first. Call this once, when you are done searching.`,
  strict: true,
  input_schema: {
    type: 'object',
    properties: {
      candidates: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: {
              type: 'string',
              description:
                'The plain name a person would use for the payee, such as "Joe\'s Coffee Roasters".',
            },
            summary: {
              type: 'string',
              description:
                'One sentence on what the payee is and where, such as "A coffee shop in Portland, Oregon."',
            },
          },
          required: ['name', 'summary'],
          additionalProperties: false,
        },
      },
    },
    required: ['candidates'],
    additionalProperties: false,
  },
};

const SYSTEM = `You identify the real payee behind a bank transaction description, for a personal budgeting app.

Bank descriptions are abbreviated and noisy: payment processor prefixes (SQ *, TST*, PAYPAL *, SP ), store numbers, phone numbers, city and state codes, and truncated words. Use web search to work out which business, organization or kind of person the description most likely refers to.

Search before you answer; do not rely on memory alone for abbreviated or local names.

When you are done, call report_candidates with up to ${CANDIDATE_COUNT} distinct candidates, most likely first. Include only real possibilities: when you are confident, one or two candidates are better than a padded list. Each summary is one short sentence. Do not answer in text.`;

// Sent once when a turn ends without usable candidates.
const NUDGE = `Call report_candidates now with at least one candidate. Do not answer in text.`;

export function createPayeeIdentifier({
  env = process.env,
  messages,
}: {
  env?: NodeJS.ProcessEnv;
  messages?: MessagesClient;
} = {}) {
  const client =
    messages ??
    (env.ANTHROPIC_API_KEY
      ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }).messages
      : null);

  async function identify(importedPayee: string): Promise<PayeeCandidate[]> {
    if (!client) {
      throw new IdentifyPayeeError(
        'Payee identification is not set up: ANTHROPIC_API_KEY is not set on the sync server.',
      );
    }
    const payee = importedPayee.trim();
    if (!payee) {
      throw new IdentifyPayeeError('There is no imported payee to identify.');
    }
    if (payee.length > MAX_IMPORTED_PAYEE_LENGTH) {
      throw new IdentifyPayeeError('The imported payee is too long.');
    }

    const conversation: MessageParam[] = [
      {
        role: 'user',
        content: `Bank transaction description: ${JSON.stringify(payee)}`,
      },
    ];

    let hasNudged = false;
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const response = await client.create({
        model: MODEL,
        max_tokens: 16000,
        output_config: { effort: 'low' },
        system: SYSTEM,
        tools: [
          {
            type: 'web_search_20260318',
            name: 'web_search',
            max_uses: MAX_SEARCHES,
          },
          REPORT_TOOL,
        ],
        messages: conversation,
      });

      if (response.stop_reason === 'refusal') {
        throw new IdentifyPayeeError('Claude declined to identify this payee.');
      }

      const candidates = readCandidates(response.content);
      if (candidates) {
        return candidates;
      }

      // A paused turn is resumed by sending its content back unchanged.
      conversation.push({ role: 'assistant', content: response.content });
      if (response.stop_reason === 'pause_turn') {
        continue;
      }
      if (hasNudged) {
        break;
      }
      // The model answered in text, or reported no usable candidates: ask
      // once more. A report call needs its result before the next turn.
      hasNudged = true;
      const report = findReport(response.content);
      conversation.push({
        role: 'user',
        content: report
          ? [
              {
                type: 'tool_result',
                tool_use_id: report.id,
                is_error: true,
                content: NUDGE,
              },
            ]
          : NUDGE,
      });
    }

    throw new IdentifyPayeeError('Claude did not return any candidates.');
  }

  return { identify };
}

function findReport(content: ContentBlock[]) {
  for (const block of content) {
    if (block.type === 'tool_use' && block.name === REPORT_TOOL.name) {
      return block;
    }
  }
  return null;
}

// strict: true on the tool guarantees the input matches its schema.
function readCandidates(content: ContentBlock[]): PayeeCandidate[] | null {
  const report = findReport(content);
  if (!report) {
    return null;
  }
  const { candidates } = report.input as { candidates: PayeeCandidate[] };
  const named = candidates
    .map(({ name, summary }) => ({
      name: name.trim(),
      summary: summary.trim(),
    }))
    .filter(candidate => candidate.name !== '')
    .slice(0, CANDIDATE_COUNT);
  return named.length > 0 ? named : null;
}
