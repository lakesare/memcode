import test from 'node:test';
import assert from 'node:assert/strict';

import offlineCardsOf from '../frontend/components/PdfFlashcards/offlineCardsOf.js';

test('marked words in their sentence - a cloze card with them as the blank, and a card with them on the front', () => {
  const [cloze, card] = offlineCardsOf('bipartite', 'The graph is bipartite here.');
  assert.deepEqual(cloze, {
    type: 'inlinedAnswers',
    content: { content: 'The graph is <mark class="answer">bipartite</mark> here.', explanation: '' }
  });
  assert.deepEqual(card, {
    type: 'separateAnswer',
    content: { content: 'bipartite', answer: 'The graph is bipartite here.' }
  });
});

test('marked words not found in the sentence (e.g. across a line break) - only the card with them on the front', () => {
  const cards = offlineCardsOf('bi-partite', 'The graph is bipartite here.');
  assert.deepEqual(cards.map((c) => c.type), ['separateAnswer']);
  assert.equal(cards[0].content.answer, 'The graph is bipartite here.');
});

test('no sentence - a card with the words on the front and nothing on the back yet', () => {
  assert.deepEqual(offlineCardsOf('Darm', null), [{ type: 'separateAnswer', content: { content: 'Darm', answer: '' } }]);
});

test('text from the page is escaped, the blank is still found', () => {
  const [cloze, card] = offlineCardsOf('a < b', 'If a < b & c > d, then <script>.');
  assert.equal(cloze.content.content, 'If <mark class="answer">a &lt; b</mark> &amp; c &gt; d, then &lt;script&gt;.');
  assert.equal(card.content.content, 'a &lt; b');
});
