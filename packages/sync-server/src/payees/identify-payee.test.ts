import type {
  ContentBlock,
  Message,
  MessageCreateParamsNonStreaming,
} from '@anthropic-ai/sdk/resources/messages/messages';

import { createPayeeIdentifier, IdentifyPayeeError } from './identify-payee';

function message(
  content: unknown[],
  stopReason: Message['stop_reason'],
): Message {
  return {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-haiku-5-5',
    content: content as ContentBlock[],
    stop_reason: stopReason,
  } as Message;
}

function report(candidates: unknown) {
  return {
    type: 'tool_use',
    id: 'toolu_test',
    name: 'report_candidates',
    input: { candidates },
  };
}

function fakeClient(responses: Message[]) {
  const calls: MessageCreateParamsNonStreaming[] = [];
  return {
    calls,
    messages: {
      create: async (params: MessageCreateParamsNonStreaming) => {
        // Copy, since the conversation array is appended to between calls.
        calls.push({ ...params, messages: [...params.messages] });
        const next = responses.shift();
        if (!next) {
          throw new Error('No more responses');
        }
        return next;
      },
    },
  };
}

describe('createPayeeIdentifier', () => {
  it('returns the reported candidates and sends only the imported payee', async () => {
    const client = fakeClient([
      message(
        [
          { type: 'text', text: '' },
          report([
            { name: " Joe's Coffee ", summary: ' A coffee shop. ' },
            { name: 'Square', summary: 'A payment processor.' },
          ]),
        ],
        'tool_use',
      ),
    ]);
    const identifier = createPayeeIdentifier({ messages: client.messages });

    const candidates = await identifier.identify('  SQ *JOES CFE 4432  ');

    expect(candidates).toEqual([
      { name: "Joe's Coffee", summary: 'A coffee shop.' },
      { name: 'Square', summary: 'A payment processor.' },
    ]);
    expect(client.calls).toHaveLength(1);
    expect(client.calls[0].messages).toEqual([
      {
        role: 'user',
        content: 'Bank transaction description: "SQ *JOES CFE 4432"',
      },
    ]);
  });

  it('resumes a paused turn', async () => {
    const paused = message([{ type: 'text', text: 'Searching' }], 'pause_turn');
    const client = fakeClient([
      paused,
      message([report([{ name: 'Acme', summary: 'A store.' }])], 'tool_use'),
    ]);
    const identifier = createPayeeIdentifier({ messages: client.messages });

    expect(await identifier.identify('ACME 01')).toEqual([
      { name: 'Acme', summary: 'A store.' },
    ]);
    expect(client.calls[1].messages.at(-1)).toEqual({
      role: 'assistant',
      content: paused.content,
    });
  });

  it('keeps at most 10 candidates and drops nameless ones', async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      name: `Payee ${i}`,
      summary: 'A business.',
    }));
    const client = fakeClient([
      message(
        [report([{ name: ' ', summary: 'Nothing' }, ...many])],
        'tool_use',
      ),
    ]);
    const identifier = createPayeeIdentifier({ messages: client.messages });

    const candidates = await identifier.identify('X');

    expect(candidates).toHaveLength(10);
    expect(candidates[0].name).toBe('Payee 0');
  });

  it('asks once more when the model answers in text', async () => {
    const client = fakeClient([
      message([{ type: 'text', text: 'It is Joe' }], 'end_turn'),
      message([report([{ name: 'Joe', summary: 'A cafe.' }])], 'tool_use'),
    ]);
    const identifier = createPayeeIdentifier({ messages: client.messages });

    expect(await identifier.identify('X')).toEqual([
      { name: 'Joe', summary: 'A cafe.' },
    ]);
    expect(client.calls[1].messages.at(-1)).toEqual({
      role: 'user',
      content: expect.stringContaining('Call report_candidates now'),
    });
  });

  it('answers an empty report with an error result before asking again', async () => {
    const client = fakeClient([
      message([report([])], 'tool_use'),
      message([report([{ name: 'Joe', summary: 'A cafe.' }])], 'tool_use'),
    ]);
    const identifier = createPayeeIdentifier({ messages: client.messages });

    expect(await identifier.identify('X')).toHaveLength(1);
    expect(client.calls[1].messages.at(-1)).toEqual({
      role: 'user',
      content: [
        expect.objectContaining({
          type: 'tool_result',
          tool_use_id: 'toolu_test',
          is_error: true,
        }),
      ],
    });
  });

  it('reports a refusal or a second missing answer as an error', async () => {
    const refused = createPayeeIdentifier({
      messages: fakeClient([message([], 'refusal')]).messages,
    });
    await expect(refused.identify('X')).rejects.toThrow(IdentifyPayeeError);

    const textOnly = fakeClient([
      message([{ type: 'text', text: 'Joe' }], 'end_turn'),
      message([{ type: 'text', text: 'Still Joe' }], 'end_turn'),
    ]);
    await expect(
      createPayeeIdentifier({ messages: textOnly.messages }).identify('X'),
    ).rejects.toThrow('Claude did not return any candidates.');
    expect(textOnly.calls).toHaveLength(2);
  });

  it('explains when no API key is set and rejects empty input', async () => {
    const unconfigured = createPayeeIdentifier({ env: {} });
    await expect(unconfigured.identify('X')).rejects.toThrow(
      /ANTHROPIC_API_KEY is not set/,
    );

    const identifier = createPayeeIdentifier({
      messages: fakeClient([]).messages,
    });
    await expect(identifier.identify('   ')).rejects.toThrow(
      IdentifyPayeeError,
    );
  });
});
