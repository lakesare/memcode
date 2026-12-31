import OpenAI from 'openai';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const N_OF_SUGGESTIONS = 8;

const SCHEMA = {
  type:                 'object',
  additionalProperties: false,
  required:             ['symbols'],
  properties:           {
    symbols: {
      type:  'array',
      items: {
        type:                 'object',
        additionalProperties: false,
        required:             ['char', 'name'],
        properties:           {
          char: { type: 'string' },
          name: { type: 'string' }
        }
      }
    }
  }
};

const ifSymbol = (char) => {
  const codePoints = [...char];
  return codePoints.length >= 1 && codePoints.length <= 3 && !/^[A-Za-z0-9\s]*$/.test(char);
};

const suggestSymbols = async (query) => {
  const result = await openai.responses.create({
    model:        'gpt-5.4-mini',
    reasoning:    { effort: 'none' },
    instructions: [
      'The user wants to type a Unicode symbol into a flashcard, usually a maths, logic or computer science symbol.',
      "They describe it in their own words: what it looks like, what it means, or where it's used. They usually don't know its official name.",
      'When the description names a concept the symbol stands for ("X denoting coloring", "the letter for clique number", "E for expectation"), suggest the symbol that is conventionally written for that concept first - often a Greek or styled letter that looks like the Latin letter they name (χ for the chromatic number, ω for the clique number, 𝔼 for expectation, ℙ for probability) - and only after it symbols that match the look alone.',
      `Suggest up to ${N_OF_SUGGESTIONS} different Unicode symbols that best match the description, the most likely one first.`,
      'Each "char" is the symbol itself as plain text (one character, or a character with a combining mark), never LaTeX, never a description.',
      'Each "name" says in 2 to 5 plain English words what the symbol is or is used for.',
      'Answer with JSON: { "symbols": [{ "char": "<symbol>", "name": "<plain words>" }] }.'
    ].join('\n'),
    input: query,
    text:  { format: { type: 'json_schema', name: 'symbols', schema: SCHEMA, strict: true } }
  });
  const answer = JSON.parse(result.output_text || '{}');
  const symbols = [];
  (answer.symbols || []).forEach(({ char: charWithVariation, name }) => {
    const char = (charWithVariation || '').replace(/[\uFE0E\uFE0F]/g, '');
    if (char && name && ifSymbol(char) && !symbols.some((symbol) => symbol.char === char)) symbols.push({ char, name });
  });
  return symbols.slice(0, N_OF_SUGGESTIONS);
};

export default suggestSymbols;
