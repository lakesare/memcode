const escapeHtml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// [claude comment] made on this device when the suggestions can't be fetched (offline): the sentence with the marked words as its blank, and a card with the words on the front and the sentence on the back
const offlineCardsOf = (marked, passage) => {
  const words = escapeHtml(marked);
  const sentence = passage ? escapeHtml(passage) : null;
  const at = sentence ? sentence.indexOf(words) : -1;
  return [
    ...(at === -1 ? [] : [{
      type: 'inlinedAnswers',
      content: { content: `${sentence.slice(0, at)}<mark class="answer">${words}</mark>${sentence.slice(at + words.length)}`, explanation: '' }
    }]),
    { type: 'separateAnswer', content: { content: words, answer: sentence ? sentence : '' } }
  ];
};

export default offlineCardsOf;
