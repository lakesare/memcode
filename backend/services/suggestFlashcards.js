import OpenAI from 'openai';
import instructionsForLLM from '../../services/instructionsForLLM.js';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const N_OF_SUGGESTIONS = 3;

const SCHEMA = {
  type:                 'object',
  additionalProperties: false,
  required:             ['bookLanguage', 'flashcards'],
  properties:           {
    bookLanguage: { type: 'string' },
    flashcards: {
      type:  'array',
      items: {
        type:                 'object',
        additionalProperties: false,
        required:             ['type', 'front', 'back'],
        properties:           {
          type:  { type: 'string', enum: ['cloze-deletion', 'question-answer'] },
          front: { type: 'string' },
          back:  { type: 'string' }
        }
      }
    }
  }
};

const escapeRegExp = (string) => string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// [claude comment] a cloze-deletion card the model wrote without a blank gets the marked words blanked out where the sentence has them (outside html tags), or is dropped when it doesn't have them
const withBlank = (card, marked) => {
  if (card.type !== 'cloze-deletion' || /<mark class="answer">/.test(card.front)) return card;
  const words = new RegExp(`(^|>)([^<]*?)(${escapeRegExp(marked)})`, 'i');
  if (!words.test(card.front)) return null;
  return { ...card, front: card.front.replace(words, (_, before, text, found) => `${before}${text}<mark class="answer">${found}</mark>`) };
};

// [claude comment] cards in the shape memcode stores them, the same mapping as "Import from text" in the import modal
const toProblem = ({ type, front, back }) => (
  type === 'cloze-deletion' ?
    { type: 'inlinedAnswers', content: { content: front, explanation: back } } :
    { type: 'separateAnswer', content: { content: front, answer: back } }
);

// [claude comment] { bookTitle, marked, passage, cardLanguage, cardKind, instructions } -> { flashcards, bookLanguage }: 3 different flashcards for what the marked words mean in that passage, for the reader to pick one, and the language the passage is in; cardLanguage null keeps the cards in the book's language, cardKind null allows both kinds, instructions are the reader's own wishes for the cards
const suggestFlashcards = async ({ bookTitle, marked, passage, cardLanguage, cardKind, instructions }) => {
  const result = await openai.responses.create({
    model:        'gpt-5.5',
    reasoning:    { effort: 'low' },
    instructions: instructionsForLLM + [
      `The user is reading the book "${bookTitle}" and marked the words "${marked}" because they want to remember them.`,
      "The passage they marked them in is given below. It is there only so you know which meaning of the marked words is meant - don't build the cards around the passage, its topic or its characters. Write cards about the words themselves, with ordinary everyday example sentences.",
      "Don't copy the form the marked words have in the passage - its plural, case, tense or person don't matter. When a card names the word (in a question or an answer), use its dictionary form: a noun in the nominative singular, a verb in the infinitive, an adjective in its basic form. In a cloze-deletion sentence the blank must fit the sentence grammatically, so use whatever form the sentence needs - but prefer writing the sentence so the word can stand in its dictionary form (e.g. a noun as the subject in the nominative) when that reads naturally.",
      `Write exactly ${N_OF_SUGGESTIONS} different flashcards, each one on its own teaching that meaning, so the user can pick the one they like. Make them different from each other - e.g. a cloze-deletion card with the marked words in a new example sentence and their meaning as the hint, a question-answer card asking what the words mean, a question-answer card asking for the words given their meaning.`,
      ...(cardKind ? [
        `All ${N_OF_SUGGESTIONS} cards must be ${cardKind} cards, still different from each other${cardKind === 'cloze-deletion' ? ' - each one a different new sentence with a different hint' : ' - e.g. one asking what the words mean, one asking for the words given their meaning, one asking how they are used'}.`
      ] : []),
      'Never reuse the sentence from the book - write new sentences.',
      'Every card must make sense on its own, months later, without the book: never refer to "this context", "the passage", "the sentence" or "the book" - when a card needs context, write that context into the card itself (e.g. give a new example sentence in the question).',
      'At the end of the "back" of every card, add the etymology of the marked words in a <blockquote>...</blockquote> - where they come from and how they got this meaning, in one or two short sentences.',
      'What a card always shows must not give its answer away:',
      '- A cloze-deletion card shows its "back" (the hint) next to the sentence the whole time the user is trying to recall the blanked words. So its "back" must not contain the marked words in any form - no other tense, case, number or person, no dictionary form (no "infinitive: ..." notes), no word built from them. This holds for the etymology too: tell where the words come from without writing them, e.g. "From Old High German wohha, a turn or sequence of days." rather than "Woche comes from Old High German wohha." Write them in the etymology only when their origin really can\'t be explained without them.',
      '- A question-answer card shows its "front" (the question) the whole time and hides its "back" until the user has answered. So its "front" must not contain the answer: a card asking for the marked words given their meaning must not show the words in any form, and a card asking what the words mean must not give their meaning away.',
      ...(cardLanguage ? [
        `The user wants the cards in ${cardLanguage}. Keep the marked words, and every example sentence that shows them, in the language of the book - that is what the user is learning. Write everything else in ${cardLanguage}: the questions, the hints, the answers, the meanings and the etymology. E.g. a cloze-deletion card is a new sentence in the language of the book with its hint in ${cardLanguage}, and a question-answer card asks in ${cardLanguage} what the marked words mean, or which words of the book's language mean something. When the book is in ${cardLanguage} itself, the whole card is in ${cardLanguage}.`
      ] : [
        'Write the cards only in the language of the book - no translations into other languages.'
      ]),
      'Keep every card short: a sentence or two per side.',
      'For a cloze-deletion card, "front" is the sentence with the answer in <mark class="answer">...</mark> (a cloze-deletion card always has this blank, around the marked words) and "back" is the hint shown next to it. For a question-answer card, "front" is the question and "back" is the answer.',
      'In "bookLanguage" give the language the passage is written in, as its English name (e.g. "German").',
      'Answer with JSON: { "bookLanguage": "<language>", "flashcards": [{ "type": "cloze-deletion" | "question-answer", "front": "<html>", "back": "<html>" }] }.',
      ...(instructions ? [
        `The user's own instructions for these cards - follow them, they take precedence over the rules above (except the JSON format and never giving the answer away):\n${instructions}`
      ] : [])
    ].join('\n'),
    input: `Marked words: ${marked}\n\nPassage: ${passage}`,
    text:  { format: { type: 'json_schema', name: 'flashcards', schema: SCHEMA, strict: true } }
  });
  const answer = JSON.parse(result.output_text || '{}');
  const flashcards = (answer.flashcards || [])
    .filter((card) => card.front && card.back && (!cardKind || card.type === cardKind))
    .map((card) => withBlank(card, marked))
    .filter(Boolean)
    .slice(0, N_OF_SUGGESTIONS)
    .map(toProblem);
  return { flashcards, bookLanguage: answer.bookLanguage ? answer.bookLanguage : null };
};

export { suggestFlashcards };
export default suggestFlashcards;
