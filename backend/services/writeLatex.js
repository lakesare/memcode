import OpenAI from 'openai';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const SCHEMA = {
  type:                 'object',
  additionalProperties: false,
  required:             ['latex'],
  properties:           {
    latex: { type: 'string' }
  }
};

const writeLatex = async ({ description, latex }) => {
  const result = await openai.responses.create({
    model:        'gpt-5.4-mini',
    reasoning:    { effort: 'low' },
    instructions: [
      'The user is writing a flashcard and wants a maths formula in LaTeX.',
      'They describe the formula in their own words. When the current LaTeX is given, they want that formula changed as described; otherwise write a new formula.',
      'The formula is rendered with KaTeX, in inline math mode: use only commands KaTeX supports, no $ or \\( \\) delimiters, no environments that need display mode.',
      "Write exactly what they describe - don't add values, results or terms they didn't ask for.",
      'Write the formula only - no explanation, no surrounding text.',
      'Answer with JSON: { "latex": "<latex>" }.'
    ].join('\n'),
    input: latex ? `Current LaTeX: ${latex}\n\nWhat to do: ${description}` : description,
    text:  { format: { type: 'json_schema', name: 'latex', schema: SCHEMA, strict: true } }
  });
  const answer = JSON.parse(result.output_text || '{}');
  return answer.latex ? answer.latex.trim() : '';
};

export default writeLatex;
