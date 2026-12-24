import {
  ContractError,
  insightsResponseSchema,
  marketQuoteSchema,
  parseResponse,
} from './schemas';

const validQuote = {
  symbol: 'AAPL',
  current: 190.5,
  change: 1.2,
  changePercent: 0.63,
  high: 191,
  low: 188.2,
  open: 189,
  previousClose: 189.3,
  timestamp: 1_730_000_000,
};

describe('marketQuoteSchema', () => {
  it('parses a well-formed quote', () => {
    expect(parseResponse(marketQuoteSchema, validQuote, '/q')).toEqual(validQuote);
  });

  it('rejects a quote with a non-numeric price', () => {
    expect(() =>
      parseResponse(marketQuoteSchema, { ...validQuote, current: '190.5' }, '/api/markets/quote'),
    ).toThrow(ContractError);
  });

  it('names the failing field in the error message', () => {
    expect(() =>
      parseResponse(marketQuoteSchema, { ...validQuote, symbol: '' }, '/api/markets/quote'),
    ).toThrow(/\/api\/markets\/quote: symbol/);
  });
});

describe('insightsResponseSchema', () => {
  it('accepts cited answers', () => {
    const data = {
      answer: 'You are concentrated in tech.',
      citations: [{ kind: 'metric', ref: 'get_concentration' }],
      model: 'offline-fallback',
    };
    expect(parseResponse(insightsResponseSchema, data, '/api/insights')).toEqual(data);
  });

  it('rejects an unknown citation kind', () => {
    const data = {
      answer: 'x',
      citations: [{ kind: 'rumour', ref: 'r' }],
      model: 'm',
    };
    expect(() => parseResponse(insightsResponseSchema, data, '/api/insights')).toThrow(
      ContractError,
    );
  });
});
